"""The route-enumeration gate: every route resolves a lens.

The failure mode is not a *wrong* lens -- it is a **forgotten** one. A
dependency nobody added produces an endpoint that works perfectly and
authorizes nothing, and review cannot reliably catch an absence, so this
must fail in CI.

``unlensed_routes`` takes the application as an argument rather than
reaching for a module-level one. That is what lets the committed violation
fixture and the real gate call **one function**: without it the fixture
exercises a parallel implementation that can drift silently, so the fixture
keeps passing while the real gate is broken -- precisely the false
confidence the fixtures exist to prevent.
"""

from __future__ import annotations

from dataclasses import dataclass

from fastapi import FastAPI
from fastapi.dependencies.models import Dependant
from fastapi.routing import APIRoute

from app.authz.annotations import resolve_lens_type

__all__ = [
    "CLASS_TEACHER_ROUTES",
    "LENS_EXEMPT_AUTHENTICATED",
    "PLATFORM_ADMIN_ROUTES",
    "PUBLIC_CACHEABLE_ROUTES",
    "PUBLIC_ROUTES",
    "REVIEWER_ROUTES",
    "RouteViolation",
    "authenticated_cacheable_routes",
    "class_teacher_routes",
    "platform_admin_routes",
    "reviewer_routes",
    "unlensed_routes",
]

#: The public hub's four pages [H2]: the landing and search page, an
#: owner's page, a batch's page, and the sitemap.
_HUB_PAGES: frozenset[tuple[str, str]] = frozenset(
    {
        ("GET", "/hub/{locale}"),
        ("GET", "/hub/{locale}/t/{owner_slug}"),
        ("GET", "/hub/{locale}/t/{owner_slug}/{batch_slug}"),
        ("GET", "/hub/sitemap.xml"),
    }
)

#: Public routes whose responses a shared cache may serve to anyone. A
#: subset of :data:`PUBLIC_ROUTES`, GET only, and none may depend on an
#: authenticated account: :func:`authenticated_cacheable_routes` enforces it.
#: Exactly the hub's four pages, asserted by
#: ``tests/contract/test_public_cacheable.py``.
PUBLIC_CACHEABLE_ROUTES: frozenset[tuple[str, str]] = _HUB_PAGES

