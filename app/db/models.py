"""Every table the migrations create, described as the migrations built it.

**The migrations are the source of truth; this module describes them.**
``migrations/env.py`` hands this metadata to Alembic as
``target_metadata``, so a table, column, index or foreign key missing
here is one a routine ``alembic revision --autogenerate`` would DROP.
``tests/db/test_schema_parity.py`` migrates a fresh database to head and
fails on any difference, so drift is a red ``make check`` rather than a
destructive migration someone has to notice in review [ARC-1].

Two consequences for a reader:

* Some tables here are written only through raw SQL
  (``pending_signup``, ``staging_sms_outbox`` and others). Their classes
  still exist, because a missing class is a drop.
* A constraint whose migration-given name the naming convention would
  not reproduce -- a CHECK added by raw SQL, a foreign key named before
  the convention or before its column was renamed -- carries that exact
  name through :class:`~sqlalchemy.sql.elements.conv`. Alembic compares
  neither CHECK constraints nor foreign-key names; the parity test
  compares both through PostgreSQL's catalogue.
* What the models do not describe is owned by its migration alone:
  exclusion constraints (``0024``), row-level-security policies,
  triggers and their functions, grants and extensions.

Three of them carry a security property in their **shape** rather than in
the code that touches them, which is the principle that where a rule
matters it should be mechanical:

================== ========================= ==============================
Entity             The shape                 What it prevents
================== ========================= ==============================
``OtpRequest``     ``otp_hash``, not ``otp`` A leaked row yielding codes
``RefreshToken``   ``family_id``             Invalidating one token and
                                             leaving the thief's working
``RateLimitCounter`` A row, not a variable   A limit that works in testing
                                             and not in production
================== ========================= ==============================

And one carries it in an **absence**: :class:`Account` has no role column,
so there is nothing to read a stale role from [BR1.1].
"""

from __future__ import annotations

import datetime as dt
import uuid

from sqlalchemy import (
    CHAR,
    JSON,
    BigInteger,
    Boolean,
    CheckConstraint,
    Computed,
    Date,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Integer,
    LargeBinary,
    Numeric,
    SmallInteger,
    String,
    Text,
    Time,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, TSVECTOR
from sqlalchemy.dialects.postgresql import ENUM as PgEnum
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.sql.elements import conv

from app.db.base import Base
from app.db.money_type import MoneyColumn

# Imported at runtime, not under TYPE_CHECKING: SQLAlchemy resolves
# mapped annotations when the class is declared, so a guarded import
# leaves it unable to map the column.
from app.money import Money

#: The three representable per-link decisions, in state-machine order.
#: A link starts ``pending``, its holder may move it to ``accepted`` or
#: ``declined``, and a declined link may later become ``accepted``.
#: Nothing returns a link to ``pending`` [BR6.1].
DECISION_VALUES: tuple[str, ...] = ("pending", "accepted", "declined")

#: The database enum backing both decision columns, named so the model
#: and migration ``0004`` cannot drift. ``create_type=False`` because
#: the migration owns the type's lifecycle; a model that also tried to
#: create it would fail against a migrated database.
_DECISION = PgEnum(
    *DECISION_VALUES,
    name="enrollment_decision",
    create_type=False,
)

#: The seven ledger kinds, closed [ADR-002]. Spelled here as strings
#: rather than imported from :class:`app.money.LedgerEntryKind` because
#: this is the DATABASE type's value list and migration ``0005`` owns the
#: type's lifecycle; the two are asserted equal by a test rather than
#: collapsed into one declaration, so a kind added to the enumeration
#: without a migration fails loudly instead of silently diverging.
LEDGER_KIND_VALUES: tuple[str, ...] = (
    "charge",
    "receipt",
    "carry_forward",
    "carried_out",
    "forgiveness",
    "credit_grant",
    "credit_apply",
)

_LEDGER_KIND = PgEnum(
    *LEDGER_KIND_VALUES,
    name="ledger_entry_kind",
    create_type=False,
)

#: What a claimant is shown [BR6.3]. Server-set at verification.
CLAIM_STATUS_VALUES: tuple[str, ...] = (
    "pending",
    "approved_full",
    "approved_partial",
    "rejected",
)

_CLAIM_STATUS = PgEnum(
    *CLAIM_STATUS_VALUES,
    name="payment_claim_status",
    create_type=False,
)

#: Where a family may send money: a mobile-money number or a bank account.
PAYMENT_METHOD_KIND_VALUES: tuple[str, ...] = ("mobile", "bank")

_PAYMENT_METHOD_KIND = PgEnum(
    *PAYMENT_METHOD_KIND_VALUES,
    name="payment_method_kind",
    create_type=False,
)

#: A reported payment's outcome, server-set at the teacher's decision.
PAYMENT_SUBMISSION_STATUS_VALUES: tuple[str, ...] = (
    "pending",
    "approved",
    "rejected",
)

_PAYMENT_SUBMISSION_STATUS = PgEnum(
    *PAYMENT_SUBMISSION_STATUS_VALUES,
    name="payment_submission_status",
    create_type=False,
)

#: The teacher's choice on approving less than was CHARGED [BR5.4].
#: Two values and no third: a default would silently choose for the
#: teacher and the two have opposite consequences for the student.
DISPOSITION_VALUES: tuple[str, ...] = ("carried", "waived")

_DISPOSITION = PgEnum(
    *DISPOSITION_VALUES,
    name="shortfall_disposition",
    create_type=False,
)

#: What a payment is for [0020]: the monthly fee, or one extra fee.
PAYMENT_PURPOSE_VALUES: tuple[str, ...] = ("monthly", "extra")

_PAYMENT_PURPOSE = PgEnum(
    *PAYMENT_PURPOSE_VALUES,
    name="payment_purpose",
    create_type=False,
)

#: What kind of extra fee a teacher raised [0020].
EXTRA_FEE_PURPOSE_VALUES: tuple[str, ...] = ("exam", "other")

_EXTRA_FEE_PURPOSE = PgEnum(
    *EXTRA_FEE_PURPOSE_VALUES,
    name="extra_fee_purpose",
    create_type=False,
)

#: The only ledger kinds an extra fee's entries take: no carry, no credit.
EXTRA_FEE_ENTRY_KIND_VALUES: tuple[str, ...] = ("charge", "receipt", "forgiveness")

#: What an expense was spent on [0021]: a closed set of keys each client
#: renders in Bangla or English, which a typed name never could be.
EXPENSE_CATEGORY_VALUES: tuple[str, ...] = (
    "exam_paper",
    "printing",
    "rent",
    "utilities",
    "materials",
    "transport",
    "salary",
    "other",
)

_EXPENSE_CATEGORY = PgEnum(
    *EXPENSE_CATEGORY_VALUES,
    name="expense_category",
    create_type=False,
)

#: What an owner is [0022]: a solo tutor, or a coaching centre.
OWNER_KIND_VALUES: tuple[str, ...] = ("teacher", "organisation")

_OWNER_KIND = PgEnum(*OWNER_KIND_VALUES, name="owner_kind", create_type=False)

#: A member's part in a centre [0022].
MEMBER_ROLE_VALUES: tuple[str, ...] = ("manager", "teacher")

_MEMBER_ROLE = PgEnum(*MEMBER_ROLE_VALUES, name="member_role", create_type=False)

#: What a staff record is [0023]: a teacher, who may have app access, or
#: anyone else the centre employs, who never does.
STAFF_KIND_VALUES: tuple[str, ...] = ("teacher", "other")

_STAFF_KIND = PgEnum(*STAFF_KIND_VALUES, name="staff_kind", create_type=False)

#: How a person is paid [0023, D12].
PAY_BASIS_VALUES: tuple[str, ...] = ("monthly", "per_class", "none")

_PAY_BASIS = PgEnum(*PAY_BASIS_VALUES, name="pay_basis", create_type=False)

#: Whether a class follows its weekly slot's teacher and room, or a
#: manager set them for that class alone [0024].
ASSIGNMENT_SOURCE_VALUES: tuple[str, ...] = ("slot", "override")

_ASSIGNMENT_SOURCE = PgEnum(
    *ASSIGNMENT_SOURCE_VALUES, name="assignment_source", create_type=False
)

#: Where a salary line stands [0026].
SALARY_STATUS_VALUES: tuple[str, ...] = ("draft", "approved")

_SALARY_STATUS = PgEnum(*SALARY_STATUS_VALUES, name="salary_status", create_type=False)

#: Which way an adjustment moves a salary; its amount is never negative.
ADJUSTMENT_KIND_VALUES: tuple[str, ...] = ("addition", "deduction")

_ADJUSTMENT_KIND = PgEnum(
    *ADJUSTMENT_KIND_VALUES, name="adjustment_kind", create_type=False
)

#: A reminder's delivery outcome [BR7.2]. ``pending`` exists because the
#: event commits BEFORE the push is dispatched: writing it afterwards
#: loses the record of a send that happened if the process dies between
#: the two, and a flag cannot express a failed send at all.
REMINDER_OUTCOME_VALUES: tuple[str, ...] = ("pending", "sent", "failed")

_REMINDER_OUTCOME = PgEnum(
    *REMINDER_OUTCOME_VALUES,
    name="reminder_outcome",
    create_type=False,
)

#: The fee job's heartbeat name [NFR25.9].
FEE_GENERATION_JOB = "fee_cycle_generation"

#: D4's session-generation job, registered under its OWN name beside the
#: fee job [observability-design § 4.1, NFR1.8]. A shared name would let
#: a healthy fee run mask a session job that has never fired, and session
#: generation self-heals -- so a job whose cron entry was never wired
#: looks completely healthy right up to the morning a teacher opens the
#: app and there is no class to mark attendance against.
SESSION_GENERATION_JOB = "session_generation"

#: D6's retention purge, registered under its OWN name beside the other
#: two [BR4.1]. Registering a heartbeat is the WHOLE of what the purge
#: does to get freshness coverage: ``check_all_jobs`` enumerates every
#: row in ``job_heartbeat`` rather than naming a job, so a third job
#: appears in the freshness report without the checker, the host's bare
#: ``check-freshness`` invocation, or ``user_data.sh.tftpl`` changing.
#: That property is why option B was chosen on 2026-10-25, and this
#: constant is the first time it is cashed in by a unit that did not
#: write the checker.
RETENTION_PURGE_JOB = "retention_purge"

#: H2's daily refresh of the stored hub badge, ``owner_listing.runs_classes``
#: [0040]. The public views cannot count accepted seats, so a badge that
#: stopped refreshing would go on claiming classes an owner no longer runs;
#: registering it here is what makes the freshness check expect it.
HUB_BADGE_JOB = "hub_badge_refresh"

#: H2's sender of the CloudFront invalidation outbox, ``cdn_invalidation``
#: [0041, R8]. Every takedown enqueues its paths in its own transaction; the
#: host's two-minute cron claims them through ``app.hub.public.commands``.
#: The heartbeat moves only on real progress [R8a]: a claim that finds
#: nothing to send, or a successful ``ack`` -- never a claim that hands out
#: rows. A sender that stopped, or whose every send fails, would leave
#: taken-down pages served from the edge cache until their TTL ends.
HUB_INVALIDATION_JOB = "hub_cdn_invalidation"

#: H2's daily demand question [0042]: "Did the hub bring you a student?",
#: asked at day 60 and day 90 after an owner's first publish. The day-90
#: answers decide whether the hub continues, so a job that stopped would
#: silently leave that decision without its evidence.
HUB_FEEDBACK_JOB = "hub_feedback_question"

#: H3's drain of the photo bucket's deletion outbox, ``media_object_task``
#: [0043]. Every withdrawal, rejection, takedown and account deletion
#: enqueues the prefixes to delete in its own transaction; a two-minute
#: cron entry runs ``app.hub.media.commands drain`` inside the running
#: container. The heartbeat moves only on progress [R8a]: a drain with
#: nothing to do, or one that deleted at least one prefix. A drain that
#: stopped, or whose every delete fails, would leave a taken-down photo's
#: public objects in the bucket.
HUB_MEDIA_OBJECT_JOB = "hub_media_objects"

#: H4's publication of approved guardian reviews [0045, hub spec D7]. A
#: moderator's approval only queues a review; ``app.reviews.commands
#: publish`` makes public every review approved before the latest Friday
#: 00:00 in Dhaka, so a family cannot match a review to the day it was
#: approved. Runs daily and is idempotent, so a missed run publishes on the
#: next one. A job that stopped would leave approved reviews unpublished
#: and their authors unanswered. Stamped on every completed run, including
#: while reviews are switched off.
HUB_REVIEW_PUBLISH_JOB = "hub_review_publication"

#: Every job the host is expected to run [audit C-01]. The freshness check
#: reports each of these even when it has no heartbeat row: enumerating
#: rows alone protected only jobs that had already run once, and the
#: retention purge -- built, registered here, never scheduled -- had never
#: run, so it never had a row and never alerted. A job added later joins
#: this set or the freshness check does not know to expect it.
EXPECTED_JOBS: frozenset[str] = frozenset(
    {
        FEE_GENERATION_JOB,
        SESSION_GENERATION_JOB,
        RETENTION_PURGE_JOB,
        HUB_BADGE_JOB,
        HUB_INVALIDATION_JOB,
        HUB_FEEDBACK_JOB,
        HUB_MEDIA_OBJECT_JOB,
        HUB_REVIEW_PUBLISH_JOB,
    }
)

#: A session's three states [FR3.3]. ``cancelled`` forbids attendance
#: and topic writes [BR1.6] and is the only transition that does.
#: ``held`` is reached by RECORDING, never by the clock passing: a class
#: whose time has gone and which nobody recorded stays ``scheduled``,
#: which is what keeps an unrecorded class visible [NFR19.45].
SESSION_STATUS_VALUES: tuple[str, ...] = ("scheduled", "held", "cancelled")

_SESSION_STATUS = PgEnum(
    *SESSION_STATUS_VALUES,
    name="session_status",
    create_type=False,
)

#: Whether generation produced a session row or a teacher created it
#: [AC3.0.3]. **No default, on ADR-013's reasoning applied to a second
#: column**: a later insert path that does not state the origin is a
#: path that forgot to think about it, and generation must never
#: re-create or delete an ad-hoc session [BR1.4].
SESSION_ORIGIN_VALUES: tuple[str, ...] = ("recurrence", "ad_hoc")

_SESSION_ORIGIN = PgEnum(
    *SESSION_ORIGIN_VALUES,
    name="session_origin",
    create_type=False,
)

#: Which queued path produced a submission row [BR2.1, § B.7]. The
#: roster and the topic log share one replay store and one set of
#: rules, and this column is what keeps their version counters from
#: colliding in ``uq_queued_submission_version``. **No default**, on
#: ``origin``'s reasoning: a later insert path that does not state the
#: kind is a path that forgot to think about it.
SUBMISSION_KIND_VALUES: tuple[str, ...] = ("attendance", "topic")

_SUBMISSION_KIND = PgEnum(
    *SUBMISSION_KIND_VALUES,
    name="queued_submission_kind",
    create_type=False,
)

#: FR4.3's four result states, and the enum is the point: a zero is a
#: ``marked`` result with ``marks`` 0 and is never conflated with
#: ``absent``. ``not_entered`` is a seat the teacher has not reached yet
#: [AC4.1.4] and ``joined_after`` is a seat that could not have sat the
#: exam [AC4.1.5]. **A client switches on this enum**, so adding a value
#: is a breaking change under the contract's § B.1.1 rule.
RESULT_STATE_VALUES: tuple[str, ...] = (
    "marked",
    "absent",
    "not_entered",
    "joined_after",
)

_RESULT_STATE = PgEnum(
    *RESULT_STATE_VALUES,
    name="mark_result_state",
    create_type=False,
)

#: The two apps an account can sign in from [0027]. Stated by the client
#: about itself in ``X-Client-Platform``; never derived from a device.
CLIENT_PLATFORM_VALUES: tuple[str, ...] = ("android", "web")

_CLIENT_PLATFORM = PgEnum(
    *CLIENT_PLATFORM_VALUES, name="client_platform", create_type=False
)

#: A help ticket's state [0027]: ``open`` waits on support, ``answered``
#: waits on the requester, ``closed`` waits on nobody.
HELP_TICKET_STATUS_VALUES: tuple[str, ...] = ("open", "answered", "closed")

_HELP_TICKET_STATUS = PgEnum(
    *HELP_TICKET_STATUS_VALUES, name="help_ticket_status", create_type=False
)

#: Who wrote a help message [0027].
HELP_AUTHOR_VALUES: tuple[str, ...] = ("requester", "support")

_HELP_AUTHOR = PgEnum(*HELP_AUTHOR_VALUES, name="help_author", create_type=False)

__all__ = [
    "ADJUSTMENT_KIND_VALUES",
    "ASSIGNMENT_SOURCE_VALUES",
    "CLAIM_STATUS_VALUES",
    "CLIENT_PLATFORM_VALUES",
    "DECISION_VALUES",
    "DISPOSITION_VALUES",
    "EXPECTED_JOBS",
    "EXPENSE_CATEGORY_VALUES",
    "EXTRA_FEE_ENTRY_KIND_VALUES",
    "EXTRA_FEE_PURPOSE_VALUES",
    "FEE_GENERATION_JOB",
    "HELP_AUTHOR_VALUES",
    "HELP_TICKET_STATUS_VALUES",
    "HUB_BADGE_JOB",
    "HUB_FEEDBACK_JOB",
    "HUB_INVALIDATION_JOB",
    "HUB_MEDIA_OBJECT_JOB",
    "HUB_REVIEW_PUBLISH_JOB",
    "HUB_SEARCH_NORM_FUNCTION",
    "HUB_TAGS_TEXT_FUNCTION",
    "LEDGER_KIND_VALUES",
    "MEDIA_STATUS_VALUES",
    "MEMBER_ROLE_VALUES",
    "OWNER_KIND_VALUES",
    "PAYMENT_PURPOSE_VALUES",
    "PAY_BASIS_VALUES",
    "REMINDER_OUTCOME_VALUES",
    "RESULT_STATE_VALUES",
    "RETENTION_PURGE_JOB",
    "SALARY_STATUS_VALUES",
    "SESSION_GENERATION_JOB",
    "SESSION_ORIGIN_VALUES",
    "SESSION_STATUS_VALUES",
    "STAFF_KIND_VALUES",
    "SUBMISSION_KIND_VALUES",
    "Account",
    "AccountClient",
    "Announcement",
    "Attendance",
    "AuthAuditLog",
    "Batch",
    "BatchSubject",
    "Enrollment",
    "Exam",
    "Expense",
    "ExtraFee",
    "ExtraFeeCharge",
    "ExtraFeeEntry",
    "FeeCycle",
    "HelpMessage",
    "HelpTicket",
    "HiddenBatchPreference",
    "JobHeartbeat",
    "LedgerEntryRow",
    "ListingMedia",
    "Mark",
    "MediaObjectTask",
    "MfaFactor",
    "MfaRecoveryCode",
    "OtpRequest",
    "Owner",
    "OwnerMember",
    "PaymentClaim",
    "PendingSignup",
    "Profile",
    "QueuedSubmission",
    "RateLimitCounter",
    "RefreshToken",
    "ReminderEvent",
    "Room",
    "SalaryAdjustment",
    "SalaryLine",
    "ScheduleSlot",
    "Session",
    "Staff",
    "StagingSmsOutbox",
    "Student",
    "UsernameHold",
    "VerifyAttempt",
]


def _uuid_column() -> Mapped[uuid.UUID]:
    """Build the standard surrogate primary key.

    :return: A UUID primary-key column defaulted in Python
    """
    return mapped_column(PgUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


class Account(Base):
    """An identity keyed on a phone number, an email address, or both.

    Created by verify-first sign-up, once the code sent to its number or
    address is verified [C-07]: no account exists before that. A number
    or address a teacher records is a contact on a seat, which links to
    an account once one holds that contact [U2: BR3.1].

    **There is deliberately no role column.** No ``role``, no
    ``is_teacher``, no ``kind``. The lens is computed per request from
    owned batches and enrollments [BR1.1], and a column here would be the
    exact stale-role defect the rule exists to prevent -- while looking
    entirely reasonable to whoever added it.

    :ivar id: Surrogate key
    :ivar phone: Unique and permanent once set; never logged [RC-1,
        RC-2]. Null for an email-only account [0032], which reaches the
        seats teachers recorded only once it adds and verifies one
    :ivar email: Unique, lowercased; never logged. Null for a phone-only
        account
    :ivar password_hash: scrypt (:mod:`app.auth.passwords`); null until
        the person sets one through a verified code
    :ivar password_changed_at: When it was last set; spends any password
        setup token issued before it
    :ivar username: The display form of the account's username, as the
        person typed it after trimming [FR1.3]; null until one is chosen,
        which is what ``username_required`` reports [FR5.1].
        Owner-private: served only to the account itself [BR8.1]
    :ivar username_key: The username's lowercase form, unique, and what
        uniqueness, sign-in and holds compare [BR1.7]. Never served
    :ivar username_changed_at: When the last ORDINARY rename happened,
        which opens the next 30-day window [BR6.2]; null until one has
    :ivar username_reclaimed_at: When the account last used its one
        exempt reclaim [BR6.4]; unused in the current window while null
        or earlier than ``username_changed_at``
    :ivar created_at: When the account was created, by the verify that
        completed its sign-up
    :ivar activated_at: Stamped by the first successful verify
    :ivar deleted_at: Unused. D6 hard-deletes the row [BR1.1], so
        nothing ever writes this column; it is kept rather than
        dropped because dropping it is irreversible and an unused
        column is the smaller change
    """

    __tablename__ = "account"

    id: Mapped[uuid.UUID] = _uuid_column()
    phone: Mapped[str | None] = mapped_column(String(20), nullable=True, unique=True)
    email: Mapped[str | None] = mapped_column(String(254), nullable=True, unique=True)
    password_hash: Mapped[str | None] = mapped_column(Text, nullable=True)
    password_changed_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    activated_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    deleted_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # [0038] The username and its key [BR1.7, BR1.9].
    username: Mapped[str | None] = mapped_column(String(20), nullable=True)
    username_key: Mapped[str | None] = mapped_column(
        String(20), nullable=True, unique=True
    )
    username_changed_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    username_reclaimed_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    __table_args__ = (
        # [0032] An account is reachable by at least one identifier.
        CheckConstraint(
            "phone IS NOT NULL OR email IS NOT NULL",
            name="ck_account_has_identifier",
        ),
        # [0038] Both set or both null: an equality alone passes when
        # either side is null [BR1.9].
        CheckConstraint(
            "(username IS NULL) = (username_key IS NULL)",
            name="ck_account_username_both_or_neither",
        ),
        CheckConstraint(
            "username_key = lower(username)",
            name="ck_account_username_key_lower",
        ),
        CheckConstraint(
            "username_key ~ '^[a-z][a-z0-9_.]{1,18}[a-z0-9_]$' "
            "AND position('..' in username_key) = 0",
            name="ck_account_username_key_shape",
        ),
    )


class Profile(Base):
    """What a person writes about themselves. Visible only to its owner.

    **Row-level security lives on this table** [BR3.2], with a policy keyed
    on the session's account id. It is one of three layers: U2 shipped the
    response-schema layer, and this Unit adds this policy plus the table
    split.

    The teacher-typed display name lives on :class:`Enrollment`, written
    only by the teacher, so "which name does a teacher see" is answered by
    **which table the query reads** rather than by a filter someone
    remembers to apply [BR3.1, AC1.5.2].

    :ivar account_id: The owning account, and the policy's key
    :ivar self_name: The name the person chose for themselves
    :ivar photo_ref: An opaque reference to a self-supplied photo
    :ivar address: Collected at signup, and the single most consequential
        disclosure available in this product. Nullable because, when
        ``0004`` added it, the already-added path (since removed) reached
        signup with no address yet. **Adding
        the column did not enrol it in the privacy gate**: the
        owner-private field set is matched by NAME and maintained by
        hand, so ``address`` joins it in this same Unit [BR3.4]. Written
        by nothing since ``0016``; kept so an address typed before it is
        not lost
    :ivar address_house: House or flat. Asked at sign-up: required from
        ``0016``, optional since 2026-11-29 (``0054``); owner-private like
        the rest of this row
    :ivar address_road: Road or area
    :ivar address_city: City or district
    :ivar address_postcode: The four-digit postcode
    """

    __tablename__ = "profile"

    account_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="CASCADE"),
        primary_key=True,
    )
    self_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    photo_ref: Mapped[str | None] = mapped_column(Text, nullable=True)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    address_house: Mapped[str | None] = mapped_column(String(60), nullable=True)
    address_road: Mapped[str | None] = mapped_column(String(120), nullable=True)
    address_city: Mapped[str | None] = mapped_column(String(60), nullable=True)
    address_postcode: Mapped[str | None] = mapped_column(String(10), nullable=True)


