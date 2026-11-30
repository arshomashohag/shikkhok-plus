"""The route-enumeration gate: every route resolves a lens.

Written before the implementation [NFR14.5-14.7]: a wrong answer here is an
authorization error that passes silently, which is the team's test-first
predicate.

The failure mode this guards against is not a *wrong* lens -- it is a
**forgotten** one. A dependency nobody added produces an endpoint that works
perfectly and authorizes nothing, and review cannot reliably catch an
absence.

The gate runs against the real application object at test collection time,
so an unlensed endpoint reddens CI on the commit that adds it rather than
when someone remembers to look.
"""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

import pytest
from fastapi import Depends, FastAPI

from app.authz.lenses import GuardianLens, TeacherLens
from app.contract.routes import (
    LENS_EXEMPT_AUTHENTICATED,
    PUBLIC_ROUTES,
    unlensed_routes,
)
from app.main import app as real_app


def _teacher_lens() -> TeacherLens:
    """Stand in for U3's teacher-lens resolver.

    :return: A teacher lens
    """
    return TeacherLens(account_id=UUID(int=1), owner_id=UUID(int=2))


def _composed_dependency(
    lens: Annotated[TeacherLens, Depends(_teacher_lens)],
) -> TeacherLens:
    """Nest a lens inside another dependency.

    The harness must walk ``route.dependant`` recursively, because this is
    an ordinary shape rather than an exotic one.

    :param lens: The nested lens
    :return: The same lens
    """
    return lens


def _dual_lens() -> TeacherLens | GuardianLens:
    """Stand in for the dual-lens account of AC10.1.8.

    :return: Either lens
    """
    raise NotImplementedError


def test_public_route_count_is_fixed() -> None:
    """``PUBLIC_ROUTES`` is a fixed set of exactly twenty-two.

    The length assertion is the control: a TWENTY-THIRD entry is a diff
    against a stated number rather than a line appended to a growing
    list. It has already done that job several times -- the staging
    outbox route broke this test on the commit that added it, and D1's
    two signup routes broke it again, and the three admin sign-in routes
    a third time, and the app sign-in's second step a fourth [0028],
    password sign-in and setup a fifth [0032], the public username
    lookup a sixth [U1: BR3.5], and the public hub's four cacheable pages
    a seventh [H2], and the hub's page-view counting image an eighth
    [0050], and reporting a hub page without an account a ninth [0055],
    which is exactly what an unauthenticated route deserves. Removing the
    already-added lookup (2026-11-30) moved it down, by the same edit.

    :return: None
    """
    assert len(PUBLIC_ROUTES) == 22
    assert {
        ("GET", "/hub/{locale}"),
        ("GET", "/hub/{locale}/t/{owner_slug}"),
        ("GET", "/hub/{locale}/t/{owner_slug}/{batch_slug}"),
        ("GET", "/hub/sitemap.xml"),
    } <= PUBLIC_ROUTES


