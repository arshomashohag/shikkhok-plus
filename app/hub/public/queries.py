"""The public hub's read service: search, owner page, batch page, sitemap.

The only code that reads the public views. Each function drops to the hub
reader before its first statement, so a query here that named any other
relation would fail on a missing grant rather than return a row; and each
reads only ``hub_public_owner``, ``hub_public_batch``,
``hub_public_teacher_name``, ``hub_public_area`` and ``hub_public_media``,
and -- through :mod:`app.hub.public.ratings`, only while reviews are on --
``hub_public_rating`` and ``hub_public_review``; and, only while join
requests are on, ``hub_public_enquirable``.

**The "Ask to join" link** [H5 Task 6] is offered on an owner page when
join requests are switched on and the owner is in ``hub_public_enquirable``,
and on a batch page when, besides, the batch's admissions are not
``closed``. While the switch is off no query here reads that view.

**Sort by rating** (Call 11) orders by the owner's Bayesian score over its
qualifying batches, then by the relevance order. While reviews are off a
``sort`` is ignored: the search reads no rating view and the page offers no
choice.

The views already apply every visibility rule -- the owner published, the
batch listing published, the batch active, a photo approved -- so nothing
here repeats them and nothing here can loosen them.

**Photos.** The owner page shows the owner's own photos only, those with
no batch; a batch's photos are on that batch's page alone, which is why a
hold on a batch photo invalidates only the batch page [Task 6].

The fee crosses from the database as text and becomes a ``Money`` through
the money module's own constructor, so no decimal is handled here.
"""

from __future__ import annotations

import functools
import math
import re
import uuid
from collections.abc import Iterable, Mapping, Sequence
from typing import Any, Final, Literal

import sqlalchemy as sa
from sqlalchemy.orm import Session

from app.accounts.phone import contains_phone
from app.hub.public.db import as_hub_reader
from app.hub.public.images import hub_image, image_alt, public_path
from app.hub.public.messages import LOCALES, Locale, t
from app.hub.public.normalise import query_terms
from app.hub.public.ratings import (
    BATCH_SCORE_MILLI,
    SCORE_MILLI,
    batch_ratings,
    batch_reviews,
    owner_ratings,
)
from app.hub.public.settings import enquiries_enabled, reviews_enabled, site_url
from app.hub.public.views import (
    AreaNames,
    AreaOption,
    CityAreas,
    HubBatchCard,
    HubBatchPage,
    HubBatchResult,
    HubImage,
    HubOwnerCard,
    HubOwnerPage,
    HubSearchFilters,
    HubSearchPage,
    HubSitemap,
    PublicPlace,
    PublicSeats,
    PublicSlot,
    PublicTopic,
    RatingSummary,
    SitemapAlternate,
    SitemapUrl,
)
from app.money import Money

__all__ = [
    "AREA_CODE",
    "CLASS_LEVELS",
    "DISTANCES_KM",
    "FEE_LIMITS",
    "MAX_SUBJECT_LENGTH",
    "PAGE_SIZE",
    "TIMES_OF_DAY",
    "WEEKDAYS",
    "batch_page",
    "in_week_order",
    "owner_page",
    "search",
    "sitemap",
]

#: Search results per page.
PAGE_SIZE: Final[int] = 20

#: The class levels the ``level`` filter accepts: the vocabulary the
#: listing editor validates ``class_levels`` against. Restated, because the
#: public import gate forbids ``app.db.models`` where the original lives;
#: ``tests/hub/test_public_queries.py`` asserts the two are equal.
CLASS_LEVELS: Final[tuple[str, ...]] = (
    *(f"class_{n}" for n in range(1, 13)),
    "ssc",
    "hsc",
    "admission",
    "o_level",
    "a_level",
    "other",
)

#: An area code's shape: two capitals and two to ten digits. A division or
#: district (``BD3026``), an upazila or city corporation (``BD30262500``),
#: a metropolitan thana (``MT3026250003``). A district or upazila filter is
#: uppercased and must match in full, so a value that is not a code never
#: reaches the query or the page's echo; ``tests/hub/test_public_queries.py``
#: holds it against every seeded code.
AREA_CODE: Final[re.Pattern[str]] = re.compile(r"[A-Z]{2}[0-9]{2,10}")

#: The longest subject a filter reads: the listing editor's tag limit, so
#: a longer one could match no tag and is ignored rather than echoed.
MAX_SUBJECT_LENGTH: Final[int] = 40

#: ``PublicSlot.weekday`` for Saturday, where the Bangladeshi week starts.
_SATURDAY: Final = 5

#: The ``day`` filter's keys, Monday first as ``PublicSlot.weekday`` counts.
WEEKDAYS: Final[tuple[str, ...]] = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")

#: The ``time`` filter's values: a class starting before 12:00, from 12:00
#: to before 17:00, and from 17:00.
TIMES_OF_DAY: Final[tuple[str, ...]] = ("morning", "afternoon", "evening")

#: The ``fee`` filter's choices: the highest monthly fee, in whole taka.
FEE_LIMITS: Final[tuple[int, ...]] = (500, 1000, 1500, 2000, 3000, 5000)

#: The ``km`` filter's choices: how far from the visitor's place to look.
DISTANCES_KM: Final[tuple[int, ...]] = (1, 2, 3, 5, 10)

#: ``near``: two numbers with up to six decimals, comma-separated.
_NEAR: Final[re.Pattern[str]] = re.compile(
    r"(?P<lat>[0-9]{2})(?:\.(?P<lat_dec>[0-9]{0,6}))?,"
    r"(?P<lng>[0-9]{2})(?:\.(?P<lng_dec>[0-9]{0,6}))?"
)

#: Bangladesh's bounds for ``near``, in hundredths of a degree.
_NEAR_LAT: Final[tuple[int, int]] = (2050, 2670)
_NEAR_LNG: Final[tuple[int, int]] = (8800, 9270)

