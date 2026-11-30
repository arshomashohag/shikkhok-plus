package com.shikkhokplus.app.feature.dues.ui

import androidx.compose.ui.semantics.Role
import com.shikkhokplus.app.core.designsystem.TAG_CONFIRM
import com.shikkhokplus.app.core.designsystem.ConfirmationSheet
import com.shikkhokplus.app.core.designsystem.FilterChipRow
import com.shikkhokplus.app.core.designsystem.ShikkhokFilterChip
import com.shikkhokplus.app.core.format.monthYear
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.shape.ZeroCornerSize
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.ui.agoMillis
import com.shikkhokplus.app.core.model.Money
import com.shikkhokplus.app.core.designsystem.Banner
import com.shikkhokplus.app.core.designsystem.BannerTone
import com.shikkhokplus.app.core.designsystem.EmptyState
import com.shikkhokplus.app.core.designsystem.ErrorCard
import com.shikkhokplus.app.core.designsystem.ListScreenScaffold
import com.shikkhokplus.app.core.designsystem.MoneyTotal
import com.shikkhokplus.app.core.designsystem.PaymentState
import com.shikkhokplus.app.core.designsystem.PaymentStateChip
import com.shikkhokplus.app.core.designsystem.PrimaryButton
import com.shikkhokplus.app.core.designsystem.ShikkhokCard
import com.shikkhokplus.app.core.designsystem.SkeletonList
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.StateFade
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.designsystem.asHeading
import com.shikkhokplus.app.core.designsystem.statusColors
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.format.monthName
import com.shikkhokplus.app.core.ui.ago
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.dues.DuesBatch
import com.shikkhokplus.app.feature.dues.DuesFilter
import com.shikkhokplus.app.feature.dues.DuesGroupKind
import com.shikkhokplus.app.feature.dues.DuesGroupTotal
import com.shikkhokplus.app.feature.dues.DuesRow
import com.shikkhokplus.app.feature.dues.DuesSummary
import com.shikkhokplus.app.feature.dues.DuesUiState
import com.shikkhokplus.app.feature.dues.RemindState

/** Stable test identifiers. Not user-visible text. */
const val TAG_DUES_LOADING: String = "dues_loading"

/** The good-news empty state: nobody owes anything. */
const val TAG_DUES_EMPTY: String = "dues_empty"

/** The list of people who owe. */
const val TAG_DUES_LIST: String = "dues_list"

/** One person who owes. */
const val TAG_DUES_ROW: String = "dues_row"

/** The amount on one row. */
const val TAG_DUES_AMOUNT: String = "dues_amount"

/** The days-late chip on one row. */
const val TAG_DUES_DAYS: String = "dues_days"

/** The headline card. */
const val TAG_DUES_SUMMARY: String = "dues_summary"

/** A group's heading. */
const val TAG_DUES_GROUP: String = "dues_group"

/** One filter chip. */
const val TAG_DUES_FILTER: String = "dues_filter"

/** The error message. */
const val TAG_DUES_ERROR: String = "dues_error"

/** The retry button, shown only when the server said retryable. */
const val TAG_DUES_RETRY: String = "dues_retry"

/** The "Remind N late students" button. */
const val TAG_DUES_REMIND: String = "dues_remind"

/** The confirmation's send button: the shared confirmation's verb. */
const val TAG_DUES_REMIND_SEND: String = TAG_CONFIRM

/** The result of a reminder. */
const val TAG_DUES_REMIND_RESULT: String = "dues_remind_result"

/**
 * What the screen's buttons do.
 *
 * @property onRetry Load again after a failure
 * @property onFilter Open a filter
 * @property onNarrow Narrow to a batch, or null for all
 * @property onAskRemind Ask to confirm a reminder
 * @property onRemind Send it
 * @property onDismissRemind Close the confirmation or its result
 * @property onOpenSeat Open a row's seat: its fee history and progress
 */
