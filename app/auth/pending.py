"""The signup draft: what a person typed, held until they prove the number.

**Verify first, create second** [C-07]. Signup used to create the
account, its profile, its ``Owner`` and its centre before anyone proved
they held the number, and answered an existing number with a 409. That
made the route an existence oracle -- the thing the sign-in path was
built never to be -- and let anyone squat a stranger's number with a
name, an address and a role of their choosing, which the real owner
then inherited along with every seat a teacher had recorded against it.

So the form is held here as a **draft**, keyed on the number, and an
account is created from it only when the code that went to that number
is verified (:func:`app.accounts.service.complete_signup`). Until then
nothing exists that a seat could link to and nothing reaches a lens.

**The draft is bound to one code, not to the number.** :func:`bind_code`
records which ``otp_request`` row it was issued with, and verify
completes only the draft bound to the row it just consumed. A later
signup for the same number replaces the draft and binds a new code, so
whoever submitted a draft cannot have it adopted unless the person
holding the phone types the code sent for it.

**Every signup writes one, whether or not the number has an account**,
so the request does the same work either way [BR2.7]. A draft for a
number that already has an account is never used: verify signs that
person in and :func:`discard` removes it.

Owner-private like ``profile`` -- it carries an address -- and read by
no route: the only reader is the verify path that turns it into rows.
It lives for :data:`DRAFT_LIFETIME` and is purged under its retention
class like every other short-lived auth table.

**A draft carries the username it asked for and reserves nothing** [U1:
BR2.3]. The name was found available when the draft was saved; whichever
draft's verify creates its account first takes it. A verify may replace
the draft's name inside its own transaction (:func:`set_username`), and
that replacement rolls back with everything else if the verify does
[BR2.5].
"""

from __future__ import annotations

import datetime as dt
import uuid
from dataclasses import dataclass
from typing import Final

import sqlalchemy as sa
from sqlalchemy.orm import Session

from app.accounts.identifier import Identifier

__all__ = [
    "DRAFT_LIFETIME",
    "SignupDraft",
    "bind_code",
    "discard",
    "save_draft",
    "set_username",
    "take_bound_draft",
]

#: How long a draft can still be completed. Long enough that a person
#: who asks for a fresh code later the same day is not sent back to the
#: form; the code itself still expires on its own, much shorter, clock.
DRAFT_LIFETIME: Final = dt.timedelta(hours=24)


@dataclass(frozen=True, slots=True)
class SignupDraft:
    """One person's signup form, as they submitted it.

    :ivar id: The id the account will carry if this draft is completed
    :ivar phone: The number the draft is for, or None
    :ivar email: The address the draft is for, or None [0032]
    :ivar role: The claimed role, as the wire spells it
    :ivar self_name: The name the person chose for themselves
    :ivar address_house: House or flat
    :ivar address_road: Road or area
    :ivar address_city: City or district
    :ivar address_postcode: Four digits
    :ivar centre_name: The centre's name, for ``coaching`` only
    :ivar username: The username asked for, or None for a draft saved
        before usernames existed [U1: BR2.7]
    """

    id: uuid.UUID
    phone: str | None
    email: str | None
    role: str
    self_name: str
    address_house: str | None
    address_road: str | None
    address_city: str | None
    address_postcode: str | None
    centre_name: str | None
    username: str | None = None


#: One draft per number, replaced whole by a later signup. The id is
#: regenerated on every replacement, so the id a signup response reports
#: is new on every request whether or not the number has an account.
_UPSERT_SQL = """
    INSERT INTO pending_signup
        (id, phone, email, role, self_name, address_house, address_road,
         address_city, address_postcode, centre_name, username, otp_request_id,
         created_at, expires_at)
    VALUES
        (:id, :phone, :email, :role, :self_name, :address_house, :address_road,
         :address_city, :address_postcode, :centre_name, :username, NULL,
         :created_at, :expires_at)
    ON CONFLICT ({column}) DO UPDATE SET
        id = EXCLUDED.id,
        role = EXCLUDED.role,
        self_name = EXCLUDED.self_name,
        address_house = EXCLUDED.address_house,
        address_road = EXCLUDED.address_road,
        address_city = EXCLUDED.address_city,
        address_postcode = EXCLUDED.address_postcode,
        centre_name = EXCLUDED.centre_name,
        username = EXCLUDED.username,
        otp_request_id = NULL,
        created_at = EXCLUDED.created_at,
        expires_at = EXCLUDED.expires_at
    """

#: One statement per identifier column, each naming its own unique
#: constraint as the conflict target.
_UPSERT: Final = {
    column: sa.text(_UPSERT_SQL.format(column=column)) for column in ("phone", "email")
}