#: Routes reachable with no authentication at all. **Exactly twenty-two**,
#: and the count IS asserted: a twenty-third entry is a diff against a
#: stated number rather than a line appended to a growing list. The three
#: admin sign-in routes moved it from eight, the app sign-in's second
#: step to twelve [0028], password sign-in and password setup to
#: fourteen [0032], the public username lookup to fifteen [U1: BR3.5],
#: the public hub's four pages to nineteen [H2], the hub's page-view
#: counting image to twenty [0050], and reporting a hub page without an
#: account -- its JSON endpoint and its form's two routes -- to
#: twenty-three [0055]. Removing the already-added lookup brought it back
#: to twenty-two (owner decision, 2026-11-30: sign-up never says, before
#: the code is verified, whether a teacher already added a number).
#:
#: The number read "five" over a six-entry set until 2026-10-22 — the two
#: deletion routes were added without it, so the stated count and the
#: asserted count had diverged and nothing noticed, because nothing asserted
#: the count at all. Corrected along with the assertion that now makes the
#: claim real [practices 2026-10-22: a comment may not state a number that
#: nothing checks]. D1 adds two and moves the number with them.
#:
#: **D1's `POST /v1/accounts` is the product's first unauthenticated
#: WRITE** [BR2.1]. It must be public because there is no session to
#: authenticate with before an account exists. It is bounded by signup's
#: OWN ceilings, counted separately from the OTP path's, and reaches no
#: batch, fee, mark or attendance record [logical-components § 4]. D1's
#: other entry, the already-added lookup, was removed on 2026-11-30.
#:
#: **The two `/account-deletion` entries now have handlers, and D6 added
#: no entry here.** They were allowlisted ahead of the handlers as
#: pre-declared D6 scope — deliberate and not a hole, since an allowlist
#: entry grants nothing on its own: the route-enumeration gate walks
#: REGISTERED routes and an unregistered path is unreachable. What it bought
#: is exactly what happened: D6 landed handlers against entries already under
#: review, rather than editing the public-route allowlist in the same commit
#: that added a public route.
#:
#: It also shaped the implementation rather than merely recording it. The
#: external path needs two steps — send a code, then spend it — and a
#: separate `/account-deletion/code` would have been one more entry here.
#: So `POST /account-deletion` carries both steps, selected by whether the
#: body names a code [BR3.2].
#:
#: **D6's in-app route is NOT here.** `DELETE /v1/me` is authenticated and
#: goes in `LENS_EXEMPT_AUTHENTICATED` below, which is the whole reason that
#: set is separate.
PUBLIC_ROUTES: frozenset[tuple[str, str]] = frozenset(
    {
        ("POST", "/v1/auth/otp"),
        ("POST", "/v1/auth/verify"),
        ("POST", "/v1/accounts"),
        ("GET", "/health"),
        ("GET", "/account-deletion"),
        ("POST", "/account-deletion"),
        # Platform administrator sign-in [0028]. Unauthenticated because
        # a person signing in has nothing to authenticate with yet, but
        # NOT reachable by anyone: every one of them depends on
        # `admin_gate`, which refuses a request that did not come
        # through the admin hostname's distribution (its secret header)
        # from an allowed network. The SMS step texts only allowlisted
        # numbers and answers every number identically; the code it
        # sends reaches only the authenticator step, which grants
        # nothing until a second factor is typed.
        ("POST", "/v1/admin/auth/otp"),
        ("POST", "/v1/admin/auth/verify"),
        ("POST", "/v1/admin/auth/mfa"),
        # The app sign-in's second step [0028], public on `/verify`'s
        # reasoning: the person has no token yet. It is bounded by its
        # challenge, which only a verified SMS code yields, and by the
        # shared factor's lock after five wrong codes.
        ("POST", "/v1/auth/mfa"),
        # Passwords [0032], public on `/verify`'s reasoning: the person
        # has no token yet. Sign-in is bounded per phone number or
        # address and per network, answers every failure identically,
        # and leads only to the existing authenticator step for an
        # account that has one. Setup is bounded by its token, which only
        # a verified code yields and which the password it sets spends.
        ("POST", "/v1/auth/password"),
        ("POST", "/v1/auth/password/setup"),
        # The username availability lookup [U1: FR3.3, BR3.5], public
        # because the sign-up form asks it while the name is typed,
        # before any account exists. It says
        # only available, unavailable, invalid or reserved -- a held name
        # reads as a taken one -- is bounded per network by its own
        # ceilings, and takes the name in a POST body so no username
        # reaches a URL or an access log [NFR3.5].
        ("POST", "/v1/accounts/username-availability"),
        # Staging only, and absent entirely in production -- the router
        # is not registered unless the environment permits it. It is
        # public because it must work before anyone can authenticate,
        # which is its whole purpose.
        ("GET", "/staging/last-otp"),
        # The public hub's four pages [H2], public because they are the
        # product's shop window: an anonymous reader and a crawler must
        # reach them, and a shared cache serves them, so they are also
        # PUBLIC_CACHEABLE_ROUTES and may depend on no authentication.
        # They read only the four public views, as the hub reader, from a
        # handler inside app/hub/public whose imports the public import
        # gate confines; they write nothing but the per-network read
        # counter, bounded at HUB_PUBLIC_READ_IP_MINUTE; and a draft,
        # hidden or suspended listing answers the same 404 as one that
        # never existed.
        *_HUB_PAGES,
        # The hub's page-view counting image [0050], public because the
        # pages it counts are: an anonymous reader's browser loads it. It
        # is NOT cacheable -- it answers ``no-store`` so the edge cache,
        # which serves the pages themselves, passes every load through. It
        # writes one number per page per day and reads nothing about the
        # request; it shares the pages' read ceiling, answers the same
        # image whatever it is asked, and lives in app/api/hub_public.py,
        # outside the public package, because its table is not the hub
        # reader's to see.
        ("GET", "/hub/v/{kind}/{page_id}.gif"),
        # Reporting a public hub page without an account [0055] (owner
        # decision, 2026-11-29), public because a guest has nothing to
        # authenticate with. Each writes one report that changes nothing
        # public and holds nothing, whatever its reason; each is bounded
        # per network by its own ceiling, consumed before the target is
        # looked up; every unreportable target answers one refusal and an
        # identical waiting report answers as a new one, so neither tells
        # a caller anything the public page does not. The form's pair sits
        # on the app host beside `/account-deletion`, and its POST refuses
        # a browser's submission from any other origin.
        ("POST", "/v1/hub/guest-reports"),
        ("GET", "/report"),
        ("POST", "/report"),
    }
)

