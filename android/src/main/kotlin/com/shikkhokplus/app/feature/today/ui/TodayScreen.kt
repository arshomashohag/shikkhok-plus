package com.shikkhokplus.app.feature.today.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.BadgeTone
import com.shikkhokplus.app.core.designsystem.Banner
import com.shikkhokplus.app.core.designsystem.BannerTone
import com.shikkhokplus.app.core.designsystem.BodyCompact
import com.shikkhokplus.app.core.designsystem.ErrorCard
import com.shikkhokplus.app.core.designsystem.MoneyLead
import com.shikkhokplus.app.core.designsystem.PaymentState
import com.shikkhokplus.app.core.designsystem.PaymentStateChip
import com.shikkhokplus.app.core.designsystem.PrimaryButton
import com.shikkhokplus.app.core.designsystem.ScreenScaffold
import com.shikkhokplus.app.core.designsystem.SecondaryButton
import com.shikkhokplus.app.core.designsystem.ShikkhokCard
import com.shikkhokplus.app.core.designsystem.SkeletonBlock
import com.shikkhokplus.app.core.designsystem.SkeletonList
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.StateFade
import com.shikkhokplus.app.core.designsystem.StatusBadge
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.designsystem.TonalButton
import com.shikkhokplus.app.core.designsystem.asHeading
import com.shikkhokplus.app.core.designsystem.statusColors
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.format.dayHeading
import com.shikkhokplus.app.core.format.monthYear
import com.shikkhokplus.app.core.model.Money
import com.shikkhokplus.app.core.ui.ago
import com.shikkhokplus.app.core.ui.displayTime
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.dues.DuesGroupKind
import com.shikkhokplus.app.feature.dues.DuesGroupTotal
import com.shikkhokplus.app.feature.dues.DuesSummary
import com.shikkhokplus.app.feature.today.ClassRow
import com.shikkhokplus.app.feature.today.ClassStatus
import com.shikkhokplus.app.feature.today.OwedSummary
import com.shikkhokplus.app.feature.today.TodayUiState
import com.shikkhokplus.app.feature.verify.Comparison
import com.shikkhokplus.app.feature.verify.ReviewCard

/** The money-owed card, which opens Dues. */
const val TAG_TODAY_OWED: String = "today_owed"

/** One class row. */
const val TAG_TODAY_CLASS: String = "today_class"

/** The next class's "Take attendance". */
const val TAG_TODAY_RECORD: String = "today_record"

/** A class row's Marks button. */
const val TAG_TODAY_MARKS: String = "today_marks"

/** "Review all" on the payments to check. */
const val TAG_TODAY_SEE_ALL: String = "today_see_all"

/** A waiting payment previewed on Today. */
const val TAG_TODAY_VERIFY_ROW: String = "today_verify_row"

/** The first-run checklist. */
const val TAG_TODAY_FIRST_RUN: String = "today_first_run"

/** The outstanding card's late / not-late bar. */
const val TAG_TODAY_OWED_BAR: String = "today_owed_bar"

/** A cancelled class's notice over the day. */
const val TAG_TODAY_NOTICE: String = "today_notice"

/** The next class's highlighted row. */
const val TAG_TODAY_NEXT: String = "today_next"

/** The first run's payment-methods step. */
const val TAG_TODAY_STEP_PAID: String = "today_step_paid"

/** The first run's hub step. */
const val TAG_TODAY_STEP_HUB: String = "today_step_hub"

/**
 * What the first run's later steps open.
 *
 * @property onPaymentMethods Opens the payment methods
 * @property onHubListing Opens the hub listing
 */
data class TodaySetupActions(
    val onPaymentMethods: () -> Unit = {},
    val onHubListing: () -> Unit = {},
)

