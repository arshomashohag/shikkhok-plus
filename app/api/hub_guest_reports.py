"""Reporting a public hub page without an account (owner decision, 2026-11-29).

::

    JSON:  POST /v1/hub/guest-reports   (any client; 202, no body)
    HTML:  GET  /report                 (the form a hub page links to)
           POST /report                 (the form's submission)

**All three are public**, and in ``PUBLIC_ROUTES``: a guest has nothing to
authenticate with. They write one ``hub_report`` row through
:func:`app.moderation.reports.file_guest`, which holds nothing and changes
nothing public, and they are bounded by the per-network guest-report
ceiling, consumed before the target is looked up. Every unreportable target
answers the same refusal; an identical report already waiting answers as a
new one does; nothing about the target is read back to the caller.

**The form lives on the app host, beside ``/account-deletion``**, not under
``/hub/``. The hub's own paths are served by the site distribution, which is
GET-only and refuses unknown query keys by design, and the API host refuses
``/hub*`` outright; a POST under ``/hub/`` would reach no handler in
production. The app host's default behaviour forwards every method and the
browser's ``Origin`` and ``Sec-Fetch-Site`` headers to here.

**No session, so nothing for a forged request to borrow.** The classic
cross-site request forgery rides a cookie; this form has none and grants
nothing. What a cross-site post *could* do is launder reports through its
visitors' networks, around the per-network ceiling. So a browser's POST must
say it came from this origin: ``Sec-Fetch-Site: same-origin`` where the
browser sends it, else an ``Origin`` equal to the app's. A client sending
neither is not a browser, has no visitors to borrow, and meets the ceiling
on its own network. The page's policy also forbids framing and posting
anywhere but here.
"""

from __future__ import annotations

import datetime as dt
import uuid
from typing import Annotated, Final
from urllib.parse import parse_qs

from fastapi import APIRouter, Depends, Query, Request, Response, status
from fastapi.responses import HTMLResponse
from pydantic import ValidationError as PydanticValidationError
from sqlalchemy.orm import Session

from app.api.auth import coarse_prefix_of, correlation_of, ip_prefix_of
from app.api.deps import get_session
from app.api.html import html_response
from app.auth.ceilings import CeilingBreach
from app.errors import AuthorizationError, ValidationError
from app.hub.public import render
from app.hub.public.messages import LOCALES, Locale
from app.hub.public.settings import site_url, web_app_url
from app.moderation import reports
from app.moderation.vocab import GUEST_REASONS, GUEST_TARGET_KINDS
from app.schemas.errors import ErrorEnvelope
from app.schemas.moderation import HubGuestReportRequest

__all__ = [
    "FORM_PATH",
    "GUEST_REPORTS_PATH",
    "guest_report_csp",
    "router",
]

#: The JSON endpoint's path, under the API's version prefix.
GUEST_REPORTS_PATH: Final[str] = "/v1/hub/guest-reports"

#: The form's path on the app host.
FORM_PATH: Final[str] = "/report"

#: The form is five short fields; anything far larger is not this form.
_MAX_FORM_BYTES: Final[int] = 4096

_FORM_CONTENT_TYPE: Final[str] = "application/x-www-form-urlencoded"

#: A refusal or a form is about one visitor, so no cache may keep it.
_NO_STORE: Final[str] = "no-store"

router = APIRouter(tags=["hub-guest-reports"])

_ERRORS: Final[dict[int | str, dict[str, object]]] = {
    400: {
        "model": ErrorEnvelope,
        "description": (
            "The details carry a phone number, or the contact is not a phone "
            "number or an email address. Fix and resubmit."
        ),
    },
    404: {
        "model": ErrorEnvelope,
        "description": "Not reportable: the same answer for every such target.",
    },
    409: {
        "model": ErrorEnvelope,
        "description": "This network has sent this hour's reports. Try later.",
    },
}

_HTML: Final[dict[int | str, dict[str, object]]] = {
    status_code: {
        "description": description,
        "content": {"text/html": {"schema": {"type": "string"}}},
    }
    for status_code, description in (
        (200, "The form, or the thank-you page"),
        (400, "The form again, saying what to fix"),
        (403, "Not sent from this form's own page"),
        (404, "The form, saying the target cannot be reported"),
        (429, "The form, saying the network has sent enough for now"),
    )
}


