package com.shikkhokplus.app.feature.student.ui

import com.shikkhokplus.app.core.ui.displayTime
import com.shikkhokplus.app.core.format.monthName
import androidx.compose.material3.HorizontalDivider
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.Spacer
import com.shikkhokplus.app.core.designsystem.PrimaryButton
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R
import androidx.compose.foundation.background
import com.shikkhokplus.app.core.designsystem.SkeletonList
import com.shikkhokplus.app.core.designsystem.EmptyState
import com.shikkhokplus.app.core.designsystem.ListScreenScaffold
import com.shikkhokplus.app.core.designsystem.ShikkhokCard
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.ui.scheduleSummary
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.student.FeeLine
import com.shikkhokplus.app.feature.student.MyBatchesUiState
import com.shikkhokplus.app.feature.student.StudentBatchRow
import com.shikkhokplus.app.feature.familyfees.SeatDuesUiState
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.designsystem.asHeading
import androidx.compose.ui.Alignment

/** The loading placeholder. */
const val TAG_MY_BATCHES_LOADING: String = "my_batches_loading"

/** A payable seat's "Pay ৳X". */
const val TAG_MY_BATCHES_PAY: String = "my_batches_pay"

/** The empty state, shown before any teacher has added the student. */
const val TAG_MY_BATCHES_EMPTY: String = "my_batches_empty"

/** One batch card. */
const val TAG_MY_BATCH_ROW: String = "my_batch_row"

/** A card's fee line. */
const val TAG_MY_BATCH_FEE: String = "my_batch_fee"

/** The failure message. */
const val TAG_MY_BATCHES_ERROR: String = "my_batches_error"

/** The retry button. */
const val TAG_MY_BATCHES_RETRY: String = "my_batches_retry"

/**
 * S1, "My batches": the student's home.
 *
 * @param state What to render
 * @param onOpen Called with a seat id when a batch is tapped
 * @param onRetry Called when the student asks to try again
 * @param modifier The layout modifier
 * @param barActions Icons at the bar's end, such as the inbox bell
 * @param onPay Called with a seat to pay that seat's fee (S3)
 * @param bottomBar The lens's tab bar
 * @param dues What the server lists as payable, for the "Fees due" card
 * @param onSeeFees Called to open the Fees tab
 */
@Composable
fun MyBatchesScreen(
    state: MyBatchesUiState,
    onOpen: (String) -> Unit,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
    bottomBar: @Composable () -> Unit = {},
    barActions: @Composable RowScope.() -> Unit = {},
    onPay: (String) -> Unit = {},
    dues: SeatDuesUiState = SeatDuesUiState.Loading,
    onSeeFees: () -> Unit = {},
) {
    ListScreenScaffold(
        title = stringResource(R.string.my_batches_title),
        subtitle = subtitleOf(state),
        modifier = modifier,
        bottomBar = bottomBar,
        actions = barActions,
    ) {
        when (state) {
            MyBatchesUiState.Loading -> SkeletonList(rows = 3, modifier = Modifier.testTag(TAG_MY_BATCHES_LOADING))

            // **The number on its own line** (S1): it is what the student
            // reads out or shows to the teacher, so it is set large on a
            // tinted panel rather than buried in the sentence.
            is MyBatchesUiState.Empty ->
                EmptyState(
                    title = stringResource(R.string.my_batches_empty_title),
                    body =
                        stringResource(
                            if (state.phone != null) {
                                R.string.my_batches_empty_lead
                            } else {
                                R.string.my_batches_empty_body_no_phone
                            },
                        ),
                    modifier = Modifier.testTag(TAG_MY_BATCHES_EMPTY),
                    action = state.phone?.let(Numerals::phone)?.let { number -> numberAction(number) },
                )

            is MyBatchesUiState.Loaded ->
                LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (state.offline) item(key = "offline") { OfflineBanner(R.string.family_offline_body) }
                    state.rows.firstOrNull { it.isNext }?.let { row ->
                        val next = row.nextClass
                        if (next != null) {
                            item(key = "next") {
                                NextClassHero(
                                    next,
                                    listOfNotNull(
                                        Numerals.freeText(row.batchName),
                                        row.teacherName?.let(Numerals::freeText),
                                    )
                                        .joinToString(" · "),
                                    withEnd = false,
                                )
                            }
                        }
                    }
                    item(key = "fees") { DuesCard(dues, offline = state.offline, onPay = onPay, onSeeFees = onSeeFees) }
                    items(state.rows, key = { it.enrollmentId }) { row ->
                        StudentBatchCard(row, onOpen = { onOpen(row.enrollmentId) })
                    }
                    item { Spacer(Modifier.height(8.dp)) }
                }

            is MyBatchesUiState.Failed -> {
                Text(
                    stringResource(MessageKeys.resolve(state.messageKey)),
                    Modifier.testTag(TAG_MY_BATCHES_ERROR),
                )
                if (state.retryable) {
                    Button(onClick = onRetry, modifier = Modifier.testTag(TAG_MY_BATCHES_RETRY)) {
                        Text(stringResource(R.string.roster_retry))
                    }
                }
            }
        }
    }
}

/**
 * The bar's second line: the student's name and number, as far as known.
 *
 * @param state What is shown
 * @return The line, or null
 */
@Composable
private fun subtitleOf(state: MyBatchesUiState): String? =
    when (state) {
        is MyBatchesUiState.Loaded ->
            listOfNotNull(state.name?.let(Numerals::freeText), state.phone?.let(Numerals::phone))
                .joinToString(" · ")
                .ifEmpty { null }
        is MyBatchesUiState.Empty -> state.phone?.let(Numerals::phone)
        else -> null
    }

