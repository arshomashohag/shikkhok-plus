"""One deletion, two callers, and the refusal that comes first.

**Both deletion paths reach this module** [BR3.1]. The in-app route and
the external route call :func:`delete_account`; neither reimplements it.
Two implementations drift, and the one that drifts is the external route
-- used less, tested less, and the one Play requires.

What the function does, in order, with every destructive step in one
transaction (:func:`delete_account`'s own docstring describes the
second commit point, on the branch where no account exists):

1. **Retire every batch the account owns** [BR1.6, amended 2026-10-28].
   Each stays as its students' history: marked inactive, so no new fee
   falls due, and stripped of the teacher's name and payment number, so
   nothing of the departed teacher remains and no payment goes to a
   number that no longer answers. ``0010`` set ``owner.account_id`` to
   ``SET NULL``, so the account's removal unlinks rather than destroys.
2. **Delete the rows this account owns** that the manifest marks
   ``HARD_DELETE``. Reviews go first and go whole: every review the
   account wrote, and every review of a solo teacher's listed classes,
   with its reply and every report on either, whoever filed it, so no
   report is left naming nothing [T7-f]. Join requests go the same way:
   every request the account sent and every request its solo owner
   received, with both parties' inbox items [H5]. A solo teacher's photos are
   read first, and every bucket prefix they may have and every ``/m/``
   path they were served at is queued for deletion in this transaction:
   the rows are the only record of which objects exist [H3 Review
   Focus 5].
3. **Delete the account row.** Everything else follows from the database
   constraints: ``SET NULL`` on the references ``0007`` fixed, so the
   enrollments, payment claims and queued submissions survive with their
   links cleared; ``CASCADE`` on those whose tables are ``HARD_DELETE``.

**Step 3 is what makes step 2 look redundant, and it is not.** Most of
the account-scoped hard-delete tables would cascade anyway. They are
deleted explicitly because the explicit statement is what the absence
test observes, and because a constraint is one migration away from
changing while this module would go on reading as though it had not.
The destination-scoped tables -- ``otp_request``, the staging outbox
and ``pending_signup`` -- cascade from nothing at all, because they are
keyed on the number or the address rather than on the account, and they
are exactly the rows a deletion must remove: a code and a contact
sitting together.

**The scoping map is the part that has to be exhaustive.** A disposition
says WHAT happens to a table's rows; it cannot say WHICH rows belong to
the account being deleted, and the answers in play are enumerated by
:class:`Scope` rather than counted here. That is declared in
:data:`HARD_DELETE_SCOPES` and asserted complete against ``DISPOSITIONS``
by a test, so a table added later with ``HARD_DELETE`` and no scoping
decision fails rather than being silently skipped.

The map also carries the tables deletion considered and deliberately
does NOT touch, which is why its name is wider than its contents
suggest. Those entries are ``Scope.NOT_PERSONAL``, they are pinned to a
matching ``Disposition.NOT_PERSONAL`` by a cross-check test, and the
reason each one is left alone is written in its ``note`` -- the most
load-bearing of which is that clearing a number's rate-limit counters on
request would make the public deletion route the way to reset the abuse
ceilings protecting that number.
"""

from __future__ import annotations

import datetime as dt
import enum
import uuid
from dataclasses import dataclass
from typing import Final

import sqlalchemy as sa
from sqlalchemy.orm import Session

from app.accounts.identifier import Channel, Identifier
from app.accounts.usernames import place_hold
from app.db.advisory import account_key, contact_key, lock_keys, username_key
from app.governance.dispositions import DISPOSITIONS, Disposition
from app.hub.enquiries import forget as enquiries
from app.hub.media import objects
from app.hub.media.storage import (
    archive_prefix,
    public_prefix,
    quarantine_key,
    staged_prefix,
)
from app.hub.public import invalidation
from app.reviews import forget
from app.students.service import block_relinking
from app.teaching.unassign import unassign_member

__all__ = [
    "HARD_DELETE_SCOPES",
    "DeletionResult",
    "Scope",
    "delete_account",
    "hard_delete_tables",
]


