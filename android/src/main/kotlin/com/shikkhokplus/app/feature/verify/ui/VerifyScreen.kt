package com.shikkhokplus.app.feature.verify.ui

import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.SnackbarHostState
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.shikkhokplus.app.core.designsystem.InlineErrorBanner
import com.shikkhokplus.app.core.designsystem.Reach
import com.shikkhokplus.app.core.designsystem.asHeading
import com.shikkhokplus.app.feature.verify.MethodKind
import com.shikkhokplus.app.feature.verify.PrimaryAction
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.EmptyState
import com.shikkhokplus.app.core.designsystem.BannerTone
import com.shikkhokplus.app.core.designsystem.Banner
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.designsystem.SecondaryButton
import com.shikkhokplus.app.core.designsystem.PrimaryButton
import com.shikkhokplus.app.core.designsystem.ErrorCard
import com.shikkhokplus.app.core.designsystem.ListScreenScaffold
import com.shikkhokplus.app.core.designsystem.PaymentState
import com.shikkhokplus.app.core.designsystem.PaymentStateChip
import com.shikkhokplus.app.core.designsystem.ShikkhokCard
import com.shikkhokplus.app.core.designsystem.SkeletonList
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.StateFade
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.ui.ago
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.verify.Comparison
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
 * opens the payment [TC-9]. **A stale queue keeps its cards** — a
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
 * @param onChange Called with a decided payment to change its decision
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
    onChange: (String) -> Unit = onOpen,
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
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        shown.staleKey?.let { key ->
                            item {
                                InlineErrorBanner(
                                    title = stringResource(R.string.verify_stale_title),
                                    body =
                                        stringResource(MessageKeys.resolve(key)) + " " +
                                            stringResource(R.string.verify_stale_note),
                                    onRetry = onRefresh,
                                    modifier = Modifier.testTag(TAG_VERIFY_STALE),
                                )
                            }
                        }
                        decisions.errorKey?.let { key ->
                            item { Banner(title = stringResource(MessageKeys.resolve(key)), tone = BannerTone.ERROR) }
                        }
                        items(shown.pending, key = { it.submissionId }) { card ->
                            // Keyed rows animate when the queue changes in
                            // place — a pull that finds a new payment, or
                            // one already decided dropping out — so the
                            // teacher sees what changed rather than a list
                            // that silently became a different list.
                            QueueRow(
                                card = card,
                                decisions = decisions,
                                stale = shown.stale,
                                selected = card.submissionId == selected,
                                modifier = Modifier.animateItem(),
                            ) { onOpen(card.submissionId) }
                        }
                        if (shown.recent.isNotEmpty()) item { RecentList(shown.recent, onOpen, onChange) }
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
                        if (shown.recent.isNotEmpty()) RecentList(shown.recent, onOpen, onChange)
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

/** A decided row's "Change decision…". Not user-visible text. */
const val TAG_VERIFY_RECENT_CHANGE: String = "verify_recent_change"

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
 * One waiting payment (v2): who, how much and for which months, the one
 * check that matters, the TrxID, and the next step.
 *
 * The filled button follows the server's flags: "Approve ৳1,200" decides
 * a match here; "Approve part ৳800…" and "Approve ৳1,500…" open the
 * approval sheet on the payment; a reused TrxID offers only "Review
 * payment", so it can never be approved from the list.
 *
 * @param card The payment
 * @param decisions What the buttons do
 * @param stale Whether the queue failed to refresh
 * @param selected Whether it is the payment open beside the queue
 * @param modifier Carries the list's item animation
 * @param onClick Called to open it
 */