class OtpRequest(Base):
    """One issued code, carrying four of the seven abuse controls.

    :ivar id: Surrogate key
    :ivar phone: The number the code was issued for; never logged
    :ivar email: Or the address it was emailed to -- exactly one [0032]
    :ivar otp_hash: A keyed digest, **never** the transmitted value
    :ivar purpose: Required, with exactly one V1 value
    :ivar issued_at: When the code was issued
    :ivar expires_at: Compared server-side; a client timestamp would make
        the five-minute window advisory [AC1.1.3]
    :ivar consumed_at: Set in the same transaction as the check that read
        it, so a concurrent second verify cannot slip between them
    :ivar requested_by_account_id: For a ``contact_replace`` code, the
        account that requested it; None for every other purpose [0037]
    """

    __tablename__ = "otp_request"

    id: Mapped[uuid.UUID] = _uuid_column()
    phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    email: Mapped[str | None] = mapped_column(String(254), nullable=True)
    otp_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    purpose: Mapped[str] = mapped_column(String(32), nullable=False)
    issued_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    expires_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    consumed_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # [0037] The account that confirmed its password for a contact
    # replacement; only that account can spend the code [BR5.3].
    requested_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "account.id",
            ondelete="SET NULL",
            name=conv("fk_otp_request_requested_by_account_id_account"),
        ),
        nullable=True,
    )

    __table_args__ = (
        Index("ix_otp_request_phone_issued_at", "phone", "issued_at"),
        Index("ix_otp_request_email_issued_at", "email", "issued_at"),
        Index(
            "ix_otp_request_requested_by_account_id",
            "requested_by_account_id",
            postgresql_where=text("requested_by_account_id IS NOT NULL"),
        ),
        # [0032] A code goes to a number or to an address, never both.
        CheckConstraint(
            "(phone IS NULL) <> (email IS NULL)",
            name="ck_otp_request_one_identifier",
        ),
    )


class VerifyAttempt(Base):
    """One attempt against one code.

    A row per attempt rather than a counter on :class:`OtpRequest`, so the
    audit log can answer "was this code attacked" rather than only "how
    many times".

    :ivar id: Surrogate key
    :ivar otp_request_id: The code this attempt was made against
    :ivar attempted_at: When the attempt was made
    :ivar succeeded: Whether the presented code matched
    """

    __tablename__ = "verify_attempt"

    id: Mapped[uuid.UUID] = _uuid_column()
    otp_request_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("otp_request.id", ondelete="CASCADE"),
        nullable=False,
    )
    attempted_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    succeeded: Mapped[bool] = mapped_column(Boolean, nullable=False)

    __table_args__ = (Index("ix_verify_attempt_otp_request_id", "otp_request_id"),)


class RefreshToken(Base):
    """One refresh token in a rotation chain.

    **The family is the unit of invalidation, not the token** [BR4.1].
    Presenting a rotated-out token invalidates every token sharing its
    family id; invalidating only the presented one would leave the thief's
    working, which inverts the control.

    :ivar id: Surrogate key
    :ivar account_id: The account this token authenticates
    :ivar token_hash: A digest, never the token
    :ivar family_id: The rotation chain, and the unit of invalidation
    :ivar issued_at: When the token was issued
    :ivar expires_at: Thirty days out
    :ivar rotated_at: Set when superseded; presenting such a token is reuse
    :ivar reuse_detected_at: Records the event for the audit log, and makes
        a mass-logout incident explicable afterwards
    :ivar family_started_at: When the family's first token was issued,
        carried on every row so the absolute family lifetime survives the
        purge of its oldest rows [0031, C-21]. Nullable because a token
        issued before ``0031`` deployed was backfilled, not written
    :ivar revoked_at: Set when logout or "sign out everywhere" ended the
        family [0031, C-21]; kept apart from ``reuse_detected_at`` so a
        signed-out device is not reported as an attack
    """

    __tablename__ = "refresh_token"

    id: Mapped[uuid.UUID] = _uuid_column()
    account_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="CASCADE"),
        nullable=False,
    )
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    family_id: Mapped[uuid.UUID] = mapped_column(PgUUID(as_uuid=True), nullable=False)
    issued_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    expires_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    rotated_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    reuse_detected_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    family_started_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    revoked_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    __table_args__ = (
        Index("ix_refresh_token_family_id", "family_id"),
        # [0031] "Sign out everywhere" revokes by account.
        Index("ix_refresh_token_account_id", "account_id"),
    )


class RateLimitCounter(Base):
    """A counter in the datastore, not in a process.

    **Datastore-backed is a correctness requirement, not hardening**
    [BR2.1]. A per-process dictionary is the obvious implementation, passes
    every naive test, and silently stops working the moment there are two
    workers -- which Phase 1 has, since one Lightsail host runs several
    Uvicorn workers.

    ``scope_kind`` distinguishes number, ip_prefix and global, so the
    sub-ceilings sit **beneath** the global one: a global-only ceiling
    converts a financial attack into a total lockout of every legitimate
    teacher for the rest of the day [BR2.5].

    :ivar id: Surrogate key
    :ivar scope_kind: ``number``, ``ip_prefix`` or ``global``
    :ivar scope_value: The number, prefix, or the global sentinel
    :ivar window_start: The truncated start of this counter's window
    :ivar count: How many sends this scope has consumed in that window
    """

    __tablename__ = "rate_limit_counter"

    id: Mapped[uuid.UUID] = _uuid_column()
    scope_kind: Mapped[str] = mapped_column(String(16), nullable=False)
    scope_value: Mapped[str] = mapped_column(String(64), nullable=False)
    window_start: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    __table_args__ = (
        # The unique constraint is what makes the atomic upsert-and-increment
        # possible: two workers racing on the same window cannot both read a
        # stale count, because the second one conflicts and updates instead.
        UniqueConstraint(
            "scope_kind",
            "scope_value",
            "window_start",
            name="uq_rate_limit_counter_scope_window",
        ),
    )


class AuthAuditLog(Base):
    """Append-only. A closed set of event types, and no content.

    **No OTP, no token, no phone number, no child name.** An audit log that
    leaks what it audits is a common and self-defeating mistake, so the
    correlation id is how a row is tied back to a request without carrying
    its contents [BR6.2].

    ``account_id`` is **nullable**, because an OTP issued for an unknown
    number has no account -- and recording a placeholder would reintroduce
    the existence oracle the issue path exists to close [BR2.7].

    :ivar id: Surrogate key
    :ivar account_id: Null when the number had no account
    :ivar event: One value from the closed ``AuthEvent`` enum
    :ivar occurred_at: When the event happened
    :ivar correlation_id: Ties the row to a request, carrying no content
    """

    __tablename__ = "auth_audit_log"

    id: Mapped[uuid.UUID] = _uuid_column()
    account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )
    event: Mapped[str] = mapped_column(String(32), nullable=False)
    occurred_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    correlation_id: Mapped[str] = mapped_column(String(64), nullable=False)

    __table_args__ = (
        Index("ix_auth_audit_log_occurred_at", "occurred_at"),
        # [0030] Account deletion's SET NULL probes this column.
        Index(
            "ix_auth_audit_log_account_id",
            "account_id",
            postgresql_where=text("account_id IS NOT NULL"),
        ),
    )


class PendingSignup(Base):
    """A signup form held until its number or address is verified [0031].

    **Written only through raw SQL** in :mod:`app.auth.pending`, which
    documents the verify-first flow [C-07]. The class exists so the
    metadata Alembic compares against describes the table: without it an
    autogenerated migration would drop every draft in flight.

    Owner-private like ``profile`` -- it carries an address -- and read by
    no route.

    :ivar id: Surrogate key
    :ivar phone: The number the draft is for; exactly one of this and
        ``email`` [0032]
    :ivar email: Or the address it is for
    :ivar role: What the person signed up as
    :ivar self_name: The name they typed
    :ivar address_house: House or flat
    :ivar address_road: Road or area
    :ivar address_city: City or district
    :ivar address_postcode: The four-digit postcode
    :ivar centre_name: A coaching centre's name, for that role only
    :ivar username: The username the draft asked for, as typed after
        trimming [0038]. Reserves nothing [BR2.3]; null only for a draft
        saved before ``0038``, which creates an account with none [BR2.7]
    :ivar otp_request_id: The one code whose verification completes this
        draft; SET NULL so the code purge never blocks on a draft
    :ivar created_at: When the draft was saved
    :ivar expires_at: After which it can no longer be completed
    """

    __tablename__ = "pending_signup"

    id: Mapped[uuid.UUID] = _uuid_column()
    phone: Mapped[str | None] = mapped_column(String(20), nullable=True, unique=True)
    email: Mapped[str | None] = mapped_column(String(254), nullable=True, unique=True)
    role: Mapped[str] = mapped_column(String(16), nullable=False)
    self_name: Mapped[str] = mapped_column(String(120), nullable=False)
    address_house: Mapped[str | None] = mapped_column(Text, nullable=True)
    address_road: Mapped[str | None] = mapped_column(Text, nullable=True)
    address_city: Mapped[str | None] = mapped_column(Text, nullable=True)
    address_postcode: Mapped[str | None] = mapped_column(String(4), nullable=True)
    centre_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    otp_request_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("otp_request.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    expires_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    username: Mapped[str | None] = mapped_column(String(20), nullable=True)

    __table_args__ = (
        CheckConstraint(
            "role IN ('teacher', 'student', 'guardian', 'coaching')",
            name="ck_pending_signup_role",
        ),
        CheckConstraint(
            "(phone IS NULL) <> (email IS NULL)",
            name="ck_pending_signup_one_identifier",
        ),
        Index("ix_pending_signup_otp_request_id", "otp_request_id"),
        # The retention purge deletes by age.
        Index("ix_pending_signup_created_at", "created_at"),
    )


class UsernameHold(Base):
    """A released username nobody else may take until ``held_until`` [0038].

    **Stores no username, ever** [BR7.1]: the identifier is a keyed digest
    of the lowercase name (:func:`app.accounts.usernames.hold_digest`), so
    a dump of this table yields nothing without the separately-held key.

    One row per digest; a later release of the same name replaces the
    expiry and the releasing account, and ``created_at`` keeps the first
    [BR7.3]. A rename or reclaim names the account that gave the name up,
    which alone may take it back while the hold is live; a deletion names
    nobody; erasing the releasing account clears it, by ``SET NULL``, so
    the hold goes on blocking everyone until it expires [BR7.4].

    :ivar key_digest: The keyed digest of the name's key, never the text
    :ivar held_until: The release plus exactly 30 days; live while now is
        strictly earlier [BR7.2], and the purge's age column [BR7.6]
    :ivar releasing_account_id: The account that may take it back, or None
    :ivar created_at: When this digest's row was first written
    """

    __tablename__ = "username_hold"

    key_digest: Mapped[str] = mapped_column(String(64), primary_key=True)
    held_until: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    releasing_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "account.id",
            ondelete="SET NULL",
            name=conv("fk_username_hold_releasing_account_id_account"),
        ),
        nullable=True,
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        Index("ix_username_hold_held_until", "held_until"),
        Index(
            "ix_username_hold_releasing_account_id",
            "releasing_account_id",
            postgresql_where=text("releasing_account_id IS NOT NULL"),
        ),
    )


class StagingSmsOutbox(Base):
    """Messages the null gateway did not send, readable on staging [0003].

    **Must never hold a row in production**; the table exists in every
    environment so staging and production share one schema. Written and
    read only through raw SQL in :mod:`app.gateway.outbox`. The class
    exists so the metadata Alembic compares against describes the table.

    :ivar id: Surrogate key
    :ivar phone: The destination number; exactly one of this and
        ``email`` [0032]
    :ivar email: Or the destination address
    :ivar message: The rendered body
    :ivar correlation_id: Ties the entry to the issuing request
    :ivar recorded_at: When it was recorded; reads ignore anything older
        than five minutes
    """

    __tablename__ = "staging_sms_outbox"

    id: Mapped[uuid.UUID] = _uuid_column()
    phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    email: Mapped[str | None] = mapped_column(String(254), nullable=True)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    correlation_id: Mapped[str] = mapped_column(String(64), nullable=False)
    recorded_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        CheckConstraint(
            "(phone IS NULL) <> (email IS NULL)",
            name="ck_staging_sms_outbox_one_identifier",
        ),
        # Reads are by destination, newest first, inside a short window.
        Index("ix_staging_sms_outbox_phone_recorded", "phone", "recorded_at"),
        Index("ix_staging_sms_outbox_email_recorded", "email", "recorded_at"),
    )


# ---------------------------------------------------------------------------
# Created EMPTY and never written by this Unit. [BR6.1]
#
# Empty is not absent: a query against a table that does not exist fails, so
# lens resolution needs both to exist. This is table shape only -- not an
# ownership transfer, and not a dependency on U4, which owns their behaviour
# and extends their columns. A test asserts this Unit contains no INSERT,
# UPDATE or DELETE against either.
# ---------------------------------------------------------------------------


class Owner(Base):
    """A teacher's ownership of batches. Read by lens resolution.

    **U4 owns this table's behaviour; U3 creates its shape.** The rows the
    skeleton needs come from a committed seed script, never from
    application code [BR6.3].

    :ivar id: Surrogate key
    :ivar account_id: The account that owns batches, or NULL once that
        teacher deleted their account: the batches stay as history that
        no lens can write to [BR1.6 amended, 0010]
    :ivar created_at: When ownership was recorded
    """

    __tablename__ = "owner"

    id: Mapped[uuid.UUID] = _uuid_column()
    account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    # [0022] A solo tutor or a coaching centre. Defaults to the solo
    # tutor every owner has always been; a centre is created only by the
    # one path that names it.
    kind: Mapped[str] = mapped_column(
        _OWNER_KIND, nullable=False, server_default=text("'teacher'")
    )
    name: Mapped[str | None] = mapped_column(String(120), nullable=True)

    __table_args__ = (
        Index("ix_owner_account_id", "account_id"),
        CheckConstraint(
            "kind = 'teacher' OR account_id IS NULL",
            name="ck_owner_organisation_has_no_account",
        ),
        CheckConstraint(
            "kind = 'teacher' OR length(trim(name)) > 0",
            name="ck_owner_organisation_is_named",
        ),
    )


class OwnerMember(Base):
    """One person's place in a coaching centre [0022].

    **Nothing until accepted.** An invitation names a phone number, and a
    number is not that person's agreement -- the rule a seat follows. The
    lens a membership gives is granted only while ``decision`` is
    ``accepted`` and ``revoked_at`` is unset, both read inside the
    granting query.

    :ivar id: Surrogate key
    :ivar owner_id: The centre
    :ivar account_id: The person, once an account holds the number
    :ivar invited_phone: The number invited, canonical, or None for an
        invitation by email alone [0037]. Legacy manager rows may hold
        ``""``, which every reader treats as absent
    :ivar invited_email: The address invited, lowercased, or None
    :ivar display_name: The name the inviting manager typed
    :ivar role: ``manager`` or ``teacher``
    :ivar decision: ``pending``, ``accepted`` or ``declined``
    :ivar invited_by_account_id: Who invited them
    :ivar created_at: When they were invited
    :ivar decided_at: When they accepted or declined
    :ivar revoked_at: When a manager ended the membership, or None
    """

    __tablename__ = "owner_member"

    id: Mapped[uuid.UUID] = _uuid_column()
    owner_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("owner.id", ondelete="CASCADE"),
        nullable=False,
    )
    account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )
    invited_phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    invited_email: Mapped[str | None] = mapped_column(String(254), nullable=True)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    role: Mapped[str] = mapped_column(_MEMBER_ROLE, nullable=False)
    decision: Mapped[str] = mapped_column(_DECISION, nullable=False)
    invited_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    decided_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    revoked_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # [0036] When the member agreed to be named on the centre's public page.
    public_name_consent_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    __table_args__ = (
        CheckConstraint(
            "length(trim(display_name)) > 0", name="ck_owner_member_display_name"
        ),
        Index("ix_owner_member_owner_id", "owner_id"),
        Index("ix_owner_member_account_id", "account_id"),
        Index("ix_owner_member_invited_phone", "invited_phone"),
        Index(
            "uq_owner_member_live_phone",
            "owner_id",
            "invited_phone",
            unique=True,
            postgresql_where=text("revoked_at IS NULL"),
        ),
        # [0037] Invited by phone, by email, or both [BR1.8].
        CheckConstraint(
            "invited_phone IS NOT NULL OR invited_email IS NOT NULL",
            name="ck_owner_member_has_contact",
        ),
        CheckConstraint(
            "invited_email = lower(invited_email)",
            name="ck_owner_member_invited_email_lower",
        ),
        Index(
            "uq_owner_member_live_email",
            "owner_id",
            "invited_email",
            unique=True,
            postgresql_where=text("revoked_at IS NULL AND invited_email IS NOT NULL"),
        ),
        # The matcher's invitation statement, across centres [NFR8.8].
        Index(
            "ix_owner_member_unlinked_email",
            "invited_email",
            postgresql_where=text(
                "revoked_at IS NULL AND account_id IS NULL "
                "AND invited_email IS NOT NULL"
            ),
        ),
    )


