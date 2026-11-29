"""When an owner told an interested family that a seat is open.

Revision ID: 0053
Revises: 0052
Create Date: 2026-11-29

An owner may tell a family who shared interest in a batch that a seat is
open, with one tap (owner decision, 2026-11-28). The family receives a
fixed notice in their inbox naming the batch: **no words of the owner's
own**, so nothing a teacher writes reaches a family through the hub, and
the Families declaration's "no message from a teacher" still holds.

``seat_notice_at`` records when, so it is sent **once per interest** and
both sides can see it was. Only an interest can carry one. The column
lives and dies with the interest row, so the 90-day purge, withdrawal and
account deletion remove it with everything else.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Final

import sqlalchemy as sa
from alembic import op
from sqlalchemy.sql.elements import conv

revision: str = "0053"
down_revision: str | None = "0052"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

#: The CHECK this revision adds.
CHECK: Final[str] = "ck_listing_enquiry_seat_notice_interest_only"


def upgrade() -> None:
    """Add the column and its check.

    :return: None
    """
    op.add_column(
        "listing_enquiry",
        sa.Column("seat_notice_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_check_constraint(
        conv(CHECK), "listing_enquiry", "seat_notice_at IS NULL OR kind = 'interest'"
    )


def downgrade() -> None:
    """Drop the check and the column.

    A notice already sent stays in the family's inbox until it is read,
    deleted or purged; only the record that it was sent goes.

    :return: None
    """
    op.drop_constraint(conv(CHECK), "listing_enquiry", type_="check")
    op.drop_column("listing_enquiry", "seat_notice_at")
