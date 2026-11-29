"""The public hub's own strings, in English and Bangla.

Public pages are rendered on the server, so their words live here rather
than in the Android or web bundles. Every key carries both locales; a
missing locale is a ``KeyError`` at the call, never a silent English
fallback on a Bangla page.

The vocabulary labels -- class levels, teaching modes, admissions,
curricula and weekdays -- are the apps' own words for the same values,
copied rather than shared because the server image carries no client
bundle. ``tests/hub/test_public_routes.py`` asserts each equals the
generated web bundle, so the two cannot drift apart.

Numbers the pages generate (counts, page numbers, fees) are written in
Latin digits in both locales, as the app bundles write them.
"""

from __future__ import annotations

from typing import Final, Literal

__all__ = ["LOCALES", "MESSAGES", "Locale", "t"]

#: The locales every public page is served in.
Locale = Literal["en", "bn"]

#: The same locales as a tuple, English (the ``x-default``) first.
LOCALES: Final[tuple[Locale, ...]] = ("en", "bn")

#: Each message key's text per locale. ``{name}``-style fields are filled
#: by :func:`t`.
MESSAGES: Final[dict[str, dict[Locale, str]]] = {
    # Named in place of a centre's teachers when none agreed to be named.
    "centre_faculty": {"en": "Centre faculty", "bn": "সেন্টারের শিক্ষকবৃন্দ"},
    # Page chrome.
    "site_name": {"en": "ShikkhokPlus", "bn": "শিক্ষকপ্লাস"},
    "hub_name": {"en": "ShikkhokPlus Hub", "bn": "শিক্ষকপ্লাস হাব"},
    "other_language": {"en": "বাংলা", "bn": "English"},
    "skip_to_content": {"en": "Skip to content", "bn": "মূল লেখায় যান"},
    "hub_label": {"en": "Hub", "bn": "হাব"},
    "nav_label": {"en": "Main", "bn": "প্রধান"},
    "nav_find": {"en": "Find a tutor", "bn": "শিক্ষক খুঁজুন"},
    "nav_about": {"en": "About ShikkhokPlus", "bn": "শিক্ষকপ্লাস সম্পর্কে"},
    "open_app": {"en": "Open the app", "bn": "অ্যাপ খুলুন"},
    "footer_label": {"en": "Footer", "bn": "ফুটার"},
    "footer_faq": {"en": "FAQ", "bn": "প্রশ্নোত্তর"},
    "footer_web_app": {"en": "Web app", "bn": "ওয়েব অ্যাপ"},
    "breadcrumb": {"en": "You are here", "bn": "আপনি এখানে"},
    # The landing page: what the hub is, before anything is searched.
    "search_lead": {
        "en": "Tutors and coaching centres who chose to list their batches. "
        "See the subjects, class times and, where shown, the fee, all in "
        "one place.",
        "bn": "যেসব শিক্ষক ও কোচিং সেন্টার নিজেরাই তাদের ব্যাচ তালিকাভুক্ত "
        "করেছেন। বিষয়, ক্লাসের সময় আর দেখানো থাকলে ফি, সব এক জায়গায়।",
    },
    "browse_by_class": {"en": "Browse by class:", "bn": "শ্রেণি অনুযায়ী দেখুন:"},
    "listed_heading": {
        "en": "Listed on ShikkhokPlus",
        "bn": "শিক্ষকপ্লাসে তালিকাভুক্ত",
    },
    "listed_sub": {
        "en": "Every tutor and centre here chose to be listed.",
        "bn": "এখানকার প্রত্যেক শিক্ষক ও সেন্টার নিজের ইচ্ছায় তালিকাভুক্ত হয়েছেন।",
    },
    "how_heading": {"en": "How it works", "bn": "যেভাবে কাজ করে"},
    "how_1_title": {
        "en": "Search by subject and area",
        "bn": "বিষয় ও এলাকা দিয়ে খুঁজুন",
    },
    "how_1_body": {
        "en": "Type a subject or a name, pick a class and your district, then "
        "narrow it to your area.",
        "bn": "একটি বিষয় বা নাম লিখুন, শ্রেণি ও জেলা বেছে নিন, তারপর আপনার এলাকা বেছে নিন।",
    },
    "how_2_title": {"en": "Compare batches", "bn": "ব্যাচ মিলিয়ে দেখুন"},
    "how_2_body": {
        "en": "See each batch's class times, how it is taught and whether "
        "admissions are open.",
        "bn": "প্রতিটি ব্যাচের ক্লাসের সময়, পড়ানোর ধরন আর ভর্তি খোলা আছে কি না দেখুন।",
    },
    "how_3_title": {"en": "Get to know the teacher", "bn": "শিক্ষককে জানুন"},
    "how_3_body": {
        "en": "Read about their qualifications and how they teach, and see "
        "their other batches.",
        "bn": "তাদের যোগ্যতা ও পড়ানোর ধরন জানুন, আর তাদের অন্য ব্যাচগুলোও দেখুন।",
    },
    "trust_1_title": {
        "en": "Listed only by choice",
        "bn": "শুধু নিজের ইচ্ছায় তালিকাভুক্ত",
    },
    "trust_1_body": {
        "en": "Nobody appears here until they publish their own page.",
        "bn": "নিজের পাতা প্রকাশ না করা পর্যন্ত কেউ এখানে দেখা যান না।",
    },
    "trust_2_title": {"en": "No child's details", "bn": "শিশুর কোনো তথ্য নয়"},
    "trust_2_body": {
        "en": "No student's name, photo, marks or attendance is ever shown.",
        "bn": "কোনো শিক্ষার্থীর নাম, ছবি, নম্বর বা হাজিরা কখনও দেখানো হয় না।",
    },
    "trust_3_title": {"en": "Straight from the app", "bn": "সরাসরি অ্যাপ থেকে"},
    "trust_3_body": {
        "en": "Class times come from the teacher's own ShikkhokPlus routine.",
        "bn": "ক্লাসের সময় আসে শিক্ষকের নিজের শিক্ষকপ্লাস রুটিন থেকে।",
    },
    "teach_title": {"en": "Do you teach batches?", "bn": "আপনি কি ব্যাচ পড়ান?"},
    "teach_body": {
        "en": "Publish your page from the ShikkhokPlus app and choose which "
        "batches to show, so families nearby can find you.",
        "bn": "শিক্ষকপ্লাস অ্যাপ থেকে আপনার পাতা প্রকাশ করুন আর কোন ব্যাচগুলো "
        "দেখাবেন বেছে নিন, যাতে কাছের পরিবারগুলো আপনাকে খুঁজে পায়।",
    },
    "teach_link": {
        "en": "List my batches",
        "bn": "আমার ব্যাচ তালিকাভুক্ত করুন",
    },
    # Cards and the two detail pages, as the hub design lays them out.
    "see_batches": {"en": "See batches", "bn": "ব্যাচগুলো দেখুন"},
    "per_month": {"en": "per month", "bn": "প্রতি মাসে"},
    "details_heading": {"en": "Details", "bn": "বিস্তারিত"},
    "where_heading": {"en": "When and where", "bn": "কখন ও কোথায়"},
    "batch_area": {"en": "Area", "bn": "এলাকা"},
    # Seats [0048]: the owner's own two numbers, never counted from a
    # roster, and the day they last changed them.
    "seats_heading": {"en": "Seats", "bn": "আসন"},
    "seats_free_of": {
        "en": "{free} of {total} seats free",
        "bn": "{total}টি আসনের মধ্যে {free}টি খালি",
    },
    "seats_full": {
        "en": "Full: all {total} seats taken",
        "bn": "আসন পূর্ণ: {total}টি আসনই ভরা",
    },
    "seats_updated": {
        "en": "Seats updated by the teacher on {date}",
        "bn": "শিক্ষক আসনের তথ্য হালনাগাদ করেছেন {date}",
    },
    "owner_kind": {"en": "Listed as", "bn": "ধরন"},
    "batch_offered_by": {"en": "by {name}", "bn": "{name}-এর ব্যাচ"},
    "about_teacher": {"en": "About the teacher", "bn": "শিক্ষক পরিচিতি"},
    "about_organisation": {"en": "About the centre", "bn": "সেন্টার পরিচিতি"},
    "owner_page_link": {"en": "See {name}'s page", "bn": "{name}-এর পাতা দেখুন"},
    # Search.
    "search_title": {
        "en": "Find a tutor or coaching centre",
        "bn": "শিক্ষক বা কোচিং সেন্টার খুঁজুন",
    },
    "search_description": {
        "en": "Search tutors and coaching centres on ShikkhokPlus by subject, "
        "class and area.",
        "bn": "বিষয়, শ্রেণি ও এলাকা অনুযায়ী শিক্ষকপ্লাসে শিক্ষক ও কোচিং সেন্টার খুঁজুন।",
    },
    "search_label": {"en": "Subject, name or area", "bn": "বিষয়, নাম বা এলাকা"},
    "search_placeholder": {
        "en": "Physics, পদার্থবিজ্ঞান, Math…",
        "bn": "পদার্থবিজ্ঞান, গণিত, Physics…",
    },
    "search_button": {"en": "Search", "bn": "খুঁজুন"},
    "search_results": {"en": "{total} found", "bn": "{total}টি পাওয়া গেছে"},
    "search_none": {
        "en": "Nothing matched. Try fewer words.",
        "bn": "কিছু মেলেনি। কম শব্দ দিয়ে চেষ্টা করুন।",
    },
    "search_filtered": {
        "en": "Some filters are applied.",
        "bn": "কিছু ফিল্টার চালু আছে।",
    },
    "search_clear_filters": {"en": "Clear filters", "bn": "ফিল্টার মুছুন"},
    "search_district": {"en": "District", "bn": "জেলা"},
    "search_any_district": {"en": "All districts", "bn": "সব জেলা"},
    "search_area": {"en": "Area in the district", "bn": "জেলার ভেতরে এলাকা"},
    "search_any_area": {"en": "All areas", "bn": "সব এলাকা"},
    "search_level": {"en": "Class", "bn": "শ্রেণি"},
    "search_any_level": {"en": "Any class", "bn": "যেকোনো শ্রেণি"},
    "search_upazilas": {"en": "Upazilas", "bn": "উপজেলা"},
    "search_whole_city": {"en": "All of {name}", "bn": "{name}-এর সব এলাকা"},
    # The batch filters [Task 9] and the visitor's place [0051].
    "search_show": {"en": "Show", "bn": "দেখান"},
    "search_show_teachers": {"en": "Teachers and centres", "bn": "শিক্ষক ও সেন্টার"},
    "search_show_batches": {"en": "Batches", "bn": "ব্যাচ"},
    "search_days": {"en": "Days", "bn": "দিন"},
    "search_time": {"en": "Time", "bn": "সময়"},
    "search_any_time": {"en": "Any time", "bn": "যেকোনো সময়"},
    "search_time_morning": {"en": "Morning (before 12 pm)", "bn": "সকাল (১২টার আগে)"},
    "search_time_afternoon": {
        "en": "Afternoon (12 to 5 pm)",
        "bn": "দুপুর-বিকেল (১২টা থেকে ৫টা)",
    },
    "search_time_evening": {"en": "Evening (from 5 pm)", "bn": "সন্ধ্যা (৫টা থেকে)"},
    "search_fee": {"en": "Fee per month", "bn": "মাসিক ফি"},
    "search_any_fee": {"en": "Any fee", "bn": "যেকোনো ফি"},
    "search_fee_upto": {"en": "Up to {amount}", "bn": "{amount} পর্যন্ত"},
    "search_km": {"en": "How far", "bn": "কত দূর"},
    "search_any_km": {"en": "Any distance", "bn": "যেকোনো দূরত্ব"},
    "search_km_within": {"en": "Within {km} km", "bn": "{km} কিমি-র মধ্যে"},
    "sort_fee": {"en": "Lowest fee", "bn": "সবচেয়ে কম ফি"},
    "sort_nearest": {"en": "Nearest first", "bn": "সবচেয়ে কাছে আগে"},
    "distance_about": {"en": "about {km} km away", "bn": "প্রায় {km} কিমি দূরে"},
    "batch_by": {"en": "by {name}", "bn": "{name}"},
    "nearby_heading": {"en": "Other batches nearby", "bn": "কাছাকাছি অন্য ব্যাচ"},
    "now_covering_heading": {"en": "Now covering", "bn": "এখন পড়ানো হচ্ছে"},
    "now_covering_note": {
        "en": "From the teacher's class records, {month}.",
        "bn": "শিক্ষকের ক্লাসের রেকর্ড থেকে, {month}।",
    },
    "distance_from_here": {
        "en": "about {km} km from this batch",
        "bn": "এই ব্যাচ থেকে প্রায় {km} কিমি",
    },
    "locate_me": {"en": "Use my location", "bn": "আমার অবস্থান ব্যবহার করুন"},
    "locate_failed": {
        "en": "Your location could not be read. Choose your district instead.",
        "bn": "আপনার অবস্থান পড়া যায়নি। এর বদলে জেলা বেছে নিন।",
    },
    "locate_note": {
        "en": (
            "Your location is rounded to about a kilometre on your device "
            "and never stored."
        ),
        "bn": (
            "আপনার অবস্থান আপনার ডিভাইসেই প্রায় এক কিলোমিটারে গোল করা হয় "
            "এবং কখনো সংরক্ষণ করা হয় না।"
        ),
    },
    "map_heading": {"en": "On the map", "bn": "মানচিত্রে"},
    "map_note": {
        "en": "Each pin is the area a teacher chose, not an address.",
        "bn": "প্রতিটি পিন শিক্ষকের বেছে নেওয়া এলাকা, ঠিকানা নয়।",
    },
    "page_previous": {"en": "Previous page", "bn": "আগের পাতা"},
    "page_next": {"en": "Next page", "bn": "পরের পাতা"},
    "page_of": {"en": "Page {page} of {pages}", "bn": "পাতা {page} / {pages}"},
    # Owner cards and pages.
    "kind_teacher": {"en": "Tutor", "bn": "শিক্ষক"},
    "kind_organisation": {"en": "Coaching centre", "bn": "কোচিং সেন্টার"},
    "runs_classes": {
        "en": "Runs classes on ShikkhokPlus",
        "bn": "শিক্ষকপ্লাসে ক্লাস চালান",
    },
    "owner_description": {
        "en": "{name} on ShikkhokPlus.",
        "bn": "শিক্ষকপ্লাসে {name}।",
    },
    "owner_about": {"en": "About", "bn": "পরিচিতি"},
    "owner_qualifications": {"en": "Qualifications", "bn": "যোগ্যতা"},
    "owner_teaching_mode": {"en": "How they teach", "bn": "পড়ানোর ধরন"},
    "owner_address": {"en": "Address", "bn": "ঠিকানা"},
    # Beside a centre's street address: the hub's own map around the centre.
    "directions": {"en": "Directions", "bn": "কীভাবে যাবেন"},
    "owner_contact": {"en": "Contact", "bn": "যোগাযোগ"},
    "owner_batches": {"en": "Batches", "bn": "ব্যাচসমূহ"},
    "owner_no_batches": {
        "en": "No batches are listed yet.",
        "bn": "এখনও কোনো ব্যাচ তালিকাভুক্ত নয়।",
    },
    # Batch cards and pages.
    "batch_description": {
        "en": "{title} by {name} on ShikkhokPlus.",
        "bn": "শিক্ষকপ্লাসে {name}-এর {title}।",
    },
    "batch_untitled": {
        "en": "(No public title yet)",
        "bn": "(এখনও কোনো শিরোনাম নেই)",
    },
    "batch_subjects": {"en": "Subjects", "bn": "বিষয়"},
    "batch_levels": {"en": "Classes", "bn": "শ্রেণি"},
    "batch_curriculum": {"en": "Curriculum", "bn": "শিক্ষাক্রম"},
    "batch_mode": {"en": "How it is taught", "bn": "পড়ানোর ধরন"},
    "batch_admissions": {"en": "Admissions", "bn": "ভর্তি"},
    "batch_fee": {"en": "Monthly fee", "bn": "মাসিক ফি"},
    "batch_schedule": {"en": "Class times", "bn": "ক্লাসের সময়"},
    "batch_teachers": {"en": "Taught by", "bn": "যিনি পড়ান"},
    "batch_syllabus": {"en": "Syllabus", "bn": "সিলেবাস"},
    "batch_all_of_owner": {
        "en": "All batches of {name}",
        "bn": "{name}-এর সব ব্যাচ",
    },
    # Photos.
    "photos": {"en": "Photos", "bn": "ছবি"},
    "photo_awaiting_review": {
        "en": "Awaiting review",
        "bn": "পর্যালোচনার অপেক্ষায়",
    },
    # Reporting, preview, and the two fixed pages.
    "report_page": {"en": "Report this page", "bn": "এই পাতাটি রিপোর্ট করুন"},
    # Join requests [H5]. Shown only while join requests are switched on and
    # the owner accepts them; "join request" is ভর্তির অনুরোধ, as the apps say.
    "enquiry_link": {"en": "Ask to join", "bn": "ভর্তির অনুরোধ পাঠান"},
    # Interest in a batch [0049]: shown even when admissions are closed.
    "interest_link": {
        "en": "I'm interested: share my number",
        "bn": "আমি আগ্রহী: আমার নম্বর শেয়ার করুন",
    },
    "interest_note": {
        "en": "Signed in, you share the phone number on your account with the "
        "teacher, so they can call you when a seat opens.",
        "bn": "সাইন ইন করে আপনার অ্যাকাউন্টের ফোন নম্বর শিক্ষকের সঙ্গে শেয়ার করুন, "
        "যাতে আসন খালি হলে তাঁরা আপনাকে ফোন করতে পারেন।",
    },
    "enquiry_link_batch": {
        "en": "Ask to join this class",
        "bn": "এই ক্লাসে ভর্তির অনুরোধ পাঠান",
    },
    "report_photo": {"en": "Report this photo", "bn": "এই ছবিটি রিপোর্ট করুন"},
    "preview_banner": {
        "en": "Preview — not public yet",
        "bn": "প্রিভিউ — এখনও প্রকাশিত নয়",
    },
    "not_found_title": {"en": "Page not found", "bn": "পাতাটি পাওয়া যায়নি"},
    "not_found_body": {
        "en": "This page is not on ShikkhokPlus, or is not public.",
        "bn": "এই পাতাটি শিক্ষকপ্লাসে নেই, অথবা প্রকাশিত নয়।",
    },
    "not_found_search": {"en": "Search the hub", "bn": "হাবে খুঁজুন"},
    "too_many_title": {"en": "Too many requests", "bn": "অনেক বেশি অনুরোধ"},
    "too_many_body": {
        "en": "Please wait a minute and try again.",
        "bn": "এক মিনিট অপেক্ষা করে আবার চেষ্টা করুন।",
    },
    # Reviews and ratings [H4]. Shown only while reviews are switched on.
    # Below the threshold every batch reads the same line, whatever its
    # count, so 0, 1 and 2 reviews cannot be told apart [F18, T9-a].
    "reviews_heading": {"en": "Reviews", "bn": "রিভিউ"},
    "reviews_count": {"en": "{count} reviews", "bn": "{count}টি রিভিউ"},
    "reviews_below_threshold": {
        "en": "Ratings appear once a class has 3 reviews.",
        "bn": "কোনো ক্লাসে 3টি রিভিউ হলে রেটিং দেখা যাবে।",
    },
    "reviews_most_recent": {
        "en": "Showing the {shown} most recent reviews.",
        "bn": "সাম্প্রতিকতম {shown}টি রিভিউ দেখানো হচ্ছে।",
    },
    "rating_out_of": {"en": "{average} out of 5", "bn": "5-এর মধ্যে {average}"},
    "rating_stars": {"en": "{stars} stars", "bn": "{stars} তারকা"},
    "reply_heading": {"en": "Reply from the teacher", "bn": "শিক্ষকের উত্তর"},
    "report_review": {"en": "Report this review", "bn": "এই রিভিউটি রিপোর্ট করুন"},
    "report_reply": {"en": "Report this reply", "bn": "এই উত্তরটি রিপোর্ট করুন"},
    # The report form for a visitor with no account (owner decision,
    # 2026-11-29). It names the kind of thing reported, never the thing.
    "report_form_title": {"en": "Report a problem", "bn": "সমস্যা জানান"},
    "report_about_owner_listing": {
        "en": "You are reporting a tutor's or coaching centre's page.",
        "bn": "আপনি একজন শিক্ষক বা কোচিং সেন্টারের পাতা রিপোর্ট করছেন।",
    },
    "report_about_batch_listing": {
        "en": "You are reporting a class page.",
        "bn": "আপনি একটি ক্লাসের পাতা রিপোর্ট করছেন।",
    },
    "report_about_review": {
        "en": "You are reporting a review.",
        "bn": "আপনি একটি রিভিউ রিপোর্ট করছেন।",
    },
    "report_about_reply": {
        "en": "You are reporting a reply to a review.",
        "bn": "আপনি একটি রিভিউয়ের উত্তর রিপোর্ট করছেন।",
    },
    "report_form_lead": {
        "en": "You don't need an account. Your report goes to the "
        "ShikkhokPlus moderators, not to the tutor or centre.",
        "bn": "এর জন্য অ্যাকাউন্ট লাগবে না। আপনার রিপোর্ট শিক্ষকপ্লাসের "
        "মডারেটরদের কাছে যাবে, শিক্ষক বা সেন্টারের কাছে নয়।",
    },
    "report_reason_label": {"en": "What is wrong?", "bn": "সমস্যাটি কী?"},
    "report_reason_child_safety": {
        "en": "A child's safety or privacy is at risk",
        "bn": "কোনো শিশুর নিরাপত্তা বা গোপনীয়তা ঝুঁকিতে আছে",
    },
    "report_reason_wrong_information": {
        "en": "The information is wrong",
        "bn": "তথ্য ভুল",
    },
    "report_reason_offensive": {
        "en": "It is offensive",
        "bn": "এটি আপত্তিকর",
    },
    "report_reason_spam": {"en": "It is spam", "bn": "এটি স্প্যাম"},
    "report_reason_other": {"en": "Something else", "bn": "অন্য কিছু"},
    "report_details_label": {
        "en": "Details (optional)",
        "bn": "বিস্তারিত (ঐচ্ছিক)",
    },
    "report_details_help": {
        "en": "Up to 500 characters. Please don't put a phone number here.",
        "bn": "সর্বোচ্চ ৫০০ অক্ষর। এখানে কোনো ফোন নম্বর লিখবেন না।",
    },
    "report_contact_label": {
        "en": "Your phone number or email (optional)",
        "bn": "আপনার ফোন নম্বর বা ইমেইল (ঐচ্ছিক)",
    },
    "report_contact_help": {
        "en": "It is never shown to the tutor or centre, and it is deleted "
        "when your report has been dealt with, or after 90 days at most.",
        "bn": "এটি শিক্ষক বা সেন্টারকে কখনো দেখানো হয় না, এবং আপনার রিপোর্টের "
        "নিষ্পত্তি হলে, বা সর্বোচ্চ ৯০ দিন পরে, মুছে ফেলা হয়।",
    },
    "report_submit": {"en": "Send report", "bn": "রিপোর্ট পাঠান"},
    "report_signed_in": {
        "en": "Have a ShikkhokPlus account? Report while signed in",
        "bn": "শিক্ষকপ্লাস অ্যাকাউন্ট আছে? সাইন ইন করে রিপোর্ট করুন",
    },
    "report_back": {"en": "Back to the hub", "bn": "হাবে ফিরে যান"},
    "report_thanks_title": {"en": "Thank you", "bn": "ধন্যবাদ"},
    "report_thanks": {
        "en": "Your report has been sent to the ShikkhokPlus moderators.",
        "bn": "আপনার রিপোর্ট শিক্ষকপ্লাসের মডারেটরদের কাছে পাঠানো হয়েছে।",
    },
    "report_invalid_target": {
        "en": "This link can't be used to report anything. Go back to the "
        "page and use its report link.",
        "bn": "এই লিংক দিয়ে কিছু রিপোর্ট করা যায় না। পাতায় ফিরে গিয়ে সেখানকার "
        "রিপোর্ট লিংক ব্যবহার করুন।",
    },
    "report_not_found": {
        "en": "This can't be reported. It may already have been taken down.",
        "bn": "এটি রিপোর্ট করা যায় না। হয়তো এটি আগেই সরিয়ে নেওয়া হয়েছে।",
    },
    "report_check_form": {
        "en": "Please check the form: choose what is wrong, keep the details "
        "under 500 characters, and give one Bangladeshi mobile number or "
        "one email address, or leave the contact empty.",
        "bn": "ফর্মটি একবার দেখে নিন: সমস্যাটি বেছে নিন, বিস্তারিত ৫০০ অক্ষরের "
        "মধ্যে রাখুন, আর একটি বাংলাদেশি মোবাইল নম্বর বা একটি ইমেইল দিন, অথবা "
        "যোগাযোগের ঘর খালি রাখুন।",
    },
    "report_phone_in_details": {
        "en": "Please take the phone number out of the details. To leave a "
        "number, use the contact box.",
        "bn": "বিস্তারিত থেকে ফোন নম্বরটি সরিয়ে দিন। নম্বর দিতে চাইলে যোগাযোগের "
        "ঘরটি ব্যবহার করুন।",
    },
    "report_too_many": {
        "en": "Too many reports have been sent from your network. Please try "
        "again later.",
        "bn": "আপনার নেটওয়ার্ক থেকে অনেক বেশি রিপোর্ট পাঠানো হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।",
    },
    "report_wrong_origin": {
        "en": "This form must be sent from its own page. Please open the "
        "report link again.",
        "bn": "ফর্মটি তার নিজের পাতা থেকেই পাঠাতে হবে। রিপোর্ট লিংকটি আবার খুলুন।",
    },
    "sort_label": {"en": "Sort by", "bn": "সাজানোর ক্রম"},
    "sort_relevance": {"en": "Best match", "bn": "সবচেয়ে মানানসই"},
    "sort_rating": {"en": "Rating", "bn": "রেটিং"},
    # Who wrote a review: a tenure bucket, never a name, an initial, a
    # class or a day. V1 reviewers are guardians only.
    "review_by_lt_6m": {
        "en": "Verified guardian · enrolled under 6 months",
        "bn": "যাচাইকৃত অভিভাবক · 6 মাসের কম সময় ধরে ভর্তি",
    },
    "review_by_6_12m": {
        "en": "Verified guardian · enrolled 6–12 months",  # noqa: RUF001 -- the decided copy's en dash
        "bn": "যাচাইকৃত অভিভাবক · 6–12 মাস ধরে ভর্তি",  # noqa: RUF001 -- the decided copy's en dash
    },
    "review_by_gt_1y": {
        "en": "Verified guardian · enrolled over 1 year",
        "bn": "যাচাইকৃত অভিভাবক · 1 বছরের বেশি সময় ধরে ভর্তি",
    },
    # A review's or reply's month: the name, then the year in Latin digits.
    "month_1": {"en": "Jan", "bn": "জানুয়ারি"},
    "month_2": {"en": "Feb", "bn": "ফেব্রুয়ারি"},
    "month_3": {"en": "Mar", "bn": "মার্চ"},
    "month_4": {"en": "Apr", "bn": "এপ্রিল"},
    "month_5": {"en": "May", "bn": "মে"},
    "month_6": {"en": "Jun", "bn": "জুন"},
    "month_7": {"en": "Jul", "bn": "জুলাই"},
    "month_8": {"en": "Aug", "bn": "আগস্ট"},
    "month_9": {"en": "Sep", "bn": "সেপ্টেম্বর"},
    "month_10": {"en": "Oct", "bn": "অক্টোবর"},
    "month_11": {"en": "Nov", "bn": "নভেম্বর"},
    "month_12": {"en": "Dec", "bn": "ডিসেম্বর"},
    # The apps' vocabulary labels, equal to the generated web bundle.
    "hub_level_class_1": {"en": "Class 1", "bn": "প্রথম শ্রেণি"},
    "hub_level_class_2": {"en": "Class 2", "bn": "দ্বিতীয় শ্রেণি"},
    "hub_level_class_3": {"en": "Class 3", "bn": "তৃতীয় শ্রেণি"},
    "hub_level_class_4": {"en": "Class 4", "bn": "চতুর্থ শ্রেণি"},
    "hub_level_class_5": {"en": "Class 5", "bn": "পঞ্চম শ্রেণি"},
    "hub_level_class_6": {"en": "Class 6", "bn": "ষষ্ঠ শ্রেণি"},
    "hub_level_class_7": {"en": "Class 7", "bn": "সপ্তম শ্রেণি"},
    "hub_level_class_8": {"en": "Class 8", "bn": "অষ্টম শ্রেণি"},
    "hub_level_class_9": {"en": "Class 9", "bn": "নবম শ্রেণি"},
    "hub_level_class_10": {"en": "Class 10", "bn": "দশম শ্রেণি"},
    "hub_level_class_11": {"en": "Class 11", "bn": "একাদশ শ্রেণি"},
    "hub_level_class_12": {"en": "Class 12", "bn": "দ্বাদশ শ্রেণি"},
    "hub_level_ssc": {"en": "SSC", "bn": "এসএসসি"},
    "hub_level_hsc": {"en": "HSC", "bn": "এইচএসসি"},
    "hub_level_admission": {"en": "Admission test", "bn": "ভর্তি পরীক্ষা"},
    "hub_level_o_level": {"en": "O Level", "bn": "ও লেভেল"},
    "hub_level_a_level": {"en": "A Level", "bn": "এ লেভেল"},
    "hub_level_other": {"en": "Other", "bn": "অন্যান্য"},
    "hub_mode_in_person": {"en": "In person", "bn": "সামনাসামনি"},
    "hub_mode_home_visit": {"en": "Home visits", "bn": "বাসায় গিয়ে"},
    "hub_mode_online": {"en": "Online", "bn": "অনলাইনে"},
    "hub_batch_admissions_open": {"en": "Open", "bn": "খোলা"},
    "hub_batch_admissions_waitlist": {"en": "Waitlist", "bn": "অপেক্ষমাণ তালিকা"},
    "hub_batch_admissions_closed": {"en": "Closed", "bn": "বন্ধ"},
    "hub_curriculum_national_bangla": {
        "en": "National curriculum (Bangla version)",
        "bn": "জাতীয় শিক্ষাক্রম (বাংলা ভার্সন)",
    },
    "hub_curriculum_national_english": {
        "en": "National curriculum (English version)",
        "bn": "জাতীয় শিক্ষাক্রম (ইংলিশ ভার্সন)",
    },
    "hub_curriculum_english_medium": {"en": "English medium", "bn": "ইংলিশ মিডিয়াম"},
    "hub_curriculum_madrasah": {"en": "Madrasah", "bn": "মাদ্রাসা"},
    "hub_curriculum_other": {"en": "Other", "bn": "অন্যান্য"},
    "weekday_mon": {"en": "Mon", "bn": "সোম"},
    "weekday_tue": {"en": "Tue", "bn": "মঙ্গল"},
    "weekday_wed": {"en": "Wed", "bn": "বুধ"},
    "weekday_thu": {"en": "Thu", "bn": "বৃহঃ"},
    "weekday_fri": {"en": "Fri", "bn": "শুক্র"},
    "weekday_sat": {"en": "Sat", "bn": "শনি"},
    "weekday_sun": {"en": "Sun", "bn": "রবি"},
}


def t(key: str, locale: Locale, **fields: object) -> str:
    """Look up one message in one locale, filling its fields.

    :param key: The message key
    :param locale: ``en`` or ``bn``
    :param fields: Values for the message's ``{name}`` fields
    :return: The text
    :raises KeyError: The key, its locale, or a field it names is missing
    """
    text = MESSAGES[key][locale]
    return text.format(**fields) if fields else text