class Student(Base):
    """A teacher's record of one student, independent of any batch.

    Owned by ``owner``, never by an account: it is what the teacher typed
    -- a name and two numbers -- and it grants no lens on its own. A
    student sits in any number of the owner's batches, one
    :class:`Enrollment` per batch [0018].

    **The seats carry a synchronized copy of these fields.** Every read
    that grants a lens, generates a fee or renders a roster reads the
    seat, and ``app.students.service`` is the one writer that keeps every
    seat of a student in step with this row in the same transaction.

    :ivar id: Surrogate key
    :ivar owner_id: The owner whose student this is
    :ivar display_name: The teacher-typed name
    :ivar student_phone: The student's number, canonical; unique per owner
    :ivar guardian_phone: The guardian's number, canonical
    :ivar student_email: The student's address, lowercased; unique per
        owner [0037]
    :ivar guardian_email: The guardian's address, lowercased; not unique
    :ivar archived_at: Set when the teacher removed a student whose seats
        must outlive them as history; an archived student is hidden
    :ivar created_at: When the student was recorded
    """

    __tablename__ = "student"

    id: Mapped[uuid.UUID] = _uuid_column()
    owner_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("owner.id", ondelete="CASCADE"),
        nullable=False,
    )
    display_name: Mapped[str] = mapped_column(Text, nullable=False)
    student_phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    guardian_phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    student_email: Mapped[str | None] = mapped_column(String(254), nullable=True)
    guardian_email: Mapped[str | None] = mapped_column(String(254), nullable=True)
    archived_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    # The create request's retry key, so a resend after a lost response
    # returns this student instead of making a second one [audit C-25].
    client_mutation_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True), nullable=True
    )

    __table_args__ = (
        Index("ix_student_owner_id", "owner_id"),
        Index(
            "uq_student_owner_mutation",
            "owner_id",
            "client_mutation_id",
            unique=True,
            postgresql_where=text("client_mutation_id IS NOT NULL"),
        ),
        Index(
            "uq_student_owner_phone",
            "owner_id",
            "student_phone",
            unique=True,
            postgresql_where=text("student_phone IS NOT NULL"),
        ),
        # [0037] A student email is unique per teacher, as the number is.
        Index(
            "uq_student_owner_email",
            "owner_id",
            "student_email",
            unique=True,
            postgresql_where=text("student_email IS NOT NULL"),
        ),
        CheckConstraint(
            "student_email = lower(student_email)",
            name="ck_student_student_email_lower",
        ),
        CheckConstraint(
            "guardian_email = lower(guardian_email)",
            name="ck_student_guardian_email_lower",
        ),
    )


class Enrollment(Base):
    """A student's place in a batch, and the teacher-typed display name.

    ``display_name`` lives here rather than on :class:`Profile`, and that
    split is what makes the privacy boundary structural: a teacher reads
    this column and never reaches ``Profile`` [BR3.1].

    **There is no ``role`` column** [BR1.1]. U3 carried one, because its
    shell seated one account per row and needed to say which part that
    account played. U4 puts both links on a single row instead, so the
    seat IS the relationship: a guardian reaching this enrollment reaches
    the child's enrollment, which ``role`` could not express.

    **The two erasure markers are per LINK, not per row** [BR6.2]. One
    flag cannot express the four states, because a guardian's erasure
    would then permanently block a student who never claimed that seat
    and never erased anything.

    :ivar id: Surrogate key
    :ivar batch_id: The batch this seat belongs to
    :ivar student_id: The owner's student this seat belongs to
    :ivar student_account_id: The student, or NULL while the seat is
        dormant
    :ivar guardian_account_id: The guardian recorded for this seat, if any
    :ivar display_name: The teacher-typed name
    :ivar guardian_phone: The teacher-typed guardian contact
    :ivar student_phone: The teacher-typed STUDENT number, canonical. What
        links the seat to the student's account, at creation when that
        account exists and at sign-up when it does not [0008]
    :ivar student_email: The teacher-typed student address, lowercased; a
        copy of the student's, as ``student_phone`` is [0037]
    :ivar guardian_email: The teacher-typed guardian address, likewise
    :ivar fee_amount: This seat's fee, or NULL to inherit the batch
        default. Zero is a real fee of zero, which is a waiver
    :ivar joined_on: When the student joined
    :ivar inactive_from: The date after which no cycle generates
    :ivar student_decision: Whether the student link's holder accepted
    :ivar guardian_decision: Whether the guardian link's holder accepted
    :ivar student_relink_blocked_at: Set when the student erased
    :ivar guardian_relink_blocked_at: Set when the guardian erased
    :ivar created_at: When the enrollment was recorded
    """

    __tablename__ = "enrollment"

    id: Mapped[uuid.UUID] = _uuid_column()
    # [0030, audit C-26] ``0002`` deferred this key to a migration that
    # never landed; ``0030`` added it. No ON DELETE, matching the
    # migration, so deleting a batch that still has seats is refused.
    batch_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True), ForeignKey("batch.id"), nullable=False
    )
    # Which of the owner's students this seat belongs to [0018].
    # NULL only for a seat whose batch row is missing, which the 0018
    # backfill could give no owner; every seat the app writes has one.
    student_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("student.id", ondelete="RESTRICT"),
        nullable=True,
    )
    # SET NULL on BOTH links, matched deliberately [BR1.2, 0007]. The
    # student link was CASCADE until 0007 while the guardian link beside
    # it was SET NULL, so one user action meant two different things
    # depending on which role the account held -- a student's deletion
    # removed the enrollment row and the six tables cascading from it,
    # taking the teacher's attendance, marks and settled fee ledger for
    # that seat, while a guardian's deletion lost nothing.
    #
    # The rule the enumeration produced: a CASCADE to account.id is
    # wrong exactly when its table's disposition is RETAIN_WITH_BASIS,
    # because the manifest already says the row must survive.
    student_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "account.id",
            ondelete="SET NULL",
            # Named by 0001 for the column 0002 renamed.
            name=conv("fk_enrollment_account_id_account"),
        ),
        nullable=True,
    )
    guardian_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "account.id",
            ondelete="SET NULL",
            name=conv("fk_enrollment_guardian_account"),
        ),
        nullable=True,
    )
    display_name: Mapped[str] = mapped_column(Text, nullable=False)
    guardian_phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    student_phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    student_email: Mapped[str | None] = mapped_column(String(254), nullable=True)
    guardian_email: Mapped[str | None] = mapped_column(String(254), nullable=True)
    fee_amount: Mapped[Money | None] = mapped_column(MoneyColumn, nullable=True)
    joined_on: Mapped[dt.date | None] = mapped_column(Date, nullable=True)
    inactive_from: Mapped[dt.date | None] = mapped_column(Date, nullable=True)
    # NO default, in Python or in the database [ADR-013]. Every insert
    # path must STATE the seat's initial state: a default is how a
    # future insert skips the decision silently, and the decision is
    # the only thing standing between a mistyped digit and a stranger
    # holding a lens over a child's records.
    student_decision: Mapped[str] = mapped_column(_DECISION, nullable=False)
    guardian_decision: Mapped[str] = mapped_column(_DECISION, nullable=False)
    student_relink_blocked_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    guardian_relink_blocked_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        Index("ix_enrollment_account_id", "student_account_id"),
        Index("ix_enrollment_batch_id", "batch_id"),
        Index("ix_enrollment_guardian_account_id", "guardian_account_id"),
        Index("ix_enrollment_student_phone", "student_phone"),
        Index("ix_enrollment_student_id", "student_id"),
        Index(
            "uq_enrollment_batch_student_record",
            "batch_id",
            "student_id",
            unique=True,
        ),
        Index(
            "uq_enrollment_batch_student",
            "batch_id",
            "student_account_id",
            unique=True,
            postgresql_where=text("student_account_id IS NOT NULL"),
        ),
        # [0030] The signup link finds seats by guardian number.
        Index(
            "ix_enrollment_guardian_phone",
            "guardian_phone",
            postgresql_where=text("guardian_phone IS NOT NULL"),
        ),
        # [0030] Created by raw SQL with its exact name; see the module
        # docstring on ``conv``.
        CheckConstraint(
            "fee_amount IS NULL OR fee_amount >= 0",
            name=conv("ck_enrollment_fee_amount_non_negative"),
        ),
        # [0037] The matcher and the email lookup find seats by address.
        Index(
            "ix_enrollment_student_email",
            "student_email",
            postgresql_where=text("student_email IS NOT NULL"),
        ),
        Index(
            "ix_enrollment_guardian_email",
            "guardian_email",
            postgresql_where=text("guardian_email IS NOT NULL"),
        ),
        CheckConstraint(
            "student_email = lower(student_email)",
            name="ck_enrollment_student_email_lower",
        ),
        CheckConstraint(
            "guardian_email = lower(guardian_email)",
            name="ck_enrollment_guardian_email_lower",
        ),
    )


class Batch(Base):
    """A teacher's class, carrying the fee defaults enrollments inherit.

    Keyed on ``owner_id`` rather than on an account, which is the
    indirection [AC2.1.3] that lets a batch outlive the person who
    created it -- a subscription anchored to a person cannot be handed
    over.

    ``collection_number`` is a teacher-typed payment **destination**, not
    money, and must never acquire a money type. ``fee_due_day`` is an
    integer day-of-month that matches the money gates' name tokens while
    carrying nothing of the kind, which is why BR3.3 allowlists it.

    :ivar id: Surrogate key
    :ivar owner_id: The owner whose batch this is
    :ivar name: The teacher's name for the class
    :ivar teacher_display_name: What students see the teacher called
    :ivar collection_number: Where payments are sent
    :ivar collection_channel: Which service that number belongs to
    :ivar default_fee: The fee an enrollment inherits when it sets none
    :ivar fee_due_day: Day of month 1-31; 29-31 clamp at generation
    :ivar marksheet_visible: U6's toggle; U4 only creates the column
    :ivar active: False collapses the batch to read-only history
    :ivar created_at: When the batch was created
    """

    __tablename__ = "batch"

    id: Mapped[uuid.UUID] = _uuid_column()
    owner_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("owner.id", ondelete="CASCADE", name=conv("fk_batch_owner")),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    teacher_display_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    collection_number: Mapped[str | None] = mapped_column(String(32), nullable=True)
    collection_channel: Mapped[str | None] = mapped_column(String(32), nullable=True)
    default_fee: Mapped[Money | None] = mapped_column(MoneyColumn, nullable=True)
    fee_due_day: Mapped[int | None] = mapped_column(Integer, nullable=True)
    marksheet_visible: Mapped[bool] = mapped_column(Boolean, nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False)
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        Index("ix_batch_owner_id", "owner_id"),
        CheckConstraint(
            "fee_due_day IS NULL OR (fee_due_day BETWEEN 1 AND 31)",
            name="ck_batch_fee_due_day",
        ),
        # [0030] Created by raw SQL with its exact name.
        CheckConstraint(
            "default_fee IS NULL OR default_fee >= 0",
            name=conv("ck_batch_default_fee_non_negative"),
        ),
    )


class PaymentMethod(Base):
    """A place a teacher accepts payment: mobile money or a bank account.

    A mobile method carries a number and nothing of the bank shape; a
    bank method carries account number, account name, provider and
    branch and no mobile number. Both shapes are enforced by ``CHECK``.
    A method is retired rather than deleted so submissions that point at
    it keep resolving.

    :ivar id: Surrogate key
    :ivar owner_id: The owner who accepts payment here
    :ivar kind: ``mobile`` or ``bank``
    :ivar provider: The mobile service or the bank's name
    :ivar mobile_number: The mobile-money number; mobile methods only
    :ivar account_number: The bank account number; bank methods only
    :ivar account_name: The bank account holder; bank methods only
    :ivar branch_name: The bank branch; bank methods only
    :ivar note: Free text shown with the method
    :ivar position: Display order within the owner's methods
    :ivar retired_at: When it stopped being offered; null while live
    :ivar created_at: When it was added
    :ivar updated_at: When it last changed
    """

    __tablename__ = "payment_method"

    id: Mapped[uuid.UUID] = _uuid_column()
    owner_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("owner.id", ondelete="CASCADE"),
        nullable=False,
    )
    kind: Mapped[str] = mapped_column(_PAYMENT_METHOD_KIND, nullable=False)
    provider: Mapped[str | None] = mapped_column(String(32), nullable=True)
    mobile_number: Mapped[str | None] = mapped_column(String(32), nullable=True)
    account_number: Mapped[str | None] = mapped_column(String(64), nullable=True)
    account_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    branch_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    note: Mapped[str | None] = mapped_column(String(200), nullable=True)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    retired_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    updated_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        CheckConstraint(
            "kind <> 'mobile' OR (mobile_number IS NOT NULL "
            "AND account_number IS NULL AND account_name IS NULL "
            "AND branch_name IS NULL)",
            name="ck_payment_method_mobile_shape",
        ),
        CheckConstraint(
            "kind <> 'bank' OR (account_number IS NOT NULL "
            "AND account_name IS NOT NULL AND provider IS NOT NULL "
            "AND branch_name IS NOT NULL AND mobile_number IS NULL)",
            name="ck_payment_method_bank_shape",
        ),
        Index("ix_payment_method_owner_id", "owner_id"),
    )


class PaymentSubmission(Base):
    """One payment a family reports, which the teacher approves or rejects.

    The destination is copied into ``destination_snapshot`` at
    submission so a later edit or retirement of the method cannot change
    what the family said they paid to. One or more ``PaymentClaim`` rows
    link back here, one per child's share.

    :ivar id: Surrogate key
    :ivar batch_id: The batch the payment is for
    :ivar payment_method_id: The method paid to; null once it is gone
    :ivar destination_snapshot: The method's details at submission
    :ivar total_amount: The whole amount paid, across all shares
    :ivar paid_on: The day the money moved
    :ivar transaction_id: The reference quoted; excludes ``from_account``
    :ivar from_account: The paying account instead of a reference
    :ivar payer_note: Free text from the payer
    :ivar submitted_by_account_id: Who reported it
    :ivar submitted_at: When it was reported
    :ivar status: ``pending``, ``approved`` or ``rejected``
    :ivar decision_note: The teacher's note on the decision
    :ivar decided_by_account_id: Who decided
    :ivar decided_at: When they decided
    :ivar previous_decision: The prior decision, kept on a correction
    :ivar client_mutation_id: The app's per-draft retry key, or null from
        a build that sends none; unique per submitting account
    """

    __tablename__ = "payment_submission"

    id: Mapped[uuid.UUID] = _uuid_column()
    batch_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("batch.id", ondelete="CASCADE"),
        nullable=False,
    )
    payment_method_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("payment_method.id", ondelete="SET NULL"),
        nullable=True,
    )
    destination_snapshot: Mapped[dict[str, object]] = mapped_column(
        JSON, nullable=False
    )
    total_amount: Mapped[Money] = mapped_column(MoneyColumn, nullable=False)
    paid_on: Mapped[dt.date] = mapped_column(Date, nullable=False)
    transaction_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    from_account: Mapped[str | None] = mapped_column(String(120), nullable=True)
    payer_note: Mapped[str | None] = mapped_column(String(500), nullable=True)
    submitted_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )
    submitted_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    status: Mapped[str] = mapped_column(_PAYMENT_SUBMISSION_STATUS, nullable=False)
    decision_note: Mapped[str | None] = mapped_column(String(500), nullable=True)
    decided_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )
    decided_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    previous_decision: Mapped[dict[str, object] | None] = mapped_column(
        JSON, nullable=True
    )
    client_mutation_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True), nullable=True
    )
    # What the teacher applied the payment to [0020]. No default: every
    # insert states it, and a missing purpose from an older app build is
    # turned into ``monthly`` by the service, where it is visible.
    purpose: Mapped[str] = mapped_column(_PAYMENT_PURPOSE, nullable=False)
    extra_fee_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True), ForeignKey("extra_fee.id"), nullable=True
    )
    # What the family chose, kept as they chose it, so they can be shown
    # that the teacher applied it elsewhere.
    requested_purpose: Mapped[str] = mapped_column(_PAYMENT_PURPOSE, nullable=False)
    requested_extra_fee_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True), ForeignKey("extra_fee.id"), nullable=True
    )

    __table_args__ = (
        CheckConstraint(
            "(purpose = 'extra') = (extra_fee_id IS NOT NULL)",
            name="ck_payment_submission_purpose_target",
        ),
        CheckConstraint(
            "(requested_purpose = 'extra') = (requested_extra_fee_id IS NOT NULL)",
            name="ck_payment_submission_requested_target",
        ),
        # THE replay guarantee [PA-DB-1]: a retried submit inserts
        # `ON CONFLICT DO NOTHING` against this and reads the winner.
        # Per account, so another account's identical UUID is no
        # duplicate; NULLs are distinct, so an old build is unaffected.
        UniqueConstraint(
            "submitted_by_account_id",
            "client_mutation_id",
            name="uq_payment_submission_account_mutation",
        ),
        CheckConstraint(
            "total_amount > 0", name="ck_payment_submission_total_positive"
        ),
        CheckConstraint(
            "transaction_id IS NULL OR from_account IS NULL",
            name="ck_payment_submission_one_reference",
        ),
        Index("ix_payment_submission_batch_id_status", "batch_id", "status"),
        # [0030] Duplicate payment references are found per batch.
        Index(
            "ix_payment_submission_batch_transaction",
            "batch_id",
            "transaction_id",
            postgresql_where=text("transaction_id IS NOT NULL"),
        ),
    )


class BatchSubject(Base):
    """One subject taught in a batch.

    A row rather than a column because a batch has one or more
    [AC2.1.1], and a separate table rather than an array because U6
    attaches exams to a subject and needs a key to reference.

    :ivar id: Surrogate key
    :ivar batch_id: The batch this subject belongs to
    :ivar name: The subject's name
    """

    __tablename__ = "batch_subject"

    id: Mapped[uuid.UUID] = _uuid_column()
    batch_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("batch.id", ondelete="CASCADE", name=conv("fk_batch_subject_batch")),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)

    __table_args__ = (Index("ix_batch_subject_batch_id", "batch_id"),)


class ScheduleSlot(Base):
    """One weekly recurring slot. U5 generates sessions from these.

    ``weekday`` is an integer with a CHECK constraint rather than a
    string, because a string admits 'Monday', 'monday' and 'Mon' as three
    different Mondays. The times are ``TIME`` rather than timestamps: a
    weekly recurrence has no date until U5 instantiates it.

    :ivar id: Surrogate key
    :ivar batch_id: The batch this slot belongs to
    :ivar weekday: 0-6, Monday through Sunday
    :ivar start_time: When the class starts
    :ivar end_time: When the class ends
    """

    __tablename__ = "schedule_slot"

    id: Mapped[uuid.UUID] = _uuid_column()
    batch_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("batch.id", ondelete="CASCADE", name=conv("fk_schedule_slot_batch")),
        nullable=False,
    )
    weekday: Mapped[int] = mapped_column(Integer, nullable=False)
    start_time: Mapped[dt.time] = mapped_column(Time, nullable=False)
    end_time: Mapped[dt.time] = mapped_column(Time, nullable=False)
    # [0024] Who teaches this weekly class and where, at a centre. NULL
    # for a solo tutor, and for a centre class not yet assigned.
    teacher_member_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("owner_member.id", ondelete="SET NULL"),
        nullable=True,
    )
    room_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("room.id", ondelete="SET NULL"),
        nullable=True,
    )

    __table_args__ = (
        CheckConstraint("weekday BETWEEN 0 AND 6", name="ck_schedule_slot_weekday"),
        # [0030] Created by raw SQL with its exact name.
        CheckConstraint(
            "end_time > start_time",
            name=conv("ck_schedule_slot_ends_after_start"),
        ),
        # [0030] A batch's timetable is read by batch.
        Index("ix_schedule_slot_batch_id", "batch_id"),
        # [0024] The SET NULL from owner_member fans out through this.
        Index("ix_schedule_slot_teacher_member_id", "teacher_member_id"),
    )


class HiddenBatchPreference(Base):
    """One person's choice to hide one inactive batch from their list.

    **A separate table, not a column on Enrollment** [AC2.6.3]. Hiding is
    per viewer: a student hiding a batch must not hide it from the
    guardian or the teacher, and a column on the shared enrollment row
    would be read by every lens that touches it.

    Keyed on ``account_id`` because the preference follows the person
    across lenses rather than the seat.

    :ivar id: Surrogate key
    :ivar account_id: Whose preference this is
    :ivar batch_id: The batch they hid
    :ivar hidden_at: When they hid it
    """

    __tablename__ = "hidden_batch_preference"

    id: Mapped[uuid.UUID] = _uuid_column()
    account_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "account.id",
            ondelete="CASCADE",
            name=conv("fk_hidden_batch_preference_account"),
        ),
        nullable=False,
    )
    batch_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "batch.id",
            ondelete="CASCADE",
            name=conv("fk_hidden_batch_preference_batch"),
        ),
        nullable=False,
    )
    hidden_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        UniqueConstraint("account_id", "batch_id", name="uq_hidden_batch_preference"),
        # [0030] A batch deletion fans out through this column.
        Index("ix_hidden_batch_preference_batch_id", "batch_id"),
    )