data class DuesActions(
    val onRetry: () -> Unit = {},
    val onRefresh: (() -> Unit)? = null,
    val onFilter: (DuesFilter) -> Unit = {},
    val onNarrow: (DuesBatch?) -> Unit = {},
    val onAskRemind: () -> Unit = {},
    val onRemind: () -> Unit = {},
    val onDismissRemind: () -> Unit = {},
    val onOpenSeat: (DuesRow) -> Unit = {},
)

/**
 * T5: everyone who owes this teacher money, across every batch [FR7.1].
 *
 * **No composable here compares a domain value.** The server decided
 * who appears, in what order, how late each is, which group it is in,
 * every total and every share of the bar, and who a reminder would
 * reach; this renders what it was given [TC-9, D-31].
 *
 * @param state What to render
 * @param actions What the buttons do
 * @param modifier The layout modifier
 * @param bottomBar The navigation bar, supplied by the route so this
 *   screen stays renderable in a test without one
 * @param header Fixed above the list: the Money tab's segments (v2);
 *   nothing by default
 */
@Composable
fun DuesScreen(
    state: DuesUiState,
    actions: DuesActions,
    modifier: Modifier = Modifier,
    bottomBar: @Composable () -> Unit = {},
    refreshing: Boolean = false,
    header: @Composable ColumnScope.() -> Unit = {},
) {
    ListScreenScaffold(
        title = stringResource(R.string.dues_title),
        header = header,
        // "৳48,600 owed · updated 2 min ago" (T5): the total stays in the
        // bar when the summary card scrolls away, and the age says how
        // fresh the figures are.
        subtitle = subtitleOf(state),
        modifier = modifier,
        refreshing = refreshing,
        onRefresh = actions.onRefresh,
        bottomBar = {
            Column {
                if (state is DuesUiState.Loaded && state.summary.remindable > 0) {
                    RemindBar(
                        state.summary.remindable,
                        // Offline, reminding cannot reach anyone.
                        state.remind == RemindState.Sending || state.offline,
                        actions.onAskRemind,
                    )
                }
                bottomBar()
            }
        },
    ) {
        StateFade(state, spacing = Spacing.tight, modifier = Modifier.fillMaxSize()) { shown ->
            when (shown) {
                DuesUiState.Idle -> Unit
                DuesUiState.Loading -> SkeletonList(modifier = Modifier.padding(top = 8.dp).testTag(TAG_DUES_LOADING))
                // Scrollable so a pull works here too: "nobody owes" is
                // exactly when a teacher pulls to see if that changed.
                is DuesUiState.Empty ->
                    Column(
                        Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(Spacing.tight),
                    ) {
                        // T5's empty board keeps "Owed to you ৳0" at the
                        // top, as the server reports it.
                        shown.total?.let { EmptyOwedCard(it) }
                        EmptyState(
                            title = stringResource(R.string.dues_empty_title),
                            body = stringResource(R.string.dues_nobody_owes),
                            modifier = Modifier.padding(top = 8.dp).testTag(TAG_DUES_EMPTY),
                        )
                    }
                is DuesUiState.Loaded -> Loaded(shown, actions)
                is DuesUiState.Failed ->
                    ErrorCard(
                        title = stringResource(MessageKeys.resolve(shown.messageKey)),
                        body = null,
                        modifier = Modifier.padding(top = 8.dp).testTag(TAG_DUES_ERROR),
                        // Offered only where the SERVER said retrying could
                        // work [TC-9].
                        retryLabel = if (shown.retryable) stringResource(R.string.dues_retry) else null,
                        onRetry = if (shown.retryable) actions.onRetry else null,
                    )
            }
        }
    }
}

/**
 * The bar's subtitle once loaded: what is owed, and how fresh it is.
 *
 * @param state What is shown
 * @return The line, or null before the dues load
 */
@Composable
private fun subtitleOf(state: DuesUiState): String? {
    val loaded = state as? DuesUiState.Loaded ?: return null
    val owed = stringResource(R.string.dues_subtitle_owed, Numerals.money(loaded.summary.total))
    return loaded.loadedAt?.let { stringResource(R.string.dues_subtitle_updated, owed, agoMillis(it)) } ?: owed
}

