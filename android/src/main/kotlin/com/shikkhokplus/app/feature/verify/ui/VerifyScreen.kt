package com.shikkhokplus.app.feature.verify.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.Banner
import com.shikkhokplus.app.core.designsystem.BannerTone
import com.shikkhokplus.app.core.designsystem.EmptyState
import com.shikkhokplus.app.core.designsystem.ErrorCard
import com.shikkhokplus.app.core.designsystem.InlineErrorBanner
import com.shikkhokplus.app.core.designsystem.ListRow
import com.shikkhokplus.app.core.designsystem.ListScreenScaffold
import com.shikkhokplus.app.core.designsystem.ListSection
import com.shikkhokplus.app.core.designsystem.PaymentState
import com.shikkhokplus.app.core.designsystem.PaymentStateChip
import com.shikkhokplus.app.core.designsystem.PrimaryButton
import com.shikkhokplus.app.core.designsystem.RowAvatar
import com.shikkhokplus.app.core.designsystem.SectionHeading
import com.shikkhokplus.app.core.designsystem.SkeletonList
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.StateFade
import com.shikkhokplus.app.core.designsystem.statusColors
import com.shikkhokplus.app.core.designsystem.listSection
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.ui.ago
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.verify.Comparison
import com.shikkhokplus.app.feature.verify.MethodKind
import com.shikkhokplus.app.feature.verify.PrimaryAction
import com.shikkhokplus.app.feature.verify.RecentRow
import com.shikkhokplus.app.feature.verify.ReviewCard
import com.shikkhokplus.app.feature.verify.VerifyUiState

/** One payment row in the queue. */
const val TAG_VERIFY_CARD: String = "verify_card"

/** The empty state. */
const val TAG_VERIFY_ALL_CAUGHT_UP: String = "verify_all_caught_up"

/**
 * R1: payments waiting for the teacher to check.
 *
 * Every amount and comparison is the server's; a row names them and
 * opens the payment [TC-9]. **One row per payment** (declutter): who,
 * the method and TrxID to match against the teacher's own SMS, the
 * amount and the server's verdict on it. Approve sits under a row only
 * when the payment matches exactly and its TrxID is new; anything else
 * is decided on the payment, a tap away. **A stale queue keeps its cards** — a
 * refresh that failed says so above them — but holds Approve back and
 * says why, because a decision must never be made against figures that
 * may have moved (v2).
 *
 * @param state What to render
 * @param onBack Called to leave
 * @param onOpen Called with the payment to review
 * @param onRetry Called to read the queue again
 * @param modifier The layout modifier
 * @param refreshing Whether a pull-to-refresh is in flight
 * @param onRefresh Called by a pull, and by the stale banner's Retry
 * @param decisions What the cards' own buttons do (T4)
 * @param header Fixed above the queue: the Money tab's segments when this
 *   is that tab's first view (v2); nothing by default
 * @param snackbarHostState Where a decision's result toast appears
 * @param selected The payment open beside the queue on a tablet, or null
 */