#: Authenticated routes that resolve no lens. Deliberately a SEPARATE set:
#: with one combined allowlist, whoever first hits a failing refresh route
#: takes the cheapest green edit and adds it to PUBLIC_ROUTES, after which
#: nothing records that the route must stay authenticated.
LENS_EXEMPT_AUTHENTICATED: frozenset[tuple[str, str]] = frozenset(
    {
        ("POST", "/v1/auth/refresh"),
        # Logout presents the refresh token, exactly as refresh does and
        # for the same reason [C-21]: a client whose access token has
        # expired must still be able to end its session. Here and not in
        # PUBLIC_ROUTES on refresh's reasoning -- a refresh token IS a
        # credential, and this set keeps that recorded.
        ("POST", "/v1/auth/logout"),
        # Sign out everywhere, on DELETE /v1/me's reasoning: it acts on
        # the authenticated account itself, takes no id from the
        # request, and an account holding no lens must still be able to
        # end its own sessions [C-21].
        ("POST", "/v1/auth/logout-all"),
        # The route that REPORTS the lenses, so it cannot require one:
        # an account would have to already know what it was in order to
        # ask what it is. Every value it returns is derived from the
        # authenticated account id and it reads nothing another account
        # could own, which is what makes the exemption safe rather than
        # merely necessary.
        ("GET", "/v1/me"),
        # The WRITE half of the same row, added 2026-10-27, exempt on
        # exactly GET /v1/me's reasoning and no wider. It reads and
        # writes only `profile` for the authenticated account id,
        # which no lens would narrow further: a lens says which OTHER
        # people's data you may reach, and this reaches none.
        #
        # What actually bounds it is row-level security. The app
        # connects as the restricted role and the policy on `profile`
        # admits only the owner's row, so a write aimed at another
        # account fails at the database rather than relying on the
        # handler [TC-13, D-7].
        ("PATCH", "/v1/me"),
        # The route that REPORTS which invitation lenses exist, exempt
        # on exactly GET /v1/me's reasoning: requiring one would mean a
        # person had to already know which seats they were offered in
        # order to ask. Every row it returns is resolved from the
        # authenticated account id by `available_invitations`, and the
        # four per-seat routes beneath it DO each resolve an
        # InvitationLens -- so the exemption covers the listing alone
        # and not anything it links to.
        ("GET", "/v1/invitations"),
        # D6's in-app deletion path. The FOURTH exemption, and the
        # count's fourth firing: each previous one forced the entry to
        # be justified rather than appended, and this is the reason for
        # this one.
        #
        # It acts on the authenticated account ITSELF, so there is no
        # other account's data to scope and a lens would carry nothing
        # the handler could use. Requiring one would be worse than
        # redundant: an account holding none of the three lenses -- a
        # person who signed up, was never enrolled and owns no batch --
        # could not delete itself at all, and that is precisely the
        # account with the least reason to stay.
        #
        # Authenticated and NOT public, which is the whole point of
        # this set being separate: the external, unauthenticated path
        # is the `/account-deletion` pair, and it proves ownership with
        # a verified code instead.
        ("DELETE", "/v1/me"),
        # The reader's own inbox, added 2026-10-28, exempt on exactly
        # GET /v1/me's reasoning. Both read and write only rows WHERE
        # account_id is the authenticated account, and take no id from
        # the request. A lens would scope nothing, and requiring one
        # would hide a fee reminder from a guardian whose seat is
        # precisely what the reminder is about.
        ("GET", "/v1/me/notifications"),
        ("POST", "/v1/me/notifications/read"),
        # The per-item pair, added 2026-10-31, exempt on the same
        # reasoning and no wider. The id is checked against the caller
        # in SQL (`owned_item`, `mark_one_read`), so another account's id
        # is refused exactly as a missing one is and reaches none of
        # that account's data. The detail's content is gated by the
        # caller's own lens onto the seat, resolved inside the call.
        ("GET", "/v1/me/notifications/{notification_id}"),
        ("POST", "/v1/me/notifications/{notification_id}/read"),
        # What stays if the caller deletes their account, added
        # 2026-10-28 on DELETE /v1/me's reasoning: it reads only what the
        # authenticated account itself owns, and an account owning
        # nothing must get zeros rather than a lens refusal.
        ("GET", "/v1/me/deletion-summary"),
        # Opening a coaching centre, added 2026-11-06 on DELETE /v1/me's
        # reasoning: it acts on the authenticated account itself, which
        # becomes the new centre's first manager, and an account holding
        # no lens must still be able to open one. It reads no other
        # account's data and takes no id from the request.
        ("POST", "/v1/centres"),
        # The centre offers this account holds, exempt on exactly GET
        # /v1/invitations's reasoning: it REPORTS which membership lenses
        # exist, and the two per-offer routes beneath it each resolve a
        # MembershipLens.
        ("GET", "/v1/memberships"),
        # The caller's own accepted memberships and name consent [0036]:
        # scoped by account id in SQL, taking no id from the request, and
        # a centre teacher holds no teacher lens to resolve it through.
        ("GET", "/v1/me/centre-memberships"),
        # A centre teacher's own classes [C4], exempt on GET
        # /v1/invitations's reasoning: it REPORTS which classes the
        # account's memberships are assigned, derived in the query from
        # the authenticated account id, and the three per-class routes
        # beneath it each resolve a ClassTeacherLens for one class.
        ("GET", "/v1/me/classes"),
        # The exams a centre member marks [C4], on the same reasoning;
        # the per-exam routes beneath it each resolve an ExaminerLens.
        ("GET", "/v1/me/exams"),
        # My pay [P1, D15], on the same reasoning: it reports only the
        # salary lines paying the authenticated account, through its own
        # live memberships, in the query that reads them.
        ("GET", "/v1/me/pay"),
        # The help centre [0027], exempt on the inbox's reasoning above
        # and no wider. All four act on the authenticated account's own
        # tickets, each statement scoped by that account id in SQL, so a
        # ticket id belonging to someone else answers the same 404 as
        # one that does not exist. Requiring a lens would lock out the
        # account holding none -- signed up, never enrolled, owning no
        # batch -- which is the person most likely to need help.
        ("GET", "/v1/me/help/tickets"),
        ("POST", "/v1/me/help/tickets"),
        ("GET", "/v1/me/help/tickets/{ticket_id}"),
        ("POST", "/v1/me/help/tickets/{ticket_id}/messages"),
        # Two-step verification settings [0028], exempt on GET /v1/me's
        # reasoning: each acts on the authenticated account's own factor
        # and reads nothing another account owns, and requiring a lens
        # would stop a person who holds none from protecting themselves.
        # Turning it off and renewing recovery codes each also demand a
        # code from the factor itself, not just the session.
        ("GET", "/v1/me/mfa"),
        ("POST", "/v1/me/mfa/setup"),
        ("POST", "/v1/me/mfa/confirm"),
        ("POST", "/v1/me/mfa/disable"),
        ("POST", "/v1/me/mfa/recovery-codes"),
        # The account's own password and its own phone number or email
        # address [0032], exempt on the MFA settings' reasoning: each
        # acts on the authenticated account alone, and a person holding
        # no lens -- an email-only student whose teacher's seats have not
        # reached them yet -- is exactly who must be able to add the
        # phone number that would bring them. Changing a password asks
        # for the current one; adding a destination asks for a code
        # sent to it.
        ("POST", "/v1/me/password"),
        ("POST", "/v1/me/contact"),
        ("POST", "/v1/me/contact/verify"),
        # Removing one of the account's own contacts [U2: FR8.4], on the
        # same reasoning: it acts on the authenticated account alone, and
        # asks for the account's password.
        ("POST", "/v1/me/contact/remove"),
        # The account's own username [U1: BR3.5], on GET /v1/me's
        # reasoning and no wider: each acts on the authenticated account
        # alone and reads nothing another account owns beyond a yes or
        # no. The lookup differs from the public one only for names this
        # account itself holds; the change writes only this account's
        # name, asks for its password for a rename, and is bounded per
        # account and per network. An account holding no lens must be
        # able to choose the username every client asks it for first.
        ("POST", "/v1/me/username-availability"),
        ("PUT", "/v1/me/username"),
        # Reporting a public hub listing [0036], exempt on DELETE /v1/me's
        # reasoning: it acts as the authenticated account alone, takes no
        # owner from the request, and any signed-in reader -- student,
        # guardian or someone holding no lens at all -- may report what
        # they see. A lens would scope nothing here. What bounds it is that
        # only a PUBLISHED listing, a photo on a public page, or a review or
        # reply the public view shows while reviews are on is reportable,
        # every other target answers one identical refusal, a
        # report changes no listing -- a child-safety or personal-information
        # report holds the one photo it names until an administrator
        # decides [H3], and so it does the one review or reply it names
        # [H4], unless filed by the batch's own owner or managers, who may
        # report but never hide [F10] -- and an account may file ten a day.
        ("POST", "/v1/hub/reports"),
        # The batches the caller may review, is waiting to, or reviewed
        # [H4], exempt on exactly GET /v1/invitations's reasoning: it
        # REPORTS which reviewer lenses exist, so requiring one would mean
        # a guardian had to already know which batch they could review in
        # order to ask. Every row is resolved from the authenticated
        # account id by the one eligibility statement, which takes no batch
        # from the request, and the three per-batch my-review routes
        # beneath it each resolve a ReviewerLens -- so the exemption covers
        # the listing alone and nothing it links to.
        ("GET", "/v1/hub/reviewable"),
        # A guardian's join request to a public hub listing [H5], exempt on
        # POST /v1/hub/reports's reasoning: both routes act as the
        # authenticated account alone, and a guardian asking to join holds
        # no lens on that owner yet -- which is the point of asking. A lens
        # would scope nothing here. What bounds them is that the one SQL
        # statement deciding the target (app.hub.enquiries.target.resolve)
        # reaches only a PUBLISHED owner that chose to accept requests,
        # never one the caller runs, and answers every other target -- a
        # slug that never existed included -- with one identical refusal,
        # with nothing read before it; and an account may send five a day.
        ("GET", "/v1/hub/owners/{owner_slug}/enquiry-target"),
        ("POST", "/v1/hub/owners/{owner_slug}/enquiries"),
        # The guardian's own join requests [H5], on the help centre's
        # reasoning: the list and the withdrawal are scoped by account id
        # in SQL, so another account's id is indistinguishable from a
        # missing one, and a lens would lock out the guardian whose seat
        # has not been created yet, which is every guardian who asked.
        ("GET", "/v1/me/hub/enquiries"),
        ("DELETE", "/v1/me/hub/enquiries/{enquiry_id}"),
        # A family's interest in a listed batch [0049], on the join
        # request's reasoning, route for route: the target and the share
        # are bounded by the same one statement (with closed admissions
        # allowed), and the family's own list and withdrawal are scoped by
        # account id in SQL. An account may share ten a day.
        ("GET", "/v1/hub/owners/{owner_slug}/batches/{batch_id}/interest-target"),
        ("POST", "/v1/hub/owners/{owner_slug}/batches/{batch_id}/interest"),
        ("GET", "/v1/me/hub/interests"),
        ("DELETE", "/v1/me/hub/interests/{interest_id}"),
    }
)

