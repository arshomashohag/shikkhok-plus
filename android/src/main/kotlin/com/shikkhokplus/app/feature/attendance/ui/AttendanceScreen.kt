package com.shikkhokplus.app.feature.attendance.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.Banner
import com.shikkhokplus.app.core.designsystem.LogoLoader
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.feature.attendance.AttendanceSeat
import com.shikkhokplus.app.feature.attendance.AttendanceUiState
import com.shikkhokplus.app.feature.auth.MessageKeys

/** Stable test identifiers. Not user-visible text. */
const val TAG_ATTENDANCE_LOADING: String = "attendance_loading"

/** The session heading. */
const val TAG_ATTENDANCE_TITLE: String = "attendance_title"

/** The roster. */
const val TAG_ATTENDANCE_LIST: String = "attendance_list"

/** One seat. */
const val TAG_ATTENDANCE_SEAT: String = "attendance_seat"

/** One seat's Absent control, the exception a teacher taps. */
const val TAG_ATTENDANCE_TOGGLE: String = "attendance_toggle"

/** The submit action. */
const val TAG_ATTENDANCE_SUBMIT: String = "attendance_submit"

/**
 * The queue badge.
 *
 * **Present whenever a write is pending**, which is what makes "never
 * rendered as confirmed" visible to a test [BR3.1].
 */
const val TAG_ATTENDANCE_QUEUE_BADGE: String = "attendance_queue_badge"

/** The saved-on-phone-not-yet-sent notice. */
const val TAG_ATTENDANCE_QUEUED: String = "attendance_queued"

/** The server-has-it confirmation. */
const val TAG_ATTENDANCE_CONFIRMED: String = "attendance_confirmed"

/** The notice shown when the session accepts no write. */
const val TAG_ATTENDANCE_READ_ONLY: String = "attendance_read_only"

/** The error message. */
const val TAG_ATTENDANCE_ERROR: String = "attendance_error"

/** The retry button, for a FAILED write only. */
const val TAG_ATTENDANCE_RETRY: String = "attendance_retry"

/**
 * The attendance-only route [FR3.5, FR3.6], drawn by the one [ClassScreen].
 *
 * **Kept as a route, no longer a third layout** (audit P4): a link to
 * `sessions/{id}/attendance` opens the same roster, counter, "All
 * present" and docked Save as the class screen, without the topic,
 * which this route never had.
 *
 * **This composable renders an [AttendanceUiState] and nothing else.**
 * No conditional here depends on a domain value: the roster's
 * membership is the server's [BR1.5], whether a write is permitted is
 * the server's [BR1.6, BR5.5], and which of the four queue states an
 * item is in was decided before this function was called.
 *
 * **The queued and confirmed states are separate branches of the
 * `when`, not one branch with a flag.** BR3.1 forbids an unsent write
 * ever rendering as confirmed, and separate states are what make that
 * structural rather than a matter of getting a boolean the right way
 * round.
 *
 * **No timing assertion, no latency budget, and no benchmark on this
 * path** [BR7.4]. What stands in its place are two structural
 * properties: a freshly opened roster has every seat present [AC3.1.4],
 * and the roster commits as one write [AC3.1.5].
 *
 * @param state What to render
 * @param onToggle Called with the seat whose mark changed
 * @param onSubmit Called when the teacher commits the roster
 * @param onRetry Called with the failed item the teacher wants resent
 * @param onBack Called by the back arrow
 * @param modifier Layout modifier
 * @param onAllPresent Marks every seat present
 */
@Composable
fun AttendanceScreen(
    state: AttendanceUiState,
    onToggle: (AttendanceSeat, Boolean) -> Unit = { _, _ -> },
    onSubmit: () -> Unit = {},
    onRetry: (String) -> Unit = {},
    onBack: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
    onAllPresent: () -> Unit = {},
) {
    val marking = state as? AttendanceUiState.Marking
    ClassScreen(
        title = stringResource(R.string.screen_title_attendance),
        subtitle = marking?.let { Numerals.freeText(it.dateLabel) },
        roster = marking?.let { ClassRosterUi.Marking(it.seats, it.writable) } ?: ClassRosterUi.None,
        dock = dockFor(state, onBack != null),
        onBack = onBack,
        onSave = onSubmit,
        modifier = modifier,
        onToggle = onToggle,
        onAllPresent = onAllPresent,
        dirty = marking?.edited == true,
        saveTag = TAG_ATTENDANCE_SUBMIT,
    ) { Outcome(state, onRetry) }
}

/**
 * The docked action: Save while the server takes the roster, a way out
 * once it is kept or saved.
 *
 * @param state What is on screen
 * @param canLeave Whether there is somewhere to go back to
 * @return The dock
 */
@Composable
private fun dockFor(state: AttendanceUiState, canLeave: Boolean): ClassDock {
    val done = state is AttendanceUiState.Queued || state is AttendanceUiState.Confirmed
    return when {
        // `writable` is the server's decision [BR1.6, BR5.5].
        state is AttendanceUiState.Marking && state.writable ->
            ClassDock.Save(stringResource(R.string.attendance_submit), enabled = true)
        done && canLeave -> ClassDock.Done(stringResource(R.string.classday_done))
        else -> ClassDock.None
    }
}

/**
 * Over the roster: the session, its queue badge, or how the last write went.
 *
 * @param state What is on screen
 * @param onRetry Called with a failed item to send again
 */
@Composable
private fun Outcome(state: AttendanceUiState, onRetry: (String) -> Unit) {
    run {
        when (state) {
            AttendanceUiState.Idle -> Unit
            AttendanceUiState.Loading -> LogoLoader(Modifier.testTag(TAG_ATTENDANCE_LOADING))
            is AttendanceUiState.Marking -> {
                Text(
                    stringResource(R.string.attendance_title, Numerals.freeText(state.dateLabel)),
                    Modifier.testTag(TAG_ATTENDANCE_TITLE),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                // **The badge is rendered whenever an item is pending**, in
                // whichever of the four states it holds. Its label came from
                // the mapper's exhaustive `when` over QueueState [BR3.2].
                state.queued?.let { badge ->
                    Banner(
                        stringResource(MessageKeys.resolve(badge.labelKey)),
                        Modifier.testTag(TAG_ATTENDANCE_QUEUE_BADGE),
                    )
                }
            }
            // **Saved on this phone, not yet sent.** Never a tick, never
            // the word confirmed [BR3.1].
            is AttendanceUiState.Queued -> ClassQueuedBanner(Modifier.testTag(TAG_ATTENDANCE_QUEUED))
            is AttendanceUiState.Confirmed ->
                Banner(stringResource(R.string.attendance_confirmed), Modifier.testTag(TAG_ATTENDANCE_CONFIRMED))
            // Drawn by `ConflictScreen.kt`: two rosters and two choices,
            // neither a retry [BR3.6].
            is AttendanceUiState.Conflicted -> Unit
            // **Retry is offered for a failure only**, and only when the
            // server said retryable [BR3.6].
            is AttendanceUiState.Failed ->
                ClassNotSavedBanner(
                    reason = stringResource(MessageKeys.resolve(state.messageKey)),
                    modifier = Modifier.testTag(TAG_ATTENDANCE_ERROR),
                    onRetry = state.itemId?.takeIf { state.retryable }?.let { id -> { onRetry(id) } },
                )
        }
    }
}
