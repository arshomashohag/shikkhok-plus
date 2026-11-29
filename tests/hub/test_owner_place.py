"""An owner's place [0051]: snapped to a grid cell before it is stored.

What is asserted:

* the point given is never stored -- only the cell, whose centre is what
  the owner's screen and every public surface see;
* snapping is integer rounding, half up, the same everywhere;
* a place outside Bangladesh, or not two numbers, is refused and changes
  nothing; an empty string removes the place;
* the cell centre reaches the public view as the cell's centre, and only
  for a published owner.
"""

from __future__ import annotations

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.errors import ValidationError
from app.hub.listings.place import cell_text, snap
from tests.conftest import bearer
from tests.hub.support import solo_lens


@pytest.mark.parametrize(
    ("given", "cell"),
    [
        ("23.746123, 90.374911", (4749, 18075)),
        ("23.7475,90.3725", (4750, 18075)),
        ("23.74749,90.37249", (4749, 18074)),
        ("23,90", (4600, 18000)),
        (" 24.000 , 91.000 ", (4800, 18200)),
    ],
)
def test_a_place_snaps_to_its_cell_half_up(given: str, cell: tuple[int, int]) -> None:
    """Millionths of a degree, rounded half up to the 0.005-degree cell."""
    assert snap(given) == cell


@pytest.mark.parametrize(
    "given", ["51.5,-0.12", "23.7", "here", "23.7,90.3,1", "-23.7,90.3", "20.4,90.0"]
)
def test_a_place_outside_bangladesh_or_unreadable_is_refused(given: str) -> None:
    """Not two numbers, or a cell outside the bounds, is refused."""
    with pytest.raises(ValidationError) as refused:
        snap(given)
    assert refused.value.code == "HUB_PLACE_INVALID"


def test_cell_text_is_the_centre_to_three_decimals() -> None:
    """The owner sees the cell's centre back, never what they typed."""
    assert cell_text(4749, 18075) == "23.745,90.375"
    assert cell_text(4600, 18000) == "23.000,90.000"


def test_the_owner_sets_clears_and_cannot_break_a_place(
    api_client: TestClient, owner_session: Session
) -> None:
    """The response shows the cell centre; the table holds only the cell."""
    lens = solo_lens(owner_session)
    headers = bearer(owner_session, lens.account_id)

    stored = api_client.put(
        "/v1/hub/listing", json={"place": "23.746123, 90.374911"}, headers=headers
    )
    assert stored.status_code == 200, stored.text
    assert stored.json()["place"] == "23.745,90.375"
    row = owner_session.execute(
        sa.text(
            "SELECT place_lat_cell, place_lng_cell FROM owner_listing "
            "WHERE owner_id = :o"
        ),
        {"o": lens.owner_id},
    ).one()
    assert tuple(row) == (4749, 18075)

    refused = api_client.put(
        "/v1/hub/listing", json={"place": "51.5,0.12"}, headers=headers
    )
    assert refused.status_code == 400, refused.text
    assert refused.json()["error"]["code"] == "HUB_PLACE_INVALID"
    assert refused.json()["error"]["message_key"] == "hub.place_invalid"
    unchanged = api_client.get("/v1/hub/listing", headers=headers).json()
    assert unchanged["place"] == "23.745,90.375"

    # An edit that omits the place leaves it alone; an empty one removes it.
    other = api_client.put(
        "/v1/hub/listing", json={"headline_en": "Maths"}, headers=headers
    )
    assert other.json()["place"] == "23.745,90.375"
    cleared = api_client.put("/v1/hub/listing", json={"place": ""}, headers=headers)
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["place"] is None


def test_the_public_view_shows_only_a_published_owners_cell_centre(
    api_client: TestClient, owner_session: Session
) -> None:
    """Draft: no row. Published: the cell centre, in degrees."""
    lens = solo_lens(owner_session)
    owner_session.execute(
        sa.text(
            "INSERT INTO owner_listing (owner_id, slug, status, public_name, "
            "place_lat_cell, place_lng_cell) VALUES (:o, 'placed', 'draft', "
            "'Rahim', 4749, 18075)"
        ),
        {"o": lens.owner_id},
    )
    owner_session.commit()

    def rows() -> list[tuple[float, float]]:
        return [
            (row.lat, row.lng)
            for row in owner_session.execute(
                sa.text("SELECT lat, lng FROM hub_public_owner_place")
            )
        ]

    assert rows() == []
    owner_session.execute(
        sa.text(
            "UPDATE owner_listing SET status = 'published', published_at = now() "
            "WHERE owner_id = :o"
        ),
        {"o": lens.owner_id},
    )
    owner_session.commit()
    assert rows() == [(4749 / 200, 18075 / 200)]
