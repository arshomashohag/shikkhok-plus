"""Rendering the public hub's pages from registered view models.

**A page is rendered only from a model the privacy gate walks.**
:func:`page` and :func:`sitemap_xml` refuse any model not in
:func:`app.hub.public.registry.registered_views`, so a field can reach a
public page only by being on a model the gate has already checked against
the public forbidden set.

One Jinja2 environment, loaded once, with ``autoescape`` on and
``StrictUndefined``: every value is escaped on output, and a misspelt
variable is an error rather than an empty string on a cached page.

The one value inserted unescaped is the JSON-LD data block, which is
serialised here with ``<``, ``>`` and ``&`` written as JSON unicode escapes, so
no text an owner typed can close the ``<script>`` element it sits in.

The stylesheet's URL is computed from its content at import:
``/hub-assets/hub.<first 12 hex of its SHA-256>.css``. ``site/build.mjs``
copies the same file under the same name, and its test asserts the two
names agree.
"""

from __future__ import annotations

import datetime as dt
import functools
import hashlib
import json
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Final, TypeVar
from urllib.parse import urlencode

from jinja2 import Environment, FileSystemLoader, StrictUndefined
from markupsafe import Markup
from pydantic import BaseModel

from app.hub.public.messages import LOCALES, MESSAGES, Locale, t
from app.hub.public.queries import (
    CLASS_LEVELS,
    DISTANCES_KM,
    FEE_LIMITS,
    TIMES_OF_DAY,
)
from app.hub.public.ratings import month_label
from app.hub.public.registry import registered_views
from app.hub.public.settings import (
    MAP_TILES_PATH,
    MAPLIBRE_VERSION,
    PMTILES_VERSION,
    map_enabled,
    site_url,
    web_app_url,
)
from app.hub.public.views import (
    AreaOption,
    CityAreas,
    HubBatchCard,
    HubBatchPage,
    HubImage,
    HubOwnerCard,
    HubOwnerPage,
    HubReview,
    HubSearchPage,
    HubSitemap,
    PublicSeats,
)
from app.money import Money

__all__ = [
    "GUEST_REPORT_KINDS",
    "MAPLIBRE_SCRIPT",
    "MAPLIBRE_STYLESHEET",
    "MAPLIBRE_WORKER",
    "PMTILES_SCRIPT",
    "SCRIPT_FILE",
    "SCRIPT_PATH",
    "STYLESHEET_FILE",
    "STYLESHEET_PATH",
    "guest_report_page",
    "not_found_page",
    "page",
    "signed_in_report_href",
    "sitemap_xml",
    "too_many_page",
]

_HERE: Final[Path] = Path(__file__).parent

#: The one stylesheet every hub page links.
STYLESHEET_FILE: Final[Path] = _HERE / "static" / "hub.css"

#: Its public URL, named by its content so a change is a new URL.
STYLESHEET_PATH: Final[str] = (
    "/hub-assets/hub."
    + hashlib.sha256(STYLESHEET_FILE.read_bytes()).hexdigest()[:12]
    + ".css"
)

#: The hub's one script [0051]: "Use my location" and the map.
SCRIPT_FILE: Final[Path] = _HERE / "static" / "hub.js"

#: Its public URL, named by its content as the stylesheet is.
SCRIPT_PATH: Final[str] = (
    "/hub-assets/hub."
    + hashlib.sha256(SCRIPT_FILE.read_bytes()).hexdigest()[:12]
    + ".js"
)

#: The map libraries, under versioned names the site build writes from
#: the web app's npm install (``site/build.mjs``).
MAPLIBRE_DIR: Final[str] = f"/hub-assets/vendor/maplibre-gl-{MAPLIBRE_VERSION}"
MAPLIBRE_SCRIPT: Final[str] = f"{MAPLIBRE_DIR}/maplibre-gl.mjs"
MAPLIBRE_WORKER: Final[str] = f"{MAPLIBRE_DIR}/maplibre-gl-worker.mjs"
MAPLIBRE_STYLESHEET: Final[str] = f"{MAPLIBRE_DIR}/maplibre-gl.css"
PMTILES_SCRIPT: Final[str] = f"/hub-assets/vendor/pmtiles-{PMTILES_VERSION}/pmtiles.js"

#: The template each page model renders through. A model that is
#: registered but not listed here -- a card -- is not a page.
_PAGE_TEMPLATES: Final[dict[type[BaseModel], str]] = {
    HubOwnerPage: "owner.html",
    HubBatchPage: "batch.html",
    HubSearchPage: "search.html",
}

#: Weekday keys, Monday first, as ``PublicSlot.weekday`` counts.
_WEEKDAYS: Final[tuple[str, ...]] = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")

#: The same keys in the order a reader meets them: the Bangladeshi week,
#: Saturday to Friday, as the app's own schedules run. Display order only;
#: the ``day`` filter's values are :data:`WEEKDAYS` whatever the order.
_WEEK_SHOWN: Final[tuple[str, ...]] = ("sat", "sun", "mon", "tue", "wed", "thu", "fri")

#: The class levels the landing page offers as one-tap links, each a
#: ``level`` search: the levels families search by most often in the
#: listing vocabulary, not a count of anything a visitor did.
_BROWSE_LEVELS: Final[tuple[str, ...]] = (
    "ssc",
    "hsc",
    "admission",
    "class_5",
    "class_8",
    "o_level",
    "a_level",
)

#: At or below this many free seats a batch reads as nearly full.
_FEW_SEATS: Final[int] = 3