def guest_report_csp() -> str:
    """Build the form's Content-Security-Policy.

    The hub's stylesheet, from the site that serves it, and nothing that
    runs: no script, no image, no font. The form posts only to itself and
    may not be framed.

    :return: The policy
    """
    return (
        f"default-src 'none'; style-src {site_url()}; form-action 'self'; "
        "base-uri 'none'; frame-ancestors 'none'"
    )


def _locale(value: str | None) -> Locale:
    """Read the form's language, English unless ``bn`` is asked for.

    :param value: ``lang`` as sent
    :return: The locale
    """
    for locale in LOCALES:
        if value == locale:
            return locale
    return "en"


def _target(kind: str | None, target: str | None) -> tuple[str, uuid.UUID] | None:
    """Read a target named by a hub page's report link.

    Only its shape: nothing is looked up, so the form for an id that names
    nothing reads exactly as the form for one that names a page.

    :param kind: ``kind`` as sent
    :param target: ``id`` as sent
    :return: ``(kind, id)``, or None when either is not a guest target
    """
    if kind not in GUEST_TARGET_KINDS or target is None:
        return None
    try:
        return kind, uuid.UUID(target)
    except ValueError:
        return None


def _page(
    locale: Locale,
    target: tuple[str, uuid.UUID] | None,
    status_code: int = 200,
    *,
    notice: str | None = None,
    done: bool = False,
    values: dict[str, str] | None = None,
) -> HTMLResponse:
    """Render the form, a notice on it, or the thank-you page.

    :param locale: The page's locale
    :param target: The target, or None for a link that names none
    :param status_code: The HTTP status
    :param notice: A message key to show above the form, or None
    :param done: Show the thank-you page, with no form
    :param values: What the visitor typed, to keep on a refusal
    :return: The response, never cached
    """
    body = render.guest_report_page(
        locale,
        kind=None if target is None else target[0],
        target_id=None if target is None else target[1],
        reasons=GUEST_REASONS,
        notice=notice,
        done=done,
        values=values or {},
        action=FORM_PATH,
        signed_in_href=None
        if target is None
        else render.signed_in_report_href(target[0], target[1]),
    )
    return html_response(
        body, status_code, csp=guest_report_csp(), cache_control=_NO_STORE
    )


def _from_this_origin(request: Request) -> bool:
    """Say whether a browser's POST came from this form's own page.

    :param request: The incoming request
    :return: True for ``Sec-Fetch-Site: same-origin``, else for an
        ``Origin`` equal to the app's, else for a client sending neither
    """
    fetch_site = request.headers.get("sec-fetch-site")
    if fetch_site is not None:
        return fetch_site == "same-origin"
    origin = request.headers.get("origin")
    if origin is not None:
        return origin == web_app_url()
    return True


def _form(raw: bytes) -> dict[str, str]:
    """Read the form's fields from an urlencoded body, each stripped.

    Parsed with the standard library, as the deletion page's form is, so
    no multipart parser is needed for five short fields.

    :param raw: The request body
    :return: Each field's first value; an absent one is the empty string
    :raises ValueError: The body is too large to be this form
    """
    if len(raw) > _MAX_FORM_BYTES:
        raise ValueError("form body too large")
    parsed = parse_qs(
        raw.decode("utf-8", errors="replace"), keep_blank_values=True, max_num_fields=8
    )
    return {
        name: (parsed.get(name) or [""])[0].strip()
        for name in ("kind", "id", "lang", "reason", "details", "contact")
    }


def _request(
    target: tuple[str, uuid.UUID], form: dict[str, str]
) -> HubGuestReportRequest:
    """Build the JSON endpoint's request from the form's fields.

    One contact box: an ``@`` makes it an email address, anything else a
    phone number, as the deletion page reads its one box.

    :param target: The target from the form's hidden fields
    :param form: The form's fields
    :return: The request, validated by the same schema as the JSON body
    :raises PydanticValidationError: A field is not acceptable
    :raises ValidationError: The contact is not a phone number or an email
        address, refused by its field type in the application's own words
    """
    contact = form["contact"] or None
    is_email = contact is not None and "@" in contact
    return HubGuestReportRequest.model_validate(
        {
            "target_kind": target[0],
            "target_id": target[1],
            "reason": form["reason"],
            "details": form["details"] or None,
            "contact_phone": None if is_email else contact,
            "contact_email": contact if is_email else None,
        }
    )


