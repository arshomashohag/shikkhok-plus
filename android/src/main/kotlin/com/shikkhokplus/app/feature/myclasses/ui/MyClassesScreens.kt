package com.shikkhokplus.app.feature.myclasses.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.Banner
import com.shikkhokplus.app.core.designsystem.EmptyState
import com.shikkhokplus.app.core.designsystem.ErrorCard
import com.shikkhokplus.app.core.designsystem.ScreenScaffold
import com.shikkhokplus.app.core.designsystem.ShikkhokCard
import com.shikkhokplus.app.core.designsystem.ShikkhokTextField
import com.shikkhokplus.app.core.designsystem.SkeletonList
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.designsystem.asHeading
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.format.dayHeading
import com.shikkhokplus.app.core.network.MyClassDto
import com.shikkhokplus.app.feature.attendance.AttendanceSeat
import com.shikkhokplus.app.feature.attendance.ui.ClassDock
import com.shikkhokplus.app.feature.attendance.ui.ClassNotSavedBanner
import com.shikkhokplus.app.feature.attendance.ui.ClassRosterUi
import com.shikkhokplus.app.feature.attendance.ui.ClassScreen
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.myclasses.MyClassBody
import com.shikkhokplus.app.feature.myclasses.MyClassUiState
import com.shikkhokplus.app.feature.myclasses.MyClassesBody
import com.shikkhokplus.app.feature.myclasses.MyClassesUiState

/** The previous-week control. */
const val TAG_MY_CLASSES_PREVIOUS: String = "my_classes_previous"

/** The next-week control. */
const val TAG_MY_CLASSES_NEXT: String = "my_classes_next"

/** The save-attendance button. */
const val TAG_MY_CLASS_SAVE_ATTENDANCE: String = "my_class_save_attendance"

/** The save-topic button. */
const val TAG_MY_CLASS_SAVE_TOPIC: String = "my_class_save_topic"

/** The refusal banner. */
const val TAG_MY_CLASS_FAILURE: String = "my_class_failure"

/**
 * Tag for one of my classes.
 *
 * @param sessionId The class
 * @return The tag
 */
fun myClassTag(sessionId: String): String = "my_class_$sessionId"

/**
 * Tag for one seat's present-or-absent control.
 *
 * @param enrollmentId The seat
 * @return The tag
 */
fun mySeatTag(enrollmentId: String): String = "my_class_seat_$enrollmentId"

/**
 * What My classes' controls call.
 *
 * @property onShift Moves the week by -1 or 1
 * @property onOpen Opens one class
 * @property onRetry Reads again
 */
data class MyClassesActions(
    val onShift: (Int) -> Unit = {},
    val onOpen: (String) -> Unit = {},
    val onRetry: () -> Unit = {},
)

/**
 * A centre teacher's home: their classes a week at a time, across every
 * centre they teach at, each opening to its roster and topic.
 *
 * @param state What to render
 * @param actions What the controls call
 * @param modifier Layout modifier from the caller
 * @param bottomBar The lens's tab bar
 * @param snackbarHostState Where a saved class's result is said
 */
@Composable
fun MyClassesScreen(
    state: MyClassesUiState,
    actions: MyClassesActions,
    modifier: Modifier = Modifier,
    bottomBar: @Composable () -> Unit = {},
    snackbarHostState: SnackbarHostState? = null,
) {
    ScreenScaffold(
        title = stringResource(R.string.my_classes_title),
        subtitle = stringResource(R.string.my_classes_sub),
        modifier = modifier,
        bottomBar = bottomBar,
        snackbarHostState = snackbarHostState,
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            TextAction(
                text = stringResource(R.string.timetable_prev_week),
                onClick = { actions.onShift(-1) },
                modifier = Modifier.testTag(TAG_MY_CLASSES_PREVIOUS),
            )
            TextAction(
                text = stringResource(R.string.timetable_next_week),
                onClick = { actions.onShift(1) },
                modifier = Modifier.testTag(TAG_MY_CLASSES_NEXT),
            )
        }
        when (val body = state.body) {
            MyClassesBody.Loading -> SkeletonList(rows = 4)
            is MyClassesBody.Loaded ->
                if (body.days.isEmpty()) {
                    EmptyState(
                        title = stringResource(R.string.my_classes_title),
                        body = stringResource(R.string.my_classes_empty),
                    )
                } else {
                    body.days.forEach { (day, classes) -> Day(day, classes, actions.onOpen) }
                }
            is MyClassesBody.Failed ->
                ErrorCard(
                    title = stringResource(MessageKeys.resolve(body.messageKey)),
                    body = null,
                    retryLabel = if (body.retryable) stringResource(R.string.auth_retry) else null,
                    onRetry = if (body.retryable) actions.onRetry else null,
                )
        }
    }
}