def test_public_routes_contains_the_contracted_entries() -> None:
    """The entries the contract fixes, by name.

    :return: None
    """
    assert ("POST", "/v1/auth/otp") in PUBLIC_ROUTES
    assert ("POST", "/v1/auth/verify") in PUBLIC_ROUTES
    assert ("GET", "/health") in PUBLIC_ROUTES
    assert ("GET", "/account-deletion") in PUBLIC_ROUTES
    assert ("POST", "/account-deletion") in PUBLIC_ROUTES
    # D1's signup: the product's first unauthenticated WRITE, bounded by
    # signup's own ceilings [BR2.1].
    assert ("POST", "/v1/accounts") in PUBLIC_ROUTES
    # D1's already-added lookup is gone (owner decision, 2026-11-30):
    # sign-up never says, before the code is verified, whether a teacher
    # already added a number.
    assert ("GET", "/v1/accounts/already-added") not in PUBLIC_ROUTES
    # Admin sign-in [0028]: unauthenticated, but every one of them is
    # behind `admin_gate` -- the admin hostname's header and network.
    assert ("POST", "/v1/admin/auth/otp") in PUBLIC_ROUTES
    assert ("POST", "/v1/admin/auth/verify") in PUBLIC_ROUTES
    assert ("POST", "/v1/admin/auth/mfa") in PUBLIC_ROUTES
    # The app sign-in's second step [0028]: no token yet, bounded by its
    # challenge and the factor's lock.
    assert ("POST", "/v1/auth/mfa") in PUBLIC_ROUTES
    # The username availability lookup [U1: BR3.5]: a POST with a body,
    # so no username reaches a URL [NFR3.5].
    assert ("POST", "/v1/accounts/username-availability") in PUBLIC_ROUTES
    assert ("GET", "/v1/accounts/username-availability") not in PUBLIC_ROUTES
    # Reporting a hub page without an account [0055]: the JSON endpoint and
    # the form's two routes, each bounded per network and holding nothing.
    assert ("POST", "/v1/hub/guest-reports") in PUBLIC_ROUTES
    assert ("GET", "/report") in PUBLIC_ROUTES
    assert ("POST", "/report") in PUBLIC_ROUTES
    assert ("POST", "/v1/hub/reports") not in PUBLIC_ROUTES

    # **The count, asserted.** The docstring on PUBLIC_ROUTES claimed
    # "exactly five, and the count is asserted" while holding six entries
    # and asserting no count at all -- the membership checks above pass
    # whatever else the set contains. Added 2026-10-22.
    #
    # This is the half that matters: membership proves the known routes are
    # present, and only the count catches a SEVENTH being appended. Adding a
    # public route should mean editing this number, which is a reviewable,
    # deliberate act rather than one more line in a growing list.
    assert len(PUBLIC_ROUTES) == 22, (
        f"PUBLIC_ROUTES holds {len(PUBLIC_ROUTES)} entries, not 22: "
        f"{sorted(PUBLIC_ROUTES)}. A public route is reachable with no "
        f"authentication at all. If the addition is intended, change the "
        f"number here and in the docstring in the same commit."
    )