#: How far around a centre its "Directions" map looks, in kilometres: one
#: of the search's ``km`` choices, wide enough that the edge's rounding of
#: ``near`` to two decimals cannot push the centre's own pin out of it.
_DIRECTIONS_KM: Final[int] = 2

#: How much of a headline or description becomes the meta description.
_DESCRIPTION_LENGTH: Final[int] = 160

_ENV: Final[Environment] = Environment(
    loader=FileSystemLoader(_HERE / "templates"),
    autoescape=True,
    undefined=StrictUndefined,
    trim_blocks=True,
    lstrip_blocks=True,
    keep_trailing_newline=True,
)
_ENV.globals.update(
    t=t,
    locales=LOCALES,
    stylesheet=STYLESHEET_PATH,
    hub_script=SCRIPT_PATH,
    maplibre_stylesheet=MAPLIBRE_STYLESHEET,
    pmtiles_script=PMTILES_SCRIPT,
)


#: What :func:`_helpers`' ``by_name`` sorts: area choices, or city
#: corporations with their thanas, each named by its own choice.
_Named = TypeVar("_Named", AreaOption, CityAreas)


def _option_of(item: AreaOption | CityAreas) -> AreaOption:
    """Find the area choice that names an item.

    :param item: An area choice, or a city corporation with its thanas
    :return: The choice itself, or the city corporation's
    """
    return item.city if isinstance(item, CityAreas) else item


@dataclass(frozen=True, slots=True)
class _Meta:
    """What a page's head and chrome say about it.

    :ivar title: The ``<title>``
    :ivar description: The meta description
    :ivar canonical: The page's absolute URL
    :ivar alternates: ``(hreflang, href)`` for en, bn and x-default
    :ivar other_locale: The twin page's locale
    :ivar other_href: The twin page's path, for the language switch
    :ivar noindex: Whether crawlers are asked not to index the page
    :ivar json_ld: The escaped JSON-LD block, or None
    :ivar report_href: The report form's URL for this page, or None
    :ivar enquiry_href: The join-request form's URL for this page, or None
        unless the page's view says it is open to requests
    :ivar interest_href: The "I'm interested" screen's URL for a batch
        page [0049], or None unless the view says interest is open
    :ivar view_href: The counting image's path for an owner or batch page
        [0050], or None for search and for the owner's own preview, whose
        loads are not views
    """

    title: str
    description: str
    canonical: str
    alternates: tuple[tuple[str, str], ...]
    other_locale: Locale
    other_href: str
    noindex: bool
    json_ld: Markup | None
    report_href: str | None
    enquiry_href: str | None
    interest_href: str | None = None
    view_href: str | None = None


def _require_registered(view: BaseModel) -> None:
    """Refuse a model the privacy gate does not walk.

    :param view: The model about to be rendered
    :return: None
    :raises TypeError: The model's class is not registered
    """
    if type(view) not in registered_views():
        msg = f"{type(view).__name__} is not a registered public view model"
        raise TypeError(msg)


def _json_ld(data: dict[str, Any] | list[Any]) -> Markup:
    """Serialise a JSON data block so it cannot end its ``<script>``.

    For the JSON-LD block and the map's pins, both data blocks a browser
    never runs.

    :param data: The data
    :return: The JSON text, safe to insert as is
    """
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    for raw, escaped in (("<", "\\u003c"), (">", "\\u003e"), ("&", "\\u0026")):
        text = text.replace(raw, escaped)
    return Markup(text)  # noqa: S704 -- every markup character is escaped above


def _area(card: HubOwnerCard, locale: Locale) -> str | None:
    """Name where an owner teaches, in the page's locale.

    :param card: The owner card
    :param locale: The page's locale
    :return: The area, or None when the owner gave none
    """
    if card.area_names is None:
        return None
    return (card.area_names.en if locale == "en" else card.area_names.bn) or None


def _summary(text: str | None, fallback: str) -> str:
    """Cut a text to a meta description's length.

    :param text: The owner's own text, or None
    :param fallback: What to say when there is none
    :return: The description
    """
    flat = " ".join((text or "").split())
    if not flat:
        return fallback
    if len(flat) <= _DESCRIPTION_LENGTH:
        return flat
    return flat[: _DESCRIPTION_LENGTH - 1].rstrip() + "…"


def _search_query(view: HubSearchPage, page_number: int) -> str:
    """Build a search page's query string from what the search applied.

    Only the allowlisted keys, in a fixed order, and only those set, so
    one search has one URL. ``day`` is one comma-joined value in week
    order, as the edge writes it; ``show`` is written only for batches and
    ``sort`` only when it is not relevance.

    :param view: The search page
    :param page_number: The page to link to
    :return: ``?…``, or an empty string when nothing is set
    """
    pairs = [
        (key, value)
        for key, value in (
            ("q", view.query),
            ("district", view.filters.district),
            ("upazila", view.filters.upazila),
            ("subject", view.filters.subject),
            ("level", view.filters.level),
            *_batch_filter_pairs(view),
            ("sort", None if view.sort == "relevance" else view.sort),
            ("page", str(page_number) if page_number > 1 else None),
        )
        if value
    ]
    return "?" + urlencode(pairs) if pairs else ""