/**
 * The loaded list, under the offline banner when this is the session's
 * earlier copy: headline, filters, then the groups in the server's
 * order.
 *
 * @param state The loaded state
 * @param actions What the buttons do
 */
@Composable
private fun Loaded(state: DuesUiState.Loaded, actions: DuesActions) {
    if (state.offline) {
        Banner(
            title = stringResource(R.string.offline_title),
            body = state.loadedAt?.let { stringResource(R.string.offline_figures_from, agoMillis(it)) },
            tone = BannerTone.NEUTRAL,
            modifier = Modifier.padding(top = 8.dp).testTag(TAG_DUES_OFFLINE),
        )
    }
    RemindOutcome(state.remind, state.summary.remindable, actions)
    // **No `spacedBy` on this list** [L-25]. Each dues row is its own
    // lazy item so a long list composes only what is on screen, and a
    // uniform gap would split a group's card into separate rows. The gap
    // the arrangement gave is written on the items that had it instead.
    LazyColumn(modifier = Modifier.testTag(TAG_DUES_LIST)) {
        item { SummaryCard(state.summary) }
        item { Box(Modifier.padding(top = ITEM_GAP)) { Filters(state, actions) } }
        if (state.rows.isEmpty()) {
            item {
                Text(
                    stringResource(R.string.dues_filter_empty),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = ITEM_GAP + 16.dp, bottom = 16.dp),
                )
            }
        }
        state.summary.groups.forEach { group ->
            val rows = state.rows.filter { it.group == group.kind }
            if (rows.isNotEmpty()) groupSection(group, rows, actions.onOpenSeat)
        }
        item { Box(Modifier.height(ITEM_GAP + 16.dp)) }
    }
}

/** The space between the list's blocks. */
private val ITEM_GAP = 8.dp

/**
 * One group: its heading and total, then its rows in one card.
 *
 * **One lazy item per row, keyed by its seat**, so a group of two
 * hundred students composes the dozen on screen rather than all of them
 * at once, and a row keeps its place when the list reloads. Each row
 * draws its own slice of the card: rounded at the top for the first,
 * at the bottom for the last.
 *
 * @param group The group's total
 * @param rows Its rows, in the server's order
 * @param onOpen Called with the row tapped, to open its seat
 */
