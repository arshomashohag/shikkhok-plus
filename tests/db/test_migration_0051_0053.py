"""``0051`` to ``0053``: the owner's place, "Now covering", the seat notice.

The features are tested in ``tests/hub`` and ``tests/enquiries``. Here:
that each revision's columns, checks and views arrive, that the checks
hold the shapes the application relies on, and that the downgrade to
``0050`` removes all of it.
"""

from __future__ import annotations

from collections.abc import Iterator

import pytest
import sqlalchemy as sa
from alembic import command
from sqlalchemy.engine import Connection, Engine
from sqlalchemy.exc import IntegrityError

from tests.db.migration_support import _alembic_config, insert_account, stage_at


@pytest.fixture
def staged(postgres_url: str) -> Iterator[Engine]:
    """Yield an engine on a throwaway database staged at ``0050``.

    :param postgres_url: The owner connection URL
    :return: A context manager yielding the staged engine
    """
    with stage_at(postgres_url, "0050") as engine:
        yield engine


def _columns(connection: Connection, table: str) -> set[str]:
    """List a table's columns.

    :param connection: An open connection
    :param table: The table
    :return: Its column names
    """
    return set(
        connection.execute(
            sa.text(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_name = :t"
            ),
            {"t": table},
        ).scalars()
    )


def _views(connection: Connection) -> set[str]:
    """List the two views these revisions add, where present.

    :param connection: An open connection
    :return: The names present
    """
    return set(
        connection.execute(
            sa.text(
                "SELECT table_name FROM information_schema.views WHERE table_name "
                "IN ('hub_public_owner_place', 'hub_public_batch_topic')"
            )
        ).scalars()
    )


def test_0051_to_0053_arrive_hold_their_shapes_and_leave(staged: Engine) -> None:
    """Up adds the columns, checks and views; down to 0050 removes them.

    :param staged: The engine staged at ``0050``
    :return: None
    """
    url = staged.url.render_as_string(hide_password=False)
    command.upgrade(_alembic_config(url), "0053")

    with staged.connect() as connection:
        assert {"place_lat_cell", "place_lng_cell"} <= _columns(
            connection, "owner_listing"
        )
        assert "show_topic" in _columns(connection, "batch_listing")
        assert "seat_notice_at" in _columns(connection, "listing_enquiry")
        assert _views(connection) == {
            "hub_public_owner_place",
            "hub_public_batch_topic",
        }

    with staged.begin() as connection:
        owner_id = connection.execute(
            sa.text(
                "INSERT INTO owner (id, account_id, created_at) VALUES "
                "(gen_random_uuid(), :a, now()) RETURNING id"
            ),
            {"a": insert_account(connection, "+8801711000510")},
        ).scalar_one()
        connection.execute(
            sa.text(
                "INSERT INTO owner_listing (owner_id, status, public_name) "
                "VALUES (:o, 'draft', 'Rahim')"
            ),
            {"o": owner_id},
        )
    for cells in ((4749, None), (3000, 18000), (4749, 20000)):
        with pytest.raises(IntegrityError), staged.begin() as connection:
            connection.execute(
                sa.text(
                    "UPDATE owner_listing SET place_lat_cell = :a, "
                    "place_lng_cell = :b WHERE owner_id = :o"
                ),
                {"a": cells[0], "b": cells[1], "o": owner_id},
            )
    with pytest.raises(IntegrityError), staged.begin() as connection:
        family = insert_account(connection, "+8801711000511")
        connection.execute(
            sa.text(
                "INSERT INTO listing_enquiry (owner_id, enquirer_account_id, "
                "student_name, class_level, share_contact, seat_notice_at) "
                "VALUES (:o, :a, 'Nadia', 'class_8', true, now())"
            ),
            {"o": owner_id, "a": family},
        )

    command.downgrade(_alembic_config(url), "0050")

    with staged.connect() as connection:
        assert not {"place_lat_cell", "place_lng_cell"} & _columns(
            connection, "owner_listing"
        )
        assert "show_topic" not in _columns(connection, "batch_listing")
        assert "seat_notice_at" not in _columns(connection, "listing_enquiry")
        assert _views(connection) == set()
