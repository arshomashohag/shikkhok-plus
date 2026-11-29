"""The closed vocabularies moderation shares.

One reason set for reports and for suspensions, so a suspension's code reads
as the report reason that prompted it. A photo, and a review or reply, each
have their own rejection codes, and two of the report reasons hold a
reported photo, review or reply at once.

**A guest chooses from the owner's own five** (owner decision, 2026-11-29):
``child_safety``, ``wrong_information``, ``offensive``, ``spam`` and
``other``. They are the words a stranger reporting a page reads, and each is
stored as the reason it means (:data:`GUEST_REASON_STORED`), so the
administrator's queue has one vocabulary whoever filed: ``wrong_information``
is ``misleading`` and ``offensive`` is ``abusive``. ``spam`` had no
existing reason and is one now [0055].
"""

from __future__ import annotations

from typing import Final, Literal

__all__ = [
    "GUEST_REASONS",
    "GUEST_REASON_STORED",
    "GUEST_TARGET_KINDS",
    "HOLD_REASONS",
    "MEDIA_REJECTION_CODES",
    "REASONS",
    "REPORT_REJECTION_CODES",
    "REVIEW_REJECTION_CODES",
    "TARGET_KINDS",
    "GuestReason",
    "GuestTargetKind",
    "MediaRejectionCode",
    "Reason",
    "ReviewRejectionCode",
    "TargetKind",
]

Reason = Literal[
    "personal_info", "child_safety", "abusive", "fake", "misleading", "other", "spam"
]
TargetKind = Literal["owner_listing", "batch_listing", "media", "review", "reply"]
GuestReason = Literal["child_safety", "wrong_information", "offensive", "spam", "other"]
GuestTargetKind = Literal["owner_listing", "batch_listing", "review", "reply"]
MediaRejectionCode = Literal[
    "identifiable_child", "personal_info", "not_relevant", "low_quality", "other"
]
ReviewRejectionCode = Literal[
    "identifiable_child", "personal_info", "abusive", "off_topic", "other"
]

#: Every reason a report or a suspension may carry, in the database enum's
#: order; ``spam`` last, as ``0055`` appended it.
REASONS: Final[tuple[str, ...]] = (
    "personal_info",
    "child_safety",
    "abusive",
    "fake",
    "misleading",
    "other",
    "spam",
)

#: The reasons a guest chooses from, child safety first as the form lists it.
GUEST_REASONS: Final[tuple[str, ...]] = (
    "child_safety",
    "wrong_information",
    "offensive",
    "spam",
    "other",
)

#: The reason each guest reason is stored and queued as; every value is in
#: :data:`REASONS`.
GUEST_REASON_STORED: Final[dict[str, str]] = {
    "child_safety": "child_safety",
    "wrong_information": "misleading",
    "offensive": "abusive",
    "spam": "spam",
    "other": "other",
}

#: What a guest may report: the pages, and a review or reply on them, by
#: the ids the pages already carry. Not a photo: the owner's decision names
#: the listing pages, a batch listing, a review and a reply, so a photo is
#: still reported from an account.
GUEST_TARGET_KINDS: Final[tuple[str, ...]] = (
    "owner_listing",
    "batch_listing",
    "review",
    "reply",
)

#: Every report target kind.
TARGET_KINDS: Final[tuple[str, ...]] = (
    "owner_listing",
    "batch_listing",
    "media",
    "review",
    "reply",
)

#: Why an administrator may reject a photo.
MEDIA_REJECTION_CODES: Final[tuple[str, ...]] = (
    "identifiable_child",
    "personal_info",
    "not_relevant",
    "low_quality",
    "other",
)

#: Why an administrator may reject or remove a review or a reply.
REVIEW_REJECTION_CODES: Final[tuple[str, ...]] = (
    "identifiable_child",
    "personal_info",
    "abusive",
    "off_topic",
    "other",
)

#: The report reasons that take a reported photo, review or reply down before
#: any admin acts [H3 deviation 2]: the harm of leaving it up outweighs a
#: wrongful hold.
HOLD_REASONS: Final[frozenset[str]] = frozenset({"child_safety", "personal_info"})

#: The rejection code an upheld photo, review or reply report records, by
#: report reason [R11]; any reason not named here records ``other``. Both
#: values are in :data:`MEDIA_REJECTION_CODES` and
#: :data:`REVIEW_REJECTION_CODES`.
REPORT_REJECTION_CODES: Final[dict[str, str]] = {
    "child_safety": "identifiable_child",
    "personal_info": "personal_info",
}
