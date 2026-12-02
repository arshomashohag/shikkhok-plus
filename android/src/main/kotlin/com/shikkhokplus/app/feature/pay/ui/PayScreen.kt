package com.shikkhokplus.app.feature.pay.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.Banner
import com.shikkhokplus.app.core.designsystem.BannerTone
import com.shikkhokplus.app.core.designsystem.ConfirmationSheet
import com.shikkhokplus.app.core.designsystem.DockedActionBar
import com.shikkhokplus.app.core.designsystem.EmptyState
import com.shikkhokplus.app.core.designsystem.ErrorCard
import com.shikkhokplus.app.core.designsystem.InlineErrorBanner
import com.shikkhokplus.app.core.designsystem.PaymentState
import com.shikkhokplus.app.core.designsystem.PaymentStateChip
import com.shikkhokplus.app.core.designsystem.PrimaryButton
import com.shikkhokplus.app.core.designsystem.ScreenScaffold
import com.shikkhokplus.app.core.designsystem.ShikkhokCard
import com.shikkhokplus.app.core.designsystem.ShikkhokTextField
import com.shikkhokplus.app.core.designsystem.SkeletonList
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.designsystem.asHeading
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.format.dhakaTodayIso
import com.shikkhokplus.app.core.format.displayDate
import com.shikkhokplus.app.core.format.isoDate
import com.shikkhokplus.app.core.format.isoToUtcMillis
import com.shikkhokplus.app.core.model.Money
import com.shikkhokplus.app.core.network.OwedTogetherDto
import com.shikkhokplus.app.core.network.PaymentMethodDto
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.pay.FormProblem
import com.shikkhokplus.app.feature.pay.Missing
import com.shikkhokplus.app.feature.pay.PayChoice
import com.shikkhokplus.app.feature.pay.PayForm
import com.shikkhokplus.app.feature.pay.PayMapper
import com.shikkhokplus.app.feature.pay.PayScope
import com.shikkhokplus.app.feature.pay.PayStep
import com.shikkhokplus.app.feature.pay.PayUiState
import com.shikkhokplus.app.feature.pay.SentOutcome

/** One listed method on the choose step. */
const val TAG_PAY_METHOD: String = "pay_method"

/** The "Cash at the centre" row on the choose step. */
const val TAG_PAY_CASH: String = "pay_cash"

/** One batch in the batch picker. */
const val TAG_PAY_BATCH: String = "pay_batch"

/** One child's checkbox under "Paying for". */
const val TAG_PAY_CHILD: String = "pay_child"

/** The docked action: Continue, "I've sent", "Send for checking", or close. */
const val TAG_PAY_SEND: String = "pay_send"

/** Step 1's Continue. */
const val TAG_PAY_CONTINUE: String = "pay_continue"

/** The transaction ID field. */
const val TAG_PAY_ID: String = "pay_id"

/** The paying-account field. */
const val TAG_PAY_ACCOUNT: String = "pay_account"

/** The amount field. */
const val TAG_PAY_AMOUNT: String = "pay_amount"

/** The date-paid field. */
const val TAG_PAY_DATE: String = "pay_date"

/** The owed line under "Paying for". */
const val TAG_PAY_OWED: String = "pay_owed"

/** A Copy action. */
const val TAG_PAY_COPY: String = "pay_copy"

/** The sent confirmation. */
const val TAG_PAY_SENT: String = "pay_sent"

/** Why the last send failed. */
const val TAG_PAY_FAILED: String = "pay_failed"

/** What still stops "Send for checking". */
const val TAG_PAY_MISSING: String = "pay_missing"

/** Cash's "Already handed it over? Tell your teacher". */
const val TAG_PAY_CASH_TELL: String = "pay_cash_tell"

/** The Sent page's "View payment". */
const val TAG_PAY_VIEW: String = "pay_view"

/** The monthly-fee choice under "What is this payment for?". */
const val TAG_PAY_FOR_MONTHLY: String = "pay_for_monthly"

/**
 * Tag for one exam or other fee under "What is this payment for?".
 *
 * @param extraFeeId The fee
 * @return The tag
 */
fun payForFeeTag(extraFeeId: String): String = "pay_for_fee_$extraFeeId"

/**
 * What the screen's buttons do.
 *
 * @property onClose Leave the flow
 * @property onChoose Open a way of paying straight away
 * @property onBack Back one step
 * @property onBatch Pick another batch
 * @property onToggleChild Add or drop a child
 * @property onChooseFee Say the payment is for one fee, or null for monthly
 * @property onType The form changed
 * @property onSend Send for checking
 * @property onRetry Read again after a failed read
 * @property onPick Mark a way of paying on step 1
 * @property onContinue Step 1's Continue
 * @property onSentMoney Step 2's "I've sent ৳X"
 * @property onTellCash Cash's "Already handed it over? Tell your teacher"
 * @property onDone "Back to fees" after sending, or after the cash steps;
 *   null to use [onClose]
 * @property onViewPayment Open the fee history of a seat the payment
 *   covered; null where there is nowhere to open it
 */