#: Every route a :class:`~app.authz.lenses.PlatformAdminLens` reaches,
#: and exactly those [TC-14, D-6] -- fourteen, a count
#: ``tests/contract/test_admin_contract.py`` pins. Asserted in both directions by
#: ``tests/contract/test_admin_routes.py``: a route taking the lens that
#: is not listed fails, and so does a ``/v1/admin`` route that does not
#: take it. The administrator boundary is the most consequential privacy
#: line after the teacher one, so a new route crossing it is a diff
#: against this set rather than a handler that quietly appeared.
PLATFORM_ADMIN_ROUTES: frozenset[tuple[str, str]] = frozenset(
    {
        ("GET", "/v1/admin/overview"),
        ("GET", "/v1/admin/teachers"),
        ("GET", "/v1/admin/help/requesters"),
        ("GET", "/v1/admin/help/tickets"),
        ("GET", "/v1/admin/help/tickets/{ticket_id}"),
        ("POST", "/v1/admin/help/tickets/{ticket_id}/messages"),
        ("PUT", "/v1/admin/help/tickets/{ticket_id}/status"),
        # The public hub's moderation [0036]: the queue, a decision on a
        # report, and suspending or restoring an owner's listing.
        ("GET", "/v1/admin/hub/queue"),
        ("POST", "/v1/admin/hub/reports/{report_id}/decision"),
        ("PUT", "/v1/admin/hub/owners/{owner_id}/suspension"),
        # Photo moderation [H3]: one photo with five-minute previews of its
        # variants and its page's public names, and the decision on it.
        ("GET", "/v1/admin/hub/media/{media_id}"),
        ("POST", "/v1/admin/hub/media/{media_id}/decision"),
        # Review moderation [H4]: one review or reply, its batch's public
        # names and its author only by role and opaque reference, and the
        # decision on it. Both answer HUB_REVIEWS_OFF while reviews are off.
        ("GET", "/v1/admin/hub/reviews/{review_id}"),
        ("POST", "/v1/admin/hub/reviews/{review_id}/decision"),
    }
)