class FeeCycle(Base):
    """One enrollment's obligation for one period.

    **Deliberately thin, and the thinness is the design** [BR1.2]. Five
    columns and not one of them is money -- not charged, not paid, not
    outstanding, not a status. Every such quantity is derived by folding
    :class:`LedgerEntryRow` rows through ``app.money.derive``. A money
    column here would be a second source of truth that drifts from the
    entries producing it, silently and in the direction of whichever
    write path forgot to update it.

    The column set is asserted by a test rather than claimed in this
    docstring, on the project's standing rule that where a comment states
    a fact the fact is a claim and something must check it.

    **The unique constraint is the whole idempotency mechanism**
    [BR1.3, FR5.4]. Generation inserts with ``ON CONFLICT DO NOTHING``
    and the conflict is the SUCCESS path, never an error. This follows
    :class:`RateLimitCounter`'s built precedent: the second worker
    conflicts instead of reading a stale value. An application-level
    "has this already run?" guard passes a sequential test and
    double-charges under the two workers Phase 1 has.

    :ivar id: Surrogate key
    :ivar enrollment_id: The seat this obligation belongs to
    :ivar period: The calendar month as ``YYYY-MM``
    :ivar due_date: The computed due date after the short-month clamp,
        stored so a later change to the batch anchor does not move a due
        date a student has already been shown
    :ivar created_at: When the cycle was generated
    """

    __tablename__ = "fee_cycle"

    id: Mapped[uuid.UUID] = _uuid_column()
    enrollment_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("enrollment.id", ondelete="CASCADE"),
        nullable=False,
    )
    period: Mapped[str] = mapped_column(String(7), nullable=False)
    due_date: Mapped[dt.date] = mapped_column(Date, nullable=False)
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        UniqueConstraint(
            "enrollment_id",
            "period",
            name="uq_fee_cycle_enrollment_period",
        ),
        Index("ix_fee_cycle_enrollment_id", "enrollment_id"),
        # [0030] The balance fold sorts periods as text and relies on the
        # fixed ``YYYY-MM`` width. Created by raw SQL with its exact name.
        CheckConstraint(
            "period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'",
            name=conv("ck_fee_cycle_period_format"),
        ),
    )


class PaymentClaim(Base):
    """A claim that money was paid out of band, and its verification.

    One table rather than two, because one claim has at most one
    verification and the verification is a decision *about* that claim.
    FR9.2 requires the previous decision to be retained and visible,
    which is a column on the thing corrected rather than a second row.

    **A claim is an ASSERTION and a charge is the OBLIGATION.** That
    distinction is why the shortfall is measured against what the cycle
    CHARGED and never against what was claimed [BR5.3]: measuring against
    the claim would let a payer change what they owe by changing what
    they assert.

    ``claimed_amount`` is **not capped** at the outstanding balance
    [BR5.2]. Money may genuinely have been overpaid out of band, and
    blocking an over-claim at submission makes a real overpayment
    unreportable -- leaving a phone call as the only route, which is the
    thing this feature exists to remove.

    :ivar id: Surrogate key
    :ivar enrollment_id: The seat the claim is against
    :ivar period: The period the claim resolved to at submission --
        the oldest unpaid cycle, resolved once and stored
    :ivar claimed_amount: What the claimant says they paid
    :ivar channel: Which service the money moved through
    :ivar transaction_id: The reference the claimant quotes; nullable
        regardless of how OQ-1 is answered
    :ivar submitted_by_account_id: Who submitted it
    :ivar submitted_at: When it was submitted
    :ivar status: The server-set outcome the claimant is shown
    :ivar approved_amount: What the teacher accepted; null while pending
    :ivar shortfall_disposition: Carried or waived, required when the
        approval is below the charge and null when it is not
    :ivar verified_by_account_id: Who decided
    :ivar verified_at: When they decided
    :ivar previous_decision: The prior decision, retained on a correction
        and visible to the teacher AND to the student and guardian
    :ivar rejection_reason: Why the teacher rejected it; null otherwise
    :ivar payment_submission_id: The reported payment this share belongs
        to; null for a claim made before submissions existed. A linked
        claim may carry a zero share
    """

    __tablename__ = "payment_claim"

    id: Mapped[uuid.UUID] = _uuid_column()
    enrollment_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("enrollment.id", ondelete="CASCADE"),
        nullable=False,
    )
    period: Mapped[str] = mapped_column(String(7), nullable=False)
    claimed_amount: Mapped[Money] = mapped_column(MoneyColumn, nullable=False)
    channel: Mapped[str] = mapped_column(String(32), nullable=False)
    transaction_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # NULLABLE and SET NULL since 0007, matching `verified_by_account_id`
    # beside it [BR1.2]. The asymmetry was inside ONE table: a teacher's
    # deletion unlinked the verification and kept the claim, while a
    # student's deleted the claim outright -- the record of a payment
    # they submitted, with its transaction id and channel, on a table
    # the manifest marks RETAIN_WITH_BASIS.
    #
    # The column admits NULL because `SET NULL` against a NOT NULL
    # column is refused by PostgreSQL; the nullability is the
    # constraint's precondition, not an independent relaxation.
    submitted_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )
    submitted_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    # NO default, in Python or in the database, on the same reasoning as
    # the decision columns: every insert path states the claim's initial
    # status rather than inheriting one.
    status: Mapped[str] = mapped_column(_CLAIM_STATUS, nullable=False)
    approved_amount: Mapped[Money | None] = mapped_column(MoneyColumn, nullable=True)
    shortfall_disposition: Mapped[str | None] = mapped_column(
        _DISPOSITION, nullable=True
    )
    verified_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )
    verified_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    previous_decision: Mapped[dict[str, object] | None] = mapped_column(
        JSON, nullable=True
    )
    rejection_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    payment_submission_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("payment_submission.id", ondelete="SET NULL"),
        nullable=True,
    )
    # What this share was settled under [0020], and for an extra fee the
    # student's charge it settles. Monthly shares settle months.
    purpose: Mapped[str] = mapped_column(_PAYMENT_PURPOSE, nullable=False)
    extra_fee_charge_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True), ForeignKey("extra_fee_charge.id"), nullable=True
    )

    __table_args__ = (
        CheckConstraint(
            "(purpose = 'extra') = (extra_fee_charge_id IS NOT NULL)",
            name="ck_payment_claim_purpose_target",
        ),
        Index("ix_payment_claim_extra_fee_charge_id", "extra_fee_charge_id"),
        CheckConstraint(
            "claimed_amount > 0 OR "
            "(payment_submission_id IS NOT NULL AND claimed_amount = 0)",
            name="ck_payment_claim_claimed_amount_positive",
        ),
        CheckConstraint(
            "approved_amount IS NULL OR approved_amount >= 0",
            name="ck_payment_claim_approved_amount_non_negative",
        ),
        Index("ix_payment_claim_enrollment_id", "enrollment_id"),
        Index("ix_payment_claim_status", "status"),
        Index("ix_payment_claim_payment_submission_id", "payment_submission_id"),
        # [0030] An account deletion's SET NULL fans out through these.
        Index(
            "ix_payment_claim_submitted_by",
            "submitted_by_account_id",
            postgresql_where=text("submitted_by_account_id IS NOT NULL"),
        ),
        Index(
            "ix_payment_claim_verified_by",
            "verified_by_account_id",
            postgresql_where=text("verified_by_account_id IS NOT NULL"),
        ),
    )


class LedgerEntryRow(Base):
    """One append-only movement of money against an enrollment.

    **The persisted counterpart of ``app.money.LedgerEntry``**, which is
    a value *shape* owning no table, no row, no identifier and no
    supersession. Named ``LedgerEntryRow`` rather than ``LedgerEntry``
    precisely so the two cannot be confused at a call site: one is what
    an entry MEANS arithmetically, the other is where it lives.

    ``period`` is a **plain string, not a foreign key** to
    :class:`FeeCycle`, and the reason is a real case. A
    ``carry_forward`` lands on the receiving period, and at the moment a
    teacher approves a short January payment the February cycle row does
    not exist yet. Keying the entry to a cycle row would force generation
    to run before a carry could be written, which inverts the
    dependency -- and ``period`` is the opaque key the money module folds
    on, with no calendar knowledge of its own.

    ``amount`` is **always non-negative; the sign lives in the kind**
    [BR3.4]. The value type refuses a negative already; the table carries
    its own ``CHECK`` because the fold never sees a row a migration or a
    repair script inserted.

    ``superseded_by_id`` **drives what a teacher SEES, not what the
    balance IS** [BR3.3]. The fold sums every row including superseded
    ones and their compensations, because a compensating pair sums to
    zero.

    :ivar id: Surrogate key
    :ivar enrollment_id: The ledger balances at enrollment level, which
        is why credit belongs here and not to a cycle
    :ivar period: The period this entry sits in, as ``YYYY-MM``
    :ivar kind: One of the seven, closed
    :ivar amount: A non-negative amount
    :ivar payment_claim_id: The verification that produced this entry,
        so a guardian can be shown what happened to their payment
    :ivar superseded_by_id: The compensating entry, on a correction
    :ivar created_by_account_id: Who caused this entry; NULL for the
        generation job, which is the honest value -- nobody did
    :ivar created_at: When the entry was appended
    """

    __tablename__ = "ledger_entry"

    id: Mapped[uuid.UUID] = _uuid_column()
    enrollment_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("enrollment.id", ondelete="CASCADE"),
        nullable=False,
    )
    period: Mapped[str] = mapped_column(String(7), nullable=False)
    kind: Mapped[str] = mapped_column(_LEDGER_KIND, nullable=False)
    amount: Mapped[Money] = mapped_column(MoneyColumn, nullable=False)
    payment_claim_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("payment_claim.id", ondelete="SET NULL"),
        nullable=True,
    )
    superseded_by_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("ledger_entry.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        CheckConstraint("amount >= 0", name="ck_ledger_entry_amount_non_negative"),
        Index("ix_ledger_entry_enrollment_id", "enrollment_id"),
        Index("ix_ledger_entry_enrollment_period", "enrollment_id", "period"),
        Index("ix_ledger_entry_payment_claim_id", "payment_claim_id"),
        # Every read hiding corrected entries probes this column per row;
        # partial, because most entries are never superseded [audit C-04].
        Index(
            "ix_ledger_entry_superseded_by_id",
            "superseded_by_id",
            postgresql_where=text("superseded_by_id IS NOT NULL"),
        ),
        # [0030] An account deletion's SET NULL fans out through this.
        Index(
            "ix_ledger_entry_created_by",
            "created_by_account_id",
            postgresql_where=text("created_by_account_id IS NOT NULL"),
        ),
        # [0030] Created by raw SQL with its exact name.
        CheckConstraint(
            "period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'",
            name=conv("ck_ledger_entry_period_format"),
        ),
    )


class ExtraFee(Base):
    """One exam or other fee a teacher raised on a batch [0020].

    ``amount`` is the per-student default the fee was raised with --
    configuration, like ``batch.default_fee``. What each student owes is
    never stored: it is folded from :class:`ExtraFeeEntry` rows.

    :ivar id: Surrogate key
    :ivar batch_id: The batch it was raised on
    :ivar purpose: ``exam`` or ``other``
    :ivar label: The name families see
    :ivar exam_id: The exam an exam fee is for, if linked
    :ivar amount: The per-student default
    :ivar due_on: When it is due
    :ivar created_by_account_id: Who raised it
    :ivar client_mutation_id: The app's retry key, if sent
    :ivar created_at: When it was raised
    """

    __tablename__ = "extra_fee"

    id: Mapped[uuid.UUID] = _uuid_column()
    batch_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("batch.id", ondelete="CASCADE"),
        nullable=False,
    )
    purpose: Mapped[str] = mapped_column(_EXTRA_FEE_PURPOSE, nullable=False)
    label: Mapped[str] = mapped_column(String(80), nullable=False)
    exam_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("exam.id", ondelete="SET NULL"),
        nullable=True,
    )
    amount: Mapped[Money] = mapped_column(MoneyColumn, nullable=False)
    due_on: Mapped[dt.date] = mapped_column(Date, nullable=False)
    created_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )
    client_mutation_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True), nullable=True
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        CheckConstraint("amount >= 0", name="ck_extra_fee_amount_non_negative"),
        CheckConstraint("length(trim(label)) > 0", name="ck_extra_fee_label"),
        CheckConstraint(
            "purpose = 'exam' OR exam_id IS NULL", name="ck_extra_fee_exam_only"
        ),
        UniqueConstraint(
            "created_by_account_id",
            "client_mutation_id",
            name="uq_extra_fee_account_mutation",
        ),
        Index("ix_extra_fee_batch_id", "batch_id"),
    )


class ExtraFeeCharge(Base):
    """One student's place under one extra fee [0020].

    **No money column**, for :class:`FeeCycle`'s reason: what was charged,
    paid and is still owed is folded from :class:`ExtraFeeEntry` rows, so
    a stored figure could only drift from them. The unique constraint is
    the whole idempotency mechanism for raising a fee.

    :ivar id: Surrogate key
    :ivar extra_fee_id: The fee
    :ivar enrollment_id: The student's seat
    :ivar created_at: When the charge was placed
    """

    __tablename__ = "extra_fee_charge"

    id: Mapped[uuid.UUID] = _uuid_column()
    extra_fee_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("extra_fee.id", ondelete="CASCADE"),
        nullable=False,
    )
    enrollment_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("enrollment.id", ondelete="CASCADE"),
        nullable=False,
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        UniqueConstraint(
            "extra_fee_id",
            "enrollment_id",
            name="uq_extra_fee_charge_fee_enrollment",
        ),
        Index("ix_extra_fee_charge_enrollment_id", "enrollment_id"),
    )


class ExtraFeeEntry(Base):
    """One append-only movement of money against an extra fee's charge.

    **Its own table, never rows in** :class:`LedgerEntryRow`. Every reader
    of that table treats a period as a month -- settling the oldest
    first, measuring lateness, listing months owed -- and would sweep an
    exam fee into each of those silently. Kept apart, no monthly reader
    can reach it. Three kinds only, checked by the table: ``charge``,
    ``receipt`` and ``forgiveness``.

    :ivar id: Surrogate key
    :ivar extra_fee_charge_id: The student's charge
    :ivar kind: ``charge``, ``receipt`` or ``forgiveness``
    :ivar amount: A non-negative amount; the sign lives in the kind
    :ivar payment_claim_id: The decision that wrote it, if any
    :ivar superseded_by_id: The compensating entry, on a correction
    :ivar created_by_account_id: Who caused it
    :ivar created_at: When it was appended
    """

    __tablename__ = "extra_fee_entry"

    id: Mapped[uuid.UUID] = _uuid_column()
    extra_fee_charge_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("extra_fee_charge.id", ondelete="CASCADE"),
        nullable=False,
    )
    kind: Mapped[str] = mapped_column(_LEDGER_KIND, nullable=False)
    amount: Mapped[Money] = mapped_column(MoneyColumn, nullable=False)
    payment_claim_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("payment_claim.id", ondelete="SET NULL"),
        nullable=True,
    )
    superseded_by_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("extra_fee_entry.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        CheckConstraint("amount >= 0", name="ck_extra_fee_entry_amount_non_negative"),
        CheckConstraint(
            "kind IN ('charge', 'receipt', 'forgiveness')",
            name="ck_extra_fee_entry_kind",
        ),
        Index("ix_extra_fee_entry_charge_id", "extra_fee_charge_id"),
        Index("ix_extra_fee_entry_payment_claim_id", "payment_claim_id"),
        # [0030] Reads hiding corrected entries probe this column.
        Index(
            "ix_extra_fee_entry_superseded_by_id",
            "superseded_by_id",
            postgresql_where=text("superseded_by_id IS NOT NULL"),
        ),
    )


class Expense(Base):
    """One amount an owner spent [0021].

    **Append-only.** A mistake is voided, with who and why, and entered
    again; ``amount`` is never rewritten, and the application role holds
    no ``UPDATE`` on it.

    :ivar id: Surrogate key
    :ivar owner_id: Whose spending this is
    :ivar category: One of :data:`EXPENSE_CATEGORY_VALUES`
    :ivar what: The detail, as typed
    :ivar amount: What was spent, more than zero
    :ivar spent_on: The day the money went
    :ivar payee: Who it was paid to, if said
    :ivar note: A receipt number or other note, if any
    :ivar batch_id: The batch it was for, if any
    :ivar extra_fee_id: The exam or other fee it was spent for, if any
    :ivar recorded_by_account_id: Who recorded it
    :ivar client_mutation_id: The app's retry key, if sent
    :ivar created_at: When it was recorded
    :ivar voided_at: When it was voided, or None while it stands
    :ivar voided_by_account_id: Who voided it
    :ivar void_reason: Why
    """

    __tablename__ = "expense"

    id: Mapped[uuid.UUID] = _uuid_column()
    owner_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("owner.id", ondelete="CASCADE"),
        nullable=False,
    )
    category: Mapped[str] = mapped_column(_EXPENSE_CATEGORY, nullable=False)
    what: Mapped[str] = mapped_column(String(120), nullable=False)
    amount: Mapped[Money] = mapped_column(MoneyColumn, nullable=False)
    spent_on: Mapped[dt.date] = mapped_column(Date, nullable=False)
    payee: Mapped[str | None] = mapped_column(String(80), nullable=True)
    note: Mapped[str | None] = mapped_column(String(200), nullable=True)
    batch_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("batch.id", ondelete="SET NULL"),
        nullable=True,
    )
    extra_fee_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("extra_fee.id", ondelete="SET NULL"),
        nullable=True,
    )
    recorded_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )
    client_mutation_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True), nullable=True
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    voided_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    voided_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )
    void_reason: Mapped[str | None] = mapped_column(String(200), nullable=True)

    # [0026] The salary line this payment is against, or None.
    salary_line_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("salary_line.id", ondelete="SET NULL"),
        nullable=True,
    )

    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_expense_amount_positive"),
        CheckConstraint("length(trim(what)) > 0", name="ck_expense_what"),
        CheckConstraint(
            "voided_at IS NOT NULL OR void_reason IS NULL",
            name="ck_expense_void_reason_only_when_voided",
        ),
        UniqueConstraint(
            "recorded_by_account_id",
            "client_mutation_id",
            name="uq_expense_account_mutation",
        ),
        Index("ix_expense_owner_spent_on", "owner_id", "spent_on"),
        Index("ix_expense_salary_line", "salary_line_id"),
    )


class ReminderEvent(Base):
    """One fee reminder, recorded as an event and not as a flag.

    **An event, because a boolean cannot express channel, a failed send,
    or a second reminder** [BR7.1, FR10.3], and would force a migration
    the moment a second channel arrives. The teacher-facing "reminded 3
    days ago" / "Never reminded" state is derived as the latest event per
    ``(enrollment, period)``.

    ``outcome`` carries ``pending`` as well as ``sent`` and ``failed``
    because the row is committed BEFORE the push is dispatched
    [reliability-design § 5]. The order is the opposite of the intuitive
    one deliberately: writing the event after a successful dispatch loses
    the record of a send that happened if the process dies in between.

    A failed send is **recorded, not swallowed** [BR7.2]. Best-effort
    delivery is the project's stated exception to "silent failures are
    not acceptable", and that exception covers not SURFACING the failure;
    it does not cover failing to record it, which is why ``outcome`` is a
    column.

    :ivar id: Surrogate key
    :ivar enrollment_id: The seat the reminder was about
    :ivar period: The period being chased, as ``YYYY-MM``
    :ivar channel: V1 ships ``push`` only; the column exists so a second
        channel is data rather than a migration
    :ivar sent_at: When the reminder was dispatched
    :ivar sent_by_account_id: The teacher who sent it
    :ivar outcome: ``pending`` before dispatch, then ``sent`` or
        ``failed``
    """

    __tablename__ = "reminder_event"

    id: Mapped[uuid.UUID] = _uuid_column()
    enrollment_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("enrollment.id", ondelete="CASCADE"),
        nullable=False,
    )
    period: Mapped[str] = mapped_column(String(7), nullable=False)
    channel: Mapped[str] = mapped_column(String(32), nullable=False)
    sent_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    sent_by_account_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="CASCADE"),
        nullable=False,
    )
    outcome: Mapped[str] = mapped_column(_REMINDER_OUTCOME, nullable=False)

    __table_args__ = (
        Index("ix_reminder_event_enrollment_period", "enrollment_id", "period"),
        # [0030] An account deletion fans out through this column.
        Index("ix_reminder_event_sent_by", "sent_by_account_id"),
    )