def save_draft(
    session: Session,
    *,
    identifier: Identifier,
    role: str,
    self_name: str,
    address_house: str | None,
    address_road: str | None,
    address_city: str | None,
    address_postcode: str | None,
    centre_name: str | None,
    now: dt.datetime,
    username: str | None = None,
) -> uuid.UUID:
    """Hold a signup form until its number is proved. Does not commit.

    :param session: The session to write through
    :param identifier: The number or address the draft is for
    :param role: The claimed role, as the wire spells it
    :param self_name: The name the person chose
    :param address_house: House or flat
    :param address_road: Road or area
    :param address_city: City or district
    :param address_postcode: Four digits
    :param centre_name: The centre's name, or None
    :param now: The moment of the request
    :param username: The judged, available username's display form
        [U1: BR2.1]; reserves nothing [BR2.3]
    :return: The draft's id, which the account takes if it is completed
    """
    draft_id = uuid.uuid4()
    session.execute(
        _UPSERT[identifier.column],
        {
            "id": draft_id,
            **identifier.as_params(),
            "role": role,
            "self_name": self_name,
            "address_house": address_house,
            "address_road": address_road,
            "address_city": address_city,
            "address_postcode": address_postcode,
            "centre_name": centre_name,
            "username": username,
            "created_at": now,
            "expires_at": now + DRAFT_LIFETIME,
        },
    )
    return draft_id


def set_username(session: Session, *, draft_id: uuid.UUID, username: str) -> None:
    """Replace a bound draft's username, inside the verify. Does not commit.

    [U1: BR2.5] Holding the draft's live, correct code is the
    authorization: this runs only after the verify spent it, so the
    replacement rolls back with the code's consumption if the account
    cannot be created.

    :param session: The verify's session
    :param draft_id: The draft just taken, locked
    :param username: The judged replacement's display form
    :return: None
    """
    session.execute(
        sa.text("UPDATE pending_signup SET username = :username WHERE id = :id"),
        {"username": username, "id": draft_id},
    )


def bind_code(
    session: Session,
    *,
    identifier: Identifier,
    otp_request_id: uuid.UUID,
    now: dt.datetime,
) -> bool:
    """Bind this number's live draft, if any, to a newly issued code.

    Run by :func:`app.auth.otp.issue` for **every** sign-in code, known
    number or not, so the statement is executed whatever the answer and
    the request does the same work [BR2.7]. Rebinding on a fresh code
    is what lets "send the code again" work after signup: the newer code
    shadows the older one at verify, so the draft must follow it.

    :param session: The session to write through
    :param identifier: The number or address the code was issued for
    :param otp_request_id: The code's row
    :param now: The moment of issue
    :return: True when a live draft exists for this destination
    """
    bound = session.execute(
        sa.text(
            "UPDATE pending_signup SET otp_request_id = :otp_request_id "  # noqa: S608
            f"WHERE {identifier.column} = :value AND expires_at > :now RETURNING id"
        ),
        {"otp_request_id": otp_request_id, "value": identifier.value, "now": now},
    ).first()
    return bound is not None


def take_bound_draft(
    session: Session, *, otp_request_id: uuid.UUID, now: dt.datetime
) -> SignupDraft | None:
    """Return the live draft bound to one code, locking it.

    :param session: The session to read through
    :param otp_request_id: The code just verified
    :param now: The moment of verification
    :return: The draft, or None when no live draft is bound to the code
    """
    row = session.execute(
        sa.text(
            "SELECT id, phone, email, role, self_name, address_house, address_road, "
            "address_city, address_postcode, centre_name, username FROM pending_signup "
            "WHERE otp_request_id = :otp_request_id AND expires_at > :now "
            "FOR UPDATE"
        ),
        {"otp_request_id": otp_request_id, "now": now},
    ).one_or_none()
    if row is None:
        return None
    return SignupDraft(
        id=row.id,
        phone=row.phone,
        email=row.email,
        role=row.role,
        self_name=row.self_name,
        address_house=row.address_house,
        address_road=row.address_road,
        address_city=row.address_city,
        address_postcode=row.address_postcode,
        centre_name=row.centre_name,
        username=row.username,
    )


def has_draft(session: Session, *, identifier: Identifier) -> bool:
    """Whether a signup draft is waiting for this destination.

    Read by the verify route **before** the code is checked and reported
    only **after** it is accepted, so the answer reaches only the person
    who just proved they hold the number or address (owner decision
    2026-11-29: "already in use" after the code, never before it).

    :param session: The session to read through
    :param identifier: The number or address being verified
    :return: True when a draft exists for it
    """
    found = session.execute(
        sa.text(f"SELECT 1 FROM pending_signup WHERE {identifier.column} = :value"),  # noqa: S608
        {"value": identifier.value},
    ).first()
    return found is not None


def discard(session: Session, *, identifier: Identifier) -> None:
    """Remove this destination's draft, if any. Does not commit.

    :param session: The session to write through
    :param identifier: The number or address whose draft is spent or moot
    :return: None
    """
    session.execute(
        sa.text(f"DELETE FROM pending_signup WHERE {identifier.column} = :value"),  # noqa: S608
        {"value": identifier.value},
    )
