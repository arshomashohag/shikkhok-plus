"""'Now covering' on a batch page [0052]: the owner's choice, never by default.

What is asserted:

* off by default: a batch page shows no topic until its owner turns it on;
* on, the page shows the topic last logged for a HELD class, and its month
  -- never a scheduled or cancelled class's, a future one's, or a blank;
* a topic holding a phone number is never shown, and the owner's editor
  says why;
* only a public batch's topic is in the view;
* the owner's editor shows what would appear, whether or not it is on.
"""

from __future__ import annotations

import datetime as dt
import uuid

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.db.models import Session as ClassSession
from app.local_time import bangladesh_today
from tests.conftest import bearer
from tests.hub.test_public_routes import _client, _parse, _published_tutor

PAGE = "/hub/en/t/rahim-sir/class-9-maths"


def _class(
    session: Session,
    batch_id: uuid.UUID,
    day: dt.date,
    topic: str | None,
    *,
    status: str = "held",
    start: dt.time = dt.time(16, 0),
) -> None:
    """Arrange one class of a batch.

    :param session: An arranging session
    :param batch_id: The batch
    :param day: The class's date
    :param topic: What was covered, or None
    :param status: ``held``, ``scheduled`` or ``cancelled``
    :param start: When it started
    :return: None
    """
    session.add(
        ClassSession(
            batch_id=batch_id,
            date=day,
            start_time=start,
            status=status,
            origin="recurrence",
            topic=topic,
            attendance_version=0,
            topic_version=0,
            created_at=dt.datetime.now(tz=dt.UTC),
        )
    )
    session.commit()


def _show(session: Session, batch_id: uuid.UUID, show: bool) -> None:
    """Turn 'Now covering' on or off for a batch.

    :param session: An arranging session
    :param batch_id: The batch
    :param show: The choice
    :return: None
    """
    session.execute(
        sa.text("UPDATE batch_listing SET show_topic = :s WHERE batch_id = :b"),
        {"s": show, "b": batch_id},
    )
    session.commit()


def _box(body: str) -> list[dict[str, str | None]]:
    """Find the 'Now covering' section of a page.

    :param body: The HTML
    :return: The section's attributes, if any
    """
    return _parse(body).find("div", **{"class": "banner banner-info now-covering"})


def test_off_by_default_then_the_newest_held_topic_and_its_month(
    api_client: TestClient, owner_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Only held, only past, only non-blank; the newest by date then time."""
    client = _client(api_client, monkeypatch)
    _, _, batch_id = _published_tutor(owner_session)
    today = bangladesh_today()
    _class(owner_session, batch_id, today - dt.timedelta(days=9), "Vectors")
    _class(
        owner_session, batch_id, today - dt.timedelta(days=2), "Old", start=dt.time(9)
    )
    _class(owner_session, batch_id, today - dt.timedelta(days=2), "Motion in a plane")
    _class(owner_session, batch_id, today - dt.timedelta(days=1), "  ")
    _class(owner_session, batch_id, today, "Not held", status="scheduled")
    _class(
        owner_session,
        batch_id,
        today,
        "Called off",
        status="cancelled",
        start=dt.time(18),
    )
    _class(owner_session, batch_id, today + dt.timedelta(days=3), "Future")

    assert _box(client.get(PAGE).text) == []

    _show(owner_session, batch_id, True)
    body = client.get(PAGE).text
    assert _box(body)
    assert "Motion in a plane" in body
    held = today - dt.timedelta(days=2)
    month = held.strftime("%b") if held.month != 9 else "Sept"
    assert f"{held.year}" in body
    assert month[:3] in body
    for hidden in ("Vectors", "Not held", "Called off", "Future", ">Old<"):
        assert hidden not in body


def test_a_topic_with_a_phone_number_is_never_shown(
    api_client: TestClient, owner_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The page drops it; the owner's editor says why."""
    client = _client(api_client, monkeypatch)
    account, _, batch_id = _published_tutor(owner_session)
    _show(owner_session, batch_id, True)
    _class(
        owner_session,
        batch_id,
        bangladesh_today() - dt.timedelta(days=1),
        "Call 01711-000111 for notes",
    )

    body = client.get(PAGE).text
    assert _box(body) == []
    assert "01711" not in body

    editor = client.get(
        "/v1/hub/batch-listings", headers=bearer(owner_session, account)
    ).json()
    (row,) = [r for r in editor if r["batch_id"] == str(batch_id)]
    assert row["show_topic"] is True
    assert row["latest_topic"]["has_phone"] is True


def test_the_editor_shows_what_would_appear_while_off(
    api_client: TestClient, owner_session: Session
) -> None:
    """Off, the editor still says what turning it on would publish."""
    account, _, batch_id = _published_tutor(owner_session)
    _class(owner_session, batch_id, bangladesh_today(), "x" * 250)

    editor = api_client.get(
        "/v1/hub/batch-listings", headers=bearer(owner_session, account)
    ).json()
    (row,) = [r for r in editor if r["batch_id"] == str(batch_id)]
    assert row["show_topic"] is False
    assert row["latest_topic"]["text"] == "x" * 200
    assert row["latest_topic"]["has_phone"] is False
    assert row["latest_topic"]["month"] == bangladesh_today().replace(day=1).isoformat()

    # A draft takes the choice without the publish checklist.
    owner_session.execute(
        sa.text("UPDATE batch_listing SET status = 'draft' WHERE batch_id = :b"),
        {"b": batch_id},
    )
    owner_session.commit()
    turned = api_client.put(
        f"/v1/batches/{batch_id}/listing",
        json={"show_topic": True},
        headers=bearer(owner_session, account),
    )
    assert turned.status_code == 200, turned.text
    assert turned.json()["show_topic"] is True


def test_only_a_public_batchs_topic_is_in_the_view(owner_session: Session) -> None:
    """A draft batch's topic stays out of the view even when shown."""
    _, _, batch_id = _published_tutor(owner_session)
    _show(owner_session, batch_id, True)
    _class(owner_session, batch_id, bangladesh_today(), "Integration")

    def topics() -> list[str]:
        return list(
            owner_session.execute(
                sa.text("SELECT topic FROM hub_public_batch_topic")
            ).scalars()
        )

    assert topics() == ["Integration"]
    owner_session.execute(
        sa.text("UPDATE batch_listing SET status = 'draft' WHERE batch_id = :b"),
        {"b": batch_id},
    )
    owner_session.commit()
    assert topics() == []
