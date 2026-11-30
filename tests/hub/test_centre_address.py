"""A centre's street address on the hub (owner decision, 2026-11-29).

A coaching centre may choose to show a street address on its public owner
and batch pages, beside a "Directions" link to the hub's own map. A solo
tutor never may: a tutor usually teaches from home, so the address would be
a home. That rule is structural -- ``0036``'s trigger refuses to store one
and ``hub_public_owner`` publishes the column only for an organisation --
and the editor's refusal is the friendly copy of it.

What is asserted:

* a centre's address appears on both of its public pages, in both locales,
  with the Directions link only while the owner has a place and the map is
  on;
* a tutor's address is refused by the API, by the table itself, and could
  not appear even if a row held one;
* clearing the address, with an empty or a blank value, removes it from
  both pages;
* the address is folded to one line before it is scanned or stored;
* ``hub_public_owner`` publishes exactly the columns it did before: this
  decision added no column to any view.
"""

from __future__ import annotations

import re
import uuid
from typing import Final

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.errors import ValidationError
from app.hub.listings import owner
from app.hub.listings.owner import OwnerListingUpdate
from app.hub.public.queries import DISTANCES_KM
from app.hub.public.render import _DIRECTIONS_KM
from app.hub.public.settings import HUB_MAP_ENV
from tests.batches.conftest import make_teacher
from tests.conftest import bearer
from tests.hub.support import areas, centre_lens, centre_with_manager, solo_lens

#: The address the owner decision gives as its example.
ADDRESS: Final[str] = "House 12, Road 7, Mirpur 10, Dhaka"

#: ``hub_public_owner``'s columns as ``0040`` created them. Pinned, so a
#: later change that publishes one more owner column fails here first.
OWNER_VIEW_COLUMNS: Final[tuple[str, ...]] = (
    "slug",
    "public_name",
    "public_name_latin",
    "kind",
    "headline_en",
    "headline_bn",
    "bio_en",
    "bio_bn",
    "qualifications",
    "teaching_mode",
    "district_code",
    "upazila_code",
    "street_address",
    "public_contact_phone",
    "runs_classes",
    "published_at",
    "search_text",
    "owner_id",
)


def _publish(
    session: Session,
    owner_id: uuid.UUID,
    batch_id: uuid.UUID,
    *,
    slug: str,
    street_address: str | None,
    place: tuple[int, int] | None = (4749, 18075),
) -> None:
    """Publish an owner listing and one batch listing, as the table owner.

    :param session: An arranging session
    :param owner_id: The owner
    :param batch_id: One of the owner's batches
    :param slug: The owner's slug
    :param street_address: The street address, or None
    :param place: The grid cell, or None for no place
    :return: None
    """
    district, upazila, _ = areas(session)
    session.execute(
        sa.text(
            "INSERT INTO owner_listing (owner_id, slug, status, public_name, "
            "headline_en, bio_en, district_code, upazila_code, street_address, "
            "place_lat_cell, place_lng_cell, published_at) VALUES (:o, :slug, "
            "'published', 'Udoy Coaching', 'SSC science', 'Since 2015', :d, :u, "
            ":street, :lat, :lng, now())"
        ),
        {
            "o": owner_id,
            "slug": slug,
            "d": district,
            "u": upazila,
            "street": street_address,
            "lat": None if place is None else place[0],
            "lng": None if place is None else place[1],
        },
    )
    session.execute(
        sa.text(
            "INSERT INTO batch_listing (batch_id, owner_id, slug, status, "
            "public_title, class_levels, subject_tags, show_fee, show_schedule, "
            "published_at) VALUES (:b, :o, 'class-9', 'published', 'Class 9', "
            "ARRAY['class_9']::varchar[], ARRAY['maths']::varchar[], false, "
            "false, now())"
        ),
        {"b": batch_id, "o": owner_id},
    )
    session.commit()


def _pages(client: TestClient, slug: str, locale: str = "en") -> list[str]:
    """Fetch an owner's page and its batch's page.

    :param client: The test client
    :param slug: The owner's slug
    :param locale: The pages' locale
    :return: The two bodies, owner page first
    """
    bodies = []
    for path in (f"/hub/{locale}/t/{slug}", f"/hub/{locale}/t/{slug}/class-9"):
        response = client.get(path)
        assert response.status_code == 200, (path, response.text)
        bodies.append(response.text)
    return bodies


