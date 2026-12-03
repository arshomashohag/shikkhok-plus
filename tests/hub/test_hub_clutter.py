"""The clutter budget, hub half (declutter plan).

The search, tutor and batch pages, rendered from view models with the
lengths a real listing has, hold the words and pieces of text recorded
in ``tests/hub/clutter_budget.json``, in both locales. Busier than
recorded fails: take something off the page, or raise the budget for a
change worth the reading and say why in the PR. Calmer than recorded
also fails, so a gain is locked in by the change that made it. Rewrite
the file with ``CLUTTER_UPDATE=1 pytest tests/hub/test_hub_clutter.py``.

The whole page is counted, chrome included, because a page is read
whole; font sizes are held by ``test_hub_design`` and not counted here.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
from html.parser import HTMLParser
from pathlib import Path
from typing import Final

import pytest
from pydantic import BaseModel

from app.hub.public import render
from app.hub.public.messages import LOCALES
from app.hub.public.settings import WEB_APP_URL_ENV
from app.hub.public.views import (
    HubBatchPage,
    HubBatchResult,
    HubOwnerPage,
    PublicSeats,
)
from tests.hub.test_hub_design import _batch, _owner, _search

BUDGET: Final[Path] = Path(__file__).with_name("clutter_budget.json")
UPDATE: Final[bool] = os.environ.get("CLUTTER_UPDATE") == "1"
WORD: Final[re.Pattern[str]] = re.compile(r"[^\W_]|৳")
UNSEEN_CLASSES: Final[frozenset[str]] = frozenset({"vh", "sr-only"})
SKIPPED_TAGS: Final[frozenset[str]] = frozenset({"script", "style", "template", "head"})
VOID_TAGS: Final[frozenset[str]] = frozenset(
    {
        "area",
        "base",
        "br",
        "col",
        "embed",
        "hr",
        "img",
        "input",
        "link",
        "meta",
        "source",
        "track",
        "wbr",
    }
)

BIO: Final[str] = (
    "I have taught physics and higher mathematics for eleven years, first at a "
    "college in Mirpur and now in my own small batches. Every class ends with "
    "ten minutes of questions, and I send a short test each month."
)
DESCRIPTION: Final[str] = (
    "A small evening batch for HSC science students who want steady practice. "
    "We work through the board syllabus chapter by chapter, with a written test "
    "every second week and a model test before each term exam."
)


class _Text(HTMLParser):
    """Collects the text a reader sees, one piece per element with its own text."""

    def __init__(self) -> None:
        super().__init__()
        self._stack: list[tuple[str, bool]] = []
        self._counter = 0
        self.pieces: dict[int, str] = {}

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        """Note whether this element, or one around it, is hidden.

        :param tag: The tag
        :param attrs: Its attributes
        """
        if tag in VOID_TAGS:
            return
        found = dict(attrs)
        classes = set((found.get("class") or "").split())
        hidden = (
            tag in SKIPPED_TAGS
            or "hidden" in found
            or found.get("aria-hidden") == "true"
            or bool(classes & UNSEEN_CLASSES)
        )
        parent_hidden = self._stack[-1][1] if self._stack else False
        self._counter += 1
        self._stack.append((f"{tag}#{self._counter}", hidden or parent_hidden))

    def handle_endtag(self, tag: str) -> None:
        """Close the innermost element with this tag.

        :param tag: The tag
        """
        for i in range(len(self._stack) - 1, -1, -1):
            if self._stack[i][0].split("#")[0] == tag:
                del self._stack[i:]
                return

    def handle_data(self, data: str) -> None:
        """Add visible text to its element's piece.

        :param data: The text
        """
        text = data.strip()
        if not text or not self._stack or self._stack[-1][1]:
            return
        key = int(self._stack[-1][0].split("#")[1])
        self.pieces[key] = f"{self.pieces.get(key, '')} {text}"


def measure(html: str) -> dict[str, int]:
    """Count the words and pieces of text a reader sees on a page.

    :param html: The page
    :return: ``{"words": n, "pieces": n}``
    """
    parser = _Text()
    parser.feed(html)
    words = sum(
        sum(1 for w in piece.split() if WORD.search(w))
        for piece in parser.pieces.values()
    )
    return {"words": words, "pieces": len(parser.pieces)}


def _pages() -> dict[str, tuple[BaseModel, str]]:
    """Build the three pages with a real listing's lengths.

    :return: Page name to its view and template
    """
    tutor = _owner("farzana-haque").model_copy(
        update={"public_name": "Farzana Haque", "kind": "teacher", "runs_classes": True}
    )
    seats = PublicSeats(capacity=24, free=6, updated_on=dt.date(2026, 11, 24))
    evening = _batch("hsc-physics-evening", seats=seats).model_copy(
        update={"public_title": "HSC Physics - Evening", "owner_slug": tutor.slug}
    )
    morning = _batch("ssc-math-morning").model_copy(
        update={"public_title": "SSC Higher Math - Morning", "owner_slug": tutor.slug}
    )
    others = [
        HubBatchResult(
            owner=_owner(f"centre-{n}").model_copy(
                update={"public_name": f"Mirpur Science Centre {n}"}
            ),
            batch=_batch(f"physics-{n}").model_copy(
                update={"public_title": f"HSC Physics {n}"}
            ),
        )
        for n in (1, 2)
    ]
    search = _search(
        results=[tutor, *(r.owner for r in others)],
        total=3,
    )
    owner = HubOwnerPage(
        owner=tutor,
        headline="Physics and higher math for SSC and HSC",
        bio=BIO,
        qualifications="MSc in Physics, University of Dhaka",
        teaching_mode=["in_person"],
        street_address=None,
        public_contact_phone=None,
        batches=[evening, morning],
        images=[],
        enquiry_open=True,
    )
    batch = HubBatchPage(
        owner=tutor,
        batch=evening,
        description=DESCRIPTION,
        syllabus=None,
        images=[],
        enquiry_open=True,
        interest_open=True,
        nearby=others,
    )
    return {
        "search": (search, "search.html"),
        "tutor": (owner, "owner.html"),
        "batch": (batch, "batch.html"),
    }


def _read_budget() -> dict[str, dict[str, int]]:
    """Read the recorded budgets.

    :return: ``"<page> <locale>"`` to its counts; empty when none are recorded
    """
    return json.loads(BUDGET.read_text()) if BUDGET.exists() else {}


def test_each_hub_page_holds_its_clutter_budget(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Every page in both locales equals its recorded words and pieces."""
    monkeypatch.setenv(WEB_APP_URL_ENV, "https://app.example.test")
    measured = {
        f"{name} {locale}": measure(render.page(view, template, locale))
        for name, (view, template) in _pages().items()
        for locale in LOCALES
    }
    if UPDATE:
        BUDGET.write_text(json.dumps(measured, indent=2, sort_keys=True) + "\n")
        return
    budget = _read_budget()
    problems = []
    for key, got in sorted(measured.items()):
        want = budget.get(key)
        if want is None:
            problems.append(f"{key} has no budget yet")
        elif got["words"] > want["words"] or got["pieces"] > want["pieces"]:
            problems.append(f"{key} is busier than its budget: {got}, budget {want}")
        elif got != want:
            problems.append(
                f"{key} is calmer than its budget, so lock the gain in: "
                f"{got}, budget {want}"
            )
    assert not problems, "; ".join(problems) + ". Rewrite with CLUTTER_UPDATE=1."


def test_the_counter_skips_what_a_reader_cannot_see() -> None:
    """Screen-reader text, hidden elements and scripts are not counted."""
    html = (
        "<body><h1>Two words</h1><p>One <b>two</b></p>"
        '<span class="vh">not read</span><div hidden>nor this</div>'
        "<script>var x = 1</script><img alt='no'><p>৳ 1,200</p></body>"
    )
    assert measure(html) == {"words": 6, "pieces": 4}


def test_report_ids_do_not_change_the_counts(monkeypatch: pytest.MonkeyPatch) -> None:
    """Cards carry random ids; two builds of the same pages count the same."""
    monkeypatch.setenv(WEB_APP_URL_ENV, "https://app.example.test")
    first = {n: measure(render.page(v, t, "en")) for n, (v, t) in _pages().items()}
    second = {n: measure(render.page(v, t, "en")) for n, (v, t) in _pages().items()}
    assert first == second