#: An owner page's columns, with the owner's district and finer area.
_OWNER_SELECT: Final[str] = (
    "SELECT o.owner_id, o.slug, o.public_name, o.kind::text AS kind, "
    "o.runs_classes, o.headline_en, o.headline_bn, o.bio_en, o.bio_bn, "
    "o.qualifications, CAST(o.teaching_mode AS text[]) AS teaching_mode, "
    "o.street_address, o.public_contact_phone, o.district_code, o.upazila_code, "
    "d.name_en AS district_en, d.name_bn AS district_bn, "
    "u.name_en AS area_en, u.name_bn AS area_bn, "
    "to_char(pl.lat, 'FM90.000') AS place_lat, "
    "to_char(pl.lng, 'FM990.000') AS place_lng "
    "FROM hub_public_owner o "
    "LEFT JOIN hub_public_area d ON d.code = o.district_code "
    "LEFT JOIN hub_public_area u ON u.code = o.upazila_code "
    "LEFT JOIN hub_public_owner_place pl ON pl.owner_id = o.owner_id"
)

#: The batch card's columns. The fee is read as text so it reaches
#: ``Money`` without passing through a decimal outside the money module.
#: The seats come from their own view, which has a row only where the
#: owner chose to show them [0048].
_BATCH_SELECT: Final[str] = (
    "SELECT b.batch_id, b.owner_slug, b.slug, b.public_title, "
    "b.subject_tags, b.class_levels, b.curriculum, b.mode::text AS mode, "
    "b.admissions::text AS admissions, b.fee::text AS fee, b.schedule, "
    "b.description_en, b.description_bn, b.syllabus_en, b.syllabus_bn, "
    "s.seat_capacity, s.seats_free, s.seats_updated_on "
    "FROM hub_public_batch b "
    "LEFT JOIN hub_public_batch_seats s ON s.batch_id = b.batch_id"
)

#: A gallery's approved photos, in the owner's order. ``:batch`` is NULL
#: for the owner's own gallery, which ``IS NOT DISTINCT FROM`` matches to
#: the owner-level rows only.
_MEDIA: Final[str] = (
    "SELECT media_id, public_key, width, height, widths, alt_en, alt_bn "
    "FROM hub_public_media WHERE owner_slug = :owner "
    "AND batch_slug IS NOT DISTINCT FROM CAST(:batch AS text) "
    "ORDER BY position, media_id"
)

#: Every district, for the search form's district choice.
_DISTRICTS: Final[str] = (
    "SELECT code, name_en, name_bn FROM hub_public_area WHERE kind = 'district'"
)

#: A district's upazilas and city corporations, and each city corporation's
#: metropolitan thanas, for the search form's area choice.
_DISTRICT_AREAS: Final[str] = """
SELECT a.code, a.kind::text AS kind, a.parent_code, a.name_en, a.name_bn
FROM hub_public_area a
WHERE (a.parent_code = :district AND a.kind IN ('upazila', 'city_corporation'))
   OR (a.kind = 'metro_thana' AND a.parent_code IN (
        SELECT c.code FROM hub_public_area c
        WHERE c.parent_code = :district AND c.kind = 'city_corporation'))
"""

#: Past this page number a search is past the end without asking, so the
#: offset stays far inside ``bigint`` whatever page a URL names.
MAX_PAGE: Final[int] = 1_000_000

#: The search's parameters, one row every part of a statement reads. A
#: NULL or empty filter is off. ``near_lat`` and ``near_lng`` arrive as
#: integer hundredths of a degree, so the visitor's place never passes
#: through floating point outside SQL; ``batch_filtered`` says whether any
#: filter that a batch must meet is on.
_Q: Final[str] = """
q AS (
    SELECT CAST(:terms AS text[]) AS terms,
           CAST(:district AS text) AS district,
           CAST(:upazila AS text) AS upazila,
           CAST(:subject AS text) AS subject,
           CAST(:level AS varchar) AS level,
           CAST(:days AS int[]) AS days,
           CAST(:time AS text) AS time,
           CAST(CAST(:fee AS text) AS numeric) AS fee,
           CAST(:near_lat AS int)::float8 / 100 AS near_lat,
           CAST(:near_lng AS int)::float8 / 100 AS near_lng,
           CAST(:km AS int) AS km,
           (CAST(:subject AS text) IS NOT NULL OR CAST(:level AS varchar) IS NOT NULL
            OR cardinality(CAST(:days AS int[])) > 0 OR CAST(:time AS text) IS NOT NULL
            OR CAST(:fee AS text) IS NOT NULL) AS batch_filtered
)"""

#: Whether one batch ``b`` meets every batch filter of ``q`` [Task 9]: the
#: subject (any case) and the level; a fee at most ``q.fee``, so a batch
#: whose fee is not shown never meets a fee filter; and one weekly class
#: on one of ``q.days`` that starts in ``q.time`` -- before 12:00, from
#: 12:00 to before 17:00, or from 17:00 -- so a batch whose times are not
#: shown never meets a day or time filter. A time is ``HH:MM``, so text
#: order is time order.
_BATCH_MATCH: Final[str] = """(
    (q.subject IS NULL OR EXISTS (
        SELECT 1 FROM unnest(b.subject_tags) AS tag
        WHERE lower(tag) = lower(q.subject)
    ))
    AND (q.level IS NULL OR q.level = ANY(b.class_levels))
    AND (q.fee IS NULL OR (b.fee IS NOT NULL AND b.fee <= q.fee))
    AND ((cardinality(q.days) = 0 AND q.time IS NULL) OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(coalesce(b.schedule, '[]'::jsonb)) AS slot
        WHERE (cardinality(q.days) = 0 OR (slot->>'weekday')::int = ANY(q.days))
          AND (q.time IS NULL
               OR (q.time = 'morning' AND slot->>'start' < '12:00')
               OR (q.time = 'afternoon' AND slot->>'start' >= '12:00'
                   AND slot->>'start' < '17:00')
               OR (q.time = 'evening' AND slot->>'start' >= '17:00'))
    ))
)"""