class Scope(enum.Enum):
    """How a table's rows are identified as belonging to one person.

    The distinction is load-bearing: a table whose rows are keyed on the
    phone number is NOT reached by deleting the account row, however its
    foreign keys are configured, because it has none. No count is stated
    here, because a count in a comment is a claim nothing checks and
    this docstring read "Three answers" against four members for as long
    as ``NOT_PERSONAL`` existed.
    """

    #: Reached by an account id column, named per entry.
    ACCOUNT_COLUMN = "account_column"

    #: Reached by the phone number. Survives the account row, so it must
    #: be deleted explicitly and BEFORE the account row is gone, while
    #: the number is still known.
    PHONE_COLUMN = "phone_column"

    #: Reached by cascading from a table this module deletes directly.
    VIA_CASCADE = "via_cascade"

    #: Reached through ``owner``: the rows hanging off an owner row that
    #: belongs to this account AND is a solo teacher's. The ``owner`` row
    #: itself is never deleted (``0010`` clears its account link and the
    #: batches beneath it stay as history), so a cascade never reaches
    #: these rows and they are deleted explicitly. A coaching centre's
    #: owner row has no account, so a manager's deletion never matches it.
    SOLO_OWNER = "solo_owner"

    #: Belongs to no person. A counter, a job's telemetry. Deleting
    #: these on a person's request would destroy operational state
    #: shared by every user.
    NOT_PERSONAL = "not_personal"


@dataclass(frozen=True, slots=True)
class _Target:
    """One hard-delete table's scoping decision.

    :ivar scope: How its rows are identified
    :ivar column: The column to match on, for the two column scopes
    :ivar note: Why, for the reader who finds this list surprising
    """

    scope: Scope
    column: str | None
    note: str