@Composable
private fun Day(day: String, classes: List<MyClassDto>, onOpen: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(dayHeading(day), style = MaterialTheme.typography.titleSmall, modifier = Modifier.asHeading())
        classes.forEach { item ->
            ShikkhokCard(
                modifier = Modifier.testTag(myClassTag(item.sessionId)),
                onClick = { onOpen(item.sessionId) },
            ) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
                    Text(
                        listOfNotNull(item.startTime, item.endTime).joinToString("–"),
                        style = MaterialTheme.typography.titleSmall,
                    )
                    Column(Modifier.weight(1f).padding(start = 12.dp)) {
                        Text(
                            listOfNotNull(Numerals.freeText(item.batchName), item.subject?.let(Numerals::freeText))
                                .joinToString(" · "),
                            style = MaterialTheme.typography.titleMedium,
                        )
                        Text(
                            classMeta(item),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun classMeta(item: MyClassDto): String =
    listOfNotNull(
        Numerals.freeText(item.centreName),
        item.roomName?.let(Numerals::freeText),
        if (item.cancelled) stringResource(R.string.timetable_cancelled) else null,
        if (item.topicLogged) stringResource(R.string.my_class_topic_logged) else null,
    ).joinToString(" · ")

/**
 * What one class's controls call.
 *
 * @property onToggle Marks one seat present or absent
 * @property onTopic Types what was taught
 * @property onSaveAttendance Sends every seat's mark
 * @property onSaveTopic Sends the topic
 * @property onRetry Reads again
 * @property onBack Leaves the screen
 * @property onSave The one Save: what was taught, then every seat's mark
 * @property onAllPresent Marks every seat present
 */
data class MyClassActions(
    val onToggle: (String) -> Unit = {},
    val onTopic: (String) -> Unit = {},
    val onSaveAttendance: () -> Unit = {},
    val onSaveTopic: () -> Unit = {},
    val onRetry: () -> Unit = {},
    val onBack: () -> Unit = {},
    val onSave: () -> Unit = onSaveAttendance,
    val onAllPresent: () -> Unit = {},
)

/**
 * One assigned class (CT-Class-M), on **the same class screen as the
 * teacher's**: what was taught on top, the whole roster with everyone
 * Present and the exceptions tapped, a live count, and one docked Save.
 * The class-teacher lens leaves out only the subject choice and moving
 * or cancelling; the app bar names the class.
 *
 * **Online only**, as this lens always was: a failed save says so and
 * keeps every mark and the topic on screen. Names and marks only.
 *
 * @param state What to render
 * @param actions What the controls call
 * @param modifier Layout modifier from the caller
 * @param title The class as the list named it, or null
 */
@Composable
fun MyClassScreen(
    state: MyClassUiState,
    actions: MyClassActions,
    modifier: Modifier = Modifier,
    title: String? = null,
) {
    val body = state.body
    val roster = (body as? MyClassBody.Loaded)?.roster
    val heading =
        title?.takeIf { it.isNotBlank() }?.let(Numerals::freeText) ?: stringResource(R.string.my_class_attendance)
    val dirty =
        roster != null &&
            (
                roster.seats.filter { it.present == false }.map { it.enrollmentId }.toSet() != state.absent ||
                    state.topic.trim() != roster.topic.orEmpty().trim()
            )
    ClassScreen(
        title = heading,
        subtitle = null,
        roster = rosterOf(state, actions.onRetry),
        dock = dockOf(state),
        onBack = actions.onBack,
        onSave = actions.onSave,
        modifier = modifier,
        onToggle = { seat, _ -> actions.onToggle(seat.enrollmentId) },
        onAllPresent = actions.onAllPresent,
        dirty = dirty && !state.saved,
        saveTag = TAG_MY_CLASS_SAVE_ATTENDANCE,
    ) {
        if (roster != null) {
            state.failureKey?.let {
                ClassNotSavedBanner(
                    reason = stringResource(MessageKeys.resolve(it)),
                    modifier = Modifier.testTag(TAG_MY_CLASS_FAILURE),
                )
            }
            if (state.saved) {
                Banner(
                    title = stringResource(R.string.my_class_saved),
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
            ShikkhokTextField(
                value = state.topic,
                onValueChange = actions.onTopic,
                label = stringResource(R.string.record_question),
                singleLine = false,
                minLines = 2,
                enabled = !state.saving,
                fieldModifier = Modifier.testTag(TAG_MY_CLASS_TOPIC),
            )
            if (roster.seats.isEmpty()) {
                Text(
                    stringResource(R.string.my_class_no_students),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

/**
 * The roster part of the shared class screen, from this lens's state.
 *
 * @param state What to render
 * @param onRetry Reads again
 * @return What the class screen draws
 */
@Composable
private fun rosterOf(state: MyClassUiState, onRetry: () -> Unit): ClassRosterUi =
    when (val body = state.body) {
        MyClassBody.Loading -> ClassRosterUi.Loading
        is MyClassBody.Failed ->
            ClassRosterUi.Failed(
                stringResource(MessageKeys.resolve(body.messageKey)),
                onRetry.takeIf { body.retryable },
            )
        is MyClassBody.Loaded ->
            ClassRosterUi.Marking(
                seats =
                    body.roster.seats.map {
                        AttendanceSeat(it.enrollmentId, it.displayName, it.enrollmentId !in state.absent)
                    },
                writable = body.roster.writable && !state.saving,
                closedNote = stringResource(R.string.my_class_not_writable).takeIf { !body.roster.writable },
            )
    }

/**
 * Save, where there is something the server would take: the roster of a
 * class still open, or a topic typed.
 *
 * @param state What to render
 * @return The dock
 */
@Composable
private fun dockOf(state: MyClassUiState): ClassDock {
    val roster = (state.body as? MyClassBody.Loaded)?.roster ?: return ClassDock.None
    if (!roster.writable && state.topic.isBlank()) return ClassDock.None
    return ClassDock.Save(
        label = stringResource(R.string.classday_save),
        enabled = !state.saving,
        hint = stringResource(R.string.class_saving).takeIf { state.saving },
    )
}

/** What was taught, on one class. */
const val TAG_MY_CLASS_TOPIC: String = "my_class_topic"