#: Every route a centre teacher's lens reaches [C4], class or exam. **Exactly these**,
#: and the set is asserted equal to what the application registers, so
#: opening a route to centre teachers is a visible diff and never an
#: accident: a ``ClassTeacherLens`` is not a ``TeacherLens``, and no
#: route accepts it unless it is written for it and listed here.
CLASS_TEACHER_ROUTES: frozenset[tuple[str, str]] = frozenset(
    {
        ("GET", "/v1/me/classes/{session_id}/attendance"),
        ("POST", "/v1/me/classes/{session_id}/attendance"),
        ("PUT", "/v1/me/classes/{session_id}/topic"),
        # The examiner's three [C4]: results, marks and publishing, for
        # the one exam an ExaminerLens carries.
        ("GET", "/v1/me/exams/{exam_id}/results"),
        ("POST", "/v1/me/exams/{exam_id}/marks"),
        ("POST", "/v1/me/exams/{exam_id}/publish"),
    }
)


#: Every route a :class:`~app.reviews.lens.ReviewerLens` reaches [H4]:
#: exactly the three methods on one batch's review by the caller -- a
#: count ``tests/contract/test_reviewer_contract.py`` pins, and asserts
#: equal to what the application registers in both directions. A guardian
#: reaches nothing else through this lens, so a route opened to it is a
#: diff against this set rather than a handler that quietly appeared.
REVIEWER_ROUTES: frozenset[tuple[str, str]] = frozenset(
    {
        ("GET", "/v1/hub/batches/{batch_id}/my-review"),
        ("PUT", "/v1/hub/batches/{batch_id}/my-review"),
        ("DELETE", "/v1/hub/batches/{batch_id}/my-review"),
    }
)