def _batch_filter_pairs(view: HubSearchPage) -> list[tuple[str, str | None]]:
    """List the search's later keys [Task 9, 0051], in their fixed order.

    :param view: The search page
    :return: ``(key, value)``, a value None when that key is unset
    """
    filters = view.filters
    return [
        ("day", ",".join(filters.days) or None),
        ("time", filters.time),
        ("fee", None if filters.fee is None else str(filters.fee)),
        ("show", "batches" if view.show == "batches" else None),
        ("near", filters.near),
        ("km", None if filters.km is None else str(filters.km)),
    ]


def _links(path: str, locale: Locale) -> tuple[str, tuple[tuple[str, str], ...]]:
    """Build a page's canonical URL and its language alternates.

    :param path: The path below ``/hub/{locale}``, with any query string
    :param locale: The page's locale
    :return: The canonical URL and ``(hreflang, href)`` pairs
    """
    origin = site_url()
    href = {each: f"{origin}/hub/{each}{path}" for each in LOCALES}
    alternates = (
        *((each, href[each]) for each in LOCALES),
        ("x-default", href["en"]),
    )
    return href[locale], alternates


#: What a visitor with no account may report: every report link but a
#: photo's goes to the guest form. Restated from
#: ``app.moderation.vocab.GUEST_TARGET_KINDS``, which the public import gate
#: forbids here; ``tests/moderation/test_guest_reports.py`` asserts the two
#: are equal.
GUEST_REPORT_KINDS: Final[frozenset[str]] = frozenset(
    {"owner_listing", "batch_listing", "review", "reply"}
)


def signed_in_report_href(kind: str, report_id: object) -> str:
    """Build the signed-in report screen's URL for one target [R2].

    The web app's ``/ui/hub-report``, which asks a signed-out visitor to
    sign in and which the Android app claims as an app link.

    :param kind: ``owner_listing``, ``batch_listing``, ``media``, ``review``
        or ``reply``; a reply is reported by its review's id
    :param report_id: The id ``POST /v1/hub/reports`` expects
    :return: The URL on the web app
    """
    query = urlencode({"kind": kind, "id": str(report_id)})
    return f"{web_app_url()}/ui/hub-report?{query}"


def _report_href(kind: str, report_id: object, locale: Locale) -> str:
    """Build the report link for one listing, photo, review or reply.

    A listing, a batch, a review and a reply link to the form anyone may
    use without an account (owner decision, 2026-11-29), which offers the
    signed-in screen in its turn. A photo is reported from an account, so
    its link is the signed-in screen's.

    :param kind: ``owner_listing``, ``batch_listing``, ``media``, ``review``
        or ``reply``; a reply is reported by its review's id
    :param report_id: The id either report endpoint expects [R2]
    :param locale: The page's locale, which the form keeps
    :return: The URL on the web app's host
    """
    if kind not in GUEST_REPORT_KINDS:
        return signed_in_report_href(kind, report_id)
    query = urlencode({"kind": kind, "id": str(report_id), "lang": locale})
    return f"{web_app_url()}/report?{query}"


def guest_report_page(
    locale: Locale,
    *,
    kind: str | None,
    target_id: uuid.UUID | None,
    reasons: Sequence[str],
    notice: str | None,
    done: bool,
    values: dict[str, str],
    action: str,
    signed_in_href: str | None,
) -> str:
    """Render the report form for a visitor with no account, or its answer.

    Not a public page model: it shows nothing about the target but its
    kind, so nothing here reads a view or needs the privacy gate. The
    stylesheet is named on the site's origin, as the owner's preview names
    it, because the form is served on the app host.

    :param locale: The page's locale
    :param kind: The target's kind, or None when the link named none, which
        shows the notice and no form
    :param target_id: The target's public id, or None with ``kind``
    :param reasons: The reasons to offer, in order
    :param notice: A message key to show above the form, or None
    :param done: Show the thank-you page instead of the form
    :param values: What the visitor typed, kept across a refusal
    :param action: The form's own path
    :param signed_in_href: The signed-in report screen for this target
    :return: The HTML
    """

    def m(key: str, **fields: object) -> str:
        """Look up one message in the page's locale.

        :param key: The message key
        :param fields: The message's fields
        :return: The text
        """
        return t(key, locale, **fields)

    return _ENV.get_template("report.html").render(
        locale=locale,
        m=m,
        stylesheet=site_url() + STYLESHEET_PATH,
        hub_home=f"{site_url()}/hub/{locale}",
        origin=site_url(),
        kind=kind,
        target_id=target_id,
        reasons=reasons,
        notice=notice,
        done=done,
        values=values,
        action=action,
        signed_in_href=signed_in_href,
    )


def _enquiry_href(owner_slug: str, batch_id: uuid.UUID | None) -> str:
    """Build the join-request form's URL for an owner, or one of its batches.

    :param owner_slug: The owner's public slug
    :param batch_id: The batch the request is for, or None for the owner
    :return: The URL on the web app, ``owner`` then any ``batch``
    """
    pairs = [("owner", owner_slug)]
    if batch_id is not None:
        pairs.append(("batch", str(batch_id)))
    return f"{web_app_url()}/ui/hub-enquiry?{urlencode(pairs)}"


def _interest_href(owner_slug: str, batch_id: uuid.UUID) -> str:
    """Build the "I'm interested" screen's URL for one batch [0049].

    :param owner_slug: The owner's public slug
    :param batch_id: The batch
    :return: The URL on the web app, ``owner`` then ``batch``
    """
    query = urlencode([("owner", owner_slug), ("batch", str(batch_id))])
    return f"{web_app_url()}/ui/hub-interest?{query}"


