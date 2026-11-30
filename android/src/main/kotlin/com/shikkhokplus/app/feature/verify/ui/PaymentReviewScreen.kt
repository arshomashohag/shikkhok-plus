package com.shikkhokplus.app.feature.verify.ui

import com.shikkhokplus.app.core.format.dayMonthYear
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.SnackbarHostState
import com.shikkhokplus.app.core.designsystem.ContentWidth
import com.shikkhokplus.app.core.designsystem.DockedActionBar
import com.shikkhokplus.app.core.designsystem.InlineErrorBanner
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.asHeading
import com.shikkhokplus.app.core.format.monthYear
import com.shikkhokplus.app.feature.verify.DecisionResult
import com.shikkhokplus.app.feature.verify.PrimaryAction
import com.shikkhokplus.app.feature.verify.ReviewChild
import com.shikkhokplus.app.core.network.MONTHLY_PURPOSE
import androidx.compose.ui.semantics.Role
import androidx.compose.material3.RadioButton
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.layout.heightIn
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.BannerTone
import com.shikkhokplus.app.core.designsystem.Banner
import com.shikkhokplus.app.core.designsystem.BodyCompact
import com.shikkhokplus.app.core.designsystem.DestructiveButton
import com.shikkhokplus.app.core.designsystem.ErrorCard
import com.shikkhokplus.app.core.designsystem.ListScreenScaffold
import com.shikkhokplus.app.core.designsystem.MoneyLead
import com.shikkhokplus.app.core.designsystem.Motion
import com.shikkhokplus.app.core.designsystem.PaymentState
import com.shikkhokplus.app.core.designsystem.PaymentStateChip
import com.shikkhokplus.app.core.designsystem.PrimaryButton
import com.shikkhokplus.app.core.designsystem.SecondaryButton
import com.shikkhokplus.app.core.designsystem.ShikkhokCard
import com.shikkhokplus.app.core.designsystem.SkeletonList
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.designsystem.rememberHaptics
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.format.dateTimeLabel
import com.shikkhokplus.app.core.ui.ago
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.verify.ApprovalSheet
import com.shikkhokplus.app.feature.verify.MethodKind
import com.shikkhokplus.app.feature.verify.ReviewCard
import com.shikkhokplus.app.feature.verify.ReviewMethod
import com.shikkhokplus.app.feature.verify.ReviewStatus
import com.shikkhokplus.app.feature.verify.ReviewUiState

/** The note to the family. */
const val TAG_REVIEW_NOTE: String = "review_note"

/** Approve, from the payment itself. */
const val TAG_VERIFY_APPROVE: String = "verify_approve"

/** Reject, from the payment itself. */
const val TAG_VERIFY_REJECT: String = "verify_reject"

/** The reject confirmation's confirm button. */
const val TAG_VERIFY_REJECT_CONFIRM: String = "verify_reject_confirm"

/** The duplicate-reference warning. */
const val TAG_VERIFY_DUPLICATE: String = "verify_duplicate"

/** Opens the sheet to approve a different amount. */
const val TAG_REVIEW_APPROVE_OTHER: String = "review_approve_other"

/** Re-opens a decided payment for a new decision. */
const val TAG_REVIEW_CHANGE: String = "review_change_decision"

/** The teacher's note on a decided payment. */
const val TAG_REVIEW_DECISION_NOTE: String = "review_decision_note"

/** One child on the payment; the child's seat id follows an underscore. */
const val TAG_REVIEW_CHILD: String = "review_child"

/** What the children owe together. */
const val TAG_REVIEW_OWED_TOGETHER: String = "review_owed_together"

/** A refused or failed decision, shown above the payment. */
const val TAG_VERIFY_ERROR: String = "verify_error"

/** The "Payment for" section. */
const val TAG_REVIEW_PURPOSE: String = "review_purpose"

/** The note that the payment is applied other than the family chose. */
const val TAG_REVIEW_PURPOSE_CHANGED: String = "review_purpose_changed"

/**
 * Tag for one "Payment for" choice.
 *
 * @param choice `monthly` or a fee id
 * @return The tag
 */
fun purposeChoiceTag(choice: String): String = "review_purpose_$choice"