class JobHeartbeat(Base):
    """When a scheduled job last succeeded, and what it did.

    **The mechanism behind the absence-of-success alert** [NFR25.9], and
    the most important row in the unit. D3 is the first thing in this
    product that acts without a user, and the failure that matters is not
    a job that fails loudly -- it is a job that *stops existing*.
    Self-healing is what makes that silence invisible: the system looks
    healthy right up to the moment somebody notices nobody has been
    billed since March.

    Four properties, each answering a way this could be built uselessly:

    * **Written by the job, not by the scheduler.** A scheduler firing a
      command that immediately crashes would still stamp a timer-level
      heartbeat. This row means *the work ran*.
    * **One row, updated in place.** The question is "when did this last
      succeed", which is a single value; an append-only run log would
      answer the same question and grow unboundedly.
    * **The counts ride along**, because they are in hand at the moment
      the row is written and are queryable without a metrics backend.
    * **A table, not a file and not process memory.** The instance is
      replaced on every deploy -- the exact event the alert exists to
      detect.

    **A run that finds nothing due still writes the row**, with
    ``cycles_created = 0`` [observability-design § 1.1a]. Generation is
    monthly, so most days legitimately create nothing; stamping only on
    ``> 0`` would leave the row stale for weeks during correct operation,
    fire the 48-hour alert constantly, and get it muted -- reaching the
    alert's own failure mode by the opposite route. The write is
    unconditional on OUTCOME and conditional only on COMPLETION.

    :ivar job_name: The job this row describes, and the primary key
    :ivar last_success_at: When the job last completed
    :ivar cycles_created: Cycles inserted on that run
    :ivar cycles_skipped: Cycles that conflicted and did nothing
    :ivar periods_failed: Enrollment-periods that raised and were skipped
    """

    __tablename__ = "job_heartbeat"

    job_name: Mapped[str] = mapped_column(Text, primary_key=True)
    last_success_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    cycles_created: Mapped[int] = mapped_column(Integer, nullable=False)
    cycles_skipped: Mapped[int] = mapped_column(Integer, nullable=False)
    periods_failed: Mapped[int] = mapped_column(Integer, nullable=False)


class Session(Base):
    """One instance of a class: a date and time a batch met.

    **Materialised rows, not a computed view of the recurrence rule.**
    ``ScheduleSlot`` holds the weekly recurrence; the instances are rows
    because attendance, the topic log and a reschedule all attach to a
    specific occurrence, and AC3.0.2 requires a schedule change to leave
    past sessions untouched -- which a computed view cannot do, because
    recomputing it moves history [BR1.2].

    **This row carries the product's first optimistic-concurrency
    version.** Verified rather than assumed: no other table in this
    module has a version column, and the only concurrency primitives in
    the backend are ``SELECT ... FOR UPDATE`` in three places. A
    pessimistic lock is the wrong tool for this path specifically -- the
    contender is not a concurrent request but a STALE one, composed
    hours earlier on a phone with no connectivity, and there is no
    transaction to hold open across that gap [BR3.3, ADR-006].

    ``topic_version`` is **separate** from ``attendance_version``
    because the two queued paths touch disjoint columns. One shared
    counter would refuse a topic log because a roster arrived, which is
    a conflict the teacher cannot act on: there is nothing to compare
    and nothing to re-apply differently.

    :ivar id: Surrogate key
    :ivar batch_id: The batch that met
    :ivar batch_subject_id: Which subject this taught, or NULL
    :ivar date: The occurrence's date
    :ivar start_time: When it starts
    :ivar end_time: When it ends, or NULL
    :ivar topic: What was covered, or NULL while unlogged [BR2.2]
    :ivar notes: Free-text note on the class, or NULL
    :ivar status: ``scheduled``, ``held`` or ``cancelled``
    :ivar origin: ``recurrence`` or ``ad_hoc``; no default [BR1.4]
    :ivar attendance_version: The roster's optimistic version
    :ivar topic_version: The topic log's own optimistic version
    :ivar created_at: When the row was created
    """

    __tablename__ = "session"

    id: Mapped[uuid.UUID] = _uuid_column()
    batch_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("batch.id", ondelete="CASCADE"),
        nullable=False,
    )
    # SET NULL rather than CASCADE: a subject removed from the batch
    # must not delete the history of the classes that taught it.
    batch_subject_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("batch_subject.id", ondelete="SET NULL"),
        nullable=True,
    )
    date: Mapped[dt.date] = mapped_column(Date, nullable=False)
    start_time: Mapped[dt.time] = mapped_column(Time, nullable=False)
    end_time: Mapped[dt.time | None] = mapped_column(Time, nullable=True)
    # Nullable, and that is BR2.2: an unwritten topic is a different
    # fact from one the teacher saved as blank, and collapsing the two
    # makes "topics covered in each" unanswerable.
    topic: Mapped[str | None] = mapped_column(String(2000), nullable=True)
    notes: Mapped[str | None] = mapped_column(String(2000), nullable=True)
    status: Mapped[str] = mapped_column(_SESSION_STATUS, nullable=False)
    origin: Mapped[str] = mapped_column(_SESSION_ORIGIN, nullable=False)
    attendance_version: Mapped[int] = mapped_column(Integer, nullable=False)
    topic_version: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    # [0024] Who teaches this class and where. Copied from the slot at
    # generation; ``override`` when a manager set them for this class
    # alone, so a later change to the slot leaves it as it is.
    teacher_member_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("owner_member.id", ondelete="SET NULL"),
        nullable=True,
    )
    room_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("room.id", ondelete="SET NULL"),
        nullable=True,
    )
    assignment_source: Mapped[str] = mapped_column(
        _ASSIGNMENT_SOURCE, nullable=False, server_default=text("'slot'")
    )

    __table_args__ = (
        # The whole idempotency mechanism [BR1.3]. Generation inserts
        # with ON CONFLICT DO NOTHING and the conflict is the SUCCESS
        # path -- the same shape as uq_fee_cycle_enrollment_period and
        # RateLimitCounter's constraint before it.
        UniqueConstraint(
            "batch_id",
            "date",
            "start_time",
            name="uq_session_batch_date_start",
        ),
        Index("ix_session_batch_id", "batch_id"),
        Index("ix_session_batch_date", "batch_id", "date"),
        # [0024] The SET NULL from owner_member fans out through this.
        Index("ix_session_teacher_member_id", "teacher_member_id"),
        CheckConstraint(
            "attendance_version >= 0",
            name="ck_session_attendance_version_non_negative",
        ),
        CheckConstraint(
            "topic_version >= 0",
            name="ck_session_topic_version_non_negative",
        ),
    )


class QueuedSubmission(Base):
    """One accepted queued write, and the row both guarantees live on.

    **A table rather than a column, and that is the design.** § B.7
    requires a replayed ``client_mutation_id`` to return the ORIGINAL
    stored result with 200 and never write twice. A roster is MANY
    attendance rows sharing ONE mutation id, so a unique constraint on
    that column cannot live on ``attendance``: per-row it is not unique
    for the write it is meant to protect, and absent it leaves
    idempotency to application logic.

    **That is the shape D3's double-crediting defect had** -- a write
    with no natural key to conflict on. Here the key exists and is the
    constraint [reliability-design § 5].

    **It serves both queued paths**, which is what ``kind`` is for. The
    topic log is on the same device queue under the same rules [BR2.1],
    so it needs the same replay store -- and reusing this table
    unchanged could not work, because ``UNIQUE (session_id,
    resulting_version)`` is attendance-versioned and a topic write
    reaching topic version N+1 would collide with the roster write that
    reached attendance version N+1 on the same session.

    :ivar id: Surrogate key
    :ivar session_id: The session this wrote
    :ivar kind: Which queued path produced it
    :ivar submitted_by_account_id: Who submitted it
    :ivar client_mutation_id: The client's replay key
    :ivar base_version: The version this write was composed against
    :ivar resulting_version: The version after it applied; base + 1
    :ivar composed_at: Client-reported, used in NO decision [NFR24.20]
    :ivar created_at: When the server accepted it
    """

    __tablename__ = "queued_submission"

    id: Mapped[uuid.UUID] = _uuid_column()
    session_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("session.id", ondelete="CASCADE"),
        nullable=False,
    )
    # NULLABLE and SET NULL since 0007 [BR1.2]. The account it names is
    # the TEACHER who submitted, so this row only becomes reachable by
    # an account deletion once BR1.6's refusal is lifted -- but the
    # table's disposition is RETAIN_WITH_BASIS either way, and a
    # cascade against it was a contradiction whether or not any path
    # currently reaches it.
    #
    # The replay constraint `uq_queued_submission_replay` spans this
    # column. A NULL here makes that pair no longer unique-constrained
    # against other NULLs, which is correct: PostgreSQL treats NULLs as
    # distinct in a unique index, and a replay check for an account
    # that no longer exists has nothing to protect.
    submitted_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )
    kind: Mapped[str] = mapped_column(_SUBMISSION_KIND, nullable=False)
    client_mutation_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True), nullable=False
    )
    base_version: Mapped[int] = mapped_column(Integer, nullable=False)
    resulting_version: Mapped[int] = mapped_column(Integer, nullable=False)
    # A DEVICE clock, recorded for the pilot's queue-latency question
    # and never read in a decision. A device clock in a conflict rule
    # would let a wrong phone time silently reorder two writes.
    composed_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        # The idempotency constraint § B.7 specifies, scoped per
        # ACCOUNT and deliberately NOT by kind: account B presenting
        # account A's id is not a duplicate at all [§ 5.2], while the
        # same account's id arriving on the other path is still the
        # same client decision and is still a replay.
        UniqueConstraint(
            "submitted_by_account_id",
            "client_mutation_id",
            name="uq_queued_submission_replay",
        ),
        # Belt and braces on the version increment: two writes of one
        # KIND cannot both produce version N+1. This is what makes
        # BR3.4's guarantee survive somebody later rewriting the
        # conditional update into a read-then-write.
        #
        # Without `kind` the two counters would collide: a topic write
        # reaching topic version N+1 would be refused by the roster
        # write that reached attendance version N+1 on the same
        # session.
        UniqueConstraint(
            "session_id",
            "kind",
            "resulting_version",
            name="uq_queued_submission_version",
        ),
        Index("ix_queued_submission_session_id", "session_id"),
        CheckConstraint(
            "base_version >= 0",
            name="ck_queued_submission_base_version_non_negative",
        ),
        CheckConstraint(
            "resulting_version >= 1",
            name="ck_queued_submission_resulting_version_positive",
        ),
    )


class Attendance(Base):
    """One enrollment's presence at one session.

    The whole roster is written in a **single atomic operation** and
    never one row per student [AC3.1.5]: a per-student write leaves
    attendance half-saved after a mid-roster connection drop, and
    nothing on screen can reconcile that.

    ``present`` has **no third value**. AC3.1.4 defaults every seat to
    present and the teacher marks only exceptions, so an unsubmitted
    roster is an ABSENT row rather than a null column.

    :ivar id: Surrogate key
    :ivar session_id: The session
    :ivar enrollment_id: The seat
    :ivar present: Whether the student attended
    :ivar recorded_at: When this was marked
    :ivar recorded_by_account_id: Who marked it
    :ivar submission_id: The accepted roster write that produced it
    """

    __tablename__ = "attendance"

    id: Mapped[uuid.UUID] = _uuid_column()
    session_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("session.id", ondelete="CASCADE"),
        nullable=False,
    )
    enrollment_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("enrollment.id", ondelete="CASCADE"),
        nullable=False,
    )
    present: Mapped[bool] = mapped_column(Boolean, nullable=False)
    recorded_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    recorded_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )
    submission_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("queued_submission.id", ondelete="CASCADE"),
        nullable=False,
    )

    __table_args__ = (
        # One row per seat per session. A roster re-submission REPLACES
        # rather than appends [BR3.5], which is what makes the upsert
        # expressible at all.
        UniqueConstraint(
            "session_id",
            "enrollment_id",
            name="uq_attendance_session_enrollment",
        ),
        Index("ix_attendance_enrollment_id", "enrollment_id"),
        Index("ix_attendance_submission_fk", "submission_id"),
        # [0030] An account deletion's SET NULL fans out through this.
        Index(
            "ix_attendance_recorded_by",
            "recorded_by_account_id",
            postgresql_where=text("recorded_by_account_id IS NOT NULL"),
        ),
    )


class Exam(Base):
    """One assessment in one batch and subject [AC4.1.1].

    Holds no result; results are :class:`Mark` rows.

    ``total_marks`` is an **integer count of marks and not a money
    value** -- it must never acquire a money type, for the same reason
    ``Batch.collection_number`` must not. It matches the money-name
    gate's ``total`` token and carries a per-column exemption stating
    exactly that.

    :ivar id: Surrogate key
    :ivar batch_id: The batch
    :ivar batch_subject_id: Which of that batch's subjects
    :ivar title: The teacher's name for the assessment
    :ivar date: The exam date, compared against ``joined_on`` [BR4.3]
    :ivar total_marks: The denominator, at least 1
    :ivar topics: What the exam covers, empty when the teacher named none
    :ivar created_at: When the exam was created
    :ivar published_at: When the teacher published the results to
        students and guardians, or None while they are a draft
        (decided 2026-11-05). Families read no mark of an exam until
        then; the teacher sees every mark either way
    :ivar cancelled_at: When the teacher cancelled it, or None while it
        is on. Only an unpublished exam can be cancelled [0019]
    :ivar cancellation_reason: The teacher's short note, if any
    """

    __tablename__ = "exam"

    id: Mapped[uuid.UUID] = _uuid_column()
    batch_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("batch.id", ondelete="CASCADE"),
        nullable=False,
    )
    # RESTRICT, not CASCADE or SET NULL: deleting a subject must not
    # silently destroy the exams and marks recorded under it, and an
    # exam with no subject cannot satisfy AC4.1.1.
    batch_subject_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("batch_subject.id", ondelete="RESTRICT"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    date: Mapped[dt.date] = mapped_column(Date, nullable=False)
    total_marks: Mapped[int] = mapped_column(Integer, nullable=False)
    topics: Mapped[list[str]] = mapped_column(
        ARRAY(Text), nullable=False, server_default=text("'{}'")
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    published_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    cancelled_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    cancellation_reason: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # [0025] The centre member who enters and publishes this exam's
    # marks. NULL for a solo tutor, and for a centre exam not given one.
    examiner_member_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("owner_member.id", ondelete="SET NULL"),
        nullable=True,
    )

    __table_args__ = (
        Index("ix_exam_batch_id", "batch_id"),
        Index("ix_exam_batch_subject_id", "batch_subject_id"),
        # [0025] The SET NULL from owner_member fans out through this.
        Index("ix_exam_examiner_member_id", "examiner_member_id"),
        # At least 1: a total of zero makes every percentage undefined
        # and every band degenerate.
        CheckConstraint("total_marks >= 1", name="ck_exam_total_marks_positive"),
        # Results families have read are corrected, never cancelled away.
        CheckConstraint(
            "cancelled_at IS NULL OR published_at IS NULL",
            name="ck_exam_cancelled_not_published",
        ),
    )


class Mark(Base):
    """One enrollment's result in one exam, append-only.

    **A supersession chain, the same shape** :class:`LedgerEntryRow`
    **uses and for the same reason**: AC3.1.7 and FR9.2 require a
    correction to be visible, and an UPDATE destroys the fact that a
    mark changed. A correction appends a new row and sets the old row's
    ``superseded_by_id`` in the same transaction [BR4.4].

    :ivar id: Surrogate key
    :ivar exam_id: The exam
    :ivar enrollment_id: The seat
    :ivar result_state: One of the four states [BR4.3]
    :ivar marks: Non-null if and only if ``result_state`` is ``marked``
    :ivar recorded_at: When this was entered
    :ivar recorded_by_account_id: Who entered it
    :ivar superseded_by_id: NULL on the live row [BR4.5]
    :ivar created_at: When the row was created
    """

    __tablename__ = "mark"

    id: Mapped[uuid.UUID] = _uuid_column()
    exam_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("exam.id", ondelete="CASCADE"),
        nullable=False,
    )
    enrollment_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("enrollment.id", ondelete="CASCADE"),
        nullable=False,
    )
    result_state: Mapped[str] = mapped_column(_RESULT_STATE, nullable=False)
    # Nullable because the other three states have no number, and
    # storing zero for them is exactly the conflation FR4.3 forbids.
    # NUMERIC(6,2) since 0017: a mark may be decimal (decided
    # 2026-11-05). Exact in the column; read as a float, a count and
    # never money, and compared in hundredths (``app.marks.value``).
    marks: Mapped[float | None] = mapped_column(
        Numeric(6, 2, asdecimal=False), nullable=True
    )
    recorded_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    recorded_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )
    superseded_by_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("mark.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        # A DATABASE constraint rather than a validator, because this is
        # the invariant the four-state requirement reduces to and a
        # validator is bypassed by every write path that forgets it.
        CheckConstraint(
            "(result_state = 'marked') = (marks IS NOT NULL)",
            name="ck_mark_state_marks_biconditional",
        ),
        CheckConstraint(
            "marks IS NULL OR marks >= 0",
            name="ck_mark_marks_non_negative",
        ),
        # A PARTIAL unique index, the same shape as the built
        # uq_enrollment_batch_student. Without it a correction that
        # fails to set the old row's pointer leaves two live marks and
        # the marksheet silently counts one student twice [BR4.5].
        Index(
            "uq_mark_live_per_seat",
            "exam_id",
            "enrollment_id",
            unique=True,
            postgresql_where=text("superseded_by_id IS NULL"),
        ),
        Index("ix_mark_exam_id", "exam_id"),
        Index("ix_mark_enrollment_id", "enrollment_id"),
        # [0030] An account deletion's SET NULL fans out through this.
        Index(
            "ix_mark_recorded_by",
            "recorded_by_account_id",
            postgresql_where=text("recorded_by_account_id IS NOT NULL"),
        ),
    )


class Announcement(Base):
    """One note a teacher posted to a batch [FR3.8].

    **Soft-deleted rather than removed**, because AC3.3.3 requires it to
    disappear from student and guardian views while FR9.2's correction
    history and the governance manifest's "stays with the batch's
    history" basis both require the fact of it to survive.

    **No expiry column and no expiry job** [AC3.3.4]. Stated as an
    absence because the obvious implementation of "announcements" adds
    one, and a silently expiring announcement is a message the teacher
    believes was delivered.

    :ivar id: Surrogate key
    :ivar batch_id: The batch it was posted to
    :ivar body: The note
    :ivar created_at: When it was posted
    :ivar edited_at: NULL until edited; its non-null-ness IS the
        "shows as edited" flag [AC3.3.2]
    :ivar deleted_at: NULL while visible [AC3.3.3]
    :ivar posted_by_account_id: Who posted it
    """

    __tablename__ = "announcement"

    id: Mapped[uuid.UUID] = _uuid_column()
    batch_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("batch.id", ondelete="CASCADE"),
        nullable=False,
    )
    body: Mapped[str] = mapped_column(String(4000), nullable=False)
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    # A separate boolean would be a second source of truth that can
    # disagree with the timestamp.
    edited_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    deleted_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    posted_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )

    __table_args__ = (Index("ix_announcement_batch_id", "batch_id"),)


class Notification(Base):
    """A message in one account's in-app inbox.

    **Addressed to an account, read only by that account.** Every read is
    scoped by the authenticated caller's id, never by an id taken from a
    request, so there is no lens to resolve [0009].

    ``batch_name`` is copied at send time rather than joined, so the
    message reads the same after the batch is renamed or the seat is
    removed -- it is a record of what was said.

    :ivar id: Surrogate key
    :ivar account_id: Whose inbox it sits in
    :ivar enrollment_id: The seat it is about, if any
    :ivar kind: What produced it, such as ``fee_reminder``
    :ivar batch_name: The batch it concerns, as named when sent
    :ivar period: The period it concerns, as ``YYYY-MM``, if any
    :ivar amount: The money it concerns, if any
    :ivar source_id: The notice, exam or claim it points at; no foreign
        key, because the target table depends on ``kind``
    :ivar child_name: The seat's display name, set for guardian recipients
    :ivar preview: A notice shortened to 60 characters, or an exam title
    :ivar created_at: When it was sent
    :ivar read_at: When its owner opened the inbox after it arrived
    :ivar class_date: For a class change, the day the class is now on (or
        was, if cancelled); copied at send time like ``batch_name``
    :ivar class_time: For a class change, its start time on that day
    :ivar moved_from_date: For a reschedule, the day it was moved from
    :ivar moved_from_time: For a reschedule, the start time it was moved from
    """

    __tablename__ = "notification"

    id: Mapped[uuid.UUID] = _uuid_column()
    account_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="CASCADE"),
        nullable=False,
    )
    enrollment_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("enrollment.id", ondelete="SET NULL"),
        nullable=True,
    )
    kind: Mapped[str] = mapped_column(String(32), nullable=False)
    batch_name: Mapped[str] = mapped_column(Text, nullable=False)
    period: Mapped[str | None] = mapped_column(String(7), nullable=True)
    amount: Mapped[Money | None] = mapped_column(MoneyColumn, nullable=True)
    source_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True), nullable=True
    )
    child_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    preview: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    read_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    class_date: Mapped[dt.date | None] = mapped_column(Date, nullable=True)
    class_time: Mapped[dt.time | None] = mapped_column(Time, nullable=True)
    moved_from_date: Mapped[dt.date | None] = mapped_column(Date, nullable=True)
    moved_from_time: Mapped[dt.time | None] = mapped_column(Time, nullable=True)

    __table_args__ = (
        Index("ix_notification_account_created", "account_id", "created_at"),
        Index("ix_notification_source", "kind", "source_id"),
        # [0030] The unread count reads only unread rows.
        Index(
            "ix_notification_unread",
            "account_id",
            postgresql_where=text("read_at IS NULL"),
        ),
        # [0030] A seat deletion fans out through this column.
        Index(
            "ix_notification_enrollment_id",
            "enrollment_id",
            postgresql_where=text("enrollment_id IS NOT NULL"),
        ),
    )


