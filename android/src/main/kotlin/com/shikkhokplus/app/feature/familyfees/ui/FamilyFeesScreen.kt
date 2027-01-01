package com.shikkhokplus.app.feature.familyfees.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.BadgeTone
import com.shikkhokplus.app.core.designsystem.EmptyState
import com.shikkhokplus.app.core.designsystem.ErrorCard
import com.shikkhokplus.app.core.designsystem.InfoButton
import com.shikkhokplus.app.core.designsystem.PaymentState
import com.shikkhokplus.app.core.designsystem.PaymentStateChip
import com.shikkhokplus.app.core.designsystem.PrimaryButton
import com.shikkhokplus.app.core.designsystem.ScreenScaffold
import com.shikkhokplus.app.core.designsystem.ShikkhokCard
import com.shikkhokplus.app.core.designsystem.SkeletonList
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.StatusBadge
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.designsystem.asHeading
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.format.monthYear
import com.shikkhokplus.app.core.format.shortDate
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.familyfees.FamilyFeesMapper
import com.shikkhokplus.app.feature.familyfees.FamilyFeesUiState
import com.shikkhokplus.app.feature.familyfees.FeeGroup
import com.shikkhokplus.app.feature.familyfees.FeesHeadline
import com.shikkhokplus.app.feature.familyfees.MonthPayment
import com.shikkhokplus.app.feature.familyfees.SeatFees

/** The loading placeholder. Not user-visible text. */
const val TAG_FEES_LOADING: String = "family_fees_loading"

/** The headline card. Not user-visible text. */
const val TAG_FEES_HEADLINE: String = "family_fees_headline"

/** One seat's card. Not user-visible text. */
const val TAG_FEES_SEAT: String = "family_fees_seat"

/** A seat's "Pay ৳X". Not user-visible text. */
const val TAG_FEES_PAY: String = "family_fees_pay"

/** A seat's "Fee history". Not user-visible text. */
const val TAG_FEES_HISTORY: String = "family_fees_history"

/** A payment being checked. Not user-visible text. */
const val TAG_FEES_WAITING: String = "family_fees_waiting"

/** A payment the teacher did not accept. Not user-visible text. */
const val TAG_FEES_REJECTED: String = "family_fees_rejected"

/** The failure card. Not user-visible text. */
const val TAG_FEES_ERROR: String = "family_fees_error"

/** A seat's total, shown only when it owes more than one thing. Not user-visible text. */
const val TAG_FEES_TOTAL: String = "family_fees_total"

/**
 * What the Fees tab's buttons do.
 *
 * @property onPay Open the pay flow on one seat
 * @property onHistory Open one seat's fee history
 * @property onRetry Read again
 */
data class FamilyFeesActions(
    val onPay: (String) -> Unit = {},
    val onHistory: (SeatFees) -> Unit = {},
    val onRetry: () -> Unit = {},
)

/**
 * The family Fees tab [v2]: for a student each of their seats; for a
 * guardian each child and that child's seats. Per seat: the months still
 * owed, a payment being checked, a payment the teacher did not accept
 * with their reason, exam and other fees still owed, and "Pay ৳X" for
 * that seat when the server lists it as payable.
 *
 * Every figure and status word is the server's [TC-9].
 *
 * @param state What to render
 * @param actions What the buttons do
 * @param online Whether the device has a connection; paying waits for one
 * @param modifier The layout modifier
 */
@Composable
fun FamilyFeesScreen(
    state: FamilyFeesUiState,
    actions: FamilyFeesActions,
    online: Boolean = true,
    modifier: Modifier = Modifier,
) {
    val guardian = (state as? FamilyFeesUiState.Loaded)?.guardian == true
    ScreenScaffold(
        title = stringResource(R.string.nav_fees),
        subtitle = if (guardian) stringResource(R.string.fam_fees_sub_children) else null,
        modifier = modifier,
    ) {
        when (state) {
            FamilyFeesUiState.Loading -> SkeletonList(rows = 4, modifier = Modifier.testTag(TAG_FEES_LOADING))
            is FamilyFeesUiState.Failed ->
                ErrorCard(
                    // The payments words: don't pay again until this loads.
                    title = stringResource(R.string.payments_error_title),
                    body = stringResource(R.string.payments_error_body),
                    modifier = Modifier.testTag(TAG_FEES_ERROR),
                    retryLabel = if (state.retryable) stringResource(R.string.action_retry) else null,
                    onRetry = if (state.retryable) actions.onRetry else null,
                )
            is FamilyFeesUiState.Loaded -> Loaded(state, actions, online)
        }
    }
}

