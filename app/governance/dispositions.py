"""What happens to each table's rows on deletion, and for how long.

**The privacy policy is generated from this, not written beside it.** A
privacy policy that contradicts the implementation is worse than a vague
one, and the only way to keep the two in step is to have one of them be
the source.

Two manifests, because they answer different questions:

* a **disposition** per table and actor -- what deletion does;
* a **retention class** per table -- how long a row lives even without a
  deletion request.

A test iterates the **migrated schema** and fails on any live table
missing an entry, so a table added in a later Unit cannot quietly arrive
without a decision having been made about it.

``account_deletion`` dispositions are declared here but **enforced by
U11**, which owns both deletion paths. Declaring them now rather than
with the implementation is deliberate: they are decided against the full
schema once, rather than rediscovered per table.
"""

from __future__ import annotations

import datetime as dt
import enum
from dataclasses import dataclass
from typing import Final

__all__ = [
    "CLASS_AGE",
    "DISPOSITIONS",
    "RETENTION",
    "Disposition",
    "RetentionClass",
    "TableGovernance",
]


class Disposition(enum.Enum):
    """What deletion does to a table's rows.

    ``RETAIN_WITH_BASIS`` exists because a student's attendance and marks
    were written by the **teacher** and are the teacher's record, while
    the same rows are the child's personal data. A guardian's erasure
    right and a teacher's legitimate business record are in direct
    tension, and pretending otherwise produces a policy nobody can
    implement.

    ``NOT_PERSONAL`` exists because the other three values all answer
    "what does this person's deletion do to their rows?", and for a
    counter or a job's heartbeat the honest answer is that the question
    does not apply: the rows are not about a person, so a deletion does
    nothing to them. **Forcing such a table into one of the other three
    published a false statement.** ``rate_limit_counter`` was declared
    ``HARD_DELETE`` while ``delete_account`` deliberately never touched
    it -- clearing it on request would make the public deletion route
    the way to reset the abuse ceilings protecting a phone number -- and
    the generated policy duly told parents and a regulator that the
    counters were removed with the account. ``RETAIN_WITH_BASIS`` would
    have been just as wrong in the other direction: it is the heading
    for rows that are somebody's personal data and are kept anyway, and
    filing a job heartbeat under it claims this product retains personal
    data it does not hold.
    """

    HARD_DELETE = "hard_delete"
    ANONYMIZE_IN_PLACE = "anonymize_in_place"
    RETAIN_WITH_BASIS = "retain_with_basis"
    NOT_PERSONAL = "not_personal"


class RetentionClass(enum.Enum):
    """How long a row lives absent any deletion request."""

    DAYS_7 = "7_days"
    HOURS_48 = "48_hours"
    MONTHS_12 = "12_months"
    UNTIL_EXPIRY_PLUS_30_DAYS = "until_expiry_plus_30_days"
    #: Kept until the row's own expiry and no longer [U1: BR7.6]: the
    #: purge's window is zero, measured from the expiry column.
    UNTIL_EXPIRY = "until_expiry"
    #: Ninety days from the row's own creation, answered or not [0047].
    DAYS_90 = "90_days"
    LIFE_OF_ACCOUNT = "life_of_account"


#: How long each finite retention class keeps a row past its age column,
#: read by the purge (:mod:`app.governance.commands`). ``LIFE_OF_ACCOUNT``
#: has no entry: it is never purged.
#:
#: ``UNTIL_EXPIRY_PLUS_30_DAYS`` is the odd one and is correct: the
#: refresh-token row's age column is ``expires_at`` rather than
#: ``issued_at``, because reuse detection needs the rotated-out row to
#: still exist after the token it represents has expired. Measuring that
#: window from issue would delete rows whose reuse-detection purpose had
#: not yet lapsed.
CLASS_AGE: Final[dict[RetentionClass, dt.timedelta]] = {
    RetentionClass.DAYS_7: dt.timedelta(days=7),
    RetentionClass.HOURS_48: dt.timedelta(hours=48),
    RetentionClass.MONTHS_12: dt.timedelta(days=365),
    RetentionClass.UNTIL_EXPIRY_PLUS_30_DAYS: dt.timedelta(days=30),
    # [U1: BR7.6] A username hold is purged at its own expiry: the age
    # column is `held_until`, and an expired hold already blocks nobody.
    RetentionClass.UNTIL_EXPIRY: dt.timedelta(0),
    # [0047] A join request, answered or not, from when it was sent.
    RetentionClass.DAYS_90: dt.timedelta(days=90),
}


