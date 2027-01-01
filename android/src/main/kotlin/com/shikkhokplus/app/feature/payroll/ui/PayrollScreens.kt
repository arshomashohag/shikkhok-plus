package com.shikkhokplus.app.feature.payroll.ui

import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import com.shikkhokplus.app.core.designsystem.ConfirmationSheet
import com.shikkhokplus.app.core.designsystem.DockedActionBar
import com.shikkhokplus.app.core.designsystem.FilterChipRow
import com.shikkhokplus.app.core.designsystem.InlineErrorBanner
import com.shikkhokplus.app.core.designsystem.ShikkhokBottomSheet
import com.shikkhokplus.app.core.designsystem.ShikkhokFilterChip
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.asHeading
import com.shikkhokplus.app.core.format.dhakaTodayIso
import com.shikkhokplus.app.core.format.monthYear
import com.shikkhokplus.app.feature.fees.ui.MoneyDateField
import com.shikkhokplus.app.feature.payroll.BulkApproval
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.BadgeTone
import com.shikkhokplus.app.core.designsystem.Banner
import com.shikkhokplus.app.core.designsystem.EmptyState
import com.shikkhokplus.app.core.designsystem.ErrorCard
import com.shikkhokplus.app.core.designsystem.PrimaryButton
import com.shikkhokplus.app.core.designsystem.ScreenScaffold
import com.shikkhokplus.app.core.designsystem.SecondaryButton
import com.shikkhokplus.app.core.designsystem.ShikkhokCard
import com.shikkhokplus.app.core.designsystem.ShikkhokTextField
import com.shikkhokplus.app.core.designsystem.SkeletonList
import com.shikkhokplus.app.core.designsystem.StatusBadge
import com.shikkhokplus.app.core.designsystem.asHeading
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.format.dayMonthYear
import com.shikkhokplus.app.core.network.SalaryLineDto
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.expenses.ui.MonthBar
import com.shikkhokplus.app.feature.myexams.Loadable
import com.shikkhokplus.app.feature.payroll.ADDITION
import com.shikkhokplus.app.feature.payroll.DEDUCTION
import com.shikkhokplus.app.feature.payroll.PayrollSheet
import com.shikkhokplus.app.feature.payroll.PayrollUiState

/** The draw-this-month button. */
const val TAG_PAYROLL_DRAW: String = "payroll_draw"

/** The open sheet's submit button. */
const val TAG_PAYROLL_SUBMIT: String = "payroll_submit"

/** The payroll's refusal. */
const val TAG_PAYROLL_FAILURE: String = "payroll_failure"

/**
 * Tag for one line's approve action.
 *
 * @param lineId The line
 * @return The tag
 */
fun payrollApproveTag(lineId: String): String = "payroll_approve_$lineId"

/**
 * Tag for one line's adjust action.
 *
 * @param lineId The line
 * @return The tag
 */
fun payrollAdjustTag(lineId: String): String = "payroll_adjust_$lineId"

/**
 * Tag for one line's pay action.
 *
 * @param lineId The line
 * @return The tag
 */
fun payrollPayTag(lineId: String): String = "payroll_pay_$lineId"

/**
 * What the payroll's controls call.
 *
 * @property onShift Moves the month by -1 or 1
 * @property onDraw Draws the month's lines
 * @property onApprove Approves a draft line
 * @property onOpenAdjust Opens the adjustment sheet for a draft line
 * @property onOpenPay Opens the payment sheet for an approved line
 * @property onRemoveAdjustment Removes an adjustment from a draft line
 * @property onKind Chooses the adjustment's kind
 * @property onLabel Types the adjustment's label
 * @property onAdjustAmount Types the adjustment's amount
 * @property onPayAmount Types the payment's amount
 * @property onPaidOn Types the payment's date
 * @property onNote Types the payment's note
 * @property onSubmit Sends the open sheet
 * @property onClose Closes the sheet
 * @property onRetry Reads again
 * @property onBack Leaves the screen
 * @property onApproveAll Approves every draft, one at a time
 * @property onDismissBulk Clears "Approve all"'s result
 */