/**
 * T1: the teacher's day (T-Today-M) — today's classes in time order
 * with the next one highlighted and its one action, the payments waiting
 * to be checked, and what is owed, how much of it late.
 *
 * Every figure, every "next", every "in 35 min" and every status is the
 * server's; the screen formats them and decides nothing [TC-9].
 *
 * @param state What to render
 * @param onOpenDues Called to open Dues
 * @param onRecord Called with a class to open: "Take attendance", or a tap on its row
 * @param onMarks Called with an exam id to enter marks
 * @param onVerifyAll Called to open the payments to check
 * @param onOpenPayment Called with a waiting payment to open
 * @param onCreateBatch Called to start the first batch
 * @param onRetry Called to read the day again
 * @param modifier The layout modifier
 * @param bottomBar The teacher's tab bar
 * @param pending Topics saved on the phone and not yet sent, by class
 * @param notice A line to show above the day
 * @param barActions Icons at the bar's end, such as the inbox bell
 * @param refreshing Whether a pull-to-refresh is in flight
 * @param onRefresh What pulling down does
 * @param setup What the first run's later steps open
 * @param snackbarHostState Where a returning class's result is said
 */
@Composable
fun TodayScreen(
    state: TodayUiState,
    onOpenDues: () -> Unit,
    onRecord: (ClassRow) -> Unit,
    onMarks: (String) -> Unit,
    onVerifyAll: () -> Unit,
    onOpenPayment: (String) -> Unit,
    onCreateBatch: () -> Unit,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
    bottomBar: @Composable () -> Unit = {},
    pending: Map<String, String> = emptyMap(),
    notice: @Composable () -> Unit = {},
    barActions: @Composable RowScope.() -> Unit = {},
    refreshing: Boolean = false,
    onRefresh: (() -> Unit)? = null,
    setup: TodaySetupActions = TodaySetupActions(),
    snackbarHostState: SnackbarHostState? = null,
) {
    val date =
        when (state) {
            is TodayUiState.Loaded -> state.date
            is TodayUiState.FirstRun -> state.date
            else -> null
        }
    ScreenScaffold(
        title = stringResource(R.string.today_title),
        subtitle = date?.let(::dayHeading),
        modifier = modifier,
        bottomBar = bottomBar,
        actions = barActions,
        refreshing = refreshing,
        onRefresh = onRefresh,
        snackbarHostState = snackbarHostState,
    ) {
        notice()
        StateFade(state, spacing = Spacing.screen) { shown ->
            when (shown) {
                TodayUiState.Loading -> {
                    Section(stringResource(R.string.today_classes))
                    SkeletonList(rows = 2)
                    Section(stringResource(R.string.today_to_verify))
                    SkeletonList(rows = 2)
                    // The Outstanding card's place, held at its size (T1).
                    ShikkhokCard {
                        SkeletonBlock(widthFraction = 0.4f, height = 12.dp)
                        SkeletonBlock(widthFraction = 0.6f, height = 28.dp)
                    }
                }
                is TodayUiState.FirstRun -> FirstRun(shown.outstanding, onCreateBatch, setup)
                is TodayUiState.Loaded -> {
                    // Offline (T1): the day stays; recording still works
                    // and queues, approving waits for a connection.
                    if (shown.offline) {
                        Banner(
                            title = stringResource(R.string.offline_title),
                            body = stringResource(R.string.today_offline_body),
                            tone = BannerTone.NEUTRAL,
                            modifier = Modifier.testTag(TAG_TODAY_OFFLINE),
                        )
                    }
                    Day(shown, pending, TodayActions(onOpenDues, onRecord, onMarks, onVerifyAll, onOpenPayment))
                }
                is TodayUiState.Failed ->
                    ErrorCard(
                        title = stringResource(R.string.today_load_failed),
                        body = stringResource(MessageKeys.resolve(shown.messageKey)),
                        retryLabel = stringResource(R.string.roster_retry).takeIf { shown.retryable },
                        onRetry = onRetry.takeIf { shown.retryable },
                    )
            }
        }
    }
}

/** What the loaded day's controls call. */
private data class TodayActions(
    val onOpenDues: () -> Unit,
    val onRecord: (ClassRow) -> Unit,
    val onMarks: (String) -> Unit,
    val onVerifyAll: () -> Unit,
    val onOpenPayment: (String) -> Unit,
)

