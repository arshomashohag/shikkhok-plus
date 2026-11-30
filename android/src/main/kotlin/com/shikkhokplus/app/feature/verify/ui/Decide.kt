package com.shikkhokplus.app.feature.verify.ui

import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.BodyCompact
import com.shikkhokplus.app.core.designsystem.ConfirmationSheet
import com.shikkhokplus.app.core.designsystem.DestructiveButton
import com.shikkhokplus.app.core.designsystem.InlineErrorBanner
import com.shikkhokplus.app.core.designsystem.PaymentState
import com.shikkhokplus.app.core.designsystem.PaymentStateIcon
import com.shikkhokplus.app.core.designsystem.ShikkhokBottomSheet
import com.shikkhokplus.app.core.designsystem.ShikkhokCard
import com.shikkhokplus.app.core.designsystem.ShikkhokFilterChip
import com.shikkhokplus.app.core.designsystem.ShikkhokTextField
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.designsystem.asHeading
import com.shikkhokplus.app.core.designsystem.statusColors
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.format.monthYear
import com.shikkhokplus.app.core.format.dayMonthYear
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.verify.Comparison
import com.shikkhokplus.app.feature.verify.DecisionResult
import com.shikkhokplus.app.feature.verify.PrimaryAction
import com.shikkhokplus.app.feature.verify.REVIEW_NOTE_MAX
import com.shikkhokplus.app.feature.verify.ReviewCard
import com.shikkhokplus.app.feature.verify.ReviewStatus

/*
 * The pieces a payment decision is made of, shared by the queue and the
 * payment itself, so the teacher reads the same checks, the same button
 * words and the same confirmations wherever they decide (the web's
 * `money/decide.tsx`).
 *
 * **Every flag is the server's.** Which button is filled follows
 * `comparison` and `duplicate_of` as sent; the amounts on the buttons are
 * the server's figures. Nothing here compares or computes money.
 */

/** The checks section. Not user-visible text. */
const val TAG_REVIEW_CHECKS: String = "review_checks"

/** The reject sheet's confirm. Not user-visible text. */
const val TAG_REJECT_SHEET_CONFIRM: String = "reject_sheet_confirm"

/** The reject sheet's note. Not user-visible text. */
const val TAG_REJECT_SHEET_NOTE: String = "reject_sheet_note"

/**
 * A quick reason's chip in the reject sheet.
 *
 * @param index Its place in the list
 * @return The test tag
 */
fun rejectReasonTag(index: Int): String = "reject_reason_$index"

/** The ISO date part of a timestamp. */
private const val ISO_DATE = 10

/**
 * The months a payment covers, each with its year: "Oct 2026, Nov 2026".
 *
 * @param card The payment
 * @return The months
 */
fun coveredMonths(card: ReviewCard): String = card.periods.joinToString(", ") { monthYear(it) }

/**
 * The filled button's words; the amount is always in them.
 *
 * @param card The payment
 * @return "Approve ৳1,200", "Approve part ৳800…" or "Reject as duplicate…"
 */
@Composable
fun primaryLabel(card: ReviewCard): String {
    val amount = Numerals.money(card.totalAmount)
    return when (card.primaryAction) {
        PrimaryAction.REJECT_DUPLICATE -> stringResource(R.string.verify_reject_duplicate_open)
        PrimaryAction.APPROVE -> stringResource(R.string.verify_approve_amount, amount)
        PrimaryAction.APPROVE_PART -> stringResource(R.string.verify_approve_part_amount, amount)
        PrimaryAction.APPROVE_OVER -> stringResource(R.string.verify_approve_over_amount, amount)
    }
}

/**
 * The one check that matters most, as a line for a queue card.
 *
 * @param card The payment
 * @return The line
 */
@Composable
fun checkLine(card: ReviewCard): String {
    val duplicate = card.duplicate
    return when {
        duplicate != null ->
            duplicate.decidedAt?.let { stringResource(R.string.verify_check_dup_dated, dayOf(it)) }
                ?: stringResource(R.string.verify_check_dup)
        card.comparison == Comparison.MATCHES -> stringResource(R.string.verify_matches, coveredMonths(card))
        else -> differenceLine(card)
    }
}