#: Every ``HARD_DELETE`` table and how deletion reaches its rows, plus
#: the ``NOT_PERSONAL`` tables deletion considered and leaves standing.
#:
#: **Asserted complete against ``DISPOSITIONS``** by
#: ``tests/governance/test_deletion.py``, in both directions: a
#: hard-delete table missing from here fails, and an entry here naming a
#: table that is neither hard-delete nor ``NOT_PERSONAL`` fails too. The
#: first direction is the one that keeps a child's data: a table added
#: two units later with no scoping decision would otherwise be skipped
#: in silence.
#:
#: The ``NOT_PERSONAL`` entries are not an escape hatch from that gate.
#: Each is pinned to a ``Disposition.NOT_PERSONAL`` in the other
#: manifest by
#: ``test_not_personal_scoping_and_not_personal_disposition_agree``, so
#: listing a table here cannot exempt it from having its deletion
#: behaviour declared -- it only moves the declaration to the value that
#: says a deletion does nothing. That cross-check is the control whose
#: absence let ``rate_limit_counter`` carry ``HARD_DELETE`` here while
#: the published policy told parents the counters were removed with
#: their account.
HARD_DELETE_SCOPES: Final[dict[str, _Target]] = {
    "account": _Target(
        scope=Scope.ACCOUNT_COLUMN,
        column="id",
        note="The row itself, deleted last so the cascades fire once.",
    ),
    "profile": _Target(
        scope=Scope.ACCOUNT_COLUMN,
        column="account_id",
        note="Self-authored and owner-private; nobody else has a claim.",
    ),
    "refresh_token": _Target(
        scope=Scope.ACCOUNT_COLUMN,
        column="account_id",
        note="Credentials. Nothing survives the account they authenticate.",
    ),
    "hidden_batch_preference": _Target(
        scope=Scope.ACCOUNT_COLUMN,
        column="account_id",
        note="The viewer's own interface preference, visible to nobody else.",
    ),
    "reminder_event": _Target(
        scope=Scope.ACCOUNT_COLUMN,
        column="sent_by_account_id",
        note=(
            "The record that a TEACHER nudged someone. Reachable only "
            "after the batch refusal passes, like `owner`."
        ),
    ),
    "payment_method": _Target(
        scope=Scope.VIA_CASCADE,
        column=None,
        note="Cascades from `owner`, which this module deletes.",
    ),
    "notification": _Target(
        scope=Scope.ACCOUNT_COLUMN,
        column="account_id",
        note="The account's own inbox, addressed to nobody else.",
    ),
    "account_client": _Target(
        scope=Scope.ACCOUNT_COLUMN,
        column="account_id",
        note="Which app the account uses; it describes nobody else.",
    ),
    "help_ticket": _Target(
        scope=Scope.ACCOUNT_COLUMN,
        column="requester_account_id",
        note="The account's own questions to support.",
    ),
    "help_message": _Target(
        scope=Scope.VIA_CASCADE,
        column=None,
        note="Cascades from `help_ticket`, which this module deletes.",
    ),
    "mfa_factor": _Target(
        scope=Scope.ACCOUNT_COLUMN,
        column="account_id",
        note="A credential. Nothing survives the account it protects.",
    ),
    "mfa_recovery_code": _Target(
        scope=Scope.ACCOUNT_COLUMN,
        column="account_id",
        note="Hashed recovery codes for that credential.",
    ),
    "otp_request": _Target(
        scope=Scope.PHONE_COLUMN,
        column="phone",
        note=(
            "Keyed on the NUMBER, not the account, so no constraint "
            "reaches it. It holds a phone number beside a code hash and "
            "is precisely what a deletion must remove."
        ),
    ),
    "staging_sms_outbox": _Target(
        scope=Scope.PHONE_COLUMN,
        column="phone",
        note=(
            "Also keyed on the number, and it holds a phone number and "
            "an OTP together in plaintext. It must never hold a row in "
            "production; deleted here regardless, because 'must never' "
            "is not a reason to skip the statement."
        ),
    ),
    "pending_signup": _Target(
        scope=Scope.PHONE_COLUMN,
        column="phone",
        note=(
            "A signup form keyed on the NUMBER, like `otp_request`, so no "
            "account constraint reaches it. Normally gone once the number "
            "signs in; deleted here for the draft submitted after that."
        ),
    ),
    "verify_attempt": _Target(
        scope=Scope.VIA_CASCADE,
        column=None,
        note="Cascades from `otp_request`, which this module deletes.",
    ),
    "rate_limit_counter": _Target(
        scope=Scope.NOT_PERSONAL,
        column=None,
        note=(
            "Keyed on a scope VALUE, which for some scopes is a phone "
            "number -- and it is still not deleted. These counters are "
            "the abuse control: clearing a number's counters on request "
            "would make the deletion route the way to reset the ceilings "
            "protecting it. They expire on their own 48-hour window "
            "instead [DESIGN-7]."
        ),
    ),
    "owner_listing": _Target(
        scope=Scope.SOLO_OWNER,
        column="owner_id",
        note=(
            "A solo teacher's public profile. `owner` is retained, so no "
            "cascade fires; deleted by owner, and a centre's survives."
        ),
    ),
    "hub_feedback": _Target(
        scope=Scope.SOLO_OWNER,
        column="owner_id",
        note=(
            "A solo teacher's answers to the demand question. `owner` is "
            "retained, so no cascade fires; a centre's answers survive, and "
            "the answering manager's id is cleared by its foreign key."
        ),
    ),
    "batch_listing": _Target(
        scope=Scope.SOLO_OWNER,
        column="owner_id",
        note=(
            "A solo teacher's public class pages. The batch itself stays "
            "as its students' history; only the publication goes."
        ),
    ),
    "listing_media": _Target(
        scope=Scope.SOLO_OWNER,
        column="owner_id",
        note=(
            "A solo teacher's hub photos. `owner` is retained, so no cascade "
            "fires; deleted by owner, and a centre's photos survive a manager. "
            "Their bucket objects and `/m/` paths are queued first."
        ),
    ),
    "review": _Target(
        scope=Scope.ACCOUNT_COLUMN,
        column="author_account_id",
        note=(
            "A guardian's own review, and every review of a solo teacher's "
            "batch listings, forgotten with their replies and every report on "
            "either before the listings' `ON DELETE CASCADE` could fire."
        ),
    ),
    "review_reply": _Target(
        scope=Scope.VIA_CASCADE,
        column=None,
        note=(
            "Cascades from `review`. A centre's reply survives a manager's "
            "deletion, its writer cleared by its foreign key."
        ),
    ),
    "listing_enquiry": _Target(
        scope=Scope.ACCOUNT_COLUMN,
        column="enquirer_account_id",
        note=(
            "A join request the account sent. A solo owner's received "
            "requests, and the inbox items of both parties, are removed "
            "first by `app.hub.enquiries.forget`: the `owner` row stays, so "
            "its cascade never fires."
        ),
    ),
    "media_object_task": _Target(
        scope=Scope.NOT_PERSONAL,
        column=None,
        note=(
            "Bucket prefixes named by random ids, purged a week after they are "
            "done. A deletion enqueues rows here rather than removing any."
        ),
    ),
    "hub_report": _Target(
        scope=Scope.ACCOUNT_COLUMN,
        column="reporter_account_id",
        note=(
            "A complaint the account filed; nobody else has a claim on it. "
            "Complaints about a forgotten review or reply go with it."
        ),
    ),
    "hub_report_guest_contact": _Target(
        scope=Scope.PHONE_COLUMN,
        column="phone",
        note=(
            "A guest reporter's contact [0055], keyed on the NUMBER or the "
            "address like `otp_request`: no account owns a guest's report, "
            "so no constraint reaches it. The report itself names nobody "
            "and stays; only the contact goes."
        ),
    ),
    "cdn_invalidation": _Target(
        scope=Scope.NOT_PERSONAL,
        column=None,
        note=(
            "Edge-cache paths built from public slugs, sent and purged within "
            "seven days. A deletion enqueues rows here rather than removing any."
        ),
    ),
    "hub_page_view": _Target(
        scope=Scope.NOT_PERSONAL,
        column=None,
        note=(
            "One count per public page per day, naming no reader. A deletion "
            "leaves it; a page that stops being public is counted no more, "
            "and its counts age out after twelve months."
        ),
    ),
    "hub_moderation_event": _Target(
        scope=Scope.NOT_PERSONAL,
        column=None,
        note=(
            "A closed-vocabulary record that moderation acted, holding no "
            "free text and no name; the admin link clears on its own."
        ),
    ),
    "bd_area": _Target(
        scope=Scope.NOT_PERSONAL,
        column=None,
        note=(
            "A fixed list of Bangladesh's divisions, districts, upazilas, "
            "city corporations and metropolitan thanas. It names no person, "
            "so a person's deletion has nothing in it to remove."
        ),
    ),
    "room": _Target(
        scope=Scope.NOT_PERSONAL,
        column=None,
        note=(
            "A centre's name for one of its rooms. It names no person, so "
            "a person's deletion has nothing in it to remove."
        ),
    ),
    "job_heartbeat": _Target(
        scope=Scope.NOT_PERSONAL,
        column=None,
        note=(
            "One row per scheduled job. It names no person and holds no "
            "identifier; deleting it on a person's request would destroy "
            "the freshness signal for every user."
        ),
    ),
}