#: Whether one term matches the owner ``o``'s area names [R12]: its
#: district, its upazila, city corporation or metropolitan thana, and a
#: thana's city corporation, each in English and Bangla and normalised as
#: the listing text is.
_AREA_MATCH: Final[str] = """EXISTS (
    SELECT 1 FROM hub_public_area a
    WHERE a.code IN (
        o.district_code,
        o.upazila_code,
        (SELECT t.parent_code FROM hub_public_area t
         WHERE t.code = o.upazila_code AND t.kind = 'metro_thana')
    )
    AND to_tsvector(
        'simple', hub_search_norm(a.name_en || ' ' || a.name_bn)
    ) @@ to_tsquery('simple', term || ':*')
)"""

#: The owner ``o``'s district and finer-area filters.
_AREA_FILTER: Final[str] = """
    (q.district IS NULL OR o.district_code = q.district)
    AND (
        q.upazila IS NULL OR o.upazila_code = q.upazila
        OR o.upazila_code IN (
            SELECT a.code FROM hub_public_area a
            WHERE a.parent_code = q.upazila AND a.kind = 'metro_thana'
        )
    )"""

#: How far the owner ``o``'s place is from the visitor's, in half
#: kilometres, at least 1 [0051]: the haversine distance between the
#: owner's grid-cell centre and the visitor's rounded place, on a 6371 km
#: sphere. NULL while the visitor gave no place or the owner has none.
#: A LATERAL join, so a filter can read it.
_DISTANCE: Final[str] = """
LEFT JOIN LATERAL (
    SELECT greatest(1, round(4 * 6371 * asin(sqrt(
        power(sin(radians(p.lat - q.near_lat) / 2), 2)
        + cos(radians(q.near_lat)) * cos(radians(p.lat))
          * power(sin(radians(p.lng - q.near_lng) / 2), 2)
    ))))::int AS distance_half_km
    FROM hub_public_owner_place p
    WHERE p.owner_id = o.owner_id AND q.near_lat IS NOT NULL
) AS dist ON true"""

#: Within ``q.km`` of the visitor; off without a place or a distance.
_WITHIN: Final[str] = """
    (q.km IS NULL OR q.near_lat IS NULL
     OR dist.distance_half_km <= 2 * q.km)"""

#: The owner search [Task 9], as one static statement once ``/*score*/``
#: and ``/*order*/`` are replaced by constants below. ``:terms`` is the
#: normalised term list; each term holds only letters, marks and digits
#: (:func:`app.hub.public.normalise.query_terms`), so ``term || ':*'`` is a
#: prefix query that cannot carry query syntax. Every term must match the
#: owner's text, any of its batches' text, or one of its area names; an
#: area match adds nothing to the rank. With any batch filter on, one and
#: the same batch must meet them all. Returns one row even past the end:
#: the total, and NULL owner columns.
_SEARCH: Final[str] = "".join(
    (
        "WITH ",
        _Q,
        """, ranked AS (
    SELECT o.owner_id, o.slug, o.public_name, o.kind::text AS kind,
           o.runs_classes, o.published_at, o.district_code, o.upazila_code,
           /*score*/ AS score_milli,
           CASE WHEN cardinality(q.terms) = 0 THEN 0 ELSE (
               SELECT sum(
                   ts_rank(o.search_text, to_tsquery('simple', term || ':*'))
                   + coalesce((
                       SELECT max(ts_rank(
                           b.search_text, to_tsquery('simple', term || ':*')))
                       FROM hub_public_batch b WHERE b.owner_slug = o.slug
                   ), 0)
               ) FROM unnest(q.terms) AS term
           ) END AS rank,
           (SELECT min(b.fee) FROM hub_public_batch b
            WHERE b.owner_slug = o.slug AND """,
        _BATCH_MATCH,
        """) AS fee_min,
           dist.distance_half_km
    FROM hub_public_owner o CROSS JOIN q""",
        _DISTANCE,
        """
    WHERE NOT EXISTS (
        SELECT 1 FROM unnest(q.terms) AS term
        WHERE NOT (
            o.search_text @@ to_tsquery('simple', term || ':*')
            OR EXISTS (
                SELECT 1 FROM hub_public_batch b
                WHERE b.owner_slug = o.slug
                  AND b.search_text @@ to_tsquery('simple', term || ':*')
            )
            OR """,
        _AREA_MATCH,
        """
        )
    )
    AND""",
        _AREA_FILTER,
        """
    AND (NOT q.batch_filtered OR EXISTS (
        SELECT 1 FROM hub_public_batch b
        WHERE b.owner_slug = o.slug AND """,
        _BATCH_MATCH,
        """
    ))
    AND""",
        _WITHIN,
        """
), counted AS (
    SELECT count(*) AS total FROM ranked
)
SELECT counted.total, page.owner_id, page.slug, page.public_name, page.kind,
       page.runs_classes, page.distance_half_km,
       d.name_en AS district_en, d.name_bn AS district_bn,
       u.name_en AS area_en, u.name_bn AS area_bn,
       to_char(pl.lat, 'FM90.000') AS place_lat,
       to_char(pl.lng, 'FM990.000') AS place_lng
FROM counted
LEFT JOIN LATERAL (
    SELECT ranked.*, row_number() OVER (ORDER BY /*order*/) AS position
    FROM ranked
    ORDER BY position
    LIMIT :limit OFFSET :offset
) AS page ON true
LEFT JOIN hub_public_area d ON d.code = page.district_code
LEFT JOIN hub_public_area u ON u.code = page.upazila_code
LEFT JOIN hub_public_owner_place pl ON pl.owner_id = page.owner_id
ORDER BY page.position
""",
    )
)

