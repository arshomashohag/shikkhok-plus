"""The map libraries the API names are the ones the web app pins [0051].

The API links ``/hub-assets/vendor/<name>-<version>/...`` from constants in
``app.hub.public.settings``; ``site/build.mjs`` copies the files from
``web/node_modules`` at the version ``web/package.json`` pins, and refuses
any other. A bump in one place and not the other would link a path no
build produced, so the page's map would silently fail to load.
"""

from __future__ import annotations

import json
import pathlib
import re

from app.hub.public import render
from app.hub.public.settings import MAPLIBRE_VERSION, PMTILES_VERSION

ROOT = pathlib.Path(__file__).resolve().parents[2]


def _web_dependencies() -> dict[str, str]:
    """Read the web app's runtime dependencies.

    :return: Name to pinned version
    """
    manifest = json.loads((ROOT / "web" / "package.json").read_text())
    return dict(manifest["dependencies"])


def test_the_api_names_the_versions_the_web_app_pins() -> None:
    pinned = _web_dependencies()

    assert pinned["maplibre-gl"] == MAPLIBRE_VERSION
    assert pinned["pmtiles"] == PMTILES_VERSION
    for version in (MAPLIBRE_VERSION, PMTILES_VERSION):
        assert re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version), version


def test_the_api_names_the_files_the_site_build_copies() -> None:
    build = (ROOT / "site" / "build.mjs").read_text()

    for path in (
        render.MAPLIBRE_SCRIPT,
        render.MAPLIBRE_WORKER,
        render.MAPLIBRE_STYLESHEET,
        render.PMTILES_SCRIPT,
    ):
        assert path.startswith("/hub-assets/vendor/"), path
        assert path.rsplit("/", 1)[1] in build, path
