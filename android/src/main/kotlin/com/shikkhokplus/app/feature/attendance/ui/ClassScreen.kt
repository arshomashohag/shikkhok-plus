package com.shikkhokplus.app.feature.attendance.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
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
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.Banner
import com.shikkhokplus.app.core.designsystem.BannerTone
import com.shikkhokplus.app.core.designsystem.DockedActionBar
import com.shikkhokplus.app.core.designsystem.InlineErrorBanner
import com.shikkhokplus.app.core.designsystem.ListScreenScaffold
import com.shikkhokplus.app.core.designsystem.PrimaryButton
import com.shikkhokplus.app.core.designsystem.SkeletonList
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.designsystem.asHeading
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.ui.rememberLeaveGuard
import com.shikkhokplus.app.feature.attendance.AttendanceSeat

/** The class screen's docked Save. Not user-visible text. */
const val TAG_CLASS_SAVE: String = "class_save"

/** The live "16 present · 2 absent" line over Save. */
const val TAG_CLASS_TALLY: String = "class_tally"

/** "All present". */
const val TAG_CLASS_ALL_PRESENT: String = "class_all_present"

/** The roster's heading row. */
const val TAG_CLASS_ROSTER_HEADING: String = "class_roster_heading"

/** The roster that failed to load, with its Retry. */
const val TAG_CLASS_ROSTER_FAILED: String = "class_roster_failed"

/** The roster while it loads. */
const val TAG_CLASS_ROSTER_LOADING: String = "class_roster_loading"

/** The roster's list. */
const val TAG_CLASS_LIST: String = "class_list"

/** What the class screen shows where the roster goes. */
sealed interface ClassRosterUi {
    /** Being read; Save waits for it. */
    data object Loading : ClassRosterUi

    /**
     * Could not be read.
     *
     * @property message Why, already resolved to words
     * @property onRetry Reads it again; null when the server said a retry cannot help
     */
    data class Failed(val message: String, val onRetry: (() -> Unit)?) : ClassRosterUi

    /**
     * The seats, open for marking or shown as the server holds them.
     *
     * @property seats In the server's order
     * @property writable Whether marks may change, **the server's answer**
     * @property closedNote What to say when they may not, or null for the
     *   attendance screen's own words
     */
    data class Marking(
        val seats: List<AttendanceSeat>,
        val writable: Boolean,
        val closedNote: String? = null,
    ) : ClassRosterUi

    /** No roster on this screen: a result replaced it, or the class takes none. */
    data object None : ClassRosterUi
}

/** What the class screen's docked bar holds. */
sealed interface ClassDock {
    /**
     * The one primary action.
     *
     * @property label Its verb, such as "Save class"
     * @property enabled Whether it may be pressed now
     * @property hint A line saying why it is disabled, or what it does; null for none
     */
    data class Save(val label: String, val enabled: Boolean, val hint: String? = null) : ClassDock

    /**
     * After a save: a way back.
     *
     * @property label Its words, such as "Done" or "Back to Today"
     * @property tag Its test tag
     */
    data class Done(val label: String, val tag: String = TAG_CLASS_DONE_DOCK) : ClassDock

    /** No dock. */
    data object None : ClassDock
}

/**
 * The one Class screen (T-Class-M, CT-Class-M): what was covered on top,
 * then the roster with everyone Present and the exceptions tapped, a live
 * "16 present · 2 absent" count, and Save docked in thumb reach.
 *
 * **Used by every attendance path**: the teacher's class from Today or the
 * calendar, the bare attendance route, and a class teacher's assigned
 * class. Each brings its own fields as [top] and its own writes; this
 * composable only draws them, so a class looks and behaves the same
 * whichever door the teacher used (audit P4).
 *
 * **Save is docked, the roster scrolls under it.** Placed after the
 * roster it would sit forty rows down on a full batch (audit P3, P9);
 * the list also leaves room above the dock so its last row is never
 * covered.
 *
 * **Leaving with unsaved marks asks first**, while [dirty], in the
 * confirmation pattern.
 *
 * Counting the teacher's own marks on screen is presentation; whether a
 * seat belongs on the roster, and whether it may be marked, arrived from
 * the server.
 *
 * @param title The class, such as "পদার্থবিজ্ঞান · Batch A"
 * @param subtitle Its day and time, or null
 * @param roster The roster's state
 * @param dock The docked action
 * @param onBack Leaves the screen (after asking, while [dirty])
 * @param onSave Called by Save
 * @param modifier The layout modifier
 * @param onDone Called by the dock after a save
 * @param onToggle Called with a seat and its new mark
 * @param onAllPresent Marks every seat present
 * @param dirty Whether leaving now would lose marks or words typed here
 * @param saveTag Save's test tag, so each route keeps its own
 * @param top What sits above the roster: subject, topic and notes, and
 *   any banner about the last save
 */