def test_lens_exempt_set_holds_exactly_the_known_routes() -> None:
    """``LENS_EXEMPT_AUTHENTICATED`` holds exactly these routes.

    Kept separate from ``PUBLIC_ROUTES`` for a concrete reason: with one
    combined list, whoever first hits a failing refresh route takes the
    cheapest green edit and adds it to the public set, after which nothing
    records that the route must stay authenticated.

    **The set is the control**: each entry it gained -- ``/v1/me``, the
    invitation listing, the in-app deletion route, the profile write and
    the inbox pair -- had to be justified here rather than appended.

    Each exemption needs a reason that is a property of the route, not a
    convenience:

    - refresh presents a refresh token, not an access token, so there is
      no authenticated account to resolve a lens from yet;
    - ``/v1/me`` is the route that REPORTS the lenses, so requiring one
      would mean an account had to know what it was before it could ask;
    - ``/v1/invitations`` is the route that REPORTS which invitation
      lenses exist, on exactly that reasoning. The four PER-SEAT
      invitation routes each resolve an ``InvitationLens``, so the
      exemption covers the listing alone and nothing it links to;
    - ``DELETE /v1/me`` acts on the authenticated account ITSELF, so
      there is no other account's data to scope -- and requiring a lens
      would leave an account holding none of the three unable to delete
      itself, which is the account with the least reason to stay;
    - the inbox pair reads and marks only the caller's own messages and
      takes no id from the request, and a lens would hide a reminder
      from the guardian it is about;
    - the deletion summary reads only what the caller owns, and must
      answer zeros, not a refusal, for an account owning nothing;
    - the help centre's four routes act only on the caller's own
      tickets, scoped by account id in SQL, and a lens would lock out
      the account holding none, which is the one most likely to need
      help;
    - the password and contact routes act only on the caller's own
      account, and an email-only account whose seats have not reached it
      yet holds no lens until it adds the phone number that links them;
    - a join request's target and send act as the caller alone and
      answer one identical refusal for every target that is not a
      published owner accepting requests, and the guardian's own list
      and withdrawal are scoped by account id in SQL: a guardian asking
      to join holds no lens on that owner yet, which is the point.

    :return: None
    """
    assert LENS_EXEMPT_AUTHENTICATED == frozenset(
        {
            ("POST", "/v1/auth/refresh"),
            # The two ways a session ends server-side [C-21]: logout
            # presents the refresh token as refresh does; sign out
            # everywhere acts on the caller itself, as DELETE /v1/me does.
            ("POST", "/v1/auth/logout"),
            ("POST", "/v1/auth/logout-all"),
            ("GET", "/v1/me"),
            # The write half of the same row, added 2026-10-27 on
            # exactly GET /v1/me's reasoning: it touches only the
            # authenticated account's own profile, and row-level
            # security is what bounds it.
            ("PATCH", "/v1/me"),
            ("GET", "/v1/invitations"),
            ("DELETE", "/v1/me"),
            ("GET", "/v1/me/notifications"),
            ("POST", "/v1/me/notifications/read"),
            ("GET", "/v1/me/notifications/{notification_id}"),
            ("POST", "/v1/me/notifications/{notification_id}/read"),
            ("GET", "/v1/me/deletion-summary"),
            # Opening a centre acts on the caller itself, and the offer
            # listing reports which membership lenses exist [0022].
            ("POST", "/v1/centres"),
            ("GET", "/v1/memberships"),
            # The caller's own accepted memberships and name consent, scoped
            # by account id in SQL and taking no id from the request [0036].
            ("GET", "/v1/me/centre-memberships"),
            # A centre teacher's own classes; the per-class routes each
            # resolve a ClassTeacherLens [C4].
            ("GET", "/v1/me/classes"),
            ("GET", "/v1/me/exams"),
            ("GET", "/v1/me/pay"),
            # The caller's own help-centre tickets [0027].
            ("GET", "/v1/me/help/tickets"),
            ("POST", "/v1/me/help/tickets"),
            ("GET", "/v1/me/help/tickets/{ticket_id}"),
            ("POST", "/v1/me/help/tickets/{ticket_id}/messages"),
            # Reporting a published hub listing [0036]: acts as the caller
            # alone; only a published listing is reportable and every other
            # target refuses identically.
            ("POST", "/v1/hub/reports"),
            # The batches the caller may review or has reviewed [H4]: it
            # REPORTS which reviewer lenses exist, on /v1/invitations's
            # reasoning; the per-batch my-review routes each resolve a
            # ReviewerLens.
            ("GET", "/v1/hub/reviewable"),
            # A join request [H5]: the target and the send act as the
            # caller alone, reach only a published owner that accepts
            # requests, and answer every other target identically; the
            # guardian's own list and withdrawal are scoped by account id
            # in SQL.
            ("GET", "/v1/hub/owners/{owner_slug}/enquiry-target"),
            ("POST", "/v1/hub/owners/{owner_slug}/enquiries"),
            ("GET", "/v1/me/hub/enquiries"),
            ("DELETE", "/v1/me/hub/enquiries/{enquiry_id}"),
            # A family's interest in a listed batch [0049], on the join
            # request's reasoning, route for route.
            ("GET", "/v1/hub/owners/{owner_slug}/batches/{batch_id}/interest-target"),
            ("POST", "/v1/hub/owners/{owner_slug}/batches/{batch_id}/interest"),
            ("GET", "/v1/me/hub/interests"),
            ("DELETE", "/v1/me/hub/interests/{interest_id}"),
            # The caller's own two-step verification settings [0028].
            ("GET", "/v1/me/mfa"),
            ("POST", "/v1/me/mfa/setup"),
            ("POST", "/v1/me/mfa/confirm"),
            ("POST", "/v1/me/mfa/disable"),
            ("POST", "/v1/me/mfa/recovery-codes"),
            # The caller's own password, phone number and email address
            # [0032]: an email-only student holding no lens yet is exactly
            # who must be able to add the number that brings their seats.
            ("POST", "/v1/me/password"),
            ("POST", "/v1/me/contact"),
            ("POST", "/v1/me/contact/verify"),
            # Removing one of the caller's own contacts [U2: FR8.4]; it asks
            # for the account's password.
            ("POST", "/v1/me/contact/remove"),
            # The caller's own username [U1: BR3.5]: its lookup differs from
            # the public one only for names the caller holds, and the change
            # writes only the caller's own name.
            ("POST", "/v1/me/username-availability"),
            ("PUT", "/v1/me/username"),
        }
    )


def test_the_two_allowlists_are_disjoint() -> None:
    """No route is both public and authenticated-but-lens-exempt.

    :return: None
    """
    assert not (PUBLIC_ROUTES & LENS_EXEMPT_AUTHENTICATED)


def test_unlensed_route_is_reported_by_path() -> None:
    """A route resolving no lens is reported, naming its path.

    :return: None
    """
    app = FastAPI()

    @app.get("/v1/batches")
    def _read_batches() -> dict[str, str]:
        return {}

    violations = unlensed_routes(app)

    assert [violation.path for violation in violations] == ["/v1/batches"]