#: The batch search [Task 9]: one row per published batch rather than per
#: owner. A term must match the batch's own text, its owner's text or its
#: owner's area names; the batch itself must meet every batch filter.
#: Returns one row even past the end: the total, and a NULL batch id.
_BATCH_SEARCH: Final[str] = "".join(
    (
        "WITH ",
        _Q,
        """, ranked AS (
    SELECT b.batch_id, o.slug || '/' || b.slug AS slug, o.slug AS owner_slug,
           o.published_at,
           /*score*/ AS score_milli,
           CASE WHEN cardinality(q.terms) = 0 THEN 0 ELSE (
               SELECT sum(
                   ts_rank(o.search_text, to_tsquery('simple', term || ':*'))
                   + ts_rank(b.search_text, to_tsquery('simple', term || ':*'))
               ) FROM unnest(q.terms) AS term
           ) END AS rank,
           b.fee AS fee_min,
           dist.distance_half_km
    FROM hub_public_batch b
    JOIN hub_public_owner o ON o.slug = b.owner_slug
    CROSS JOIN q""",
        _DISTANCE,
        """
    WHERE NOT EXISTS (
        SELECT 1 FROM unnest(q.terms) AS term
        WHERE NOT (
            o.search_text @@ to_tsquery('simple', term || ':*')
            OR b.search_text @@ to_tsquery('simple', term || ':*')
            OR """,
        _AREA_MATCH,
        """
        )
    )
    AND""",
        _AREA_FILTER,
        """
    AND """,
        _BATCH_MATCH,
        """
    AND""",
        _WITHIN,
        """
), counted AS (
    SELECT count(*) AS total FROM ranked
)
SELECT counted.total, page.batch_id, page.owner_slug, page.distance_half_km
FROM counted
LEFT JOIN LATERAL (
    SELECT ranked.*, row_number() OVER (ORDER BY /*order*/) AS position
    FROM ranked
    ORDER BY position
    LIMIT :limit OFFSET :offset
) AS page ON true
ORDER BY page.position
""",
    )
)

#: The tie-break every order ends with: relevance, newest owner, slug.
_TIE: Final[str] = "rank DESC, published_at DESC NULLS LAST, slug"

#: Each order's ``/*order*/``. ``relevance`` scores every row the same, so
#: it reads no rating view; ``rating`` puts the Bayesian score first;
#: ``fee`` the lowest fee a matching batch shows, unshown last; ``nearest``
#: the distance, owners without a place last.
_ORDERS: Final[dict[str, str]] = {
    "relevance": _TIE,
    "rating": f"score_milli DESC, {_TIE}",
    "fee": f"fee_min ASC NULLS LAST, {_TIE}",
    "nearest": f"distance_half_km ASC NULLS LAST, {_TIE}",
}


def _statement(base: str, score: str, order: str) -> str:
    """Fill a search statement's two markers with constants.

    :param base: :data:`_SEARCH` or :data:`_BATCH_SEARCH`
    :param score: The score expression, or ``0`` to read no rating view
    :param order: A key of :data:`_ORDERS`
    :return: The statement
    """
    return base.replace("/*score*/", score).replace("/*order*/", _ORDERS[order])


def _localised(row: Any, field: str, locale: Locale) -> str | None:
    """Read a field in the page's locale, else in the other one.

    :param row: A row holding ``<field>_en`` and ``<field>_bn``
    :param field: The field's stem
    :param locale: The page's locale
    :return: The text, or None when neither locale has any
    """
    other: Locale = "bn" if locale == "en" else "en"
    for candidate in (locale, other):
        value = getattr(row, f"{field}_{candidate}")
        if value:
            return str(value)
    return None


def _area_names(row: Any) -> AreaNames | None:
    """Name where an owner teaches: the finest area, then the district.

    :param row: An owner row from :data:`_OWNER_SELECT` or :data:`_SEARCH`
    :return: Both languages, or None when the owner gave no area
    """
    names: dict[str, str] = {}
    for locale in LOCALES:
        finest = getattr(row, f"area_{locale}")
        district = getattr(row, f"district_{locale}")
        names[locale] = ", ".join(part for part in (finest, district) if part)
    if not names["en"] and not names["bn"]:
        return None
    return AreaNames(en=names["en"], bn=names["bn"])


def _owner_card(
    row: Any,
    rating: RatingSummary | None = None,
    distance_half_km: int | None = None,
) -> HubOwnerCard:
    """Build an owner card from an owner row.

    :param row: An owner row from :data:`_OWNER_SELECT` or :data:`_SEARCH`
    :param rating: The owner's rating, or None
    :param distance_half_km: How far the owner is from the visitor, in half
        kilometres, or None
    :return: The card
    """
    return HubOwnerCard(
        report_id=row.owner_id,
        slug=row.slug,
        public_name=row.public_name,
        kind=row.kind,
        area_names=_area_names(row),
        runs_classes=row.runs_classes,
        rating=rating,
        distance_half_km=distance_half_km,
        place=None
        if row.place_lat is None
        else PublicPlace(lat=row.place_lat, lng=row.place_lng),
    )


def _teacher_names(
    session: Session, batch_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, list[str]]:
    """Read the consented teacher names of some batches.

    :param session: A session already reading as the hub reader
    :param batch_ids: The batches
    :return: Each batch's names, sorted; a batch with none is absent
    """
    if not batch_ids:
        return {}
    rows = session.execute(
        sa.text(
            "SELECT batch_id, name FROM hub_public_teacher_name "
            "WHERE batch_id = ANY(:ids) ORDER BY name"
        ),
        {"ids": list(batch_ids)},
    )
    names: dict[uuid.UUID, list[str]] = {}
    for row in rows:
        names.setdefault(row.batch_id, []).append(row.name)
    return names


def in_week_order(slots: Iterable[PublicSlot]) -> list[PublicSlot]:
    """Order class times as a reader meets them: Saturday first.

    The Bangladeshi week runs Saturday to Friday, and so do the app's own
    schedules. ``weekday`` counts Monday as 0, so Saturday sorts first and
    Friday last; times on one day run earliest first.

    :param slots: A batch's weekly class times, in any order
    :return: The same times, Saturday first
    """
    return sorted(slots, key=lambda slot: ((slot.weekday - _SATURDAY) % 7, slot.start))


