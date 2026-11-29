"""The edge and the origin read the same thirteen query keys.

Two lists name the public hub's query keys and must never drift apart:

* ``ALLOWED`` in ``infra/modules/site/functions/hub-query.js``, which
  refuses any other key with a 400 at the edge;
* :data:`app.hub.public.routes.QUERY_KEYS`, the keys the origin reads.

The cache and origin request policies take **every** query string the
function lets through (``query_string_behavior = "all"``): CloudFront
allows at most ten in a named list, and there are thirteen. So the
function is the edge's only allowlist, and this gate asserts that it is
attached to both ``/hub`` behaviours on viewer request -- without it,
"all" would let any key into the cache. A key in the origin list but not
the edge's would be refused before the origin saw it. The count is
asserted because the comments state it ("thirteen").
"""

from __future__ import annotations

import pathlib
import re
from typing import Final

from app.hub.public.routes import QUERY_KEYS

ROOT: Final = pathlib.Path(__file__).resolve().parents[2]
FUNCTION: Final = ROOT / "infra" / "modules" / "site" / "functions" / "hub-query.js"
SITE_MODULE: Final = ROOT / "infra" / "modules" / "site" / "main.tf"

#: The number the comments in all three files state.
KEY_COUNT: Final = 13


def _list_literal(text: str, pattern: str) -> list[str]:
    """Read the quoted strings of one list literal.

    :param text: The source file's text
    :param pattern: A regex whose group 1 is the list's body
    :return: The strings, in order
    :raises AssertionError: The list is not there exactly once
    """
    found = re.findall(pattern, text)
    assert len(found) == 1, f"expected one match of {pattern!r}, found {len(found)}"
    return re.findall(r"""['"]([^'"]+)['"]""", found[0])


def _edge_keys() -> list[str]:
    """Read ``ALLOWED`` from the viewer-request function.

    :return: The keys
    """
    return _list_literal(FUNCTION.read_text(), r"var ALLOWED = \[([^\]]*)\];")


def _edge_lowercased() -> list[str]:
    """Read ``LOWERCASED`` from the viewer-request function.

    :return: The keys
    """
    return _list_literal(FUNCTION.read_text(), r"var LOWERCASED = \[([^\]]*)\];")


def _resource(kind: str, name: str) -> str:
    """Read one resource block of the site module.

    :param kind: The resource type
    :param name: The resource name
    :return: The block's text, up to the next top-level resource
    """
    text = SITE_MODULE.read_text()
    start = text.index(f'resource "{kind}" "{name}"')
    following = text.find("\nresource ", start + 1)
    return text[start : following if following != -1 else len(text)]


def test_edge_and_origin_query_keys_agree() -> None:
    """``ALLOWED`` == ``QUERY_KEYS``, in one order."""
    edge, origin = _edge_keys(), list(QUERY_KEYS)

    assert edge == origin
    assert len(set(origin)) == len(origin) == KEY_COUNT
    assert "sort" in origin


def test_both_policies_take_what_the_function_lets_through() -> None:
    """No named list, which CloudFront caps at ten; "all" in both policies."""
    for kind in (
        "aws_cloudfront_cache_policy",
        "aws_cloudfront_origin_request_policy",
    ):
        block = _resource(kind, "hub")
        assert re.search(r'query_string_behavior\s*=\s*"all"', block), kind
        assert "whitelist" not in block.split("query_strings_config", 1)[1], kind
    assert "hub_query_strings" not in SITE_MODULE.read_text()


def test_the_function_guards_both_hub_behaviours() -> None:
    """Every /hub behaviour runs hub-query.js on viewer request."""
    block = _resource("aws_cloudfront_distribution", "site")
    behaviours = re.search(
        r'dynamic "ordered_cache_behavior" \{\s*for_each = \[([^\]]*)\](.*?)\n  \}',
        block,
        re.S,
    )
    assert behaviours is not None
    assert re.findall(r'"([^"]+)"', behaviours.group(1)) == ["/hub", "/hub/*"]
    body = behaviours.group(2)
    assert "aws_cloudfront_cache_policy.hub.id" in body
    assert re.search(
        r'function_association \{\s*event_type\s*=\s*"viewer-request"\s*'
        r"function_arn\s*=\s*aws_cloudfront_function\.hub_query\.arn",
        body,
    )


def test_edge_lowercases_only_allowed_keys() -> None:
    """Every key the edge lowercases is one it allows, ``sort`` among them.

    The six filter keys of [Task 9] and [0051] are lowercased too; ``q`` is
    not, and nor are the area codes, which are uppercase.
    """
    lowered = _edge_lowercased()

    assert set(lowered) <= set(_edge_keys())
    assert lowered == [
        "subject",
        "level",
        "sort",
        "day",
        "time",
        "fee",
        "show",
        "near",
        "km",
    ]


def test_the_reader_fires_on_a_drifted_list() -> None:
    """A list missing ``sort`` reads as different, so the gate is not vacuous."""
    drifted = 'var ALLOWED = ["q", "district", "upazila", "subject", "level", "page"];'

    keys = _list_literal(drifted, r"var ALLOWED = \[([^\]]*)\];")

    assert keys != list(QUERY_KEYS)
