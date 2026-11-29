package com.shikkhokplus.app.feature.auth

import com.shikkhokplus.app.R

/**
 * Resolves a server `message_key` to a local string resource.
 *
 * **The server names which string to show; it never sends the string.**
 * A server-sent English message cannot be localized by the client, and
 * in a Bangla-first UI that guarantees untranslated English error text
 * in front of a teacher [TC-15, D-43].
 *
 * An unknown key falls back to a generic message rather than showing
 * the key itself. Showing the raw key would be a worse failure than a
 * vague message: it is untranslatable, it looks broken, and it leaks
 * the server's internal vocabulary.
 */
object MessageKeys {
    private val resources: Map<String, Int> = mapOf(
        "error.network.unreachable" to R.string.error_network_unreachable,
        "error.unexpected" to R.string.error_unexpected,
        "auth.verify.temporarily_unavailable" to R.string.auth_verify_temporarily_unavailable,
        "centre.temporarily_unavailable" to R.string.centre_temporarily_unavailable,
        "error.temporarily_unavailable" to R.string.error_temporarily_unavailable,
        // A number that is not a Bangladeshi mobile, refused by the
        // server's canonicalisation on any route that takes a number.
        "phone.invalid" to R.string.phone_invalid,
        "signup.phone.invalid" to R.string.signup_phone_invalid,
        "signup.name.required" to R.string.signup_name_required,
        "signup.address.required" to R.string.address_required,
        "marks.too_precise" to R.string.marks_too_precise,
        "marks.publish.incomplete" to R.string.marks_publish_incomplete,
        "schedule.duplicate_slot" to R.string.schedule_duplicate_slot,
        "enrollment.student_already_in_batch" to R.string.enrollment_student_already_in_batch,
        "student.not_found" to R.string.student_not_found,
        "student.phone_taken" to R.string.student_phone_taken,
        "student.number_accepted" to R.string.student_number_accepted,
        "student.number_erased" to R.string.student_number_erased,
        "student.remove.in_active_batch" to R.string.student_remove_in_active_batch,
        "student.remove.owes" to R.string.student_remove_owes,
        "auth.otp.not_valid" to R.string.auth_otp_not_valid,
        // Takes the tries-left count as its argument; the code screen
        // formats it from `CodeRejected.attemptsLeft`.
        "auth.otp.wrong" to R.string.auth_otp_wrong,
        "auth.otp.expired" to R.string.auth_otp_expired,
        "auth.otp.no_tries_left" to R.string.auth_otp_no_tries_left,
        "auth.otp.temporarily_unavailable" to
            R.string.auth_otp_temporarily_unavailable,
        "auth.token.not_valid" to R.string.auth_token_not_valid,
        // Passwords: the server's refusals at sign-in, at setup and on
        // the signed-in change. `auth.password.wrong` is one answer for an
        // unknown account, a pre-password account and a wrong password.
        "auth.password.wrong" to R.string.auth_password_wrong,
        "auth.password.current_wrong" to R.string.auth_password_current_wrong,
        "auth.password.too_short" to R.string.auth_password_too_short,
        "auth.password.too_long" to R.string.auth_password_too_long,
        "auth.password.too_common" to R.string.auth_password_too_common,
        "auth.password.setup_expired" to R.string.auth_password_setup_expired,
        "auth.password.too_many_attempts" to R.string.auth_password_too_many_attempts,
        // Client-side only: the two typed copies differ. The server never
        // sees the second copy, so it never sends this key.
        "auth.password.mismatch" to R.string.auth_password_mismatch,
        // Client-side only: changing a password without typing the current one.
        "auth.password.current_required" to R.string.auth_password_current_required,
        // Client-side only: an email field that is not an address.
        "signup.email.invalid" to R.string.signup_email_invalid,
        // A malformed email, refused by the server on any route that takes
        // one, as `phone.invalid` is for a number.
        "email.invalid" to R.string.email_invalid,
        // The public hub's owner listing.
        "hub.consent_outdated" to R.string.hub_consent_outdated,
        "hub.listing_incomplete" to R.string.hub_listing_incomplete,
        "hub.listing_suspended" to R.string.hub_listing_suspended,
        "hub.slug_taken" to R.string.hub_slug_taken,
        "hub.slug_invalid" to R.string.hub_slug_invalid,
        "hub.area_mismatch" to R.string.hub_area_mismatch,
        "hub.text_contains_contact" to R.string.hub_text_contains_contact,
        "hub.batch_flags_required" to R.string.hub_batch_flags_required,
        "hub.batch_inactive" to R.string.hub_batch_inactive,
        "hub.owner_not_published" to R.string.hub_owner_not_published,
        "hub.feedback_not_asked" to R.string.hub_feedback_not_asked,
        "hub.batch_value_invalid" to R.string.hub_batch_value_invalid,
        "hub.batch_seats_invalid" to R.string.hub_batch_seats_invalid,
        "hub.address_centre_only" to R.string.hub_address_centre_only,
        "hub.write_ceiling" to R.string.hub_write_ceiling,
        "hub.report_target_not_found" to R.string.hub_report_target_not_found,
        "hub.review.off" to R.string.hub_review_off,
        "hub.enquiry.off" to R.string.hub_enquiry_off,
        "hub.enquiry.target_not_found" to R.string.hub_enquiry_target_not_found,
        "hub.enquiry.already_open" to R.string.hub_enquiry_already_open,
        "hub.enquiry.ceiling" to R.string.hub_enquiry_ceiling,
        "hub.interest.ceiling" to R.string.hub_interest_ceiling,
        "hub.interest.needs_phone" to R.string.hub_interest_needs_phone,
        "hub.seat_notice.sent" to R.string.hub_seat_notice_sent,
        "hub.place_invalid" to R.string.hub_place_invalid,
        "hub.enquiry.contains_contact" to R.string.hub_enquiry_contains_contact,
        "hub.enquiry.not_found" to R.string.hub_enquiry_not_found,
        "hub.enquiry.already_closed" to R.string.hub_enquiry_already_closed,
        "hub.enquiry.outcome_invalid" to R.string.hub_enquiry_outcome_invalid,
        "hub.review.ceiling" to R.string.hub_review_ceiling,
        "hub.review.already_decided" to R.string.hub_review_already_decided,
        "hub.review.code_invalid" to R.string.hub_review_code_invalid,
        "hub.review.contains_contact" to R.string.hub_review_contains_contact,
        "hub.review.edit_closed" to R.string.hub_review_edit_closed,
        "hub.review.needs_attendance" to R.string.hub_review_needs_attendance,
        "hub.review.not_found" to R.string.hub_review_not_found,
        "hub.review.not_yet_eligible" to R.string.hub_review_not_yet_eligible,
        "hub.review.report_open" to R.string.hub_review_report_open,
        "hub.review.window_closed" to R.string.hub_review_window_closed,
        "hub.report_already_filed" to R.string.hub_report_already_filed,
        "hub.report_ceiling" to R.string.hub_report_ceiling,
        "hub.report_already_decided" to R.string.hub_report_already_decided,
        "hub.admin_target_not_found" to R.string.hub_admin_target_not_found,
        "hub.report_reason_invalid" to R.string.hub_report_reason_invalid,
        // H3: the hub photo editor.
        "hub.media.type_not_allowed" to R.string.hub_media_type_not_allowed,
        "hub.media.too_large" to R.string.hub_media_too_large,
        "hub.media.limit_reached" to R.string.hub_media_limit_reached,
        "hub.media.not_uploaded" to R.string.hub_media_not_uploaded,
        "hub.media.unreadable" to R.string.hub_media_unreadable,
        "hub.media.not_found" to R.string.hub_media_not_found,
        "hub.media.alt_invalid" to R.string.hub_media_alt_invalid,
        "hub.media.already_decided" to R.string.hub_media_already_decided,
        "hub.media.report_open" to R.string.hub_media_report_open,
        // Client-side only: the bucket refused the presigned form. It answers
        // in XML, outside the error envelope, so the server never sends this.
        "hub.media.upload_failed" to R.string.hub_photo_upload_failed,
        // Adding a phone or an email to an account.
        "account.contact.already_set" to R.string.account_contact_already_set,
        "account.contact.taken" to R.string.account_contact_taken,
        // U3: replacing and removing a contact [FR8.2, FR8.4].
        "account.contact.password_required" to R.string.account_contact_password_required,
        "account.contact.last_one" to R.string.account_contact_last_one,
        "account.contact.change_limit" to R.string.account_contact_change_limit,
        "account.contact.admin_locked" to R.string.account_contact_admin_locked,
        // U3: usernames [FR1, FR7]. The six format keys name which rule the
        // server applied; the client applies none of them [FR11.3].
        "account.username.too_short" to R.string.account_username_too_short,
        "account.username.too_long" to R.string.account_username_too_long,
        "account.username.invalid_character" to R.string.account_username_invalid_character,
        "account.username.must_start_with_letter" to R.string.account_username_must_start_with_letter,
        "account.username.bad_dot" to R.string.account_username_bad_dot,
        "account.username.reserved" to R.string.account_username_reserved,
        "account.username.unavailable" to R.string.account_username_unavailable,
        // The plain form; the rename screen uses the dated form when the
        // envelope carries `next_change_at`.
        "account.username.change_too_soon" to R.string.account_username_change_too_soon,
        "account.username.password_required" to R.string.account_username_password_required,
        "auth.lookup.too_many" to R.string.auth_lookup_too_many,
        "student.email.taken" to R.string.student_email_taken,
        // Client-side only: a blank username on the sign-up form.
        "signup.username.required" to R.string.signup_username_required,
        // U4: batches, enrollment seats and the guardian's children.
        "batch.not_found" to R.string.batch_not_found,
        "batch.subject_in_use" to R.string.batch_subject_in_use,
        "batch.create.subject_required" to
            R.string.batch_create_subject_required,
        "enrollment.remove.claimed" to R.string.enrollment_remove_claimed,
        "enrollment.remove.erased" to R.string.enrollment_remove_erased,
        "enrollment.remove.has_history" to R.string.enrollment_remove_has_history,
        "enrollment.joined_on.out_of_range" to R.string.enrollment_joined_on_out_of_range,
        "enrollment.inactive_from.before_joined" to R.string.enrollment_inactive_from_before_joined,
        "authz.lens.not_available" to R.string.authz_lens_not_available,
        "roster.status.dormant" to R.string.roster_status_dormant,
        "roster.status.active" to R.string.roster_status_active,
        "roster.status.inactive" to R.string.roster_status_inactive,
        // D1: signup and the acceptance decisions. Both are published
        // by the backend, so the cross-surface gate requires a string
        // for each before this app can build.
        "signup.number.already_registered" to
            R.string.signup_number_already_registered,
        "signup.temporarily_unavailable" to
            R.string.signup_temporarily_unavailable,
        // Staging only. The key exists in the published list, so the
        // cross-surface gate requires a string for it even though a
        // production build can never receive it.
        "staging.outbox.empty" to R.string.staging_outbox_empty,
        // D3: fees, claims and verification. Every key the backend
        // publishes needs a string here before this app builds, which
        // is what keeps a new raise site from shipping a backend that
        // is correct beside an app rendering a generic fallback -- a
        // failure that looks like a working error message and is
        // therefore never reported.
        "fees.not_available" to R.string.fees_not_available,
        "fees.method.fields_incomplete" to R.string.fees_method_fields_incomplete,
        "fees.method.field_too_long" to R.string.fees_method_field_too_long,
        "inbox.not_available" to R.string.inbox_not_available,
        "fees.resolution.not_set" to R.string.fees_resolution_not_set,
        "fees.claim.no_open_cycle" to R.string.fees_claim_no_open_cycle,
        "fees.claim.amount_not_positive" to
            R.string.fees_claim_amount_not_positive,
        "fees.claim.channel_unknown" to R.string.fees_claim_channel_unknown,
        "fees.claim.not_found" to R.string.fees_claim_not_found,
        // Pay any time: the keys the payment form and its review raise.
        "fees.payment.allocation_bearer_required" to
            R.string.fees_payment_allocation_bearer_required,
        "fees.payment.allocation_child_not_applicable" to
            R.string.fees_payment_allocation_child_not_applicable,
        "fees.claim.not_verifiable" to
            R.string.fees_claim_not_verifiable,
        "fees.extra.amount_negative" to
            R.string.fees_extra_amount_negative,
        "fees.extra.batch_inactive" to
            R.string.fees_extra_batch_inactive,
        "fees.extra.exam_not_applicable" to
            R.string.fees_extra_exam_not_applicable,
        "fees.extra.exam_not_found" to
            R.string.fees_extra_exam_not_found,
        "fees.extra.kind_unknown" to
            R.string.fees_extra_kind_unknown,
        "fees.extra.label_required" to
            R.string.fees_extra_label_required,
        "fees.extra.label_too_long" to
            R.string.fees_extra_label_too_long,
        "fees.extra.mutation_id_already_used" to
            R.string.fees_extra_mutation_id_already_used,
        "fees.extra.no_students" to
            R.string.fees_extra_no_students,
        "fees.extra.not_applicable" to
            R.string.fees_extra_not_applicable,
        "fees.extra.not_charged" to
            R.string.fees_extra_not_charged,
        "fees.extra.not_found" to
            R.string.fees_extra_not_found,
        "fees.extra.overpaid" to
            R.string.fees_extra_overpaid,
        "fees.extra.purpose_unknown" to
            R.string.fees_extra_purpose_unknown,
        "fees.extra.required" to
            R.string.fees_extra_required,
        "fees.extra.student_not_in_batch" to
            R.string.fees_extra_student_not_in_batch,
        "room.name_taken" to
            R.string.room_name_taken,
        "schedule.clash" to
            R.string.schedule_clash,
        "schedule.room_unknown" to
            R.string.schedule_room_unknown,
        "schedule.teacher_unknown" to
            R.string.schedule_teacher_unknown,
        "timetable.range_too_long" to
            R.string.timetable_range_too_long,
        "staff.already_left" to
            R.string.staff_already_left,
        "staff.left_before_joined" to
            R.string.staff_left_before_joined,
        "staff.pay.rate_not_allowed" to
            R.string.staff_pay_rate_not_allowed,
        "staff.pay.rate_required" to
            R.string.staff_pay_rate_required,
        "payroll.approved" to
            R.string.payroll_approved,
        "payroll.below_zero" to
            R.string.payroll_below_zero,
        "payroll.not_approved" to
            R.string.payroll_not_approved,
        "payroll.overpaid" to
            R.string.payroll_overpaid,
        "payroll.amount_not_positive" to
            R.string.payroll_amount_not_positive,
        "exam.reassigned" to
            R.string.exam_reassigned,
        "class.reassigned" to
            R.string.class_reassigned,
        "centre.member.already_invited" to
            R.string.centre_member_already_invited,
        "centre.member.already_revoked" to
            R.string.centre_member_already_revoked,
        "centre.member.last_manager" to
            R.string.centre_member_last_manager,
        "centre.name.required" to
            R.string.centre_name_required,
        "centre.not_a_centre" to
            R.string.centre_not_a_centre,
        "expenses.already_voided" to
            R.string.expenses_already_voided,
        "expenses.amount_not_positive" to
            R.string.expenses_amount_not_positive,
        "expenses.batch_not_found" to
            R.string.expenses_batch_not_found,
        "expenses.category_unknown" to
            R.string.expenses_category_unknown,
        "expenses.date_in_future" to
            R.string.expenses_date_in_future,
        "expenses.fee_not_found" to
            R.string.expenses_fee_not_found,
        "expenses.mutation_id_already_used" to
            R.string.expenses_mutation_id_already_used,
        "expenses.what_required" to
            R.string.expenses_what_required,
        "money.month_invalid" to
            R.string.money_month_invalid,
        "fees.payment.allocation_credit_child_required" to
            R.string.fees_payment_allocation_credit_child_required,
        "fees.payment.allocation_disposition_not_applicable" to
            R.string.fees_payment_allocation_disposition_not_applicable,
        "fees.payment.allocation_disposition_required" to
            R.string.fees_payment_allocation_disposition_required,
        "fees.payment.allocation_invalid" to
            R.string.fees_payment_allocation_invalid,
        "fees.payment.amount_not_positive" to
            R.string.fees_payment_amount_not_positive,
        "fees.payment.approval_zero" to
            R.string.fees_payment_approval_zero,
        "fees.payment.child_not_in_payment" to
            R.string.fees_payment_child_not_in_payment,
        "fees.payment.children_across_batches" to
            R.string.fees_payment_children_across_batches,
        "fees.payment.children_required" to
            R.string.fees_payment_children_required,
        "fees.payment.date_in_future" to
            R.string.fees_payment_date_in_future,
        "fees.payment.date_too_early" to
            R.string.fees_payment_date_too_early,
        "fees.payment.method_not_offered" to
            R.string.fees_payment_method_not_offered,
        "fees.payment.mutation_id_already_used" to
            R.string.fees_payment_mutation_id_already_used,
        "fees.payment.reference_mismatch" to
            R.string.fees_payment_reference_mismatch,
        "fees.verification.amount_negative" to
            R.string.fees_verification_amount_negative,
        "fees.verification.disposition_required" to
            R.string.fees_verification_disposition_required,
        "fees.verification.disposition_not_applicable" to
            R.string.fees_verification_disposition_not_applicable,
        "fees.verification.disposition_unknown" to
            R.string.fees_verification_disposition_unknown,
        "fees.verification.already_decided" to
            R.string.fees_verification_already_decided,
        // The four server-decided fee statuses [BR6.1]. The mapper
        // names these keys and the screen renders them; a fifth
        // status fails the mapper rather than rendering as a default.
        "fees.status.paid" to R.string.fees_status_paid,
        "fees.status.partly_paid" to R.string.fees_status_partly_paid,
        "fees.status.unpaid" to R.string.fees_status_unpaid,
        "fees.status.waived" to R.string.fees_status_waived,
        // The four claim statuses [BR6.3] and the two dispositions.
        "fees.claim.pending" to R.string.fees_claim_pending,
        "fees.claim.approved_full" to R.string.fees_claim_approved_full,
        "fees.claim.approved_partial" to R.string.fees_claim_approved_partial,
        "fees.claim.rejected" to R.string.fees_claim_rejected,
        "fees.claim.corrected" to R.string.fees_claim_corrected,
        "fees.disposition.carried" to R.string.fees_disposition_carried,
        "fees.disposition.waived" to R.string.fees_disposition_waived,
        // The destination copy shown where no number is set.
        "fees.destination.ask_teacher" to R.string.payment_ask_teacher,
        // The push reminder's own keys. The server names them and
        // never sends the text [TC-15, D-43].
        "fees.reminder.title" to R.string.fees_reminder_title,
        "fees.reminder.body" to R.string.fees_reminder_body,
        // D4: classes, attendance and the write queue.
        //
        // The three server-decided session statuses [BR1.6]. A fourth
        // status fails the mapper rather than rendering as a default --
        // and the default would render a cancelled class as one going
        // ahead.
        "session.status.scheduled" to R.string.session_status_scheduled,
        "session.status.held" to R.string.session_status_held,
        "session.status.cancelled" to R.string.session_status_cancelled,
        // **The four queue states** [BR3.2]. These are CLIENT-side
        // vocabulary and reach no response schema [BR3.9] -- the
        // server cannot know whether an item is queued on a device it
        // has never heard from. They are resolved through this map
        // because the screen renders them the same way it renders a
        // server-named key, not because the server sends them.
        //
        // `failed` and `conflicted` carry deliberately different
        // sentences: AC3.1.10 requires the two to be distinguishable,
        // and one wording for both would leave a teacher repeating a
        // request that cannot succeed.
        "queue.state.queued" to R.string.queue_state_queued,
        "queue.state.confirmed" to R.string.queue_state_confirmed,
        "queue.state.failed" to R.string.queue_state_failed,
        "queue.state.conflicted" to R.string.queue_state_conflicted,
        // **The two version conflicts, one per queued path** [BR3.10].
        // Descriptive, and permitted to be, because each is reached
        // only AFTER the lens check -- an unreachable session is
        // refused with the shared NOT_AVAILABLE first, so neither ever
        // reaches a stranger.
        //
        // Two keys rather than one because there are two queued paths
        // guarding two different columns [BR2.1]: attendance against
        // `attendance_version`, the topic log against `topic_version`.
        // The remedy is the same for both -- look at what changed,
        // never retry as-is -- and the copy differs because the thing
        // that changed differs.
        "error.attendance_version_conflict" to
            R.string.attendance_version_conflict,
        "error.topic_version_conflict" to R.string.topic_version_conflict,
        "teaching.topic.class_started" to R.string.topic_class_started,
        "teaching.calendar.month_out_of_range" to
            R.string.calendar_month_out_of_range,
        // D4: the four result states [BR4.3]. Two of them are derived
        // server-side rather than typed, and the wordings keep them
        // apart: conflating `not_entered` with `absent` publishes an
        // absence the teacher never recorded, on a shared marksheet.
        "mark.state.marked" to R.string.mark_state_marked,
        "mark.state.absent" to R.string.mark_state_absent,
        "mark.state.not_entered" to R.string.mark_state_not_entered,
        "mark.state.joined_after" to R.string.mark_state_joined_after,
        // **The shared refusal** [BR3.10, security-design § 2.3]. It
        // must read identically whether the thing does not exist or is
        // simply not yours, because the pair of those two IS the
        // oracle -- a caller who can tell them apart can probe ids.
        // The copy therefore names no resource, no owner and no
        // reason, and it must not be "improved" into something more
        // helpful.
        //
        // This is also what a family sees when the marksheet toggle is
        // off [BR5.4]: `app/marks/views.py` refuses that case through
        // the same `refuse()` rather than a distinct code, so the
        // toggle cannot be distinguished from an unreachable seat.
        "teaching.not_available" to R.string.teaching_not_available,
        // The state-based refusals. Each is a ConflictError: the
        // request is well-formed and the current state forbids it, so
        // retrying it unchanged cannot succeed.
        "teaching.batch.inactive" to R.string.teaching_batch_inactive,
        "teaching.session.cancelled" to R.string.teaching_session_cancelled,
        "teaching.session.already_exists" to
            R.string.teaching_session_already_exists,
        "teaching.announcement.deleted" to
            R.string.teaching_announcement_deleted,
        "teaching.seat.not_on_roster" to R.string.teaching_seat_not_on_roster,
        // One replay key, spent on the other queued path. The two
        // paths share one replay store, so the same id cannot mean
        // two different writes from one account.
        "teaching.mutation_id.already_used" to
            R.string.teaching_mutation_id_already_used,
        // Marks. `marks.out_of_range` carries the exam's total in its
        // details, NOT the value submitted [NFR24.14] -- the string
        // here names neither, because the server's `details` are not
        // interpolated into it.
        "marks.out_of_range" to R.string.marks_out_of_range,
        "marks.state_mismatch" to R.string.marks_state_mismatch,
        "marks.result_state.not_enterable" to
            R.string.marks_result_state_not_enterable,
        "marks.exam.total_invalid" to R.string.marks_exam_total_invalid,
        "marks.exam.total_below_recorded" to
            R.string.marks_exam_total_below_recorded,
        // A cancelled exam takes no more writes; a published one cannot
        // be cancelled [0019].
        "marks.exam.cancelled" to R.string.marks_exam_cancelled,
        "marks.exam.published" to R.string.marks_exam_published,
        // The help centre: another account's question reads as not
        // found, and the daily limit on new questions is a 409.
        "help.ticket.not_found" to R.string.help_ticket_not_found,
        "help.ticket.too_many" to R.string.help_ticket_too_many,
        // Two-step verification [0028]: the authenticator step at sign-in,
        // the settings that turn it on and off, and the deletion page.
        "mfa.code_wrong" to R.string.mfa_code_wrong,
        "mfa.locked" to R.string.mfa_locked,
        "mfa.challenge_expired" to R.string.mfa_challenge_expired,
        "mfa.already_enabled" to R.string.mfa_already_enabled,
        "mfa.not_enabled" to R.string.mfa_not_enabled,
        "mfa.required_for_admin" to R.string.mfa_required_for_admin,
        "mfa.setup_not_started" to R.string.mfa_setup_not_started,
        "mfa.code_required" to R.string.mfa_code_required,
        // D6: the one deletion refusal that is NOT contentless. Every
        // other refusal on the deletion path discloses nothing, because
        // a stranger could be asking; this one is reached only after
        // the caller has proven they own the number, and a contentless
        // refusal would leave a teacher concluding the feature is
        // broken rather than that they must deal with their classes.
    )

    /**
     * Resolve one key.
     *
     * @param key The server's `message_key`
     * @return The string resource id to render
     */
    fun resolve(key: String): Int =
        resources[key] ?: R.string.error_unexpected

    /**
     * Report whether a key is known.
     *
     * Exposed so a test can assert the map covers every key the server
     * can actually send, rather than discovering a gap in front of a
     * user.
     *
     * @param key The key to check
     * @return True when the key maps to a specific string
     */
    fun isKnown(key: String): Boolean = resources.containsKey(key)

    /** Every key this client can render specifically. */
    val knownKeys: Set<String> get() = resources.keys
}
