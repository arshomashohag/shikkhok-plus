package com.shikkhokplus.app.feature.fees.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.core.model.Money
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.BadgeTone
import com.shikkhokplus.app.core.designsystem.BodyCompact
import com.shikkhokplus.app.core.designsystem.DockedActionBar
import com.shikkhokplus.app.core.designsystem.ErrorCard
import com.shikkhokplus.app.core.designsystem.MoneyLead
import com.shikkhokplus.app.core.designsystem.PaymentState
import com.shikkhokplus.app.core.designsystem.PaymentStateChip
import com.shikkhokplus.app.core.designsystem.PrimaryButton
import com.shikkhokplus.app.core.designsystem.ScreenScaffold
import com.shikkhokplus.app.core.designsystem.SegmentedTabs
import com.shikkhokplus.app.core.designsystem.ShikkhokCard
import com.shikkhokplus.app.core.designsystem.SkeletonList
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.StatusBadge
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.designsystem.asHeading
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.format.monthName
import com.shikkhokplus.app.core.format.monthYear
import com.shikkhokplus.app.core.format.dayMonthYear
import com.shikkhokplus.app.core.ui.HistoryLineText
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.fees.ExtraFeeRow
import com.shikkhokplus.app.feature.fees.FeeCycleRow
import com.shikkhokplus.app.feature.fees.FeeUiState
import com.shikkhokplus.app.feature.fees.MonthStateRow
import com.shikkhokplus.app.feature.fees.StripKind

/** Which of the seat's two views is showing. */
enum class SeatTab {
    /** The ledger of months: `fees/{seat}`. */
    FEES,

    /** The progress dashboard: `dashboard/{seat}`. */
    PROGRESS,
}

/** The seat's header card. Not user-visible text. */
const val TAG_SEAT_SUMMARY: String = "seat_summary"

/** The seat's tabs, in order. Not user-visible text. */
val SEAT_TAB_TAGS: List<String> = listOf("seat_tab_fees", "seat_tab_progress")

/** A year heading in the ledger. Not user-visible text. */
const val TAG_SEAT_YEAR: String = "seat_year"

/** A month's kept-owed or waived line. Not user-visible text. */
const val TAG_SEAT_CARRY_LINE: String = "seat_carry_line"

/** "Open Dues", beside the reminder note. Not user-visible text. */
const val TAG_SEAT_OPEN_DUES: String = "seat_open_dues"

/** The status keys for the four server fee statuses. */
private const val PAID = "fees.status.paid"
private const val PARTLY_PAID = "fees.status.partly_paid"
private const val UNPAID = "fees.status.unpaid"
private const val WAIVED = "fees.status.waived"

/** `YYYY`, the year part of a period. */
private const val YEAR = 4

/**
 * What the seat screen's controls do.
 *
 * @property onBack Leaves the seat
 * @property onTab Switches between Fee history and Progress
 * @property onRetry Reads the fees again
 * @property onRecordPayment Opens "Record payment"
 * @property onOpenDues Opens Dues, where reminders are sent
 */
class SeatActions(
    val onBack: () -> Unit,
    val onTab: (SeatTab) -> Unit,
    val onRetry: () -> Unit,
    val onRecordPayment: (() -> Unit)?,
    val onOpenDues: (() -> Unit)? = null,
)

/**
 * One seat — a student in a batch — as their teacher reads it (v2): one
 * screen for what used to be two, Fee history and Progress, opened from
 * every person row (Dues, the batch month, Verify, the roster).
 *
 * **The header is the server's**: what the seat owes now
 * (`total_outstanding`), the latest month with the status the server set
 * for it, and the months still unpaid by the server's statuses. Nothing
 * here adds, subtracts or compares an amount [TC-9, D-31].
 *
 * Both tabs keep their routes (`fees/{seat}` and `dashboard/{seat}`), so
 * a notification, Back and a deep link land on the right one. "Record
 * payment" is docked in thumb reach (audit P9). Reminders stay bulk and
 * live on Dues; this says so rather than offering a per-seat reminder
 * the API does not have.
 *
 * @param fees The seat's fee history
 * @param tab Which view is showing
 * @param actions What the controls do
 * @param modifier The layout modifier
 * @param name The student's name, from the row that opened it, or blank
 * @param batch The batch's name, or blank
 * @param extraFees The seat's exam and other fees
 * @param snackbarHostState Where "Payment recorded" appears
 * @param progress The Progress tab's content
 */