/**
 * The loaded day, top to bottom as T-Today-M orders it: notices, the
 * agenda, the payments to check, then what is owed.
 *
 * @param state The day
 * @param pending Topics saved on the phone and not yet sent, by class
 * @param actions What the controls call
 */
@Composable
private fun ColumnScope.Day(state: TodayUiState.Loaded, pending: Map<String, String>, actions: TodayActions) {
    // **Notices**: a class called off today, said once at the top, so a
    // teacher glancing at the screen does not walk to a cancelled class.
    state.classes.filter { it.status == ClassStatus.CANCELLED }.forEach { row ->
        Banner(
            title = stringResource(R.string.today_cancelled_banner, titleOf(row), clock(row.startTime)),
            tone = BannerTone.INFO,
            modifier = Modifier.testTag(TAG_TODAY_NOTICE),
        )
    }

    Section(stringResource(R.string.today_classes_count, Numerals.count(state.classes.size)))
    if (state.classes.isEmpty()) {
        Quiet(stringResource(R.string.today_no_classes))
    } else {
        RowCard {
            state.classes.forEachIndexed { index, row ->
                if (index > 0) Divider()
                AgendaRow(row, pending[row.sessionId], actions.onRecord, actions.onMarks)
            }
        }
    }

    Section(stringResource(R.string.today_to_verify_count, Numerals.count(state.toVerifyCount)))
    if (state.toVerify.isEmpty()) {
        Quiet(stringResource(R.string.today_nothing_to_verify))
    } else {
        RowCard {
            state.toVerify.forEachIndexed { index, card ->
                if (index > 0) Divider()
                VerifyPreviewRow(card) { actions.onOpenPayment(card.submissionId) }
            }
        }
    }
    if (state.toVerifyCount > 0) {
        SecondaryButton(
            stringResource(R.string.today_review_payments),
            actions.onVerifyAll,
            Modifier.fillMaxWidth().testTag(TAG_TODAY_SEE_ALL),
        )
    }

    OwedCard(state.owed, state.dues, actions.onOpenDues)
}

/**
 * The outstanding card: the total, the overdue chip, and the server's
 * groups as a bar in which "not late yet" has its own visible grey, so a
 * bar that is mostly not-late reads so. Opens Dues.
 *
 * @param owed The totals
 * @param dues The dues groups, or null when they could not be read
 * @param onOpen Called when tapped
 */
@Composable
private fun OwedCard(owed: OwedSummary, dues: DuesSummary?, onOpen: () -> Unit) {
    ShikkhokCard(Modifier.testTag(TAG_TODAY_OWED), onClick = onOpen) {
        Text(
            stringResource(R.string.today_outstanding, Numerals.count(owed.batchCount)),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.asHeading(),
        )
        Text(Numerals.money(owed.total), style = MoneyLead)
        if (owed.showOverdue) {
            PaymentStateChip(
                PaymentState.OVERDUE,
                stringResource(
                    R.string.today_overdue,
                    Numerals.money(owed.overdue),
                    Numerals.count(owed.overdueStudents),
                ),
                compact = true,
            )
        }
        if (dues != null && dues.groups.isNotEmpty()) {
            Text(
                stringResource(R.string.today_students_owe, Numerals.count(dues.count)),
                style = BodyCompact,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            OwedBar(dues.groups)
            dues.groups.forEach { Legend(it) }
        }
        Text(
            stringResource(R.string.today_see_who_owes),
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
            color = MaterialTheme.colorScheme.primary,
            modifier = Modifier.padding(top = Spacing.iconLabel),
        )
    }
}

/**
 * The stacked bar, each part as wide as the server's share.
 *
 * @param groups The server's groups
 */
@Composable
private fun OwedBar(groups: List<DuesGroupTotal>) {
    fun countOf(kind: DuesGroupKind): String = Numerals.count(groups.firstOrNull { it.kind == kind }?.count ?: 0)
    val description =
        stringResource(
            R.string.dues_bar_description,
            countOf(DuesGroupKind.OVER_30),
            countOf(DuesGroupKind.LATE),
            countOf(DuesGroupKind.NOT_LATE),
        )
    Row(
        Modifier
            .fillMaxWidth()
            .padding(vertical = Spacing.iconLabel)
            .height(12.dp)
            .semantics { contentDescription = description }
            .testTag(TAG_TODAY_OWED_BAR),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        groups.filter { it.share > 0 }.forEach { group ->
            Swatch(group.kind, Modifier.weight(group.share.toFloat()).height(12.dp))
        }
    }
}

/**
 * One legend line: swatch, the group and its count, its total.
 *
 * @param group The group
 */
@Composable
private fun Legend(group: DuesGroupTotal) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 24.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(Spacing.tight),
    ) {
        Swatch(group.kind, Modifier.size(12.dp))
        Text(
            stringResource(
                R.string.dues_legend,
                stringResource(groupLabel(group.kind)),
                stringResource(R.string.dues_students, Numerals.count(group.count)),
            ),
            style = BodyCompact,
            modifier = Modifier.weight(1f),
        )
        Text(Numerals.money(group.total), style = BodyCompact.copy(fontWeight = FontWeight.Bold))
    }
}