@dataclass(frozen=True, slots=True)
class TableGovernance:
    """One table's written decisions.

    :ivar disposition: What account deletion does to these rows
    :ivar retention: How long a row lives without a deletion request
    :ivar basis: Why, in one sentence, for the generated policy text
    """

    disposition: Disposition
    retention: RetentionClass
    basis: str


#: Every table this Unit creates. A later Unit adding a table without an
#: entry here fails the governance test rather than shipping undeclared.
DISPOSITIONS: Final[dict[str, TableGovernance]] = {
    "account": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        # **Both fields changed together, and that is the point**
        # [BR1.1, NFR14.101]. This entry read ANONYMIZE_IN_PLACE with a
        # basis ARGUING for anonymization -- "a hard delete would free
        # the number for reuse by a different person while enrollments
        # still reference the account" -- and the human chose the
        # published policy's promise over it on 2026-10-25.
        #
        # The generated privacy policy READS THIS FIELD. Correcting the
        # disposition and leaving the old basis would publish, as the
        # stated reasoning for a hard delete, an argument against doing
        # one: a document mechanically consistent with the code and
        # substantively wrong, which is WORSE than the three-way
        # disagreement it replaces, because that one was at least
        # visible to anyone who read two files.
        #
        # The old basis named a REAL hazard and it is closed rather than
        # dismissed -- by the constraint, not by this field. See BR1.2:
        # `0007` makes the three account references SET NULL, so a
        # deleted account leaves its enrollments standing with their
        # links cleared and a new account taking the same number
        # inherits no link to the old one. The hazard was real; the
        # remedy it proposed was not the only one.
        basis=(
            "The phone number, the email address, the password hash and "
            "the account row are removed outright, which is what releases "
            "the number and the address. The password itself is never "
            "stored, only a one-way scrypt hash of it. Enrollments survive "
            "with their account links cleared by the database "
            "constraint rather than by the deletion code, so a new "
            "account registering the same number or address later "
            "inherits nothing from the deleted one. The username is "
            "removed with the account; for 30 days afterwards nobody may "
            "take it, which is recorded only as a keyed digest of the "
            "name."
        ),
    ),
    "profile": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "Everything here is self-authored and owner-private. Nobody "
            "else has a claim on it, so it is removed outright."
        ),
    ),
    "otp_request": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.DAYS_7,
        basis=(
            "High volume, carries a phone number or an email address, and "
            "has an obviously short lifetime. A code is useless after five "
            "minutes. A code to replace a contact also names the account "
            "that asked for it, and is deleted with that account."
        ),
    ),
    "verify_attempt": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.DAYS_7,
        basis="Tied to an OTP that is itself purged after seven days.",
    ),
    # A signup form held until its number is proved [C-07]. Personal
    # data -- a name, an address and a phone number -- written before
    # any account exists, so it is keyed on the number and deleted by
    # it, and kept no longer than the shortest finite class allows.
    "pending_signup": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.HOURS_48,
        basis=(
            "A signup form waiting for its phone number or email address "
            "to be verified. It is removed when the account is created "
            "from it, when that number or address proves an account it "
            "already has, or when its owner deletes their account, and "
            "otherwise expires unused within two days."
        ),
    ),
    "refresh_token": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.UNTIL_EXPIRY_PLUS_30_DAYS,
        basis=(
            "Reuse detection needs the rotated-out row to still exist, so "
            "the row outlives the token it represents."
        ),
    ),
    "rate_limit_counter": TableGovernance(
        disposition=Disposition.NOT_PERSONAL,
        # **The basis states what the DISPOSITION does, not what the
        # table is** [NFR14.101]. The previous text -- "the longest
        # window is a day, so a 48-hour retention covers every live
        # counter" -- described only the retention class, and a basis
        # that never mentions deletion cannot contradict a wrong
        # deletion label. That is precisely why this entry sat at
        # HARD_DELETE against a `Scope.NOT_PERSONAL` scoping and an
        # implementation that never deleted it: unlike `account`, whose
        # basis ARGUED a position and so forced the two to be checked
        # against each other, nothing here could disagree with anything.
        retention=RetentionClass.HOURS_48,
        basis=(
            "A deletion request does nothing to these rows, and that is "
            "deliberate rather than an omission. The counters are keyed "
            "on a scope VALUE -- for some scopes a phone number, or a "
            "keyed or one-way digest of an email address or a username "
            "-- and they are the abuse control itself, so clearing a "
            "number's counters on request would make the public deletion "
            "route the way to reset the ceilings protecting it. They are "
            "not a record about a person; they are a count of recent "
            "attempts, and they expire on their own 48-hour window, which "
            "is longer than the longest counting window with room to "
            "spare."
        ),
    ),
    # [U1: BR7.7] Retained with its basis, until its own expiry: it is a
    # record about a released name, kept so the name cannot be taken
    # over, and it holds no name to remove.
    "username_hold": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.UNTIL_EXPIRY,
        basis=(
            "When a username is changed or its account is deleted, the old "
            "name is held for 30 days so nobody else can take it and pass "
            "themselves off as its owner. The hold stores a keyed digest "
            "of the lowercase name, never the name itself, and its expiry; "
            "while the account that changed it still exists, the hold "
            "also names that account, so it alone can take the name back, "
            "and that link is cleared when the account is deleted. A hold "
            "is removed when it expires."
        ),
    ),
    "auth_audit_log": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.MONTHS_12,
        basis=(
            "Retained to answer whether a child's data was accessed "
            "improperly, which both COPPA and GDPR-K assume can be "
            "answered. It holds no OTP, no token, no phone number and no "
            "child name, so retaining it discloses nothing about the "
            "person it concerns."
        ),
    ),
    "owner": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "The link from a teacher to their batches. When the teacher "
            "deletes their account the link to the account is cleared "
            "and the row stays, because the batches beneath it are their "
            "students' attendance, marks and fee history. It then names "
            "nobody."
        ),
    ),
    "enrollment": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "display_name is TEACHER-authored and part of the teacher's "
            "own record. This is the direct tension between a guardian's "
            "erasure right and a teacher's business record, and U11 "
            "resolves it against the full schema. When the person a seat "
            "links to deletes their account, the link is cleared and the "
            "time of the erasure is kept on the seat, naming nobody, so "
            "the seat is never linked to whoever holds that number or "
            "address next."
        ),
    ),
    "student": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "The teacher's own record of a student: the name and the "
            "numbers and email addresses the TEACHER typed, the same "
            "fields every one of "
            "that student's enrollments carries. It holds nothing the "
            "student or guardian wrote and links to no account, so it "
            "is retained on the same basis as the enrollments it groups."
        ),
    ),
    "batch": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "The teacher's own record of a class they taught. It holds no "
            "child-identifying data at all -- names live on the "
            "enrollment -- so retaining it after a student's erasure "
            "discloses nothing about that student. `active = false` "
            "retires a batch without deleting its history."
        ),
    ),
    "batch_subject": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A subject name chosen by the teacher. No personal data of "
            "any kind, and U6 attaches exams to it."
        ),
    ),
    "schedule_slot": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A weekly recurrence the teacher set. No personal data; U5 "
            "generates session instances from it."
        ),
    ),
    "hidden_batch_preference": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "Purely the viewer's own interface preference, keyed on their "
            "account and visible to nobody else -- not even the teacher. "
            "Nobody else has a claim on it, so it goes with the account."
        ),
    ),
    # -- D3's five tables -------------------------------------------
    #
    # Four of them cascade from `enrollment`, which is the table whose
    # own disposition U11 resolves against the full schema. They are
    # declared here against the same tension and deliberately do NOT
    # pre-empt it: a fee a teacher charged is the teacher's business
    # record and a child's personal data at the same time.
    "fee_cycle": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "The record that a fee was owed for a period. It carries no "
            "money column and no personal data at all -- five columns, "
            "of which only the enrollment reference reaches a person -- "
            "so retaining it after an erasure discloses nothing about "
            "that person while leaving the teacher's record of what was "
            "charged intact. The ledger it indexes is the thing with a "
            "financial-record basis."
        ),
    ),
    "ledger_entry": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A financial record of money a teacher charged and a family "
            "paid, and the one table in this product where a deletion "
            "would destroy a shared account of a transaction rather than "
            "a person's own data. It is append-only by rule, so a "
            "correction compensates rather than overwrites. It carries "
            "no name, no phone number and no transaction reference -- "
            "only an enrollment, a period, a kind and an amount."
        ),
    ),
    "payment_claim": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "The claimant's assertion that they paid, and the teacher's "
            "decision about it -- a shared record of a dispute, which is "
            "the one thing the payment feature exists to provide. It is "
            "the only D3 table holding something the CLAIMANT authored: "
            "`transaction_id`, a handle on a real payment at a real "
            "provider. Whether that reference survives the claimant's "
            "deletion is OQ-1 and is the human's; the column is nullable "
            "either way, so D6 nulls it in place rather than migrating."
        ),
    ),
    "payment_method": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A place the teacher accepts payment -- a mobile-money number "
            "or a bank account -- typed by the teacher and meaningful "
            "only to them. It goes with the owner it belongs to; what a "
            "family paid to it survives in the submission's own "
            "snapshot, so removing the method loses no financial record."
        ),
    ),
    "payment_submission": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A family's report that they paid, and the teacher's "
            "decision about it, grouping the per-child claims it "
            "produced. Like `payment_claim` it is a shared record of a "
            "transaction and a dispute, with the same reference held "
            "by the payer; both author columns are nullable and cleared "
            "in place when an account is deleted, so the record stays "
            "while the person's link to it does not."
        ),
    ),
    "owner_member": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A coaching centre's own record of who works there: the name "
            "and the phone number or email address its manager typed, the "
            "role, and when the "
            "person was invited, answered and left. When a member deletes "
            "their account the membership is ended and its link to the "
            "account cleared; the centre keeps the record, which names "
            "only what the centre itself entered."
        ),
    ),
    "salary_line": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A coaching centre's payroll record: one line per staff member "
            "per month with the pay basis, the rate, the classes held and "
            "the approved salary. Kept as a financial record of what the "
            "centre owed and paid. Only the centre's managers and the "
            "person it pays can read it."
        ),
    ),
    "salary_adjustment": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A named addition or deduction on a salary line, such as a "
            "bonus or an advance recovered: part of the same payroll "
            "record, kept with it."
        ),
    ),
    "room": TableGovernance(
        disposition=Disposition.NOT_PERSONAL,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A deletion request does nothing to these rows, because they "
            "are not about a person: a coaching centre's name for one of "
            "its rooms, kept so the classes that met in it stay readable."
        ),
    ),
    "staff": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A coaching centre's employment record of a teacher or other "
            "staff member: the name, phone number, email, address, role "
            "and pay terms its manager entered, and when they joined and "
            "left. Kept as the centre's record of who it employed and on "
            "what terms, which its payroll is set against. Only the "
            "centre's managers can read it; no teacher, student or family "
            "can. When the person leaves, the record is marked left and "
            "any app access it gave ends."
        ),
    ),
    "expense": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A teacher's own record of what they spent -- a category, a "
            "description, an amount, a date and optionally the business "
            "paid -- kept as a financial record beside the fees it is set "
            "against. It names no student and no guardian, no family can "
            "read it, and it is append-only: a mistake is voided with a "
            "reason, never rewritten."
        ),
    ),
    "extra_fee": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "An exam or other fee a teacher raised on a batch: its name, "
            "its due date and the amount each student was asked for. It is "
            "the teacher's record of what was charged, carries nothing "
            "about any one person, and is kept with the ledger it indexes."
        ),
    ),
    "extra_fee_charge": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "One student's place under an extra fee, holding no money and "
            "no name -- only the fee and the enrollment -- so keeping it "
            "after an erasure discloses nothing about that person while "
            "leaving the record of what was charged intact."
        ),
    ),
    "extra_fee_entry": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A financial record of an exam or other fee charged and paid, "
            "append-only like the monthly ledger, so a correction "
            "compensates rather than overwrites. It carries no name, no "
            "phone number and no transaction reference -- only a charge, "
            "a kind and an amount."
        ),
    ),
    "reminder_event": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.MONTHS_12,
        basis=(
            "A record that the teacher nudged someone about a fee, "
            "carrying a channel and an outcome and nothing a person "
            "wrote. Nobody has a claim on it once the enrollment is "
            "gone, and unlike the ledger it evidences no transaction, so "
            "it is removed outright rather than retained."
        ),
    ),
    "notification": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.MONTHS_12,
        basis=(
            "A message in one account's inbox, such as a fee reminder. "
            "It belongs to the account it is addressed to and evidences "
            "no transaction -- the reminder itself is recorded in "
            "`reminder_event` -- so it goes with that account and is "
            "purged after a year."
        ),
    ),
    "job_heartbeat": TableGovernance(
        disposition=Disposition.NOT_PERSONAL,
        # Same correction as `rate_limit_counter`, same reason: the old
        # basis described the TABLE ("names no person, holds no
        # identifier") and stopped short of saying what a deletion does,
        # so HARD_DELETE could sit above it unchallenged. The table's
        # nature is the ARGUMENT for the disposition; it is not the
        # disposition.
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A deletion request does nothing to these rows, because "
            "they are not about a person. The table holds operational "
            "telemetry about a scheduled job -- when it last succeeded "
            "and three per-run counts -- naming no person, holding no "
            "identifier and referencing no enrollment. Removing a row "
            "on one person's request would destroy the freshness signal "
            "every user depends on while erasing nothing of theirs. One "
            "row per job name, so it is bounded and does not grow with "
            "users or time."
        ),
    ),
    # -- D4's six tables ---------------------------------------------
    #
    # **The unit where this product's children's data arrives.** Until
    # D4 the boundary protected a self-chosen name, a photo reference,
    # an address and a fee balance; these tables store a record of where
    # a named child was on a given afternoon and how they performed.
    #
    # The values are TRANSCRIBED from the prior components catalogue,
    # not invented here. `RETAIN_WITH_BASIS` is the case the enum value
    # was created for, and its own docstring names attendance and marks
    # explicitly [BR6.1].
    "session": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "The teacher's record that a class was held on a date, at a "
            "time, covering a topic. It names no person at all -- "
            "attendance is the separate table that reaches one -- so "
            "retaining it after a student's erasure discloses nothing "
            "about that student while leaving the teacher's record of "
            "what they taught intact."
        ),
    ),
    "queued_submission": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "The record that one queued write -- a roster or a topic "
            "log -- was accepted, carrying a version number, a replay "
            "key and who submitted it. It takes attendance's "
            "disposition and retention because it holds nothing "
            "attendance does not and is meaningless without it: every "
            "row it describes cascades from the same session. The "
            "account it names is the TEACHER who submitted, never the "
            "child."
        ),
    ),
    "attendance": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "Whether a child attended a class, written by the TEACHER. "
            "This is the direct tension RETAIN_WITH_BASIS exists for: "
            "the same row is the teacher's own record of who was in "
            "their classroom and the child's personal data. It carries "
            "no name -- only an enrollment reference -- and D6 resolves "
            "the tension against the full schema rather than this unit "
            "pre-empting it."
        ),
    ),
    "exam": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "An assessment the teacher set: a title, a date, a subject "
            "and a total. It holds no result and reaches no person, so "
            "it is the teacher's record of their own curriculum and "
            "retaining it discloses nothing about any child."
        ),
    ),
    "mark": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "What a child scored, written by the TEACHER and the second "
            "case RETAIN_WITH_BASIS was created for. Append-only with a "
            "supersession chain, so a correction is visible rather than "
            "destructive -- which is what makes a disputed mark "
            "answerable at all. It carries no name, only an enrollment "
            "and an exam, and D6 resolves the erasure tension against "
            "the full schema."
        ),
    ),
    "announcement": TableGovernance(
        disposition=Disposition.RETAIN_WITH_BASIS,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A note the teacher posted to a whole batch, which stays "
            "with that batch's history. It is addressed to no one "
            "person and holds nothing a student or guardian wrote. "
            "Soft-deleted rather than removed, so a note withdrawn from "
            "view still records that it was posted, and it NEVER "
            "expires on the passage of time."
        ),
    ),
    "staging_sms_outbox": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.DAYS_7,
        basis=(
            "A staging-only record of messages the null gateway did not "
            "send, so a person can read a code and sign in on a device "
            "before real SMS or email credentials exist. It holds a phone "
            "number or an email address and an OTP together, which is why "
            "it is read only within a "
            "five-minute window and purged with the auth tables. "
            "**It must never hold a row in production**: the writer is a "
            "no-op outside a permitted environment, the route is not "
            "registered, and the startup check refuses a production "
            "process that forced it on."
        ),
    ),
    "account_client": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "Which app -- Android or web -- an account signs in from, the "
            "app's version and when it was last seen. No device "
            "identifier. It describes the account and nothing else, so "
            "it goes with the account."
        ),
    ),
    "help_ticket": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A question the account asked ShikkhokPlus support. It is the "
            "account's own correspondence, nobody else has a claim on "
            "it, and it evidences no transaction, so it is removed "
            "outright with the account."
        ),
    ),
    "help_message": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "The messages in a help ticket, the requester's and "
            "support's replies alike. They belong to the ticket and go "
            "with it."
        ),
    ),
    "mfa_factor": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "The account's authenticator-app secret, encrypted, and the "
            "counters that stop a code being guessed or reused. A "
            "credential: nothing survives the account it protects."
        ),
    ),
    "mfa_recovery_code": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "One-time recovery codes for the authenticator factor, stored "
            "only as salted hashes. Credentials, removed with the account."
        ),
    ),
    "bd_area": TableGovernance(
        disposition=Disposition.NOT_PERSONAL,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A fixed list of Bangladesh's divisions, districts, upazilas, "
            "city corporations and metropolitan thanas; about no person."
        ),
    ),
    "owner_listing": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "What a solo teacher chose to publish about themselves on the "
            "public hub, including, if they gave one, where they teach as a "
            "square of about 500 metres and never the exact spot. It goes "
            "when that teacher deletes their account. A "
            "coaching centre's listing belongs to the centre, so it stays "
            "when a manager's account is deleted."
        ),
    ),
    "hub_feedback": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A publishing teacher's answers to whether the public hub brought "
            "them a student, asked 60 and 90 days after they first published, "
            "and which account answered. A solo teacher's answers go when "
            "they delete their account. A coaching centre's answers belong to "
            "the centre, so they stay when a manager's account is deleted, "
            "and no longer say which manager answered."
        ),
    ),
    "batch_listing": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "What a solo teacher chose to publish about one of their "
            "classes on the public hub, including whether its page shows the "
            "topic last taught. It goes with the teacher's account, "
            "while the class itself stays as its students' history. A "
            "coaching centre's class listings belong to the centre, so "
            "they stay when a manager's account is deleted."
        ),
    ),
    "listing_media": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "Photos a solo teacher uploaded for their public hub page or "
            "their class pages, with the descriptions they wrote for them. "
            "They go when that teacher deletes their account, and so do the "
            "image files stored for them. A coaching centre's photos belong "
            "to the centre, so they stay when a manager's account is deleted."
        ),
    ),
    "review": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A review a guardian wrote of a class on the public hub: a star "
            "rating, optional text, and which of their child's places in the "
            "class showed they could write it. It goes when that guardian "
            "deletes their account, and also when a solo teacher deletes "
            "theirs, because it is deleted with the teacher's listing of the "
            "class. The public sees it only once moderated, by month, and "
            "only once the class has three published reviews, never with a "
            "name."
        ),
    ),
    "review_reply": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A teacher's or coaching centre's one reply to a review. It goes "
            "with the review it answers, whoever's deletion removes that. A "
            "coaching centre's reply belongs to the centre, so it stays when "
            "the manager who wrote it deletes their account, and no longer "
            "says who wrote it."
        ),
    ),
    "listing_enquiry": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.DAYS_90,
        basis=(
            "A request to join that a signed-in guardian sent to a teacher or "
            "centre: the student's name and class as they typed them, an "
            "optional message, and whether they chose to share their phone "
            "number or email address, which is read from their account only "
            "while the request exists and only if they chose. Or an interest "
            "a signed-in family shared in one listed class, which holds "
            "nothing they typed and shares the phone number on their account, "
            "read from it only while the interest exists. Seen only by the "
            "people who run that listing; never public, never shown to "
            "platform administrators. It goes when the guardian withdraws it "
            "or deletes their account, when a solo teacher deletes theirs, "
            "and 90 days after it was sent in any case."
        ),
    ),
    "media_object_task": TableGovernance(
        disposition=Disposition.NOT_PERSONAL,
        retention=RetentionClass.DAYS_7,
        basis=(
            "Instructions to delete a photo's stored image files, naming the "
            "files only by a random reference. About no person, and kept "
            "seven days after the files are deleted, never less while the "
            "deletion is still to be done."
        ),
    ),
    "hub_report": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.LIFE_OF_ACCOUNT,
        basis=(
            "A complaint a reader filed about something on the public hub, "
            "with the reason they chose and an optional short note. It "
            "goes when that reader deletes their account, and a complaint "
            "about a review or a reply also goes when that review goes, "
            "whoever's deletion removes it. A complaint filed without an "
            "account names nobody: it holds the page, the reason and the "
            "note only, with no address, device or account, and is kept "
            "as the record of what moderation was asked to look at."
        ),
    ),
    # [0055] The one personal field a guest's report can carry, kept apart
    # so it can live shorter than the report it belongs to.
    "hub_report_guest_contact": TableGovernance(
        disposition=Disposition.HARD_DELETE,
        retention=RetentionClass.DAYS_90,
        basis=(
            "A phone number or an email address that someone reporting a "
            "public hub page without an account chose to leave, so the "
            "platform can reach them about that report. Never shown to "
            "platform administrators, who see only that a contact was "
            "given. It is deleted when the report is decided, 90 days after "
            "it was given in any case, and when an account with the same "
            "number or address is deleted."
        ),
    ),
    "hub_page_view": TableGovernance(
        disposition=Disposition.NOT_PERSONAL,
        retention=RetentionClass.MONTHS_12,
        basis=(
            "How many times each public hub page was viewed on each day, as "
            "one number per page per day. Nothing about who viewed it is "
            "kept: no address, cookie, device or account. Seen only by the "
            "teacher or centre whose page it is."
        ),
    ),
    "cdn_invalidation": TableGovernance(
        disposition=Disposition.NOT_PERSONAL,
        retention=RetentionClass.DAYS_7,
        basis=(
            "Paths on the public site that a takedown asked the edge cache "
            "to forget, built only from public page addresses, with when "
            "they were asked for and sent. About no person, and useless once "
            "sent: the cache keeps a page for ten minutes at most."
        ),
    ),
    "hub_moderation_event": TableGovernance(
        disposition=Disposition.NOT_PERSONAL,
        retention=RetentionClass.MONTHS_12,
        basis=(
            "A deletion request does nothing to these rows, because they "
            "are not about a person: a closed-vocabulary record that "
            "moderation acted on a listing, a photo, a review, a reply or a "
            "report, holding no free text, kept twelve months. A review's "
            "deletion leaves its rows as bare ids naming nothing that exists."
        ),
    ),
}

#: The retention half, derived so the two can never disagree.
RETENTION: Final[dict[str, RetentionClass]] = {
    table: governance.retention for table, governance in DISPOSITIONS.items()
}
