"""What a batch is studying now, on its public page, only by the owner's choice.

Revision ID: 0052
Revises: 0051
Create Date: 2026-11-29

A batch page may show "Now covering": the topic the teacher last logged
for a class that was held, and the month it was held in (owner decision,
2026-11-28). **Off by default**: ``show_topic`` is false on every listing,
so nothing changes until an owner turns it on for a batch, knowing that
whatever they log as a topic from then on appears publicly.

**What the view publishes, and what it does not.** Only the newest held
class's topic -- cut to 200 characters -- and the month, never the day, the
time, the attendance, the notes or any other session's topic. A blank or
unlogged topic shows nothing. The page layer drops a topic that holds a
phone number before it renders (``app.hub.public.queries``), and the topic
is reportable with the page.

**``hub_public_batch_topic``**, a new view, reads ``hub_public_batch`` for
which batches are public, as ``0048``'s seats view does, so a draft,
hidden, suspended or inactive batch shows no topic. ``security_barrier``,
granted to the hub reader only.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Final

import sqlalchemy as sa
from alembic import op

from app.db.roles import HUB_READER_ROLE

revision: str = "0052"
down_revision: str | None = "0051"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

#: The longest topic the view publishes.
MAX_TOPIC: Final[int] = 200

#: The view this revision creates.
VIEW: Final[str] = "hub_public_batch_topic"

#: Its body: each opted-in public batch's newest held class's topic, and
#: the month that class was held in.
VIEW_BODY: Final[str] = f"""
    SELECT b.batch_id, left(btrim(t.topic), {MAX_TOPIC}) AS topic,
           date_trunc('month', t.date)::date AS held_month
    FROM hub_public_batch b
    JOIN batch_listing bl ON bl.batch_id = b.batch_id
    JOIN LATERAL (
        SELECT s.topic, s.date
        FROM session s
        WHERE s.batch_id = b.batch_id
          AND s.status = 'held'
          AND s.topic IS NOT NULL
          AND btrim(s.topic) <> ''
          AND s.date <= (now() AT TIME ZONE 'Asia/Dhaka')::date
        ORDER BY s.date DESC, s.start_time DESC, s.id
        LIMIT 1
    ) AS t ON true
    WHERE bl.show_topic
"""


def upgrade() -> None:
    """Add the choice, then create and grant the view.

    :return: None
    """
    op.add_column(
        "batch_listing",
        sa.Column(
            "show_topic", sa.Boolean(), nullable=False, server_default=sa.text("false")
        ),
    )
    op.execute(sa.text(f"CREATE VIEW {VIEW} WITH (security_barrier) AS {VIEW_BODY}"))
    op.execute(sa.text(f"GRANT SELECT ON {VIEW} TO {HUB_READER_ROLE}"))


def downgrade() -> None:
    """Drop the view and the choice.

    :return: None
    """
    op.execute(sa.text(f"DROP VIEW {VIEW}"))
    op.drop_column("batch_listing", "show_topic")