def _ld_image(images: Sequence[HubImage]) -> str | None:
    """Name a page's first approved photo for its structured data.

    Its ``src`` -- the 960 variant, else the largest -- on the site's
    origin: a public page names it relative to the site, and the preview
    already names it there. A photo awaiting review, which only the preview
    shows, is never named.

    :param images: The page's photos, in order
    :return: The absolute URL, or None when there is no approved photo
    """
    for image in images:
        if not image.awaiting_review:
            src = image.src
            return site_url() + src if src.startswith("/") else src
    return None


def _owner_ld(view: HubOwnerPage, url: str, locale: Locale) -> dict[str, Any]:
    """Describe an owner as a schema.org ``EducationalOrganization``.

    :param view: The owner page
    :param url: The page's canonical URL
    :param locale: The page's locale
    :return: The structured data
    """
    data: dict[str, Any] = {
        "@context": "https://schema.org",
        "@type": "EducationalOrganization",
        "name": view.owner.public_name,
        "url": url,
    }
    if view.headline:
        data["description"] = view.headline
    image = _ld_image(view.images)
    if image:
        data["image"] = image
    if view.public_contact_phone:
        data["telephone"] = view.public_contact_phone
    area = _area(view.owner, locale)
    if area or view.street_address:
        address: dict[str, str] = {"@type": "PostalAddress", "addressCountry": "BD"}
        if area:
            address["addressLocality"] = area
        if view.street_address:
            address["streetAddress"] = view.street_address
        data["address"] = address
    return data


def _meta(view: BaseModel, locale: Locale, *, preview: bool) -> _Meta:
    """Work out a page's head, links and structured data.

    :param view: An owner, batch or search page
    :param locale: The page's locale
    :param preview: Whether this is the owner's own preview
    :return: The page's meta
    """
    other: Locale = "bn" if locale == "en" else "en"

    def m(key: str, **fields: object) -> str:
        """Look up one message in the page's locale.

        :param key: The message key
        :param fields: The message's fields
        :return: The text
        """
        return t(key, locale, **fields)

    hub = m("hub_name")
    json_ld: Markup | None = None
    report: str | None = None
    enquiry: str | None = None
    interest: str | None = None
    counted: str | None = None
    if isinstance(view, HubOwnerPage):
        owner = view.owner
        path = f"/t/{owner.slug}"
        canonical, alternates = _links(path, locale)
        title = f"{owner.public_name} · {hub}"
        fallback = m("owner_description", name=owner.public_name)
        description = _summary(view.headline or view.bio, fallback)
        json_ld = _json_ld(_owner_ld(view, canonical, locale))
        report = _report_href("owner_listing", owner.report_id, locale)
        if view.enquiry_open:
            enquiry = _enquiry_href(owner.slug, None)
        counted = f"/hub/v/o/{owner.report_id}.gif"
        noindex = preview
    elif isinstance(view, HubBatchPage):
        owner, batch = view.owner, view.batch
        path = f"/t/{owner.slug}/{batch.slug}"
        canonical, alternates = _links(path, locale)
        owner_url, _ = _links(f"/t/{owner.slug}", locale)
        title = f"{batch.public_title} · {owner.public_name} · {hub}"
        fallback = m(
            "batch_description", title=batch.public_title, name=owner.public_name
        )
        description = _summary(view.description, fallback)
        course: dict[str, Any] = {
            "@context": "https://schema.org",
            "@type": "Course",
            "name": batch.public_title,
            "url": canonical,
            "provider": {
                "@type": "EducationalOrganization",
                "name": owner.public_name,
                "url": owner_url,
            },
        }
        if view.description:
            course["description"] = view.description
        image = _ld_image(view.images)
        if image:
            course["image"] = image
        json_ld = _json_ld(course)
        report = _report_href("batch_listing", batch.report_id, locale)
        if view.enquiry_open:
            enquiry = _enquiry_href(owner.slug, batch.report_id)
        if view.interest_open:
            interest = _interest_href(owner.slug, batch.report_id)
        counted = f"/hub/v/b/{batch.report_id}.gif"
        noindex = preview
    elif isinstance(view, HubSearchPage):
        path = _search_query(view, view.page)
        canonical, alternates = _links(path, locale)
        title = f"{m('search_title')} · {hub}"
        description = m("search_description")
        noindex = True
    else:
        msg = f"{type(view).__name__} is not a page"
        raise ValueError(msg)
    return _Meta(
        title=title,
        description=description,
        canonical=canonical,
        alternates=alternates,
        other_locale=other,
        other_href=f"/hub/{other}{path}",
        noindex=noindex,
        json_ld=json_ld,
        report_href=report,
        enquiry_href=enquiry,
        interest_href=interest,
        view_href=None if preview else counted,
    )