/**
 * A group's colour: solid red, the late red, or the visible not-late grey.
 *
 * @param kind The group
 * @param modifier Its size
 */
@Composable
private fun Swatch(kind: DuesGroupKind, modifier: Modifier) {
    val shape = RoundedCornerShape(3.dp)
    val fill =
        when (kind) {
            DuesGroupKind.OVER_30 -> MaterialTheme.colorScheme.error
            DuesGroupKind.LATE -> MaterialTheme.statusColors.lateSwatch
            DuesGroupKind.NOT_LATE -> MaterialTheme.statusColors.dueSwatch
        }
    Box(modifier.background(fill, shape))
}

/**
 * A group's name; "not late yet" is the design's own words.
 *
 * @param kind The group
 * @return Its string resource
 */
private fun groupLabel(kind: DuesGroupKind): Int =
    when (kind) {
        DuesGroupKind.OVER_30 -> R.string.dues_group_over_30
        DuesGroupKind.LATE -> R.string.dues_group_late
        DuesGroupKind.NOT_LATE -> R.string.today_not_late
    }

/**
 * One class in the agenda. **The next class carries the one action**,
 * "Take attendance"; every other class is itself the way into its
 * screen, so no row has two controls going to the same place. A
 * cancelled class is not a link: there is nothing left to do with it.
 *
 * @param row The class
 * @param unsent A topic saved on the phone and not yet sent, if any
 * @param onOpen Called to open it
 * @param onMarks Called with its exam id
 */
