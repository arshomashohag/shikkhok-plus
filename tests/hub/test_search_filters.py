"""The search's batch filters, batch results and orders [Task 9], and distance [0051].

Rows are arranged as the table owner; the search is handed the application
role's session and drops to the hub reader itself, as in
``tests/hub/test_public_queries.py``, whose arranging helpers these reuse.

What is asserted:

* ``day`` and ``time`` match one weekly class on one of the days that
  starts in the window, and a batch whose times are hidden never matches;
* ``fee`` keeps batches whose shown fee is at most the limit, and a batch
  whose fee is hidden never matches;
* every batch filter must hold for one and the same batch;
* ``show=batches`` returns batches, each with its owner;
* ``sort=fee`` and ``sort=nearest`` order as stated, and ``nearest`` and
  ``km`` need a place;
* a value outside its vocabulary is ignored and never echoed;
* the visitor's place is read as two decimals inside Bangladesh, and a
  distance comes only from an owner who gave a place.
"""

from __future__ import annotations

import json
import uuid
from typing import Any

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.hub.public import queries, render
from app.hub.public.settings import HUB_MAP_ENV
from app.hub.public.views import HubSearchPage
from tests.hub.test_public_queries import (
    _batch_listing,
    _extra_batch,
    _tutor,
)
from tests.hub.test_public_routes import _client, _parse

#: Dhanmondi, roughly, and a point about 6.5 km north of it (Mirpur).
DHANMONDI = (4750, 18075)
MIRPUR = (4762, 18072)


def _slots(session: Session, batch_id: uuid.UUID, *slots: tuple[int, str]) -> None:
    """Give a batch weekly classes, each an hour and a half.

    :param session: An arranging session
    :param batch_id: The batch
    :param slots: ``(weekday, start)``, Monday as 0, start as ``HH:MM``
    :return: None
    """
    for weekday, start in slots:
        session.execute(
            sa.text(
                "INSERT INTO schedule_slot (id, batch_id, weekday, start_time, "
                "end_time) VALUES (gen_random_uuid(), :b, :w, CAST(:s AS time), "
                "CAST(:s AS time) + interval '90 minutes')"
            ),
            {"b": batch_id, "w": weekday, "s": start},
        )
    session.commit()


def _place(session: Session, owner_id: uuid.UUID, cell: tuple[int, int]) -> None:
    """Give an owner a place, as a grid cell.

    :param session: An arranging session
    :param owner_id: The owner
    :param cell: ``(lat_cell, lng_cell)``
    :return: None
    """
    session.execute(
        sa.text(
            "UPDATE owner_listing SET place_lat_cell = :a, place_lng_cell = :b "
            "WHERE owner_id = :o"
        ),
        {"a": cell[0], "b": cell[1], "o": owner_id},
    )
    session.commit()


def _page(session: Session, **kwargs: Any) -> HubSearchPage:
    """Search with every filter defaulted off.

    :param session: The application role's session
    :param kwargs: Overrides for the search arguments
    :return: The page
    """
    arguments: dict[str, Any] = {
        "locale": "en",
        "q": None,
        "district": None,
        "upazila": None,
        "subject": None,
        "level": None,
        "page": 1,
    }
    arguments.update(kwargs)
    page = queries.search(session, **arguments)
    session.rollback()
    return page


def _owners(session: Session, **kwargs: Any) -> list[str]:
    """Search owners and return their slugs, in order.

    :param session: The application role's session
    :param kwargs: Overrides for the search arguments
    :return: The slugs
    """
    return [card.slug for card in _page(session, **kwargs).results]


@pytest.fixture
def three_tutors(owner_session: Session) -> dict[str, tuple[uuid.UUID, uuid.UUID]]:
    """Arrange three tutors with different classes and fees.

    * ``evening`` -- Sat and Mon 18:00, fee 1500 shown;
    * ``morning`` -- Sun 08:00, fee 1500 shown, plus a second batch
      Tue 15:00 whose fee 900 is shown;
    * ``hidden`` -- Sat 18:00 but times and fee hidden.

    :param owner_session: An arranging session
    :return: ``(owner_id, batch_id)`` by tutor
    """
    arranged: dict[str, tuple[uuid.UUID, uuid.UUID]] = {}
    evening = _tutor(owner_session, "evening")
    _batch_listing(owner_session, evening[1], evening[0])
    _slots(owner_session, evening[1], (5, "18:00"), (0, "18:00"))
    arranged["evening"] = evening

    morning = _tutor(owner_session, "morning")
    _batch_listing(owner_session, morning[1], morning[0])
    _slots(owner_session, morning[1], (6, "08:00"))
    second = _extra_batch(owner_session, morning[0])
    _batch_listing(
        owner_session, second, morning[0], slug="afternoon", title="Afternoon"
    )
    _slots(owner_session, second, (1, "15:00"))
    arranged["morning"] = morning

    hidden = _tutor(owner_session, "hidden")
    _batch_listing(
        owner_session, hidden[1], hidden[0], show_fee=False, show_schedule=False
    )
    _slots(owner_session, hidden[1], (5, "18:00"))
    arranged["hidden"] = hidden
    return arranged