@dataclass(frozen=True, slots=True)
class DeletionResult:
    """What one deletion did.

    :ivar existed: Whether an account with that number existed
    :ivar rows_deleted: Rows removed per table, for the audit trail
    """

    existed: bool
    rows_deleted: dict[str, int]


#: Retires every batch an account owns, in the deletion's transaction.
_RETIRE_OWNED_BATCHES: Final = sa.text(
    "UPDATE batch SET active = false, teacher_display_name = NULL, "
    "collection_number = NULL, collection_channel = NULL "
    "WHERE owner_id IN (SELECT id FROM owner WHERE account_id = :account_id)"
)


#: Ends every live centre membership the account holds [0022], in the
#: deletion's transaction. The record stays as the centre's own -- the
#: name and number its manager typed -- while ``SET NULL`` clears the
#: link to the account; ending it first means signing up again on the
#: number cannot relink it, because only an unrevoked offer links.
_END_MEMBERSHIPS: Final = sa.text(
    "UPDATE owner_member SET revoked_at = now() "
    "WHERE account_id = :account_id AND revoked_at IS NULL"
)


#: The slugs of the solo owners' listings that are public right now, read
#: before the listings go so their pages can be evicted from the edge.
_PUBLISHED_SOLO_SLUGS: Final = sa.text(
    "SELECT l.slug FROM owner_listing l JOIN owner o ON o.id = l.owner_id "
    "WHERE o.account_id = :account_id AND o.kind = 'teacher' "
    "AND l.status = 'published' AND l.slug IS NOT NULL ORDER BY l.slug"
)

#: The public slugs of the centres that name this account's member on
#: their pages, read before the memberships end so those pages can be
#: evicted: the same exposure as a member withdrawing consent.
_NAMING_CENTRE_SLUGS: Final = sa.text(
    "SELECT DISTINCT l.slug FROM owner_member m "
    "JOIN owner_listing l ON l.owner_id = m.owner_id "
    "WHERE m.account_id = :account_id AND m.revoked_at IS NULL "
    "AND m.decision = 'accepted' AND m.public_name_consent_at IS NOT NULL "
    "AND l.status = 'published' AND l.slug IS NOT NULL ORDER BY l.slug"
)

#: The solo owners' rows, locked before their photos as an upload and an
#: approval lock them, so no photo is added or approved between the read
#: below and the delete.
_LOCK_SOLO_OWNERS: Final = sa.text(
    "SELECT id FROM owner WHERE account_id = :account_id AND kind = 'teacher' "
    "ORDER BY id FOR UPDATE"
)

#: The solo owners' photos, read and locked before the rows go: a row is
#: the only record of which objects and which ``/m/`` path a photo has.
_SOLO_MEDIA: Final = sa.text(
    "SELECT m.id, m.status::text AS status, m.public_key, m.created_at "
    "FROM listing_media m JOIN owner o ON o.id = m.owner_id "
    "WHERE o.account_id = :account_id AND o.kind = 'teacher' "
    "ORDER BY m.id FOR UPDATE OF m"
)

#: The solo owners' listings, locked before their join requests: a send holds
#: its listing ``FOR SHARE`` until it commits, so a request sent before this
#: lock is visible to ``for_account`` and one sent after it finds the listing
#: gone [H5 T7 review]. Listing, then request, then inbox.
_LOCK_SOLO_LISTINGS: Final = sa.text(
    "SELECT l.owner_id FROM owner_listing l JOIN owner o ON o.id = l.owner_id "
    "WHERE o.account_id = :account_id AND o.kind = 'teacher' "
    "ORDER BY l.owner_id FOR UPDATE OF l"
)