data class PayActions(
    val onClose: () -> Unit = {},
    val onChoose: (PayChoice) -> Unit = {},
    val onBack: () -> Unit = {},
    val onBatch: (String) -> Unit = {},
    val onToggleChild: (String) -> Unit = {},
    val onChooseFee: (String?) -> Unit = {},
    val onType: (PayForm) -> Unit = {},
    val onSend: () -> Unit = {},
    val onRetry: () -> Unit = {},
    val onPick: (PayChoice) -> Unit = {},
    val onContinue: () -> Unit = {},
    val onSentMoney: () -> Unit = {},
    val onTellCash: () -> Unit = {},
    val onDone: (() -> Unit)? = null,
    val onViewPayment: ((String) -> Unit)? = null,
)

/**
 * S3 · Pay, for a student and for a guardian [v2]: three steps with the
 * action docked at the bottom.
 *
 * 1. **How will you pay**: who and what it is for, what the server says
 *    is owed, and the teacher's methods or cash.
 * 2. **Send the money** (mobile money): the number and the amount, each
 *    with a 48dp Copy. A bank shows its details with step 3; cash says
 *    to hand it to the teacher, with a way to say it was handed over.
 * 3. **Tell your teacher**: the reference, the amount and the date.
 *    "Send for checking" lists exactly what is still missing.
 *
 * Then **Sent** says what happens next. Leaving with typed input asks
 * "Discard what you typed?" first. Every amount is the server's or the
 * payer's; nothing is summed here [TC-9]. A payment is never queued
 * [D-9]: a failed send keeps the form and says so.
 *
 * @param state What to render
 * @param actions What the buttons do
 * @param todayIso Bangladesh's today; the date picker offers nothing later
 * @param typed Whether leaving now would lose typed input; asks first
 */
@Composable
fun PayScreen(
    state: PayUiState,
    actions: PayActions,
    todayIso: String = dhakaTodayIso(),
    typed: Boolean = typedIn(state),
) {
    var asking by remember { mutableStateOf(false) }
    val back = backFor(state, actions) { if (typed) asking = true else actions.onClose() }
    BackHandler(onBack = back)
    val (title, subtitle) = titles(state)
    ScreenScaffold(
        title = title,
        subtitle = subtitle,
        onBack = back,
        bottomBar = { BottomAction(state, actions) },
    ) {
        PayBody(state, actions, todayIso)
    }
    if (asking) DiscardSheet(onLeave = { asking = false; actions.onClose() }, onStay = { asking = false })
}

/**
 * Whether leaving now would lose what was typed, read from the form.
 *
 * @param state What is shown
 * @return Whether there is typed input
 */
private fun typedIn(state: PayUiState): Boolean =
    state is PayUiState.Filling && PayMapper.hasTyped(state.form, state.suggestedAmount)

/**
 * What Back does: a step back inside a way of paying, "Back to fees"
 * once sent, otherwise leaving the flow (asking first when typed).
 *
 * @param state What is shown
 * @param actions What the buttons do
 * @param leave Leaves the flow
 * @return The back action
 */
private fun backFor(state: PayUiState, actions: PayActions, leave: () -> Unit): () -> Unit =
    when (state) {
        is PayUiState.Filling -> actions.onBack
        is PayUiState.Sent -> actions.onDone ?: actions.onClose
        else -> leave
    }

/** "Discard what you typed?", before leaving with typed input. */
@Composable
private fun DiscardSheet(onLeave: () -> Unit, onStay: () -> Unit) {
    ConfirmationSheet(
        title = stringResource(R.string.fam_pay_discard_title),
        consequence = stringResource(R.string.fam_pay_discard_body),
        confirmLabel = stringResource(R.string.fam_pay_discard_confirm),
        onConfirm = onLeave,
        onDismiss = onStay,
        destructive = true,
        dismissLabel = stringResource(R.string.fam_pay_keep_editing),
    )
}

/** The step's body, under the step bar. */
@Composable
private fun ColumnScope.PayBody(state: PayUiState, actions: PayActions, todayIso: String) {
        if (state is PayUiState.Methods || state is PayUiState.Filling) Steps(state)
        when (state) {
            PayUiState.Loading -> SkeletonList(rows = 3)
            PayUiState.NoSeats ->
                EmptyState(
                    title = stringResource(R.string.pay_nothing_title),
                    body = stringResource(R.string.pay_nothing_body),
                )
            is PayUiState.Failed ->
                ErrorCard(
                    title = stringResource(MessageKeys.resolve(state.messageKey)),
                    body = null,
                    retryLabel = if (state.retryable) stringResource(R.string.dues_retry) else null,
                    onRetry = if (state.retryable) actions.onRetry else null,
                )
            is PayUiState.Methods -> MethodStep(state, actions)
            is PayUiState.Filling ->
                when (state.step) {
                    PayStep.SEND -> SendStep(state)
                    PayStep.CASH -> CashStep(state, actions)
                    PayStep.TELL -> TellStep(state, actions, todayIso)
                }
            is PayUiState.Sent -> Sent(state)
        }
}

@Composable
private fun titles(state: PayUiState): Pair<String, String?> =
    when (state) {
        is PayUiState.Sent ->
            stringResource(
                if (state.outcome == SentOutcome.PENDING) R.string.pay_sent_title else R.string.pay_recorded_title,
            ) to null
        is PayUiState.Methods -> {
            val owed = state.owed?.owedTogether?.takeIf { it.amount.signum() > 0 }
            (
                owed?.let { stringResource(R.string.guardian_pay_amount, Numerals.money(it)) }
                    ?: stringResource(R.string.pay_title)
            ) to stringResource(R.string.fam_pay_step_method)
        }
        is PayUiState.Filling -> fillingTitles(state)
        else -> stringResource(R.string.pay_title) to null
    }