/**
 * What the payment screen can do, grouped so the screen stays readable.
 *
 * @property onBack Leave the screen
 * @property onApprove Approve as reported, with a note (none from the bar)
 * @property onApproveOther Open the approval sheet, with a note
 * @property onReject Reject, with the note the reject sheet composed
 * @property onChangeDecision Offer a decided payment's actions again
 *   (the server's `correcting: true`)
 * @property onRetry Read the payment again
 * @property sheet What the approval sheet can do
 * @property onChoosePurpose Try the payment against `monthly` or a fee
 * @property onOpenSeat Open the seat a one-child payment is for, or null
 * @property onResultShown The result toast has been shown
 */
class ReviewActions(
    val onBack: () -> Unit,
    val onApprove: (String) -> Unit,
    val onApproveOther: (String) -> Unit,
    val onReject: (String) -> Unit,
    val onChangeDecision: () -> Unit,
    val onRetry: () -> Unit,
    val sheet: SheetActions,
    val onChoosePurpose: (String) -> Unit = {},
    val onOpenSeat: ((ReviewChild) -> Unit)? = null,
    val onResultShown: () -> Unit = {},
)

/** What a payment opened with `act` does on arrival. */
enum class ReviewStart {
    /** Nothing: the payment, as it is. */
    NONE,

    /** The approval sheet, for a pending payment. */
    APPROVE,

    /** “Change this decision?”, for a decided one. */
    CHANGE,
}

/**
 * R2 and R3: one payment, to check or already decided (v2).
 *
 * **The match checks come before the details**, and the docked buttons
 * follow the server's flags: a match leads with "Approve ৳1,200"; a short
 * payment with "Approve part ৳800…", which opens the approval sheet; a
 * reused TrxID with the red "Reject as duplicate…", approving it being
 * the deliberate "Approve anyway", which asks first (audit P9). A
 * decision ends in a toast naming the result, with "Change decision…".
 *
 * Every figure and the comparison are the server's; nothing here
 * subtracts or splits money [TC-9].
 *
 * @param state What to render
 * @param sheet The approval sheet, while open
 * @param actions What the screen can do
 * @param modifier The layout modifier
 * @param result The decision that just landed, for the toast, or null
 * @param start What to open on arrival
 */
@Composable
fun PaymentReviewScreen(
    state: ReviewUiState,
    sheet: ApprovalSheet?,
    actions: ReviewActions,
    modifier: Modifier = Modifier,
    result: DecisionResult? = null,
    start: ReviewStart = ReviewStart.NONE,
) {
    val loaded = state as? ReviewUiState.Loaded
    val decided = loaded?.card?.status?.let { it != ReviewStatus.PENDING } == true
    var asking by rememberSaveable { mutableStateOf<Ask?>(null) }
    var rejecting by rememberSaveable { mutableStateOf(false) }
    val snackbar = remember { SnackbarHostState() }
    DecisionHaptics(loaded)
    DecisionToast(result, snackbar, actions.onResultShown) { asking = Ask.REDECIDE }
    StartWith(loaded, start, actions) { asking = it }
    ListScreenScaffold(
        title = stringResource(if (decided) R.string.verify_detail_title_decided else R.string.verify_detail_title),
        onBack = actions.onBack,
        modifier = modifier,
        snackbarHostState = snackbar,
        contentWidth = ContentWidth.Readable,
        bottomBar = {
            loaded?.let { DockedDecision(it, actions, onAsk = { ask -> asking = ask }) { rejecting = true } }
        },
    ) {
        when (state) {
            ReviewUiState.Loading -> SkeletonList(rows = 3)
            is ReviewUiState.Failed ->
                ErrorCard(
                    title = stringResource(R.string.verify_detail_load_failed),
                    body = stringResource(MessageKeys.resolve(state.messageKey)),
                    retryLabel = stringResource(R.string.roster_retry).takeIf { state.retryable },
                    onRetry = actions.onRetry.takeIf { state.retryable },
                )
            is ReviewUiState.Loaded -> Loaded(state, actions)
        }
    }
    if (loaded == null) return
    // A landed decision, or a conflict that re-read the payment, closes
    // the reject sheet; a failure keeps it open with the error inside.
    LaunchedEffect(loaded.canDecide) { if (!loaded.canDecide) rejecting = false }
    sheet?.let { ApprovalSheetView(it, loaded.busy, loaded.errorKey, actions.sheet) }
    if (rejecting && loaded.canDecide) {
        RejectSheet(
            card = loaded.card,
            busy = loaded.busy,
            errorKey = loaded.errorKey,
            onConfirm = actions.onReject,
            onDismiss = { rejecting = false },
        )
    }
    asking?.let { ask ->
        Confirm(ask, loaded, actions, onDone = { asking = null }) { rejecting = true }
    }
}

