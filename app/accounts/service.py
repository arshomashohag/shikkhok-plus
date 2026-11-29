"""Creating an account, and the lookup that pre-fills its form.

Two operations with deliberately opposite disclosure properties, which
is why they sit here together rather than beside the OTP path [BR2.3]:

* :func:`complete_signup` creates an account only from a draft whose
  code was just verified [C-07], so the signup route never has to say
  whether a number is known. :func:`create_account` still refuses a
  duplicate, as the uniqueness constraint reporting itself [BR4.4],
  but no public route reaches that refusal any more.
* :func:`already_added` discloses that a seat exists **by design**.
  That is its whole purpose, and it is why BR2.2 is a separate rule
  applying only to the OTP endpoint. What is bounded here is the WIDTH
  of the disclosure -- never the teacher, never the batch, and since
  2026-11-07 never the name [C-06] -- not its existence.

**Signing up is not accepting** [BR5.1]. Creating an account on a
number that already has seats links the account to them and leaves
every decision column exactly as it was. That is the single most
important behaviour in this Unit and it is an *absence*: nothing in a
diff shows it, which is why :mod:`tests.accounts.test_lookup` asserts
it directly.
"""

from __future__ import annotations

import datetime as dt
import enum
import uuid
from dataclasses import dataclass

import sqlalchemy as sa
from sqlalchemy.orm import Session

from app.accounts import usernames
from app.accounts.identifier import Channel, Identifier
from app.accounts.matching import contact_key, match_contact
from app.audit.log import AuthEvent, write_audit
from app.auth.pending import discard, set_username, take_bound_draft
from app.authz.rls import set_account_context
from app.centres.service import create_centre
from app.db.advisory import lock_keys, username_key
from app.db.models import Account, Owner, Profile
from app.errors import ConflictError

__all__ = [
    "AccountCreated",
    "AlreadyAdded",
    "DuplicateNumber",
    "PostalAddress",
    "SignupRole",
    "already_added",
    "complete_signup",
    "create_account",
    "create_account_rows",
]


class SignupRole(enum.Enum):
    """What a person says they are when they sign up.

    A **claim**, not a stored role [BR4.2]. Nothing verifies it, and
    nothing persists it: choosing ``TEACHER`` creates an ``Owner`` row
    and the three values have no other consequence. There is no role
    column on ``Account`` and this enum never reaches one -- the lens
    is computed per request from owned batches and accepted seats.

    ``STUDENT`` and ``GUARDIAN`` are therefore indistinguishable in
    their effect, and both are kept because the form asks and the
    already-added path locks the answer to the seat's [BR4.5].
    """

    TEACHER = "teacher"
    STUDENT = "student"
    GUARDIAN = "guardian"
    #: A coaching centre [0022]: creates the centre, an owner with no
    #: account, and makes this person its first manager. No solo
    #: workspace is created; a manager who also tutors alone opens one
    #: later.
    COACHING = "coaching"


class DuplicateNumber(ConflictError):
    """This number already has an account; the person should log in.

    A :class:`~app.errors.ConflictError` rather than a validation
    failure: the request is well-formed and the state forbids it, so
    the caller is directed elsewhere rather than invited to retry
    [BR4.4, security-design § 4].
    """

    def __init__(self) -> None:
        """Refuse the signup and point at the login path."""
        super().__init__(
            code="ACCOUNT_EXISTS",
            message_key="signup.number.already_registered",
        )


@dataclass(frozen=True, slots=True)
class AccountCreated:
    """The identity signup just created.

    :ivar account_id: The new account
    :ivar is_teacher: Whether an ``Owner`` row was created with it
    """

    account_id: uuid.UUID
    is_teacher: bool


@dataclass(frozen=True, slots=True)
class AlreadyAdded:
    """What the lookup may say about a number, and no more [BR2.3].

    **Two fields, and the absences are the requirement.** No teacher
    name, no teacher id, no batch name, no batch subject, no fee, no
    enrollment id -- and no name for the person [C-06]. The name was
    the child's name as a teacher typed it, returned to anyone who
    could type a phone number, before they had proved they held it.
    After sign-in, a guardian reads it from the authenticated
    invitation (``InvitationResponse.child_name``).

    :ivar exists: Whether a teacher has recorded this number
    :ivar role: The role the seat carries, to lock, or None when no
        seat exists
    """

    exists: bool
    role: SignupRole | None