private fun LazyListScope.groupSection(group: DuesGroupTotal, rows: List<DuesRow>, onOpen: (DuesRow) -> Unit) {
    item(key = "group-${group.kind}") {
        Row(
            Modifier.fillMaxWidth().padding(top = ITEM_GAP + 6.dp).testTag(TAG_DUES_GROUP),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                stringResource(groupLabel(group.kind)),
                style = GroupHeading,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.asHeading(),
            )
            Text(Numerals.money(group.total), style = GroupHeading, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
    itemsIndexed(rows, key = { _, row -> "row-${group.kind}-${row.enrollmentId}" }) { index, row ->
        val card = MaterialTheme.shapes.medium
        val shape =
            card.copy(
                topStart = if (index == 0) card.topStart else ZeroCornerSize,
                topEnd = if (index == 0) card.topEnd else ZeroCornerSize,
                bottomStart = if (index == rows.lastIndex) card.bottomStart else ZeroCornerSize,
                bottomEnd = if (index == rows.lastIndex) card.bottomEnd else ZeroCornerSize,
            )
        Column(
            Modifier
                .padding(top = if (index == 0) ITEM_GAP else 0.dp)
                .fillMaxWidth()
                .background(MaterialTheme.colorScheme.surface, shape),
        ) {
            if (index > 0) {
                HorizontalDivider(
                    Modifier.padding(start = 16.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                )
            }
            DuesRowItem(row, onOpen)
        }
    }
}

/** The offline banner over this session's figures. */
const val TAG_DUES_OFFLINE: String = "dues_offline"

/**
 * "Owed to you" alone, for the empty board: no groups to draw a bar of.
 *
 * @param total The server's total owed
 */
@Composable
private fun EmptyOwedCard(total: Money) {
    ShikkhokCard(Modifier.padding(top = 8.dp).testTag(TAG_DUES_SUMMARY)) {
        Text(
            stringResource(R.string.dues_owed_to_you),
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Text(Numerals.money(total), style = MoneyTotal)
    }
}

/**
 * "Owed to you", the bar of the three groups, and its legend.
 *
 * @param summary The server's totals
 */
@Composable
private fun SummaryCard(summary: DuesSummary) {
    ShikkhokCard(Modifier.testTag(TAG_DUES_SUMMARY)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
            Column(Modifier.weight(1f)) {
                Text(
                    stringResource(R.string.dues_owed_to_you),
                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(Numerals.money(summary.total), style = MoneyTotal)
            }
            Text(
                stringResource(R.string.dues_students, Numerals.count(summary.count)),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(bottom = 8.dp),
            )
        }
        ShareBar(summary.groups)
        summary.groups.forEach { group -> Legend(group) }
    }
}

/**
 * The stacked bar, each part as wide as the share the server sent.
 *
 * @param groups The groups
 */
@Composable
private fun ShareBar(groups: List<DuesGroupTotal>) {
    fun totalOf(kind: DuesGroupKind): String =
        groups.firstOrNull { it.kind == kind }?.total?.let(Numerals::money).orEmpty()
    val description =
        stringResource(
            R.string.dues_bar_description,
            totalOf(DuesGroupKind.OVER_30),
            totalOf(DuesGroupKind.LATE),
            totalOf(DuesGroupKind.NOT_LATE),
        )
    Row(
        Modifier
            .fillMaxWidth()
            .padding(vertical = 8.dp)
            .height(12.dp)
            .semantics { contentDescription = description },
        // A gap between parts, so each part is judged against the card
        // rather than against its neighbour: the 30+ red and the
        // 1–30 swatch are both 3:1 or better on the card, but not
        // against each other.
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        groups.filter { it.share > 0 }.forEach { group ->
            Swatch(group.kind, Modifier.weight(group.share.toFloat()).height(12.dp))
        }
    }
}

/**
 * One legend line: swatch, label and count, total.
 *
 * @param group The group
 */
@Composable
private fun Legend(group: DuesGroupTotal) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 24.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Swatch(group.kind, Modifier.size(12.dp))
        Text(
            stringResource(R.string.dues_legend, stringResource(groupLabel(group.kind)), Numerals.count(group.count)),
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.weight(1f),
        )
        Text(
            Numerals.money(group.total),
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Bold),
        )
    }
}

/**
 * A group's colour: solid red, pale red, or an outlined blank.
 *
 * @param kind The group
 * @param modifier Its size
 */
@Composable
private fun Swatch(kind: DuesGroupKind, modifier: Modifier) {
    val shape = RoundedCornerShape(3.dp)
    when (kind) {
        DuesGroupKind.OVER_30 -> Box(modifier.background(MaterialTheme.colorScheme.error, shape))
        DuesGroupKind.LATE -> Box(modifier.background(MaterialTheme.statusColors.lateSwatch, shape))
        DuesGroupKind.NOT_LATE ->
            Box(
                modifier
                    .background(MaterialTheme.colorScheme.surface, shape)
                    .border(1.5.dp, MaterialTheme.colorScheme.outline, shape),
            )
    }
}

/**
 * The batch picker and the two filter chips.
 *
 * @param state The loaded state
 * @param actions What the chips do
 */
@Composable
private fun Filters(state: DuesUiState.Loaded, actions: DuesActions) {
    var picking by remember { mutableStateOf(false) }
    // Scrolls sideways rather than squeezing: three chips and a long
    // batch name do not fit a 360dp phone in Bangla.
    FilterChipRow(Modifier.horizontalScroll(rememberScrollState())) {
        Box {
            ShikkhokFilterChip(
                label =
                    (state.batch?.name?.let(Numerals::freeText) ?: stringResource(R.string.dues_filter_all_batches)) +
                        "  ▾",
                selected = state.batch != null,
                onClick = { picking = true },
                modifier = Modifier.testTag(TAG_DUES_FILTER),
            )
            DropdownMenu(expanded = picking, onDismissRequest = { picking = false }) {
                DropdownMenuItem(
                    text = { Text(stringResource(R.string.dues_filter_all_batches)) },
                    onClick = {
                        picking = false
                        actions.onNarrow(null)
                    },
                )
                state.batches.forEach { batch ->
                    DropdownMenuItem(
                        text = { Text(Numerals.freeText(batch.name)) },
                        onClick = {
                            picking = false
                            actions.onNarrow(batch)
                        },
                    )
                }
            }
        }
        ShikkhokFilterChip(
            label = stringResource(R.string.dues_filter_late),
            selected = state.filter == DuesFilter.LATE_ONLY,
            onClick = { actions.onFilter(toggled(state.filter, DuesFilter.LATE_ONLY)) },
            modifier = Modifier.testTag(TAG_DUES_FILTER),
        )
        ShikkhokFilterChip(
            label = stringResource(R.string.dues_filter_not_reminded),
            selected = state.filter == DuesFilter.NOT_REMINDED,
            onClick = { actions.onFilter(toggled(state.filter, DuesFilter.NOT_REMINDED)) },
            modifier = Modifier.testTag(TAG_DUES_FILTER),
        )
    }
}

/**
 * Tapping the open filter closes it.
 *
 * @param current The open filter
 * @param tapped The chip tapped
 * @return The filter to open
 */
private fun toggled(current: DuesFilter, tapped: DuesFilter): DuesFilter =
    if (current == tapped) DuesFilter.ALL else tapped

/**
 * One row: who, which batch and months, the reminder line; the amount
 * and how late. **Every row opens the seat** (v2), where the teacher
 * records a payment or reads the ledger.
 *
 * @param row The row to render
 * @param onOpen Called to open the row's seat
 */
@Composable
private fun DuesRowItem(row: DuesRow, onOpen: (DuesRow) -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 72.dp)
            .clickable(
                role = Role.Button,
                onClickLabel = stringResource(R.string.dues_open_seat),
                onClick = { onOpen(row) },
            )
            .padding(horizontal = 16.dp, vertical = 10.dp)
            .testTag(TAG_DUES_ROW),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(Numerals.freeText(row.displayName), style = MaterialTheme.typography.bodyLarge)
            Text(
                listOfNotNull(Numerals.freeText(row.batchName), monthRange(row)).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            ReminderLine(row)
        }
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                Numerals.money(row.outstanding),
                style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.Bold),
                modifier = Modifier.testTag(TAG_DUES_AMOUNT),
            )
            // **Late is red at any age** (T5 draws 7, 37 and 68 days alike
            // as the overdue chip). Amber is the board's partly-paid chip,
            // and a late row is not partly paid: the dues read carries no
            // such flag, so no row here can honestly be amber.
            row.daysLate?.let { days ->
                PaymentStateChip(
                    PaymentState.OVERDUE,
                    stringResource(R.string.dues_days, Numerals.count(days)),
                    modifier = Modifier.testTag(TAG_DUES_DAYS),
                    compact = true,
                )
            }
        }
    }
}