/**
 * The confirmation being asked: "Approve a reused TrxID?" or “Change
 * this decision?”. Re-deciding an approval opens the reject sheet;
 * re-deciding a rejection opens the approval sheet.
 *
 * @param ask What is asked
 * @param loaded The payment
 * @param actions What the screen can do
 * @param onDone Closes the confirmation
 * @param onReject Opens the reject sheet
 */
@Composable
private fun Confirm(
    ask: Ask,
    loaded: ReviewUiState.Loaded,
    actions: ReviewActions,
    onDone: () -> Unit,
    onReject: () -> Unit,
) {
    val status = loaded.card.status
    when {
        ask == Ask.ANYWAY ->
            AnywayConfirm(
                card = loaded.card,
                onConfirm = {
                    onDone()
                    actions.onApprove("")
                },
                onDismiss = onDone,
            )
        status == ReviewStatus.PENDING -> LaunchedEffect(Unit) { onDone() }
        else ->
            RedecideConfirm(
                status = status,
                onConfirm = {
                    onDone()
                    actions.onChangeDecision()
                    if (status == ReviewStatus.APPROVED) onReject() else actions.onApproveOther("")
                },
                onDismiss = onDone,
            )
    }
}

/** The confirmations the screen may be asking. */
private enum class Ask {
    /** "Approve a reused TrxID?" */
    ANYWAY,

    /** “Change this decision?” */
    REDECIDE,
}

/**
 * Act on `act` once the payment has loaded: open the approval sheet on
 * a pending payment, or ask “Change this decision?” on a decided one.
 * Nothing is sent without the teacher's own tap.
 *
 * @param loaded The payment, or null while loading
 * @param start What to open
 * @param actions What the screen can do
 * @param onAsk Called to ask a confirmation
 */
@Composable
private fun StartWith(
    loaded: ReviewUiState.Loaded?,
    start: ReviewStart,
    actions: ReviewActions,
    onAsk: (Ask) -> Unit,
) {
    var done by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(loaded != null) {
        if (done || loaded == null) return@LaunchedEffect
        done = true
        when {
            start == ReviewStart.APPROVE && loaded.canDecide -> actions.onApproveOther("")
            start == ReviewStart.CHANGE && loaded.card.status != ReviewStatus.PENDING -> onAsk(Ask.REDECIDE)
            else -> Unit
        }
    }
}

/**
 * The decision, docked at the bottom in thumb reach (audit P9).
 *
 * @param state The loaded payment
 * @param actions What the screen can do
 * @param onAsk Called to ask a confirmation first
 * @param onReject Called to open the reject sheet
 */
@Composable
private fun DockedDecision(
    state: ReviewUiState.Loaded,
    actions: ReviewActions,
    onAsk: (Ask) -> Unit,
    onReject: () -> Unit,
) {
    val card = state.card
    val seat = card.children.singleOrNull()?.takeIf { actions.onOpenSeat != null }
    val openSeat: @Composable () -> Unit = {
        seat?.let { child ->
            TextAction(
                stringResource(R.string.verify_open_seat),
                { actions.onOpenSeat?.invoke(child) },
                Modifier.testTag(TAG_REVIEW_OPEN_SEAT),
            )
        }
    }
    if (!state.canDecide) {
        DockedActionBar {
            SecondaryButton(
                text = stringResource(R.string.verify_change_decision),
                onClick = { onAsk(Ask.REDECIDE) },
                modifier = Modifier.weight(1f).testTag(TAG_REVIEW_CHANGE),
            )
            openSeat()
        }
        return
    }
    val busy = state.busy
    DockedActionBar(
        above = {
            if (card.primaryAction == PrimaryAction.REJECT_DUPLICATE) {
                DestructiveButton(
                    text = primaryLabel(card),
                    onClick = onReject,
                    enabled = !busy,
                    filled = true,
                    modifier = Modifier.fillMaxWidth().testTag(TAG_VERIFY_REJECT),
                )
            } else {
                PrimaryButton(
                    text = primaryLabel(card),
                    onClick = {
                        if (card.primaryAction == PrimaryAction.APPROVE) {
                            actions.onApprove("")
                        } else {
                            actions.onApproveOther("")
                        }
                    },
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth().testTag(TAG_VERIFY_APPROVE),
                )
            }
        },
    ) {
        when (card.primaryAction) {
            PrimaryAction.REJECT_DUPLICATE -> {
                SecondaryButton(
                    text = stringResource(R.string.verify_approve_anyway_amount, Numerals.money(card.totalAmount)),
                    onClick = { onAsk(Ask.ANYWAY) },
                    enabled = !busy,
                    modifier = Modifier.weight(1f).testTag(TAG_VERIFY_APPROVE),
                )
                ApprovePart(busy, actions)
            }
            PrimaryAction.APPROVE -> {
                ApprovePart(busy, actions)
                RejectOpen(busy, onReject)
            }
            PrimaryAction.APPROVE_PART, PrimaryAction.APPROVE_OVER -> {
                RejectOpen(busy, onReject)
                openSeat()
            }
        }
    }
}