@dataclass(frozen=True, slots=True)
class RouteViolation:
    """A route that resolves no lens and is not allowlisted.

    :ivar method: The HTTP method
    :ivar path: The route path, as declared
    """

    method: str
    path: str


def _resolves_a_lens(dependant: Dependant) -> bool:
    """Report whether this dependency tree yields a lens.

    Walks sub-dependencies recursively, because a lens is routinely nested
    inside a composed dependency rather than named directly on the handler.

    :param dependant: The dependency node to inspect
    :return: True if any dependency in the tree returns a lens type
    :raises AnnotationResolutionError: An annotation cannot be resolved
    """
    if dependant.call is not None and resolve_lens_type(dependant.call):
        return True
    return any(_resolves_a_lens(sub) for sub in dependant.dependencies)


def _api_routes(app: FastAPI) -> list[APIRoute]:
    """Collect every real endpoint, however the app stores them.

    **``app.routes`` does not always hold ``APIRoute`` objects.** In this
    FastAPI version an included router appears as an opaque
    ``_IncludedRouter`` wrapper, so ``isinstance(route, APIRoute)`` over
    ``app.routes`` matched NOTHING -- and this gate, the one control
    guaranteeing no endpoint ships unlensed, passed against zero routes
    for as long as that was true.

    Enumerating the routers directly is version-independent: a router
    holds its own ``APIRoute`` objects whatever the application does with
    it afterwards. The count is cross-checked against the generated
    OpenAPI document by a test, so a future version that hides routes
    from here too fails loudly instead of silently narrowing.

    :param app: The application to enumerate
    :return: Every APIRoute reachable from the app or its routers
    """
    seen: dict[int, APIRoute] = {}

    def collect(routes: object) -> None:
        if not isinstance(routes, list):
            return
        for route in routes:
            if isinstance(route, APIRoute):
                seen[id(route)] = route
            nested = getattr(route, "routes", None)
            if nested is not None:
                collect(nested)

    collect(list(app.routes))

    # Every router the application included, recorded by main.py at
    # include time. NOT a hardcoded import list, which was the first
    # fix and was itself the vacuous-enumeration defect in a new form:
    # a router added by a later Unit -- or registered conditionally,
    # like the staging outbox -- would be invisible to both gates while
    # they reported clean.
    #
    # main.py appends to app.state.included_routers as it includes, so
    # the gate sees exactly what was registered rather than what
    # somebody remembered to list here.
    for router in getattr(app.state, "included_routers", []):
        collect(list(router.routes))

    return list(seen.values())