data class PayrollActions(
    val onShift: (Long) -> Unit = {},
    val onDraw: () -> Unit = {},
    val onApprove: (String) -> Unit = {},
    val onOpenAdjust: (String) -> Unit = {},
    val onOpenPay: (String) -> Unit = {},
    val onRemoveAdjustment: (String, String) -> Unit = { _, _ -> },
    val onKind: (String) -> Unit = {},
    val onLabel: (String) -> Unit = {},
    val onAdjustAmount: (String) -> Unit = {},
    val onPayAmount: (String) -> Unit = {},
    val onPaidOn: (String) -> Unit = {},
    val onNote: (String) -> Unit = {},
    val onSubmit: () -> Unit = {},
    val onClose: () -> Unit = {},
    val onRetry: () -> Unit = {},
    val onBack: () -> Unit = {},
    val onApproveAll: () -> Unit = {},
    val onDismissBulk: () -> Unit = {},
)

/** "Approve all drafts". Not user-visible text. */
const val TAG_PAYROLL_APPROVE_ALL: String = "payroll_approve_all"

/** "Approve all"'s result. Not user-visible text. */
const val TAG_PAYROLL_BULK: String = "payroll_bulk"

/** What the payroll is asking the teacher to confirm. */
private sealed interface PayrollAsk {
    /** "Draw Nov 2026 payroll?" */
    data object Draw : PayrollAsk

    /** "Approve 4 Nov 2026 salaries?" */
    data object ApproveAll : PayrollAsk

    /**
     * "Approve Rahim's Nov 2026 salary?"
     *
     * @property lineId The line
     */
    data class Approve(val lineId: String) : PayrollAsk

    /**
     * "Remove this bonus or deduction?"
     *
     * @property lineId The line
     * @property adjustmentId The adjustment
     */
    data class Remove(val lineId: String, val adjustmentId: String) : PayrollAsk
}

/**
 * A centre's payroll, a month at a time (v2): **draw → adjust → approve
 * each or all → pay**, each step confirmed with its own verb.
 *
 * Drawing makes drafts; a draft takes a bonus or deduction; an approved
 * salary can no longer change, so approving asks first; "Approve all"
 * approves each draft separately and names any it could not. Every
 * figure is the server's [TC-9].
 *
 * @param state What to render
 * @param actions What the controls call
 * @param modifier Layout modifier from the caller
 */
@Composable
fun PayrollScreen(
    state: PayrollUiState,
    actions: PayrollActions,
    modifier: Modifier = Modifier,
) {
    var asking by remember { mutableStateOf<PayrollAsk?>(null) }
    val asks = actions.copy(
        onApprove = { asking = PayrollAsk.Approve(it) },
        onRemoveAdjustment = { line, adjustment -> asking = PayrollAsk.Remove(line, adjustment) },
    )
    val month = monthYear(state.month)
    val lines = (state.lines as? Loadable.Loaded)?.value
    ScreenScaffold(
        title = stringResource(R.string.payroll_title),
        subtitle = stringResource(R.string.payroll_sub),
        modifier = modifier,
        onBack = actions.onBack,
        bottomBar = { lines?.let { PayrollDock(it, month, state.saving) { ask -> asking = ask } } },
    ) {
        MonthBar(state.month, state.canGoForward, actions.onShift)
        PayrollNotices(state, month, actions)
        when (val loaded = state.lines) {
            Loadable.Loading -> SkeletonList(rows = 3)
            is Loadable.Failed -> Failure(loaded, actions.onRetry)
            is Loadable.Loaded -> Lines(loaded.value, state.saving, month, asks) { asking = PayrollAsk.Draw }
        }
    }
    state.sheet?.let { Sheet(state, it, actions) }
    asking?.let { ask -> Ask(ask, state, month, actions) { asking = null } }
}

/**
 * What the last write did: a refusal, "Approve all"'s result, or saved.
 *
 * @param state The payroll
 * @param month The month in words
 * @param actions What the controls call
 */
@Composable
private fun PayrollNotices(state: PayrollUiState, month: String, actions: PayrollActions) {
    if (state.sheet == null) {
        state.failureKey?.let {
            InlineErrorBanner(
                title = stringResource(MessageKeys.resolve(it)),
                modifier = Modifier.testTag(TAG_PAYROLL_FAILURE),
            )
        }
    }
    state.bulk?.let { BulkResult(it, month, actions) }
    if (state.saved && state.bulk == null) Banner(title = stringResource(R.string.staff_saved))
}