def test_a_centre_address_shows_on_its_owner_and_batch_pages(
    api_client: TestClient, owner_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Both pages, both locales, with the Directions link to the hub map."""
    monkeypatch.setenv(HUB_MAP_ENV, "on")
    centre = centre_with_manager(owner_session)
    _publish(
        owner_session,
        centre.owner_id,
        centre.batch_id,
        slug="udoy",
        street_address=ADDRESS,
    )

    for locale, word in (("en", "Directions"), ("bn", "কীভাবে যাবেন")):
        for body in _pages(api_client, "udoy", locale):
            assert ADDRESS in body
            # The v2 link carries a pin icon before its word.
            assert re.search(
                f'<a class="dirlink" href="/hub/{locale}\\?near=23.745%2C90.375'
                f'&amp;km=2&amp;sort=nearest">.*?<span>{word}</span></a>',
                body,
                re.S,
            )


def test_no_directions_without_a_place_or_with_the_map_off(
    api_client: TestClient, owner_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The address still shows; the link needs both the place and the map."""
    centre = centre_with_manager(owner_session)
    _publish(
        owner_session,
        centre.owner_id,
        centre.batch_id,
        slug="udoy",
        street_address=ADDRESS,
        place=None,
    )
    monkeypatch.setenv(HUB_MAP_ENV, "on")
    for body in _pages(api_client, "udoy"):
        assert ADDRESS in body
        assert "Directions" not in body

    owner_session.execute(
        sa.text(
            "UPDATE owner_listing SET place_lat_cell = 4749, place_lng_cell = 18075 "
            "WHERE owner_id = :o"
        ),
        {"o": centre.owner_id},
    )
    owner_session.commit()
    monkeypatch.setenv(HUB_MAP_ENV, "off")
    for body in _pages(api_client, "udoy"):
        assert ADDRESS in body
        assert "Directions" not in body


def test_the_directions_radius_is_a_search_choice() -> None:
    """A ``km`` outside the search's choices would be ignored by the search."""
    assert _DIRECTIONS_KM in DISTANCES_KM


def test_a_tutor_cannot_set_an_address_and_none_appears(
    api_client: TestClient, owner_session: Session
) -> None:
    """Refused by the API and by the table; absent from both public pages."""
    teacher = make_teacher(owner_session)
    headers = bearer(owner_session, teacher.account_id)

    refused = api_client.put(
        "/v1/hub/listing", json={"street_address": ADDRESS}, headers=headers
    )
    assert refused.status_code == 400, refused.text
    assert refused.json()["error"]["code"] == "HUB_ADDRESS_CENTRE_ONLY"
    assert (
        api_client.get("/v1/hub/listing", headers=headers).json()["street_address"]
        is None
    )

    # Whatever writes the row, the table refuses a tutor's address.
    teacher = make_teacher(owner_session)
    with pytest.raises(IntegrityError):
        _publish(
            owner_session,
            teacher.owner_id,
            teacher.batch_id,
            slug="rahim",
            street_address=ADDRESS,
        )
    owner_session.rollback()

    _publish(
        owner_session,
        teacher.owner_id,
        teacher.batch_id,
        slug="rahim",
        street_address=None,
    )
    for body in _pages(api_client, "rahim"):
        assert ADDRESS not in body
        assert "<dt>Address</dt>" not in body


def test_removing_the_address_removes_it_from_both_pages(
    api_client: TestClient,
    owner_session: Session,
    restricted_session: Session,
) -> None:
    """An empty or a blank value clears it, and the pages follow."""
    lens = centre_lens(owner_session)
    batch_id = owner_session.execute(
        sa.text("SELECT id FROM batch WHERE owner_id = :o"), {"o": lens.owner_id}
    ).scalar_one()
    _publish(
        owner_session, lens.owner_id, batch_id, slug="udoy", street_address=ADDRESS
    )
    assert all(ADDRESS in body for body in _pages(api_client, "udoy"))

    for cleared in ("", "   \n "):
        owner.update(
            restricted_session, lens, OwnerListingUpdate(street_address=ADDRESS)
        )
        listing = owner.update(
            restricted_session, lens, OwnerListingUpdate(street_address=cleared)
        )
        assert listing.street_address is None
        for body in _pages(api_client, "udoy"):
            assert ADDRESS not in body
            assert "<dt>Address</dt>" not in body


def test_the_address_is_folded_to_one_line_and_scanned(
    owner_session: Session, restricted_session: Session
) -> None:
    """Spaces and line breaks fold before the phone scan and the store."""
    lens = centre_lens(owner_session)
    owner.get_or_draft(restricted_session, lens)

    kept = owner.update(
        restricted_session,
        lens,
        OwnerListingUpdate(street_address="  House 12,\n  Road 7,\tMirpur 10  "),
    )
    assert kept.street_address == "House 12, Road 7, Mirpur 10"

    with pytest.raises(ValidationError) as refused:
        owner.update(
            restricted_session,
            lens,
            OwnerListingUpdate(street_address="House 12, call 01711 234567"),
        )
    assert refused.value.code == "HUB_TEXT_CONTAINS_CONTACT"


def test_a_blank_address_from_a_tutor_is_a_removal_not_a_refusal(
    owner_session: Session, restricted_session: Session
) -> None:
    """A tutor's editor may send the field blank; there is nothing to refuse."""
    lens = solo_lens(owner_session)
    owner.get_or_draft(restricted_session, lens)

    listing = owner.update(
        restricted_session, lens, OwnerListingUpdate(street_address="  ")
    )
    assert listing.street_address is None


def test_the_owner_view_publishes_no_new_column(owner_session: Session) -> None:
    """The decision shows an existing column on one more page, and adds none."""
    columns = tuple(
        owner_session.execute(
            sa.text(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_name = 'hub_public_owner' ORDER BY ordinal_position"
            )
        ).scalars()
    )
    assert columns == OWNER_VIEW_COLUMNS
