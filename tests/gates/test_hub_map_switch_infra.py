"""The map switch reaches the container, defaulting off [0051].

The switch is read from SSM by the release, written into the runtime env
and forwarded by compose, exactly as the join-requests switch is. Terraform
creates the parameter ``off`` and never touches its value again. The
basemap it needs is uploaded outside the build, so the site deploy must
never prune it.
"""

from __future__ import annotations

import pathlib
import re

from tests.gates._hub_switches import (
    DEPLOY,
    compose_forwards,
    parameter_block,
    released_path,
    runbook,
    switch_paths,
)

ROOT = pathlib.Path(__file__).resolve().parents[2]
DEPLOY_ROLE = ROOT / "infra" / "bootstrap" / "deploy_role.tf"
SWITCH = "SHIKKHOKPLUS_HUB_MAP"
RESOURCE = "hub_map"
RUNBOOK = "Switching the map on"


def test_ssm_switch_parameter_defaults_off_and_ignores_value() -> None:
    body = parameter_block(RESOURCE)

    assert re.search(r'name\s*=\s*"/shikkhokplus/\$\{var\.name_prefix\}/hub-map"', body)
    assert re.search(r'type\s*=\s*"String"', body)
    assert re.search(r'value\s*=\s*"off"', body)
    assert re.search(r"ignore_changes\s*=\s*\[value\]", body)


def test_deploy_role_may_read_the_map_switch() -> None:
    granted = re.search(
        r'Sid\s*=\s*"PublicUrl".*?Resource\s*=\s*\[(.*?)\]\s*:',
        DEPLOY_ROLE.read_text(),
        re.S,
    )
    assert granted is not None
    assert '"hub-map"' in granted.group(1)


def test_both_compose_files_forward_switch_defaulting_off() -> None:
    for name, values in compose_forwards(SWITCH).items():
        assert values, f"{name} does not forward {SWITCH}"
        assert set(values) == {"${SHIKKHOKPLUS_HUB_MAP:-off}"}


def test_the_release_validates_and_writes_the_switch() -> None:
    text = DEPLOY.read_text()

    assert re.search(r"\$\(ses_param hub-map\)", text)
    assert '[[ "$HUB_MAP" =~ ^(on|off)$ ]]' in text
    assert 'echo "SHIKKHOKPLUS_HUB_MAP=${HUB_MAP}"' in text


def test_the_site_prune_never_deletes_the_basemap() -> None:
    assert 'if [[ "$key" == hub-map/* ]]; then continue; fi' in DEPLOY.read_text()


def test_switch_paths_are_the_ones_the_release_reads() -> None:
    paths = switch_paths(RESOURCE)

    assert paths == {
        "staging": "/shikkhokplus/shikkhokplus-staging/hub-map",
        "production": "/shikkhokplus/shikkhokplus-production/hub-map",
    }
    for environment, path in paths.items():
        assert released_path("hub-map", environment) == path


def test_runbook_tables_the_parameter_and_builds_the_basemap_first() -> None:
    section = runbook(RUNBOOK)

    for environment, path in switch_paths(RESOURCE).items():
        assert f"| {environment} | `{path}` |" in section
    assert "test_hub_map_switch_infra.py" in section
    assert "Cannot read the hub map switch" in section
    assert "::error::Cannot read the hub map switch" in DEPLOY.read_text()
    assert section.index("scripts/build_hub_map.sh") < section.index(
        "aws ssm put-parameter"
    )
    assert (ROOT / "scripts" / "build_hub_map.sh").exists()