/**
 * The month's salaries, or that none is drawn yet; while any is in
 * draft, "Draw for anyone new" under them.
 *
 * @param lines The month's lines
 * @param saving Whether a write is in flight
 * @param month The month in words
 * @param actions What each line's controls call
 * @param onDraw Asks to draw again
 */
@Composable
private fun Lines(
    lines: List<SalaryLineDto>,
    saving: Boolean,
    month: String,
    actions: PayrollActions,
    onDraw: () -> Unit,
) {
    if (lines.isEmpty()) {
        EmptyState(
            title = stringResource(R.string.payroll_not_drawn, month),
            body = stringResource(R.string.payroll_not_drawn_body),
        )
    }
    lines.forEach { line -> SalaryCard(line, saving, actions) }
    if (lines.any { it.draft }) {
        // Drawing again only adds people who have no salary yet.
        TextAction(
            stringResource(R.string.payroll_draw_again, month),
            onDraw,
            Modifier.fillMaxWidth(),
            enabled = !saving,
        )
    }
}

/**
 * The payroll's docked step: "Approve all drafts (n)" while any line is
 * in draft, else "Draw Nov 2026 payroll" (or "… for anyone new").
 *
 * @param lines The month's lines
 * @param month The month in words, with its year
 * @param saving Whether a write is in flight
 * @param onAsk Asks for the step's confirmation
 */
@Composable
private fun PayrollDock(lines: List<SalaryLineDto>, month: String, saving: Boolean, onAsk: (PayrollAsk) -> Unit) {
    val drafts = lines.count { it.draft }
    DockedActionBar {
        if (drafts > 0) {
            PrimaryButton(
                text = stringResource(R.string.payroll_approve_all, Numerals.count(drafts)),
                onClick = { onAsk(PayrollAsk.ApproveAll) },
                enabled = !saving,
                modifier = Modifier.weight(1f).testTag(TAG_PAYROLL_APPROVE_ALL),
            )
        } else {
            val draw = if (lines.isEmpty()) R.string.payroll_draw_named else R.string.payroll_draw_again
            PrimaryButton(
                text = stringResource(draw, month),
                onClick = { onAsk(PayrollAsk.Draw) },
                enabled = !saving,
                modifier = Modifier.weight(1f).testTag(TAG_PAYROLL_DRAW),
            )
        }
    }
}

/**
 * The confirmation for one payroll step, each naming its verb.
 *
 * @param ask What is being confirmed
 * @param state The payroll
 * @param month The month in words, with its year
 * @param actions What the controls call
 * @param onDone Closes the confirmation
 */
@Composable
private fun Ask(ask: PayrollAsk, state: PayrollUiState, month: String, actions: PayrollActions, onDone: () -> Unit) {
    val lines = (state.lines as? Loadable.Loaded)?.value.orEmpty()
    when (ask) {
        PayrollAsk.Draw -> {
            val again = lines.isNotEmpty()
            ConfirmationSheet(
                title = stringResource(R.string.payroll_draw_title, month),
                consequence =
                    stringResource(if (again) R.string.payroll_draw_again_body else R.string.payroll_draw_body),
                confirmLabel =
                    stringResource(if (again) R.string.payroll_draw_again else R.string.payroll_draw_named, month),
                onConfirm = {
                    onDone()
                    actions.onDraw()
                },
                onDismiss = onDone,
            )
        }
        PayrollAsk.ApproveAll -> {
            val drafts = lines.count { it.draft }
            ConfirmationSheet(
                title =
                    pluralStringResource(
                        R.plurals.payroll_approve_all_title,
                        drafts,
                        Numerals.count(drafts),
                        month,
                    ),
                consequence = stringResource(R.string.payroll_approve_all_body),
                confirmLabel =
                    pluralStringResource(
                        R.plurals.payroll_approve_all_confirm,
                        drafts,
                        Numerals.count(drafts),
                    ),
                onConfirm = {
                    onDone()
                    actions.onApproveAll()
                },
                onDismiss = onDone,
            )
        }
        is PayrollAsk.Approve -> {
            val line = lines.firstOrNull { it.lineId == ask.lineId } ?: return onDone()
            ConfirmationSheet(
                title = stringResource(R.string.payroll_approve_title, Numerals.freeText(line.staffName), month),
                consequence = stringResource(R.string.payroll_approve_body),
                confirmLabel = stringResource(R.string.payroll_approve_amount, Numerals.money(line.owed)),
                onConfirm = {
                    onDone()
                    actions.onApprove(ask.lineId)
                },
                onDismiss = onDone,
            )
        }
        is PayrollAsk.Remove -> {
            val line = lines.firstOrNull { it.lineId == ask.lineId }
            val adjustment = line?.adjustments?.firstOrNull { it.adjustmentId == ask.adjustmentId } ?: return onDone()
            val label = Numerals.freeText(adjustment.label)
            ConfirmationSheet(
                title = stringResource(R.string.payroll_remove_title),
                consequence = stringResource(R.string.payroll_remove_body, label, Numerals.freeText(line.staffName)),
                confirmLabel = stringResource(R.string.payroll_remove_named, label),
                onConfirm = {
                    onDone()
                    actions.onRemoveAdjustment(ask.lineId, ask.adjustmentId)
                },
                onDismiss = onDone,
                destructive = true,
            )
        }
    }
}