#: The reviews the account wrote, locked in id order before ``forget``.
_LOCK_AUTHORED_REVIEWS: Final = sa.text(
    "SELECT id FROM review WHERE author_account_id = :account_id ORDER BY id FOR UPDATE"
)

#: The reviews of the solo owners' batch listings, locked in id order
#: before ``forget``.
#:
#: Unlike a join request's send, a review written after this lock needs no
#: owner-listing lock. Its insert key-shares its ``batch_listing`` row, so
#: it either commits first and goes with that row's cascade below, or meets
#: the row gone and fails its foreign key, rendered as 409 ``CONFLICT``.
#: Nothing can attach to it first: review inbox items are keyed on the
#: batch or the owner, never the review, and a report is filed only on a
#: review ``hub_public_review`` shows, which a new, pending one is not.
_LOCK_SOLO_OWNER_REVIEWS: Final = sa.text(
    "SELECT r.id FROM review r "
    "JOIN batch_listing bl ON bl.batch_id = r.batch_id "
    "JOIN owner o ON o.id = bl.owner_id "
    "WHERE o.account_id = :account_id AND o.kind = 'teacher' "
    "ORDER BY r.id FOR UPDATE OF r"
)

#: The live memberships whose future classes a deletion frees first.
_LIVE_MEMBERSHIPS: Final = sa.text(
    "SELECT id FROM owner_member WHERE account_id = :account_id AND revoked_at IS NULL"
)

#: The account's contacts and username key, read again under its advisory
#: key [U2: NFR3.1; U1: BR7.5]. Without the key here a deletion would leave
#: no hold, and the name would be free the moment the row went.
_HELD_CONTACTS: Final = sa.text(
    "SELECT id, phone, email, username_key FROM account WHERE id = :account_id"
)

#: The replacement codes the account asked for [U2: NFR3.2].
_REPLACEMENT_CODES: Final = sa.text(
    "DELETE FROM otp_request WHERE requested_by_account_id = :account_id"
)

#: The account's live memberships, locked in ascending id order before
#: any legacy statement touches them [U2: NFR4.2 LO-2].
_LOCK_LIVE_MEMBERSHIPS: Final = sa.text(
    "SELECT id FROM owner_member WHERE account_id = :account_id "
    "AND revoked_at IS NULL ORDER BY id FOR UPDATE"
)


