"""The view models public hub pages render, each registered with the gate.

Every model here is filled only from the public views, as the hub
reader, by :mod:`app.hub.public.queries`. Registering each top-level model
lets :func:`app.contract.privacy.public_field_leaks` walk it, nested models
included, against the public forbidden set.

No field is named ``display_name``, ``name`` or ``phone``: the contact
number an owner chose to publish is ``public_contact_phone``, and the
teachers named on a batch are ``teacher_names``.

``report_id`` is the id ``POST /v1/hub/reports`` expects for the target
[R2]: the owner id on an owner card, the batch id on a batch card. Neither
is an account, enrollment or student id. A photo's ``media_id`` is the same
for a ``media`` report.
"""

from __future__ import annotations

import datetime as dt
import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.hub.public.registry import register_view
from app.money import Money

__all__ = [
    "AreaNames",
    "AreaOption",
    "CityAreas",
    "HubBatchCard",
    "HubBatchPage",
    "HubImage",
    "HubOwnerCard",
    "HubOwnerPage",
    "HubReply",
    "HubReview",
    "HubSearchFilters",
    "HubSearchPage",
    "HubSitemap",
    "PublicSeats",
    "PublicSlot",
    "RatingSummary",
    "SitemapAlternate",
    "SitemapUrl",
]

_FROZEN = ConfigDict(frozen=True)


class AreaNames(BaseModel):
    """Where an owner teaches, in both languages.

    The owner's most specific area followed by its district, comma
    separated: ``Mirpur, Dhaka`` for a metropolitan thana, ``Savar, Dhaka``
    for an upazila, ``Dhaka North City Corporation, Dhaka`` for a city
    corporation, and the district alone when no finer area is given.

    :ivar en: The English form
    :ivar bn: The Bangla form
    """

    model_config = _FROZEN

    en: str
    bn: str


class RatingSummary(BaseModel):
    """What a page says about a batch's or an owner's rating.

    Read only from ``hub_public_rating``, which has no row for a batch below
    the threshold [T2-a]. Below it every figure is None, the count included
    [F18, T9-a]: a batch with 0, 1 or 2 published reviews reads the same.
    The average is integer tenths (43 is 4.3) and its label is rendered by
    integer operations, never through a float.

    :ivar state: ``shown`` at or over the threshold, else ``below_threshold``
    :ivar count: Published reviews, or None below the threshold
    :ivar average_tenths: The average in tenths, or None
    :ivar average_label: The average as shown, ``"4.3"``, or None
    :ivar distribution: Reviews per star from one to five, or None; an
        owner card carries none
    """

    model_config = _FROZEN

    state: Literal["below_threshold", "shown"]
    count: int | None = None
    average_tenths: int | None = None
    average_label: str | None = None
    distribution: list[int] | None = None


class PublicPlace(BaseModel):
    """Where an owner teaches, as the hub publishes it: a grid cell's centre.

    Never the point the owner gave, which is not stored [0051]: the centre
    of a cell about 550 by 500 metres, to three decimals.

    :ivar lat: Latitude, e.g. ``23.750``
    :ivar lng: Longitude, e.g. ``90.375``
    """

    model_config = _FROZEN

    lat: str
    lng: str


@register_view
class HubOwnerCard(BaseModel):
    """One published owner as a search result or a page header.

    :ivar report_id: The owner id, for the report link
    :ivar slug: The owner's public path segment
    :ivar public_name: The name the owner chose to show
    :ivar kind: ``teacher`` for a solo tutor, ``organisation`` for a centre
    :ivar area_names: Where the owner teaches, or None when unset
    :ivar runs_classes: The stored "Runs classes" badge
    :ivar rating: The rating over the owner's batches at the threshold
        only (Call 12); None while reviews are off or no batch qualifies
    :ivar distance_half_km: How far the owner's place is from the
        visitor's, in half kilometres, at least 1 [0051]; None unless the
        visitor gave a place and the owner has one
    :ivar place: The owner's grid-cell centre, for a map pin [0051]; None
        when the owner gave no place
    """

    model_config = _FROZEN

    report_id: uuid.UUID
    slug: str
    public_name: str
    kind: Literal["teacher", "organisation"]
    area_names: AreaNames | None
    runs_classes: bool
    rating: RatingSummary | None = None
    distance_half_km: int | None = None
    place: PublicPlace | None = None