@Composable
fun VerifyScreen(
    state: VerifyUiState,
    onBack: (() -> Unit)?,
    onOpen: (String) -> Unit,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
    refreshing: Boolean = false,
    onRefresh: (() -> Unit)? = null,
    decisions: QueueDecisions = QueueDecisions(),
    header: @Composable ColumnScope.() -> Unit = {},
    snackbarHostState: SnackbarHostState? = null,
    selected: String? = null,
) {
    ListScreenScaffold(
        title = stringResource(R.string.verify_title),
        subtitle = subtitleOf(state),
        header = header,
        onBack = onBack,
        modifier = modifier,
        refreshing = refreshing,
        onRefresh = onRefresh,
        snackbarHostState = snackbarHostState,
    ) {
        StateFade(state, spacing = Spacing.tight, modifier = Modifier.fillMaxSize()) { shown ->
            when (shown) {
                VerifyUiState.Loading -> SkeletonList(rows = 3)

                is VerifyUiState.Waiting ->
                    LazyColumn {
                        shown.staleKey?.let { key ->
                            item {
                                InlineErrorBanner(
                                    title = stringResource(R.string.verify_stale_title),
                                    body =
                                        stringResource(MessageKeys.resolve(key)) + " " +
                                            stringResource(R.string.verify_stale_note),
                                    onRetry = onRefresh,
                                    modifier = Modifier.padding(bottom = 12.dp).testTag(TAG_VERIFY_STALE),
                                )
                            }
                        }
                        decisions.errorKey?.let { key ->
                            item {
                                Banner(
                                    title = stringResource(MessageKeys.resolve(key)),
                                    tone = BannerTone.ERROR,
                                    modifier = Modifier.padding(bottom = 12.dp),
                                )
                            }
                        }
                        listSection(
                            key = "waiting",
                            items = shown.pending,
                            itemKey = { it.submissionId },
                            heading = {},
                        ) { card ->
                            QueueRow(
                                card = card,
                                decisions = decisions,
                                stale = shown.stale,
                                selected = card.submissionId == selected,
                            ) { onOpen(card.submissionId) }
                        }
                        if (shown.recent.isNotEmpty()) {
                            listSection(
                                key = "decided",
                                items = shown.recent,
                                itemKey = { it.submissionId },
                                heading = {
                                    SectionHeading(
                                        stringResource(R.string.verify_decided_today),
                                        count = shown.recent.size,
                                    )
                                },
                            ) { row -> RecentRowItem(row) { onOpen(row.submissionId) } }
                        }
                    }

                // Scrollable so a pull works here: "all caught up" is the
                // state a teacher waiting for a payment pulls on.
                is VerifyUiState.AllCaughtUp ->
                    Column(
                        Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        EmptyState(
                            title = stringResource(R.string.verify_all_caught_up),
                            body = stringResource(R.string.verify_all_caught_up_body),
                            modifier = Modifier.testTag(TAG_VERIFY_ALL_CAUGHT_UP),
                        )
                        if (shown.recent.isNotEmpty()) {
                            ListSection(
                                title = stringResource(R.string.verify_decided_today),
                                items = shown.recent,
                                count = shown.recent.size,
                            ) { row -> RecentRowItem(row) { onOpen(row.submissionId) } }
                        }
                    }

                is VerifyUiState.Failed ->
                    ErrorCard(
                        title = stringResource(R.string.verify_load_failed),
                        body = stringResource(MessageKeys.resolve(shown.messageKey)),
                        retryLabel = stringResource(R.string.roster_retry).takeIf { shown.retryable },
                        onRetry = onRetry.takeIf { shown.retryable },
                    )
            }
        }
    }
}

/** The banner over a stale queue. Not user-visible text. */
const val TAG_VERIFY_STALE: String = "verify_stale"

/** Why a stale card's Approve is off. Not user-visible text. */
const val TAG_VERIFY_CARD_STALE_REASON: String = "verify_card_stale_reason"

/**
 * The bar's subtitle: how many wait, or that nothing does.
 *
 * @param state The screen state
 * @return The subtitle, or null while loading
 */
@Composable
private fun subtitleOf(state: VerifyUiState): String? =
    when (state) {
        is VerifyUiState.Waiting -> stringResource(R.string.verify_waiting, Numerals.count(state.pending.size))
        is VerifyUiState.AllCaughtUp -> stringResource(R.string.verify_nothing_waiting)
        VerifyUiState.Loading -> stringResource(R.string.verify_checking)
        is VerifyUiState.Failed -> null
    }

/**
 * One waiting payment as a list row: who, how it came and its TrxID, the
 * amount and the server's verdict in Today's words, with Approve under it when that is
 * the whole decision.
 *
 * The meta line leads with the TrxID because it is what the teacher checks
 * against their own bKash or Nagad SMS before approving from the list;
 * cash has none, so it says when the payment was reported instead. A
 * reused TrxID is the row's exception line, in the error colour, and
 * such a payment is never approved from the list.
 *
 * @param card The payment
 * @param decisions What Approve does
 * @param stale Whether the queue failed to refresh
 * @param selected Whether it is the payment open beside the queue
 * @param onClick Called to open it
 */
