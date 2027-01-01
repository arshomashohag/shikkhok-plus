package com.shikkhokplus.app.feature.batches.ui


import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.Spacer
import androidx.compose.ui.res.painterResource
import androidx.compose.material3.Icon
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import com.shikkhokplus.app.core.ui.scheduleSummary
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.ListScreenScaffold
import com.shikkhokplus.app.core.designsystem.EmptyState
import com.shikkhokplus.app.core.designsystem.Reach
import com.shikkhokplus.app.core.designsystem.ShikkhokCard
import com.shikkhokplus.app.core.designsystem.SkeletonBlock
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.batches.BatchRow
import com.shikkhokplus.app.feature.batches.BatchesUiState

/** Stable test identifiers. Not user-visible text. */
const val TAG_BATCHES_LOADING: String = "batches_loading"

/** The list of batches. */
const val TAG_BATCHES_LIST: String = "batches_list"

/** One batch. */
const val TAG_BATCH_ROW: String = "batch_row"

/** The explanation shown when a teacher has no batches. */
const val TAG_BATCHES_EMPTY: String = "batches_empty"

/** The error message. */
const val TAG_BATCHES_ERROR: String = "batches_error"

/** The retry button, shown only when the server said retryable. */
const val TAG_BATCHES_RETRY: String = "batches_retry"

/** The new-class button. */
const val TAG_BATCHES_CREATE: String = "batches_create"

/** The accepted-of-total count on one batch card. */
const val TAG_BATCH_ACCEPTED_COUNT: String = "batch_accepted_count"

/**
 * The teacher's classes.
 *
 * **Renders a [BatchesUiState] and nothing else.** No conditional here
 * depends on a domain value: the count comes from the server and the
 * fee is formatted by the renderer, not decided by it [TC-9, D-31].
 *
 * @param state What to render
 * @param onOpen Called with a batch id when a row is tapped
 * @param onRetry Called when the user asks to retry
 * @param onCreate Called when the teacher wants a new class
 * @param modifier The layout modifier
 * @param bottomBar The navigation bar, supplied by the route so this
 *   screen stays renderable in a test without one
 * @param barActions Icons at the bar's end, such as the inbox bell
 */
@Composable
fun BatchesScreen(
    state: BatchesUiState,
    onOpen: (String) -> Unit,
    onRetry: () -> Unit,
    onCreate: () -> Unit,
    modifier: Modifier = Modifier,
    bottomBar: @Composable () -> Unit = {},
    barActions: @Composable RowScope.() -> Unit = {},
) {
    // `BatchesHeader` stays, in the scaffold's header slot: it carries
    // the "N batches · M students" summary, which belongs above the
    // list and must not scroll away with it.
    ListScreenScaffold(
        title = stringResource(R.string.batches_title),
        modifier = modifier,
        // "7 batches · 112 students" under the title, inside the bar.
        subtitle = batchesSubtitle(state),
        bottomBar = bottomBar,
        actions = barActions,
    ) {
        when (state) {
            BatchesUiState.Idle -> Unit

            // **A static skeleton, not a spinner.** The design forbids
            // shimmer and asks the placeholder to hold the real row
            // heights, so the list does not jump when content lands.
            BatchesUiState.Loading ->
                Column(
                    Modifier
                        .testTag(TAG_BATCHES_LOADING)
                        .padding(horizontal = Spacing.screen),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    repeat(SKELETON_ROWS) { BatchSkeletonCard() }
                }

            BatchesUiState.Empty ->
                EmptyState(
                    title = stringResource(R.string.batches_empty_title),
                    body = stringResource(R.string.batches_empty_body),
                    modifier = Modifier.testTag(TAG_BATCHES_EMPTY),
                ) {
                    MoneyWeightButton(
                        text = stringResource(R.string.batches_create_first),
                        onClick = onCreate,
                        modifier = Modifier.testTag(TAG_BATCHES_CREATE),
                    )
                }

            is BatchesUiState.Loaded ->
                Box(Modifier.fillMaxSize()) {
                    LazyColumn(
                        modifier = Modifier.testTag(TAG_BATCHES_LIST),
                        // **Bottom only.** ListScreenScaffold already
                        // insets its content 16dp from each edge; adding
                        // start and end here put every card 32dp in,
                        // twice T6's margin. The bottom still clears the
                        // FAB, so the last row is reachable rather than
                        // hidden under it.
                        contentPadding = PaddingValues(
                            bottom = Spacing.screen + Reach.moneyButton + Spacing.screen,
                        ),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        items(state.rows, key = { it.id }) { row ->
                            BatchRowView(row, onOpen)
                        }
                    }
                    CreateBatchFab(
                        onClick = onCreate,
                        // Bottom only, for the reason the list gives:
                        // the scaffold already holds it 16dp from the
                        // edge, which is where T6 puts it.
                        modifier = Modifier
                            .align(Alignment.BottomEnd)
                            .padding(bottom = Spacing.screen)
                            .testTag(TAG_BATCHES_CREATE),
                    )
                }

            is BatchesUiState.Failed ->
                EmptyState(
                    title = stringResource(R.string.batches_error_title),
                    body = stringResource(MessageKeys.resolve(state.messageKey)),
                    modifier = Modifier.testTag(TAG_BATCHES_ERROR),
                ) {
                    // **Only when the server said retryable.** The
                    // client does not decide this [TC-9]: a retry
                    // button on a non-retryable error invites a user
                    // to repeat something that cannot work.
                    if (state.retryable) {
                        OutlinedButton(
                            onClick = onRetry,
                            modifier = Modifier
                                .heightIn(min = Reach.touch)
                                .testTag(TAG_BATCHES_RETRY),
                        ) {
                            Text(stringResource(R.string.roster_retry))
                        }
                    }
                }
        }
    }
}

