"""The public already-added lookup is gone, and stays gone.

Owner decision, 2026-11-30: sign-up never says, before the code is
verified, whether a teacher already added a number. The web and Android
clients stopped calling ``GET /v1/accounts/already-added`` first; this
is the server half. A route that quietly came back would reopen the
pre-verification disclosure, so its absence is asserted on both
surfaces a client can reach it through: the live application and the
published contract.
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.auth.ceilings import ScopeKind
from app.contract.routes import PUBLIC_ROUTES
from app.main import app

_PATH = "/v1/accounts/already-added"


def test_the_lookup_answers_404_for_a_phone_and_an_email(client: TestClient) -> None:
    """Both forms the route used to take reach no handler.

    :param client: A client against the restricted engine
    :return: None
    """
    by_phone = client.get(_PATH, params={"phone": "+8801711234567"})
    by_email = client.get(_PATH, params={"email": "rina@example.com"})
    bare = client.get(_PATH)

    assert by_phone.status_code == 404
    assert by_email.status_code == 404
    assert bare.status_code == 404


def test_the_lookup_is_absent_from_the_contract() -> None:
    """Neither the path, its operation nor its response schema is published.

    :return: None
    """
    document = app.openapi()

    assert _PATH not in document["paths"]
    assert "AlreadyAddedResponse" not in document["components"]["schemas"]
    assert ("GET", _PATH) not in PUBLIC_ROUTES


def test_the_lookup_has_no_ceiling_left_to_count() -> None:
    """The lookup's own cascade went with it; the username lookups stay.

    :return: None
    """
    values = {kind.value for kind in ScopeKind}

    assert not {v for v in values if v.startswith("lk_")}
    assert {"un_lk_ip_hour", "un_lk_ip48_hour", "un_lk_global_hr"} <= values