@Composable
fun SeatScreen(
    fees: FeeUiState,
    tab: SeatTab,
    actions: SeatActions,
    modifier: Modifier = Modifier,
    name: String = "",
    batch: String = "",
    extraFees: List<ExtraFeeRow> = emptyList(),
    snackbarHostState: SnackbarHostState? = null,
    progress: @Composable () -> Unit = {},
) {
    ScreenScaffold(
        title = name.takeIf { it.isNotBlank() }?.let(Numerals::freeText) ?: stringResource(R.string.seat_title),
        subtitle = batch.takeIf { it.isNotBlank() }?.let(Numerals::freeText),
        onBack = actions.onBack,
        modifier = modifier,
        snackbarHostState = snackbarHostState,
        bottomBar = {
            actions.onRecordPayment?.let { record ->
                DockedActionBar {
                    PrimaryButton(
                        text = stringResource(R.string.fees_record_payment),
                        onClick = record,
                        enabled = fees !is FeeUiState.Loading,
                        modifier = Modifier.weight(1f).testTag(TAG_FEES_RECORD),
                    )
                }
            }
        },
    ) {
        if (fees is FeeUiState.Failed) {
            ErrorCard(
                title = stringResource(R.string.seat_load_failed),
                body = stringResource(MessageKeys.resolve(fees.messageKey)),
                retryLabel = stringResource(R.string.roster_retry).takeIf { fees.retryable },
                onRetry = actions.onRetry.takeIf { fees.retryable },
                modifier = Modifier.testTag(TAG_FEES_ERROR),
            )
        } else {
            Summary(fees, actions.onOpenDues)
        }
        SegmentedTabs(
            options = listOf(stringResource(R.string.seat_tab_fees), stringResource(R.string.seat_tab_progress)),
            selectedIndex = tab.ordinal,
            onSelect = { index -> SeatTab.entries.getOrNull(index)?.let(actions.onTab) },
            tags = SEAT_TAB_TAGS,
            modifier = Modifier.padding(vertical = Spacing.tight),
        )
        when (tab) {
            SeatTab.PROGRESS -> progress()
            SeatTab.FEES ->
                when (fees) {
                    FeeUiState.Loading -> SkeletonList(modifier = Modifier.testTag(TAG_FEES_LOADING))
                    FeeUiState.Empty -> Text(stringResource(R.string.fees_empty), Modifier.testTag(TAG_FEES_EMPTY))
                    is FeeUiState.Loaded -> Ledger(fees)
                    is FeeUiState.Failed -> Unit
                }
        }
        if (tab == SeatTab.FEES) SeatExtraFees(extraFees)
    }
}

/**
 * The header card: what the seat owes now, the latest month's state, the
 * months still unpaid, and where reminders are sent from.
 *
 * @param fees The fee history
 * @param onOpenDues Opens Dues, or null
 */
@Composable
private fun Summary(fees: FeeUiState, onOpenDues: (() -> Unit)?) {
    val loaded = fees as? FeeUiState.Loaded
    val latest = loaded?.rows?.firstOrNull()
    ShikkhokCard(Modifier.testTag(TAG_SEAT_SUMMARY)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f).semantics(mergeDescendants = true) {}) {
                Text(
                    stringResource(R.string.seat_owes_now),
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(
                    when (fees) {
                        is FeeUiState.Loaded -> Numerals.money(fees.totalOutstanding)
                        FeeUiState.Loading -> "…"
                        else -> Numerals.money(Money.ZERO)
                    },
                    style = MoneyLead,
                    modifier = Modifier.testTag(TAG_FEES_TOTAL),
                )
            }
            if (latest != null) {
                Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        monthYear(latest.period),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    CycleChip(latest, loaded.months.firstOrNull { it.period == latest.period })
                }
            }
        }
        loaded?.let(::unpaidMonths)?.let { months ->
            Text(stringResource(R.string.seat_open_months, months), style = BodyCompact)
        }
        if (fees == FeeUiState.Empty) Text(stringResource(R.string.fees_empty), style = BodyCompact)
        Text(
            stringResource(R.string.seat_reminders),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        onOpenDues?.let {
            TextAction(stringResource(R.string.seat_reminders_link), it, Modifier.testTag(TAG_SEAT_OPEN_DUES))
        }
    }
}

/**
 * The months still owed, oldest first, by the server's statuses:
 * "Sept 2026" or "Sept–Oct 2026", always with the year.
 *
 * @param fees The fee history
 * @return The months, or null when none is unpaid
 */
fun unpaidMonths(fees: FeeUiState.Loaded): String? {
    val open = fees.rows.filter { !it.isSettled }.map { it.period }.sorted()
    val first = open.firstOrNull() ?: return null
    val last = open.last()
    return when {
        first == last -> monthYear(first)
        first.take(YEAR) == last.take(YEAR) -> "${monthName(first)}–${monthYear(last)}"
        else -> "${monthYear(first)}–${monthYear(last)}"
    }
}