def unlensed_routes(app: FastAPI) -> list[RouteViolation]:
    """List every route that resolves no lens and is not allowlisted.

    :param app: The application to enumerate
    :return: One entry per violating route, empty when the app is clean
    :raises AnnotationResolutionError: An annotation cannot be resolved;
        the message names the offending route so the build fails loudly
        rather than passing universally
    """
    violations: list[RouteViolation] = []

    for route in _api_routes(app):
        for method in sorted(route.methods or set()):
            key = (method, route.path)
            if key in PUBLIC_ROUTES or key in LENS_EXEMPT_AUTHENTICATED:
                continue
            try:
                lensed = _resolves_a_lens(route.dependant)
            except Exception as error:
                raise type(error)(f"{method} {route.path}: {error}") from error
            if not lensed:
                violations.append(RouteViolation(method=method, path=route.path))

    return violations


def authenticated_cacheable_routes(
    app: FastAPI,
    cacheable: frozenset[tuple[str, str]] = PUBLIC_CACHEABLE_ROUTES,
) -> list[tuple[str, str]]:
    """List every cacheable route that depends on authentication.

    A node is authenticating when its callable is ``authenticated_account``,
    ``token_subject`` or ``admin_gate``, or its return annotation resolves to a lens.
    The two callables are resolved lazily, because ``app.api.deps`` sits
    above this module in the import graph.

    :param app: The application to enumerate
    :param cacheable: The ``(method, path)`` pairs treated as cacheable
    :return: Each offending ``(method, path)``, empty when clean
    """
    from app.api.deps import admin_gate, authenticated_account, token_subject

    authenticating = (admin_gate, authenticated_account, token_subject)

    def authenticates(dependant: Dependant) -> bool:
        """Report whether this dependency tree requires authentication.

        :param dependant: The dependency node
        :return: True if any node authenticates or yields a lens
        """
        call = dependant.call
        if call is not None and (
            call in authenticating or resolve_lens_type(call) is not None
        ):
            return True
        return any(authenticates(sub) for sub in dependant.dependencies)

    found: list[tuple[str, str]] = []
    for route in _api_routes(app):
        for method in sorted(route.methods or set()):
            if (method, route.path) in cacheable and authenticates(route.dependant):
                found.append((method, route.path))
    return found