def _helpers(locale: Locale) -> dict[str, Any]:
    """Build the functions a page template calls, bound to its locale.

    :param locale: The page's locale
    :return: The template's helper functions
    """

    def m(key: str, **fields: object) -> str:
        """Look up one message in the page's locale.

        :param key: The message key
        :param fields: The message's fields
        :return: The text
        """
        return t(key, locale, **fields)

    def label(prefix: str, value: str) -> str:
        """Name one vocabulary value, or show it as stored if unknown.

        :param prefix: The vocabulary's key prefix, e.g. ``hub_level_``
        :param value: The stored value
        :return: The label
        """
        key = f"{prefix}{value}"
        return t(key, locale) if key in MESSAGES else value

    def labels(prefix: str, values: list[str]) -> str:
        """Name several vocabulary values, comma separated.

        :param prefix: The vocabulary's key prefix
        :param values: The stored values
        :return: The labels
        """
        return ", ".join(label(prefix, value) for value in values)

    def clock(hhmm: str) -> str:
        """Say a class time as the app does: ``7:00 pm``.

        Twelve-hour with ``am``/``pm`` in both locales, the rule the app
        and the web client follow (``Numerals``, ``formatClock``), so a
        time on the hub reads the same as on the batch's own screen.

        :param hhmm: ``HH:MM``
        :return: The time
        """
        hour, minute = int(hhmm[:2]), hhmm[3:5]
        return f"{hour % 12 or 12}:{minute} {'pm' if hour >= 12 else 'am'}"

    def weekday(number: int) -> str:
        """Name a weekday, Monday as 0.

        :param number: The weekday
        :return: Its short name
        """
        return t(f"weekday_{_WEEKDAYS[number]}", locale)

    def area(card: HubOwnerCard) -> str | None:
        """Name where an owner teaches.

        :param card: The owner card
        :return: The area, or None
        """
        return _area(card, locale)

    def area_name(option: AreaOption) -> str:
        """Name an area choice in the page's locale.

        :param option: The choice
        :return: Its name
        """
        return option.en if locale == "en" else option.bn

    def by_name(options: Sequence[_Named]) -> list[_Named]:
        """Order area choices by their name in the page's locale.

        :param options: Area choices, or city corporations with their thanas
        :return: The same, sorted
        """
        return sorted(options, key=lambda item: area_name(_option_of(item)))

    def report_photo(image: HubImage) -> str:
        """Build the report form's URL for one photo.

        :param image: The photo
        :return: The URL, ``kind=media`` with the photo's id
        """
        return _report_href("media", image.media_id, locale)

    def report_review(review: HubReview) -> str:
        """Build the report form's URL for one review.

        :param review: The review
        :return: The URL, ``kind=review`` with the review's id
        """
        return _report_href("review", review.review_id, locale)

    def report_reply(review: HubReview) -> str:
        """Build the report form's URL for a review's reply.

        :param review: The review the reply answers
        :return: The URL, ``kind=reply`` with the review's id
        """
        return _report_href("reply", review.review_id, locale)

    def directions(card: HubOwnerCard) -> str | None:
        """Link a centre's street address to the hub's own map [0051].

        The search page's map, around the owner's grid-cell centre -- the
        place the card already publishes, never a finer point -- nearest
        first, so the owner's own pin leads the list beside it. Nothing
        third-party is linked, so no map provider learns who looked, as the
        map itself promises. None without a place or with the map off: a
        search page drawing no map gives no directions.

        :param card: The owner card
        :return: The search page's path and query, or None
        """
        if card.place is None or not map_enabled():
            return None
        query = urlencode(
            {
                "near": f"{card.place.lat},{card.place.lng}",
                "km": _DIRECTIONS_KM,
                "sort": "nearest",
            }
        )
        return f"/hub/{locale}?{query}"

    def seats_line(seats: PublicSeats) -> str:
        """Say how many seats are free, or that the batch is full.

        :param seats: The batch's seats
        :return: The line
        """
        if seats.free == 0:
            return t("seats_full", locale, total=seats.capacity)
        return t("seats_free_of", locale, free=seats.free, total=seats.capacity)

    def seats_updated(seats: PublicSeats) -> str:
        """Say when the owner last changed the seats: the day and month.

        :param seats: The batch's seats
        :return: The line, its day in Latin digits as the app writes them
        """
        day = seats.updated_on
        month = t(f"month_{day.month}", locale)
        return t("seats_updated", locale, date=f"{day.day} {month} {day.year}")

    def seats_level(seats: PublicSeats) -> str:
        """Name how full a batch is, for its colour: full, few or open.

        :param seats: The batch's seats
        :return: ``full`` at none free, ``few`` at three or fewer, else
            ``open``
        """
        if seats.free == 0:
            return "full"
        return "few" if seats.free <= _FEW_SEATS else "open"

    def distance(half_km: int, key: str = "distance_about") -> str:
        """Say how far a listing is, to the half kilometre [0051].

        :param half_km: The distance in half kilometres, at least 1
        :param key: ``distance_about`` (from the reader) or
            ``distance_from_here`` (from the batch a page is about)
        :return: ``about 1.5 km away``, by integer operations
        """
        km = f"{half_km // 2}.5" if half_km % 2 else str(half_km // 2)
        return t(key, locale, km=km)

    def month_of(month: dt.date) -> str:
        """Name a month and its year, never a day [0052].

        :param month: Any day of the month
        :return: ``Nov 2026``, as review months are named
        """
        return month_label(month, locale)

    def fee_limit(taka: int) -> str:
        """Name a fee filter's choice: up to that monthly fee [Task 9].

        :param taka: The limit, in whole taka
        :return: The label, its amount as the money module formats it
        """
        return t("search_fee_upto", locale, amount=Money(str(taka)).format(locale))

    def admissions(value: str) -> str:
        """Name a batch's admissions as its badge says it.

        :param value: ``open``, ``waitlist`` or ``closed``
        :return: ``Admissions open`` and the like, or the vocabulary's
            label for a value the badge has no words for
        """
        key = f"admissions_{value}"
        if key in MESSAGES:
            return t(key, locale)
        return (
            f"{t('batch_admissions', locale)}: {label('hub_batch_admissions_', value)}"
        )

    def title(batch: HubBatchCard) -> str:
        """Name a batch by its public title, never by ``batch.name``.

        :param batch: The batch card
        :return: Its title, or a placeholder while a draft has none
        """
        return batch.public_title or t("batch_untitled", locale)

    return {
        "m": m,
        "label": label,
        "labels": labels,
        "weekday": weekday,
        "clock": clock,
        "area": area,
        "area_name": area_name,
        "by_name": by_name,
        "report_photo": report_photo,
        "report_review": report_review,
        "report_reply": report_reply,
        "title": title,
        "admissions": admissions,
        "seats_line": seats_line,
        "seats_updated": seats_updated,
        "seats_level": seats_level,
        "distance": distance,
        "directions": directions,
        "fee_limit": fee_limit,
        "month_of": month_of,
    }


@dataclass(frozen=True, slots=True)
class _Map:
    """What the search page's map needs, when it draws one [0051].

    :ivar tiles: The basemap's path on this site
    :ivar library: The map library, an ES module hub.js imports
    :ivar worker: The map library's worker, a module worker
    :ivar pins: The pins as an escaped JSON data block
    :ivar shown: How many of the page's results have a pin
    :ivar total: How many results the page lists
    """

    tiles: str
    library: str
    worker: str
    pins: Markup
    shown: int
    total: int


def _map(view: HubSearchPage, locale: Locale) -> _Map | None:
    """Build the map's pins from this page's results, or say there is none.

    A pin is a listing's grid-cell centre -- never an address -- with its
    name, link and area, so the map shows nothing the list beside it does
    not. Listings in one grid cell share one pin, which names every one of
    them, and each carries its number in the list, so the numbered pin
    and the numbered card are the same result [redesign v2]. No pin, or the
    map switched off, means no map and no map script.

    :param view: The search page
    :param locale: The page's locale
    :return: The map, or None
    """
    if not map_enabled():
        return None
    places: list[tuple[str, str, int, str, str, str]] = []
    if view.show == "batches":
        for number, result in enumerate(view.batch_results, start=1):
            owner, batch = result.owner, result.batch
            if owner.place is None:
                continue
            places.append(
                (
                    owner.place.lat,
                    owner.place.lng,
                    number,
                    batch.public_title or owner.public_name,
                    f"/hub/{locale}/t/{owner.slug}/{batch.slug}",
                    owner.public_name,
                )
            )
        total = len(view.batch_results)
    else:
        for number, card in enumerate(view.results, start=1):
            if card.place is None:
                continue
            places.append(
                (
                    card.place.lat,
                    card.place.lng,
                    number,
                    card.public_name,
                    f"/hub/{locale}/t/{card.slug}",
                    _area(card, locale) or "",
                )
            )
        total = len(view.results)
    if not places:
        return None
    cells: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for lat, lng, number, name, href, detail in places:
        cells.setdefault((lat, lng), []).append(
            {"number": number, "name": name, "href": href, "detail": detail}
        )
    pins = [
        {
            "lat": lat,
            "lng": lng,
            "label": t(
                "map_pin",
                locale,
                numbers=", ".join(str(item["number"]) for item in items),
                names="; ".join(str(item["name"]) for item in items),
            ),
            "items": items,
        }
        for (lat, lng), items in cells.items()
    ]
    return _Map(
        tiles=MAP_TILES_PATH,
        library=MAPLIBRE_SCRIPT,
        worker=MAPLIBRE_WORKER,
        pins=_json_ld(pins),
        shown=len(places),
        total=total,
    )


@dataclass(frozen=True, slots=True)
class _Fix:
    """One link a page offers: a filter to drop, or a wider search.

    :ivar label: What the link says
    :ivar href: The search it opens, from its first page
    """

    label: str
    href: str


@dataclass(frozen=True, slots=True)
class _Applied:
    """One filter a search applied, as a removable chip [redesign v2].

    :ivar kind: ``area``, ``level``, ``subject``, ``days``, ``time``,
        ``fee`` or ``km``
    :ivar label: The filter as the page names it
    :ivar remove: The same search without it
    """

    kind: str
    label: str
    remove: str


@dataclass(frozen=True, slots=True)
class _Empty:
    """What a page with no results says, and the fixes it offers.

    :ivar title: The heading, naming the cause where one filter is it
    :ivar body: One line under it, or None
    :ivar fixes: One-tap changes to the search, the likeliest first
    """

    title: str
    body: str | None
    fixes: tuple[_Fix, ...]


def _changed(view: HubSearchPage, locale: Locale, **changes: Any) -> str:
    """Link to the same search with some of its filters changed.

    Built from the search's own query string, so the link names nothing
    the page's own URL could not; it opens on the first page.

    :param view: The search page
    :param locale: The page's locale
    :param changes: ``query`` and any :class:`HubSearchFilters` fields
    :return: The search page's path and query
    """
    update: dict[str, Any] = {"page": 1}
    if "query" in changes:
        update["query"] = changes.pop("query")
    update["filters"] = view.filters.model_copy(update=changes)
    return f"/hub/{locale}" + _search_query(view.model_copy(update=update), 1)


def _area_label(view: HubSearchPage, code: str, locale: Locale) -> str:
    """Name an area code from the choices the page already carries.

    :param view: The search page
    :param code: A district, upazila, city corporation or thana code
    :param locale: The page's locale
    :return: Its name, or the code itself when the page has no choice for it
    """
    options = [
        *view.districts,
        *view.upazilas,
        *(area for city in view.cities for area in (city.city, *city.thanas)),
    ]
    for option in options:
        if option.code == code:
            return option.en if locale == "en" else option.bn
    return code


def _applied(view: HubSearchPage, locale: Locale) -> list[_Applied]:
    """List the filters a search applied, each with the link that drops it.

    The area counts once: its most specific choice, whose removal widens
    to the district rather than to the whole country.

    :param view: The search page
    :param locale: The page's locale
    :return: The chips, in the form's order
    """
    filters = view.filters
    chips: list[_Applied] = []

    def add(kind: str, label: str, **changes: Any) -> None:
        """Add one chip.

        :param kind: The filter's kind
        :param label: Its name on the page
        :param changes: What removing it changes
        :return: None
        """
        chips.append(_Applied(kind, label, _changed(view, locale, **changes)))

    if filters.upazila is not None:
        add("area", _area_label(view, filters.upazila, locale), upazila=None)
    elif filters.district is not None:
        add("area", _area_label(view, filters.district, locale), district=None)
    if filters.level is not None:
        key = f"hub_level_{filters.level}"
        add("level", t(key, locale) if key in MESSAGES else filters.level, level=None)
    if filters.subject is not None:
        add("subject", filters.subject, subject=None)
    if filters.days:
        names = ", ".join(t(f"weekday_{day}", locale) for day in filters.days)
        add("days", names, days=())
    if filters.time is not None:
        add("time", t(f"search_time_{filters.time}", locale), time=None)
    if filters.fee is not None:
        amount = Money(str(filters.fee)).format(locale)
        add("fee", t("search_fee_upto", locale, amount=amount), fee=None)
    if filters.km is not None:
        add("km", t("search_km_within", locale, km=filters.km), km=None)
    return chips


def _larger(choices: Sequence[int], current: int) -> int | None:
    """Find the next choice above the current one, if there is one.

    :param choices: A filter's fixed choices, smallest first
    :param current: The applied choice
    :return: The next larger choice, or None at the largest
    """
    return next((choice for choice in choices if choice > current), None)


def _empty(
    view: HubSearchPage, locale: Locale, chips: list[_Applied], *, landing: bool
) -> _Empty | None:
    """Say why a search found nothing, as far as the search itself shows.

    One applied filter, with no words typed, is named as the cause, since
    nothing else narrowed the list; with more, the page says so and offers
    each removal. A fresh hub with no listings says that, never "nothing
    matched" [redesign v2].

    :param view: The search page
    :param locale: The page's locale
    :param chips: The applied filters
    :param landing: Whether nothing has been searched yet
    :return: The empty state, or None when there are results
    """
    if view.total > 0:
        return None
    if landing or (not chips and view.query is None):
        return _Empty(
            t("empty_landing_title", locale), t("empty_landing_body", locale), ()
        )
    filters = view.filters
    fixes: list[_Fix] = []
    if not chips:
        return _Empty(
            t("empty_query_title", locale, query=view.query),
            t("empty_query_body", locale),
            (_Fix(t("fix_clear_query", locale), _changed(view, locale, query=None)),),
        )
    if len(chips) > 1:
        fixes = [
            _Fix(t("fix_remove", locale, label=chip.label), chip.remove)
            for chip in chips
        ]
        title = t("empty_many_title", locale)
        body: str | None = t("empty_many_body", locale)
    else:
        (chip,) = chips
        body = None if view.query else t("empty_one_body", locale)
        if chip.kind == "km" and filters.km is not None:
            title = t("empty_km_title", locale, km=filters.km)
            wider = _larger(DISTANCES_KM, filters.km)
            if wider is not None:
                fixes.append(
                    _Fix(
                        t("fix_widen_km", locale, km=wider),
                        _changed(view, locale, km=wider),
                    )
                )
            fixes.append(_Fix(t("search_any_km", locale), chip.remove))
        elif chip.kind == "fee" and filters.fee is not None:
            amount = Money(str(filters.fee)).format(locale)
            title = t("empty_fee_title", locale, amount=amount)
            higher = _larger(FEE_LIMITS, filters.fee)
            if higher is not None:
                raised = Money(str(higher)).format(locale)
                fixes.append(
                    _Fix(
                        t("fix_raise_fee", locale, amount=raised),
                        _changed(view, locale, fee=higher),
                    )
                )
            fixes.append(_Fix(t("search_any_fee", locale), chip.remove))
        elif chip.kind == "area":
            title = t("empty_area_title", locale, area=chip.label)
            if filters.upazila is not None and filters.district is not None:
                district = _area_label(view, filters.district, locale)
                fixes.append(
                    _Fix(t("fix_whole_district", locale, name=district), chip.remove)
                )
            else:
                fixes.append(
                    _Fix(
                        t("fix_all_districts", locale),
                        _changed(view, locale, district=None, upazila=None),
                    )
                )
        else:
            key = {
                "level": "empty_level_title",
                "subject": "empty_subject_title",
                "days": "empty_days_title",
                "time": "empty_time_title",
            }[chip.kind]
            field = {"level": "level", "subject": "subject", "days": "days"}.get(
                chip.kind, "time"
            )
            title = t(key, locale, **{field: chip.label})
            fixes.append(_Fix(t("fix_remove", locale, label=chip.label), chip.remove))
    if view.query is not None:
        fixes.append(
            _Fix(t("fix_clear_query", locale), _changed(view, locale, query=None))
        )
    return _Empty(title, body, tuple(fixes))


def _search_context(view: HubSearchPage, locale: Locale) -> dict[str, Any]:
    """Build what only the search page needs: its filters and its pager.

    A district or area the form's choices already show is carried by its
    select; any other applied filter rides along as a hidden input, so
    searching again from the box keeps it.

    :param view: The search page
    :param locale: The page's locale
    :return: The extra template context
    """
    base = f"/hub/{locale}"
    shown = {
        "district": {area.code for area in view.districts},
        "upazila": {area.code for area in view.upazilas}
        | {area.code for city in view.cities for area in (city.city, *city.thanas)},
        "level": set(CLASS_LEVELS),
    }
    filters = view.filters
    applied = {
        key: value
        for key, value in (
            ("district", filters.district),
            ("upazila", filters.upazila),
            ("subject", filters.subject),
            ("level", filters.level),
        )
        if value is not None
    }
    hidden = [
        (key, value)
        for key, value in applied.items()
        if value not in shown.get(key, set())
    ]
    # The visitor's place has no field of its own: it rides along, so a
    # new search from the form keeps its distances [0051].
    if filters.near is not None:
        hidden.append(("near", filters.near))
    batch_filters = [
        (key, value)
        for key, value in _batch_filter_pairs(view)
        if value and key not in {"near", "show"}
    ]
    # Clearing the filters keeps what was typed, how it is sorted, what is
    # shown and the visitor's place.
    kept = [
        (key, value)
        for key, value in (
            ("q", view.query),
            ("show", "batches" if view.show == "batches" else None),
            ("near", filters.near),
            ("sort", None if view.sort == "relevance" else view.sort),
        )
        if value
    ]
    clear = base + ("?" + urlencode(kept) if kept else "")
    # Teachers or batches is a pair of links above the list, so the form
    # carries a page of batches along with it [redesign v2].
    if view.show == "batches":
        hidden.append(("show", "batches"))
    # Past the end, "previous" is the last page that has results.
    previous = min(view.page - 1, view.pages) if view.page > 1 else None
    following = view.page + 1 if view.page < view.pages else None
    # Nothing searched yet: the page leads with the hero and the browse
    # links, and lists every published owner below them.
    landing = (
        not applied
        and not batch_filters
        and view.filters.near is None
        and view.show == "teachers"
        and view.query is None
        and view.page == 1
        and view.sort == "relevance"
    )
    chips = _applied(view, locale)
    switched = view.model_copy(
        update={"show": "teachers" if view.show == "batches" else "batches", "page": 1}
    )
    return {
        "hidden_filters": hidden,
        "filtered": bool(applied or batch_filters),
        "weekdays": _WEEK_SHOWN,
        "times_of_day": TIMES_OF_DAY,
        "fee_limits": FEE_LIMITS,
        "distances_km": DISTANCES_KM,
        "landing": landing,
        "chips": chips,
        "empty": _empty(view, locale, chips, landing=landing),
        "show_href": {
            view.show: base + _search_query(view.model_copy(update={"page": 1}), 1),
            switched.show: base + _search_query(switched, 1),
        },
        "levels": CLASS_LEVELS,
        "browse_levels": _BROWSE_LEVELS,
        "clear_href": clear,
        "map": _map(view, locale),
        # "Use my location" and the map need the script; nothing else does.
        "search_script": True,
        "previous_href": None
        if previous is None
        else base + _search_query(view, previous),
        "next_href": None
        if following is None
        else base + _search_query(view, following),
    }


def page(
    view: BaseModel, template: str, locale: Locale, *, preview: bool = False
) -> str:
    """Render a public page from its registered view model.

    :param view: An owner, batch or search page model
    :param template: The page's template, which must be its model's
    :param locale: The page's locale
    :param preview: Render the owner's own preview: a banner, noindex, and
        the stylesheet named on the site's origin, since the preview is shown
        on the app host, which serves no ``/hub-assets/`` [R11]
    :return: The HTML
    :raises TypeError: The model is not registered with the privacy gate
    :raises ValueError: The model is not a page, or not this template's
    """
    _require_registered(view)
    if _PAGE_TEMPLATES.get(type(view)) != template:
        msg = f"{type(view).__name__} does not render through {template}"
        raise ValueError(msg)
    context: dict[str, Any] = {
        "view": view,
        "locale": locale,
        "meta": _meta(view, locale, preview=preview),
        "preview": preview,
        "web_app": web_app_url(),
        **_helpers(locale),
    }
    if preview:
        context["stylesheet"] = site_url() + STYLESHEET_PATH
    if isinstance(view, HubSearchPage):
        context.update(_search_context(view, locale))
    return _ENV.get_template(template).render(context)


def sitemap_xml(view: HubSitemap) -> str:
    """Render the sitemap from its registered view model.

    :param view: The sitemap
    :return: The XML
    :raises TypeError: The model is not registered with the privacy gate
    """
    _require_registered(view)
    return _ENV.get_template("sitemap.xml").render(view=view)


@functools.cache
def not_found_page() -> str:
    """Render the one 404 page every hidden or missing page answers.

    Built once and echoing nothing from the request -- no locale, no slug
    -- so a draft, a suspended listing and a slug nobody ever used are
    indistinguishable byte for byte.

    :return: The HTML
    """
    return _ENV.get_template("not_found.html").render()


@functools.cache
def too_many_page() -> str:
    """Render the page a read over the per-network ceiling answers.

    :return: The HTML
    """
    return _ENV.get_template("too_many.html").render()