/**
 * The months, newest first under their year (v2), each with what was
 * charged and is still owed, its due date, the latest payment, and in
 * words what was kept owed or waived — the server's figures and statuses.
 *
 * @param fees The fee history
 */
@Composable
private fun Ledger(fees: FeeUiState.Loaded) {
    Column(Modifier.testTag(TAG_FEES_LIST), verticalArrangement = Arrangement.spacedBy(Spacing.tight)) {
        fees.rows.groupBy { it.period.take(YEAR) }.forEach { (year, rows) ->
            Text(
                year,
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = Spacing.tight).asHeading().testTag(TAG_SEAT_YEAR),
            )
            ShikkhokCard {
                rows.forEachIndexed { index, row ->
                    if (index > 0) HorizontalDivider(color = MaterialTheme.colorScheme.surfaceContainerHigh)
                    LedgerMonth(row, fees.months.firstOrNull { it.period == row.period })
                }
            }
        }
    }
}

/**
 * One month of the ledger.
 *
 * @param row The month, as the server reported it
 * @param month The strip entry for the same month, whose claim is shown
 */
@Composable
private fun LedgerMonth(row: FeeCycleRow, month: MonthStateRow?) {
    Column(
        Modifier.fillMaxWidth().testTag(TAG_FEES_ROW).semantics(mergeDescendants = true) {},
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(
                monthYear(row.period),
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                modifier = Modifier.weight(1f),
            )
            CycleChip(row, month)
        }
        Text(
            stringResource(
                R.string.seat_month_line,
                stringResource(
                    R.string.fees_outstanding_of_charged,
                    Numerals.money(row.outstanding),
                    Numerals.money(row.charged),
                ),
                dayMonthYear(row.dueDateLabel),
            ),
            style = BodyCompact,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.testTag(TAG_FEES_OUTSTANDING),
        )
        month?.historyLine?.let { HistoryLineText(it, Modifier.testTag(TAG_FEES_HISTORY_LINE)) }
        when (row.statusLabel) {
            PARTLY_PAID ->
                Text(
                    stringResource(R.string.seat_kept_owed, Numerals.money(row.outstanding)),
                    style = BodyCompact,
                    modifier = Modifier.testTag(TAG_SEAT_CARRY_LINE),
                )
            WAIVED ->
                Text(
                    stringResource(R.string.seat_waived_line),
                    style = BodyCompact,
                    modifier = Modifier.testTag(TAG_SEAT_CARRY_LINE),
                )
            else -> Unit
        }
    }
}

/**
 * A month's chip, from the status the server set; a month with a
 * payment being checked says so.
 *
 * @param row The month
 * @param month Its strip entry, whose state says whether it is checking
 */
@Composable
private fun CycleChip(row: FeeCycleRow, month: MonthStateRow?) {
    val label = stringResource(MessageKeys.resolve(row.statusLabel))
    val state =
        when {
            month?.kind == StripKind.CHECKING -> PaymentState.VERIFYING
            row.statusLabel == PAID -> PaymentState.PAID
            row.statusLabel == PARTLY_PAID -> PaymentState.PARTIAL
            row.statusLabel == UNPAID -> PaymentState.DUE
            else -> null
        }
    if (state == null) {
        StatusBadge(label, BadgeTone.NEUTRAL, Modifier.testTag(TAG_FEES_STATUS))
    } else {
        val words = if (state == PaymentState.VERIFYING) stringResource(R.string.fee_strip_checking) else label
        PaymentStateChip(state, words, modifier = Modifier.testTag(TAG_FEES_STATUS), compact = true)
    }
}

/**
 * The seat's exam and other fees, under the ledger.
 *
 * @param fees The fees, soonest due first
 */
@Composable
private fun SeatExtraFees(fees: List<ExtraFeeRow>) {
    if (fees.isEmpty()) return
    Column(Modifier.fillMaxWidth().testTag(TAG_FEES_EXTRA), verticalArrangement = Arrangement.spacedBy(Spacing.tight)) {
        Text(
            stringResource(R.string.family_extra_fees_title),
            style = MaterialTheme.typography.titleMedium,
            modifier = Modifier.padding(top = Spacing.tight).asHeading(),
        )
        fees.forEach { fee ->
            ShikkhokCard(Modifier.testTag(extraFeeRowTag(fee.extraFeeId))) {
                Text(Numerals.freeText(fee.label), style = MaterialTheme.typography.titleSmall)
                Text(
                    stringResource(R.string.family_extra_fee_line, Numerals.money(fee.owed), dayMonthYear(fee.dueOn)),
                    style = BodyCompact,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(stringResource(extraFeeStatusLabel(fee.status)), style = MaterialTheme.typography.labelLarge)
            }
        }
    }
}