/**
 * "Approve part…": the approval sheet, for any amount.
 *
 * @param busy Whether a decision is in flight
 * @param actions What the screen can do
 */
@Composable
private fun RowScope.ApprovePart(busy: Boolean, actions: ReviewActions) {
    TextAction(
        stringResource(R.string.verify_approve_part_open),
        { actions.onApproveOther("") },
        Modifier.weight(1f).testTag(TAG_REVIEW_APPROVE_OTHER),
        enabled = !busy,
    )
}

/**
 * "Reject…": the reject sheet, which names the verb itself.
 *
 * @param busy Whether a decision is in flight
 * @param onReject Opens the sheet
 */
@Composable
private fun RowScope.RejectOpen(busy: Boolean, onReject: () -> Unit) {
    DestructiveButton(
        text = stringResource(R.string.verify_reject_open),
        onClick = onReject,
        enabled = !busy,
        modifier = Modifier.weight(1f).testTag(TAG_VERIFY_REJECT),
    )
}

/** "Open seat", on a one-child payment. Not user-visible text. */
const val TAG_REVIEW_OPEN_SEAT: String = "review_open_seat"

/**
 * The loaded payment: the summary, what it is for, the checks, then the
 * details and, once decided, the decision's record.
 *
 * @param state The loaded payment
 * @param actions What the screen can do
 */
@Composable
private fun Loaded(state: ReviewUiState.Loaded, actions: ReviewActions) {
    val card = state.card
    Column(
        Modifier.verticalScroll(rememberScrollState()).padding(bottom = Spacing.section),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        state.errorKey?.let { key ->
            InlineErrorBanner(
                title = stringResource(MessageKeys.resolve(key)),
                modifier = Modifier.testTag(TAG_VERIFY_ERROR),
            )
        }
        Summary(card)
        Purpose(state, actions.onChoosePurpose)
        Checks(card)
        Facts(card)
        AnimatedVisibility(
            visible = !state.canDecide,
            enter = fadeIn(tween(Motion.ENTER_MS)),
            exit = fadeOut(tween(Motion.EXIT_MS)),
        ) { Decision(card) }
    }
}

/**
 * "Payment for": what the payment is applied to, beside what the family
 * chose. While it can be decided the teacher may try it against the
 * monthly fee or another fee; the server re-measures it, so the summary
 * above always shows the comparison for the chosen purpose.
 *
 * @param state The loaded payment
 * @param onChoose Called with `monthly` or a fee id
 */