def _file(session: Session, request: Request, body: HubGuestReportRequest) -> bool:
    """File one guest report from a validated request.

    :param session: The request-scoped session
    :param request: The incoming request, for its network and correlation id
    :param body: The report
    :return: Whether a new report was stored
    """
    return reports.file_guest(
        session,
        body.target_kind,
        body.target_id,
        body.reason,
        body.details,
        reports.GuestContact(phone=body.contact_phone, email=body.contact_email),
        ip_prefix=ip_prefix_of(request),
        coarse_prefix=coarse_prefix_of(request),
        now=dt.datetime.now(tz=dt.UTC),
        correlation_id=correlation_of(request)[:64],
    )


@router.post(
    GUEST_REPORTS_PATH,
    status_code=status.HTTP_202_ACCEPTED,
    response_class=Response,
    responses=_ERRORS,
)
def file_guest_report(
    body: HubGuestReportRequest,
    request: Request,
    session: Annotated[Session, Depends(get_session)],
) -> Response:
    """Report a public hub page, batch, review or reply, with no account.

    It joins the administrator's queue, marked as a guest's. It takes
    nothing down, whatever the reason; ``child_safety`` reports are queued
    first. An identical report already waiting answers 202 too, and stores
    nothing. A contact, if given, is never shown to anyone.

    :param body: The target, the reason, optional details and contact
    :param request: The incoming request
    :param session: The request-scoped session
    :return: An empty 202
    """
    _file(session, request, body)
    return Response(status_code=status.HTTP_202_ACCEPTED)


@router.get(FORM_PATH, response_class=HTMLResponse, responses=_HTML)
def guest_report_form(
    kind: Annotated[str | None, Query()] = None,
    target: Annotated[str | None, Query(alias="id")] = None,
    lang: Annotated[str | None, Query()] = None,
) -> HTMLResponse:
    """Serve the report form a public hub page links to.

    Reads nothing: the target is checked for its shape only, so the form
    says nothing about whether it exists. A link naming no reportable kind
    gets the page saying so, with no form.

    :param kind: ``owner_listing``, ``batch_listing``, ``review`` or ``reply``
    :param target: The target's public id
    :param lang: ``en`` or ``bn``
    :return: The form
    """
    locale = _locale(lang)
    named = _target(kind, target)
    if named is None:
        return _page(locale, None, 400, notice="report_invalid_target")
    return _page(locale, named)


async def read_form(request: Request) -> dict[str, str] | None:
    """Read the POST body as this form, or None when it is not one.

    A dependency, as the deletion page's reader is, so the handler itself
    stays synchronous and its database work runs off the event loop.

    :param request: The incoming request
    :return: The form's fields, or None for another content type or a body
        too large to be this form
    """
    content_type = request.headers.get("content-type", "")
    if content_type.split(";", 1)[0].strip().lower() != _FORM_CONTENT_TYPE:
        return None
    try:
        return _form(await request.body())
    except ValueError:
        return None


@router.post(FORM_PATH, response_class=HTMLResponse, responses=_HTML)
def guest_report_submit(
    form: Annotated[dict[str, str] | None, Depends(read_form)],
    request: Request,
    session: Annotated[Session, Depends(get_session)],
) -> HTMLResponse:
    """File the form's report and say thank you, or say what to fix.

    :param form: The form's fields, or None when the body is not this form
    :param request: The incoming request
    :param session: The request-scoped session
    :return: The thank-you page, or the form with a notice
    """
    if form is None:
        return _page("en", None, 400, notice="report_invalid_target")
    locale = _locale(form["lang"])
    named = _target(form["kind"], form["id"])
    if named is None:
        return _page(locale, None, 400, notice="report_invalid_target")
    if not _from_this_origin(request):
        return _page(locale, named, 403, notice="report_wrong_origin")
    kept = {key: form[key] for key in ("reason", "details", "contact")}
    try:
        body = _request(named, form)
    except (PydanticValidationError, ValidationError):
        # The phone and email types raise the application's own refusal
        # (``PHONE_INVALID``, ``EMAIL_INVALID``) from inside the schema.
        return _page(locale, named, 400, notice="report_check_form", values=kept)
    try:
        _file(session, request, body)
    except CeilingBreach:
        return _page(locale, named, 429, notice="report_too_many", values=kept)
    except AuthorizationError:
        return _page(locale, named, 404, notice="report_not_found")
    except ValidationError as refused:
        notice = (
            "report_phone_in_details"
            if refused.code == "HUB_TEXT_CONTAINS_CONTACT"
            else "report_check_form"
        )
        return _page(locale, named, 400, notice=notice, values=kept)
    return _page(locale, named, done=True)
