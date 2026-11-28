"""Where an owner teaches, to the nearest grid cell, and its public view.

Revision ID: 0051
Revises: 0050
Create Date: 2026-11-28

The hub shows how far a listing is and puts it on a map (owner decision,
2026-11-28). **The owner chooses the place and whether to give one**: a
listing without a place is unaffected, shows no distance and no map pin,
and is still found by its area as before.

**Only a grid cell is stored, never the point given.** The application
snaps a place to a 0.005-degree grid -- a cell roughly 550 by 500 metres
in Bangladesh -- before it reaches the database, and the columns hold
the cell's index (``place_lat_cell = round(latitude * 200)``), so the
point the owner chose, which may be a home, is never kept anywhere. Every
distance and every pin is computed from the cell's centre. Two integers
also keep the coordinates out of floating point and out of the money
module's ``decimal`` ban, and make a CHECK on Bangladesh's bounds exact.

**Bounded to Bangladesh**: latitude 20.5 to 26.7, longitude 88.0 to
92.7, as cells. Both columns or neither, so a half-place cannot exist.

**``hub_public_owner_place``**, a new view as ``0048`` chose for seats,
reads ``hub_public_owner`` for which owners are public and publishes the
cell's centre in degrees, nothing finer. It is ``security_barrier`` and
granted to the hub reader only.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Final

import sqlalchemy as sa
from alembic import op
from sqlalchemy.sql.elements import conv

from app.db.roles import HUB_READER_ROLE

revision: str = "0051"
down_revision: str | None = "0050"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

#: Grid cells per degree: a cell is 1/200 of a degree on each side.
CELLS_PER_DEGREE: Final[int] = 200

#: Bangladesh's bounds as cells: (south, north) and (west, east).
LAT_CELLS: Final[tuple[int, int]] = (4100, 5340)
LNG_CELLS: Final[tuple[int, int]] = (17600, 18540)

#: The view this revision creates.
VIEW: Final[str] = "hub_public_owner_place"

#: Its body: each public owner's cell centre, in degrees.
VIEW_BODY: Final[str] = f"""
    SELECT o.owner_id, o.slug AS owner_slug,
           l.place_lat_cell::float8 / {CELLS_PER_DEGREE} AS lat,
           l.place_lng_cell::float8 / {CELLS_PER_DEGREE} AS lng
    FROM hub_public_owner o
    JOIN owner_listing l ON l.owner_id = o.owner_id
    WHERE l.place_lat_cell IS NOT NULL
"""

#: Each CHECK this revision adds, by name.
CHECKS: Final[dict[str, str]] = {
    "ck_owner_listing_place_both_or_neither": (
        "(place_lat_cell IS NULL) = (place_lng_cell IS NULL)"
    ),
    "ck_owner_listing_place_in_bangladesh": (
        "place_lat_cell IS NULL OR ("
        f"place_lat_cell BETWEEN {LAT_CELLS[0]} AND {LAT_CELLS[1]} "
        f"AND place_lng_cell BETWEEN {LNG_CELLS[0]} AND {LNG_CELLS[1]})"
    ),
}


def upgrade() -> None:
    """Add the two cell columns and their checks, then create the view.

    :return: None
    """
    op.add_column("owner_listing", sa.Column("place_lat_cell", sa.SmallInteger()))
    op.add_column("owner_listing", sa.Column("place_lng_cell", sa.SmallInteger()))
    for name, condition in CHECKS.items():
        op.create_check_constraint(conv(name), "owner_listing", condition)
    op.execute(sa.text(f"CREATE VIEW {VIEW} WITH (security_barrier) AS {VIEW_BODY}"))
    op.execute(sa.text(f"GRANT SELECT ON {VIEW} TO {HUB_READER_ROLE}"))


def downgrade() -> None:
    """Drop the view, the checks and the columns.

    A place is the owner's own choice and can be set again; nothing here
    holds anyone else's data, so the downgrade does not refuse.

    :return: None
    """
    op.execute(sa.text(f"DROP VIEW {VIEW}"))
    for name in reversed(CHECKS):
        op.drop_constraint(conv(name), "owner_listing", type_="check")
    for column in ("place_lng_cell", "place_lat_cell"):
        op.drop_column("owner_listing", column)