@Composable
fun ClassScreen(
    title: String,
    subtitle: String?,
    roster: ClassRosterUi,
    dock: ClassDock,
    onBack: (() -> Unit)?,
    onSave: () -> Unit,
    modifier: Modifier = Modifier,
    onDone: () -> Unit = onBack ?: {},
    onToggle: (AttendanceSeat, Boolean) -> Unit = { _, _ -> },
    onAllPresent: () -> Unit = {},
    dirty: Boolean = false,
    saveTag: String = TAG_CLASS_SAVE,
    top: @Composable ColumnScope.() -> Unit = {},
) {
    val seats = (roster as? ClassRosterUi.Marking)?.seats.orEmpty()
    val absent = seats.count { !it.present }
    val leave =
        rememberLeaveGuard(
            dirty = dirty,
            title = stringResource(R.string.class_discard_title),
            body = stringResource(R.string.class_discard_body, Numerals.count(absent)),
            onLeave = onBack ?: {},
        )
    ListScreenScaffold(
        title = title,
        subtitle = subtitle,
        onBack = if (onBack == null) null else leave,
        modifier = modifier,
        bottomBar = { Dock(dock, roster, onSave, onDone, saveTag) },
    ) {
        LazyColumn(
            Modifier.weight(1f).fillMaxWidth().testTag(TAG_CLASS_LIST),
            contentPadding = PaddingValues(top = Spacing.tight, bottom = Spacing.section),
        ) {
            item(key = "top") {
                Column(verticalArrangement = Arrangement.spacedBy(Spacing.listItem), content = top)
            }
            rosterItems(roster, onToggle, onAllPresent)
        }
    }
}

/**
 * The roster's rows in the list: its heading with "All present", the
 * hint, then one row per seat.
 *
 * @param roster The roster's state
 * @param onToggle Called with a seat and its new mark
 * @param onAllPresent Marks every seat present
 */
private fun androidx.compose.foundation.lazy.LazyListScope.rosterItems(
    roster: ClassRosterUi,
    onToggle: (AttendanceSeat, Boolean) -> Unit,
    onAllPresent: () -> Unit,
) {
    when (roster) {
        ClassRosterUi.None -> Unit
        ClassRosterUi.Loading ->
            item(key = "loading") {
                SkeletonList(
                    rows = 4,
                    modifier = Modifier.padding(top = Spacing.screen).testTag(TAG_CLASS_ROSTER_LOADING),
                )
            }
        is ClassRosterUi.Failed ->
            item(key = "failed") {
                InlineErrorBanner(
                    title = roster.message,
                    modifier = Modifier.padding(top = Spacing.screen).testTag(TAG_CLASS_ROSTER_FAILED),
                    onRetry = roster.onRetry,
                )
            }
        is ClassRosterUi.Marking -> {
            item(key = "heading") { RosterHeading(roster, onAllPresent) }
            items(roster.seats, key = { it.enrollmentId }) { seat ->
                Column {
                    AttendanceSeatRow(seat, enabled = roster.writable, showWord = true, onToggle = onToggle)
                    HorizontalDivider(color = MaterialTheme.colorScheme.surfaceContainerHigh)
                }
            }
        }
    }
}

/**
 * "Attendance · 18 students", "All present", and the line saying how
 * marking works.
 *
 * @param roster The roster
 * @param onAllPresent Marks every seat present
 */