class PublicSlot(BaseModel):
    """One weekly class time of a batch.

    :ivar weekday: 0-6, Monday first
    :ivar start: ``HH:MM``
    :ivar end: ``HH:MM``
    """

    model_config = _FROZEN

    weekday: int
    start: str
    end: str


class PublicTopic(BaseModel):
    """What a batch is studying now, as its owner chose to show [0052].

    The topic last logged for a held class, and the month -- never the day.

    :ivar text: The topic, at most 200 characters
    :ivar month: The first day of the month the class was held in
    """

    model_config = _FROZEN

    text: str
    month: dt.date


class PublicSeats(BaseModel):
    """A batch's seats, as its owner typed them and chose to show them.

    Never counted from enrollments: the owner states both numbers [0048].

    :ivar capacity: How many seats the batch has
    :ivar free: How many are free, from 0 to :attr:`capacity`
    :ivar updated_on: The day the owner last changed either number, in
        Bangladesh time
    """

    model_config = _FROZEN

    capacity: int
    free: int
    updated_on: dt.date


@register_view
class HubBatchCard(BaseModel):
    """One published batch of a published owner.

    :ivar report_id: The batch id, for the report link
    :ivar owner_slug: The owner's public path segment
    :ivar slug: The batch's public path segment
    :ivar public_title: The batch's public title, never ``batch.name``
    :ivar subjects: The subject tags
    :ivar class_levels: The class levels taught
    :ivar curriculum: The curriculum, if given
    :ivar mode: How the batch is taught, if given
    :ivar admissions: ``open``, ``waitlist`` or ``closed``
    :ivar fee: The default fee, or None unless the owner chose to show it
    :ivar fee_display: :attr:`fee` as ``Money.format`` renders it in the
        page's locale, or None with it
    :ivar schedule: The weekly times, or None unless the owner chose to
        show them
    :ivar teacher_names: Who teaches it: consented centre teachers, else
        "Centre faculty" in the page's locale; a solo tutor's public name
    :ivar rating: The batch's rating, ``below_threshold`` under three
        published reviews; None while reviews are off
    :ivar seats: The seats, or None unless the owner chose to show them
    """

    model_config = _FROZEN

    report_id: uuid.UUID
    owner_slug: str
    slug: str
    public_title: str
    subjects: list[str]
    class_levels: list[str]
    curriculum: str | None
    mode: str | None
    admissions: str
    fee: Money | None
    fee_display: str | None
    schedule: list[PublicSlot] | None
    teacher_names: list[str]
    rating: RatingSummary | None = None
    seats: PublicSeats | None = None


class HubReply(BaseModel):
    """The owner's published reply to a review.

    :ivar body: The reply's text
    :ivar month_label: The month it was published, e.g. ``Nov 2026``
    """

    model_config = _FROZEN

    body: str
    month_label: str


@register_view
class HubReview(BaseModel):
    """One published review of a batch at the threshold, as a page shows it.

    Read only from ``hub_public_review``. Its author is a tenure label,
    never a name, an initial, a class or a day; its date is a month
    [global constraints: Display]. ``review_id`` is what a ``review`` or
    ``reply`` report names, and is no account, seat or student id.

    :ivar review_id: The review, for the report links
    :ivar rating: 1 to 5
    :ivar body: The text, or None for a rating alone
    :ivar author_label: "Verified guardian · enrolled …" in the page's locale
    :ivar month_label: The month it was published, e.g. ``Nov 2026``
    :ivar reply: The owner's reply while it is published, else None
    """

    model_config = _FROZEN

    review_id: uuid.UUID
    rating: int
    body: str | None
    author_label: str
    month_label: str
    reply: HubReply | None


