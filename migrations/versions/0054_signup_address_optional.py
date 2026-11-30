"""The sign-up address becomes optional for every role.

Revision ID: 0054
Revises: 0053
Create Date: 2026-11-29

The four-part address was required at sign-up from ``0016`` (decided
2026-11-05), which asked every student and guardian -- children among
them -- for a home address before they could use the app. The owner
decided on 2026-11-29 (redesign v2) that it is optional for every role:
a person may give some, all or none of the parts.

``profile`` already allows NULL in all four columns, so only the draft
held between the form and its code needs relaxing. Each part a person
does give is still validated by the request schema.

Downgrading restores NOT NULL, which fails while any draft without an
address is still in flight; drafts expire within the hour, so wait for
them to expire or discard them first.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Final

import sqlalchemy as sa
from alembic import op

revision: str = "0054"
down_revision: str | None = "0053"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

#: The draft's address columns and their types.
COLUMNS: Final[tuple[tuple[str, sa.types.TypeEngine[str]], ...]] = (
    ("address_house", sa.Text()),
    ("address_road", sa.Text()),
    ("address_city", sa.Text()),
    ("address_postcode", sa.String(4)),
)


def upgrade() -> None:
    """Allow a draft without an address.

    :return: None
    """
    for name, type_ in COLUMNS:
        op.alter_column("pending_signup", name, existing_type=type_, nullable=True)


def downgrade() -> None:
    """Require the address on every draft again.

    :return: None
    """
    for name, type_ in COLUMNS:
        op.alter_column("pending_signup", name, existing_type=type_, nullable=False)