@Composable
private fun Purpose(state: ReviewUiState.Loaded, onChoose: (String) -> Unit) {
    val purpose = state.purpose
    if (!purpose.shown) return
    val monthly = stringResource(R.string.payment_for_monthly)
    val applied = purpose.applied?.let { Numerals.freeText(it.label) } ?: monthly
    val requested = purpose.requested?.let { Numerals.freeText(it.label) } ?: monthly
    Column(Modifier.fillMaxWidth().testTag(TAG_REVIEW_PURPOSE), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(stringResource(R.string.payment_for_title), style = MaterialTheme.typography.labelLarge)
        if (!state.canDecide) {
            Text(
                text =
                    if (purpose.changed) {
                        stringResource(R.string.payment_for_applied_instead, applied, requested)
                    } else {
                        stringResource(R.string.payment_for_applied, applied)
                    },
                style = MaterialTheme.typography.bodyLarge,
            )
            return@Column
        }
        Column(Modifier.selectableGroup()) {
            PurposeChoice(
                choice = MONTHLY_PURPOSE,
                label = monthly,
                detail = null,
                selected = purpose.applied == null,
                familyChose = purpose.requested == null,
                enabled = !state.busy,
                onChoose = onChoose,
            )
            purpose.fees.forEach { fee ->
                PurposeChoice(
                    choice = fee.extraFeeId,
                    label = Numerals.freeText(fee.label),
                    detail = stringResource(R.string.extra_fees_due, dayMonthYear(fee.dueOn)),
                    selected = purpose.applied?.extraFeeId == fee.extraFeeId,
                    familyChose = purpose.requested?.extraFeeId == fee.extraFeeId,
                    enabled = !state.busy,
                    onChoose = onChoose,
                )
            }
        }
        if (purpose.changed) {
            Banner(
                title = stringResource(R.string.payment_for_changed, applied, requested),
                tone = BannerTone.INFO,
                modifier = Modifier.testTag(TAG_REVIEW_PURPOSE_CHANGED),
            )
        }
    }
}

@Composable
private fun PurposeChoice(
    choice: String,
    label: String,
    detail: String?,
    selected: Boolean,
    familyChose: Boolean,
    enabled: Boolean,
    onChoose: (String) -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .selectable(selected = selected, enabled = enabled, role = Role.RadioButton) { onChoose(choice) }
            .testTag(purposeChoiceTag(choice)),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        RadioButton(selected = selected, onClick = null, enabled = enabled)
        Column(Modifier.weight(1f)) {
            Text(label, style = MaterialTheme.typography.bodyLarge)
            detail?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        if (familyChose) {
            Text(
                stringResource(R.string.payment_for_family_chose),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.primary,
            )
        }
    }
}

/**
 * Buzz once when a decision the teacher made has landed.
 *
 * **On the write's answer, not on the tap.** The tap already has its
 * ripple; what a teacher holding a bKash statement in the other hand
 * cannot otherwise feel is that the server accepted it. So this fires
 * when a write that was in flight (`busy`) ends with no error, and
 * never when an already-decided payment is merely opened.
 *
 * @param state The loaded payment, or null while loading or failed
 */
@Composable
private fun DecisionHaptics(state: ReviewUiState.Loaded?) {
    val haptics = rememberHaptics()
    var wasBusy by remember { mutableStateOf(false) }
    LaunchedEffect(state?.busy, state?.errorKey, state?.card?.status) {
        val busy = state?.busy == true
        // A write that was in flight has finished...
        val finished = wasBusy && !busy
        // ...and finished without an error, on a payment still shown.
        val landed = state?.takeIf { finished && it.errorKey == null }
        when (landed?.card?.status) {
            ReviewStatus.APPROVED -> haptics.confirm()
            ReviewStatus.REJECTED -> haptics.reject()
            ReviewStatus.PENDING, null -> Unit
        }
        wasBusy = busy
    }
}

/**
 * Who it is for, how much, and how it compares.
 *
 * @param card The payment
 */
@Composable
private fun Summary(card: ReviewCard) {
    ShikkhokCard {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(Numerals.freeText(card.displayName), style = MaterialTheme.typography.titleMedium)
                Text(
                    Numerals.freeText(card.batchName),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            // The chip changes with the decision; a crossfade marks the
            // change so it is seen rather than discovered.
            Crossfade(targetState = card.status, animationSpec = tween(Motion.ENTER_MS), label = "status") { status ->
                StatusChip(status)
            }
        }
        Text(Numerals.money(card.totalAmount), style = MoneyLead)
        card.children.forEach { child ->
            Row(
                Modifier
                    .fillMaxWidth()
                    .semantics(mergeDescendants = true) {}
                    .testTag("${TAG_REVIEW_CHILD}_${child.enrollmentId}"),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    stringResource(
                        R.string.verify_child_line,
                        Numerals.freeText(child.displayName),
                        monthYear(child.period),
                    ),
                    style = BodyCompact,
                )
                Text(Numerals.money(child.owed), style = BodyCompact)
            }
        }
        Row(
            Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}.testTag(TAG_REVIEW_OWED_TOGETHER),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(stringResource(R.string.verify_owed_together), style = MaterialTheme.typography.titleSmall)
            Text(Numerals.money(card.owedTogether), style = MaterialTheme.typography.titleSmall)
        }
    }
}