@Composable
private fun QueueRow(
    card: ReviewCard,
    decisions: QueueDecisions,
    stale: Boolean,
    selected: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    // **A reused transaction ID is flagged on the queue, not only in
    // the detail** (T4 "Error · duplicate"): the red outline is what
    // stops a teacher approving it from the list without opening it.
    val outline =
        when {
            card.duplicate != null ->
                Modifier.border(1.5.dp, MaterialTheme.colorScheme.error, MaterialTheme.shapes.medium)
            selected -> Modifier.border(2.dp, MaterialTheme.colorScheme.primary, MaterialTheme.shapes.medium)
            else -> Modifier
        }
    val check = checkLine(card)
    val spoken =
        stringResource(
            R.string.verify_card_spoken,
            Numerals.freeText(card.displayName),
            Numerals.money(card.totalAmount),
            check,
        )
    ShikkhokCard(
        modifier
            .testTag(TAG_VERIFY_CARD)
            .then(outline)
            .clickable(
                role = Role.Button,
                onClickLabel = stringResource(R.string.verify_review_payment),
                onClick = onClick,
            ),
    ) {
        Row(
            Modifier.semantics(mergeDescendants = true) { contentDescription = spoken },
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Initial(card.displayName)
            Column(Modifier.weight(1f)) {
                Text(Numerals.freeText(card.displayName), style = MaterialTheme.typography.titleMedium)
                Text(
                    listOfNotNull(
                        Numerals.freeText(card.batchName),
                        channelOf(card),
                        ago(card.submittedAt),
                    ).joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(Numerals.money(card.totalAmount), style = MaterialTheme.typography.titleMedium)
                Text(
                    coveredMonths(card),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        CheckChip(card, check)
        // TrxID and the account it came from (T4), so the teacher can
        // match the payment against their bKash or Nagad SMS from the
        // list. Both are absent for cash.
        trxLine(card)?.let {
            Text(
                it,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.testTag(TAG_VERIFY_CARD_TRX),
            )
        }
        QueueActions(card, decisions, stale, onClick)
    }
}

/**
 * The one check as a chip: matches, short, over or a reused TrxID.
 *
 * @param card The payment
 * @param words The check, in words
 */
@Composable
private fun CheckChip(card: ReviewCard, words: String) {
    val state =
        when {
            card.duplicate != null -> PaymentState.OVERDUE
            card.comparison == Comparison.MATCHES -> PaymentState.PAID
            else -> PaymentState.PARTIAL
        }
    PaymentStateChip(state, words, compact = true)
}

/**
 * The provider a payment went through, such as "bKash", or null.
 *
 * @param card The payment
 * @return The provider's name
 */
@Composable
private fun channelOf(card: ReviewCard): String? =
    when (card.method.kind) {
        MethodKind.CASH -> stringResource(R.string.verify_method_cash)
        else -> card.method.provider?.let(Numerals::freeText)
    }

/**
 * What a queue card's buttons do (T4).
 *
 * @property onApprove Approves a payment as reported, from the queue
 * @property deciding The payment whose approval is in flight, or null
 * @property errorKey Why the last inline approval failed, or null
 * @property onOpenApprove Opens a payment with its approval sheet up;
 *   null opens it plainly
 */
data class QueueDecisions(
    val onApprove: ((ReviewCard) -> Unit)? = null,
    val deciding: String? = null,
    val errorKey: String? = null,
    val onOpenApprove: ((String) -> Unit)? = null,
)

/**
 * Review and the filled button on the card itself (v2).
 *
 * **Approve decides here only when nothing else needs deciding**: the
 * server says the payment matches what is owed and its transaction ID
 * was not used before, and the queue is fresh. A short or over payment's
 * button opens the approval sheet; a reused ID offers only "Review
 * payment"; a stale queue keeps Approve off and says why.
 *
 * @param card The payment
 * @param decisions What the buttons do
 * @param stale Whether the queue failed to refresh
 * @param onOpen Opens the review
 */
@Composable
private fun QueueActions(card: ReviewCard, decisions: QueueDecisions, stale: Boolean, onOpen: () -> Unit) {
    val busy = decisions.deciding != null
    if (card.primaryAction == PrimaryAction.REJECT_DUPLICATE) {
        SecondaryButton(
            text = stringResource(R.string.verify_review_payment),
            onClick = onOpen,
            enabled = !busy,
            modifier = Modifier.fillMaxWidth().testTag(TAG_VERIFY_CARD_REVIEW),
        )
        return
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        SecondaryButton(
            text = stringResource(R.string.verify_review),
            onClick = onOpen,
            enabled = !busy,
            modifier = Modifier.testTag(TAG_VERIFY_CARD_REVIEW),
        )
        val approve = decisions.onApprove
        if (card.primaryAction == PrimaryAction.APPROVE && approve != null) {
            PrimaryButton(
                text = primaryLabel(card),
                onClick = { approve(card) },
                enabled = !busy && !stale,
                compact = true,
                modifier = Modifier.weight(1f).testTag(TAG_VERIFY_CARD_APPROVE),
            )
        } else {
            val openApprove = decisions.onOpenApprove
            val tag = if (card.comparison == Comparison.SHORT) TAG_VERIFY_CARD_PARTIAL else TAG_VERIFY_CARD_OPEN_APPROVE
            PrimaryButton(
                text = primaryLabel(card),
                onClick = { openApprove?.invoke(card.submissionId) ?: onOpen() },
                enabled = !busy,
                compact = true,
                modifier = Modifier.weight(1f).testTag(tag),
            )
        }
    }
    if (stale && card.primaryAction == PrimaryAction.APPROVE) {
        Text(
            stringResource(R.string.verify_needs_connection),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.testTag(TAG_VERIFY_CARD_STALE_REASON),
        )
    }
}

/** An over payment's "Approve ৳1,500…", which opens the approval sheet. */
const val TAG_VERIFY_CARD_OPEN_APPROVE: String = "verify_card_open_approve"

/** A short payment's Partial, which opens the approval sheet. */
const val TAG_VERIFY_CARD_PARTIAL: String = "verify_card_partial"

/** A matching payment's one-tap Approve. */
const val TAG_VERIFY_CARD_APPROVE: String = "verify_card_approve"

/** Review, for a payment over the fee or with a reused ID. */
const val TAG_VERIFY_CARD_REVIEW: String = "verify_card_review"

/**
 * "TrxID BJK40OQ1IL · From 01712-345678", or null when neither is known.
 *
 * @param card The payment
 * @return The line, or null
 */
@Composable
private fun trxLine(card: ReviewCard): String? {
    val parts =
        listOfNotNull(
            card.transactionId?.let { stringResource(R.string.verify_queue_trx, Numerals.transactionId(it)) },
            card.fromAccount?.let { stringResource(R.string.verify_queue_from, Numerals.phone(it)) },
        )
    return parts.takeIf { it.isNotEmpty() }?.joinToString(" · ")
}

/** The TrxID and sender line on a queue card. */
const val TAG_VERIFY_CARD_TRX: String = "verify_card_trx"

/**
 * A 40dp circle with a name's first letter.
 *
 * @param name The name
 */
@Composable
private fun Initial(name: String) {
    Box(
        Modifier.size(40.dp).background(MaterialTheme.colorScheme.surfaceContainerHigh, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            name.trim().take(1),
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

/**
 * The last day's decisions (v2), each open to "Change decision…".
 *
 * @param rows The decisions, newest first
 * @param onOpen Called with a decided payment to look at again
 * @param onChange Called with a decided payment to change its decision
 */
@Composable
private fun RecentList(rows: List<RecentRow>, onOpen: (String) -> Unit, onChange: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            stringResource(R.string.verify_decided_count, Numerals.count(rows.size)),
            style = MaterialTheme.typography.titleSmall,
            modifier = Modifier.asHeading(),
        )
        ShikkhokCard {
            rows.forEach { row ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = Reach.touch)
                        .clickable(role = Role.Button) { onOpen(row.submissionId) },
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(Numerals.freeText(row.displayName), style = MaterialTheme.typography.titleMedium)
                        Text(
                            "${Numerals.freeText(row.batchName)} · ${Numerals.money(row.amount)}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    PaymentStateChip(
                        if (row.statusKey == "verify.decision.approved") PaymentState.PAID else PaymentState.DUE,
                        stringResource(recentLabel(row.statusKey)),
                        compact = true,
                    )
                }
                TextAction(
                    stringResource(R.string.verify_change_decision),
                    { onChange(row.submissionId) },
                    Modifier.testTag(TAG_VERIFY_RECENT_CHANGE),
                )
            }
        }
    }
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