def _batch_card(
    row: Any,
    owner: HubOwnerCard,
    names: Mapping[uuid.UUID, list[str]],
    locale: Locale,
    ratings: Mapping[uuid.UUID, RatingSummary],
) -> HubBatchCard:
    """Build a batch card from a batch row.

    :param row: A batch row from :data:`_BATCH_SELECT`
    :param owner: The batch's owner
    :param names: Consented teacher names by batch
    :param locale: The page's locale
    :param ratings: Ratings by batch; empty while reviews are off
    :return: The card
    """
    if owner.kind == "organisation":
        teachers = names.get(row.batch_id) or [t("centre_faculty", locale)]
    else:
        teachers = [owner.public_name]
    fee = None if row.fee is None else Money(row.fee)
    schedule = (
        None
        if row.schedule is None
        else in_week_order(PublicSlot.model_validate(slot) for slot in row.schedule)
    )
    return HubBatchCard(
        report_id=row.batch_id,
        owner_slug=row.owner_slug,
        slug=row.slug,
        public_title=row.public_title,
        subjects=list(row.subject_tags),
        class_levels=list(row.class_levels),
        curriculum=row.curriculum,
        mode=row.mode,
        admissions=row.admissions,
        fee=fee,
        fee_display=None if fee is None else fee.format(locale),
        schedule=schedule,
        teacher_names=teachers,
        rating=ratings.get(row.batch_id),
        seats=_seats(row),
    )


def _seats(row: Any) -> PublicSeats | None:
    """Read a batch's seats from a row carrying the three seat columns.

    :param row: A row with ``seat_capacity``, ``seats_free`` and
        ``seats_updated_on``, each None unless the seats are shown
    :return: The seats, or None when they are not shown
    """
    if row.seat_capacity is None or row.seats_free is None:
        return None
    return PublicSeats(
        capacity=row.seat_capacity, free=row.seats_free, updated_on=row.seats_updated_on
    )


def _sort(
    value: str | None, *, near: bool
) -> Literal["relevance", "rating", "fee", "nearest"]:
    """Read the sort key; anything unknown or unavailable is relevance.

    ``rating`` is read only while reviews are on, so an off switch ignores
    it, and ``nearest`` only when the visitor gave a place.

    :param value: ``sort`` as sent, or None
    :param near: Whether the search has the visitor's place
    :return: The order to apply
    """
    key = value.strip().lower() if value is not None else ""
    if key == "rating" and reviews_enabled():
        return "rating"
    if key == "fee":
        return "fee"
    if key == "nearest" and near:
        return "nearest"
    return "relevance"


def _days(values: Sequence[str]) -> tuple[str, ...]:
    """Read the ``day`` filter: any of :data:`WEEKDAYS`, repeated or comma-joined.

    :param values: Every ``day`` value as sent
    :return: The known days, once each, in week order
    """
    asked = {part.strip().lower() for value in values for part in value.split(",")}
    return tuple(day for day in WEEKDAYS if day in asked)


def _choice(value: str | None, allowed: Sequence[int]) -> int | None:
    """Read a whole number that must be one of a fixed set.

    :param value: The value as sent, or None
    :param allowed: The accepted numbers
    :return: The number, or None when it is not one of them
    """
    if value is None or not value.isascii() or not value.strip().isdigit():
        return None
    number = int(value.strip())
    return number if number in allowed else None


def _near(value: str | None) -> tuple[str, int, int] | None:
    """Read the visitor's place: ``lat,lng`` within Bangladesh [0051].

    Read as integer hundredths of a degree, so no float is made here; a
    value with more than two decimals is cut to two, so it can name no
    point finer than about a kilometre.

    :param value: ``near`` as sent, or None
    :return: ``(echo, lat, lng)`` with the echo to two decimals, or None
        for anything that is not a place in Bangladesh
    """
    if value is None:
        return None
    match = _NEAR.fullmatch(value.strip())
    if match is None:
        return None
    lat = int(match["lat"]) * 100 + int(((match["lat_dec"] or "") + "00")[:2])
    lng = int(match["lng"]) * 100 + int(((match["lng_dec"] or "") + "00")[:2])
    if not (
        _NEAR_LAT[0] <= lat <= _NEAR_LAT[1] and _NEAR_LNG[0] <= lng <= _NEAR_LNG[1]
    ):
        return None
    echo = f"{lat // 100}.{lat % 100:02d},{lng // 100}.{lng % 100:02d}"
    return echo, lat, lng


def _images(
    session: Session, locale: Locale, owner_slug: str, batch_slug: str | None
) -> list[HubImage]:
    """Read one gallery's approved photos.

    :param session: A session already reading as the hub reader
    :param locale: The page's locale
    :param owner_slug: The owner's slug
    :param batch_slug: The batch's slug, or None for the owner's own photos
    :return: The photos, by position
    """
    rows = session.execute(
        sa.text(_MEDIA), {"owner": owner_slug, "batch": batch_slug}
    ).all()
    return [
        hub_image(
            media_id=row.media_id,
            widths=row.widths,
            width=row.width,
            height=row.height,
            alt=image_alt(row.alt_en, row.alt_bn, locale),
            url=functools.partial(public_path, row.public_key),
        )
        for row in rows
    ]


def _clean(value: str | None) -> str | None:
    """Strip a filter value, treating blank as absent.

    :param value: The value as given
    :return: The stripped value, or None
    """
    if value is None:
        return None
    return value.strip() or None


def _area_code(value: str | None) -> str | None:
    """Read an area filter as a code, whatever case the reader sent.

    :param value: The value as given
    :return: The uppercased code, or None when blank or not code-shaped
    """
    cleaned = _clean(value)
    if cleaned is None:
        return None
    code = cleaned.upper()
    return code if AREA_CODE.fullmatch(code) else None


def _subject(value: str | None) -> str | None:
    """Read a subject filter, ignoring one no tag could equal.

    :param value: The value as given
    :return: The stripped subject, or None when blank or too long
    """
    cleaned = _clean(value)
    if cleaned is None or len(cleaned) > MAX_SUBJECT_LENGTH:
        return None
    return cleaned


