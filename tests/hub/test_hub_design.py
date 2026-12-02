"""The public hub's v2 design, held mechanically (redesign v2).

The stylesheet's tokens may not drift from the shipped v2 values in
``web/src/styles/tokens.css``; a map pin's contrast against the map is
computed here, not estimated; and the rendering rules the redesign set --
results first behind a "Filters (n)" disclosure, zero results that name
their cause, numbered pins, the batch page's reading order, Latin digits
on Bangla pages -- are asserted on pages rendered from view models built
here, with no database.
"""

from __future__ import annotations

import datetime as dt
import re
import uuid
from pathlib import Path
from typing import Final

import pytest
from markupsafe import escape

from app.hub.public import render
from app.hub.public.messages import LOCALES, MESSAGES, t
from app.hub.public.queries import in_week_order
from app.hub.public.settings import HUB_MAP_ENV, WEB_APP_URL_ENV
from app.hub.public.views import (
    AreaNames,
    AreaOption,
    HubBatchCard,
    HubBatchPage,
    HubBatchResult,
    HubOwnerCard,
    HubSearchFilters,
    HubSearchPage,
    PublicPlace,
    PublicSeats,
    PublicSlot,
)
from app.money import Money

ROOT: Final[Path] = Path(__file__).resolve().parents[2]
TOKENS: Final[Path] = ROOT / "web" / "src" / "styles" / "tokens.css"
WEB_APP: Final[str] = "https://app.example.test"
BANGLA_DIGIT: Final[re.Pattern[str]] = re.compile(f"[{chr(0x09E6)}-{chr(0x09EF)}]")


def _block(css: str, selector: str) -> dict[str, str]:
    """Read the custom properties of the first rule with this selector.

    :param css: A stylesheet
    :param selector: The rule's selector, exactly as written
    :return: Property name to value, quotes normalised to double
    """
    start = css.index(selector + " {")
    body = css[start : css.index("}", start)]
    return {
        name: " ".join(value.replace("'", '"').split())
        for name, value in re.findall(r"(--[\w-]+):\s*([^;]+);", body)
    }


def _hub_css() -> str:
    """Read the hub's stylesheet.

    :return: Its text
    """
    return render.STYLESHEET_FILE.read_text(encoding="utf-8")


@pytest.mark.parametrize(
    ("hub_selector", "tokens_selector"),
    [
        (":root", ":root"),
        (':root:not([data-theme="light"])', ":root:not([data-theme='light'])"),
    ],
)
def test_tokens_match_the_shipped_v2_values(
    hub_selector: str, tokens_selector: str
) -> None:
    """Every token the hub shares with tokens.css holds its value, light and dark."""
    hub = _block(_hub_css(), hub_selector)
    shipped = _block(TOKENS.read_text(encoding="utf-8"), tokens_selector)
    shared = sorted(set(hub) & set(shipped))
    assert len(shared) >= 25 if hub_selector == ":root" else len(shared) >= 20
    assert {name: hub[name] for name in shared} == {
        name: shipped[name] for name in shared
    }


#: The type scale's five steps, as tokens.css and Android's Type.kt.
_TYPE_STEPS: Final = {
    "--fs-meta": "0.8125rem",
    "--fs-body": "1rem",
    "--fs-section": "1.25rem",
    "--fs-title": "1.625rem",
    "--fs-money": "2rem",
}

#: The wordmark is a logo lockup, sized as a logo is, not text on the scale.
_WORDMARK: Final = (".brand",)


def test_every_font_size_is_a_step_of_the_type_scale() -> None:
    """The hub uses the app's five sizes and no others.

    It had grown eleven, several a point apart. A new rule cannot add a
    sixth by writing ``font-size: 0.875rem``: the web client and Android
    refuse the same.
    """
    css = _hub_css()
    root = _block(css, ":root")
    assert {name: root[name] for name in _TYPE_STEPS} == _TYPE_STEPS
    plain = re.sub(r"/\*.*?\*/", "", css, flags=re.DOTALL)
    off = []
    for rule in re.finditer(r"([^{}]+)\{([^{}]*)\}", plain):
        selector = " ".join(rule.group(1).split())
        for size in re.finditer(r"font-size:\s*([^;}]+)", rule.group(2)):
            value = size.group(1).strip()
            on_scale = re.fullmatch(
                r"var\(--fs-(meta|body|section|title|money)\)", value
            )
            if on_scale or value == "inherit" or selector in _WORDMARK:
                continue
            off.append(f"{selector} {{ font-size: {value} }}")
    assert off == []