def test_lensed_route_is_not_reported() -> None:
    """A route whose dependency returns a lens passes.

    :return: None
    """
    app = FastAPI()

    @app.get("/v1/batches")
    def _read_batches(
        lens: Annotated[TeacherLens, Depends(_teacher_lens)],
    ) -> dict[str, str]:
        return {}

    assert unlensed_routes(app) == []


def test_nested_lens_dependency_is_found() -> None:
    """A lens nested inside a composed dependency counts.

    :return: None
    """
    app = FastAPI()

    @app.get("/v1/batches")
    def _read_batches(
        lens: Annotated[TeacherLens, Depends(_composed_dependency)],
    ) -> dict[str, str]:
        return {}

    assert unlensed_routes(app) == []


def test_union_lens_dependency_is_found() -> None:
    """A union of lens types counts, since every member qualifies.

    :return: None
    """
    app = FastAPI()

    @app.get("/v1/enrollments")
    def _read_enrollments(
        lens: Annotated[TeacherLens | GuardianLens, Depends(_dual_lens)],
    ) -> dict[str, str]:
        return {}

    assert unlensed_routes(app) == []


def test_public_route_is_exempt() -> None:
    """An unlensed route on the public allowlist is not reported.

    :return: None
    """
    app = FastAPI()

    @app.get("/health")
    def _health() -> dict[str, str]:
        return {}

    assert unlensed_routes(app) == []


def test_refresh_route_is_exempt_without_being_public() -> None:
    """The refresh route passes via the authenticated-exempt set.

    :return: None
    """
    app = FastAPI()

    @app.post("/v1/auth/refresh")
    def _refresh() -> dict[str, str]:
        return {}

    assert unlensed_routes(app) == []
    assert ("POST", "/v1/auth/refresh") not in PUBLIC_ROUTES


def test_unresolvable_annotation_fails_naming_the_route() -> None:
    """An unresolvable dependency annotation fails the build loudly.

    It is never swallowed: a resolver error that returned a default would
    make this entire gate pass universally.

    :return: None
    """
    app = FastAPI()

    def _broken_resolver() -> None:
        raise NotImplementedError

    _broken_resolver.__annotations__["return"] = "NoSuchLensType"

    @app.get("/v1/broken")
    def _broken(
        lens: Annotated[object, Depends(_broken_resolver)],
    ) -> dict[str, str]:
        return {}

    with pytest.raises(Exception, match="/v1/broken"):
        unlensed_routes(app)


def test_the_real_app_has_no_unlensed_routes() -> None:
    """The real application object passes the gate.

    In B2 this iterates an empty route set, which is exactly why the
    committed violation fixtures exist: a passing test and a vacuous test
    are the same colour.

    :return: None
    """
    assert unlensed_routes(real_app) == []


# ---------------------------------------------------------------------------
# THE GUARD THIS GATE DID NOT HAVE.
#
# `app.routes` does not always hold APIRoute objects: in this FastAPI
# version an included router appears as an opaque _IncludedRouter, so
# `isinstance(route, APIRoute)` matched NOTHING and this gate -- the one
# control guaranteeing no endpoint ships unlensed -- passed against zero
# routes. It reported a clean application because it was looking at an
# empty list.
#
# A gate that quietly stops covering anything is worse than one that
# fails, and nothing here would have noticed. These two tests make the
# count itself an assertion.
# ---------------------------------------------------------------------------


def test_the_gate_sees_every_route_the_openapi_document_has() -> None:
    from app.contract.routes import _api_routes

    document = real_app.openapi()
    documented = {
        (method.upper(), path)
        for path, operations in document["paths"].items()
        for method in operations
    }
    enumerated = {
        (method, route.path)
        for route in _api_routes(real_app)
        for method in sorted(route.methods or set())
    }

    missing = documented - enumerated
    assert missing == set(), (
        f"the gate cannot see these routes, so it does not check them: "
        f"{sorted(missing)}"
    )


def test_the_gate_sees_a_non_trivial_number_of_routes() -> None:
    from app.contract.routes import _api_routes

    # A floor, not an exact count: the exact number changes with every
    # Unit, and a test that has to be edited on every change gets edited
    # without being read. Zero and "a handful" are what matter.
    assert len(_api_routes(real_app)) >= 10