@Composable
private fun QueueRow(
    card: ReviewCard,
    decisions: QueueDecisions,
    stale: Boolean,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val shade = if (selected) Modifier.background(MaterialTheme.colorScheme.secondaryContainer) else Modifier
    val verdict = verdictOf(card)
    val verdictInk =
        if (card.comparison == Comparison.SHORT) MaterialTheme.statusColors.partialInk
        else MaterialTheme.colorScheme.onSurfaceVariant
    Column(shade) {
        ListRow(
            modifier = Modifier.testTag(TAG_VERIFY_CARD),
            primary = Numerals.freeText(card.displayName),
            meta = queueMeta(card),
            flag = checkLine(card).takeIf { card.duplicate != null },
            leading = { RowAvatar(card.displayName) },
            trailing = {
                Text(
                    Numerals.money(card.totalAmount),
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                )
                verdict?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = verdictInk, textAlign = TextAlign.End)
                }
            },
            onClick = onClick,
            onClickLabel = stringResource(R.string.verify_review_payment),
        )
        val approve = decisions.onApprove
        if (card.primaryAction == PrimaryAction.APPROVE && approve != null) {
            Column(
                Modifier.padding(start = APPROVE_INSET, end = 12.dp, bottom = 12.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                PrimaryButton(
                    text = primaryLabel(card),
                    onClick = { approve(card) },
                    enabled = decisions.deciding == null && !stale,
                    compact = true,
                    modifier = Modifier.testTag(TAG_VERIFY_CARD_APPROVE),
                )
                if (stale) {
                    Text(
                        stringResource(R.string.verify_needs_connection),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.testTag(TAG_VERIFY_CARD_STALE_REASON),
                    )
                }
            }
        }
    }
}

/** Approve lines up under the name: the row's start padding, the avatar and its gap. */
private val APPROVE_INSET = 68.dp

/**
 * The meta line: the TrxID, then how the payment came; with no TrxID
 * (cash), how it came and when it was reported. "TrxID BJK40OQ1IL ·
 * bKash", "Cash · 1 d ago". The TrxID leads so that a line cut short at
 * the largest text size still keeps it.
 *
 * @param card The payment
 * @return The line
 */
@Composable
private fun queueMeta(card: ReviewCard): String {
    val method =
        when (card.method.kind) {
            MethodKind.CASH -> stringResource(R.string.verify_method_cash)
            else -> card.method.provider?.let(Numerals::freeText)
        }
    val trx = card.transactionId?.let { stringResource(R.string.verify_queue_trx, Numerals.transactionId(it)) }
    val parts = if (trx != null) listOf(trx, method) else listOf(method, ago(card.submittedAt))
    return parts.filterNotNull().joinToString(" · ")
}

/**
 * The server's verdict under the amount, as Today words it: "matches
 * fee", "৳400 short", "৳300 over"; none for a reused TrxID, whose
 * exception line says it.
 *
 * @param card The payment
 * @return The words, or null
 */
@Composable
private fun verdictOf(card: ReviewCard): String? =
    when {
        card.duplicate != null -> null
        card.comparison == Comparison.MATCHES -> stringResource(R.string.today_matches_fee)
        card.comparison == Comparison.SHORT ->
            stringResource(R.string.verify_line_short, Numerals.money(card.difference))
        else -> stringResource(R.string.verify_line_over, Numerals.money(card.difference))
    }

/**
 * What Approve does on a matching row (T4).
 *
 * @property onApprove Approves a payment as reported, from the queue
 * @property deciding The payment whose approval is in flight, or null
 * @property errorKey Why the last inline approval failed, or null
 */
data class QueueDecisions(
    val onApprove: ((ReviewCard) -> Unit)? = null,
    val deciding: String? = null,
    val errorKey: String? = null,
)

/** A matching payment's one-tap Approve. */
const val TAG_VERIFY_CARD_APPROVE: String = "verify_card_approve"

/**
 * One of today's decisions: who, the batch and amount, and the decision.
 * It opens the payment, which offers "Change decision…".
 *
 * @param row The decision
 * @param onOpen Called to open the payment
 */
@Composable
private fun RecentRowItem(row: RecentRow, onOpen: () -> Unit) {
    ListRow(
        primary = Numerals.freeText(row.displayName),
        meta = "${Numerals.freeText(row.batchName)} · ${Numerals.money(row.amount)}",
        trailing = {
            PaymentStateChip(
                if (row.statusKey == "verify.decision.approved") PaymentState.PAID else PaymentState.DUE,
                stringResource(recentLabel(row.statusKey)),
                compact = true,
            )
        },
        onClick = onOpen,
    )
}

/**
 * A decided row's word: "Paid" or "Rejected".
 *
 * @param key The decision's key from the mapper
 * @return Its string resource
 */
private fun recentLabel(key: String): Int =
    if (key == "verify.decision.rejected") R.string.verify_status_rejected else decisionLabel(key)

/**
 * The label for a payment decision.
 *
 * @param key The decision's key from the mapper
 * @return Its string resource
 */
internal fun decisionLabel(key: String): Int =
    when (key) {
        "verify.decision.approved" -> R.string.verify_decision_approved
        "verify.decision.rejected" -> R.string.verify_decision_rejected
        else -> R.string.verify_decision_pending
    }