@Composable
private fun AgendaRow(row: ClassRow, unsent: String?, onOpen: (ClassRow) -> Unit, onMarks: (String) -> Unit) {
    val cancelled = row.status == ClassStatus.CANCELLED
    val recorded = row.status == ClassStatus.HELD || row.topic != null
    val next = row.isNext && !cancelled && !recorded && unsent == null
    if (next) {
        NextRow(row, onOpen, onMarks)
        return
    }
    val title = titleOf(row)
    ListRow(
        Modifier
            .then(
                if (cancelled) {
                    Modifier
                } else {
                    Modifier.clickable(
                        role = Role.Button,
                        onClickLabel = stringResource(R.string.today_open_class, title),
                        onClick = { onOpen(row) },
                    )
                },
            ).testTag(TAG_TODAY_CLASS),
    ) {
        TimeColumn(row.startTime)
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (unsent != null) {
                Text(
                    stringResource(R.string.today_saved_not_sent),
                    style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (unsent.isNotBlank()) {
                    Text(
                        Numerals.freeText(unsent),
                        style = MaterialTheme.typography.bodySmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            } else {
                ClassStatusLine(row, cancelled)
            }
        }
        when {
            cancelled -> StatusBadge(stringResource(R.string.today_cancelled), BadgeTone.NEUTRAL)
            row.examId != null -> MarksButton(row.examId, onMarks)
            recorded -> StatusBadge(stringResource(R.string.class_recorded), BadgeTone.SUCCESS)
        }
    }
}

/**
 * The next class: highlighted, with when it starts, and "Take attendance".
 *
 * @param row The class
 * @param onOpen Called to open it
 * @param onMarks Called with its exam id
 */
@Composable
private fun NextRow(row: ClassRow, onOpen: (ClassRow) -> Unit, onMarks: (String) -> Unit) {
    val colors = MaterialTheme.colorScheme
    Column(
        Modifier
            .fillMaxWidth()
            .background(colors.primaryContainer.copy(alpha = NEXT_TINT))
            .border(2.dp, colors.primary, MaterialTheme.shapes.medium)
            .padding(Spacing.screen)
            .testTag(TAG_TODAY_NEXT),
        verticalArrangement = Arrangement.spacedBy(Spacing.tight),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(Spacing.listItem)) {
            TimeColumn(row.startTime)
            Column(Modifier.weight(1f)) {
                row.startsInMinutes?.let {
                    Text(
                        stringResource(R.string.today_next_in, Numerals.count(it)),
                        style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                        color = colors.primary,
                    )
                }
                Text(titleOf(row), style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold))
                Text(
                    listOfNotNull(
                        rangeOf(row),
                        row.examTitle?.let { stringResource(R.string.today_exam, Numerals.freeText(it)) },
                    ).joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.onSurfaceVariant,
                )
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(Spacing.tight)) {
            PrimaryButton(
                stringResource(R.string.record_take_attendance),
                { onOpen(row) },
                Modifier.weight(1f).testTag(TAG_TODAY_RECORD),
            )
            row.examId?.let { MarksButton(it, onMarks) }
        }
    }
}

/**
 * The tonal "Marks" button of a class with an exam today.
 *
 * @param examId The exam
 * @param onMarks Called with it
 */
@Composable
private fun MarksButton(examId: String, onMarks: (String) -> Unit) {
    TonalButton(stringResource(R.string.today_marks), { onMarks(examId) }, Modifier.testTag(TAG_TODAY_MARKS))
}

/**
 * The line under a class: its topic, its exam, or that it is not recorded.
 *
 * @param row The class
 * @param cancelled Whether it was called off
 */
@Composable
private fun ClassStatusLine(row: ClassRow, cancelled: Boolean) {
    val small = MaterialTheme.typography.bodySmall
    val quiet = MaterialTheme.colorScheme.onSurfaceVariant
    val line =
        when {
            cancelled -> rangeOf(row)
            row.topic != null -> listOf(rangeOf(row), Numerals.freeText(row.topic)).joinToString(" · ")
            row.examTitle != null ->
                listOf(rangeOf(row), stringResource(R.string.today_exam, Numerals.freeText(row.examTitle)))
                    .joinToString(" · ")
            row.status == ClassStatus.HELD -> rangeOf(row)
            else -> listOf(rangeOf(row), stringResource(R.string.today_not_recorded)).joinToString(" · ")
        }
    Text(line, style = small, color = quiet, maxLines = 2, overflow = TextOverflow.Ellipsis)
}

/** "পদার্থবিজ্ঞান · Batch A": the subject, where set, and the batch. */
private fun titleOf(row: ClassRow): String =
    listOfNotNull(row.subjectName, row.batchName).joinToString(" · ") { Numerals.freeText(it) }

/** "4:00 pm–5:30 pm", or the start alone. */
@Composable
private fun rangeOf(row: ClassRow): String {
    val start = clock(row.startTime)
    return row.endTime?.let { stringResource(R.string.today_time_range, start, clock(it)) } ?: start
}

/**
 * A time as the app writes it, in Latin digits; a malformed time is shown
 * as sent rather than crashing the day (audit, Today).
 *
 * @param hhmm `HH:MM`
 * @return `4:00 pm`
 */
private fun clock(hhmm: String): String = runCatching { displayTime(hhmm) }.getOrDefault(hhmm)

/**
 * The 56dp time column: `4:00` over `pm`.
 *
 * @param hhmm The start, `HH:MM`
 */
@Composable
private fun TimeColumn(hhmm: String) {
    val shown = clock(hhmm)
    Column(Modifier.width(56.dp)) {
        Text(
            shown.substringBefore(' '),
            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
        )
        if (' ' in shown) {
            Text(
                shown.substringAfter(' '),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

/**
 * A payment waiting, as Today previews it; opens that payment.
 *
 * @param card The claim
 * @param onOpen Called when tapped
 */
@Composable
private fun VerifyPreviewRow(card: ReviewCard, onOpen: () -> Unit) {
    ListRow(Modifier.testTag(TAG_TODAY_VERIFY_ROW).clickable(role = Role.Button, onClick = onOpen)) {
        Box(
            Modifier.size(40.dp).background(MaterialTheme.colorScheme.surfaceContainerHigh, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Text(card.displayName.trim().take(1), style = MaterialTheme.typography.titleMedium)
        }
        Column(Modifier.weight(1f)) {
            // Two lines and an ellipsis, never a silent clip: at the largest
            // text size a one-line clip dropped a payer's surname whole
            // ("Rifat Saha" drew as "Rifat"), and the name is what the
            // teacher checks the payment against. Found by the screenshot
            // tests (core/screenshot).
            Text(
                Numerals.freeText(card.displayName),
                style = MaterialTheme.typography.titleMedium,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                "${methodName(card)} · ${monthYear(card.period)} · ${ago(card.submittedAt)}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Column(horizontalAlignment = Alignment.End) {
            Text(
                Numerals.money(card.totalAmount),
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
            )
            Text(
                if (card.comparison == Comparison.MATCHES) {
                    stringResource(R.string.today_matches_fee)
                } else {
                    stringResource(R.string.today_of_fee, Numerals.money(card.owedTogether))
                },
                style = MaterialTheme.typography.bodySmall,
                color =
                    if (card.comparison == Comparison.SHORT) {
                        MaterialTheme.statusColors.partialInk
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    },
                textAlign = TextAlign.End,
            )
        }
    }
}

/**
 * Where a waiting payment was sent: the service or bank, else cash.
 *
 * @param card The payment
 * @return The name to show on its row
 */
@Composable
private fun methodName(card: ReviewCard): String = card.method.provider ?: stringResource(R.string.verify_method_cash)

/**
 * The first run (T-Today-Empty-M): a checklist of three steps and one
 * optional, the first one current.
 *
 * The outstanding total stays at the foot, as the server reports it, so
 * the screen has the same shape it will have once batches exist.
 *
 * @param outstanding The server's total owed, or null to leave it out
 * @param onCreateBatch Called to start the first batch
 * @param setup What the later steps open
 */
@Composable
private fun FirstRun(outstanding: Money?, onCreateBatch: () -> Unit, setup: TodaySetupActions) {
    ShikkhokCard(Modifier.testTag(TAG_TODAY_FIRST_RUN)) {
        Text(
            stringResource(R.string.today_setup_title),
            style = MaterialTheme.typography.titleMedium,
            modifier = Modifier.asHeading(),
        )
        Text(
            stringResource(R.string.today_setup_body),
            style = BodyCompact,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Step(1, stringResource(R.string.today_step_batch), stringResource(R.string.today_step_one), current = true) {
            PrimaryButton(stringResource(R.string.today_create_batch), onCreateBatch)
        }
        Step(2, stringResource(R.string.today_step_students), stringResource(R.string.today_step_two)) {
            Text(
                stringResource(R.string.today_step_students_after),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Step(3, stringResource(R.string.today_step_paid), stringResource(R.string.today_step_paid_body)) {
            SecondaryButton(
                stringResource(R.string.today_step_paid_action),
                setup.onPaymentMethods,
                Modifier.testTag(TAG_TODAY_STEP_PAID),
            )
        }
        val hub = stringResource(R.string.today_step_hub)
        Step(4, hub, stringResource(R.string.today_step_hub_body), optional = true) {
            TextAction(
                stringResource(R.string.today_step_hub_action),
                setup.onHubListing,
                Modifier.testTag(TAG_TODAY_STEP_HUB),
            )
        }
    }
    Section(stringResource(R.string.today_classes))
    Quiet(stringResource(R.string.today_agenda_empty))
    Section(stringResource(R.string.today_to_verify))
    Quiet(stringResource(R.string.today_to_verify_empty))
    outstanding?.let { total ->
        Section(stringResource(R.string.today_outstanding_title))
        ShikkhokCard(Modifier.testTag(TAG_TODAY_FIRST_RUN_OUTSTANDING)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(stringResource(R.string.today_total_owed), style = BodyCompact, modifier = Modifier.weight(1f))
                Text(Numerals.money(total), style = MaterialTheme.typography.titleMedium)
            }
        }
    }
}

/**
 * One checklist step: its number in a bubble (filled when current), its
 * title, what it means, and its action.
 *
 * @param number The step's number
 * @param title What the step is
 * @param body What it means
 * @param current Whether it is the step to do now
 * @param optional Whether it can be skipped
 * @param action Its action
 */
@Composable
private fun Step(
    number: Int,
    title: String,
    body: String,
    current: Boolean = false,
    optional: Boolean = false,
    action: @Composable () -> Unit,
) {
    val colors = MaterialTheme.colorScheme
    Row(Modifier.padding(top = Spacing.tight), horizontalArrangement = Arrangement.spacedBy(Spacing.listItem)) {
        Box(
            Modifier.size(28.dp).background(if (current) colors.primary else colors.surfaceContainerHigh, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                Numerals.count(number),
                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                color = if (current) colors.onPrimary else colors.onSurfaceVariant,
            )
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(Spacing.iconLabel)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(Spacing.tight),
            ) {
                Text(title, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold))
                if (optional) StatusBadge(stringResource(R.string.today_optional), BadgeTone.NEUTRAL)
            }
            Text(body, style = BodyCompact, color = colors.onSurfaceVariant)
            action()
        }
    }
}

/** The offline banner over this session's day. */
const val TAG_TODAY_OFFLINE: String = "today_offline"

/** The first run's outstanding card. */
const val TAG_TODAY_FIRST_RUN_OUTSTANDING: String = "today_first_run_outstanding"

/** How strongly the next class's row is tinted. */
private const val NEXT_TINT = 0.45f

/**
 * A section heading.
 *
 * @param text The heading
 */
@Composable
private fun Section(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.fillMaxWidth().heightIn(min = 32.dp).padding(top = 4.dp).asHeading(),
    )
}

/**
 * A quiet line explaining an empty section.
 *
 * @param text The line
 */
@Composable
private fun Quiet(text: String) {
    Text(text, style = BodyCompact, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

/**
 * A white card holding rows separated by inset dividers.
 *
 * @param content The rows
 */
@Composable
private fun RowCard(content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.surface, MaterialTheme.shapes.medium),
        content = content,
    )
}

/**
 * A 72dp row inside a [RowCard].
 *
 * @param modifier The layout modifier
 * @param content The row's contents
 */
@Composable
private fun ListRow(modifier: Modifier = Modifier, content: @Composable RowScope.() -> Unit) {
    Row(
        modifier
            .fillMaxWidth()
            .heightIn(min = 72.dp)
            .padding(start = 16.dp, end = 12.dp, top = 10.dp, bottom = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        content = content,
    )
}

/** The divider between rows, inset from the left as the boards draw it. */
@Composable
private fun Divider() {
    HorizontalDivider(Modifier.padding(start = 16.dp), color = MaterialTheme.colorScheme.surfaceContainerHigh)
}