def _option(row: Any) -> AreaOption:
    """Build one area choice from an area row.

    :param row: A row with ``code``, ``name_en`` and ``name_bn``
    :return: The choice
    """
    return AreaOption(code=row.code, en=row.name_en, bn=row.name_bn)


def _district_areas(
    session: Session, district: str | None
) -> tuple[list[AreaOption], list[CityAreas]]:
    """Read the areas a chosen district offers beneath it.

    :param session: A session already reading as the hub reader
    :param district: The chosen district's code, or None
    :return: Its upazilas, and its city corporations with their thanas;
        both empty when no district is chosen or the code names none
    """
    if district is None:
        return [], []
    rows = session.execute(sa.text(_DISTRICT_AREAS), {"district": district}).all()
    upazilas = [_option(row) for row in rows if row.kind == "upazila"]
    thanas: dict[str, list[AreaOption]] = {}
    for row in rows:
        if row.kind == "metro_thana":
            thanas.setdefault(row.parent_code, []).append(_option(row))
    cities = [
        CityAreas(city=_option(row), thanas=thanas.get(row.code, []))
        for row in rows
        if row.kind == "city_corporation"
    ]
    return upazilas, cities


def search(
    session: Session,
    *,
    locale: Locale,
    q: str | None,
    district: str | None,
    upazila: str | None,
    subject: str | None,
    level: str | None,
    page: int,
    sort: str | None = None,
    days: Sequence[str] = (),
    time: str | None = None,
    fee: str | None = None,
    show: str | None = None,
    near: str | None = None,
    km: str | None = None,
) -> HubSearchPage:
    """Search published owners, or their batches, by text and filters.

    Each term of ``q`` must match, as a prefix, the owner's own text, the
    text of a published batch, or one of the owner's area names; terms may
    match in different places. ``district`` matches the owner's district;
    ``upazila`` matches the owner's finer area, and a city corporation code
    also matches every metropolitan thana within it. The batch filters --
    ``subject`` (any case), ``level``, ``days``, ``time`` and ``fee`` --
    must all hold for one and the same published batch [Task 9]. With
    ``near``, each result carries its distance and ``km`` keeps only those
    that close [0051]. A value outside its vocabulary is ignored, never
    echoed; area codes are read in any case, and a ``district`` or
    ``upazila`` not shaped like one (:data:`AREA_CODE`), an ``upazila``
    outside a chosen ``district``, or a ``subject`` longer than
    :data:`MAX_SUBJECT_LENGTH`, is ignored too. The page also carries the
    form's area choices.

    ``show=batches`` returns batches instead of owners. Ordered by
    relevance -- each term's ``ts_rank``, summed -- then newest published,
    then slug; ``sort`` may put the rating (reviews on), the lowest fee, or
    the distance (with ``near``) first. A page past the end is empty,
    never an error.

    :param session: The application's session; left reading as the hub reader
    :param locale: The page's locale, for a batch card's fee and centre text
    :param q: The text query, or None
    :param district: A district code, or None
    :param upazila: An upazila, city corporation or metro thana code, or None
    :param subject: A subject tag, or None
    :param level: A class level, or None
    :param page: The page number, from 1; less than 1 reads as 1
    :param sort: ``rating``, ``fee`` or ``nearest``; anything else is relevance
    :param days: Every ``day`` value as sent
    :param time: ``morning``, ``afternoon`` or ``evening``, or None
    :param fee: The highest monthly fee, one of :data:`FEE_LIMITS`, or None
    :param show: ``batches`` for batch results; anything else is owners
    :param near: The visitor's place, ``lat,lng``, or None
    :param km: How far to look, one of :data:`DISTANCES_KM`, or None
    :return: The page of results
    """
    as_hub_reader(session)
    district_code = _area_code(district)
    upazila_code = _area_code(upazila)
    districts = [_option(row) for row in session.execute(sa.text(_DISTRICTS))]
    upazilas, cities = _district_areas(session, district_code)
    if district_code is not None and upazila_code is not None:
        # A choice left over from another district would AND the search
        # into nothing; the form cannot clear it without a script.
        within = {area.code for area in upazilas} | {
            area.code for city in cities for area in (city.city, *city.thanas)
        }
        if upazila_code not in within:
            upazila_code = None
    place = _near(near)
    time_of_day = time.strip().lower() if time is not None else None
    filters = HubSearchFilters(
        district=district_code,
        upazila=upazila_code,
        subject=_subject(subject),
        level=level if level in CLASS_LEVELS else None,
        days=_days(days),
        time=time_of_day if time_of_day in TIMES_OF_DAY else None,  # type: ignore[arg-type]
        fee=_choice(fee, FEE_LIMITS),
        near=None if place is None else place[0],
        km=None if place is None else _choice(km, DISTANCES_KM),
    )
    number = max(1, page)
    order = _sort(sort, near=place is not None)
    batches = show is not None and show.strip().lower() == "batches"
    if batches:
        score = BATCH_SCORE_MILLI if order == "rating" else "0"
        statement = _statement(_BATCH_SEARCH, score, order)
    else:
        score = SCORE_MILLI if order == "rating" else "0"
        statement = _statement(_SEARCH, score, order)
    rows = session.execute(
        sa.text(statement),
        {
            "terms": query_terms(q) if q else [],
            "district": filters.district,
            "upazila": filters.upazila,
            "subject": filters.subject,
            "level": filters.level,
            "days": [WEEKDAYS.index(day) for day in filters.days],
            "time": filters.time,
            "fee": None if filters.fee is None else str(filters.fee),
            "near_lat": None if place is None else place[1],
            "near_lng": None if place is None else place[2],
            "km": filters.km,
            "limit": PAGE_SIZE,
            "offset": (min(number, MAX_PAGE) - 1) * PAGE_SIZE,
        },
    ).all()
    total = int(rows[0].total)
    past_end = number > MAX_PAGE
    if batches:
        shown_ids = [
            row.batch_id for row in rows if row.batch_id is not None and not past_end
        ]
        owners: list[HubOwnerCard] = []
        batch_results = _batch_results(session, rows, shown_ids, locale)
    else:
        shown = [row for row in rows if row.slug is not None and not past_end]
        ratings = owner_ratings(session, [row.slug for row in shown])
        owners = [
            _owner_card(row, ratings.get(row.slug), row.distance_half_km)
            for row in shown
        ]
        batch_results = []
    return HubSearchPage(
        query=q,
        filters=filters,
        districts=districts,
        upazilas=upazilas,
        cities=cities,
        results=owners,
        page=number,
        pages=max(1, math.ceil(total / PAGE_SIZE)),
        total=total,
        sort=order,
        offers_sort=reviews_enabled(),
        show="batches" if batches else "teachers",
        batch_results=batch_results,
    )