@register_view
class HubImage(BaseModel):
    """One approved photo, as an ``<img>`` renders it.

    The URLs name the stored WebP variants, ``/m/{public_key}/{w}.webp``,
    and only those the sanitiser wrote. :attr:`src` is the 960 variant, else
    the largest; :attr:`width` and :attr:`height` are that variant's own
    pixels, so the page reserves the photo's box before it arrives.

    :ivar media_id: The photo's id, for the report link
    :ivar src: The fallback URL
    :ivar srcset: Every variant's URL with its pixel width
    :ivar width: :attr:`src`'s width in pixels
    :ivar height: :attr:`src`'s height in pixels
    :ivar alt: The alt text in the page's locale, else the other locale's
    :ivar awaiting_review: Set only in the owner's own preview, for a photo
        moderation has not yet approved; a public page has none
    """

    model_config = _FROZEN

    media_id: uuid.UUID
    src: str
    srcset: str
    width: int
    height: int
    alt: str
    awaiting_review: bool = False


@register_view
class HubOwnerPage(BaseModel):
    """An owner's public page, in one locale.

    The headline and bio are the page locale's, falling back to the other
    locale's when the owner wrote only one.

    :ivar owner: The owner card
    :ivar headline: The headline
    :ivar bio: The biography
    :ivar qualifications: The qualifications
    :ivar teaching_mode: How the owner teaches
    :ivar street_address: A centre's street address, as its owner chose to
        show it (owner decision, 2026-11-29); always None for a tutor, whose
        address would be a home -- ``hub_public_owner`` publishes it only
        for an organisation [0040], and ``0036``'s trigger refuses to store
        one for anybody else
    :ivar public_contact_phone: The number the owner chose to publish
    :ivar batches: The owner's published batches
    :ivar images: The owner's own approved photos, by position; never a
        batch's, which are on that batch's page only
    :ivar enquiry_open: Whether the page offers the "Ask to join" link:
        join requests are switched on and the owner accepts them
    """

    model_config = _FROZEN

    owner: HubOwnerCard
    headline: str | None
    bio: str | None
    qualifications: str | None
    teaching_mode: list[str]
    street_address: str | None
    public_contact_phone: str | None
    batches: list[HubBatchCard]
    images: list[HubImage]
    enquiry_open: bool


@register_view
class HubBatchResult(BaseModel):
    """One published batch as a search result, with its owner [Task 9].

    :ivar owner: The batch's owner
    :ivar batch: The batch
    """

    model_config = _FROZEN

    owner: HubOwnerCard
    batch: HubBatchCard


@register_view
class HubBatchPage(BaseModel):
    """A batch's public page, in one locale.

    The description and syllabus fall back across locales as the owner
    page's headline does.

    :ivar owner: The owner card
    :ivar batch: The batch card
    :ivar description: The description
    :ivar syllabus: The syllabus
    :ivar images: The batch's approved photos, by position
    :ivar reviews: The newest published reviews, at most
        :data:`~app.hub.public.ratings.MAX_REVIEWS`, newest month first then
        by id; empty below the threshold and while reviews are off
    :ivar enquiry_open: Whether the page offers the "Ask to join this
        class" link: join requests are switched on, the owner accepts them,
        and the batch's admissions are not ``closed``
    :ivar interest_open: Whether the page offers the "I'm interested" link
        [0049]: join requests are switched on and the owner accepts them,
        whatever the batch's admissions, since a full batch is when a
        family's interest matters most
    :ivar now_covering: The topic last logged for a held class, when the
        owner shows it [0052]; None otherwise, and for a topic holding a
        phone number
    :ivar street_address: The batch's centre's street address, read from
        the same column of ``hub_public_owner`` as the owner page's and
        under the same rule: always None for a tutor
    :ivar nearby: Up to three other owners' batches teaching one of this
        batch's subjects, nearest first by the owners' places, else in the
        same area, then the same district [Task 10]; each owner card's
        distance is from this batch's owner, not from the reader
    """

    model_config = _FROZEN

    owner: HubOwnerCard
    batch: HubBatchCard
    description: str | None
    syllabus: str | None
    images: list[HubImage]
    enquiry_open: bool
    reviews: list[HubReview] = []
    interest_open: bool = False
    nearby: list[HubBatchResult] = []
    now_covering: PublicTopic | None = None
    street_address: str | None = None


