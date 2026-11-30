"""Signing up is not accepting: the absence at the heart of D1.

**Signing up does not accept** [BR5.1, AC1.12.3]. Linking an account to
a seat leaves its decision exactly as it was. That is an *absence*, so
no diff shows it, and this file is where it is proved.

These tests lived beside the public already-added lookup until that
route was removed on 2026-11-30 (owner decision: sign-up never says,
before the code is verified, whether a teacher already added a number).
The lookup went; the obligation did not.
"""

from __future__ import annotations

import datetime as dt
import uuid

from sqlalchemy.orm import Session

from app.accounts.service import SignupRole, create_account
from app.authz.lenses import GuardianLens, StudentLens, TeacherLens
from app.authz.resolve import available_lenses
from app.batches.service import list_batches
from app.db.models import Enrollment
from tests.batches.conftest import TeacherFixture, make_teacher
from tests.students_support import student_for


def _phone() -> str:
    """Generate a unique number for one test.

    :return: A number in international form
    """
    return f"+88017{uuid.uuid4().int % 10**8:08d}"


def _guardian_seat(
    session: Session, *, teacher: TeacherFixture, guardian_phone: str
) -> uuid.UUID:
    """Record a seat naming a guardian number nobody has signed up on.

    The shape a teacher actually creates: the number is typed, no
    account exists for it yet, and both decisions are ``pending``
    because naming somebody is not their agreement.

    :param session: An arranging session
    :param teacher: The teacher whose batch holds the seat
    :param guardian_phone: The teacher-typed guardian contact
    :return: The new enrollment's id
    """
    record = Enrollment(
        batch_id=teacher.batch_id,
        student_id=student_for(session, teacher.batch_id),
        display_name="Rahim Uddin",
        guardian_phone=guardian_phone,
        student_decision="pending",
        guardian_decision="pending",
        created_at=dt.datetime.now(tz=dt.UTC),
    )
    session.add(record)
    session.commit()
    return record.id


def test_signing_up_leaves_an_existing_seat_pending(
    restricted_session: Session, owner_session: Session
) -> None:
    """**The single most important absence in this Unit** [BR5.1].

    Linking the account must not move a decision. If signing up quietly
    accepted, every other rule in D1 would be decoration and the
    unconsented-guardian exposure would reopen exactly as it was.

    Asserted on BOTH columns: the account is now named on the guardian
    link, and neither its own decision nor the student's may move.

    :param restricted_session: A session as the application role
    :param owner_session: A session able to arrange fixture data
    :return: None
    """
    teacher = make_teacher(owner_session, name="Physics")
    phone = _phone()
    enrollment_id = _guardian_seat(owner_session, teacher=teacher, guardian_phone=phone)

    created = create_account(
        restricted_session,
        phone=phone,
        role=SignupRole.GUARDIAN,
        self_name="Guardian",
    )

    owner_session.expire_all()
    seat = owner_session.get(Enrollment, enrollment_id)
    assert seat is not None

    # The link WAS made -- without this the test would pass against an
    # implementation that simply never linked anything, which is a
    # different product rather than a safer one.
    assert seat.guardian_account_id == created.account_id
    assert seat.student_decision == "pending"
    assert seat.guardian_decision == "pending"


def test_a_signed_up_but_unaccepted_seat_grants_no_lens(
    restricted_session: Session, owner_session: Session
) -> None:
    """The consequence of BR5.1, end to end [AC1.11.3, AC1.2.3a].

    The behavioural half of the previous test: the columns being
    untouched is only meaningful because resolution reads them.

    :param restricted_session: A session as the application role
    :param owner_session: A session able to arrange fixture data
    :return: None
    """
    teacher = make_teacher(owner_session, name="Physics")
    phone = _phone()
    _guardian_seat(owner_session, teacher=teacher, guardian_phone=phone)

    created = create_account(
        restricted_session,
        phone=phone,
        role=SignupRole.GUARDIAN,
        self_name="Guardian",
    )

    lenses = available_lenses(restricted_session, created.account_id)

    assert not any(isinstance(lens, GuardianLens) for lens in lenses)
    assert not any(isinstance(lens, StudentLens) for lens in lenses)


def test_a_teacher_signup_reaches_an_empty_batch_list(
    restricted_session: Session,
) -> None:
    """The other side of the fork [AC1.11.2].

    One signup path produces a working teacher and a student with no
    access, which is the Unit's thesis. Without this half, a predicate
    that withheld every lens would satisfy the test above.

    :param restricted_session: A session as the application role
    :return: None
    """
    created = create_account(
        restricted_session,
        phone=_phone(),
        role=SignupRole.TEACHER,
        self_name="Karim Teacher",
    )

    lenses = available_lenses(restricted_session, created.account_id)
    teacher_lens = next(lens for lens in lenses if isinstance(lens, TeacherLens))

    assert list_batches(restricted_session, lens=teacher_lens) == []