def _batch_results(
    session: Session,
    rows: Sequence[Any],
    batch_ids: Sequence[uuid.UUID],
    locale: Locale,
) -> list[HubBatchResult]:
    """Build a batch search's cards, in the search's order.

    :param session: A session already reading as the hub reader
    :param rows: The search's rows, carrying each batch's distance
    :param batch_ids: The batches shown, in order
    :param locale: The page's locale
    :return: One result per batch
    """
    if not batch_ids:
        return []
    distance = {row.batch_id: row.distance_half_km for row in rows}
    batch_rows = {
        row.batch_id: row
        for row in session.execute(
            sa.text(f"{_BATCH_SELECT} WHERE b.batch_id = ANY(:ids)"),
            {"ids": list(batch_ids)},
        )
    }
    slugs = sorted({row.owner_slug for row in batch_rows.values()})
    owner_rows = {
        row.slug: row
        for row in session.execute(
            sa.text(f"{_OWNER_SELECT} WHERE o.slug = ANY(:slugs)"), {"slugs": slugs}
        )
    }
    owner_rating = owner_ratings(session, slugs)
    names = _teacher_names(session, list(batch_ids))
    ratings = batch_ratings(session, list(batch_ids))
    results: list[HubBatchResult] = []
    for batch_id in batch_ids:
        batch = batch_rows[batch_id]
        owner_row = owner_rows[batch.owner_slug]
        owner = _owner_card(
            owner_row, owner_rating.get(batch.owner_slug), distance[batch_id]
        )
        results.append(
            HubBatchResult(
                owner=owner, batch=_batch_card(batch, owner, names, locale, ratings)
            )
        )
    return results


#: How many other batches a batch page offers as nearby.
NEARBY_LIMIT: Final[int] = 3

#: The farthest a nearby batch may be when both owners have a place, in
#: half kilometres: 10 km.
_NEARBY_HALF_KM: Final[int] = 20

#: Other owners' batches teaching one of ``:subjects`` [Task 10], with each
#: one's distance from ``:owner``'s place in half kilometres. Within
#: :data:`_NEARBY_HALF_KM` when both have a place; otherwise in the same
#: district. Nearest first, then the same finer area, then by id.
_NEARBY: Final[str] = """
WITH me AS (
    SELECT p.lat, p.lng FROM hub_public_owner_place p WHERE p.owner_slug = :owner
), candidates AS (
    SELECT b.batch_id, b.owner_slug, o.upazila_code, o.district_code,
           (SELECT greatest(1, round(4 * 6371 * asin(sqrt(
                power(sin(radians(p.lat - me.lat) / 2), 2)
                + cos(radians(me.lat)) * cos(radians(p.lat))
                  * power(sin(radians(p.lng - me.lng) / 2), 2)
            ))))::int
            FROM me, hub_public_owner_place p
            WHERE p.owner_id = o.owner_id) AS distance_half_km
    FROM hub_public_batch b
    JOIN hub_public_owner o ON o.slug = b.owner_slug
    WHERE b.owner_slug <> :owner
      AND EXISTS (
          SELECT 1 FROM unnest(b.subject_tags) AS tag
          WHERE lower(tag) = ANY(CAST(:subjects AS text[]))
      )
)
SELECT batch_id, owner_slug, distance_half_km
FROM candidates
WHERE distance_half_km <= :max_half_km
   OR (distance_half_km IS NULL AND district_code = CAST(:district AS text))
ORDER BY distance_half_km ASC NULLS LAST,
         (upazila_code IS NOT DISTINCT FROM CAST(:upazila AS text)) DESC,
         batch_id
LIMIT :limit
"""


def _nearby(
    session: Session, owner_row: Any, subjects: Sequence[str], locale: Locale
) -> list[HubBatchResult]:
    """Read up to :data:`NEARBY_LIMIT` other owners' batches near this owner.

    :param session: A session already reading as the hub reader
    :param owner_row: This batch's owner, from :data:`_OWNER_SELECT`
    :param subjects: This batch's subject tags
    :param locale: The page's locale
    :return: The nearby batches, nearest first; empty without a subject
    """
    if not subjects:
        return []
    rows = session.execute(
        sa.text(_NEARBY),
        {
            "owner": owner_row.slug,
            "subjects": [tag.lower() for tag in subjects],
            "district": owner_row.district_code,
            "upazila": owner_row.upazila_code,
            "max_half_km": _NEARBY_HALF_KM,
            "limit": NEARBY_LIMIT,
        },
    ).all()
    return _batch_results(session, rows, [row.batch_id for row in rows], locale)


def _now_covering(session: Session, batch_id: uuid.UUID) -> PublicTopic | None:
    """Read what a batch is studying now, if its owner shows it [0052].

    The view publishes only opted-in public batches' newest held topic; a
    topic that holds a phone number is dropped here, before any page can
    show it, as listing text with one is refused when typed.

    :param session: A session already reading as the hub reader
    :param batch_id: The batch
    :return: The topic and its month, or None
    """
    row = session.execute(
        sa.text(
            "SELECT topic, held_month FROM hub_public_batch_topic "
            "WHERE batch_id = :batch"
        ),
        {"batch": batch_id},
    ).one_or_none()
    if row is None or contains_phone(row.topic):
        return None
    return PublicTopic(text=row.topic, month=row.held_month)