/**
 * What "Approve all" did: all approved, or how many failed and who, with
 * a retry for those still in draft.
 *
 * @param bulk The result
 * @param month The month in words
 * @param actions What the controls call
 */
@Composable
private fun BulkResult(bulk: BulkApproval, month: String, actions: PayrollActions) {
    if (bulk.failed.isEmpty()) {
        Banner(
            title = stringResource(R.string.payroll_bulk_all, pluralSalaries(bulk.approved), month),
            modifier = Modifier.testTag(TAG_PAYROLL_BULK),
            action = { TextAction(stringResource(R.string.action_ok), actions.onDismissBulk) },
        )
        return
    }
    InlineErrorBanner(
        title =
            stringResource(
                R.string.payroll_bulk_partial,
                Numerals.count(bulk.approved),
                Numerals.count(bulk.failed.size),
            ),
        body =
            bulk.failed
                .map { failure ->
                    stringResource(
                        R.string.payroll_bulk_failed_line,
                        Numerals.freeText(failure.staffName),
                        stringResource(MessageKeys.resolve(failure.messageKey)),
                    )
                }.joinToString("\n"),
        onRetry = actions.onApproveAll,
        modifier = Modifier.testTag(TAG_PAYROLL_BULK),
    )
}

/**
 * "1 salary" or "4 salaries".
 *
 * @param count How many
 * @return The words
 */
@Composable
private fun pluralSalaries(count: Int): String =
    pluralStringResource(R.plurals.payroll_salaries, count, Numerals.count(count))

/**
 * One salary line, shared by the payroll and My pay; actions only on the payroll.
 *
 * @param line The line
 * @param saving Whether a write is in flight
 * @param actions What its controls call, or null for a read-only card
 * @param heading What the card is titled with: the person, or the month and centre
 */
@Composable
fun SalaryCard(
    line: SalaryLineDto,
    saving: Boolean = false,
    actions: PayrollActions? = null,
    heading: String = Numerals.freeText(line.staffName),
) {
    ShikkhokCard {
        val status = if (line.draft) R.string.payroll_status_draft else R.string.payroll_status_approved
        Text("$heading · ${stringResource(status)}", style = MaterialTheme.typography.titleMedium)
        Muted("${basisLine(line)} · ${stringResource(R.string.payroll_owed, Numerals.money(line.owed))}")
        Muted(
            stringResource(R.string.payroll_paid_remaining, Numerals.money(line.paid), Numerals.money(line.remaining)),
        )
        line.adjustments.forEach { adjustment ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                val sign = if (adjustment.kind == ADDITION) "+" else "−"
                Text(
                    "$sign ${Numerals.money(adjustment.amount)} · ${Numerals.freeText(adjustment.label)}",
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.weight(1f),
                )
                if (actions != null && line.draft) {
                    TextAction(
                        text = stringResource(R.string.payroll_remove),
                        onClick = { actions.onRemoveAdjustment(line.lineId, adjustment.adjustmentId) },
                        enabled = !saving,
                    )
                }
            }
        }
        if (actions != null) LineActions(line, saving, actions)
    }
}

