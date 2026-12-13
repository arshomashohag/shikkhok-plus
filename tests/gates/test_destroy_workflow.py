"""The staging teardown workflow can reach staging and nothing else.

``destroy-staging.yml`` deletes every resource in a Terraform state, so
the properties that keep it pointed at staging, and keep it from
deleting what nobody was shown, are asserted here rather than trusted
to review.
"""

from __future__ import annotations

import pathlib
import re

import yaml

ROOT = pathlib.Path(__file__).resolve().parents[2]
DESTROY = ROOT / ".github" / "workflows" / "destroy-staging.yml"
DEPLOY = ROOT / ".github" / "workflows" / "deploy.yml"
BOOTSTRAP = ROOT / "infra" / "bootstrap" / "main.tf"


def _workflow() -> dict:
    """Load the teardown workflow.

    :return: The parsed workflow document
    """
    return yaml.safe_load(DESTROY.read_text())


def _steps(job: str) -> list[dict]:
    """Return one job's steps, asserting the job has some.

    :param job: The job id
    :return: The job's steps
    """
    steps = _workflow()["jobs"][job]["steps"]
    assert steps, f"{job} has no steps; the checks below would pass vacuously"
    return steps


def _scripts(job: str) -> str:
    """Return every ``run:`` script of one job, joined.

    :param job: The job id
    :return: The scripts, in order
    """
    return "\n".join(str(step.get("run", "")) for step in _steps(job))


def test_the_environment_is_a_literal_not_an_input() -> None:
    workflow = _workflow()
    # PyYAML reads the key `on` as True.
    inputs = workflow[True]["workflow_dispatch"]["inputs"]
    assert "environment" not in inputs
    assert workflow["env"]["ENVIRONMENT"] == "staging"
    assert "inputs.environment" not in DESTROY.read_text()


def test_each_job_runs_as_a_staging_role() -> None:
    jobs = _workflow()["jobs"]
    assert jobs["plan"]["environment"] == "staging"
    assert jobs["destroy"]["environment"] == "staging-infra"


def test_nothing_runs_without_the_typed_confirmation() -> None:
    first = _steps("plan")[0]
    assert "inputs.confirm" in str(first.get("env", {}).get("CONFIRM", ""))
    assert '"$CONFIRM" != "destroy staging"' in first["run"]
    assert "exit 1" in first["run"]


def test_the_input_never_reaches_a_shell_by_interpolation() -> None:
    for job in ("plan", "destroy"):
        assert "${{ inputs." not in _scripts(job), job


def test_it_shares_the_deploys_concurrency_group() -> None:
    destroy = _workflow()["concurrency"]
    deploy = yaml.safe_load(DEPLOY.read_text())["concurrency"]
    assert destroy["group"] == deploy["group"].replace(
        "${{ inputs.environment }}", "staging"
    )
    assert destroy["cancel-in-progress"] is False


def test_the_plan_shown_is_the_plan_applied() -> None:
    plan = _scripts("plan")
    assert "terraform plan -destroy" in plan
    assert "-out=tfplan" in plan

    destroy = _scripts("destroy")
    assert "sha256sum tfplan" in destroy
    assert re.search(r"terraform apply -input=false tfplan\s*$", destroy, re.M)
    assert "auto-approve" not in destroy
    assert "terraform destroy" not in destroy


def test_the_final_snapshot_is_checked_before_anything_is_deleted() -> None:
    names = [step.get("name", "") for step in _steps("destroy")]
    snapshot = names.index("The database's final snapshot name is free")
    for destructive in (
        "Remove DNS records Terraform does not own",
        "Empty staging's buckets",
        "Empty staging's image repositories",
        "Lift the database's deletion protection",
        "Destroy",
    ):
        assert snapshot < names.index(destructive), destructive


def test_every_name_is_checked_to_be_stagings_before_deletion() -> None:
    destroy = _scripts("destroy")
    for guard in (
        '"$bucket" == shikkhokplus-staging-*',
        '"$repo" == shikkhokplus-staging-*',
        '"$ident" == shikkhokplus-staging-*',
        '"$zone_name" == shikkhokplus.*',
        '"$name" == shikkhokplus-staging*',
    ):
        assert guard in destroy, guard


def test_the_state_extract_keeps_no_secret() -> None:
    destroy = _scripts("destroy")
    assert "password" not in destroy
    assert "{identifier, final_snapshot_identifier" in destroy


def test_only_stagings_role_may_empty_the_buckets() -> None:
    text = BOOTSTRAP.read_text()
    block = text.split('sid     = "EmptyOurBucketsForTeardown"', 1)
    assert len(block) == 2, "the teardown grant is missing from bootstrap"
    preceding = block[0][-400:]
    assert 'for_each = each.key == "staging" ? [each.key] : []' in preceding