class Staff(Base):
    """A person a centre employs, as its manager records them [0023].

    **Grants nothing.** App access is an ``owner_member`` row, linked here
    by ``member_id`` for a teacher; this row holds what the manager typed.
    The address columns carry their own names, never the profile's, so no
    profile field can reach a teacher-facing response through this table.

    :ivar id: Surrogate key
    :ivar owner_id: The centre
    :ivar kind: ``teacher`` or ``other``
    :ivar display_name: The name the manager typed
    :ivar phone: Their number, canonical, or None
    :ivar email: Their email, format-checked only, or None
    :ivar staff_house: House or flat, or None
    :ivar staff_road: Road or area, or None
    :ivar staff_city: City or district, or None
    :ivar staff_postcode: Four digits, or None
    :ivar role_label: What they do, for other staff, or None
    :ivar member_id: The membership giving a teacher app access, or None
    :ivar pay_basis: ``monthly``, ``per_class`` or ``none``
    :ivar pay_rate: The salary or the rate per class; None for ``none``
    :ivar joined_on: When they started
    :ivar left_on: When they left, or None
    :ivar created_by_account_id: The manager who recorded them
    :ivar created_at: When the record was made
    """

    __tablename__ = "staff"

    id: Mapped[uuid.UUID] = _uuid_column()
    owner_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("owner.id", ondelete="CASCADE"),
        nullable=False,
    )
    kind: Mapped[str] = mapped_column(_STAFF_KIND, nullable=False)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    email: Mapped[str | None] = mapped_column(String(254), nullable=True)
    staff_house: Mapped[str | None] = mapped_column(String(120), nullable=True)
    staff_road: Mapped[str | None] = mapped_column(String(120), nullable=True)
    staff_city: Mapped[str | None] = mapped_column(String(80), nullable=True)
    staff_postcode: Mapped[str | None] = mapped_column(String(4), nullable=True)
    role_label: Mapped[str | None] = mapped_column(String(60), nullable=True)
    member_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("owner_member.id", ondelete="SET NULL"),
        nullable=True,
        unique=True,
    )
    pay_basis: Mapped[str] = mapped_column(_PAY_BASIS, nullable=False)
    pay_rate: Mapped[Money | None] = mapped_column(MoneyColumn, nullable=True)
    joined_on: Mapped[dt.date] = mapped_column(Date, nullable=False)
    left_on: Mapped[dt.date | None] = mapped_column(Date, nullable=True)
    created_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        CheckConstraint("length(trim(display_name)) > 0", name="ck_staff_display_name"),
        CheckConstraint(
            "(pay_basis = 'none' AND pay_rate IS NULL) "
            "OR (pay_basis <> 'none' AND pay_rate > 0)",
            name="ck_staff_pay_terms",
        ),
        CheckConstraint(
            "kind = 'teacher' OR member_id IS NULL",
            name="ck_staff_only_teachers_have_access",
        ),
        CheckConstraint(
            "left_on IS NULL OR left_on >= joined_on",
            name="ck_staff_left_after_joined",
        ),
        Index("ix_staff_owner_id", "owner_id"),
    )


class Room(Base):
    """One of a coaching centre's rooms [0024].

    Archived rather than deleted, so a room no longer used stays named on
    the classes that met in it.

    :ivar id: Surrogate key
    :ivar owner_id: The centre
    :ivar name: Its name, unique among the centre's live rooms
    :ivar created_at: When it was added
    :ivar archived_at: When it stopped being offered, or None
    """

    __tablename__ = "room"

    id: Mapped[uuid.UUID] = _uuid_column()
    owner_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("owner.id", ondelete="CASCADE"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(60), nullable=False)
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    archived_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    __table_args__ = (
        CheckConstraint("length(trim(name)) > 0", name="ck_room_name"),
        Index("ix_room_owner_id", "owner_id"),
        # [0024] A live room's name is unique per owner, ignoring case;
        # an archived room frees its name.
        Index(
            "uq_room_live_name",
            "owner_id",
            text("lower(name)"),
            unique=True,
            postgresql_where=text("archived_at IS NULL"),
        ),
    )


class SalaryLine(Base):
    """One staff member's pay for one month [0026].

    The basis and rate are copied from the staff record when the line is
    drawn, so a later change never reprices a drawn month. ``classes_held``
    and ``base_amount`` are NULL while the line is a draft -- its figures
    are computed live -- and frozen on approval.

    :ivar id: Surrogate key
    :ivar owner_id: The centre
    :ivar staff_id: The person
    :ivar period: ``YYYY-MM``
    :ivar basis: ``monthly`` or ``per_class``
    :ivar rate: The salary, or the rate per class
    :ivar classes_held: Frozen on approval; None while a draft
    :ivar base_amount: Frozen on approval; None while a draft
    :ivar status: ``draft`` or ``approved``
    :ivar approved_by_account_id: The approving manager
    :ivar approved_at: When it was approved
    :ivar created_at: When the line was drawn
    """

    __tablename__ = "salary_line"

    id: Mapped[uuid.UUID] = _uuid_column()
    owner_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True), ForeignKey("owner.id", ondelete="CASCADE"), nullable=False
    )
    staff_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True), ForeignKey("staff.id", ondelete="CASCADE"), nullable=False
    )
    period: Mapped[str] = mapped_column(String(7), nullable=False)
    basis: Mapped[str] = mapped_column(_PAY_BASIS, nullable=False)
    rate: Mapped[Money] = mapped_column(MoneyColumn, nullable=False)
    classes_held: Mapped[int | None] = mapped_column(Integer, nullable=True)
    base_amount: Mapped[Money | None] = mapped_column(MoneyColumn, nullable=True)
    status: Mapped[str] = mapped_column(_SALARY_STATUS, nullable=False)
    approved_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )
    approved_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        UniqueConstraint("staff_id", "period", name="uq_salary_line_staff_period"),
        CheckConstraint(
            "period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'", name="ck_salary_line_period"
        ),
        CheckConstraint("basis <> 'none'", name="ck_salary_line_paid_basis"),
        CheckConstraint("rate > 0", name="ck_salary_line_rate_positive"),
        CheckConstraint(
            "(status = 'draft' AND base_amount IS NULL AND approved_at IS NULL) "
            "OR (status = 'approved' AND base_amount IS NOT NULL "
            "AND base_amount >= 0 AND classes_held >= 0 AND approved_at IS NOT NULL)",
            name="ck_salary_line_frozen_on_approval",
        ),
        Index("ix_salary_line_owner_period", "owner_id", "period"),
    )


class SalaryAdjustment(Base):
    """A named addition or deduction on one salary line [0026].

    :ivar id: Surrogate key
    :ivar salary_line_id: The line
    :ivar kind: ``addition`` or ``deduction``; the amount carries no sign
    :ivar label: What it is for, such as "Bonus" or "Advance recovered"
    :ivar amount: Above zero
    :ivar created_at: When it was added
    """

    __tablename__ = "salary_adjustment"

    id: Mapped[uuid.UUID] = _uuid_column()
    salary_line_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("salary_line.id", ondelete="CASCADE"),
        nullable=False,
    )
    kind: Mapped[str] = mapped_column(_ADJUSTMENT_KIND, nullable=False)
    label: Mapped[str] = mapped_column(String(80), nullable=False)
    amount: Mapped[Money] = mapped_column(MoneyColumn, nullable=False)
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_salary_adjustment_amount_positive"),
        CheckConstraint("length(trim(label)) > 0", name="ck_salary_adjustment_label"),
        Index("ix_salary_adjustment_line", "salary_line_id"),
    )


class AccountClient(Base):
    """Which app an account signs in from, and when it was last seen [0027].

    One row per account per platform, upserted at sign-in and at token
    refresh. **No device identifier** [TC-3, D-37]: the platform is what
    the client states about itself, and the version is the app's own.

    :ivar account_id: The account
    :ivar platform: ``android`` or ``web``
    :ivar app_version: The version string the app reported, if any
    :ivar first_seen_at: First sign-in or refresh from this platform
    :ivar last_seen_at: Most recent sign-in or refresh from it
    """

    __tablename__ = "account_client"

    account_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="CASCADE"),
        primary_key=True,
    )
    platform: Mapped[str] = mapped_column(_CLIENT_PLATFORM, primary_key=True)
    app_version: Mapped[str | None] = mapped_column(String(32), nullable=True)
    first_seen_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    last_seen_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        CheckConstraint(
            "last_seen_at >= first_seen_at", name="ck_account_client_seen_order"
        ),
        Index("ix_account_client_platform_seen", "platform", "last_seen_at"),
    )


class HelpTicket(Base):
    """A question one account asked ShikkhokPlus support [0027].

    ``requester_ref`` is the opaque label a platform administrator groups
    tickets by: stable per account, and not reversible to it, so a
    student's or guardian's tickets can be read together without the
    administrator learning who they are [TC-14, D-6].

    :ivar id: Surrogate key
    :ivar requester_account_id: Who asked
    :ivar requester_ref: The opaque, stable label for that account
    :ivar subject: A one-line summary the requester wrote
    :ivar status: ``open``, ``answered`` or ``closed``
    :ivar platform: The app it was asked from, if the client said
    :ivar created_at: When it was asked
    :ivar updated_at: The latest message or status change
    :ivar support_replied_at: The latest support reply, if any
    :ivar requester_seen_at: When the requester last opened the thread
    :ivar closed_at: Set exactly while the status is ``closed``
    """

    __tablename__ = "help_ticket"

    id: Mapped[uuid.UUID] = _uuid_column()
    requester_account_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="CASCADE"),
        nullable=False,
    )
    requester_ref: Mapped[str] = mapped_column(String(16), nullable=False)
    subject: Mapped[str] = mapped_column(String(120), nullable=False)
    status: Mapped[str] = mapped_column(_HELP_TICKET_STATUS, nullable=False)
    platform: Mapped[str | None] = mapped_column(_CLIENT_PLATFORM, nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    updated_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    support_replied_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    requester_seen_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    closed_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    __table_args__ = (
        CheckConstraint("length(trim(subject)) > 0", name="ck_help_ticket_subject"),
        CheckConstraint(
            "(status = 'closed') = (closed_at IS NOT NULL)",
            name="ck_help_ticket_closed_at",
        ),
        Index("ix_help_ticket_requester_updated", "requester_account_id", "updated_at"),
        Index("ix_help_ticket_status_updated", "status", "updated_at"),
        Index("ix_help_ticket_requester_ref", "requester_ref"),
    )


class HelpMessage(Base):
    """One message in a help ticket's thread [0027].

    :ivar id: Surrogate key
    :ivar ticket_id: The ticket
    :ivar author: ``requester`` or ``support``
    :ivar author_account_id: The administrator who wrote a support reply,
        for the record; never shown to the requester
    :ivar body: What was written, at most 4000 characters
    :ivar created_at: When it was written
    """

    __tablename__ = "help_message"

    id: Mapped[uuid.UUID] = _uuid_column()
    ticket_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("help_ticket.id", ondelete="CASCADE"),
        nullable=False,
    )
    author: Mapped[str] = mapped_column(_HELP_AUTHOR, nullable=False)
    author_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="SET NULL"),
        nullable=True,
    )
    body: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        CheckConstraint(
            "length(trim(body)) > 0 AND length(body) <= 4000",
            name="ck_help_message_body",
        ),
        Index("ix_help_message_ticket_created", "ticket_id", "created_at"),
    )


class MfaFactor(Base):
    """One account's authenticator-app factor [0028].

    The secret is AES-256-GCM ciphertext under the key ``secret_kid``
    names, with the account id as associated data; never plaintext.

    :ivar account_id: The account
    :ivar secret_kid: The key that encrypted the secret
    :ivar secret_ciphertext: Nonce and ciphertext
    :ivar created_at: When enrollment began
    :ivar confirmed_at: When the first code was typed; NULL until then
    :ivar last_used_step: The newest TOTP step accepted, against replay
    :ivar failed_attempts: Wrong codes since the last right one
    :ivar locked_until: Refuse every code until this moment
    """

    __tablename__ = "mfa_factor"

    account_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="CASCADE"),
        primary_key=True,
    )
    secret_kid: Mapped[str] = mapped_column(String(16), nullable=False)
    secret_ciphertext: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    confirmed_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_used_step: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    failed_attempts: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    locked_until: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    __table_args__ = (
        CheckConstraint("failed_attempts >= 0", name="ck_mfa_factor_failed_attempts"),
    )


class MfaRecoveryCode(Base):
    """One single-use recovery code, scrypt-hashed [0028].

    :ivar id: Surrogate key
    :ivar account_id: The account
    :ivar code_hash: scrypt of the code
    :ivar salt: Its salt
    :ivar created_at: When it was issued
    :ivar used_at: When it was spent; NULL while unused
    """

    __tablename__ = "mfa_recovery_code"

    id: Mapped[uuid.UUID] = _uuid_column()
    account_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("account.id", ondelete="CASCADE"),
        nullable=False,
    )
    code_hash: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    salt: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    used_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    __table_args__ = (Index("ix_mfa_recovery_code_account", "account_id"),)


#: The kinds of the Bangladesh area vocabulary: the three levels [0035],
#: then the city corporation (in a district) and the metropolitan thana
#: (in a city corporation) [0039], in the enum's label order.
BD_AREA_KIND_VALUES: tuple[str, ...] = (
    "division",
    "district",
    "upazila",
    "city_corporation",
    "metro_thana",
)

_BD_AREA_KIND = PgEnum(
    *BD_AREA_KIND_VALUES,
    name="bd_area_kind",
    create_type=False,
)


class BdArea(Base):
    """One area of Bangladesh [0035, 0039].

    A fixed vocabulary seeded from the BBS geocodes; it is about no person.
    A city corporation's parent is a district and a metropolitan thana's
    is a city corporation.

    :ivar code: The BBS geocode, or ``MT...`` for a metropolitan thana
    :ivar kind: ``division``, ``district``, ``upazila``,
        ``city_corporation`` or ``metro_thana``
    :ivar parent_code: The enclosing area's code; NULL for a division
    :ivar name_en: The English name
    :ivar name_bn: The Bangla name
    """

    __tablename__ = "bd_area"

    code: Mapped[str] = mapped_column(String(12), primary_key=True)
    kind: Mapped[str] = mapped_column(_BD_AREA_KIND, nullable=False)
    parent_code: Mapped[str | None] = mapped_column(
        String(12), ForeignKey("bd_area.code"), nullable=True
    )
    name_en: Mapped[str] = mapped_column(Text, nullable=False)
    name_bn: Mapped[str] = mapped_column(Text, nullable=False)

    __table_args__ = (Index("ix_bd_area_parent_code", "parent_code"),)


#: The hub's enum vocabularies [0036], each created by its migration.
HUB_LISTING_STATUS_VALUES: tuple[str, ...] = (
    "draft",
    "published",
    "hidden",
    "suspended",
)
HUB_ADMISSIONS_VALUES: tuple[str, ...] = ("open", "waitlist", "closed")
HUB_TEACHING_MODE_VALUES: tuple[str, ...] = ("in_person", "home_visit", "online")
HUB_REPORT_REASON_VALUES: tuple[str, ...] = (
    "personal_info",
    "child_safety",
    "abusive",
    "fake",
    "misleading",
    "other",
    # [0055] Appended, as PostgreSQL appends an added label.
    "spam",
)
HUB_REPORT_TARGET_VALUES: tuple[str, ...] = (
    "owner_listing",
    "batch_listing",
    "media",
    "review",
    "reply",
)
HUB_REPORT_STATUS_VALUES: tuple[str, ...] = ("open", "upheld", "dismissed")
HUB_MODERATION_EVENT_VALUES: tuple[str, ...] = (
    "report_filed",
    "report_upheld",
    "report_dismissed",
    "listing_suspended",
    "listing_unsuspended",
    # [0044] What moderation did to a photo: an administrator's approval,
    # rejection or restore after a hold, and a report's hold.
    "media_approved",
    "media_rejected",
    "media_held",
    "media_restored",
    # [0046] What moderation did to a review or a reply: an administrator's
    # approval, rejection, restore or removal, a report's hold, and the
    # weekly publication of an approved review.
    "review_approved",
    "review_rejected",
    "review_held",
    "review_restored",
    "review_removed",
    "review_published",
    "reply_approved",
    "reply_rejected",
    "reply_held",
    "reply_restored",
    "reply_removed",
)

_HUB_LISTING_STATUS = PgEnum(
    *HUB_LISTING_STATUS_VALUES, name="hub_listing_status", create_type=False
)
_HUB_ADMISSIONS = PgEnum(
    *HUB_ADMISSIONS_VALUES, name="hub_admissions", create_type=False
)
_HUB_TEACHING_MODE = PgEnum(
    *HUB_TEACHING_MODE_VALUES, name="hub_teaching_mode", create_type=False
)
_HUB_REPORT_REASON = PgEnum(
    *HUB_REPORT_REASON_VALUES, name="hub_report_reason", create_type=False
)
_HUB_REPORT_TARGET = PgEnum(
    *HUB_REPORT_TARGET_VALUES, name="hub_report_target", create_type=False
)
_HUB_REPORT_STATUS = PgEnum(
    *HUB_REPORT_STATUS_VALUES, name="hub_report_status", create_type=False
)
_HUB_MODERATION_EVENT = PgEnum(
    *HUB_MODERATION_EVENT_VALUES, name="hub_moderation_event_kind", create_type=False
)

#: A slug: 3 to 60 lower-case ASCII letters, digits or hyphens.
_SLUG_CHECK = "slug IS NULL OR slug ~ '^[a-z0-9-]{3,60}$'"

#: The class levels and curricula a batch listing may carry.
HUB_CLASS_LEVELS: tuple[str, ...] = (
    *(f"class_{n}" for n in range(1, 13)),
    "ssc",
    "hsc",
    "admission",
    "o_level",
    "a_level",
    "other",
)
#: The most seats a batch listing may state [0048].
HUB_MAX_SEATS: int = 500
HUB_CURRICULA: tuple[str, ...] = (
    "national_bangla",
    "national_english",
    "english_medium",
    "madrasah",
    "other",
)


def _hub_len(column: str, limit: int, table: str) -> CheckConstraint:
    """Build a length check on a nullable hub text column.

    :param column: The column
    :param limit: The most characters it may hold
    :param table: The table, to name the constraint
    :return: The constraint
    """
    return CheckConstraint(
        f"{column} IS NULL OR char_length({column}) <= {limit}",
        name=conv(f"ck_{table}_{column}"),
    )


#: The hub's place grid [0051]: a stored place is a cell 1/200 of a degree
#: on each side, roughly 550 by 500 metres in Bangladesh.
HUB_PLACE_CELLS_PER_DEGREE = 200

#: Bangladesh's bounds as cells: (south, north) and (west, east).
HUB_PLACE_LAT_CELLS: tuple[int, int] = (4100, 5340)
HUB_PLACE_LNG_CELLS: tuple[int, int] = (17600, 18540)