@Composable
private fun LineActions(line: SalaryLineDto, saving: Boolean, actions: PayrollActions) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        if (line.draft) {
            SecondaryButton(
                text = stringResource(R.string.payroll_adjust),
                onClick = { actions.onOpenAdjust(line.lineId) },
                enabled = !saving,
                modifier = Modifier.testTag(payrollAdjustTag(line.lineId)),
            )
            PrimaryButton(
                text = stringResource(R.string.payroll_approve_amount, Numerals.money(line.owed)),
                onClick = { actions.onApprove(line.lineId) },
                enabled = !saving,
                modifier = Modifier.testTag(payrollApproveTag(line.lineId)),
            )
        } else if (line.remaining.amount.signum() > 0) {
            PrimaryButton(
                text = stringResource(R.string.payroll_pay_amount, Numerals.money(line.remaining)),
                onClick = { actions.onOpenPay(line.lineId) },
                enabled = !saving,
                modifier = Modifier.testTag(payrollPayTag(line.lineId)),
            )
        }
    }
}

@Composable
private fun basisLine(line: SalaryLineDto): String =
    if (line.basis == "monthly") {
        stringResource(R.string.payroll_basis_monthly, Numerals.money(line.rate))
    } else {
        pluralStringResource(
            R.plurals.payroll_basis_per_class,
            line.classesHeld,
            Numerals.count(line.classesHeld),
            Numerals.money(line.rate),
        )
    }