def delete_account(session: Session, destination: str | Identifier) -> DeletionResult:
    """Delete the account registered to a number or address, or report it absent.

    **Idempotent by nature, not by a lookup-then-delete guard** [BR1.4].
    A second request for a number that no longer has an account reports
    success and writes nothing. Implemented as "delete, count what went"
    rather than "check, then delete", because the latter is a race
    between two requests and the DELETE is already idempotent: deleting
    zero rows is a success.

    **Every DESTRUCTIVE step happens in one transaction**, and there
    are **two commit points, not one**. The common path -- an account
    exists -- deletes the phone-scoped rows, the account-scoped rows and
    the account row itself, then commits once at the end: a partial
    deletion is the outcome neither the user nor the teacher whose
    records hang off the chain can live with, so none of it is visible
    until all of it is.

    The second commit is the early return taken when **no account is
    registered to the number**, and it is safe for a reason worth
    stating rather than inferring. By that point the function has run
    only the phone-scoped deletes, which are a complete unit of work in
    their own right: ``otp_request`` and the staging outbox hold a
    number beside a code and are keyed on the number alone, so they are
    exactly the rows a deletion of a numberless account must still
    remove, and removing them commits nothing that a later step could
    contradict. Nothing destructive follows it -- the branch returns
    immediately -- so there is no window in which half a deletion is
    durable. **A reader must not generalise from it**: moving any
    account-scoped work above that return would turn a safe early commit
    into the partial deletion this function exists to avoid.

    A teacher's batches are retired inside the same transaction, before
    the account row goes, so a failure leaves them exactly as they were.

    **Both destinations go** [0032]. An account may hold a phone number,
    an email address or both; the destination-scoped tables are cleared
    for every one the account holds and for the one the request named,
    so a code or a draft for either cannot outlive the account.

    :param session: The session to work through
    :param destination: The number or address whose account is being
        deleted; a bare string is a phone number
    :return: What was deleted
    """
    identifier = (
        destination
        if isinstance(destination, Identifier)
        else Identifier(Channel.PHONE, destination)
    )
    row = session.execute(
        sa.text(
            "SELECT id, phone, email FROM account "  # noqa: S608
            f"WHERE {identifier.column} = :value"
        ),
        {"value": identifier.value},
    ).one_or_none()
    account_id: uuid.UUID | None = row.id if row else None
    if account_id is not None:
        # The account's key, then a re-read under it, then every contact's
        # key [U2: NFR3.1, NFR4.2 LO-1, LO-3]. A contact added between the
        # read above and the key is seen here, so its codes and drafts go
        # too; a concurrent deletion that finished first leaves nothing,
        # and this one takes the absent branch below.
        lock_keys(session, [account_key(account_id)])
        row = session.execute(_HELD_CONTACTS, {"account_id": account_id}).one_or_none()
        if row is None:
            account_id = None
        else:
            # The username's key joins the contacts' in ONE call, last in
            # the order [U1: BR10.1], so a claim of the name waits for this
            # deletion and then meets its hold.
            lock_keys(
                session,
                [
                    contact_key(kind, value)
                    for kind, value in (("phone", row.phone), ("email", row.email))
                    if value is not None
                ]
                + ([username_key(row.username_key)] if row.username_key else []),
            )
    phones = {identifier.value} if identifier.is_phone else set()
    emails = set() if identifier.is_phone else {identifier.value}
    if row is not None:
        phones |= {row.phone} - {None}
        emails |= {row.email} - {None}

    rows_deleted: dict[str, int] = {}

    # The destination-scoped tables go FIRST, while the number and the
    # address are still known and before the account row disappears.
    # Nothing reaches them by constraint, so an ordering mistake here is
    # a silent leak of a phone number or an address sitting beside a code.
    for table, target in sorted(HARD_DELETE_SCOPES.items()):
        if target.scope is not Scope.PHONE_COLUMN:
            continue
        removed = 0
        for phone in sorted(phones):
            removed += _delete_where(session, table, target, phone=phone)
        for email in sorted(emails):
            removed += _delete_where(
                session, table, _Target(Scope.PHONE_COLUMN, "email", ""), phone=email
            )
        rows_deleted[table] = removed

    if account_id is None:
        session.commit()
        return DeletionResult(existed=False, rows_deleted=rows_deleted)

    # A replacement code this account asked for names a destination it
    # typed; `SET NULL` on its requester would leave that destination
    # beside a code with nobody to own it [U2: NFR3.2].
    rows_deleted["otp_request"] += (
        session.connection()
        .execute(_REPLACEMENT_CODES, {"account_id": account_id})
        .rowcount
    )

    # Every link the account held is marked, so whoever verifies its phone
    # or its email next is never handed the seat [U2: NFR3.1]. Its seat
    # rows are locked in ascending id order, then its live memberships,
    # before any legacy statement [NFR4.2 LO-2, LO-3].
    rows_deleted["enrollment_relink_blocked"] = block_relinking(
        session, account_id=account_id
    )
    session.execute(_LOCK_LIVE_MEMBERSHIPS, {"account_id": account_id})

    # A teacher's batches stay with their students [BR1.6 amended].
    # Retired before the account row goes, in the same transaction.
    session.execute(_RETIRE_OWNED_BATCHES, {"account_id": account_id})
    # Centres naming this member on their public pages are evicted with
    # the memberships' end, in this transaction.
    for (slug,) in session.execute(_NAMING_CENTRE_SLUGS, {"account_id": account_id}):
        invalidation.enqueue(
            session, invalidation.owner_paths(slug), dt.datetime.now(tz=dt.UTC)
        )
    for (member_id,) in session.execute(_LIVE_MEMBERSHIPS, {"account_id": account_id}):
        unassign_member(session, member_id=member_id)
    session.execute(_END_MEMBERSHIPS, {"account_id": account_id})

    # Reviews are forgotten whole -- the review, its reply and every report
    # on either, whoever filed it -- before any statement below can remove
    # one behind `forget`'s back: the author's own delete in the loop, or
    # the `batch_listing -> review` cascade of a solo teacher's listings
    # [T7-f]. Each step locks its reviews before `forget` runs, as the
    # author's delete does, and before any report row [T5-e].
    #
    # One rare cycle is left to the retry, not to lock order. A review
    # forget here deletes OTHER accounts' reports on the review, while the
    # generic loop below deletes this account's own reports (`hub_report`
    # by `reporter_account_id`) without locking the review each names.
    # Take an account that is both a solo teacher and a centre manager,
    # deleted while the author of a review of its centre is deleted too,
    # the two sharing a join request. The author's review forget deletes,
    # and so holds, a report the manager filed on the author's review. The
    # manager's `for_account` locks the shared request, then its generic
    # loop's `hub_report` delete waits on that report; the author's
    # `for_account` waits on the request the manager holds. PostgreSQL ends
    # it with `40P01`, and `run_with_retry` around both deletion routes
    # re-runs the losing side [U2: NFR4.3].
    reviews_forgotten = _forget_authored_reviews(
        session, account_id, dt.datetime.now(tz=dt.UTC)
    ) + _forget_solo_owner_reviews(session, account_id, dt.datetime.now(tz=dt.UTC))

    # Join requests, sent and received, are forgotten whole -- the row and
    # both parties' inbox items -- before the loop below deletes this
    # account's own inbox, so the requests are locked before any item about
    # them, as a close and a withdrawal lock them [F7]. One statement in id
    # order, so two deletions holding each other's requests never wait in a
    # cycle [H4 T10-a]. The solo owner's received requests are collected
    # here because `owner` is retained and its cascade never fires; they go
    # in this transaction, with the listing [H5 Task 3 review]. The listing
    # is locked first, so no send can add one between this and the delete.
    session.execute(_LOCK_SOLO_LISTINGS, {"account_id": account_id})
    enquiries_forgotten = enquiries.for_account(session, account_id)

    for table, target in sorted(HARD_DELETE_SCOPES.items()):
        if target.scope is not Scope.ACCOUNT_COLUMN or table == "account":
            continue
        rows_deleted[table] = _delete_where(
            session, table, target, account_id=account_id
        )
    # A review its author wrote after the lock above can only be pending,
    # so nobody could report it; the loop's own statement removed it.
    rows_deleted["review"] += reviews_forgotten
    # The loop found none of them: they were forgotten above, and no new
    # one can appear in between, because a send takes this account's key
    # (held since the start) before it inserts, and `send` is the only
    # writer of new requests.
    rows_deleted["listing_enquiry"] += enquiries_forgotten

    # The deletion hold [U1: BR7.5]: 30 days, a keyed digest only, and no
    # releasing account, so nobody -- this person included -- can take the
    # name and stand in for its owner before it expires. In this one
    # transaction, before the account row goes, so it commits with the
    # deletion or not at all; idempotent on the digest, so the bounded
    # retry around deletion places it once [NFR4.3].
    if row is not None and row.username_key:
        place_hold(
            session,
            row.username_key,
            releasing_account_id=None,
            now=dt.datetime.now(tz=dt.UTC),
        )

    # A solo teacher's publication. `owner` stays, so nothing cascades.
    # Its cached pages are evicted in this transaction, so they go with
    # the deletion or not at all.
    for (slug,) in session.execute(_PUBLISHED_SOLO_SLUGS, {"account_id": account_id}):
        invalidation.enqueue(
            session, invalidation.owner_paths(slug), dt.datetime.now(tz=dt.UTC)
        )
    # Its photos' objects and `/m/` paths, read before the rows go and
    # queued in this transaction [H3 Review Focus 5].
    _enqueue_solo_media(session, account_id, dt.datetime.now(tz=dt.UTC))
    for table, target in sorted(HARD_DELETE_SCOPES.items()):
        if target.scope is Scope.SOLO_OWNER:
            rows_deleted[table] = _delete_solo_owner_rows(
                session, table, target, account_id
            )

    # LAST, so the SET NULL and CASCADE constraints fire against a
    # schema the explicit deletes have already emptied where they must.
    # `session.connection().execute` rather than `session.execute`, and
    # the difference is typing rather than behaviour: the former is
    # annotated to return `CursorResult`, which carries `rowcount`,
    # while the latter returns the generic `Result`, which does not.
    # The counts this function returns are the deletion's own record of
    # what it removed, so reading them is not optional.
    rows_deleted["account"] = (
        session.connection()
        .execute(
            sa.text("DELETE FROM account WHERE id = :account_id"),
            {"account_id": account_id},
        )
        .rowcount
    )

    session.commit()
    return DeletionResult(existed=True, rows_deleted=rows_deleted)