class OwnerListing(Base):
    """What an owner chooses to publish about themselves [0036].

    Dark until H2's views grant the hub reader anything. A draft needs no
    slug and may carry an empty name; a live listing needs both.
    ``street_address`` is for a centre only, enforced by trigger.

    :ivar owner_id: The owner, the key
    :ivar slug: The public path segment, unique, NULL while a draft
    :ivar status: ``draft``, ``published``, ``hidden`` or ``suspended``
    :ivar public_name: The name shown publicly
    :ivar public_name_latin: The owner's own Latin spelling of that name
    :ivar published_at: When it was last published; a republish moves it
    :ivar first_published_at: When it was first published [0042]; set once
        and never moved, so the demand question's day 60 and day 90 count
        from the first publish however often the owner hides and republishes
    :ivar runs_classes: The stored badge [0040]; the public views cannot
        read ``enrollment`` to compute it, so the application sets it from
        ``app.hub.listings.badge`` on save, on publish and daily
    :ivar search_text: The indexed text, computed by the database
    :ivar accepts_enquiries: Whether the owner agreed to receive join
        requests [0047]; separate from publishing, and false until they do
    :ivar place_lat_cell: Where the owner teaches [0051], as a cell of the
        :data:`HUB_PLACE_CELLS_PER_DEGREE` grid, never the point given;
        NULL when the owner gave no place
    :ivar place_lng_cell: The same cell's longitude index
    """

    __tablename__ = "owner_listing"

    owner_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("owner.id", ondelete="CASCADE", name=conv("fk_owner_listing_owner")),
        primary_key=True,
    )
    slug: Mapped[str | None] = mapped_column(String(60), nullable=True)
    status: Mapped[str] = mapped_column(
        _HUB_LISTING_STATUS, nullable=False, server_default=text("'draft'")
    )
    public_name: Mapped[str] = mapped_column(String(120), nullable=False)
    public_name_latin: Mapped[str | None] = mapped_column(String(120), nullable=True)
    headline_en: Mapped[str | None] = mapped_column(Text, nullable=True)
    headline_bn: Mapped[str | None] = mapped_column(Text, nullable=True)
    bio_en: Mapped[str | None] = mapped_column(Text, nullable=True)
    bio_bn: Mapped[str | None] = mapped_column(Text, nullable=True)
    qualifications: Mapped[str | None] = mapped_column(Text, nullable=True)
    teaching_mode: Mapped[list[str]] = mapped_column(
        ARRAY(_HUB_TEACHING_MODE), nullable=False, server_default=text("'{}'")
    )
    district_code: Mapped[str | None] = mapped_column(
        String(12),
        ForeignKey("bd_area.code", name=conv("fk_owner_listing_district_code")),
        nullable=True,
    )
    upazila_code: Mapped[str | None] = mapped_column(
        String(12),
        ForeignKey("bd_area.code", name=conv("fk_owner_listing_upazila_code")),
        nullable=True,
    )
    street_address: Mapped[str | None] = mapped_column(Text, nullable=True)
    public_contact_phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    consent_version: Mapped[str | None] = mapped_column(String(20), nullable=True)
    consent_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    consent_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "account.id",
            ondelete="SET NULL",
            name=conv("fk_owner_listing_consent_by_account_id"),
        ),
        nullable=True,
    )
    published_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    first_published_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    suspended_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    suspension_reason_code: Mapped[str | None] = mapped_column(
        String(40), nullable=True
    )
    runs_classes: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    accepts_enquiries: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    place_lat_cell: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    place_lng_cell: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    search_text: Mapped[str | None] = mapped_column(
        TSVECTOR,
        Computed(
            "to_tsvector('simple', hub_search_norm(coalesce(public_name, '') "
            "|| ' ' || coalesce(public_name_latin, '') || ' ' || "
            "coalesce(headline_en, '') || ' ' || coalesce(headline_bn, '') || "
            "' ' || coalesce(qualifications, '')))",
            persisted=True,
        ),
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    updated_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        UniqueConstraint("slug", name=conv("uq_owner_listing_slug")),
        CheckConstraint(_SLUG_CHECK, name=conv("ck_owner_listing_slug")),
        CheckConstraint(
            "status = 'draft' OR slug IS NOT NULL",
            name=conv("ck_owner_listing_slug_when_live"),
        ),
        CheckConstraint(
            "status = 'draft' OR length(trim(public_name)) > 0",
            name=conv("ck_owner_listing_name_when_live"),
        ),
        _hub_len("headline_en", 140, "owner_listing"),
        _hub_len("headline_bn", 140, "owner_listing"),
        _hub_len("bio_en", 4000, "owner_listing"),
        _hub_len("bio_bn", 4000, "owner_listing"),
        _hub_len("qualifications", 1000, "owner_listing"),
        _hub_len("street_address", 200, "owner_listing"),
        CheckConstraint(
            "(place_lat_cell IS NULL) = (place_lng_cell IS NULL)",
            name=conv("ck_owner_listing_place_both_or_neither"),
        ),
        CheckConstraint(
            "place_lat_cell IS NULL OR ("
            f"place_lat_cell BETWEEN {HUB_PLACE_LAT_CELLS[0]} "
            f"AND {HUB_PLACE_LAT_CELLS[1]} "
            f"AND place_lng_cell BETWEEN {HUB_PLACE_LNG_CELLS[0]} "
            f"AND {HUB_PLACE_LNG_CELLS[1]})",
            name=conv("ck_owner_listing_place_in_bangladesh"),
        ),
        Index("ix_owner_listing_status", "status"),
        Index("ix_owner_listing_district_code", "district_code"),
        Index("ix_owner_listing_search_text", "search_text", postgresql_using="gin"),
    )


#: The function ``batch_listing.search_text`` calls [0040]. A generated
#: column must be immutable and ``array_to_string`` is only ``STABLE``
#: (generic over element types, some rendered per ``DateStyle``); for
#: ``varchar[]`` it depends on nothing, so this wrapper is ``IMMUTABLE``
#: truthfully. ``0040`` creates it; a schema built from these models with
#: ``create_all`` must run this first, as the schema-parity gate does.
HUB_TAGS_TEXT_FUNCTION = (
    "CREATE FUNCTION hub_tags_text(tags varchar[]) RETURNS text "
    "LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE "
    "AS $$ SELECT array_to_string(tags, ' ') $$"
)


#: The normaliser both listing search vectors apply [0040]: strip zero-width
#: characters, NFC, Bangla digits to Latin -- the steps
#: ``app.hub.public.normalise.query_terms`` applies to a query, in the same
#: order, so stored and typed text agree whatever digit set or composition
#: either side used. ``0040`` creates it; ``create_all`` needs it first.
HUB_SEARCH_NORM_FUNCTION = (
    "CREATE FUNCTION hub_search_norm(t text) RETURNS text "
    "LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE "
    "AS $$ SELECT translate(normalize(translate(t, "
    "E'\\u200B\\u200C\\u200D\\uFEFF', ''), NFC), "
    "E'\\u09E6\\u09E7\\u09E8\\u09E9\\u09EA\\u09EB\\u09EC\\u09ED\\u09EE"
    "\\u09EF', '0123456789') $$"
)


class BatchListing(Base):
    """What an owner chooses to publish about one batch [0036].

    ``show_fee`` and ``show_schedule`` have no default, so omitting one is
    an error. ``owner_id`` is kept equal to the batch's owner by trigger.

    :ivar batch_id: The batch, the key
    :ivar owner_id: The batch's owner
    :ivar slug: The public path segment, unique per owner
    :ivar status: ``draft``, ``published``, ``hidden`` or ``suspended``
    :ivar public_title: The batch's public name, required once live; the
        teacher's own ``batch.name`` is never shown publicly
    :ivar show_fee: Whether the fee is shown publicly
    :ivar show_schedule: Whether the weekly timetable is shown publicly
    :ivar show_seats: Whether the seat counts are shown publicly [0048]
    :ivar show_topic: Whether the batch page shows the topic last logged for
        a held class, and its month [0052]
    :ivar seat_capacity: How many seats the batch has, as the owner states it
    :ivar seats_free: How many of them are free, as the owner states it
    :ivar seats_updated_at: When the owner last changed either count
    :ivar search_text: The indexed text, computed by the database [0040]
    """

    __tablename__ = "batch_listing"

    batch_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("batch.id", ondelete="CASCADE", name=conv("fk_batch_listing_batch")),
        primary_key=True,
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("owner.id", ondelete="CASCADE", name=conv("fk_batch_listing_owner")),
        nullable=False,
    )
    slug: Mapped[str | None] = mapped_column(String(60), nullable=True)
    status: Mapped[str] = mapped_column(
        _HUB_LISTING_STATUS, nullable=False, server_default=text("'draft'")
    )
    public_title: Mapped[str | None] = mapped_column(String(120), nullable=True)
    description_en: Mapped[str | None] = mapped_column(Text, nullable=True)
    description_bn: Mapped[str | None] = mapped_column(Text, nullable=True)
    syllabus_en: Mapped[str | None] = mapped_column(Text, nullable=True)
    syllabus_bn: Mapped[str | None] = mapped_column(Text, nullable=True)
    class_levels: Mapped[list[str]] = mapped_column(
        ARRAY(String(20)), nullable=False, server_default=text("'{}'")
    )
    curriculum: Mapped[str | None] = mapped_column(String(30), nullable=True)
    subject_tags: Mapped[list[str]] = mapped_column(
        ARRAY(String(40)), nullable=False, server_default=text("'{}'")
    )
    mode: Mapped[str | None] = mapped_column(_HUB_TEACHING_MODE, nullable=True)
    admissions: Mapped[str] = mapped_column(
        _HUB_ADMISSIONS, nullable=False, server_default=text("'open'")
    )
    show_fee: Mapped[bool] = mapped_column(Boolean, nullable=False)
    show_schedule: Mapped[bool] = mapped_column(Boolean, nullable=False)
    show_topic: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    show_seats: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    seat_capacity: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    seats_free: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    seats_updated_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    published_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    search_text: Mapped[str | None] = mapped_column(
        TSVECTOR,
        Computed(
            "to_tsvector('simple', hub_search_norm(coalesce(public_title, '') "
            "|| ' ' || coalesce(description_en, '') || ' ' || "
            "coalesce(description_bn, '') || ' ' || hub_tags_text(subject_tags)))",
            persisted=True,
        ),
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    updated_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        CheckConstraint(_SLUG_CHECK, name=conv("ck_batch_listing_slug")),
        CheckConstraint(
            "status = 'draft' OR slug IS NOT NULL",
            name=conv("ck_batch_listing_slug_when_live"),
        ),
        CheckConstraint(
            "status = 'draft' OR char_length(trim(coalesce(public_title, ''))) >= 3",
            name=conv("ck_batch_listing_public_title_when_live"),
        ),
        CheckConstraint(
            "class_levels <@ ARRAY["
            + ", ".join(f"'{v}'" for v in HUB_CLASS_LEVELS)
            + "]::varchar[]",
            name=conv("ck_batch_listing_class_levels"),
        ),
        CheckConstraint(
            "curriculum IS NULL OR curriculum IN ("
            + ", ".join(repr(c) for c in HUB_CURRICULA)
            + ")",
            name=conv("ck_batch_listing_curriculum"),
        ),
        CheckConstraint(
            f"seat_capacity IS NULL OR seat_capacity BETWEEN 1 AND {HUB_MAX_SEATS}",
            name=conv("ck_batch_listing_seat_capacity"),
        ),
        CheckConstraint(
            "seats_free IS NULL OR "
            "(seat_capacity IS NOT NULL AND seats_free BETWEEN 0 AND seat_capacity)",
            name=conv("ck_batch_listing_seats_free"),
        ),
        CheckConstraint(
            "NOT show_seats OR (seat_capacity IS NOT NULL AND seats_free IS NOT NULL)",
            name=conv("ck_batch_listing_seats_shown_need_numbers"),
        ),
        CheckConstraint(
            "(seat_capacity IS NULL) = (seats_updated_at IS NULL)",
            name=conv("ck_batch_listing_seats_updated_iff_capacity"),
        ),
        _hub_len("description_en", 4000, "batch_listing"),
        _hub_len("description_bn", 4000, "batch_listing"),
        _hub_len("syllabus_en", 4000, "batch_listing"),
        _hub_len("syllabus_bn", 4000, "batch_listing"),
        Index(
            "uq_batch_listing_owner_slug",
            "owner_id",
            "slug",
            unique=True,
            postgresql_where=text("slug IS NOT NULL"),
        ),
        Index("ix_batch_listing_owner_id", "owner_id"),
        Index("ix_batch_listing_status", "status"),
        Index("ix_batch_listing_search_text", "search_text", postgresql_using="gin"),
    )


class HubReport(Base):
    """One reader's complaint about one hub target [0036].

    A report filed without an account [0055] has no reporter and carries
    ``guest_key`` instead: exactly one of the two is set.

    :ivar id: Surrogate key
    :ivar target_kind: ``owner_listing``, ``batch_listing``, ``media``,
        ``review`` or ``reply``
    :ivar target_id: The target's id
    :ivar reporter_account_id: Who reported; the row goes with them. None
        for a guest's report
    :ivar reason: A closed reason
    :ivar note: An optional note of up to 500 characters
    :ivar status: ``open``, ``upheld`` or ``dismissed``
    :ivar guest_key: For a guest's report, the SHA-256 hex of its target,
        stored reason and folded details, unique among open reports so an
        identical one stores nothing; None for a signed-in report
    """

    __tablename__ = "hub_report"

    id: Mapped[uuid.UUID] = _uuid_column()
    target_kind: Mapped[str] = mapped_column(_HUB_REPORT_TARGET, nullable=False)
    target_id: Mapped[uuid.UUID] = mapped_column(PgUUID(as_uuid=True), nullable=False)
    reporter_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "account.id",
            ondelete="CASCADE",
            name=conv("fk_hub_report_reporter_account_id"),
        ),
        nullable=True,
    )
    reason: Mapped[str] = mapped_column(_HUB_REPORT_REASON, nullable=False)
    note: Mapped[str | None] = mapped_column(String(500), nullable=True)
    status: Mapped[str] = mapped_column(
        _HUB_REPORT_STATUS, nullable=False, server_default=text("'open'")
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    decided_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    decided_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "account.id",
            ondelete="SET NULL",
            name=conv("fk_hub_report_decided_by_account_id"),
        ),
        nullable=True,
    )
    guest_key: Mapped[str | None] = mapped_column(String(64), nullable=True)

    __table_args__ = (
        UniqueConstraint(
            "target_kind",
            "target_id",
            "reporter_account_id",
            name=conv("uq_hub_report_target_reporter"),
        ),
        Index("ix_hub_report_status_created_at", "status", "created_at"),
        Index("ix_hub_report_reporter_account_id", "reporter_account_id"),
        # [0055] A guest's report, and one identical open report at most.
        CheckConstraint(
            "(reporter_account_id IS NULL) = (guest_key IS NOT NULL)",
            name=conv("ck_hub_report_account_or_guest"),
        ),
        CheckConstraint(
            "guest_key IS NULL OR guest_key ~ '^[0-9a-f]{64}$'",
            name=conv("ck_hub_report_guest_key_shape"),
        ),
        CheckConstraint(
            "reporter_account_id IS NOT NULL OR target_kind <> 'media'",
            name=conv("ck_hub_report_guest_not_media"),
        ),
        Index(
            "uq_hub_report_guest_open",
            "guest_key",
            unique=True,
            postgresql_where=text("status = 'open' AND guest_key IS NOT NULL"),
        ),
    )


class HubReportGuestContact(Base):
    """A guest reporter's optional contact, one per report [0055].

    A phone number or an email address, never both, apart from the report
    because it is the only personal data a guest report holds and it lives
    shorter: deleted when the report is decided, after ninety days in any
    case, and by the deletion of an account with the same number or
    address. No administrator surface reads it [TC-14].

    :ivar report_id: The guest's report
    :ivar phone: The number given, as ``+8801XXXXXXXXX``, or None
    :ivar email: The address given, trimmed and lowercased, or None
    :ivar created_at: When it was given
    """

    __tablename__ = "hub_report_guest_contact"

    report_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "hub_report.id",
            ondelete="CASCADE",
            name=conv("fk_hub_report_guest_contact_report_id"),
        ),
        primary_key=True,
    )
    phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    email: Mapped[str | None] = mapped_column(String(254), nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        CheckConstraint(
            "(phone IS NULL) <> (email IS NULL)",
            name=conv("ck_hub_report_guest_contact_one"),
        ),
        Index(
            "ix_hub_report_guest_contact_phone",
            "phone",
            postgresql_where=text("phone IS NOT NULL"),
        ),
        Index(
            "ix_hub_report_guest_contact_email",
            "email",
            postgresql_where=text("email IS NOT NULL"),
        ),
        Index("ix_hub_report_guest_contact_created_at", "created_at"),
    )


class HubModerationEvent(Base):
    """What moderation did, in closed vocabularies and no free text [0036].

    Append-only for the application role: no ``UPDATE``, and ``DELETE``
    only past the twelve-month retention floor.

    :ivar id: Surrogate key
    :ivar event: What happened
    :ivar target_kind: What it happened to
    :ivar target_id: The target's id
    :ivar actor_admin_account_id: The admin, cleared if their account goes
    :ivar decision_code: A closed code, never prose
    :ivar correlation_id: The request that caused it
    :ivar at: When it happened
    """

    __tablename__ = "hub_moderation_event"

    id: Mapped[uuid.UUID] = _uuid_column()
    event: Mapped[str] = mapped_column(_HUB_MODERATION_EVENT, nullable=False)
    target_kind: Mapped[str] = mapped_column(_HUB_REPORT_TARGET, nullable=False)
    target_id: Mapped[uuid.UUID] = mapped_column(PgUUID(as_uuid=True), nullable=False)
    actor_admin_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "account.id",
            ondelete="SET NULL",
            name=conv("fk_hub_moderation_event_actor_admin_account_id"),
        ),
        nullable=True,
    )
    decision_code: Mapped[str | None] = mapped_column(String(40), nullable=True)
    correlation_id: Mapped[str] = mapped_column(String(64), nullable=False)
    at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        CheckConstraint(
            "decision_code IS NULL OR decision_code ~ '^[a-z][a-z0-9_]*$'",
            name=conv("ck_hub_moderation_event_decision_code"),
        ),
        Index("ix_hub_moderation_event_at", "at"),
        Index("ix_hub_moderation_event_target", "target_kind", "target_id"),
    )


#: The kind of public hub page a view count is for [0050].
HUB_PAGE_KIND_VALUES: tuple[str, ...] = ("owner", "batch")

_HUB_PAGE_KIND = PgEnum(*HUB_PAGE_KIND_VALUES, name="hub_page_kind", create_type=False)


class HubPageView(Base):
    """How often one public hub page was viewed on one day [0050].

    One number per page per Bangladesh day, counted by the page's view
    image, and nothing about any visitor: no address, cookie, agent or
    account. Read only by the page's owner. Amends D9.

    :ivar page_kind: ``owner`` or ``batch``
    :ivar page_id: The owner id or batch id, both already public as report ids
    :ivar day: The day in Bangladesh
    :ivar views: Views counted that day, at least one
    """

    __tablename__ = "hub_page_view"

    page_kind: Mapped[str] = mapped_column(_HUB_PAGE_KIND, primary_key=True)
    page_id: Mapped[uuid.UUID] = mapped_column(PgUUID(as_uuid=True), primary_key=True)
    day: Mapped[dt.date] = mapped_column(Date, primary_key=True)
    views: Mapped[int] = mapped_column(Integer, nullable=False)

    __table_args__ = (
        CheckConstraint("views > 0", name=conv("ck_hub_page_view_views")),
        Index("ix_hub_page_view_day", "day"),
    )


class CdnInvalidation(Base):
    """One edge-cache path a takedown asked CloudFront to evict [0041].

    Written in the takedown's own transaction, so a rolled-back takedown
    leaves no row and a committed one cannot lose its row. Sent by the
    host, never the container: ``app.hub.public.commands`` claims, acks
    and fails rows for the host's AWS CLI [R8]. A path holds only public
    slugs, never a name or an id.

    :ivar id: Surrogate key, in insertion order; the host passes ids back
    :ivar path: The CloudFront path, ``*`` allowed only as its last character
    :ivar requested_at: When the takedown enqueued it
    :ivar sent_at: When CloudFront accepted it; NULL while unsent
    :ivar aws_id: CloudFront's invalidation id, once sent
    :ivar attempts: Failed sends so far
    """

    __tablename__ = "cdn_invalidation"

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    path: Mapped[str] = mapped_column(String(300), nullable=False)
    requested_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    sent_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    aws_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    attempts: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, server_default=text("0")
    )

    __table_args__ = (
        CheckConstraint(
            "left(path, 1) = '/' AND strpos(left(path, -1), '*') = 0",
            name=conv("ck_cdn_invalidation_path"),
        ),
        Index(
            "ix_cdn_invalidation_unsent",
            "requested_at",
            postgresql_where=text("sent_at IS NULL"),
        ),
    )


class HubFeedback(Base):
    """One demand question put to an owner, and its answer [0042].

    "Did the hub bring you a student?" is asked at day 60 and day 90 after
    the owner's first publish, once per ``(owner_id, day)``: the unique
    constraint, not a check-then-insert, is what keeps overlapping runs of
    the daily job from asking twice. The latest answer stands.

    :ivar id: Surrogate key
    :ivar owner_id: Whose listing the question is about
    :ivar asked_on: The Dhaka date the job asked it
    :ivar day: ``60`` or ``90``
    :ivar answer: ``yes``, ``not_yet`` or ``not_sure``; NULL until answered
    :ivar answered_at: When the latest answer was given
    :ivar answered_by_account_id: Who gave it, cleared if their account goes
    """

    __tablename__ = "hub_feedback"

    id: Mapped[uuid.UUID] = _uuid_column()
    owner_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("owner.id", ondelete="CASCADE", name=conv("fk_hub_feedback_owner")),
        nullable=False,
    )
    asked_on: Mapped[dt.date] = mapped_column(Date, nullable=False)
    day: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    answer: Mapped[str | None] = mapped_column(String(10), nullable=True)
    answered_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    answered_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "account.id",
            ondelete="SET NULL",
            name=conv("fk_hub_feedback_answered_by_account_id"),
        ),
        nullable=True,
    )

    __table_args__ = (
        UniqueConstraint("owner_id", "day", name=conv("uq_hub_feedback_owner_day")),
        CheckConstraint("day IN (60, 90)", name=conv("ck_hub_feedback_day")),
        CheckConstraint(
            "answer IN ('yes', 'not_yet', 'not_sure')",
            name=conv("ck_hub_feedback_answer"),
        ),
        CheckConstraint(
            "(answer IS NULL) = (answered_at IS NULL)",
            name=conv("ck_hub_feedback_answered"),
        ),
        Index("ix_hub_feedback_answered_by_account_id", "answered_by_account_id"),
    )