@Composable
private fun Muted(text: String) {
    Text(text, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun Failure(state: Loadable.Failed, onRetry: () -> Unit) {
    ErrorCard(
        title = stringResource(MessageKeys.resolve(state.messageKey)),
        body = null,
        retryLabel = if (state.retryable) stringResource(R.string.auth_retry) else null,
        onRetry = if (state.retryable) onRetry else null,
    )
}

@Composable
private fun Sheet(state: PayrollUiState, sheet: PayrollSheet, actions: PayrollActions) {
    val line = state.sheetLine
    val canSend =
        !state.saving &&
            when (sheet) {
                is PayrollSheet.Adjust -> sheet.body != null
                is PayrollSheet.Pay -> sheet.body != null
            }
    val title =
        stringResource(if (sheet is PayrollSheet.Pay) R.string.payroll_pay_title else R.string.payroll_adjust)
    ShikkhokBottomSheet(onDismissRequest = { if (!state.saving) actions.onClose() }) {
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
            line?.let { Muted(sheetSummary(it, sheet)) }
            state.failureKey?.let {
                InlineErrorBanner(
                    title = stringResource(MessageKeys.resolve(it)),
                    onRetry = actions.onSubmit.takeIf { canSend },
                    modifier = Modifier.testTag(TAG_PAYROLL_FAILURE),
                )
            }
            when (sheet) {
                is PayrollSheet.Adjust -> AdjustFields(sheet, actions)
                is PayrollSheet.Pay -> PayFields(sheet, actions)
            }
            PrimaryButton(
                text =
                    when (sheet) {
                        is PayrollSheet.Pay -> stringResource(R.string.payroll_record_payment)
                        is PayrollSheet.Adjust ->
                            stringResource(
                                if (sheet.kind == DEDUCTION) {
                                    R.string.payroll_add_deduction
                                } else {
                                    R.string.payroll_add_bonus
                                },
                            )
                    },
                onClick = actions.onSubmit,
                enabled = canSend,
                modifier = Modifier.fillMaxWidth().testTag(TAG_PAYROLL_SUBMIT),
            )
            TextAction(
                stringResource(R.string.action_go_back),
                actions.onClose,
                Modifier.fillMaxWidth(),
                enabled = !state.saving,
            )
        }
    }
}

@Composable
private fun sheetSummary(line: SalaryLineDto, sheet: PayrollSheet): String {
    val figures =
        if (sheet is PayrollSheet.Pay) {
            stringResource(R.string.payroll_paid_remaining, Numerals.money(line.paid), Numerals.money(line.remaining))
        } else {
            stringResource(R.string.payroll_owed, Numerals.money(line.owed))
        }
    return "${Numerals.freeText(line.staffName)} · $figures"
}

@Composable
private fun AdjustFields(sheet: PayrollSheet.Adjust, actions: PayrollActions) {
    FilterChipRow {
        ShikkhokFilterChip(
            label = stringResource(R.string.payroll_addition),
            selected = sheet.kind == ADDITION,
            onClick = { actions.onKind(ADDITION) },
            singleChoice = true,
        )
        ShikkhokFilterChip(
            label = stringResource(R.string.payroll_deduction),
            selected = sheet.kind == DEDUCTION,
            onClick = { actions.onKind(DEDUCTION) },
            singleChoice = true,
        )
    }
    ShikkhokTextField(
        value = sheet.label,
        onValueChange = actions.onLabel,
        label = stringResource(R.string.payroll_label),
    )
    ShikkhokTextField(
        value = sheet.amount,
        onValueChange = actions.onAdjustAmount,
        label = stringResource(R.string.payroll_amount),
        prefix = "৳",
        keyboardType = KeyboardType.Decimal,
        help = stringResource(R.string.payroll_adjust_help),
    )
}

@Composable
private fun PayFields(sheet: PayrollSheet.Pay, actions: PayrollActions) {
    ShikkhokTextField(
        value = sheet.amount,
        onValueChange = actions.onPayAmount,
        label = stringResource(R.string.payroll_amount),
        keyboardType = KeyboardType.Decimal,
    )
    val today = dhakaTodayIso()
    MoneyDateField(
        label = stringResource(R.string.payroll_paid_on),
        iso = sheet.paidOn.ifBlank { today },
        latest = today,
        onPick = actions.onPaidOn,
        help = stringResource(R.string.payroll_pay_help),
    )
    ShikkhokTextField(value = sheet.note, onValueChange = actions.onNote, label = stringResource(R.string.payroll_note))
}

/**
 * My own pay, read-only: approved salary lines at every centre.
 *
 * @param state What to render
 * @param onRetry Reads again
 * @param modifier Layout modifier from the caller
 * @param bottomBar The lens's tab bar
 */
@Composable
fun MyPayScreen(
    state: Loadable<List<SalaryLineDto>>,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
    bottomBar: @Composable () -> Unit = {},
) {
    ScreenScaffold(title = stringResource(R.string.my_pay_title), modifier = modifier, bottomBar = bottomBar) {
        when (state) {
            Loadable.Loading -> SkeletonList(rows = 2)
            is Loadable.Failed -> Failure(state, onRetry)
            is Loadable.Loaded ->
                if (state.value.isEmpty()) {
                    EmptyState(
                        title = stringResource(R.string.my_pay_title),
                        body = stringResource(R.string.my_pay_empty),
                    )
                } else {
                    state.value.forEach { line -> MyPayLine(line) }
                    Text(
                        stringResource(R.string.my_pay_note),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
        }
    }
}

/** One month on My pay. Not user-visible text. */
const val TAG_MY_PAY_LINE: String = "my_pay_line"

/**
 * One month of a class teacher's pay (CT-Pay-M): **the month with its
 * year**, the centre, the server's own status word, how it was worked
 * out, and what is paid and left as the server says. Each payment the
 * centre recorded is listed with its date.
 *
 * Nothing here decides whether a month is paid: that would be the
 * client reading money, and the line's status and amounts are the
 * server's.
 *
 * @param line The month's salary line
 */
@Composable
private fun MyPayLine(line: SalaryLineDto) {
    ShikkhokCard(Modifier.testTag(TAG_MY_PAY_LINE)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                monthYear(line.period),
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.weight(1f).asHeading(),
            )
            StatusBadge(
                stringResource(if (line.draft) R.string.payroll_status_draft else R.string.payroll_status_approved),
                if (line.draft) BadgeTone.NEUTRAL else BadgeTone.SUCCESS,
            )
        }
        Muted(Numerals.freeText(line.centreName))
        Muted("${basisLine(line)} · ${stringResource(R.string.payroll_owed, Numerals.money(line.owed))}")
        line.adjustments.forEach { adjustment ->
            val sign = if (adjustment.kind == ADDITION) "+" else "−"
            Muted("$sign ${Numerals.money(adjustment.amount)} · ${Numerals.freeText(adjustment.label)}")
        }
        Text(
            stringResource(R.string.payroll_paid_remaining, Numerals.money(line.paid), Numerals.money(line.remaining)),
            style = MaterialTheme.typography.bodyMedium,
        )
        line.payments.forEach { payment ->
            Muted(stringResource(R.string.my_pay_payment, dayMonthYear(payment.paidOn), Numerals.money(payment.amount)))
        }
    }
}