def class_teacher_routes(app: FastAPI) -> set[tuple[str, str]]:
    """List every route whose dependencies yield a centre teacher's lens.

    Either kind: the per-class ``ClassTeacherLens`` or the per-exam
    ``ExaminerLens``.

    :param app: The application to enumerate
    :return: ``(method, path)`` per such route
    """
    from app.authz.annotations import resolve_lens_type
    from app.authz.lenses import ClassTeacherLens, ExaminerLens

    def yields(dependant: Dependant) -> bool:
        """Report whether this dependency tree yields a class-teacher lens.

        :param dependant: The dependency node
        :return: True if any node returns a ``ClassTeacherLens``
        """
        lens = resolve_lens_type(dependant.call) if dependant.call else None
        if lens is not None and issubclass(lens, ClassTeacherLens | ExaminerLens):
            return True
        return any(yields(sub) for sub in dependant.dependencies)

    found: set[tuple[str, str]] = set()
    for route in _api_routes(app):
        if yields(route.dependant):
            found.update((method, route.path) for method in route.methods or set())
    return found


def platform_admin_routes(app: FastAPI) -> set[tuple[str, str]]:
    """List every route whose dependencies yield a platform admin lens.

    :param app: The application to enumerate
    :return: ``(method, path)`` per such route
    """
    from app.authz.lenses import PlatformAdminLens

    def yields(dependant: Dependant) -> bool:
        """Report whether this dependency tree yields the admin lens.

        :param dependant: The dependency node
        :return: True if any node returns a ``PlatformAdminLens``
        """
        lens = resolve_lens_type(dependant.call) if dependant.call else None
        if lens is not None and issubclass(lens, PlatformAdminLens):
            return True
        return any(yields(sub) for sub in dependant.dependencies)

    found: set[tuple[str, str]] = set()
    for route in _api_routes(app):
        if yields(route.dependant):
            found.update((method, route.path) for method in route.methods or set())
    return found


def reviewer_routes(app: FastAPI) -> set[tuple[str, str]]:
    """List every route whose dependencies yield a reviewer lens.

    :param app: The application to enumerate
    :return: ``(method, path)`` per such route
    """
    from app.reviews.lens import ReviewerLens

    def yields(dependant: Dependant) -> bool:
        """Report whether this dependency tree yields the reviewer lens.

        :param dependant: The dependency node
        :return: True if any node returns a ``ReviewerLens``
        """
        lens = resolve_lens_type(dependant.call) if dependant.call else None
        if lens is not None and issubclass(lens, ReviewerLens):
            return True
        return any(yields(sub) for sub in dependant.dependencies)

    found: set[tuple[str, str]] = set()
    for route in _api_routes(app):
        if yields(route.dependant):
            found.update((method, route.path) for method in route.methods or set())
    return found