class AreaOption(BaseModel):
    """One area the search form offers, by code, in both languages.

    :ivar code: The area code, as the ``district`` or ``upazila`` filter
        takes it
    :ivar en: The area's English name
    :ivar bn: The area's Bangla name
    """

    model_config = _FROZEN

    code: str
    en: str
    bn: str


class CityAreas(BaseModel):
    """A city corporation and the metropolitan thanas within it.

    :ivar city: The city corporation; choosing it covers all its thanas
    :ivar thanas: Its metropolitan thanas
    """

    model_config = _FROZEN

    city: AreaOption
    thanas: list[AreaOption]


class HubSearchFilters(BaseModel):
    """The structured filters a search applied.

    A filter that was blank, or a level outside the vocabulary, is None:
    it was ignored, so the echo does not claim otherwise.

    :ivar district: A district code
    :ivar upazila: An upazila, city corporation or metropolitan thana code
    :ivar subject: A subject tag
    :ivar level: A class level from the vocabulary
    :ivar days: Weekdays a weekly class must fall on, any one of them, as
        ``mon`` to ``sun`` in week order [Task 9]
    :ivar time: ``morning``, ``afternoon`` or ``evening``: when that class
        must start
    :ivar fee: The highest monthly fee, in whole taka, from a fixed set
    :ivar near: The visitor's place, ``lat,lng`` to two decimals, as they
        sent it [0051]; it is echoed in the page's own links and never
        stored
    :ivar km: How far from :attr:`near` to look, from a fixed set
    """

    model_config = _FROZEN

    district: str | None
    upazila: str | None
    subject: str | None
    level: str | None
    days: tuple[str, ...] = ()
    time: Literal["morning", "afternoon", "evening"] | None = None
    fee: int | None = None
    near: str | None = None
    km: int | None = None


@register_view
class HubSearchPage(BaseModel):
    """One page of search results.

    The form's area choices come with it: every district, and once a
    district is chosen, that district's upazilas and city corporations,
    each city corporation with its metropolitan thanas. They are public
    reference data, the same for every reader.

    :ivar query: The query as typed, for the search box
    :ivar filters: The filters applied
    :ivar districts: Every district, for the district choice
    :ivar upazilas: The chosen district's upazilas, else empty
    :ivar cities: The chosen district's city corporations, else empty
    :ivar show: ``teachers`` for a page of owners, ``batches`` for a page
        of batches [Task 9]
    :ivar results: The owners on this page, when showing teachers
    :ivar batch_results: The batches on this page, when showing batches
    :ivar page: This page's number, from 1
    :ivar pages: How many pages there are, at least 1
    :ivar total: How many owners, or batches, matched
    :ivar sort: The order applied: ``rating`` only while reviews are on,
        ``nearest`` only with a place, else ``fee`` or ``relevance``
    :ivar offers_sort: Whether the form offers the sort choice: only while
        reviews are on
    """

    model_config = _FROZEN

    query: str | None
    filters: HubSearchFilters
    districts: list[AreaOption]
    upazilas: list[AreaOption]
    cities: list[CityAreas]
    results: list[HubOwnerCard]
    page: int
    pages: int
    total: int
    sort: Literal["relevance", "rating", "fee", "nearest"] = "relevance"
    offers_sort: bool = False
    show: Literal["teachers", "batches"] = "teachers"
    batch_results: list[HubBatchResult] = []


class SitemapAlternate(BaseModel):
    """One language version of a sitemap URL.

    :ivar hreflang: ``en``, ``bn`` or ``x-default``
    :ivar href: The absolute URL
    """

    model_config = _FROZEN

    hreflang: str
    href: str


class SitemapUrl(BaseModel):
    """One page in the sitemap, with its language versions.

    :ivar loc: The absolute URL
    :ivar alternates: Every language version, this one included
    """

    model_config = _FROZEN

    loc: str
    alternates: list[SitemapAlternate]


@register_view
class HubSitemap(BaseModel):
    """Every public owner and batch page, in both locales.

    :ivar urls: The pages
    """

    model_config = _FROZEN

    urls: list[SitemapUrl]