@Composable
private fun ColumnScope.Loaded(state: FamilyFeesUiState.Loaded, actions: FamilyFeesActions, online: Boolean) {
    val seats = state.seats
    if (seats.isEmpty()) {
        EmptyState(
            title = stringResource(R.string.pay_nothing_title),
            body = stringResource(R.string.pay_nothing_body),
        )
        return
    }
    Headline(seats)
    state.groups.forEach { group -> Group(group, state.guardian, actions, online) }
}

/**
 * "Fees due", "Nothing to pay until the teacher checks" or "Nothing due
 * now" ([FamilyFeesMapper.headline]). While a payment is being checked,
 * how that works is one tap away behind the info icon (declutter); the
 * payment itself shows under its batch as Verifying.
 */
@Composable
private fun Headline(seats: List<SeatFees>) {
    val headline = FamilyFeesMapper.headline(seats) ?: return
    val checking = FamilyFeesMapper.waitingCount(seats)
    ShikkhokCard(modifier = Modifier.testTag(TAG_FEES_HEADLINE)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                stringResource(
                    when (headline) {
                        FeesHeadline.DUE -> R.string.fam_fees_due_title
                        FeesHeadline.CHECKING -> R.string.fam_fees_checking_title
                        FeesHeadline.NOTHING_DUE -> R.string.payments_nothing_due
                    },
                ),
                style = MaterialTheme.typography.titleLarge,
                modifier = Modifier.weight(1f).asHeading(),
            )
            if (checking > 0) {
                InfoButton(
                    text = stringResource(R.string.fam_fees_verifying_note),
                    label = stringResource(R.string.fam_fees_checking_info),
                )
            }
        }
    }
}

@Composable
private fun Group(group: FeeGroup, guardian: Boolean, actions: FamilyFeesActions, online: Boolean) {
    Column(verticalArrangement = Arrangement.spacedBy(Spacing.listItem)) {
        if (guardian && group.name != null) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Initial(group.name)
                Text(
                    Numerals.freeText(group.name),
                    style = MaterialTheme.typography.titleLarge,
                    modifier = Modifier.asHeading(),
                )
            }
        }
        group.seats.forEach { seat -> SeatCard(seat, actions, online) }
    }
}

@Composable
private fun Initial(name: String) {
    Box(
        Modifier
            .size(36.dp)
            .background(MaterialTheme.colorScheme.primary, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            name.trim().take(1).uppercase(),
            style = MaterialTheme.typography.titleSmall,
            color = MaterialTheme.colorScheme.onPrimary,
        )
    }
}