#: The seat behind a number, newest-teacher-entry last so a person added
#: twice pre-fills from the FIRST name a teacher gave them rather than
#: from whichever row the planner happened to return.
#:
#: Both links are searched, and the role is derived from WHICH link
#: matched: a number recorded as a guardian contact locks the form to
#: Guardian [BR4.5]. The student link is preferred when one row carries
#: both, because a person who is their own guardian is a student first.
#:
#: **Returns the matched link only.** The batch is not joined at all --
#: not filtered out afterwards, not selected and discarded -- and the
#: seat's name is not selected either [C-06], so there is no column here
#: that a later edit could accidentally surface [BR2.3].
#: The seat a number was recorded on, preferring a student seat.
#:
#: **Matched on the teacher-typed number, not only on a linked
#: account.** The lookup runs while the signup form renders, which is
#: BEFORE the account exists, so a match that needs an account found
#: nothing on exactly the path it serves. The account half stays for a
#: seat created after its person had signed up, where the link was made
#: at once and no typed number need be present.
#:
#: A relink-blocked seat is excluded on both halves: signup will not
#: relink it [BR6.2], so pre-filling from it would promise a link that
#: never happens.
_LOOKUP_QUERY = sa.text(
    """
    SELECT is_student
    FROM (
        SELECT TRUE AS is_student, e.created_at, e.id
        FROM enrollment e
        LEFT JOIN account a ON a.id = e.student_account_id
        WHERE (e.student_phone = :phone OR a.phone = :phone)
          AND e.student_relink_blocked_at IS NULL
        UNION ALL
        SELECT FALSE AS is_student, e.created_at, e.id
        FROM enrollment e
        LEFT JOIN account a ON a.id = e.guardian_account_id
        WHERE (e.guardian_phone = :phone OR a.phone = :phone)
          AND e.guardian_relink_blocked_at IS NULL
    ) seat
    ORDER BY is_student DESC, created_at, id
    LIMIT 1
    """
)

#: The email form [U2: BR4.3]. **Only what a teacher typed, and only where
#: that email could ever link**: a link recording this address AND no
#: phone, unblocked, linked or not. There is deliberately no account half,
#: unlike the phone form: a true answer must mean "a teacher recorded this
#: address", never "an account holds this address", or the public route
#: becomes an account-existence oracle on a guessable identifier. A link
#: that records a phone beside the email is not reported either, because
#: the email will never link it [BR3.3]. Centre invitations are not
#: consulted, as for the phone form: the role the answer locks has no
#: centre value.
_EMAIL_LOOKUP_QUERY = sa.text(
    """
    SELECT is_student
    FROM (
        SELECT TRUE AS is_student, e.created_at, e.id
        FROM enrollment e
        WHERE e.student_email = :email
          AND e.student_phone IS NULL
          AND e.student_relink_blocked_at IS NULL
        UNION ALL
        SELECT FALSE AS is_student, e.created_at, e.id
        FROM enrollment e
        WHERE e.guardian_email = :email
          AND e.guardian_phone IS NULL
          AND e.guardian_relink_blocked_at IS NULL
    ) seat
    ORDER BY is_student DESC, created_at, id
    LIMIT 1
    """
)


def already_added(session: Session, contact: str | Identifier) -> AlreadyAdded:
    """Report whether a teacher recorded this contact, and nothing more.

    Called before the signup form renders, so the form can lock the
    role [BR4.5]. It no longer pre-fills a name [C-06].

    :param session: The session to query through
    :param contact: The number or address typed into the form; a bare
        string is a canonical phone number
    :return: Existence and the role to lock
    """
    if isinstance(contact, Identifier) and not contact.is_phone:
        row = session.execute(
            _EMAIL_LOOKUP_QUERY, {"email": contact.value}
        ).one_or_none()
    else:
        phone = contact.value if isinstance(contact, Identifier) else contact
        row = session.execute(_LOOKUP_QUERY, {"phone": phone}).one_or_none()

    if row is None:
        return AlreadyAdded(exists=False, role=None)

    return AlreadyAdded(
        exists=True,
        role=SignupRole.STUDENT if row.is_student else SignupRole.GUARDIAN,
    )


