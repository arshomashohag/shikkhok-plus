"""Reporting a public hub page without an account (owner decision, 2026-11-29).

What is asserted, each from the decision rather than from the code:

* a guest's report is accepted with no account and joins the admin queue
  marked ``guest``, naming nobody, its reason stored as what it means;
* the contact is optional, validated, never in the queue, and gone once
  the report is decided;
* child-safety reports lead the open-report queue;
* an identical open report stores nothing and answers the same;
* the per-network ceiling refuses the sixth report in an hour from one
  /64, and only that network;
* a malformed body is refused; an unreportable target answers one refusal
  whatever it is; a phone number in the details is refused;
* a guest's report holds nothing: a child-safety report leaves a review
  published, and the table refuses a guest's report on a photo;
* the server-rendered form works with no script, refuses a cross-site
  post, and keeps the signed-in path one link away.
"""

from __future__ import annotations

import datetime as dt
import uuid
from typing import Final, get_args

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.hub_guest_reports import guest_report_csp
from app.auth.ceilings import HUB_GUEST_REPORT_IP_HOURLY
from app.authz.admin import PLATFORM_ADMIN_PHONES_ENV
from app.db.models import Account
from app.governance.deletion import delete_account
from app.hub.public.render import GUEST_REPORT_KINDS
from app.hub.public.settings import SITE_URL_ENV, WEB_APP_URL_ENV
from app.moderation import reports
from app.moderation.vocab import (
    GUEST_REASON_STORED,
    GUEST_REASONS,
    GUEST_TARGET_KINDS,
    REASONS,
    GuestReason,
    GuestTargetKind,
)
from tests.batches.conftest import make_teacher
from tests.conftest import bearer
from tests.help.conftest import People, phone_of
from tests.moderation.conftest import admin_headers
from tests.moderation.support import publish_batch, publish_owner

SITE: Final[str] = "https://site.example.test"
WEB_APP: Final[str] = "https://app.example.test"
PATH: Final[str] = "/v1/hub/guest-reports"

#: A contact nobody else in the suite uses, so finding it anywhere is a leak.
GUEST_PHONE: Final[str] = "+8801719876543"
GUEST_EMAIL: Final[str] = "parent.guest@example.com"


def _network() -> dict[str, str]:
    """Pick a fresh /64 for one test, through the trusted address header.

    :return: The header naming an address in a /64 no other test uses
    """
    block = uuid.uuid4().hex
    return {"X-Client-Address": f"2001:db8:{block[:4]}:{block[4:8]}::1"}


def _published_owner(session: Session) -> uuid.UUID:
    """Arrange a published owner listing.

    :param session: An arranging session
    :return: The owner id, which its report link names
    """
    teacher = make_teacher(session)
    publish_owner(session, teacher.owner_id, name="Rahim Sir")
    return teacher.owner_id


def _queue(
    client: TestClient,
    session: Session,
    people: People,
    monkeypatch: pytest.MonkeyPatch,
) -> tuple[list[dict[str, object]], str]:
    """Read the administrator's open-report queue.

    :param client: The test client
    :param session: An arranging session
    :param people: The shared accounts
    :param monkeypatch: The patcher
    :return: The items and the raw body
    """
    monkeypatch.setenv(PLATFORM_ADMIN_PHONES_ENV, phone_of(session, people.stranger))
    session.commit()
    response = client.get(
        "/v1/admin/hub/queue?kind=report",
        headers=admin_headers(session, people.stranger),
    )
    assert response.status_code == 200, response.text
    return response.json()["items"], response.text


def _contacts(session: Session) -> list[tuple[str | None, str | None]]:
    """Read every stored guest contact.

    :param session: An arranging session
    :return: ``(phone, email)`` pairs
    """
    session.commit()
    return [
        (row.phone, row.email)
        for row in session.execute(
            sa.text("SELECT phone, email FROM hub_report_guest_contact")
        )
    ]