/**
 * "৳400 short of ৳1,200" or "৳300 over ৳1,200", the server's figures.
 *
 * @param card The payment
 * @return The line
 */
@Composable
private fun differenceLine(card: ReviewCard): String =
    stringResource(
        if (card.comparison == Comparison.SHORT) R.string.verify_short else R.string.verify_over,
        Numerals.money(card.difference),
        Numerals.money(card.owedTogether),
    )

/**
 * A day with its year, from a timestamp: "12 Oct 2026".
 *
 * @param at An ISO timestamp or date
 * @return The day
 */
private fun dayOf(at: String): String = dayMonthYear(at.take(ISO_DATE))

/**
 * The match checks, shown before the details: how the amount stands
 * against what is owed, and whether the transaction ID was used before.
 *
 * @param card The payment
 * @param modifier The layout modifier
 */
@Composable
fun Checks(card: ReviewCard, modifier: Modifier = Modifier) {
    val months = coveredMonths(card)
    val matches = card.comparison == Comparison.MATCHES
    ShikkhokCard(modifier.testTag(TAG_REVIEW_CHECKS)) {
        Text(
            stringResource(R.string.verify_checks),
            style = MaterialTheme.typography.labelLarge,
            modifier = Modifier.asHeading(),
        )
        CheckRow(
            ok = matches,
            title =
                if (matches) {
                    stringResource(R.string.verify_check_matches_title, months)
                } else {
                    differenceLine(card)
                },
            body =
                when (card.comparison) {
                    Comparison.MATCHES ->
                        stringResource(
                            R.string.verify_check_sent_owed,
                            Numerals.money(card.totalAmount),
                            Numerals.money(card.owedTogether),
                        )
                    Comparison.SHORT -> stringResource(R.string.verify_check_owed_on, months)
                    Comparison.OVER -> stringResource(R.string.verify_check_over_on, months)
                },
        )
        val duplicate = card.duplicate
        if (duplicate != null) {
            val decision = stringResource(decisionLabel(duplicate.statusKey))
            CheckRow(
                ok = false,
                bad = true,
                title = stringResource(R.string.verify_check_dup_title),
                body =
                    duplicate.decidedAt?.let { at ->
                        stringResource(
                            R.string.verify_duplicate_body_dated,
                            Numerals.freeText(duplicate.displayName),
                            decision,
                            Numerals.money(duplicate.amount),
                            dayOf(at),
                        )
                    } ?: stringResource(
                        R.string.verify_duplicate_body,
                        Numerals.freeText(duplicate.displayName),
                        decision,
                        Numerals.money(duplicate.amount),
                    ),
                modifier = Modifier.testTag(TAG_VERIFY_DUPLICATE),
            )
        } else if (card.transactionId != null) {
            CheckRow(
                ok = true,
                title = stringResource(R.string.verify_check_trx_new),
                body = stringResource(R.string.verify_no_duplicate),
            )
        }
    }
}

/**
 * One check: a tick or a warning, a title and a line under it.
 *
 * @param ok Whether it passed
 * @param title What was checked, as a result
 * @param body The detail
 * @param modifier The layout modifier
 * @param bad Whether a failure is serious (red) rather than a warning
 */
