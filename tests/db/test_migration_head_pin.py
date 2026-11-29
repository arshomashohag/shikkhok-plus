"""The migration count and head, pinned so a change is deliberate.

**Renamed from ``test_no_d5_migration.py`` in D6.** The original file
asserted that D5 ships no migration, and both of its pinned constants
said so in their names and their docstrings. D6 adds ``0007``, so an
edit that only moved the constants would have left a file describing a
check it no longer performs -- which is how a test comes to mislead the
next reader more than no test would.

What the file asserts is unchanged in substance and is worth keeping:
**the count and the head together**, because either alone is defeatable.
A replaced revision keeps the count and moves the head; a new branch
that is never merged moves neither. Moving this pin is a diff against a
stated number rather than a file quietly appearing in a directory.

The analytics assertion below is D5's and is **not** renamed away: it
asserts an absence that still holds, and absences are what stop being
checked when nobody is looking.
"""

from __future__ import annotations

import pathlib
import re
from typing import Final

VERSIONS: Final[pathlib.Path] = (
    pathlib.Path(__file__).resolve().parents[2] / "migrations" / "versions"
)

#: Every revision on disk. D6 added ``0007`` -- the cascade fix -- the
#: first since D4 to move this number; D5 deliberately added none, which
#: is what this file used to be named for. ``0008`` -- canonical phone
#: numbers and ``enrollment.student_phone`` -- moves it again, for the
#: student-linking gap found in the end-to-end audit. ``0009`` -- the
#: in-app notification inbox -- moves it once more, and ``0010`` --
#: a teacher's deletion keeping their batches -- again, and ``0011`` --
#: inbox sources, exam topics and rejection reasons -- once more, and
#: ``0012`` -- notes on a class -- once after that, and ``0013`` --
#: payment methods and submissions -- once more, and ``0014`` -- legacy
#: claims wrapped in submissions -- again, and ``0015`` -- the payment
#: replay key and the append-only grants -- once more, and ``0016`` --
#: the address in four parts -- again, and ``0017`` -- decimal marks and
#: publishing -- once more, and ``0018`` -- a teacher's students, apart
#: from any batch -- again, and ``0019`` -- cancelling an unpublished
#: exam -- once more, and ``0020`` -- exam and other fees, and what a
#: payment is for -- again, ``0021`` -- expenses -- once more, and ``0022``
#: -- coaching centres and their members -- again, and ``0023`` -- a
#: centre's staff records -- once more, and ``0024`` -- rooms, and who
#: teaches each class where -- again, and ``0025`` -- an exam's examiner
#: -- once more, and ``0026`` -- payroll -- again, and ``0027`` -- the help
#: centre and which app each account uses -- once more, and ``0028`` --
#: authenticator-app MFA -- again, and ``0029`` -- a seat keeps its history,
#: and the supersession index -- once more, and ``0030`` -- integrity
#: constraints and indexes -- again, and ``0031`` -- verify-first signup and
#: the end of a session -- once more, and ``0032`` -- email as an identifier,
#: and passwords -- again, and ``0033`` -- the class a class-change
#: notification names -- once more, and ``0034`` -- the public hub's
#: read-only database role -- again, and ``0035`` -- the Bangladesh area
#: vocabulary, and ``0036`` -- the hub's listings, reports and moderation
#: -- once more, and ``0037`` -- contacts recorded and invited by email --
#: again, and ``0038`` -- usernames and the hold ledger -- once more, and
#: ``0039`` -- city corporations and metropolitan thanas -- again, and
#: ``0040`` -- the public hub's views and search columns -- once more, and
#: ``0041`` -- the CloudFront invalidation outbox -- again, and ``0042``
#: -- the demand question and the first-publish anchor -- once more, and
#: ``0043`` -- owner photos, their object outbox and public view -- again,
#: and ``0044`` -- moderation events for photos -- once more, and ``0045`` --
#: reviews, their replies and the two threshold views -- again, and ``0046``
#: -- moderation events for reviews and replies -- once more, and ``0047``
#: -- join requests and the enquirable view -- again, and ``0048`` -- a
#: batch listing's seat counts and their view -- once more, and ``0049`` --
#: a family's interest in a batch, a second kind of join request -- again,
#: and ``0050`` -- the hub's page-view counts -- once more, and ``0051`` --
#: an owner's place as a grid cell and its view -- again, and ``0052`` --
#: "Now covering" and its view -- once more, and ``0053`` -- the seat-open
#: notice on an interest -- again, and ``0054`` -- the sign-up address
#: made optional -- once more, and ``0055`` -- a report from someone with
#: no account -- again.
EXPECTED_REVISIONS: Final[int] = 55

#: The head ``0055`` leaves behind.
EXPECTED_HEAD: Final[str] = "0055"


def _revision_files() -> list[pathlib.Path]:
    """Every migration script on disk, ordered by its numeric prefix.

    :return: The revision files
    """
    return sorted(
        path for path in VERSIONS.glob("*.py") if re.match(r"^\d{4}_", path.name)
    )


def test_the_revision_count_is_the_pinned_one() -> None:
    """``migrations/versions/`` holds exactly the pinned number.

    :return: None
    """
    found = _revision_files()

    assert len(found) == EXPECTED_REVISIONS, (
        f"{len(found)} migration scripts, not {EXPECTED_REVISIONS}: "
        f"{[path.name for path in found]}. A migration arriving without "
        "this number moving is a schema change nobody stated."
    )


def test_the_head_revision_is_the_pinned_one() -> None:
    """The count alone would miss a replaced revision.

    :return: None
    """
    head = _revision_files()[-1]

    assert head.name.startswith(EXPECTED_HEAD), (
        f"the newest migration is {head.name}, not {EXPECTED_HEAD}*."
    )


def test_the_analytics_package_contains_no_ddl() -> None:
    """Nothing in ``app/analytics/`` creates or alters a table.

    D5's own assertion, kept: a migration is not the only way a table
    can appear, and that unit writes nothing at all [NFR19.57].

    :return: None
    """
    package = pathlib.Path(__file__).resolve().parents[2] / "app" / "analytics"
    sources = "\n".join(path.read_text() for path in package.glob("*.py"))

    for statement in ("CREATE TABLE", "ALTER TABLE", "INSERT INTO", "UPDATE "):
        assert statement not in sources.upper(), (
            f"app/analytics/ contains {statement!r}. This unit is "
            "read-only against every table it touches [NFR19.57]."
        )