def _forget_authored_reviews(
    session: Session, account_id: uuid.UUID, now: dt.datetime
) -> int:
    """Forget every review the account wrote, with its reply and reports.

    The reviews are locked first, in id order, because ``forget`` takes no
    lock of its own: an owner's reply delete and a moderation decision
    lock a review before its reply and its reports, and so does this
    [T5-e]. ``forget`` evicts the pages of the reviews that were visible.
    Commits nothing.

    :param session: The deletion's session, inside its transaction
    :param account_id: The account being deleted
    :param now: The moment of the deletion
    :return: How many reviews were forgotten
    """
    ids = list(session.scalars(_LOCK_AUTHORED_REVIEWS, {"account_id": account_id}))
    forget.forget(session, ids, now)
    return len(ids)


def _forget_solo_owner_reviews(
    session: Session, account_id: uuid.UUID, now: dt.datetime
) -> int:
    """Forget every review of the account's solo listings, with replies and reports.

    Runs before :func:`_delete_solo_owner_rows`: deleting a batch listing
    cascades to its reviews, which would leave every report on them and
    on their replies naming nothing [T7-f]. Locked in id order before
    ``forget``, as :func:`_forget_authored_reviews` is. A centre's listings
    have no account, so a manager's deletion matches none. Commits nothing.

    :param session: The deletion's session, inside its transaction
    :param account_id: The account being deleted
    :param now: The moment of the deletion
    :return: How many reviews were forgotten
    """
    ids = list(session.scalars(_LOCK_SOLO_OWNER_REVIEWS, {"account_id": account_id}))
    forget.forget(session, ids, now)
    return len(ids)