/**
 * "Reminded 3 d ago", or a loud "Never reminded" for the longest-late
 * group, as the board draws them.
 *
 * @param row The row
 */
@Composable
private fun ReminderLine(row: DuesRow) {
    val reminded = row.lastRemindedAt
    when {
        reminded != null ->
            Text(
                stringResource(R.string.dues_reminded, ago(reminded)),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        row.group == DuesGroupKind.OVER_30 ->
            Text(
                stringResource(R.string.dues_never_reminded),
                style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                color = MaterialTheme.colorScheme.error,
            )
    }
}

/**
 * The months a debt spans, always with the year (v2): `Aug–Oct 2026`,
 * `Nov 2025–Jan 2026`, or one month alone, `Oct 2026`.
 *
 * @param row The row
 * @return The range, or null when the server named no period
 */
internal fun monthRange(row: DuesRow): String? {
    val first = row.oldestUnpaidPeriod ?: return null
    val last = row.latestUnpaidPeriod
    return when {
        last == null || last == first -> monthYear(first)
        first.take(YEAR_LENGTH) == last.take(YEAR_LENGTH) -> "${monthName(first)}–${monthYear(last)}"
        else -> "${monthYear(first)}–${monthYear(last)}"
    }
}

/** `YYYY`, the year part of a period. */
private const val YEAR_LENGTH = 4

/**
 * The bar above the navigation: "Remind N late students".
 *
 * @param count How many seats the server says a reminder would reach
 * @param sending Whether one is on its way
 * @param onClick Called when tapped
 */
@Composable
private fun RemindBar(count: Int, sending: Boolean, onClick: () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.surface)
            .padding(start = 16.dp, end = 16.dp, top = 10.dp, bottom = 16.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        HorizontalDivider(color = MaterialTheme.colorScheme.surfaceContainerHigh)
        PrimaryButton(
            text = stringResource(R.string.dues_remind_button, Numerals.count(count)),
            onClick = onClick,
            enabled = !sending,
            modifier = Modifier.fillMaxWidth().testTag(TAG_DUES_REMIND),
            leading = {
                Icon(painterResource(R.drawable.ic_bell), contentDescription = null, Modifier.size(20.dp))
                Spacer(Modifier.width(8.dp))
            },
        )
        Text(
            stringResource(R.string.dues_remind_where),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/**
 * The confirmation, and what a reminder did.
 *
 * @param remind Where it stands
 * @param count How many seats it would reach
 * @param actions What the buttons do
 */
@Composable
private fun RemindOutcome(remind: RemindState, count: Int, actions: DuesActions) {
    when (remind) {
        RemindState.Confirming -> RemindConfirm(count, actions)
        is RemindState.Sent ->
            Banner(
                title = stringResource(R.string.dues_remind_sent, Numerals.count(remind.sent)),
                modifier = Modifier.padding(top = 8.dp).testTag(TAG_DUES_REMIND_RESULT),
                action = { TextAction(stringResource(R.string.action_ok), actions.onDismissRemind) },
            )
        is RemindState.Failed ->
            Banner(
                title = stringResource(MessageKeys.resolve(remind.messageKey)),
                tone = BannerTone.ERROR,
                modifier = Modifier.padding(top = 8.dp).testTag(TAG_DUES_REMIND_RESULT),
                action = { TextAction(stringResource(R.string.action_ok), actions.onDismissRemind) },
            )
        RemindState.Idle, RemindState.Sending -> Unit
    }
}

/**
 * "Remind N students?", with what they will see.
 *
 * @param count How many seats it would reach
 * @param actions What the buttons do
 */
@Composable
private fun RemindConfirm(count: Int, actions: DuesActions) {
    ConfirmationSheet(
        title = stringResource(R.string.dues_remind_confirm_title, Numerals.count(count)),
        consequence = stringResource(R.string.dues_remind_confirm_body),
        confirmLabel = stringResource(R.string.dues_remind_send),
        onConfirm = actions.onRemind,
        onDismiss = actions.onDismissRemind,
        dismissLabel = stringResource(R.string.dues_not_now),
        extra = {
            Text(
                stringResource(R.string.dues_remind_channel),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        },
    )
}

/**
 * A group's name.
 *
 * @param kind The group
 * @return Its string resource
 */
private fun groupLabel(kind: DuesGroupKind): Int =
    when (kind) {
        DuesGroupKind.OVER_30 -> R.string.dues_group_over_30
        DuesGroupKind.LATE -> R.string.dues_group_late
        DuesGroupKind.NOT_LATE -> R.string.dues_group_not_late
    }

/** The board's group headings: 14/22 bold. */
private val GroupHeading
    @Composable get() = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Bold)