@Composable
private fun fillingTitles(state: PayUiState.Filling): Pair<String, String?> {
    val shown = PayMapper.shownAmount(state.form.amount, state.owed?.owedTogether)?.let(Numerals::money)
    return when (val choice = state.choice) {
        PayChoice.Cash ->
            (shown?.let { stringResource(R.string.fam_pay_title_cash, it) } ?: stringResource(R.string.pay_cash)) to
                payingFor(state.scope)
        is PayChoice.Method ->
            if (choice.method.kind == "bank") {
                (
                    shown?.let { stringResource(R.string.fam_pay_title_bank, it) }
                        ?: stringResource(R.string.pay_bank_title)
                ) to
                    stringResource(R.string.fam_pay_step_bank)
            } else {
                val provider = choice.method.provider.orEmpty()
                (
                    shown?.let { stringResource(R.string.fam_pay_title_mobile, it, provider) }
                        ?: stringResource(R.string.pay_mobile_title, provider)
                ) to
                    stringResource(
                        if (state.step == PayStep.SEND) R.string.fam_pay_step_send else R.string.fam_pay_step_tell,
                    )
            }
    }
}

/** Three bars, the current one filled; the subtitle says the step in words. */
@Composable
private fun Steps(state: PayUiState) {
    val filling = state as? PayUiState.Filling
    val combined = filling != null && PayMapper.firstStep(filling.choice) != PayStep.SEND
    val at =
        when {
            filling == null -> 1
            filling.step == PayStep.SEND -> 2
            else -> 3
        }
    Row(
        Modifier.fillMaxWidth().clearAndSetSemantics {},
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        for (n in 1..3) {
            val on = n <= at || (combined && n == 2)
            Box(
                Modifier
                    .weight(1f)
                    .height(4.dp)
                    .background(
                        if (on) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh,
                        RoundedCornerShape(2.dp),
                    ),
            )
        }
    }
}

@Composable
private fun BottomAction(state: PayUiState, actions: PayActions) {
    when (state) {
        is PayUiState.Methods -> {
            val ready = state.picked != null && !state.owedLoading
            DockedActionBar(
                above =
                    dockNote(
                        when {
                            state.picked == null -> stringResource(R.string.fam_pay_pick_method)
                            state.owedLoading -> stringResource(R.string.fam_pay_waiting_owed)
                            else -> null
                        },
                    ),
            ) {
                PrimaryButton(
                    text = stringResource(R.string.fam_pay_continue),
                    onClick = actions.onContinue,
                    enabled = ready,
                    modifier = Modifier.fillMaxWidth().testTag(TAG_PAY_CONTINUE),
                )
            }
        }
        is PayUiState.Filling -> FillingAction(state, actions)
        is PayUiState.Sent ->
            DockedActionBar {
                Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(Spacing.tight)) {
                    val seat = state.payment.claims.firstOrNull()?.enrollmentId
                    val view = actions.onViewPayment
                    if (view != null && seat != null) {
                        PrimaryButton(
                            text = stringResource(R.string.fam_pay_view_payment),
                            onClick = { view(seat) },
                            modifier = Modifier.fillMaxWidth().testTag(TAG_PAY_VIEW),
                        )
                    }
                    TextAction(
                        stringResource(R.string.fam_pay_back_to_fees),
                        actions.onDone ?: actions.onClose,
                        Modifier.fillMaxWidth().testTag(TAG_PAY_SEND),
                    )
                }
            }
        else -> Unit
    }
}

@Composable
private fun FillingAction(state: PayUiState.Filling, actions: PayActions) {
    when (state.step) {
        PayStep.SEND -> {
            val shown = PayMapper.shownAmount(state.form.amount, state.owed?.owedTogether)
            DockedActionBar {
                PrimaryButton(
                    text =
                        shown?.let { stringResource(R.string.fam_pay_i_sent, Numerals.money(it)) }
                            ?: stringResource(R.string.fam_pay_i_sent_any),
                    onClick = actions.onSentMoney,
                    modifier = Modifier.fillMaxWidth().testTag(TAG_PAY_SEND),
                )
            }
        }
        PayStep.CASH ->
            DockedActionBar {
                Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(Spacing.tight)) {
                    PrimaryButton(
                        text = stringResource(R.string.fam_pay_cash_ok),
                        onClick = actions.onDone ?: actions.onClose,
                        modifier = Modifier.fillMaxWidth().testTag(TAG_PAY_SEND),
                    )
                    TextAction(stringResource(R.string.fam_pay_other_way), actions.onBack, Modifier.fillMaxWidth())
                }
            }
        PayStep.TELL -> {
            val ready = !state.sending && PayMapper.requestOf(state).first != null
            val missing = PayMapper.missing(state)
            DockedActionBar(
                above = missingNote(missing.takeIf { !ready && !state.sending && it.isNotEmpty() }, state),
            ) {
                PrimaryButton(
                    text = stringResource(if (state.sending) R.string.pay_sending else R.string.pay_send),
                    onClick = actions.onSend,
                    enabled = ready,
                    modifier = Modifier.fillMaxWidth().testTag(TAG_PAY_SEND),
                )
            }
        }
    }
}

/**
 * The line over a docked action saying why it waits, or null for none.
 *
 * @param text The line, or null
 * @return The slot's content, or null
 */
private fun dockNote(text: String?): (@Composable ColumnScope.() -> Unit)? = text?.let { line -> { DockNote(line) } }