@Composable
private fun CheckRow(
    ok: Boolean,
    title: String,
    body: String,
    modifier: Modifier = Modifier,
    bad: Boolean = false,
) {
    val status = MaterialTheme.statusColors
    val tint =
        when {
            ok -> status.onPaidContainer
            bad -> MaterialTheme.colorScheme.error
            else -> status.onPartialContainer
        }
    Row(
        modifier.fillMaxWidth().semantics(mergeDescendants = true) {},
        horizontalArrangement = Arrangement.spacedBy(Spacing.tight),
        verticalAlignment = Alignment.Top,
    ) {
        PaymentStateIcon(
            state = if (ok) PaymentState.PAID else PaymentState.OVERDUE,
            tint = tint,
            modifier = Modifier.padding(top = 2.dp),
        )
        Column(Modifier.weight(1f)) {
            Text(title, style = BodyCompact.copy(fontWeight = FontWeight.SemiBold))
            Text(body, style = BodyCompact, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

/** The quick reasons, each with the sentence it adds to the note. */
private val QUICK_REASONS: List<Pair<Int, Int>> =
    listOf(
        R.string.verify_reason_trx_used to R.string.verify_reason_trx_used_note,
        R.string.verify_reason_not_in_statement to R.string.verify_reason_not_in_statement_note,
        R.string.verify_reason_amount_differs to R.string.verify_reason_amount_differs_note,
        R.string.verify_reason_wrong_seat to R.string.verify_reason_wrong_seat_note,
    )

/**
 * The note a rejection sends: the chosen quick reasons' sentences, then
 * the teacher's own words, within the server's limit.
 *
 * @param reasons The chosen reasons' sentences, in list order
 * @param typed What the teacher typed
 * @return The note, empty for none
 */
fun rejectionNote(reasons: List<String>, typed: String): String =
    (reasons + listOf(typed.trim())).filter { it.isNotEmpty() }.joinToString(" ").take(REVIEW_NOTE_MAX)

/**
 * "Reject payment" (v2): optional quick reasons and an optional note. The
 * button names the verb and is red; the way out says "Go back", never a
 * word the rejection itself uses.
 *
 * @param card The payment
 * @param busy Whether the rejection is being sent
 * @param errorKey Why the last attempt failed, or null
 * @param onConfirm Called with the note
 * @param onDismiss Called by "Go back"
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun RejectSheet(
    card: ReviewCard,
    busy: Boolean,
    errorKey: String?,
    onConfirm: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    var picked by rememberSaveable { mutableStateOf(listOf<Int>()) }
    var typed by rememberSaveable { mutableStateOf("") }
    val sentences = QUICK_REASONS.indices.filter { it in picked }.map { stringResource(QUICK_REASONS[it].second) }
    val note = rejectionNote(sentences, typed)
    val title =
        stringResource(
            if (card.duplicate != null) R.string.verify_reject_dup_title else R.string.verify_reject_sheet_title,
        )
    ShikkhokBottomSheet(onDismissRequest = { if (!busy) onDismiss() }) {
        Column(
            Modifier
                .fillMaxWidth()
                .semantics { paneTitle = title }
                .verticalScroll(rememberScrollState())
                .padding(horizontal = Spacing.screen)
                .padding(bottom = Spacing.section),
            verticalArrangement = Arrangement.spacedBy(Spacing.listItem),
        ) {
            Text(title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.asHeading())
            errorKey?.let { InlineErrorBanner(title = stringResource(MessageKeys.resolve(it))) }
            Text(
                stringResource(
                    R.string.verify_reject_body_months,
                    Numerals.freeText(card.displayName),
                    Numerals.money(card.totalAmount),
                    coveredMonths(card),
                ),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(stringResource(R.string.verify_reasons), style = MaterialTheme.typography.labelLarge)
            if (card.duplicate != null) {
                Text(
                    stringResource(R.string.verify_reason_suggested, stringResource(R.string.verify_reason_trx_used)),
                    style = BodyCompact,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(Spacing.tight)) {
                QUICK_REASONS.forEachIndexed { index, (label, _) ->
                    ShikkhokFilterChip(
                        label = stringResource(label),
                        selected = index in picked,
                        onClick = { picked = if (index in picked) picked - index else picked + index },
                        modifier = Modifier.testTag(rejectReasonTag(index)),
                    )
                }
            }
            ShikkhokTextField(
                value = typed,
                onValueChange = { typed = it.take(REVIEW_NOTE_MAX) },
                label = stringResource(R.string.verify_reject_reason),
                singleLine = false,
                minLines = 2,
                help = stringResource(R.string.verify_reject_reason_count, note.length, REVIEW_NOTE_MAX),
                fieldModifier = Modifier.testTag(TAG_REJECT_SHEET_NOTE),
            )
            DestructiveButton(
                text = stringResource(R.string.verify_reject_payment),
                onClick = { onConfirm(note) },
                enabled = !busy,
                filled = true,
                modifier = Modifier.fillMaxWidth().testTag(TAG_REJECT_SHEET_CONFIRM),
            )
            TextAction(
                stringResource(R.string.action_go_back),
                onDismiss,
                Modifier.fillMaxWidth(),
                enabled = !busy,
            )
        }
    }
}

/**
 * "Approve a reused TrxID?": asked before a flagged payment is approved.
 *
 * @param card The payment, which carries a duplicate
 * @param onConfirm Called by "Approve anyway ৳1,200"
 * @param onDismiss Called by "Go back"
 */
@Composable
fun AnywayConfirm(card: ReviewCard, onConfirm: () -> Unit, onDismiss: () -> Unit) {
    val duplicate = card.duplicate
    val what =
        duplicate?.let {
            listOfNotNull(
                Numerals.money(it.amount),
                stringResource(decisionLabel(it.statusKey)),
                it.decidedAt?.let(::dayOf),
            ).joinToString(", ")
        }.orEmpty()
    ConfirmationSheet(
        title = stringResource(R.string.verify_anyway_title),
        consequence =
            stringResource(
                R.string.verify_anyway_body,
                card.transactionId?.let(Numerals::transactionId).orEmpty(),
                duplicate?.displayName?.let(Numerals::freeText).orEmpty(),
                what,
            ),
        confirmLabel = stringResource(R.string.verify_approve_anyway_amount, Numerals.money(card.totalAmount)),
        onConfirm = onConfirm,
        onDismiss = onDismiss,
    )
}

/**
 * “Change this decision?”: what changing it does, before anything is
 * re-opened. Re-deciding is the server's `correcting: true`.
 *
 * @param status How it was decided
 * @param onConfirm Called by "Reject instead…" or "Approve instead…"
 * @param onDismiss Called by "Keep it approved" or "Keep it rejected"
 */
@Composable
fun RedecideConfirm(status: ReviewStatus, onConfirm: () -> Unit, onDismiss: () -> Unit) {
    val approved = status == ReviewStatus.APPROVED
    ConfirmationSheet(
        title = stringResource(R.string.verify_redecide_title),
        consequence = stringResource(R.string.verify_redecide_body),
        confirmLabel =
            stringResource(if (approved) R.string.verify_reject_instead else R.string.verify_approve_instead),
        onConfirm = onConfirm,
        onDismiss = onDismiss,
        destructive = approved,
        dismissLabel = stringResource(if (approved) R.string.verify_keep_approved else R.string.verify_keep_rejected),
    )
}

/**
 * The result toast's words: "Approved ৳1,200 for Rafsan · Oct 2026" or
 * "Rejected Rafsan's ৳1,200".
 *
 * @param result The decision that landed
 * @return The words, or null for a payment still pending
 */
@Composable
fun resultText(result: DecisionResult): String? {
    val card = result.card
    val name = Numerals.freeText(card.displayName)
    return when (card.status) {
        ReviewStatus.APPROVED ->
            stringResource(
                R.string.verify_toast_approved,
                Numerals.money(result.approved ?: card.totalAmount),
                name,
                coveredMonths(card),
            )
        ReviewStatus.REJECTED -> stringResource(R.string.verify_toast_rejected, name, Numerals.money(card.totalAmount))
        ReviewStatus.PENDING -> null
    }
}

/**
 * A landed decision's toast (v2): the result in words, with "Change
 * decision…" beside it, announced politely by the snackbar host.
 *
 * The result is taken over at once (so [onShown] can clear it) and the
 * toast is shown from that copy, so clearing it does not cut it short.
 *
 * @param result The decision that just landed, or null
 * @param host Where the toast appears
 * @param onShown Called once the result has been taken over
 * @param onChange Called by "Change decision…"
 */
@Composable
fun DecisionToast(
    result: DecisionResult?,
    host: SnackbarHostState,
    onShown: () -> Unit,
    onChange: (DecisionResult) -> Unit,
) {
    var pending by remember { mutableStateOf<DecisionResult?>(null) }
    LaunchedEffect(result) {
        if (result != null) {
            pending = result
            onShown()
        }
    }
    val current = pending
    if (current != null) {
        val text = resultText(current)
        val change = stringResource(R.string.verify_change_decision)
        LaunchedEffect(current) {
            if (text != null) {
                val answer =
                    host.showSnackbar(text, change, withDismissAction = true, duration = SnackbarDuration.Long)
                if (answer == SnackbarResult.ActionPerformed) onChange(current)
            }
            pending = null
        }
    }
}