@Composable
private fun SeatCard(seat: SeatFees, actions: FamilyFeesActions, online: Boolean) {
    ShikkhokCard(modifier = Modifier.testTag(TAG_FEES_SEAT)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(
                    Numerals.freeText(seat.batchName),
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    modifier = Modifier.asHeading(),
                )
                (seat as? SeatFees.Loaded)?.teacherName?.let {
                    Text(
                        Numerals.freeText(it),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            (seat as? SeatFees.Loaded)?.payable?.daysLate?.let { late ->
                PaymentStateChip(
                    PaymentState.OVERDUE,
                    pluralStringResource(R.plurals.guardian_days_late, late, Numerals.count(late)),
                    compact = true,
                )
            }
        }
        when (seat) {
            is SeatFees.Unavailable -> {
                Text(
                    stringResource(R.string.fam_fees_seat_failed),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                )
                TextAction(
                    stringResource(R.string.screen_title_fee_history),
                    { actions.onHistory(seat) },
                    Modifier.testTag(TAG_FEES_HISTORY),
                )
            }
            is SeatFees.Loaded -> SeatBody(seat, actions, online)
        }
    }
}

@Composable
private fun ColumnScope.SeatBody(seat: SeatFees.Loaded, actions: FamilyFeesActions, online: Boolean) {
    // "Your teacher did not accept…" opens a sentence with the fallback.
    val teacher = seat.teacherName?.let(Numerals::freeText) ?: stringResource(R.string.pay_teacher_fallback)
    OwedMonths(seat)
    seat.extra.forEach { fee ->
        FeeRow(
            title = Numerals.freeText(fee.label),
            detail = stringResource(R.string.family_extra_fee_line, Numerals.money(fee.owed), shortDate(fee.dueOn)),
        ) {
            if (fee.partlyPaid) {
                PaymentStateChip(PaymentState.PARTIAL, stringResource(R.string.fees_status_partly_paid), compact = true)
            } else {
                PaymentStateChip(PaymentState.DUE, stringResource(R.string.fees_status_unpaid), compact = true)
            }
        }
    }
    seat.waiting.forEach { PaymentNote(it, waiting = true, teacher = teacher) }
    seat.rejected.forEach { PaymentNote(it, waiting = false, teacher = teacher) }
    if (seat.quiet) {
        Text(
            stringResource(R.string.payments_nothing_due),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
    SeatTotal(seat)
    seat.payable?.let { payable ->
        PrimaryButton(
            text =
                if (online) {
                    stringResource(R.string.guardian_pay_amount, Numerals.money(payable.totalDue))
                } else {
                    stringResource(R.string.pay_needs_connection)
                },
            onClick = { actions.onPay(seat.enrollmentId) },
            enabled = online,
            modifier = Modifier.fillMaxWidth().testTag(TAG_FEES_PAY),
        )
    }
    TextAction(
        stringResource(R.string.screen_title_fee_history),
        { actions.onHistory(seat) },
        Modifier.testTag(TAG_FEES_HISTORY),
    )
}

/**
 * The months a seat owes, each with its amount and due date.
 *
 * @param seat The seat
 */
@Composable
private fun OwedMonths(seat: SeatFees.Loaded) {
    seat.owed.forEach { month ->
        // A month nothing was paid on says its amount once; "৳500 of
        // ৳1,500 outstanding" is for one partly paid, as the server flags it.
        val owed =
            if (month.partlyPaid) {
                stringResource(
                    R.string.fees_outstanding_of_charged,
                    Numerals.money(month.outstanding),
                    Numerals.money(month.charged),
                )
            } else {
                Numerals.money(month.outstanding)
            }
        FeeRow(
            title = monthYear(month.period),
            detail = owed + " · " + stringResource(R.string.fees_due_on, shortDate(month.dueDate)),
        ) {
            if (month.partlyPaid) {
                PaymentStateChip(PaymentState.PARTIAL, stringResource(R.string.fees_status_partly_paid), compact = true)
            } else {
                PaymentStateChip(PaymentState.DUE, stringResource(R.string.fees_status_unpaid), compact = true)
            }
        }
    }
}

/**
 * The seat's total, only where it adds something: one owed row already
 * says it, and the Pay button carries the amount to pay.
 *
 * @param seat The seat
 */
@Composable
private fun SeatTotal(seat: SeatFees.Loaded) {
    if (seat.owed.size + seat.extra.size != 1) {
        HorizontalDivider(color = MaterialTheme.colorScheme.surfaceContainerHigh)
        Text(
            seat.outstanding?.let { stringResource(R.string.fees_total_outstanding, Numerals.money(it)) }
                ?: stringResource(R.string.fees_empty),
            style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold),
            modifier = Modifier.testTag(TAG_FEES_TOTAL),
        )
    }
}

@Composable
private fun FeeRow(title: String, detail: String, chip: @Composable () -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).padding(end = Spacing.tight)) {
            Text(title, style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold))
            Text(detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        chip()
    }
}

/**
 * A payment being checked, or one the teacher did not accept, on its
 * seat, with the teacher's reason when they gave one.
 *
 * @param item The payment
 * @param waiting Whether it is being checked rather than not accepted
 * @param teacher The teacher's name, or the fallback, for a refusal
 */
@Composable
private fun PaymentNote(item: MonthPayment, waiting: Boolean, teacher: String) {
    val line = item.line
    val channel = if (line.channel == "cash") stringResource(R.string.verify_method_cash) else line.channel
    val sent =
        stringResource(
            R.string.fam_fees_sent_line,
            Numerals.money(line.amount),
            channel,
            shortDate(line.paidOn),
            monthYear(item.period),
        )
    Column(
        Modifier
            .fillMaxWidth()
            .testTag(if (waiting) TAG_FEES_WAITING else TAG_FEES_REJECTED)
            .background(
                if (waiting) MaterialTheme.colorScheme.surfaceContainer else MaterialTheme.colorScheme.errorContainer,
                MaterialTheme.shapes.medium,
            )
            .padding(Spacing.listItem),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                sent,
                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                modifier = Modifier.weight(1f).padding(end = Spacing.tight),
            )
            if (waiting) {
                PaymentStateChip(PaymentState.VERIFYING, stringResource(R.string.pay_pending), compact = true)
            } else {
                StatusBadge(stringResource(R.string.fam_fees_rejected), BadgeTone.DANGER)
            }
        }
        // Waiting: the chip says it is being checked, so the line keeps only
        // what prevents a costly mistake, paying twice.
        Text(
            if (waiting) {
                stringResource(R.string.fam_fees_waiting_short)
            } else {
                stringResource(R.string.fam_fees_rejected_body, teacher)
            },
            style = MaterialTheme.typography.bodySmall,
        )
        if (!waiting) {
            line.decisionNote?.takeIf { it.isNotBlank() }?.let {
                Text(
                    stringResource(R.string.fam_fees_reason, Numerals.freeText(it)),
                    style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                )
            }
        }
    }
}