def test_the_guest_vocabulary_is_the_owners_and_stores_as_its_meaning() -> None:
    """Five reasons, child safety first; each stored as an existing reason."""
    assert GUEST_REASONS == (
        "child_safety",
        "wrong_information",
        "offensive",
        "spam",
        "other",
    )
    assert get_args(GuestReason) == GUEST_REASONS
    assert set(GUEST_REASON_STORED) == set(GUEST_REASONS)
    assert set(GUEST_REASON_STORED.values()) <= set(REASONS)
    assert GUEST_REASON_STORED["wrong_information"] == "misleading"
    assert GUEST_REASON_STORED["offensive"] == "abusive"
    assert get_args(GuestTargetKind) == GUEST_TARGET_KINDS
    assert "media" not in GUEST_TARGET_KINDS
    # The public package restates the kinds, its import gate forbidding
    # the original; the two must agree.
    assert frozenset(GUEST_TARGET_KINDS) == GUEST_REPORT_KINDS


def test_a_guest_report_is_accepted_and_queued_naming_nobody(
    api_client: TestClient,
    owner_session: Session,
    people: People,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """202 with no credential; the queue says ``guest`` and nothing more."""
    owner_id = _published_owner(owner_session)

    response = api_client.post(
        PATH,
        json={
            "target_kind": "owner_listing",
            "target_id": str(owner_id),
            "reason": "wrong_information",
            "details": "  The fee   shown\nis wrong ",
        },
        headers=_network(),
    )
    assert response.status_code == 202, response.text
    assert response.content == b""

    items, _ = _queue(api_client, owner_session, people, monkeypatch)
    assert len(items) == 1
    item = items[0]
    assert item["reporter_kind"] == "guest"
    assert item["reporter_ref"] is None
    assert item["contact_given"] is False
    assert item["reason"] == "misleading"
    assert item["note"] == "The fee shown is wrong"
    assert item["title"] == "Rahim Sir"
    row = owner_session.execute(
        sa.text("SELECT reporter_account_id, guest_key FROM hub_report")
    ).one()
    assert row.reporter_account_id is None
    assert row.guest_key == reports.guest_key(
        "owner_listing", owner_id, "misleading", "The fee shown is wrong"
    )


def test_the_contact_is_optional_never_shown_and_goes_with_the_decision(
    api_client: TestClient,
    owner_session: Session,
    people: People,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A phone or an email is kept apart; the queue shows only that one exists."""
    owner_id = _published_owner(owner_session)
    teacher = make_teacher(owner_session)
    publish_owner(owner_session, teacher.owner_id)
    publish_batch(owner_session, teacher.owner_id, teacher.batch_id)
    network = _network()

    for target_kind, target_id, contact in (
        ("owner_listing", owner_id, {"contact_phone": "01719-876543"}),
        (
            "batch_listing",
            teacher.batch_id,
            {"contact_email": " Parent.Guest@Example.com "},
        ),
    ):
        response = api_client.post(
            PATH,
            json={
                "target_kind": target_kind,
                "target_id": str(target_id),
                "reason": "spam",
                **contact,
            },
            headers=network,
        )
        assert response.status_code == 202, response.text

    assert sorted(_contacts(owner_session), key=str) == sorted(
        [(GUEST_PHONE, None), (None, GUEST_EMAIL)], key=str
    )
    items, raw = _queue(api_client, owner_session, people, monkeypatch)
    assert [item["contact_given"] for item in items] == [True, True]
    assert {item["reason"] for item in items} == {"spam"}
    for leaked in (GUEST_PHONE, GUEST_EMAIL, "01719", "guest_key"):
        assert leaked not in raw

    decided = api_client.post(
        f"/v1/admin/hub/reports/{items[0]['report_id']}/decision",
        json={"decision": "dismissed"},
        headers=admin_headers(owner_session, people.stranger),
    )
    assert decided.status_code == 200, decided.text
    assert len(_contacts(owner_session)) == 1


def test_child_safety_reports_lead_the_queue(
    api_client: TestClient,
    owner_session: Session,
    people: People,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """An older report of another reason waits behind a newer child-safety one."""
    owner_id = _published_owner(owner_session)
    network = _network()
    for reason in ("other", "offensive", "child_safety"):
        response = api_client.post(
            PATH,
            json={
                "target_kind": "owner_listing",
                "target_id": str(owner_id),
                "reason": reason,
            },
            headers=network,
        )
        assert response.status_code == 202, response.text
    # A signed-in report is ordered the same way.
    signed_in = api_client.post(
        "/v1/hub/reports",
        json={
            "target_kind": "owner_listing",
            "target_id": str(owner_id),
            "reason": "child_safety",
        },
        headers=bearer(owner_session, people.student),
    )
    assert signed_in.status_code == 202, signed_in.text

    items, _ = _queue(api_client, owner_session, people, monkeypatch)
    assert [(item["reason"], item["reporter_kind"]) for item in items] == [
        ("child_safety", "guest"),
        ("child_safety", "account"),
        ("other", "guest"),
        ("abusive", "guest"),
    ]


def test_an_identical_open_report_stores_nothing_and_answers_the_same(
    owner_session: Session, restricted_session: Session
) -> None:
    """Same target, reason and folded details: one report until it is decided."""
    owner_id = _published_owner(owner_session)
    now = dt.datetime(2026, 11, 29, 9, 0, tzinfo=dt.UTC)

    def file(details: str | None) -> bool:
        return reports.file_guest(
            restricted_session,
            "owner_listing",
            owner_id,
            "offensive",
            details,
            reports.GuestContact(),
            ip_prefix=f"2001:db8:{uuid.uuid4().hex[:4]}::/64",
            coarse_prefix="2001:db8::/48",
            now=now,
        )

    assert file("Rude words") is True
    assert file("  Rude\n words ") is False  # the same, folded
    assert file("Other words") is True
    count = "SELECT count(*) FROM hub_report WHERE reporter_account_id IS NULL"
    assert owner_session.execute(sa.text(count)).scalar_one() == 2

    owner_session.execute(sa.text("UPDATE hub_report SET status = 'dismissed'"))
    owner_session.commit()
    assert file("Rude words") is True


def test_the_sixth_report_in_an_hour_from_one_network_is_refused(
    api_client: TestClient, owner_session: Session
) -> None:
    """The ceiling refuses that network only, in the report form's code."""
    owner_id = _published_owner(owner_session)
    network = _network()
    for n in range(HUB_GUEST_REPORT_IP_HOURLY):
        response = api_client.post(
            PATH,
            json={
                "target_kind": "owner_listing",
                "target_id": str(owner_id),
                "reason": "other",
                "details": f"report {n}",
            },
            headers=network,
        )
        assert response.status_code == 202, response.text

    body = {
        "target_kind": "owner_listing",
        "target_id": str(owner_id),
        "reason": "spam",
    }
    refused = api_client.post(PATH, json=body, headers=network)
    assert refused.status_code == 409, refused.text
    assert refused.json()["error"]["code"] == "HUB_REPORT_CEILING"
    assert api_client.post(PATH, json=body, headers=_network()).status_code == 202


@pytest.mark.parametrize(
    "change",
    [
        {"reason": "abusive"},
        {"reason": "personal_info"},
        {"target_kind": "media"},
        {"target_id": "not-a-uuid"},
        {"details": "x" * 501},
        {"contact_phone": GUEST_PHONE, "contact_email": GUEST_EMAIL},
        {"account_id": str(uuid.uuid4())},
    ],
)
def test_a_malformed_report_is_refused(
    api_client: TestClient, owner_session: Session, change: dict[str, str]
) -> None:
    """Outside the closed sets, too long, or two contacts: 422, nothing stored."""
    owner_id = _published_owner(owner_session)
    body = {
        "target_kind": "owner_listing",
        "target_id": str(owner_id),
        "reason": "other",
        **change,
    }

    response = api_client.post(PATH, json=body, headers=_network())

    assert response.status_code == 422, response.text
    assert response.json()["error"]["code"] == "REQUEST_INVALID"
    assert (
        owner_session.execute(sa.text("SELECT count(*) FROM hub_report")).scalar_one()
        == 0
    )


@pytest.mark.parametrize(
    ("change", "code"),
    [
        ({"contact_phone": "12345"}, "PHONE_INVALID"),
        ({"contact_email": "not an address"}, "EMAIL_INVALID"),
    ],
)
def test_a_contact_is_validated_by_the_existing_field_types(
    api_client: TestClient,
    owner_session: Session,
    change: dict[str, str],
    code: str,
) -> None:
    """The phone and email types refuse as they do on every other form."""
    owner_id = _published_owner(owner_session)
    body = {
        "target_kind": "owner_listing",
        "target_id": str(owner_id),
        "reason": "other",
        **change,
    }

    response = api_client.post(PATH, json=body, headers=_network())

    assert response.status_code == 400, response.text
    assert response.json()["error"]["code"] == code
    count = "SELECT count(*) FROM hub_report"
    assert owner_session.execute(sa.text(count)).scalar_one() == 0


def test_every_unreportable_target_answers_one_refusal(
    api_client: TestClient, owner_session: Session
) -> None:
    """A draft, a suspended page and an id naming nothing read the same."""
    draft = make_teacher(owner_session)
    publish_owner(owner_session, draft.owner_id, status="draft")
    suspended = make_teacher(owner_session)
    publish_owner(owner_session, suspended.owner_id, status="suspended")

    answers = [
        api_client.post(
            PATH,
            json={"target_kind": kind, "target_id": str(target), "reason": "other"},
            headers=_network(),
        )
        for kind, target in (
            ("owner_listing", draft.owner_id),
            ("owner_listing", suspended.owner_id),
            ("owner_listing", uuid.uuid4()),
            ("batch_listing", draft.batch_id),
            ("review", uuid.uuid4()),
        )
    ]

    assert {a.status_code for a in answers} == {404}
    assert len({a.content for a in answers}) == 1
    assert answers[0].json()["error"]["code"] == "REPORT_TARGET_NOT_FOUND"


def test_a_phone_number_in_the_details_is_refused(
    api_client: TestClient, owner_session: Session
) -> None:
    """The details are listing-adjacent text; the contact box is the place."""
    owner_id = _published_owner(owner_session)

    response = api_client.post(
        PATH,
        json={
            "target_kind": "owner_listing",
            "target_id": str(owner_id),
            "reason": "other",
            "details": "Call me on 01711 234567",
        },
        headers=_network(),
    )

    assert response.status_code == 400, response.text
    assert response.json()["error"]["code"] == "HUB_TEXT_CONTAINS_CONTACT"


@pytest.mark.usefixtures("reviews_on")
def test_a_guest_child_safety_report_holds_nothing(
    api_client: TestClient, owner_session: Session
) -> None:
    """The review stays published; only an administrator can take it down."""
    teacher = make_teacher(owner_session)
    publish_owner(owner_session, teacher.owner_id)
    publish_batch(owner_session, teacher.owner_id, teacher.batch_id)
    review_ids = []
    for rating in (5, 4, 3):
        author = Account(
            phone=f"+88017{uuid.uuid4().int % 10**8:08d}",
            created_at=dt.datetime.now(tz=dt.UTC),
        )
        owner_session.add(author)
        owner_session.commit()
        review_ids.append(
            owner_session.execute(
                sa.text(
                    "INSERT INTO review (id, batch_id, author_account_id, "
                    "author_role, rating, body, status, tenure_bucket, "
                    "published_month) VALUES (gen_random_uuid(), :b, :a, "
                    "'guardian', :r, 'Good classes', 'published', 'lt_6m', "
                    "DATE '2026-11-01') RETURNING id"
                ),
                {"b": teacher.batch_id, "a": author.id, "r": rating},
            ).scalar_one()
        )
        owner_session.commit()
    review_id = review_ids[0]

    response = api_client.post(
        PATH,
        json={
            "target_kind": "review",
            "target_id": str(review_id),
            "reason": "child_safety",
        },
        headers=_network(),
    )
    assert response.status_code == 202, response.text

    status = owner_session.execute(
        sa.text("SELECT status::text FROM review WHERE id = :r"), {"r": review_id}
    ).scalar_one()
    assert status == "published"
    events = owner_session.execute(
        sa.text("SELECT event::text FROM hub_moderation_event WHERE target_id = :r"),
        {"r": review_id},
    ).scalars()
    assert list(events) == ["report_filed"]


def test_the_table_refuses_a_guest_report_on_a_photo(owner_session: Session) -> None:
    """Whatever writes the row, a guest's report cannot name a photo."""
    with pytest.raises(IntegrityError):
        owner_session.execute(
            sa.text(
                "INSERT INTO hub_report (target_kind, target_id, reason, guest_key) "
                "VALUES ('media', gen_random_uuid(), 'child_safety', :k)"
            ),
            {"k": "0" * 64},
        )
    owner_session.rollback()
    with pytest.raises(IntegrityError):
        owner_session.execute(
            sa.text(
                "INSERT INTO hub_report (target_kind, target_id, reason) "
                "VALUES ('owner_listing', gen_random_uuid(), 'other')"
            )
        )
    owner_session.rollback()


# ----------------------------------------------------------------------------
# The server-rendered form.
# ----------------------------------------------------------------------------


def _pages(api_client: TestClient, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    """Point the page settings at distinctive origins.

    :param api_client: The test client
    :param monkeypatch: The patcher
    :return: The same client
    """
    monkeypatch.setenv(SITE_URL_ENV, SITE)
    monkeypatch.setenv(WEB_APP_URL_ENV, WEB_APP)
    return api_client


def _form(owner_id: uuid.UUID, **fields: str) -> dict[str, str]:
    """Build a form submission about one owner page.

    :param owner_id: The owner
    :param fields: Fields to set or override
    :return: The form fields
    """
    return {
        "kind": "owner_listing",
        "id": str(owner_id),
        "lang": "en",
        "reason": "child_safety",
        "details": "",
        "contact": "",
        **fields,
    }


def test_the_form_renders_with_no_script_and_its_own_policy(
    api_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Both languages; no store; the signed-in screen one link away."""
    client = _pages(api_client, monkeypatch)
    target = uuid.uuid4()  # never looked up: the form reads nothing

    for locale, title in (("en", "Report a problem"), ("bn", "সমস্যা জানান")):
        response = client.get(
            "/report", params={"kind": "review", "id": str(target), "lang": locale}
        )
        assert response.status_code == 200, response.text
        body = response.text
        assert title in body
        assert f'<html lang="{locale}">' in body
        assert '<form method="post" action="/report">' in body
        assert f'name="id" value="{target}"' in body
        assert "<script" not in body
        assert "style=" not in body
        assert f'href="{SITE}/hub-assets/' in body
        assert body.count('type="radio" name="reason"') == len(GUEST_REASONS)
        assert f'href="{WEB_APP}/ui/hub-report?kind=review&amp;id={target}"' in body
        assert response.headers["Content-Security-Policy"] == guest_report_csp()
        assert response.headers["Cache-Control"] == "no-store"
        assert response.headers["X-Frame-Options"] == "DENY"
    assert guest_report_csp() == (
        f"default-src 'none'; style-src {SITE}; form-action 'self'; "
        "base-uri 'none'; frame-ancestors 'none'"
    )


@pytest.mark.parametrize(
    "query",
    [
        {"kind": "media", "id": str(uuid.uuid4())},
        {"kind": "owner_listing", "id": "nope"},
        {"kind": "owner_listing"},
        {},
    ],
)
def test_a_link_naming_no_reportable_target_gets_no_form(
    api_client: TestClient, query: dict[str, str]
) -> None:
    """A photo, a bad id or nothing at all: a notice, and no form to post."""
    response = api_client.get("/report", params=query)

    assert response.status_code == 400
    assert "<form" not in response.text
    assert "be used to report anything" in response.text


def test_the_form_files_a_report_and_says_thank_you(
    api_client: TestClient, owner_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A same-origin post, with no script, files one guest report."""
    client = _pages(api_client, monkeypatch)
    owner_id = _published_owner(owner_session)

    response = client.post(
        "/report",
        data=_form(owner_id, details="Shows a child's name", contact=GUEST_EMAIL),
        headers={"Sec-Fetch-Site": "same-origin", **_network()},
    )

    assert response.status_code == 200, response.text
    assert "Thank you" in response.text
    assert "<form" not in response.text
    row = owner_session.execute(
        sa.text("SELECT reason::text, note, reporter_account_id FROM hub_report")
    ).one()
    assert tuple(row) == ("child_safety", "Shows a child's name", None)
    assert _contacts(owner_session) == [(None, GUEST_EMAIL)]


@pytest.mark.parametrize(
    "headers",
    [
        {"Sec-Fetch-Site": "cross-site"},
        {"Sec-Fetch-Site": "same-site"},
        {"Origin": "https://evil.example.test"},
        {"Origin": "null"},
    ],
)
def test_the_form_refuses_a_post_from_another_origin(
    api_client: TestClient,
    owner_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    headers: dict[str, str],
) -> None:
    """A page elsewhere cannot launder reports through its visitors."""
    client = _pages(api_client, monkeypatch)
    owner_id = _published_owner(owner_session)

    response = client.post(
        "/report", data=_form(owner_id), headers={**headers, **_network()}
    )

    assert response.status_code == 403
    assert "must be sent from its own page" in response.text
    assert (
        owner_session.execute(sa.text("SELECT count(*) FROM hub_report")).scalar_one()
        == 0
    )
    # The app's own origin, without Sec-Fetch-Site, is let through.
    same = client.post(
        "/report", data=_form(owner_id), headers={"Origin": WEB_APP, **_network()}
    )
    assert same.status_code == 200, same.text


def test_the_form_says_what_to_fix_and_keeps_what_was_typed(
    api_client: TestClient, owner_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A bad contact, a number in the details, an unreportable page, a ceiling."""
    client = _pages(api_client, monkeypatch)
    owner_id = _published_owner(owner_session)
    network = _network()

    bad_contact = client.post(
        "/report",
        data=_form(owner_id, contact="12345", details="kept"),
        headers=network,
    )
    assert bad_contact.status_code == 400
    assert "Please check the form" in bad_contact.text
    assert ">kept</textarea>" in bad_contact.text
    assert 'value="12345"' in bad_contact.text

    number = client.post(
        "/report", data=_form(owner_id, details="call 01711234567"), headers=network
    )
    assert number.status_code == 400
    assert "take the phone number out" in number.text

    gone = client.post("/report", data=_form(uuid.uuid4()), headers=network)
    assert gone.status_code == 404
    assert "may already have been taken down" in gone.text

    for n in range(HUB_GUEST_REPORT_IP_HOURLY):
        client.post("/report", data=_form(owner_id, details=f"n{n}"), headers=network)
    refused = client.post(
        "/report", data=_form(owner_id, details="more"), headers=network
    )
    assert refused.status_code == 429
    assert "Too many reports" in refused.text


def test_the_form_is_in_bangla_when_the_page_was(
    api_client: TestClient, owner_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The language rides along in a hidden field."""
    client = _pages(api_client, monkeypatch)
    owner_id = _published_owner(owner_session)

    response = client.post(
        "/report", data=_form(owner_id, lang="bn"), headers=_network()
    )

    assert response.status_code == 200, response.text
    assert "ধন্যবাদ" in response.text


def test_deleting_an_account_with_the_same_number_removes_a_guest_contact(
    owner_session: Session, restricted_session: Session
) -> None:
    """The contact is the number's; the report, which names nobody, stays."""
    owner_id = _published_owner(owner_session)
    stored = reports.file_guest(
        restricted_session,
        "owner_listing",
        owner_id,
        "spam",
        None,
        reports.GuestContact(phone=GUEST_PHONE),
        ip_prefix="2001:db8:dead::/64",
        coarse_prefix="2001:db8::/48",
        now=dt.datetime(2026, 11, 29, 9, 0, tzinfo=dt.UTC),
    )
    assert stored is True
    owner_session.add(Account(phone=GUEST_PHONE, created_at=dt.datetime.now(tz=dt.UTC)))
    owner_session.commit()

    delete_account(owner_session, GUEST_PHONE)

    assert _contacts(owner_session) == []
    count = "SELECT count(*) FROM hub_report WHERE reporter_account_id IS NULL"
    assert owner_session.execute(sa.text(count)).scalar_one() == 1