def _owner_row(session: Session, owner_slug: str) -> Any:
    """Read one published owner by slug.

    :param session: A session already reading as the hub reader
    :param owner_slug: The owner's slug
    :return: The row, or None
    """
    return session.execute(
        sa.text(f"{_OWNER_SELECT} WHERE o.slug = :slug"), {"slug": owner_slug}
    ).one_or_none()


def _enquirable(session: Session, owner_slug: str) -> bool:
    """Say whether an owner's pages offer the "Ask to join" link.

    Reads ``hub_public_enquirable`` only while join requests are on, so an
    off switch reaches no join-request view at all.

    :param session: A session already reading as the hub reader
    :param owner_slug: The owner's slug
    :return: True when the switch is on and the owner accepts requests
    """
    if not enquiries_enabled():
        return False
    return bool(
        session.execute(
            sa.text(
                "SELECT EXISTS (SELECT 1 FROM hub_public_enquirable WHERE slug = :slug)"
            ),
            {"slug": owner_slug},
        ).scalar_one()
    )


def owner_page(
    session: Session, locale: Locale, owner_slug: str
) -> HubOwnerPage | None:
    """Read a published owner's page with its published batches.

    :param session: The application's session; left reading as the hub reader
    :param locale: The page's locale
    :param owner_slug: The owner's slug
    :return: The page, or None when no published owner has that slug
    """
    as_hub_reader(session)
    row = _owner_row(session, owner_slug)
    if row is None:
        return None
    owner = _owner_card(row, owner_ratings(session, [owner_slug]).get(owner_slug))
    batches = session.execute(
        sa.text(
            f"{_BATCH_SELECT} WHERE b.owner_slug = :slug "
            "ORDER BY b.public_title, b.slug"
        ),
        {"slug": owner_slug},
    ).all()
    names = _teacher_names(session, [b.batch_id for b in batches])
    ratings = batch_ratings(session, [b.batch_id for b in batches])
    return HubOwnerPage(
        owner=owner,
        headline=_localised(row, "headline", locale),
        bio=_localised(row, "bio", locale),
        qualifications=row.qualifications,
        teaching_mode=list(row.teaching_mode),
        street_address=row.street_address,
        public_contact_phone=row.public_contact_phone,
        batches=[_batch_card(b, owner, names, locale, ratings) for b in batches],
        images=_images(session, locale, owner_slug, None),
        enquiry_open=_enquirable(session, owner_slug),
    )


def batch_page(
    session: Session, locale: Locale, owner_slug: str, batch_slug: str
) -> HubBatchPage | None:
    """Read a published batch's page under its published owner.

    :param session: The application's session; left reading as the hub reader
    :param locale: The page's locale
    :param owner_slug: The owner's slug
    :param batch_slug: The batch's slug
    :return: The page, or None when the owner or the batch is not public
    """
    as_hub_reader(session)
    row = _owner_row(session, owner_slug)
    if row is None:
        return None
    batch = session.execute(
        sa.text(f"{_BATCH_SELECT} WHERE b.owner_slug = :owner AND b.slug = :slug"),
        {"owner": owner_slug, "slug": batch_slug},
    ).one_or_none()
    if batch is None:
        return None
    owner = _owner_card(row, owner_ratings(session, [owner_slug]).get(owner_slug))
    names = _teacher_names(session, [batch.batch_id])
    ratings = batch_ratings(session, [batch.batch_id])
    enquirable = _enquirable(session, owner_slug)
    return HubBatchPage(
        owner=owner,
        batch=_batch_card(batch, owner, names, locale, ratings),
        description=_localised(batch, "description", locale),
        syllabus=_localised(batch, "syllabus", locale),
        images=_images(session, locale, owner_slug, batch_slug),
        enquiry_open=batch.admissions != "closed" and enquirable,
        reviews=batch_reviews(session, batch.batch_id, locale),
        interest_open=enquirable,
        nearby=_nearby(session, row, list(batch.subject_tags), locale),
        now_covering=_now_covering(session, batch.batch_id),
        street_address=row.street_address,
    )


def _sitemap_urls(origin: str, path: str) -> list[SitemapUrl]:
    """Build a path's entry in each locale, each listing every alternate.

    :param origin: The site's origin
    :param path: The path below ``/hub/{locale}``, starting with ``/``
    :return: One entry per locale, English first
    """
    href = {locale: f"{origin}/hub/{locale}{path}" for locale in LOCALES}
    alternates = [
        *(SitemapAlternate(hreflang=locale, href=href[locale]) for locale in LOCALES),
        SitemapAlternate(hreflang="x-default", href=href["en"]),
    ]
    return [SitemapUrl(loc=href[locale], alternates=alternates) for locale in LOCALES]


def sitemap(session: Session) -> HubSitemap:
    """List every published owner and batch page, in both locales.

    Each owner is followed by its batches; owners and batches by slug.

    :param session: The application's session; left reading as the hub reader
    :return: The sitemap
    """
    as_hub_reader(session)
    owners = (
        session.execute(sa.text("SELECT slug FROM hub_public_owner ORDER BY slug"))
        .scalars()
        .all()
    )
    batches: dict[str, list[str]] = {}
    for row in session.execute(
        sa.text("SELECT owner_slug, slug FROM hub_public_batch ORDER BY slug")
    ):
        batches.setdefault(row.owner_slug, []).append(row.slug)
    origin = site_url()
    urls: list[SitemapUrl] = []
    for owner_slug in owners:
        urls.extend(_sitemap_urls(origin, f"/t/{owner_slug}"))
        for batch_slug in batches.get(owner_slug, []):
            urls.extend(_sitemap_urls(origin, f"/t/{owner_slug}/{batch_slug}"))
    return HubSitemap(urls=urls)