/**
 * What still stops "Send for checking", over the button, or null.
 *
 * @param missing The missing pieces, or null when nothing is listed
 * @param state The form
 * @return The slot's content, or null
 */
private fun missingNote(missing: List<Missing>?, state: PayUiState.Filling): (@Composable ColumnScope.() -> Unit)? =
    missing?.let { items -> { MissingList(items, state) } }

@Composable
private fun DockNote(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
private fun MissingList(missing: List<Missing>, state: PayUiState.Filling) {
    val provider = (state.choice as? PayChoice.Method)?.method?.provider.orEmpty()
    val lines =
        missing.map { item ->
            when (item) {
                Missing.SEATS -> stringResource(R.string.fam_pay_missing_seats)
                Missing.TRANSACTION_ID -> stringResource(R.string.fam_pay_missing_txn, provider)
                Missing.FROM_ACCOUNT -> stringResource(R.string.fam_pay_missing_account)
                Missing.AMOUNT -> stringResource(R.string.fam_pay_missing_amount)
                Missing.PAID_ON -> stringResource(R.string.fam_pay_missing_date)
            }
        }
    val lead = stringResource(R.string.fam_pay_missing_lead)
    Column(
        Modifier
            .fillMaxWidth()
            .testTag(TAG_PAY_MISSING)
            .semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
    ) {
        Text(lead, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        lines.forEach { line ->
            Text(
                "• $line",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

// ------------------------------------------------------------- step 1

@Composable
private fun ColumnScope.MethodStep(state: PayUiState.Methods, actions: PayActions) {
    PayingFor(state.scope, state.owed, state.owedLoading, state.owedFailed, actions, editable = true)
    PurposeField(state.feeOptions, state.forFee, enabled = true, actions)
    val scope = state.scope
    val teacher = scope.teacherName?.let(Numerals::freeText)
    Text(
        stringResource(R.string.pay_choose_heading),
        style = MaterialTheme.typography.titleLarge,
        modifier = Modifier.asHeading(),
    )
    Text(
        teacher?.let { stringResource(R.string.pay_choose_sub, it) } ?: stringResource(R.string.pay_choose_sub_unnamed),
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
    val mobile = scope.methods.filter { it.kind == "mobile" }
    val bank = scope.methods.filter { it.kind == "bank" }
    Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(Spacing.tight)) {
        if (mobile.isNotEmpty()) GroupLabel(stringResource(R.string.pay_group_mobile))
        mobile.forEach { method ->
            val choice = PayChoice.Method(method)
            MethodRow(
                title = method.provider.orEmpty(),
                detail = stringResource(R.string.fam_pay_mobile_hint),
                selected = state.picked == choice,
                tag = TAG_PAY_METHOD,
            ) { actions.onPick(choice) }
        }
        GroupLabel(stringResource(R.string.fam_pay_group_other))
        bank.forEach { method ->
            val choice = PayChoice.Method(method)
            MethodRow(
                title = stringResource(R.string.fam_pay_bank_option),
                detail = listOfNotNull(method.provider, method.branchName).joinToString(" · "),
                selected = state.picked == choice,
                tag = TAG_PAY_METHOD,
            ) { actions.onPick(choice) }
        }
        MethodRow(
            title = stringResource(R.string.fam_pay_cash_option),
            detail = stringResource(R.string.fam_pay_cash_option_hint),
            selected = state.picked == PayChoice.Cash,
            tag = TAG_PAY_CASH,
        ) { actions.onPick(PayChoice.Cash) }
    }
    if (scope.methods.isEmpty()) {
        Banner(
            title = stringResource(R.string.fam_pay_no_methods_title),
            body =
                stringResource(
                    R.string.fam_pay_no_methods_body,
                    teacher ?: stringResource(R.string.pay_teacher_fallback_in_sentence),
                ),
            tone = BannerTone.NEUTRAL,
        )
    }
}

@Composable
private fun MethodRow(title: String, detail: String, selected: Boolean, tag: String, onClick: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 64.dp)
            .background(if (selected) colors.secondaryContainer else colors.surface, RoundedCornerShape(10.dp))
            .border(
                if (selected) 2.dp else 1.5.dp,
                if (selected) colors.primary else colors.outlineVariant,
                RoundedCornerShape(10.dp),
            )
            .selectable(selected = selected, role = Role.RadioButton, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = Spacing.tight)
            .testTag(tag),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(Spacing.tight),
    ) {
        RadioButton(selected = selected, onClick = null)
        Column(Modifier.weight(1f)) {
            Text(
                Numerals.freeText(title),
                style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold),
            )
            if (detail.isNotEmpty()) {
                Text(
                    Numerals.freeText(detail),
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
private fun GroupLabel(text: String) {
    Text(
        text.uppercase(),
        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(top = Spacing.tight).asHeading(),
    )
}

/**
 * "Paying for": the batch (with its picker), the children (each a
 * checkbox when there are several) and the server's owed line.
 */
@Composable
private fun PayingFor(
    scope: PayScope,
    owed: OwedTogetherDto?,
    loading: Boolean,
    failed: Boolean,
    actions: PayActions,
    editable: Boolean,
) {
    ShikkhokCard {
        Label(stringResource(R.string.fam_pay_paying_for))
        if (editable) {
            BatchPicker(scope, actions)
            ForField(scope, actions)
        } else {
            Text(payingFor(scope), style = MaterialTheme.typography.bodyLarge)
        }
        when {
            owed != null -> OwedLine(owed)
            loading ->
                Text(
                    stringResource(R.string.fam_pay_checking_owed),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            failed ->
                Text(
                    stringResource(R.string.fam_pay_owed_failed),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
        }
    }
}

@Composable
private fun OwedLine(owed: OwedTogetherDto) {
    val names = joined(owed.children.map { Numerals.freeText(it.displayName) })
    Text(
        if (owed.owedTogether.amount.signum() > 0) {
            stringResource(R.string.pay_owed_for, names, Numerals.money(owed.owedTogether))
        } else {
            stringResource(R.string.pay_owed_nothing, names)
        },
        style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
        modifier = Modifier.testTag(TAG_PAY_OWED),
    )
}

@Composable
private fun payingFor(scope: PayScope): String {
    val names =
        scope.batch.seats
            .filter { it.enrollmentId in scope.selected }
            .mapNotNull { it.childName?.let(Numerals::freeText) }
    return listOfNotNull(names.takeIf { it.isNotEmpty() }?.let { joined(it) }, Numerals.freeText(scope.batch.name))
        .joinToString(" · ")
}

@Composable
private fun BatchPicker(scope: PayScope, actions: PayActions) {
    if (scope.batches.size == 1) {
        Text(Numerals.freeText(scope.batch.name), style = MaterialTheme.typography.bodyLarge)
        return
    }
    Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        scope.batches.forEach { batch ->
            val selected = batch.key == scope.batch.key
            Surface(
                shape = RoundedCornerShape(10.dp),
                color =
                    if (selected) {
                        MaterialTheme.colorScheme.secondaryContainer
                    } else {
                        MaterialTheme.colorScheme.surface
                    },
                border =
                    BorderStroke(
                        if (selected) 2.dp else 1.5.dp,
                        if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant,
                    ),
                modifier =
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .selectable(selected = selected, role = Role.RadioButton) { actions.onBatch(batch.key) }
                        .testTag(TAG_PAY_BATCH),
            ) {
                Row(
                    Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(Numerals.freeText(batch.name), style = MaterialTheme.typography.titleSmall)
                }
            }
        }
    }
}

@Composable
private fun ForField(scope: PayScope, actions: PayActions) {
    val seats = scope.batch.seats
    if (seats.size == 1) {
        Text(
            seats.single().childName?.let { Numerals.freeText(it) } ?: stringResource(R.string.pay_for_self),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        return
    }
    seats.forEach { seat ->
        val checked = seat.enrollmentId in scope.selected
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp)
                .selectable(selected = checked, role = Role.Checkbox) { actions.onToggleChild(seat.enrollmentId) }
                .testTag(TAG_PAY_CHILD),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Checkbox(checked = checked, onCheckedChange = null)
            Text(Numerals.freeText(seat.childName.orEmpty()), style = MaterialTheme.typography.bodyLarge)
        }
    }
}

/**
 * "What is this payment for?": the monthly fee or one exam or other fee,
 * asked only when the server lists a fee it could be for.
 */
@Composable
private fun PurposeField(
    options: List<com.shikkhokplus.app.core.network.ExtraFeeRefDto>,
    forFee: String?,
    enabled: Boolean,
    actions: PayActions,
) {
    if (options.isEmpty()) return
    ShikkhokCard {
        Label(stringResource(R.string.pay_for_question))
        Column(Modifier.selectableGroup()) {
            PurposeRow(
                label = stringResource(R.string.payment_for_monthly),
                selected = forFee == null,
                enabled = enabled,
                tag = TAG_PAY_FOR_MONTHLY,
            ) { actions.onChooseFee(null) }
            options.forEach { fee ->
                PurposeRow(
                    label = Numerals.freeText(fee.label),
                    selected = forFee == fee.extraFeeId,
                    enabled = enabled,
                    tag = payForFeeTag(fee.extraFeeId),
                ) { actions.onChooseFee(fee.extraFeeId) }
            }
        }
    }
}

@Composable
private fun PurposeRow(
    label: String,
    selected: Boolean,
    enabled: Boolean,
    tag: String,
    onSelect: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .selectable(selected = selected, enabled = enabled, role = Role.RadioButton, onClick = onSelect)
            .testTag(tag),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        RadioButton(selected = selected, onClick = null, enabled = enabled)
        Text(label, style = MaterialTheme.typography.bodyLarge)
    }
}

// ------------------------------------------------------------- step 2

@Composable
private fun ColumnScope.SendStep(state: PayUiState.Filling) {
    val method = (state.choice as PayChoice.Method).method
    val provider = method.provider.orEmpty()
    val amount = PayMapper.shownAmount(state.form.amount, state.owed?.owedTogether)
    val number = method.mobileNumber.orEmpty()
    Text(
        stringResource(R.string.fam_pay_send_heading, provider),
        style = MaterialTheme.typography.titleLarge,
        modifier = Modifier.asHeading(),
    )
    ShikkhokCard {
        Label(stringResource(R.string.fam_pay_where_to_send))
        CopyRow(
            label = provider,
            value = Numerals.phone(number),
            copy = number,
            copyLabel = stringResource(R.string.fam_pay_copy_number, Numerals.phone(number)),
        )
        amount?.let {
            val plain = PayMapper.copyText(it)
            CopyRow(
                label = stringResource(R.string.pay_amount),
                value = Numerals.money(it),
                copy = plain,
                copyLabel = stringResource(R.string.fam_pay_copy_amount, plain),
            )
        }
        method.note?.takeIf { it.isNotBlank() }?.let {
            Text(Numerals.freeText(it), style = MaterialTheme.typography.bodyMedium)
        }
    }
    ShikkhokCard {
        Text(
            stringResource(R.string.fam_pay_how_heading),
            style = MaterialTheme.typography.titleMedium,
            modifier = Modifier.asHeading(),
        )
        Numbered(1, stringResource(R.string.fam_pay_how_1, provider))
        Numbered(
            2,
            amount?.let { stringResource(R.string.fam_pay_how_2, Numerals.money(it)) }
                ?: stringResource(R.string.fam_pay_how_2_any),
        )
        Numbered(3, stringResource(R.string.fam_pay_how_3))
    }
    Banner(title = stringResource(R.string.fam_pay_nothing_sent_here, provider), tone = BannerTone.INFO)
}

/**
 * A value to copy into another app, with a 48dp Copy that names what it
 * copies to TalkBack and says, politely, once it has.
 */
@Composable
private fun CopyRow(label: String, value: String, copy: String, copyLabel: String) {
    val clipboard = LocalClipboardManager.current
    var copied by remember(copy) { mutableStateOf(false) }
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(label, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(value, style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold))
            if (copied) {
                Text(
                    stringResource(R.string.fam_pay_copied),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
        }
        TextButton(
            onClick = {
                clipboard.setText(AnnotatedString(copy))
                copied = true
            },
            modifier =
                Modifier
                    .minimumInteractiveComponentSize()
                    .heightIn(min = 48.dp)
                    .testTag(TAG_PAY_COPY)
                    .semantics { contentDescription = copyLabel },
        ) { Text(stringResource(R.string.pay_copy)) }
    }
}

@Composable
private fun Numbered(n: Int, text: String) {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Top) {
        Box(
            Modifier
                .size(24.dp)
                .background(MaterialTheme.colorScheme.primaryContainer, CircleShape)
                .clearAndSetSemantics {},
            contentAlignment = Alignment.Center,
        ) {
            Text(
                Numerals.count(n),
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onPrimaryContainer,
            )
        }
        Text(text, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
    }
}

// ------------------------------------------------------------- cash

@Composable
private fun ColumnScope.CashStep(state: PayUiState.Filling, actions: PayActions) {
    // Mid-sentence in both lines below ("Bring ৳1,500 to your teacher.").
    val teacher =
        state.scope.teacherName?.let(Numerals::freeText) ?: stringResource(R.string.pay_teacher_fallback_in_sentence)
    val amount = PayMapper.shownAmount(state.form.amount, state.owed?.owedTogether)
    ShikkhokCard {
        Text(
            stringResource(R.string.fam_pay_cash_heading),
            style = MaterialTheme.typography.titleLarge,
            modifier = Modifier.asHeading(),
        )
        Text(stringResource(R.string.fam_pay_cash_body), style = MaterialTheme.typography.bodyMedium)
        Numbered(
            1,
            amount?.let { stringResource(R.string.fam_pay_cash_1, Numerals.money(it), teacher) }
                ?: stringResource(R.string.fam_pay_cash_1_any, teacher),
        )
        Numbered(2, stringResource(R.string.fam_pay_cash_2))
        Numbered(3, stringResource(R.string.fam_pay_cash_3))
    }
    Banner(title = stringResource(R.string.fam_pay_cash_until), tone = BannerTone.INFO)
    // The existing capability: say the cash was already handed over, for
    // the teacher to confirm.
    TextAction(
        stringResource(R.string.fam_pay_cash_tell),
        actions.onTellCash,
        Modifier.fillMaxWidth().testTag(TAG_PAY_CASH_TELL),
    )
}

// ------------------------------------------------------------- step 3

@Composable
private fun ColumnScope.TellStep(state: PayUiState.Filling, actions: PayActions, todayIso: String) {
    val form = state.form
    val choice = state.choice
    val method = (choice as? PayChoice.Method)?.method
    val kind = method?.kind
    val teacher = state.scope.teacherName?.let(Numerals::freeText) ?: stringResource(R.string.pay_teacher_fallback)
    val provider = method?.provider.orEmpty()
    if (kind == "bank") BankDetails(method, PayMapper.shownAmount(form.amount, state.owed?.owedTogether))
    PayingFor(state.scope, state.owed, loading = state.owed == null, failed = false, actions, editable = false)
    Text(
        stringResource(R.string.fam_pay_tell_heading),
        style = MaterialTheme.typography.titleLarge,
        modifier = Modifier.asHeading(),
    )
    Text(
        when (kind) {
            "mobile" -> stringResource(R.string.fam_pay_tell_mobile, provider, teacher)
            "bank" -> stringResource(R.string.fam_pay_tell_bank, teacher)
            else -> stringResource(R.string.pay_cash_help)
        },
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
    state.failedKey?.let { key ->
        val offline = key == PayMapper.OFFLINE_KEY
        InlineErrorBanner(
            title = stringResource(if (offline) R.string.pay_offline_title else MessageKeys.resolve(key)),
            body = if (offline) stringResource(R.string.pay_offline_body) else null,
            onRetry = actions.onSend.takeIf { PayMapper.requestOf(state).first != null },
            modifier = Modifier.testTag(TAG_PAY_FAILED),
        )
    }
    if (kind == "mobile") {
        ShikkhokTextField(
            value = form.transactionId,
            onValueChange = { actions.onType(form.copy(transactionId = it.uppercase())) },
            label = stringResource(R.string.pay_txn_label),
            help = stringResource(R.string.fam_pay_txn_help, provider),
            error =
                state.problem?.takeIf { it == FormProblem.TRANSACTION_ID_SHORT }?.let {
                    stringResource(R.string.pay_txn_short, provider)
                },
            modifier = Modifier.fillMaxWidth().testTag(TAG_PAY_ID),
            enabled = !state.sending,
        )
    }
    if (kind == "bank") {
        ShikkhokTextField(
            value = form.fromAccount,
            onValueChange = { actions.onType(form.copy(fromAccount = it)) },
            label = stringResource(R.string.fam_pay_sent_from),
            help = stringResource(R.string.fam_pay_sent_from_help),
            modifier = Modifier.fillMaxWidth().testTag(TAG_PAY_ACCOUNT),
            enabled = !state.sending,
        )
    }
    ShikkhokTextField(
        value = form.amount,
        onValueChange = { actions.onType(form.copy(amount = it)) },
        label = stringResource(if (choice is PayChoice.Cash) R.string.pay_amount else R.string.fam_pay_amount_sent),
        prefix = "৳",
        keyboardType = KeyboardType.Decimal,
        modifier = Modifier.fillMaxWidth().testTag(TAG_PAY_AMOUNT),
        enabled = !state.sending,
    )
    DateField(form.paidOn, todayIso, !state.sending) { actions.onType(form.copy(paidOn = it)) }
    ShikkhokTextField(
        value = form.note,
        onValueChange = { actions.onType(form.copy(note = it)) },
        label = stringResource(R.string.pay_note),
        help = if (kind == "bank") stringResource(R.string.fam_pay_bank_note_help) else null,
        modifier = Modifier.fillMaxWidth(),
        enabled = !state.sending,
        singleLine = false,
    )
}

@Composable
private fun BankDetails(method: PaymentMethodDto, amount: Money?) {
    val number = method.accountNumber.orEmpty()
    ShikkhokCard {
        Text(
            stringResource(R.string.fam_pay_bank_heading),
            style = MaterialTheme.typography.titleMedium,
            modifier = Modifier.asHeading(),
        )
        DetailRow(stringResource(R.string.pay_bank_name), method.provider)
        DetailRow(stringResource(R.string.pay_branch), method.branchName)
        DetailRow(stringResource(R.string.pay_account_name), method.accountName)
        if (number.isNotEmpty()) {
            CopyRow(
                label = stringResource(R.string.pay_account_no),
                value = number,
                copy = number,
                copyLabel = stringResource(R.string.fam_pay_copy_account, number),
            )
        }
        amount?.let {
            val plain = PayMapper.copyText(it)
            CopyRow(
                label = stringResource(R.string.pay_amount),
                value = Numerals.money(it),
                copy = plain,
                copyLabel = stringResource(R.string.fam_pay_copy_amount, plain),
            )
        }
        method.note?.takeIf { it.isNotBlank() }?.let {
            Text(Numerals.freeText(it), style = MaterialTheme.typography.bodyMedium)
        }
    }
}

@Composable
private fun joined(names: List<String>): String =
    when (names.size) {
        0 -> ""
        1 -> names.single()
        else -> names.dropLast(1).joinToString(", ") + " " + stringResource(R.string.pay_and) + " " + names.last()
    }

@Composable
private fun DetailRow(label: String, value: String?) {
    if (value.isNullOrBlank()) return
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(
            Numerals.freeText(value),
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DateField(paidOn: String, todayIso: String, enabled: Boolean, onPick: (String) -> Unit) {
    var picking by remember { mutableStateOf(false) }
    val latest = isoToUtcMillis(todayIso) ?: Long.MAX_VALUE
    Label(stringResource(R.string.pay_date))
    Surface(
        shape = RoundedCornerShape(8.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.5.dp, MaterialTheme.colorScheme.outline),
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp)
                .clickable(enabled = enabled, role = Role.Button) { picking = true }
                .testTag(TAG_PAY_DATE),
    ) {
        Row(Modifier.padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(isoToUtcMillis(paidOn)?.let(::displayDate) ?: paidOn, style = MaterialTheme.typography.bodyLarge)
        }
    }
    if (picking) {
        val picker =
            rememberDatePickerState(
                initialSelectedDateMillis = isoToUtcMillis(paidOn),
                selectableDates =
                    object : SelectableDates {
                        override fun isSelectableDate(utcTimeMillis: Long): Boolean = utcTimeMillis <= latest
                    },
            )
        DatePickerDialog(
            onDismissRequest = { picking = false },
            confirmButton = {
                TextButton(
                    onClick = {
                        picker.selectedDateMillis?.let { onPick(isoDate(it)) }
                        picking = false
                    },
                ) { Text(stringResource(R.string.action_ok)) }
            },
            dismissButton = {
                TextButton(onClick = { picking = false }) {
                    Text(stringResource(R.string.action_cancel))
                }
            },
        ) { DatePicker(state = picker) }
    }
}

// ------------------------------------------------------------- sent

@Composable
private fun ColumnScope.Sent(state: PayUiState.Sent) {
    val teacher = state.teacherName?.let { Numerals.freeText(it) } ?: stringResource(R.string.pay_teacher_fallback)
    // "…and your teacher has approved it": the same fallback, inside a sentence.
    val teacherInSentence =
        state.teacherName?.let { Numerals.freeText(it) } ?: stringResource(R.string.pay_teacher_fallback_in_sentence)
    val amount = Numerals.money(state.payment.totalAmount)
    val body = sentBody(state, teacher, teacherInSentence, amount)
    ShikkhokCard(
        modifier = Modifier.testTag(TAG_PAY_SENT).semantics { liveRegion = LiveRegionMode.Polite },
    ) {
        when (state.outcome) {
            SentOutcome.PENDING -> PaymentStateChip(PaymentState.VERIFYING, stringResource(R.string.pay_pending))
            SentOutcome.APPROVED -> PaymentStateChip(PaymentState.PAID, stringResource(R.string.inbox_outcome_approved))
            // No chip state means "refused"; the status row below says it.
            SentOutcome.REJECTED -> Unit
        }
        Text(
            stringResource(
                if (state.outcome == SentOutcome.PENDING) {
                    R.string.fam_pay_sent_heading
                } else {
                    R.string.pay_recorded_title
                },
            ),
            style = MaterialTheme.typography.titleLarge,
            modifier = Modifier.asHeading(),
        )
        Text(body, style = MaterialTheme.typography.bodyLarge)
        SummaryRow(
            stringResource(R.string.pay_for),
            stringResource(
                R.string.pay_for_line,
                joined(state.payment.claims.map { Numerals.freeText(it.displayName) }.distinct()),
                Numerals.freeText(state.batchName),
            ),
        )
        SummaryRow(stringResource(R.string.pay_amount_row), amount)
        SummaryRow(
            stringResource(R.string.pay_paid_on_row),
            isoToUtcMillis(state.payment.paidOn)?.let(::displayDate) ?: state.payment.paidOn,
        )
        // The transaction ID the teacher will match against their SMS (S3).
        state.reference?.let { SummaryRow(stringResource(R.string.verify_transaction_id), Numerals.transactionId(it)) }
        SummaryRow(stringResource(R.string.pay_status_row), stringResource(statusOf(state.outcome)))
    }
    if (state.outcome == SentOutcome.PENDING) {
        ShikkhokCard {
            Text(
                stringResource(R.string.fam_pay_next_heading),
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.asHeading(),
            )
            NextStep(
                1,
                stringResource(R.string.fam_pay_next_1),
                isoToUtcMillis(state.payment.paidOn)?.let(::displayDate),
            )
            // **Says what the fee shows meanwhile** (S3), so a family who
            // sees "Verifying" does not think the payment went missing.
            NextStep(2, stringResource(R.string.fam_pay_next_2, teacher), stringResource(R.string.pay_until_verified))
            NextStep(3, stringResource(R.string.fam_pay_next_3), stringResource(R.string.fam_pay_next_3_sub))
        }
        Banner(title = stringResource(R.string.fam_pay_dont_resend, amount), tone = BannerTone.NEUTRAL)
    }
}

@Composable
private fun NextStep(n: Int, title: String, sub: String?) {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Top) {
        Box(
            Modifier
                .size(24.dp)
                .background(
                    if (n == 1) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh,
                    CircleShape,
                )
                .clearAndSetSemantics {},
            contentAlignment = Alignment.Center,
        ) {
            Text(
                Numerals.count(n),
                style = MaterialTheme.typography.labelMedium,
                color = if (n == 1) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold))
            sub?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

/**
 * What the sent page says happened.
 *
 * A resend the teacher already decided says so, rather than "will
 * check": the server answers a replay with the original submission and
 * its stored status.
 *
 * Two forms of the teacher's name because the fallback has two: "Your
 * teacher will check…" opens a sentence, "…and your teacher has approved
 * it" does not. Bangla has no case, so both read the same there.
 */
@Composable
private fun sentBody(state: PayUiState.Sent, teacher: String, teacherInSentence: String, amount: String): String =
    when (state.outcome) {
        SentOutcome.APPROVED -> stringResource(R.string.pay_recorded_body_approved, amount, teacherInSentence)
        SentOutcome.REJECTED -> stringResource(R.string.pay_recorded_body_rejected, amount, teacherInSentence)
        SentOutcome.PENDING ->
            when (val choice = state.choice) {
                PayChoice.Cash -> stringResource(R.string.pay_sent_body_cash, teacher, amount)
                is PayChoice.Method ->
                    if (choice.method.kind == "bank") {
                        stringResource(R.string.pay_sent_body_bank, teacher, amount, state.reference.orEmpty())
                    } else {
                        stringResource(
                            R.string.pay_sent_body_mobile,
                            teacher,
                            amount,
                            choice.method.provider.orEmpty(),
                            state.reference.orEmpty(),
                        )
                    }
            }
    }

/**
 * The status row's text for where the server's record stands.
 *
 * @param outcome The server's status, as read
 * @return A string resource
 */
private fun statusOf(outcome: SentOutcome): Int =
    when (outcome) {
        SentOutcome.PENDING -> R.string.pay_pending
        SentOutcome.APPROVED -> R.string.inbox_outcome_approved
        SentOutcome.REJECTED -> R.string.inbox_outcome_rejected
    }

@Composable
private fun SummaryRow(label: String, value: String) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold))
    }
}

@Composable
private fun Label(text: String) {
    Text(text, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold))
}