@pytest.mark.usefixtures("three_tutors")
def test_day_and_time_match_one_shown_class(restricted_session: Session) -> None:
    """Any chosen day, a start in the window; hidden times never match."""
    assert set(_owners(restricted_session, days=["sat"])) == {"evening"}
    assert set(_owners(restricted_session, days=["sat,sun"])) == {"evening", "morning"}
    assert set(_owners(restricted_session, days=["sun", "tue"])) == {"morning"}
    assert set(_owners(restricted_session, time="evening")) == {"evening"}
    assert set(_owners(restricted_session, time="afternoon")) == {"morning"}
    assert set(_owners(restricted_session, time="MORNING")) == {"morning"}
    # One class must meet both: Sunday is a morning class, not an evening.
    assert _owners(restricted_session, days=["sun"], time="evening") == []
    assert set(_owners(restricted_session, days=["sat"], time="evening")) == {"evening"}


@pytest.mark.usefixtures("three_tutors")
def test_fee_keeps_shown_fees_at_most_the_limit(restricted_session: Session) -> None:
    """1000 keeps only the 900 batch; a hidden fee never matches."""
    assert set(_owners(restricted_session, fee="1000")) == {"morning"}
    assert set(_owners(restricted_session, fee="1500")) == {"evening", "morning"}
    # The 900 batch is the afternoon class: one batch must meet both.
    assert _owners(restricted_session, fee="1000", time="morning") == []
    assert set(_owners(restricted_session, fee="1000", time="afternoon")) == {"morning"}


@pytest.mark.usefixtures("three_tutors")
def test_values_outside_the_vocabulary_are_ignored(
    restricted_session: Session,
) -> None:
    """An unknown day, time, fee or show reads as no filter and is not echoed."""
    page = _page(
        restricted_session, days=["someday"], time="noon", fee="1234", show="all"
    )
    assert page.filters.days == ()
    assert page.filters.time is None
    assert page.filters.fee is None
    assert page.show == "teachers"
    assert {card.slug for card in page.results} == {"evening", "morning", "hidden"}


def test_batches_are_shown_with_their_owner(
    restricted_session: Session,
    three_tutors: dict[str, tuple[uuid.UUID, uuid.UUID]],
) -> None:
    """``show=batches`` lists batches that meet the filters, each with its owner."""
    page = _page(restricted_session, show="batches", fee="1500")
    assert page.show == "batches"
    assert page.results == []
    found = {(r.owner.slug, r.batch.slug) for r in page.batch_results}
    assert found == {
        ("evening", "class-9-maths"),
        ("morning", "class-9-maths"),
        ("morning", "afternoon"),
    }
    assert page.total == 3

    cheapest = _page(restricted_session, show="batches", sort="fee")
    fees = [r.batch.fee_display for r in cheapest.batch_results]
    assert fees[0] == "BDT 900"
    assert fees[-1] is None
    assert cheapest.batch_results[-1].owner.report_id == three_tutors["hidden"][0]


def test_distance_needs_a_place_on_both_sides(
    owner_session: Session,
    restricted_session: Session,
    three_tutors: dict[str, tuple[uuid.UUID, uuid.UUID]],
) -> None:
    """Nearest first, within km, and none without the visitor's place."""
    _place(owner_session, three_tutors["evening"][0], DHANMONDI)
    _place(owner_session, three_tutors["morning"][0], MIRPUR)
    here = "23.75,90.375"

    page = _page(restricted_session, near=here, sort="nearest")
    assert page.sort == "nearest"
    assert page.filters.near == "23.75,90.37"
    assert [card.slug for card in page.results] == ["evening", "morning", "hidden"]
    distances = [card.distance_half_km for card in page.results]
    assert distances[0] == 1
    # 0.06 degrees north and 0.01 west of the visitor: about 6.5 km.
    assert distances[1] == 13
    assert distances[2] is None

    within = _page(restricted_session, near=here, km="1")
    assert [card.slug for card in within.results] == ["evening"]
    assert within.filters.km == 1

    # No place: no distance, no "nearest", and km is not read.
    plain = _page(restricted_session, sort="nearest", km="1")
    assert plain.sort == "relevance"
    assert plain.filters.km is None
    assert {card.distance_half_km for card in plain.results} == {None}
    assert len(plain.results) == 3


@pytest.mark.parametrize(
    ("value", "echo"),
    [
        ("23.75,90.37", "23.75,90.37"),
        ("23.7,90.3", "23.70,90.30"),
        ("23,90", "23.00,90.00"),
        ("23.756789,90.379999", "23.75,90.37"),
        ("51.50,00.12", None),
        ("23.75", None),
        ("23.75,90.37,1", None),
        ("-23.75,90.37", None),
        ("২৩.৭৫,৯০.৩৭", None),
    ],
)
def test_near_is_two_decimals_inside_bangladesh(value: str, echo: str | None) -> None:
    """A place is cut, never rounded up, and must lie inside the bounds."""
    read = queries._near(value)
    assert (None if read is None else read[0]) == echo