/**
 * The status as a chip, in the family-facing words.
 *
 * @param status Where the review stands
 */
@Composable
private fun StatusChip(status: ReviewStatus) {
    val (state, label) =
        when (status) {
            ReviewStatus.PENDING -> PaymentState.PARTIAL to R.string.verify_decision_pending
            ReviewStatus.APPROVED -> PaymentState.PAID to R.string.verify_decision_approved
            ReviewStatus.REJECTED -> PaymentState.DUE to R.string.verify_decision_rejected
        }
    PaymentStateChip(state, stringResource(label), compact = true)
}

/**
 * The facts to check against a statement: sender, method, reference, dates.
 *
 * @param card The payment
 */
@Composable
private fun Facts(card: ReviewCard) {
    ShikkhokCard {
        Text(
            stringResource(R.string.verify_details),
            style = MaterialTheme.typography.labelLarge,
            modifier = Modifier.asHeading(),
        )
        card.submitterPhone?.let { phone ->
            val shown = Numerals.phone(phone)
            Fact(stringResource(R.string.verify_sent_by)) {
                Text(
                    when (card.submitterKey) {
                        "verify.from.guardian" -> stringResource(R.string.verify_from_guardian, shown)
                        "verify.from.student" -> stringResource(R.string.verify_from_student, shown)
                        else -> shown
                    },
                    style = BodyCompact,
                )
            }
        }
        Fact(stringResource(R.string.verify_method)) { Text(methodLine(card.method), style = BodyCompact) }
        card.transactionId?.let { reference ->
            Fact(stringResource(R.string.verify_transaction_id)) {
                Text(
                    reference,
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Medium,
                    letterSpacing = 1.sp,
                )
            }
        }
        card.fromAccount?.let { account ->
            Fact(stringResource(R.string.verify_paid_from)) { Text(Numerals.freeText(account), style = BodyCompact) }
        }
        Fact(stringResource(R.string.verify_paid_on)) { Text(dayMonthYear(card.paidOn), style = BodyCompact) }
        Fact(stringResource(R.string.verify_submitted)) {
            Text("${dateTimeLabel(card.submittedAt)} · ${ago(card.submittedAt)}", style = BodyCompact)
        }
        card.payerNote?.let { payerNote ->
            Fact(stringResource(R.string.verify_their_note)) {
                Text(Numerals.freeText(payerNote), style = BodyCompact)
            }
        }
    }
}

/**
 * One label-and-value row.
 *
 * @param label The label
 * @param value The value
 */
@Composable
private fun Fact(label: String, value: @Composable () -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.size(width = 104.dp, height = 20.dp),
        )
        Column(Modifier.weight(1f)) { value() }
    }
}

/**
 * Where the money was sent, in a line.
 *
 * @param method The destination snapshot
 * @return The line
 */
@Composable
private fun methodLine(method: ReviewMethod): String {
    val provider = Numerals.freeText(method.provider.orEmpty())
    val number = method.number.orEmpty()
    return when (method.kind) {
        MethodKind.MOBILE -> stringResource(R.string.verify_method_mobile, provider, Numerals.phone(number))
        MethodKind.BANK -> stringResource(R.string.verify_method_bank, provider, number)
        MethodKind.CASH -> stringResource(R.string.verify_method_cash)
        MethodKind.OTHER -> provider
    }
}

/**
 * A decided payment's record: who decided when, and the note they left.
 *
 * @param card The decided payment
 */
@Composable
private fun Decision(card: ReviewCard) {
    val rejected = card.status == ReviewStatus.REJECTED
    ShikkhokCard {
        card.decidedAt?.let { at ->
            Text(
                stringResource(
                    if (rejected) R.string.verify_decided_by_you_rejected else R.string.verify_decided_by_you_approved,
                    dateTimeLabel(at),
                ),
                style = MaterialTheme.typography.titleSmall,
            )
        }
        card.decisionNote?.let { note ->
            Text(
                "“${Numerals.freeText(note)}”",
                style = MaterialTheme.typography.bodyLarge,
                modifier = Modifier.testTag(TAG_REVIEW_DECISION_NOTE),
            )
        }
        if (rejected) {
            Text(
                stringResource(R.string.verify_rejected_help),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}