/**
 * One batch as a card: name, then teacher and days -- or that today's
 * class moved -- then the last test and this month's fee.
 *
 * @param row The batch
 * @param onOpen Called when tapped
 */
@Composable
private fun StudentBatchCard(row: StudentBatchRow, onOpen: () -> Unit) {
    ShikkhokCard(modifier = Modifier.testTag(TAG_MY_BATCH_ROW), onClick = onOpen) {
        Text(
            text = Numerals.freeText(row.batchName),
            style = MaterialTheme.typography.bodyLarge,
            fontWeight = FontWeight.SemiBold,
        )
        val next = row.nextClass
        if (next != null && next.moved && next.startsInMinutes != null) {
            Text(
                stringResource(R.string.student_today_moved, displayTime(next.startTime)),
                style = MaterialTheme.typography.bodySmall,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.primary,
            )
        } else {
            val byline =
                listOfNotNull(row.teacherName?.let(Numerals::freeText), scheduleSummary(row.schedule).ifEmpty { null })
            if (byline.isNotEmpty()) {
                Text(
                    text = byline.joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        HorizontalDivider(color = MaterialTheme.colorScheme.surfaceContainerHigh)
        Row(Modifier.fillMaxWidth()) {
            Column(Modifier.weight(1f)) {
                Caption(stringResource(R.string.student_last_test))
                LastResultText(row.lastResult)
            }
            row.fee?.let { fee ->
                Column(Modifier.weight(1f).testTag(TAG_MY_BATCH_FEE)) {
                    Caption(stringResource(R.string.student_fee_month, monthName(fee.period, short = false)))
                    FeeChip(fee)
                }
            }
        }
    }
}

/**
 * "Fees due": each seat the server lists as payable with its own "Pay
 * ৳X" (v2), or "Nothing due now". Whether anything is due is the
 * server's payables list, never read off the chips [TC-9]; a failed read
 * says payments cannot be shown rather than that nothing is due.
 *
 * @param dues The server's payables, as read
 * @param offline Whether the screen shows a kept copy; paying waits
 * @param onPay Called with the seat to pay
 * @param onSeeFees Called to open the Fees tab
 */
@Composable
private fun DuesCard(dues: SeatDuesUiState, offline: Boolean, onPay: (String) -> Unit, onSeeFees: () -> Unit) {
    val seats = (dues as? SeatDuesUiState.Loaded)?.seats.orEmpty()
    ShikkhokCard(modifier = Modifier.testTag(TAG_MY_BATCHES_DUES)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(
                stringResource(
                    when {
                        dues !is SeatDuesUiState.Loaded -> R.string.nav_fees
                        seats.isNotEmpty() -> R.string.fam_fees_due_title
                        else -> R.string.payments_nothing_due
                    },
                ),
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.weight(1f).asHeading(),
            )
            TextAction(stringResource(R.string.fam_see_fees), onSeeFees)
        }
        if (dues is SeatDuesUiState.Failed) {
            Text(
                stringResource(R.string.guardian_payments_unavailable),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        seats.forEach { seat ->
            HorizontalDivider(color = MaterialTheme.colorScheme.surfaceContainerHigh)
            Text(
                Numerals.freeText(seat.batchName),
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                listOfNotNull(
                    monthName(seat.period, short = false),
                    seat.laterPeriods.takeIf { it > 0 }?.let {
                        stringResource(R.string.guardian_more_owed, Numerals.count(it), Numerals.money(seat.totalDue))
                    },
                ).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            PrimaryButton(
                text =
                    if (offline) {
                        stringResource(R.string.pay_needs_connection)
                    } else {
                        stringResource(R.string.guardian_pay_amount, Numerals.money(seat.totalDue))
                    },
                onClick = { onPay(seat.enrollmentId) },
                enabled = !offline,
                modifier = Modifier.fillMaxWidth().testTag(TAG_MY_BATCHES_PAY),
            )
        }
    }
}

/** The home's "Fees due" card. */
const val TAG_MY_BATCHES_DUES: String = "my_batches_dues"

/**
 * A small grey label over a value.
 *
 * @param text The label
 */
@Composable
private fun Caption(text: String) {
    Text(text, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

/**
 * A fee period in one line: the period, and the server's status.
 *
 * @param fee The period
 * @param modifier The layout modifier
 */
@Composable
internal fun FeeSummary(fee: FeeLine, modifier: Modifier = Modifier) {
    Row(
        modifier.fillMaxWidth().testTag(TAG_MY_BATCH_FEE),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            stringResource(R.string.my_batches_fee_period, fee.period),
            style = MaterialTheme.typography.labelLarge,
        )
        Text(
            stringResource(MessageKeys.resolve(fee.statusKey)),
            style = MaterialTheme.typography.labelLarge,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

/**
 * The empty state's action slot holding the number panel.
 *
 * @param number The number, formatted
 * @return The slot's content
 */
private fun numberAction(number: String): @Composable () -> Unit = { NumberPanel(number) }

/**
 * The student's number, large on a tinted panel, for the teacher to copy.
 *
 * @param number The number, formatted
 */
@Composable
private fun NumberPanel(number: String) {
    Text(
        number,
        style = MaterialTheme.typography.headlineMedium,
        color = MaterialTheme.colorScheme.onPrimaryContainer,
        modifier =
            Modifier
                .fillMaxWidth()
                .background(MaterialTheme.colorScheme.primaryContainer, MaterialTheme.shapes.medium)
                .padding(horizontal = 16.dp, vertical = 12.dp)
                .testTag(TAG_MY_BATCHES_NUMBER),
    )
}

/** The student's own number on the empty screen. */
const val TAG_MY_BATCHES_NUMBER: String = "my_batches_number"
