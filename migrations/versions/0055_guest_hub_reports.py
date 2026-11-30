"""A report on a public hub page from someone with no account.

Revision ID: 0055
Revises: 0054
Create Date: 2026-11-29

Owner decision, 2026-11-29: anyone may report a public hub page without
signing in. Such a report joins the same ``hub_report`` table, and so the
same administrator queue, as a signed-in one; what differs is that nobody
is named as its reporter.

**``reporter_account_id`` becomes nullable, and NULL means a guest.** Every
signed-in report keeps its account, which still cascades on the account's
deletion. A guest report instead carries ``guest_key``: the SHA-256, in
hex, of what makes two guest reports the same -- the target, the stored
reason and the folded details. Exactly one of the two is set, by CHECK.

**Identical guest reports are one report.** A unique index on
``guest_key`` while the report is ``open`` makes a second identical
complaint store nothing, so a refreshed form or a repeated script cannot
fill the queue with copies. Once an administrator decides it, the same
complaint may be filed again. Nothing about the guest's network is kept
here; the per-network ceiling's own counters are purged as they always
were.

**A guest's optional contact lives in a table of its own,
``hub_report_guest_contact``**, one row per report, a phone number or an
email address and never both. It is apart from ``hub_report`` because it
is the only personal data a guest report holds and it needs a shorter
life than the report: it is deleted when the report is decided, after
ninety days in any case, and by the deletion of an account holding the
same number or address. It is never shown to an administrator: the
platform-administrator boundary forbids a reporter's phone number beside a
report [TC-14], so the queue says only whether a contact was given.

**A guest's report never targets a photo**, by CHECK: the owner's decision
names the pages, a review and a reply, and a photo's child-safety report
would take the photo down at once. A guest's report takes nothing down at
all; the application files it without a hold, and moderation's "still
held" test counts only signed-in reports.

**``spam`` joins ``hub_report_reason``.** A guest chooses from the owner's
closed set -- ``child_safety``, ``wrong_information``, ``offensive``,
``spam`` and ``other`` -- and three of those are the existing labels under
other words (``misleading``, ``abusive``) or the same word; only ``spam``
had none. As ``0046`` does, the label is added in an autocommit block,
restoring ``lock_timeout`` after it [audit C-18].

The downgrade refuses while any guest report or any ``spam`` report
exists, since either would be lost or left outside the narrower schema.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Final

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql
from sqlalchemy.sql.elements import conv

from app.db.roles import APP_ROLE

revision: str = "0055"
down_revision: str | None = "0054"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

#: The reason enum, and the labels ``0036`` created, which the downgrade
#: restores.
REASON_TYPE: Final[str] = "hub_report_reason"
EARLIER_REASONS: Final[tuple[str, ...]] = (
    "personal_info",
    "child_safety",
    "abusive",
    "fake",
    "misleading",
    "other",
)

#: The label this revision adds.
SPAM: Final[str] = "spam"

#: The contact table this revision creates.
CONTACT_TABLE: Final[str] = "hub_report_guest_contact"

#: Each CHECK on ``hub_report`` this revision adds, by name.
REPORT_CHECKS: Final[dict[str, str]] = {
    "ck_hub_report_account_or_guest": (
        "(reporter_account_id IS NULL) = (guest_key IS NOT NULL)"
    ),
    "ck_hub_report_guest_key_shape": (
        "guest_key IS NULL OR guest_key ~ '^[0-9a-f]{64}$'"
    ),
    # A guest reports the pages, a review or a reply, never a photo, whose
    # child-safety report would take it down at once.
    "ck_hub_report_guest_not_media": (
        "reporter_account_id IS NOT NULL OR target_kind <> 'media'"
    ),
}

#: The open-guest-report index's predicate.
OPEN_GUEST: Final[str] = "status = 'open' AND guest_key IS NOT NULL"


def upgrade() -> None:
    """Add the label, the guest columns and index, and the contact table.

    :return: None
    """
    lock_timeout = op.get_bind().execute(sa.text("SHOW lock_timeout")).scalar_one()
    with op.get_context().autocommit_block():
        op.execute(
            sa.text(f"ALTER TYPE {REASON_TYPE} ADD VALUE IF NOT EXISTS '{SPAM}'")
        )
    # The block committed Alembic's transaction; this is the new one's.
    op.execute(
        sa.text("SELECT set_config('lock_timeout', :value, true)").bindparams(
            value=lock_timeout
        )
    )

    op.alter_column("hub_report", "reporter_account_id", nullable=True)
    op.add_column("hub_report", sa.Column("guest_key", sa.String(64), nullable=True))
    for name, condition in REPORT_CHECKS.items():
        op.create_check_constraint(conv(name), "hub_report", condition)
    op.create_index(
        "uq_hub_report_guest_open",
        "hub_report",
        ["guest_key"],
        unique=True,
        postgresql_where=sa.text(OPEN_GUEST),
    )

    op.create_table(
        CONTACT_TABLE,
        sa.Column(
            "report_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey(
                "hub_report.id",
                ondelete="CASCADE",
                name=conv("fk_hub_report_guest_contact_report_id"),
            ),
            nullable=False,
        ),
        sa.Column("phone", sa.String(20), nullable=True),
        sa.Column("email", sa.String(254), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint(
            "(phone IS NULL) <> (email IS NULL)",
            name=conv("ck_hub_report_guest_contact_one"),
        ),
        sa.PrimaryKeyConstraint("report_id", name=conv("pk_hub_report_guest_contact")),
    )
    op.create_index(
        "ix_hub_report_guest_contact_phone",
        CONTACT_TABLE,
        ["phone"],
        postgresql_where=sa.text("phone IS NOT NULL"),
    )
    op.create_index(
        "ix_hub_report_guest_contact_email",
        CONTACT_TABLE,
        ["email"],
        postgresql_where=sa.text("email IS NOT NULL"),
    )
    op.create_index(
        "ix_hub_report_guest_contact_created_at", CONTACT_TABLE, ["created_at"]
    )
    # No UPDATE: a contact is written once and then only deleted.
    op.execute(
        sa.text(f"GRANT SELECT, INSERT, DELETE ON {CONTACT_TABLE} TO {APP_ROLE}")
    )


def downgrade() -> None:
    """Refuse while a guest or a spam report exists; else undo everything.

    :return: None
    :raises RuntimeError: A guest report or a ``spam`` report exists
    """
    held = (
        op.get_bind()
        .execute(
            sa.text(
                "SELECT count(*) FROM hub_report "
                "WHERE reporter_account_id IS NULL OR reason::text = :spam"
            ),
            {"spam": SPAM},
        )
        .scalar_one()
    )
    if held:
        raise RuntimeError(
            f"Cannot downgrade 0055: {held} report(s) were filed without an "
            "account or for spam, and the narrower schema can hold neither."
        )
    op.drop_table(CONTACT_TABLE)
    op.drop_index("uq_hub_report_guest_open", table_name="hub_report")
    for name in reversed(REPORT_CHECKS):
        op.drop_constraint(conv(name), "hub_report", type_="check")
    op.drop_column("hub_report", "guest_key")
    op.alter_column("hub_report", "reporter_account_id", nullable=False)
    # The type cannot lose a label in place: build the narrower one, move
    # the column onto it, and drop the old. Grants are on the table.
    labels = ", ".join(f"'{r}'" for r in EARLIER_REASONS)
    op.execute(sa.text(f"ALTER TYPE {REASON_TYPE} RENAME TO {REASON_TYPE}_0055"))
    op.execute(sa.text(f"CREATE TYPE {REASON_TYPE} AS ENUM ({labels})"))
    op.execute(
        sa.text(
            f"ALTER TABLE hub_report ALTER COLUMN reason TYPE {REASON_TYPE} "
            f"USING reason::text::{REASON_TYPE}"
        )
    )
    op.execute(sa.text(f"DROP TYPE {REASON_TYPE}_0055"))