#: A photo's statuses [0043], in lifecycle order. ``held`` is an approved
#: photo taken down at once by a child-safety or personal-information
#: report while an admin decides; a restore mints a fresh public key.
MEDIA_STATUS_VALUES: tuple[str, ...] = (
    "awaiting_upload",
    "processing",
    "pending_review",
    "approved",
    "rejected",
    "withdrawn",
    "held",
)

_MEDIA_STATUS = PgEnum(*MEDIA_STATUS_VALUES, name="media_status", create_type=False)

#: The canonical lower-case UUID text of a media id, inside a prefix.
_MEDIA_UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"


class ListingMedia(Base):
    """One photo an owner uploaded for their page or one batch's [0043].

    Public only through ``hub_public_media``, and only while ``approved``
    under a visible owner and, for a batch photo, a visible batch. A batch
    photo's batch must be its owner's: a trigger refuses any other, on
    insert and on update of either column [0043].

    :ivar id: Surrogate key; also names the photo's quarantine, staged and
        archive objects
    :ivar owner_id: The owner whose page it illustrates
    :ivar batch_id: The batch whose page it illustrates; NULL for the
        owner's own page
    :ivar status: One of :data:`MEDIA_STATUS_VALUES`
    :ivar content_type: The declared upload type: JPEG, PNG or WebP
    :ivar byte_size: The declared upload size, 1 byte to 8 MiB
    :ivar public_key: 32 random hex digits naming the public objects and
        URL; set exactly while approved
    :ivar width: The decoded image's width in pixels
    :ivar height: The decoded image's height in pixels
    :ivar widths: The variant names written, a subset of 320, 960 and 1600
    :ivar alt_en: English alt text
    :ivar alt_bn: Bangla alt text
    :ivar position: Its place in its gallery; unique among approved photos
    :ivar rejection_code: Why moderation rejected it, if it did
    :ivar created_at: When the upload was started
    :ivar decided_at: When moderation last decided it
    :ivar archived_at: When ``complete`` froze the variants it read into
        ``archive/{id}/``; set once. Preview and approval read only there
    """

    __tablename__ = "listing_media"

    id: Mapped[uuid.UUID] = _uuid_column()
    owner_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "owner.id", ondelete="RESTRICT", name=conv("fk_listing_media_owner")
        ),
        nullable=False,
    )
    batch_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "batch.id", ondelete="RESTRICT", name=conv("fk_listing_media_batch")
        ),
        nullable=True,
    )
    status: Mapped[str] = mapped_column(
        _MEDIA_STATUS, nullable=False, server_default=text("'awaiting_upload'")
    )
    content_type: Mapped[str] = mapped_column(String(16), nullable=False)
    byte_size: Mapped[int] = mapped_column(Integer, nullable=False)
    public_key: Mapped[str | None] = mapped_column(CHAR(32), nullable=True)
    width: Mapped[int | None] = mapped_column(Integer, nullable=True)
    height: Mapped[int | None] = mapped_column(Integer, nullable=True)
    widths: Mapped[list[int] | None] = mapped_column(ARRAY(SmallInteger), nullable=True)
    alt_en: Mapped[str | None] = mapped_column(String(200), nullable=True)
    alt_bn: Mapped[str | None] = mapped_column(String(200), nullable=True)
    position: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, server_default=text("0")
    )
    rejection_code: Mapped[str | None] = mapped_column(String(32), nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    decided_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    archived_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    __table_args__ = (
        UniqueConstraint("public_key", name=conv("uq_listing_media_public_key")),
        CheckConstraint(
            "(status = 'approved') = (public_key IS NOT NULL)",
            name=conv("ck_listing_media_public_key_iff_approved"),
        ),
        CheckConstraint(
            "public_key IS NULL OR public_key ~ '^[0-9a-f]{32}$'",
            name=conv("ck_listing_media_public_key"),
        ),
        CheckConstraint(
            "content_type IN ('image/jpeg', 'image/png', 'image/webp')",
            name=conv("ck_listing_media_content_type"),
        ),
        CheckConstraint(
            "byte_size BETWEEN 1 AND 8388608",
            name=conv("ck_listing_media_byte_size"),
        ),
        CheckConstraint(
            "widths IS NULL OR widths <@ ARRAY[320, 960, 1600]::smallint[]",
            name=conv("ck_listing_media_widths"),
        ),
        # A public page renders an approved photo from these three.
        CheckConstraint(
            "status <> 'approved' OR (width IS NOT NULL AND height IS NOT NULL "
            "AND widths IS NOT NULL AND cardinality(widths) > 0)",
            name=conv("ck_listing_media_approved_dimensions"),
        ),
        Index("ix_listing_media_owner_id", "owner_id"),
        Index("ix_listing_media_batch_id", "batch_id"),
        # One approved photo per slot per gallery. NULLs never collide in a
        # unique index, so the owner's own gallery is keyed on the nil UUID.
        Index(
            "uq_listing_media_approved_position",
            "owner_id",
            text("coalesce(batch_id, '00000000-0000-0000-0000-000000000000'::uuid)"),
            "position",
            unique=True,
            postgresql_where=text("status = 'approved'"),
        ),
    )


class MediaObjectTask(Base):
    """One bucket prefix a takedown asked the drain to delete [0043].

    Written in the takedown's own transaction, like ``cdn_invalidation``.
    The prefix names exactly one photo's objects -- ``quarantine/{id}``,
    ``staged/{id}/``, ``archive/{id}/`` or ``public/{key}/`` -- and a CHECK
    refuses any wider shape. Purged seven days after it is done, never
    before: the retention window is measured from ``done_at``.

    :ivar id: Surrogate key, in insertion order
    :ivar op: ``delete``, the only operation
    :ivar prefix: The object prefix to delete
    :ivar requested_at: When the takedown enqueued it
    :ivar done_at: When the drain finished it; NULL while pending
    :ivar attempts: Failed attempts so far
    """

    __tablename__ = "media_object_task"

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    op: Mapped[str] = mapped_column(String(8), nullable=False)
    prefix: Mapped[str] = mapped_column(String(80), nullable=False)
    requested_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    done_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    attempts: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, server_default=text("0")
    )

    __table_args__ = (
        CheckConstraint("op IN ('delete')", name=conv("ck_media_object_task_op")),
        CheckConstraint(
            f"prefix ~ '^(quarantine/{_MEDIA_UUID}|(staged|archive)/{_MEDIA_UUID}/"
            "|public/[0-9a-f]{32}/)$'",
            name=conv("ck_media_object_task_prefix"),
        ),
        Index(
            "ix_media_object_task_pending",
            "requested_at",
            postgresql_where=text("done_at IS NULL"),
        ),
    )


#: A review's statuses [0045], in lifecycle order. ``approved`` waits for the
#: weekly publication; ``held`` is a published review taken down by a report
#: while an admin decides.
HUB_REVIEW_STATUS_VALUES: tuple[str, ...] = (
    "pending",
    "approved",
    "published",
    "rejected",
    "removed",
    "held",
)
#: A reply's statuses [0045]: a reply publishes on approval, so no
#: ``approved``.
HUB_REPLY_STATUS_VALUES: tuple[str, ...] = (
    "pending",
    "published",
    "rejected",
    "removed",
    "held",
)
#: Who may write a review. V1 accepts ``guardian`` only, by CHECK.
HUB_REVIEW_AUTHOR_ROLE_VALUES: tuple[str, ...] = ("guardian", "student")
#: How long the evidencing seat had been held at first submit.
HUB_REVIEW_TENURE_VALUES: tuple[str, ...] = ("lt_6m", "6_12m", "gt_1y")

_HUB_REVIEW_STATUS = PgEnum(
    *HUB_REVIEW_STATUS_VALUES, name="hub_review_status", create_type=False
)
_HUB_REPLY_STATUS = PgEnum(
    *HUB_REPLY_STATUS_VALUES, name="hub_reply_status", create_type=False
)
_HUB_REVIEW_AUTHOR_ROLE = PgEnum(
    *HUB_REVIEW_AUTHOR_ROLE_VALUES, name="hub_review_author_role", create_type=False
)
_HUB_REVIEW_TENURE = PgEnum(
    *HUB_REVIEW_TENURE_VALUES, name="hub_review_tenure", create_type=False
)

#: ``published_month`` exists exactly while the item is shown or held.
_MONTH_IFF_SHOWN = (
    "(status = 'published' OR status = 'held') = (published_month IS NOT NULL)"
)
#: A month is stored as its first day.
_MONTH_IS_FIRST = "published_month IS NULL OR extract(day FROM published_month) = 1"
#: A rejection or a removal carries its closed code.
_REJECTION_CODE = "status NOT IN ('rejected', 'removed') OR rejection_code IS NOT NULL"


class Review(Base):
    """One guardian's review of one batch [0045].

    Public only through ``hub_public_review`` and ``hub_public_rating``, and
    only once the batch holds three published reviews. **Never in any
    response:** the author, the evidencing seat, and every time finer than
    ``published_month``. The id is minted by the server as a random UUID, so
    order within a month says nothing about submission order.

    :ivar id: Surrogate key, random
    :ivar batch_id: The reviewed batch, through its listing
    :ivar author_account_id: Who wrote it; the review goes with them
    :ivar enrollment_id: The seat that evidenced eligibility; cleared if it
        goes
    :ivar author_role: ``guardian`` (V1, by CHECK) or ``student``
    :ivar rating: 1 to 5
    :ivar body: Up to 1000 characters; NULL when none was written
    :ivar status: One of :data:`HUB_REVIEW_STATUS_VALUES`
    :ivar tenure_bucket: One of :data:`HUB_REVIEW_TENURE_VALUES`, frozen at
        first submit
    :ivar rejection_code: Why it was rejected or removed
    :ivar submitted_at: The first submit; the edit window runs from it
    :ivar edited_at: The latest edit
    :ivar approved_at: When a moderator approved it; set exactly while
        ``approved``
    :ivar published_month: The first of the month it was published in; set
        exactly while ``published`` or ``held``
    :ivar decided_at: When moderation last decided it
    :ivar decided_by_account_id: The administrator who did, cleared if their
        account goes
    """

    __tablename__ = "review"

    id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )
    batch_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "batch_listing.batch_id",
            ondelete="CASCADE",
            name=conv("fk_review_batch_id"),
        ),
        nullable=False,
    )
    author_account_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "account.id",
            ondelete="CASCADE",
            name=conv("fk_review_author_account_id"),
        ),
        nullable=False,
    )
    enrollment_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "enrollment.id",
            ondelete="SET NULL",
            name=conv("fk_review_enrollment_id"),
        ),
        nullable=True,
    )
    author_role: Mapped[str] = mapped_column(_HUB_REVIEW_AUTHOR_ROLE, nullable=False)
    rating: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    body: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        _HUB_REVIEW_STATUS, nullable=False, server_default=text("'pending'")
    )
    tenure_bucket: Mapped[str] = mapped_column(_HUB_REVIEW_TENURE, nullable=False)
    rejection_code: Mapped[str | None] = mapped_column(String(32), nullable=True)
    submitted_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    edited_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    approved_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    published_month: Mapped[dt.date | None] = mapped_column(Date, nullable=True)
    decided_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    decided_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "account.id",
            ondelete="SET NULL",
            name=conv("fk_review_decided_by_account_id"),
        ),
        nullable=True,
    )

    __table_args__ = (
        UniqueConstraint(
            "batch_id", "author_account_id", name=conv("uq_review_batch_author")
        ),
        CheckConstraint(
            "author_role = 'guardian'", name=conv("ck_review_author_role_v1")
        ),
        CheckConstraint("rating BETWEEN 1 AND 5", name=conv("ck_review_rating")),
        CheckConstraint(
            "body IS NULL OR char_length(body) <= 1000", name=conv("ck_review_body")
        ),
        CheckConstraint(
            _MONTH_IFF_SHOWN, name=conv("ck_review_published_month_iff_shown")
        ),
        CheckConstraint(_MONTH_IS_FIRST, name=conv("ck_review_published_month_first")),
        CheckConstraint(_REJECTION_CODE, name=conv("ck_review_rejection_code")),
        CheckConstraint(
            "(status = 'approved') = (approved_at IS NOT NULL)",
            name=conv("ck_review_approved_at_iff_approved"),
        ),
        # What both public views and the threshold count read.
        Index(
            "ix_review_batch_id_published",
            "batch_id",
            postgresql_where=text("status = 'published'"),
        ),
        Index("ix_review_author_account_id", "author_account_id"),
        Index("ix_review_enrollment_id", "enrollment_id"),
    )


class ReviewReply(Base):
    """The batch owner's one reply to one review [0045].

    Pre-moderated like the review (Call 3), and public only through
    ``hub_public_review``, only while ``published``. A centre's reply
    survives a manager's account deletion, with ``written_by_account_id``
    cleared.

    :ivar review_id: The review answered, the key; the reply goes with it
    :ivar body: 1 to 1000 characters
    :ivar status: One of :data:`HUB_REPLY_STATUS_VALUES`
    :ivar written_by_account_id: Who wrote it, cleared if their account goes
    :ivar created_at: When it was first written
    :ivar edited_at: The latest replacement
    :ivar published_month: The first of the month it was published in; set
        exactly while ``published`` or ``held``
    :ivar decided_at: When moderation last decided it
    :ivar decided_by_account_id: The administrator who did, cleared if their
        account goes
    :ivar rejection_code: Why it was rejected or removed
    """

    __tablename__ = "review_reply"

    review_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "review.id", ondelete="CASCADE", name=conv("fk_review_reply_review_id")
        ),
        primary_key=True,
    )
    body: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        _HUB_REPLY_STATUS, nullable=False, server_default=text("'pending'")
    )
    written_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "account.id",
            ondelete="SET NULL",
            name=conv("fk_review_reply_written_by_account_id"),
        ),
        nullable=True,
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    edited_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    published_month: Mapped[dt.date | None] = mapped_column(Date, nullable=True)
    decided_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    decided_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "account.id",
            ondelete="SET NULL",
            name=conv("fk_review_reply_decided_by_account_id"),
        ),
        nullable=True,
    )
    rejection_code: Mapped[str | None] = mapped_column(String(32), nullable=True)

    __table_args__ = (
        CheckConstraint(
            "char_length(body) BETWEEN 1 AND 1000", name=conv("ck_review_reply_body")
        ),
        CheckConstraint(
            _MONTH_IFF_SHOWN, name=conv("ck_review_reply_published_month_iff_shown")
        ),
        CheckConstraint(
            _MONTH_IS_FIRST, name=conv("ck_review_reply_published_month_first")
        ),
        CheckConstraint(_REJECTION_CODE, name=conv("ck_review_reply_rejection_code")),
    )


#: A join request's statuses [0047]: ``open`` until the owner answers.
HUB_ENQUIRY_STATUS_VALUES: tuple[str, ...] = ("open", "closed")
#: The owner's closed answer to a join request (Call 7).
HUB_ENQUIRY_OUTCOME_VALUES: tuple[str, ...] = ("added", "not_now", "call_us")

#: What a ``listing_enquiry`` row is [0049]: a join request, or a family's
#: interest in a batch, which carries nothing typed and always its contact.
HUB_ENQUIRY_KIND_VALUES: tuple[str, ...] = ("join", "interest")

_HUB_ENQUIRY_KIND = PgEnum(
    *HUB_ENQUIRY_KIND_VALUES, name="hub_enquiry_kind", create_type=False
)
_HUB_ENQUIRY_STATUS = PgEnum(
    *HUB_ENQUIRY_STATUS_VALUES, name="hub_enquiry_status", create_type=False
)
_HUB_ENQUIRY_OUTCOME = PgEnum(
    *HUB_ENQUIRY_OUTCOME_VALUES, name="hub_enquiry_outcome", create_type=False
)


class ListingEnquiry(Base):
    """A signed-in guardian's request to join a listed owner's class [0047].

    Seen only by the people who run that listing; never public, never shown
    to a platform administrator. **Never in any response, page or log
    line:** ``enquirer_account_id``; ``student_name`` and ``message`` are
    never logged. The guardian's contact is not stored here: it is read
    live from ``account``, and only while ``share_contact`` is true.

    :ivar id: Surrogate key, random
    :ivar owner_id: The owner asked
    :ivar batch_id: The listed class it is about, if any; cleared if that
        listing goes
    :ivar enquirer_account_id: The guardian who sent it; it goes with them
    :ivar kind: ``join``, or ``interest`` [0049]: a family's interest in a
        batch, with no name, class or message and its contact always shared
    :ivar student_name: 1 to 80 characters, as the guardian typed it; a join
        request has one, an interest none
    :ivar class_level: One of :data:`HUB_CLASS_LEVELS`; a join request has
        one, an interest none
    :ivar message: 1 to 300 characters, or NULL
    :ivar share_contact: Whether the guardian chose to share their contact;
        no default, so it is always their stated answer
    :ivar status: One of :data:`HUB_ENQUIRY_STATUS_VALUES`
    :ivar outcome: One of :data:`HUB_ENQUIRY_OUTCOME_VALUES`; set exactly
        while closed, and ``added`` only with a shared contact
    :ivar created_at: When it was sent; the 90-day retention runs from it
    :ivar closed_at: When the owner answered; set exactly while closed
    """

    __tablename__ = "listing_enquiry"

    id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "owner.id", ondelete="CASCADE", name=conv("fk_listing_enquiry_owner_id")
        ),
        nullable=False,
    )
    batch_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "batch_listing.batch_id",
            ondelete="SET NULL",
            name=conv("fk_listing_enquiry_batch_id"),
        ),
        nullable=True,
    )
    enquirer_account_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey(
            "account.id",
            ondelete="CASCADE",
            name=conv("fk_listing_enquiry_enquirer_account_id"),
        ),
        nullable=False,
    )
    kind: Mapped[str] = mapped_column(
        _HUB_ENQUIRY_KIND, nullable=False, server_default=text("'join'")
    )
    student_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    class_level: Mapped[str | None] = mapped_column(String(20), nullable=True)
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    share_contact: Mapped[bool] = mapped_column(Boolean, nullable=False)
    status: Mapped[str] = mapped_column(
        _HUB_ENQUIRY_STATUS, nullable=False, server_default=text("'open'")
    )
    outcome: Mapped[str | None] = mapped_column(_HUB_ENQUIRY_OUTCOME, nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    closed_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    #: When the owner told this interested family a seat is open [0053];
    #: once per interest, and only an interest carries one.
    seat_notice_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    __table_args__ = (
        CheckConstraint(
            "seat_notice_at IS NULL OR kind = 'interest'",
            name=conv("ck_listing_enquiry_seat_notice_interest_only"),
        ),
        CheckConstraint(
            "student_name IS NULL OR char_length(btrim(student_name)) BETWEEN 1 AND 80",
            name=conv("ck_listing_enquiry_student_name"),
        ),
        CheckConstraint(
            "class_level IN (" + ", ".join(repr(c) for c in HUB_CLASS_LEVELS) + ")",
            name=conv("ck_listing_enquiry_class_level"),
        ),
        CheckConstraint(
            "message IS NULL OR char_length(message) BETWEEN 1 AND 300",
            name=conv("ck_listing_enquiry_message"),
        ),
        CheckConstraint(
            "(status = 'closed') = (outcome IS NOT NULL)",
            name=conv("ck_listing_enquiry_outcome_iff_closed"),
        ),
        CheckConstraint(
            "(status = 'closed') = (closed_at IS NOT NULL)",
            name=conv("ck_listing_enquiry_closed_at_iff_closed"),
        ),
        CheckConstraint(
            "outcome IS DISTINCT FROM 'added' OR share_contact",
            name=conv("ck_listing_enquiry_added_needs_contact"),
        ),
        CheckConstraint(
            "kind <> 'join' OR (student_name IS NOT NULL AND class_level IS NOT NULL)",
            name=conv("ck_listing_enquiry_join_fields"),
        ),
        CheckConstraint(
            "kind <> 'interest' OR (student_name IS NULL AND class_level IS NULL "
            "AND message IS NULL AND share_contact)",
            name=conv("ck_listing_enquiry_interest_fields"),
        ),
        # One open request per owner and guardian (Call 9): the send is
        # ``ON CONFLICT DO NOTHING`` against this, never a check first.
        # Join requests only since 0049, so an interest never blocks one.
        Index(
            "uq_listing_enquiry_open",
            "owner_id",
            "enquirer_account_id",
            unique=True,
            postgresql_where=text("status = 'open' AND kind = 'join'"),
        ),
        # One open interest per batch and family [0049].
        Index(
            "uq_listing_enquiry_interest_open",
            "batch_id",
            "enquirer_account_id",
            unique=True,
            postgresql_where=text("status = 'open' AND kind = 'interest'"),
        ),
        Index("ix_listing_enquiry_owner_created", "owner_id", "created_at"),
        Index("ix_listing_enquiry_enquirer", "enquirer_account_id"),
    )