@dataclass(frozen=True, slots=True)
class PostalAddress:
    """An address in the four parts sign-up asks for, each optional.

    Optional since 2026-11-29 (owner decision): a person may give some,
    all or none of the parts.

    :ivar house: House or flat, or None
    :ivar road: Road or area, or None
    :ivar city: City or district, or None
    :ivar postcode: Four digits, or None
    """

    house: str | None
    road: str | None
    city: str | None
    postcode: str | None

    def is_empty(self) -> bool:
        """Whether no part was given.

        :return: True when every part is None
        """
        return all(
            part is None for part in (self.house, self.road, self.city, self.postcode)
        )


def create_account(
    session: Session,
    *,
    phone: str | None = None,
    email: str | None = None,
    role: SignupRole,
    self_name: str,
    address: PostalAddress | None = None,
    centre_name: str | None = None,
    now: dt.datetime | None = None,
    username: str | None = None,
) -> AccountCreated:
    """Create an account's rows and commit them, as one transaction.

    :func:`create_account_rows` and a commit, for a caller with nothing
    else to put in the transaction. The signup route does not use it:
    it creates accounts through :func:`complete_signup`, inside the
    transaction that consumes the verified code [C-07].

    :param session: The session to write through
    :param phone: The number this identity is keyed on, or None
    :param email: The address it is keyed on, or None [0032]
    :param role: The claimed role; nothing verifies it [BR4.2]
    :param self_name: The name the person chose for themselves
    :param address: The address, in its four parts, or None
    :param centre_name: The centre's name, for ``COACHING`` only
    :param now: The moment of creation, or None for the clock
    :param username: The account's username, or None [U1: C3]
    :return: The new account and whether it owns batches
    :raises DuplicateNumber: The number or address already has an account
    :raises UsernameUnavailable: The username cannot be claimed
    """
    created = create_account_rows(
        session,
        phone=phone,
        email=email,
        role=role,
        self_name=self_name,
        address=address,
        centre_name=centre_name,
        now=now,
        username=username,
    )
    session.commit()
    return created


def complete_signup(
    session: Session,
    *,
    otp_request_id: uuid.UUID,
    correlation_id: str,
    now: dt.datetime,
    replacement: usernames.Candidate | None = None,
) -> uuid.UUID | None:
    """Create the account a just-verified code's signup draft describes.

    **Called inside the verify transaction and never commits** [C-07]:
    the code is consumed, the account created and the draft removed
    together, or none of them happen. The account takes the draft's id,
    which is the ``account_id`` the signup response reported.

    **A replacement username replaces the draft's** before the account is
    created, inside this same transaction [U1: BR2.5], so if the name
    still cannot be claimed the whole verify rolls back -- the code
    unspent, the draft as it was [BR2.4]. A draft saved before usernames
    existed, with no replacement, creates an account with none [BR2.7].

    :param session: The session the verify is running in
    :param otp_request_id: The code just verified
    :param correlation_id: Ties the audit row to this request
    :param now: The moment of verification
    :param replacement: A judged replacement username, or None
    :return: The new account's id, or None when no live draft is bound
        to the code
    :raises DuplicateNumber: An account appeared for the number since
        the verify read found none
    :raises UsernameUnavailable: The draft's username, or the
        replacement, can no longer be claimed
    """
    draft = take_bound_draft(session, otp_request_id=otp_request_id, now=now)
    if draft is None:
        return None
    username = draft.username
    if replacement is not None:
        set_username(session, draft_id=draft.id, username=replacement.text)
        username = replacement.text
    created = create_account_rows(
        session,
        phone=draft.phone,
        email=draft.email,
        role=SignupRole(draft.role),
        self_name=draft.self_name,
        address=PostalAddress(
            house=draft.address_house,
            road=draft.address_road,
            city=draft.address_city,
            postcode=draft.address_postcode,
        ),
        centre_name=draft.centre_name,
        now=now,
        account_id=draft.id,
        username=username,
    )
    discard(
        session,
        identifier=(
            Identifier(Channel.PHONE, draft.phone)
            if draft.phone
            else Identifier(Channel.EMAIL, draft.email or "")
        ),
    )
    write_audit(
        session,
        created.account_id,
        AuthEvent.ACCOUNT_CREATED,
        correlation_id,
        occurred_at=now,
    )
    if username is not None:
        # By account id only [U1: BR2.8, BR8.4].
        write_audit(
            session,
            created.account_id,
            AuthEvent.USERNAME_SET,
            correlation_id,
            occurred_at=now,
        )
    return created.account_id