/** How many placeholder cards the loading state draws. */
private const val SKELETON_ROWS = 3

/**
 * The count line under the title, inside the app bar.
 *
 * It changes with the state rather than disappearing, so the bar does
 * not resize as content arrives — a reflow at that moment moves
 * whatever the person was about to tap.
 *
 * @param state What the screen is showing
 * @return The line to draw, or null when there is nothing to say
 */
@Composable
private fun batchesSubtitle(state: BatchesUiState): String? =
    when (state) {
        is BatchesUiState.Loaded -> {
            val students = state.rows.sumOf { it.enrollmentCount }
            pluralStringResource(
                R.plurals.batches_count,
                state.rows.size,
                state.rows.size,
                pluralStringResource(R.plurals.batches_student_count, students, students),
            )
        }

        BatchesUiState.Loading -> stringResource(R.string.batches_loading_label)
        BatchesUiState.Empty -> stringResource(R.string.batches_subtitle_none)
        else -> null
    }

/**
 * One class, as a card.
 *
 * @param row The batch to render
 * @param onOpen Called with the batch id when tapped
 */
@Composable
private fun BatchRowView(row: BatchRow, onOpen: (String) -> Unit) {
    ShikkhokCard(
        modifier = Modifier.testTag(TAG_BATCH_ROW),
        onClick = { onOpen(row.id) },
    ) {
        Text(
            // A batch name is text the teacher typed, so it is shown
            // exactly as typed — Bangla digits inside it included.
            text = Numerals.freeText(row.name),
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.onSurface,
        )
        // **The schedule line, as T6 draws it** ("Sat · Mon · Wed ·
        // 4:00 pm"). A batch with no classes set yet falls back to its
        // subjects, so the line is never blank.
        val schedule = scheduleSummary(row.schedule)
        Text(
            text = schedule.ifEmpty { row.subjects.joinToString(" · ") { Numerals.freeText(it) } },
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        // "18 students · ৳1,200/mo" (T6). The count is the server's
        // enrollment count; this composable formats it, never tallies.
        val students =
            pluralStringResource(R.plurals.batches_student_count, row.enrollmentCount, row.enrollmentCount)
        Text(
            text =
                row.defaultFee?.let {
                    students + " · " + stringResource(R.string.batches_fee_per_month, Numerals.money(it))
                } ?: students,
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onSurface,
        )
        // **"9 of 12 accepted", both numbers from the SERVER** [BR1.2,
        // BR1.3, AC1.3.5a], shown only while someone has not accepted.
        // T6 draws no such line; it stays because a seat waiting on
        // acceptance grants nobody a lens, and the teacher needs to see
        // that from the list. Once everyone has accepted it says nothing
        // the student count does not.
        if (row.acceptedCount < row.enrollmentCount) {
            Text(
                text = stringResource(
                    R.string.roster_accepted_count,
                    Numerals.count(row.acceptedCount),
                    Numerals.count(row.enrollmentCount),
                ),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.testTag(TAG_BATCH_ACCEPTED_COUNT),
            )
        }
    }
}

/** A placeholder card, sized to a real one. */
@Composable
private fun BatchSkeletonCard() {
    ShikkhokCard {
        SkeletonBlock(widthFraction = 0.6f, height = 16.dp)
        SkeletonBlock(widthFraction = 0.75f, height = 10.dp)
        SkeletonBlock(widthFraction = 0.45f, height = 12.dp)
    }
}

/**
 * The new-batch button.
 *
 * **In the bottom-right, never the top bar.** The design puts the
 * primary action within thumb reach on teacher screens; the top bar
 * holds only back, the title and the batch name.
 *
 * @param onClick Called when tapped
 * @param modifier The layout modifier
 */
@Composable
private fun CreateBatchFab(onClick: () -> Unit, modifier: Modifier = Modifier) {
    // T6: 56dp tall, 16dp corners, a "+" then "New batch". The icon is
    // decoration beside a visible label, so it carries no description.
    Button(
        onClick = onClick,
        modifier = modifier.heightIn(min = Reach.moneyButton),
        shape = RoundedCornerShape(FAB_CORNER),
        contentPadding = PaddingValues(horizontal = 20.dp),
    ) {
        Icon(
            painter = painterResource(R.drawable.ic_add),
            contentDescription = null,
            modifier = Modifier.size(20.dp),
        )
        Spacer(Modifier.width(Spacing.tight))
        Text(
            text = stringResource(R.string.batch_create_title),
            style = MaterialTheme.typography.titleMedium,
        )
    }
}

/** T6's FAB corner. Not the button pill: it is a FAB, and squarer. */
private val FAB_CORNER = 16.dp

/**
 * A full-width button for a decision that matters.
 *
 * 56dp and full width, which the design reserves for actions with
 * consequences. Creating a batch is the first such action a teacher
 * takes, and the empty state has nothing competing for the space.
 *
 * @param text The label
 * @param onClick Called when tapped
 * @param modifier The layout modifier
 */
@Composable
private fun MoneyWeightButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Button(
        onClick = onClick,
        modifier = modifier.fillMaxWidth().heightIn(min = Reach.moneyButton),
        shape = MaterialTheme.shapes.large,
    ) {
        Text(text = text, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
    }
}