def test_the_page_renders_batches_and_keeps_its_filters(
    api_client: TestClient,
    owner_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    three_tutors: dict[str, tuple[uuid.UUID, uuid.UUID]],
) -> None:
    """Batch cards link to their pages; the form and links keep the filters."""
    client = _client(api_client, monkeypatch)
    _place(owner_session, three_tutors["evening"][0], DHANMONDI)

    response = client.get(
        "/hub/en?show=batches&day=sat&day=mon&time=evening&near=23.75,90.37"
    )
    assert response.status_code == 200, response.text
    page = _parse(response.text)
    links = [a.get("href") for a in page.find("a")]
    assert "/hub/en/t/evening/class-9-maths" in links
    assert "/hub/en/t/morning/afternoon" not in links
    assert "about 0.5 km away" in response.text
    checked = {
        attrs.get("value")
        for attrs in page.find("input", type="checkbox", name="day")
        if "checked" in attrs
    }
    assert checked == {"sat", "mon"}
    assert page.find("input", type="hidden", name="near", value="23.75,90.37")
    assert page.find("option", value="nearest")
    # The canonical link writes the days once, joined, in week order.
    (canonical,) = page.find("link", rel="canonical")
    assert "day=mon%2Csat" in str(canonical["href"])
    assert "show=batches" in str(canonical["href"])


def test_the_map_draws_only_when_on_and_a_result_has_a_place(
    api_client: TestClient,
    owner_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    three_tutors: dict[str, tuple[uuid.UUID, uuid.UUID]],
) -> None:
    """Off by default; on, it pins grid-cell centres and loads its libraries."""
    client = _client(api_client, monkeypatch)
    _place(owner_session, three_tutors["evening"][0], DHANMONDI)
    path = "/hub/en?time=evening"

    off = _parse(client.get(path).text)
    assert off.find("div", id="hub-map") == []
    assert off.find("script", src=render.PMTILES_SCRIPT) == []

    monkeypatch.setenv(HUB_MAP_ENV, "on")
    body = client.get(path).text
    page = _parse(body)
    (container,) = page.find("div", id="hub-map")
    assert container["data-tiles"] == "/hub-map/bangladesh.pmtiles"
    assert container["data-library"] == render.MAPLIBRE_SCRIPT
    assert container["data-worker"] == render.MAPLIBRE_WORKER
    assert page.find("script", src=render.PMTILES_SCRIPT)
    assert page.find("link", rel="stylesheet", href=render.MAPLIBRE_STYLESHEET)
    (pins,) = [text for text in page.scripts if text]
    # One pin per grid cell, naming its results by their numbers in the
    # list (redesign v2), so the pin and the card say the same number.
    assert json.loads(pins) == [
        {
            "lat": "23.750",
            "lng": "90.375",
            "label": "Pin 1: Name of evening",
            "items": [
                {
                    "number": 1,
                    "name": "Name of evening",
                    "href": "/hub/en/t/evening",
                    "detail": "Dhaka",
                }
            ],
        }
    ]
    assert '<span class="result-no" aria-hidden="true">1</span>' in body

    # No result with a place: no map, and no map library.
    nothing = _parse(client.get("/hub/en?time=morning").text)
    assert nothing.find("div", id="hub-map") == []
    assert nothing.find("script", src=render.PMTILES_SCRIPT) == []


def test_a_batch_page_offers_other_batches_nearby(
    api_client: TestClient,
    owner_session: Session,
    restricted_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    three_tutors: dict[str, tuple[uuid.UUID, uuid.UUID]],
) -> None:
    """Same subject, other owners, nearest first; distance from this batch."""
    client = _client(api_client, monkeypatch)
    _place(owner_session, three_tutors["evening"][0], DHANMONDI)
    _place(owner_session, three_tutors["morning"][0], MIRPUR)

    page = queries.batch_page(restricted_session, "en", "evening", "class-9-maths")
    restricted_session.rollback()
    assert page is not None
    found = [(r.owner.slug, r.batch.slug) for r in page.nearby]
    # Morning's two batches are within 10 km; hidden has no place but
    # shares the district.
    assert found[:2] in (
        [("morning", "class-9-maths"), ("morning", "afternoon")],
        [("morning", "afternoon"), ("morning", "class-9-maths")],
    )
    assert ("evening", "class-9-maths") not in found
    assert len(found) == 3 and found[2][0] == "hidden"

    body = client.get("/hub/en/t/evening/class-9-maths").text
    assert "Other batches nearby" in body
    # 0.06 degrees north and 0.015 west of this owner's cell: about 7 km.
    assert "about 7 km from this batch" in body
    assert "/hub/en/t/morning/afternoon" in body