def create_account_rows(
    session: Session,
    *,
    phone: str | None = None,
    email: str | None = None,
    role: SignupRole,
    self_name: str,
    address: PostalAddress | None = None,
    centre_name: str | None = None,
    now: dt.datetime | None = None,
    account_id: uuid.UUID | None = None,
    username: str | None = None,
) -> AccountCreated:
    """Create an account, its profile, and an ``Owner`` only for Teacher.

    **Adds to the caller's transaction and does not commit**, so the
    verify path can create the account in the transaction that consumes
    its code [C-07].

    **One transaction** [BR3.3]. ``Profile`` stops being optional the
    moment signup creates one, so an account with no profile row would
    violate the assumption every later reader makes -- and a failure
    between the two writes is exactly how that row gets created. The
    whole body is one ``commit``, and nothing is flushed to the caller
    before it.

    **The self-authored name lands on ``Profile.self_name`` and no
    ``Enrollment.display_name`` is touched** [BR3.1, ADR-010]. There is
    no third name: a teacher keeps seeing what that teacher typed, and
    "which name does a teacher see" stays answered by which table a
    query reads.

    **Existing seats are linked and their decisions left alone**
    [BR5.1]. This is the Unit's central absence.

    **Binds the row-level-security context to the account it just
    created**, because signup is the one write path with no
    authenticated account to bind: see the comment at that line for why
    that is the policy working rather than an exemption from it.

    :param session: The session to write through
    :param phone: The number this identity is keyed on, or None for an
        email-only account [0032]
    :param email: The address it is keyed on, or None
    :param role: The claimed role; nothing verifies it [BR4.2]
    :param self_name: The name the person chose for themselves
    :param address: The address, in its four parts, each optional since
        2026-11-29; None for a caller that is not a person signing up
    :param centre_name: The centre's name, for ``COACHING`` only
    :param now: The moment of creation, or None for the clock
    :param account_id: The id to create the account with, or None for a
        fresh one
    :param username: The username's display form, or None for an account
        created with none [U1: C3, BR2.7]
    :return: The new account and whether it owns batches
    :raises DuplicateNumber: The number or address already has an account
    :raises UsernameUnavailable: The username cannot be claimed [BR2.4]
    :raises ValueError: Neither a number nor an address was given
    """
    moment = now or dt.datetime.now(tz=dt.UTC)
    if phone is None and email is None:
        raise ValueError("an account needs a phone number or an email address")
    contacts = [
        *([Identifier(Channel.PHONE, phone)] if phone is not None else []),
        *([Identifier(Channel.EMAIL, email)] if email is not None else []),
    ]
    # A username no longer of FR1 shape, or reserved since the draft was
    # saved, is one more reason the name cannot be claimed: one answer,
    # one remedy -- ask for another [U1: BR2.4].
    claimed = _claimable(username)
    # Each contact's key BEFORE the account row exists [NFR4.2 LO-5], so a
    # concurrent contact add of the same value waits here rather than on
    # the unique index while holding the key this insert would need. The
    # username key joins the SAME call, last in the order [U1: BR10.1].
    lock_keys(
        session,
        [contact_key(contact) for contact in contacts]
        + ([username_key(claimed.key)] if claimed is not None else []),
    )

    # Asked before inserting, so the refusal is a clean ConflictError
    # rather than a driver IntegrityError the caller has to classify.
    # The unique constraint remains the real guarantee: two concurrent
    # signups on one number both pass this check and the second fails
    # at COMMIT, which is why the handler maps that too.
    clash = sa.or_(
        sa.false(),
        *([Account.phone == phone] if phone is not None else []),
        *([Account.email == email] if email is not None else []),
    )
    existing = session.execute(
        sa.select(Account.id).where(clash).limit(1)
    ).scalar_one_or_none()
    if existing is not None:
        raise DuplicateNumber()

    # The one claim rule, under the username key [U1: BR6.9]. The account
    # being created cannot be a hold's releasing account, so any live
    # hold refuses it, as any account with the key does.
    if claimed is not None and not usernames.claim_allowed(
        session, claimed.key, None, moment
    ):
        raise usernames.UsernameUnavailable()

    account = Account(
        id=account_id or uuid.uuid4(),
        phone=phone,
        email=email,
        created_at=moment,
        username=claimed.text if claimed is not None else None,
        username_key=claimed.key if claimed is not None else None,
    )
    session.add(account)
    try:
        session.flush()
    except sa.exc.IntegrityError as error:
        # A writer that skipped the key meets the backstop [BR10.2].
        if usernames.is_username_clash(error):
            raise usernames.UsernameUnavailable() from error
        raise
    if claimed is not None:
        # Only an expired row can be left on the digest: a live one
        # refused above [BR6.9].
        usernames.clear_hold(session, claimed.key)

    # THE ROW-LEVEL-SECURITY CONTEXT, SET HERE AND NOWHERE ELSE IN THIS
    # UNIT, and it is the one piece of this function that is not
    # obvious.
    #
    # The `profile` policy's WITH CHECK requires the inserted
    # `account_id` to equal the transaction's bound account, and the
    # request middleware binds the AUTHENTICATED account. Signup has
    # none: the account being written is created by this very
    # transaction, a moment ago, and nobody has verified a code for it
    # yet. So the insert is refused by the policy, which is the policy
    # behaving correctly rather than a fault in it.
    #
    # Binding the context to the account just created is what the
    # policy means -- a person may write their OWN profile -- rather
    # than an exemption from it. The alternative, writing this row as
    # the table owner or adding a policy branch for an unbound
    # session, would weaken the one mechanism standing between a
    # teacher and a child's home address [BR3.2, TC-13], and it would
    # weaken it for every future writer rather than for this one.
    #
    # Transaction-local, so it is discarded at the commit below and
    # cannot leak to the next request to borrow this pooled connection.
    set_account_context(session, account.id)

    session.add(
        Profile(
            account_id=account.id,
            self_name=self_name,
            address_house=address.house if address else None,
            address_road=address.road if address else None,
            address_city=address.city if address else None,
            address_postcode=address.postcode if address else None,
        )
    )

    is_teacher = role is SignupRole.TEACHER
    if is_teacher:
        # The row's EXISTENCE is the teacher claim [BR4.1]. No role is
        # recorded on the account, here or anywhere.
        session.add(Owner(account_id=account.id, created_at=moment))

    if role is SignupRole.COACHING:
        create_centre(
            session,
            account_id=account.id,
            name=centre_name or "",
            manager_name=self_name,
            now=moment,
        )
        is_teacher = True

    # Everything teachers and centres recorded against the contact the
    # account was created with: linked, never accepted [BR3.1, BR3.4].
    # The phone-only `link_phone_seats` this replaced is gone [BR3.9].
    for contact in contacts:
        match_contact(session, account_id=account.id, contact=contact)

    return AccountCreated(account_id=account.id, is_teacher=is_teacher)


def _claimable(username: str | None) -> usernames.Candidate | None:
    """Judge the username an account is to be created with.

    :param username: The display form, or None
    :return: The candidate, or None when there is no username
    :raises UsernameUnavailable: It no longer passes FR1 [BR2.4]
    """
    if username is None:
        return None
    if usernames.refusal_of(username) is not None:
        raise usernames.UsernameUnavailable()
    return usernames.judge(username)