def _enqueue_solo_media(
    session: Session, account_id: uuid.UUID, now: dt.datetime
) -> None:
    """Queue the deletion of every object the account's solo photos have.

    Runs before ``listing_media`` is deleted, because the rows are the only
    record of the prefixes. Every photo has ``quarantine/``, ``staged/`` and
    ``archive/`` queued whatever its status -- a held photo has no key but
    still has its variants and its archive, and a prefix with no object
    under it costs the drain one empty listing. An approved photo also has
    ``public/{key}/`` queued and ``/m/{key}/{w}.webp`` evicted. A photo still
    uploading has ``quarantine/`` and ``staged/`` queued again for when its
    upload window closes, as a withdrawal does, so a late upload is removed.

    The owner rows are locked first, then the photos, in the order an
    upload and an approval take them, so no photo appears or gains a key
    between this read and the delete. Commits nothing.

    :param session: The deletion's session, inside its transaction
    :param account_id: The account being deleted
    :param now: The moment of the deletion
    :return: None
    """
    session.execute(_LOCK_SOLO_OWNERS, {"account_id": account_id})
    photos = session.execute(_SOLO_MEDIA, {"account_id": account_id}).all()
    prefixes: list[str] = []
    paths: list[str] = []
    for photo in photos:
        prefixes += [
            quarantine_key(photo.id),
            staged_prefix(photo.id),
            archive_prefix(photo.id),
        ]
        if photo.public_key is not None:
            prefixes.append(public_prefix(photo.public_key))
            paths += invalidation.media_paths(photo.public_key)
    objects.enqueue(session, prefixes, now)
    for photo in photos:
        if photo.status in objects.IN_FLIGHT:
            objects.enqueue_upload_window(session, photo.id, photo.created_at, now)
    if paths:
        invalidation.enqueue(session, paths, now)


def _delete_solo_owner_rows(
    session: Session, table: str, target: _Target, account_id: uuid.UUID
) -> int:
    """Delete a table's rows for the solo owners an account holds.

    The names come from :data:`HARD_DELETE_SCOPES`, never from input.
    ``kind = 'teacher'`` is stated although a centre has no account, so
    the rule survives a constraint changing.

    :param session: The session to write through
    :param table: The table to delete from
    :param target: Its scoping decision
    :param account_id: The account being deleted
    :return: How many rows were removed
    :raises ValueError: The target names no column to match on
    """
    if target.column is None:
        raise ValueError(f"{table} has no column to match on")
    statement = sa.text(
        f"DELETE FROM {table} WHERE {target.column} IN "  # noqa: S608
        "(SELECT id FROM owner WHERE account_id = :account_id "
        "AND kind = 'teacher')"
    )
    return session.connection().execute(statement, {"account_id": account_id}).rowcount


def _delete_where(
    session: Session,
    table: str,
    target: _Target,
    *,
    account_id: uuid.UUID | None = None,
    phone: str | None = None,
) -> int:
    """Delete one table's rows for one person, returning the count.

    The table and column names come from :data:`HARD_DELETE_SCOPES`, a
    module constant, and never from request input -- which is what makes
    the interpolation below safe. Identifiers cannot be bound as
    parameters in PostgreSQL, so there is no alternative shape; the
    control is that the values are literals in this file.

    :param session: The session to write through
    :param table: The table to delete from
    :param target: Its scoping decision
    :param account_id: The account, for an account-scoped table
    :param phone: The number, for a phone-scoped table
    :return: How many rows were removed
    :raises ValueError: The target names no column to match on
    """
    if target.column is None:
        raise ValueError(f"{table} has no column to match on")

    value = account_id if target.scope is Scope.ACCOUNT_COLUMN else phone
    statement = sa.text(
        f"DELETE FROM {table} WHERE {target.column} = :value"  # noqa: S608
    )
    # See the note at the `account` delete: the connection-level call is
    # the one typed to carry `rowcount`.
    return session.connection().execute(statement, {"value": value}).rowcount


def hard_delete_tables() -> set[str]:
    """Every table the manifest marks ``HARD_DELETE``.

    Derived rather than listed, so the completeness assertion in the
    test suite reads the same source this module does.

    :return: The table names
    """
    return {
        table
        for table, governance in DISPOSITIONS.items()
        if governance.disposition is Disposition.HARD_DELETE
    }