@Composable
private fun RosterHeading(roster: ClassRosterUi.Marking, onAllPresent: () -> Unit) {
    Column(Modifier.padding(top = Spacing.section), verticalArrangement = Arrangement.spacedBy(Spacing.iconLabel)) {
        Row(
            Modifier.fillMaxWidth().testTag(TAG_CLASS_ROSTER_HEADING),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                pluralStringResource(
                    R.plurals.class_attendance_count,
                    roster.seats.size,
                    Numerals.count(roster.seats.size),
                ),
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                modifier = Modifier.weight(1f).asHeading(),
            )
            if (roster.writable && roster.seats.isNotEmpty()) {
                TextAction(
                    stringResource(R.string.class_all_present),
                    onAllPresent,
                    Modifier.testTag(TAG_CLASS_ALL_PRESENT),
                    enabled = roster.seats.any { !it.present },
                )
            }
        }
        Text(
            if (roster.writable) {
                stringResource(R.string.class_starts_present)
            } else {
                roster.closedNote ?: stringResource(R.string.attendance_read_only)
            },
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = if (roster.writable) Modifier else Modifier.testTag(TAG_ATTENDANCE_READ_ONLY),
        )
    }
}

/**
 * The docked bar: the live count over Save, or a way out after a save.
 *
 * @param dock What it holds
 * @param roster The roster, for the count
 * @param onSave Called by Save
 * @param onDone Called after a save
 * @param saveTag Save's test tag
 */
@Composable
private fun Dock(dock: ClassDock, roster: ClassRosterUi, onSave: () -> Unit, onDone: () -> Unit, saveTag: String) {
    when (dock) {
        ClassDock.None -> Unit
        is ClassDock.Done ->
            DockedActionBar {
                PrimaryButton(dock.label, onDone, Modifier.fillMaxWidth().testTag(dock.tag))
            }
        is ClassDock.Save ->
            DockedActionBar(
                above = {
                    val marking = roster as? ClassRosterUi.Marking
                    if (marking != null && marking.writable && marking.seats.isNotEmpty()) Tally(marking.seats)
                    dock.hint?.let {
                        Text(
                            it,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                },
            ) {
                PrimaryButton(dock.label, onSave, Modifier.fillMaxWidth().testTag(saveTag), enabled = dock.enabled)
            }
    }
}

/** The dock's way out after a save. Not user-visible text. */
const val TAG_CLASS_DONE_DOCK: String = "class_done_dock"

/**
 * "16 present · 2 absent", said again by TalkBack as it changes.
 *
 * @param seats The roster as marked
 */
@Composable
private fun Tally(seats: List<AttendanceSeat>) {
    val present = seats.count { it.present }
    Text(
        stringResource(
            R.string.class_tally,
            stringResource(R.string.class_tally_present, Numerals.count(present)),
            stringResource(R.string.class_tally_absent, Numerals.count(seats.size - present)),
        ),
        style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }.testTag(TAG_CLASS_TALLY),
    )
}

/** The saved-on-this-phone notice. Not user-visible text. */
const val TAG_CLASS_QUEUED: String = "class_queued"

/**
 * "Saved on this phone · sends when online" (T-Class-States-M, 5).
 *
 * **Never a tick and never the word saved alone**: the server does not
 * have this class yet [BR3.1]. Says what happens next and the one way
 * the record could still be lost, signing out.
 *
 * @param modifier The layout modifier
 */
@Composable
fun ClassQueuedBanner(modifier: Modifier = Modifier) {
    Banner(
        title = stringResource(R.string.class_queued_title),
        body = stringResource(R.string.class_queued_body) + " " + stringResource(R.string.class_queued_sign_out),
        tone = BannerTone.NEUTRAL,
        modifier = modifier.semantics { liveRegion = LiveRegionMode.Polite }.testTag(TAG_CLASS_QUEUED),
    )
}

/**
 * The class was not saved: why, what was kept, and Retry (T-Class-States-M, 6).
 *
 * @param reason Why, already resolved to words
 * @param modifier The layout modifier
 * @param onRetry Sends again; null when the server said a retry cannot help
 */
@Composable
fun ClassNotSavedBanner(reason: String, modifier: Modifier = Modifier, onRetry: (() -> Unit)? = null) {
    InlineErrorBanner(
        title = stringResource(R.string.class_not_saved),
        body = reason + " " + stringResource(R.string.class_not_saved_body),
        modifier = modifier,
        onRetry = onRetry,
    )
}