def _luminance(colour: str) -> float:
    """Compute a colour's WCAG 2.x relative luminance.

    :param colour: ``#rrggbb``
    :return: The luminance, 0 to 1
    """
    channels = [int(colour[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    linear = [
        c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels
    ]
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]


def _contrast(one: str, two: str) -> float:
    """Compute the WCAG contrast ratio of two colours.

    :param one: ``#rrggbb``
    :param two: ``#rrggbb``
    :return: The ratio, 1 to 21
    """
    high, low = sorted((_luminance(one), _luminance(two)), reverse=True)
    return (high + 0.05) / (low + 0.05)


@pytest.mark.parametrize("selector", [":root", ':root:not([data-theme="light"])'])
def test_map_pins_hold_3_to_1_against_every_map_colour(selector: str) -> None:
    """A pin is a non-text graphic: 3:1 against the map, its number 4.5:1.

    The dark-mode pin once measured 1.48:1 against a map that stayed light.
    """
    light = _block(_hub_css(), ":root")
    tokens = {**light, **_block(_hub_css(), selector)}
    fills = ("--map-land", "--map-park", "--map-water", "--map-road", "--map-building")
    for fill in fills:
        ratio = _contrast(tokens["--pin"], tokens[fill])
        assert ratio >= 3, (selector, fill, round(ratio, 2))
    assert _contrast(tokens["--on-pin"], tokens["--pin"]) >= 4.5


def test_resting_surfaces_cast_no_shadow_and_nothing_is_reordered() -> None:
    """Three overlays carry a shadow; flex never reverses reading order."""
    css = _hub_css()
    assert len(re.findall(r"box-shadow:", css)) == 3
    assert "wrap-reverse" not in css
    assert "row-reverse" not in css
    assert "column-reverse" not in css


def test_no_hub_string_carries_a_bangla_digit() -> None:
    """Latin digits in both locales, as the app writes them."""
    for key, texts in MESSAGES.items():
        for locale in LOCALES:
            assert not BANGLA_DIGIT.search(texts[locale]), (key, locale)


# --------------------------------------------------------------- rendering


def _owner(slug: str, lat: str = "23.805", lng: str = "90.365") -> HubOwnerCard:
    """Build an owner card.

    :param slug: The owner's slug
    :param lat: Its grid-cell latitude
    :param lng: Its grid-cell longitude
    :return: The card
    """
    return HubOwnerCard(
        report_id=uuid.uuid4(),
        slug=slug,
        public_name=f"Name of {slug}",
        kind="organisation",
        area_names=AreaNames(en="Mirpur, Dhaka", bn="মিরপুর, ঢাকা"),
        runs_classes=False,
        place=PublicPlace(lat=lat, lng=lng),
    )


def _batch(slug: str, *, seats: PublicSeats | None = None) -> HubBatchCard:
    """Build a batch card.

    :param slug: The batch's slug
    :param seats: Its seats, if shown
    :return: The card
    """
    return HubBatchCard(
        report_id=uuid.uuid4(),
        owner_slug="o",
        slug=slug,
        public_title=f"Batch {slug}",
        subjects=["Physics"],
        class_levels=["hsc"],
        curriculum=None,
        mode="in_person",
        admissions="open",
        fee=Money("1200"),
        fee_display=Money("1200").format("en"),
        schedule=[PublicSlot(weekday=6, start="16:00", end="17:30")],
        teacher_names=["Centre faculty"],
        seats=seats,
    )


def _search(**changes: object) -> HubSearchPage:
    """Build a search page with nothing found unless told otherwise.

    :param changes: Fields to set
    :return: The page
    """
    fields: dict[str, object] = {
        "query": None,
        "filters": HubSearchFilters(
            district=None, upazila=None, subject=None, level=None
        ),
        "districts": [AreaOption(code="BD30", en="Dhaka", bn="ঢাকা")],
        "upazilas": [],
        "cities": [],
        "results": [],
        "page": 1,
        "pages": 1,
        "total": 0,
    }
    fields.update(changes)
    return HubSearchPage.model_validate(fields)


def _main(body: str) -> str:
    """Cut a page to its <main>.

    :param body: The page
    :return: What <main> holds
    """
    return body.split('<main id="main">', 1)[1].split("</main>", 1)[0]


def test_a_fresh_hub_says_nobody_has_listed_yet_not_nothing_matched() -> None:
    """The landing page with no listings is not a failed search."""
    for locale in LOCALES:
        body = render.page(_search(), "search.html", locale)
        assert t("empty_landing_title", locale) in body
        assert t("empty_many_title", locale) not in body
        assert "Nothing matched" not in body


def test_zero_results_name_a_lone_filter_and_offer_its_fix() -> None:
    """Distance alone: "within 3 km", a link to 5 km, and Clear filters."""
    near = HubSearchFilters(
        district=None, upazila=None, subject=None, level=None, near="23.80,90.36", km=3
    )
    body = _main(render.page(_search(filters=near), "search.html", "en"))
    assert t("empty_km_title", "en", km=3) in body
    assert t("empty_one_body", "en") in body
    assert 'href="/hub/en?near=23.80%2C90.36&amp;km=5"' in body
    assert t("fix_widen_km", "en", km=5) in body
    assert t("search_clear_filters", "en") in body

    fee = HubSearchFilters(
        district=None, upazila=None, subject=None, level=None, fee=1000
    )
    body = _main(render.page(_search(filters=fee), "search.html", "en"))
    assert t("empty_fee_title", "en", amount=Money("1000").format("en")) in body
    assert 'href="/hub/en?fee=1500"' in body


def test_zero_results_with_several_filters_offer_each_removal() -> None:
    """With three filters and words, the page names none as the cause."""
    filters = HubSearchFilters(
        district="BD30", upazila=None, subject=None, level="hsc", time="evening"
    )
    body = _main(
        render.page(_search(query="Chemestry", filters=filters), "search.html", "en")
    )
    assert t("empty_many_title", "en") in body
    for label in ("Dhaka", "HSC", t("search_time_evening", "en")):
        assert t("fix_remove", "en", label=label) in body
    assert 'href="/hub/en?q=Chemestry&amp;district=BD30&amp;level=hsc"' in body
    assert t("fix_clear_query", "en") in body
    assert "Try fewer words" not in body


def test_results_put_every_filter_behind_one_counted_disclosure() -> None:
    """The search box, then "Filters (n)" in a <details>, then the list."""
    filters = HubSearchFilters(
        district="BD30", upazila=None, subject=None, level="hsc", days=("sat", "mon")
    )
    owner = _owner("one")
    view = _search(
        show="batches",
        filters=filters,
        batch_results=[HubBatchResult(owner=owner, batch=_batch("a"))],
        total=1,
    )
    body = _main(render.page(view, "search.html", "en"))
    disclosure = body.split('<details class="filters">', 1)[1].split("</details>", 1)[0]
    assert t("filters_count", "en", count=3) in disclosure
    for control in ('id="level"', 'id="district"', 'name="day"', 'name="time"'):
        assert control in disclosure, control
    assert body.index('id="q"') < body.index('<details class="filters">')
    assert body.index("</form>") < body.index('class="cards cards-list"')
    assert 'aria-label="Remove filter: HSC"' in body
    assert t("results_batches_one", "en") in body


def test_pins_share_a_cell_and_carry_their_cards_numbers(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Two results in one grid cell make one pin naming both numbers."""
    monkeypatch.setenv(HUB_MAP_ENV, "on")
    view = _search(
        show="batches",
        batch_results=[
            HubBatchResult(owner=_owner("one"), batch=_batch("a")),
            HubBatchResult(owner=_owner("two", lat="23.750"), batch=_batch("b")),
            HubBatchResult(owner=_owner("three"), batch=_batch("c")),
        ],
        total=3,
    )
    body = render.page(view, "search.html", "en")
    pins = body.split('id="hub-map-pins">', 1)[1].split("</script>", 1)[0]
    assert '"label":"Pin 1, 3: Batch a; Batch c"' in pins
    assert '"label":"Pin 2: Batch b"' in pins
    for number in (1, 2, 3):
        assert f'<span class="result-no" aria-hidden="true">{number}</span>' in body
    assert 'id="view-map"' in body and 'id="view-list"' in body
    assert t("map_count", "en", shown=3, total=3) in body


def test_batch_page_reads_in_visual_order_and_shows_each_fact_once(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Heading, then the fee and join card, then the rest; one join link
    saying a sign-in comes next; admissions in the info style.
    """
    monkeypatch.setenv(WEB_APP_URL_ENV, WEB_APP)
    seats = PublicSeats(capacity=24, free=6, updated_on=dt.date(2026, 11, 24))
    view = HubBatchPage(
        owner=_owner("one"),
        batch=_batch("a", seats=seats),
        description="A batch.",
        syllabus=None,
        images=[],
        enquiry_open=True,
        interest_open=True,
    )
    for locale in LOCALES:
        body = _main(render.page(view, "batch.html", locale))
        head = body.index('<header class="detail-head">')
        side = body.index('<aside class="side"')
        rest = body.index('<div class="detail-main">')
        assert head < side < rest
        join = body.split('<div class="join">', 1)[1].split("</div>", 1)[0]
        assert t("enquiry_link_batch", locale) in join
        assert str(escape(t("join_note", locale))) in join
        assert body.count("/ui/hub-enquiry?") == 1
        assert body.count(t("seats_free_of", locale, free=6, total=24)) == 1
        assert body.count("4:00 pm–5:30 pm") == 1  # noqa: RUF001 -- the page's en dash
        assert 'class="badge adm-open"' in body
        assert t("admissions_open", locale) in body
        assert "paid" not in body


def test_class_times_run_saturday_first_in_twelve_hours() -> None:
    """The week the app shows: Saturday to Friday, ``7:00 pm`` not ``19:00``.

    The order is the reader's, not the storage's: ``weekday`` counts
    Monday as 0, and a batch's times arrive in whatever order they were
    saved.
    """
    stored = [
        PublicSlot(weekday=4, start="07:30", end="09:00"),  # Fri
        PublicSlot(weekday=0, start="19:00", end="20:00"),  # Mon
        PublicSlot(weekday=5, start="12:00", end="13:30"),  # Sat
        PublicSlot(weekday=6, start="00:15", end="01:00"),  # Sun
        PublicSlot(weekday=0, start="06:00", end="07:00"),  # Mon, earlier
    ]
    ordered = in_week_order(stored)
    assert [(s.weekday, s.start) for s in ordered] == [
        (5, "12:00"),
        (6, "00:15"),
        (0, "06:00"),
        (0, "19:00"),
        (4, "07:30"),
    ]
    batch = _batch("a").model_copy(update={"schedule": ordered})
    view = HubBatchPage(
        owner=_owner("one"),
        batch=batch,
        description=None,
        syllabus=None,
        images=[],
        enquiry_open=False,
        interest_open=False,
    )
    body = _main(render.page(view, "batch.html", "en"))
    slots = re.findall(r'<span class="slot">([^<]*)</span>', body)
    assert slots == [
        "Sat 12:00 pm–1:30 pm",  # noqa: RUF001 -- the page's en dash
        "Sun 12:15 am–1:00 am",  # noqa: RUF001
        "Mon 6:00 am–7:00 am",  # noqa: RUF001
        "Mon 7:00 pm–8:00 pm",  # noqa: RUF001
        "Fri 7:30 am–9:00 am",  # noqa: RUF001
    ]


def test_the_days_filter_and_the_results_switch_read_as_the_landing_does() -> None:
    """Days run Saturday first; teachers come before batches, as on the landing."""
    view = _search(
        show="batches",
        filters=HubSearchFilters(
            district=None, upazila=None, subject=None, level="hsc"
        ),
        batch_results=[HubBatchResult(owner=_owner("one"), batch=_batch("a"))],
        total=1,
    )
    body = _main(render.page(view, "search.html", "en"))
    days = re.findall(r'name="day" value="([a-z]+)"', body)
    assert days == ["sat", "sun", "mon", "tue", "wed", "thu", "fri"]
    switch = body.split('<nav class="seg"', 1)[1].split("</nav>", 1)[0]
    assert switch.index(t("search_show_teachers", "en")) < switch.index(
        t("search_show_batches", "en")
    )
    landing = _main(render.page(_search(), "search.html", "en"))
    form = landing.split('<fieldset class="seg seg-radio">', 1)[1].split(
        "</fieldset>", 1
    )[0]
    assert form.index('value="teachers"') < form.index('value="batches"')


def test_the_runs_classes_badge_never_hangs_off_a_dot() -> None:
    """On its own line, as on the owner page.

    Joined to the line above by " · ", it wrapped on a phone and left the
    dot hanging.
    """
    owner = _owner("one").model_copy(update={"runs_classes": True})
    view = HubBatchPage(
        owner=owner,
        batch=_batch("a"),
        description=None,
        syllabus=None,
        images=[],
        enquiry_open=False,
        interest_open=False,
    )
    for locale in LOCALES:
        body = _main(render.page(view, "batch.html", locale))
        assert t("runs_classes", locale) in body
        assert '· <span class="badge' not in body


def test_header_and_404_share_one_chrome() -> None:
    """Every hub page and the fixed 404 carry the site's header and menu."""
    for body in (render.page(_search(), "search.html", "en"), render.not_found_page()):
        header = body.split('<header class="top">', 1)[1].split("</header>", 1)[0]
        nav = header.split('<nav class="top-nav"', 1)[1].split("</nav>", 1)[0]
        assert 'href="/hub/en"' in nav
        assert 'href="/"' in nav
        assert 'href="/faq/"' in nav
        assert '<details class="menu">' in header
        assert 'class="foot"' in body
    assert 'action="/hub/en"' in render.not_found_page()


def test_bangla_pages_write_latin_digits() -> None:
    """A Bangla results page with every filter shown has no Bangla digit."""
    filters = HubSearchFilters(
        district="BD30",
        upazila=None,
        subject=None,
        level="hsc",
        time="morning",
        fee=1500,
        near="23.80,90.36",
        km=5,
    )
    owner = _owner("one")
    view = _search(
        show="batches",
        filters=filters,
        batch_results=[HubBatchResult(owner=owner, batch=_batch("a"))],
        total=1,
    )
    body = render.page(view, "search.html", "bn")
    assert not BANGLA_DIGIT.search(body)
