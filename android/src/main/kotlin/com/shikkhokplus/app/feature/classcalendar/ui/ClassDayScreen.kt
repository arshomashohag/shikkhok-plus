package com.shikkhokplus.app.feature.classcalendar.ui

import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.Banner
import com.shikkhokplus.app.core.designsystem.BannerTone
import com.shikkhokplus.app.core.designsystem.InlineErrorBanner
import com.shikkhokplus.app.core.designsystem.ListScreenScaffold
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.ui.CalendarState
import com.shikkhokplus.app.feature.attendance.AttendanceSeat
import com.shikkhokplus.app.feature.attendance.AttendanceUiState
import com.shikkhokplus.app.feature.attendance.ui.ClassDock
import com.shikkhokplus.app.feature.attendance.ui.ClassNotSavedBanner
import com.shikkhokplus.app.feature.attendance.ui.ClassQueuedBanner
import com.shikkhokplus.app.feature.attendance.ui.ClassRosterUi
import com.shikkhokplus.app.feature.attendance.ui.ClassScreen
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.classcalendar.ClassDayUiState
import com.shikkhokplus.app.feature.record.SaveResult

/** The topics-covered field. */
const val TAG_DAY_TOPIC: String = "day_topic"

/** The save-class button. */
const val TAG_DAY_SAVE: String = "day_save"

/** A non-blocking note about a topic already sent or queued. */
const val TAG_CLASS_NOTICE: String = "class_notice"

/** The attendance outcome after a save. */
const val TAG_DAY_ATTENDANCE_RESULT: String = "day_attendance_result"

/** A refusal of the topic write; the form stays open to change and save again. */
const val TAG_CLASS_ERROR: String = "class_error"

/** "Continue: Newton's third law", the last topic in this batch. */
const val TAG_CLASS_SUGGESTION: String = "class_suggestion"

/** "Note for yourself", which opens the notes field. */
const val TAG_CLASS_NOTE_TOGGLE: String = "class_note_toggle"

/**
 * The teacher's class (T-Class-M): subject, what was covered, a note,
 * and the roster with one docked Save, drawn by the one [ClassScreen].
 *
 * It renders what [AttendanceUiState] and [ClassDayUiState] hold. The
 * roster, whether it is writable and every queue state were decided
 * before this function ran.
 *
 * @param state The topic and notes fields
 * @param attendance The roster's state
 * @param onTopic Called with the topics as typed
 * @param onNotes Called with the notes as typed
 * @param onSubject Called with the chosen subject's id
 * @param onToggle Called with a seat whose mark changed
 * @param onSave Called to save the class
 * @param onSaveAsCovered Called to keep a refused plan as covered
 * @param onDiscardPlan Called to discard a refused plan
 * @param onRetry Called with a failed attendance write to send again
 * @param onDone Called to close after a save
 * @param onBack Called by the back arrow, after asking while anything is unsaved
 * @param title The class as the app bar names it, such as "Physics ·
 *   Batch A"; null for the screen's own name
 * @param onAllPresent Marks every seat present
 * @param onReloadRoster Reads a roster that failed to load again
 * @param onSuggestion Fills the topic with the last one in this batch
 * @param doneLabel The words on the way out after a save
 */
@Composable
fun ClassDayScreen(
    state: ClassDayUiState,
    attendance: AttendanceUiState,
    onTopic: (String) -> Unit,
    onNotes: (String) -> Unit,
    onSubject: (String) -> Unit,
    onToggle: (AttendanceSeat, Boolean) -> Unit,
    onSave: () -> Unit,
    onSaveAsCovered: () -> Unit,
    onDiscardPlan: () -> Unit,
    onRetry: (String) -> Unit,
    onDone: () -> Unit,
    onBack: () -> Unit,
    title: String? = null,
    onAllPresent: () -> Unit = {},
    onReloadRoster: () -> Unit = {},
    onSuggestion: () -> Unit = {},
    doneLabel: String = stringResource(R.string.classday_done),
) {
    val heading =
        title ?: stringResource(
            if (state.clazz.state == CalendarState.TODAY) R.string.classday_title_today else R.string.record_title,
        )
    if (state.conflictItemId != null) {
        ListScreenScaffold(title = heading, subtitle = classHeading(state.clazz), onBack = onBack) {
            StartedConflict(onSaveAsCovered, onDiscardPlan)
        }
        return
    }
    val editable = state.result == null
    val ready = attendance !is AttendanceUiState.Idle && attendance !is AttendanceUiState.Loading
    val marking = attendance as? AttendanceUiState.Marking
    ClassScreen(
        title = heading,
        subtitle = classHeading(state.clazz),
        roster = if (editable) rosterOf(attendance, onReloadRoster) else ClassRosterUi.None,
        dock = if (editable) saveDock(ready, state.saving) else ClassDock.Done(doneLabel, TAG_CLASS_DONE),
        onBack = onBack,
        onSave = onSave,
        onDone = onDone,
        onToggle = onToggle,
        onAllPresent = onAllPresent,
        dirty = editable && unsaved(state, marking),
        saveTag = TAG_DAY_SAVE,
    ) {
        Fields(state, editable, onTopic, onNotes, onSubject, onSuggestion)
        if (editable) {
            state.notice?.let { NoticeBanner(it) }
        }
        state.errorKey?.let {
            InlineErrorBanner(
                title = stringResource(R.string.class_not_saved),
                body = stringResource(MessageKeys.resolve(it)),
                modifier = Modifier.testTag(TAG_CLASS_ERROR),
            )
        }
        state.result?.let { result ->
            ResultBanner(result)
            AttendanceOutcome(attendance, onRetry)
        }
    }
}

/**
 * Save, with why it waits or that it is working.
 *
 * @param ready Whether the roster's first read has settled
 * @param saving Whether a save is in flight
 * @return The dock
 */
@Composable
private fun saveDock(ready: Boolean, saving: Boolean): ClassDock =
    ClassDock.Save(
        label = stringResource(R.string.classday_save),
        enabled = ready && !saving,
        hint =
            when {
                !ready -> stringResource(R.string.class_save_waits)
                saving -> stringResource(R.string.class_saving)
                else -> null
            },
    )

/**
 * Whether anything typed or marked here would be lost by leaving now.
 *
 * @param state The fields
 * @param marking The roster, when it is open for marking
 * @return True when the topic, the notes or a mark changed
 */
private fun unsaved(state: ClassDayUiState, marking: AttendanceUiState.Marking?): Boolean {
    val typed = state.topic != state.clazz.topic.orEmpty() || state.notes != state.clazz.notes.orEmpty()
    return typed || marking?.edited == true
}

/**
 * The roster part of the screen, from the attendance state.
 *
 * @param attendance The roster's state
 * @param onReload Reads a roster that failed to load again
 * @return What the class screen draws
 */
@Composable
private fun rosterOf(attendance: AttendanceUiState, onReload: () -> Unit): ClassRosterUi =
    when (attendance) {
        AttendanceUiState.Idle, AttendanceUiState.Loading -> ClassRosterUi.Loading
        is AttendanceUiState.Marking -> ClassRosterUi.Marking(attendance.seats, attendance.writable)
        is AttendanceUiState.Failed ->
            ClassRosterUi.Failed(
                stringResource(MessageKeys.resolve(attendance.messageKey)),
                onReload.takeIf { attendance.retryable },
            )
        // A roster's outcome before a topic save is shown by the route.
        is AttendanceUiState.Queued, is AttendanceUiState.Confirmed, is AttendanceUiState.Conflicted ->
            ClassRosterUi.None
    }

/**
 * Subject, "What did you cover?" with the last topic offered, and the
 * note, folded away until asked for or already written.
 *
 * @param state The fields
 * @param editable Whether they may change
 * @param onTopic Called with the topics as typed
 * @param onNotes Called with the notes as typed
 * @param onSubject Called with the chosen subject's id
 * @param onSuggestion Fills the topic from the suggestion
 */
@Composable
private fun ColumnScope.Fields(
    state: ClassDayUiState,
    editable: Boolean,
    onTopic: (String) -> Unit,
    onNotes: (String) -> Unit,
    onSubject: (String) -> Unit,
    onSuggestion: () -> Unit,
) {
    SubjectChooser(state.subjects, state.subjectId, editable && !state.saving, onSubject)
    CappedClassField(
        value = state.topic,
        onValueChange = onTopic,
        label = stringResource(R.string.record_question),
        tag = TAG_DAY_TOPIC,
        enabled = editable,
        minLines = 2,
    )
    val suggestion = state.suggestion
    if (editable && suggestion != null && state.topic.isBlank()) {
        TextAction(
            stringResource(R.string.record_continue, Numerals.freeText(suggestion)),
            onSuggestion,
            Modifier.testTag(TAG_CLASS_SUGGESTION),
        )
    }
    var noteOpen by rememberSaveable(state.clazz.sessionId) { mutableStateOf(state.notes.isNotBlank()) }
    if (noteOpen || state.notes.isNotBlank()) {
        CappedClassField(
            value = state.notes,
            onValueChange = onNotes,
            label = stringResource(R.string.classday_notes),
            tag = TAG_CLASS_NOTES,
            enabled = editable,
            minLines = 2,
        )
    } else if (editable) {
        TextAction(
            stringResource(R.string.class_note_toggle),
            { noteOpen = true },
            Modifier.testTag(TAG_CLASS_NOTE_TOGGLE),
        )
    }
}

/**
 * How the topic write went, once Save has run.
 *
 * @param result The outcome
 */
@Composable
private fun ResultBanner(result: SaveResult) {
    val message =
        when (result) {
            SaveResult.SENT -> R.string.record_saved
            SaveResult.QUEUED -> R.string.record_queued
            SaveResult.CONFLICTED -> R.string.record_conflicted
        }
    Banner(
        stringResource(message),
        Modifier.testTag(TAG_CLASS_RESULT),
        tone = if (result == SaveResult.CONFLICTED) BannerTone.ERROR else BannerTone.INFO,
    )
}

/**
 * How the attendance write went, once Save has run.
 *
 * @param attendance The roster's state after the save
 * @param onRetry Called with a failed write to send again
 */
@Composable
private fun AttendanceOutcome(attendance: AttendanceUiState, onRetry: (String) -> Unit) {
    when (attendance) {
        is AttendanceUiState.Queued -> ClassQueuedBanner(Modifier.testTag(TAG_DAY_ATTENDANCE_RESULT))
        is AttendanceUiState.Confirmed ->
            Banner(
                stringResource(R.string.classday_attendance_saved),
                Modifier.testTag(TAG_DAY_ATTENDANCE_RESULT),
            )
        is AttendanceUiState.Failed ->
            ClassNotSavedBanner(
                reason = stringResource(MessageKeys.resolve(attendance.messageKey)),
                modifier = Modifier.testTag(TAG_DAY_ATTENDANCE_RESULT),
                onRetry = attendance.itemId?.takeIf { attendance.retryable }?.let { id -> { onRetry(id) } },
            )
        else -> Unit
    }
}

@Composable
private fun NoticeBanner(notice: SaveResult) {
    val message =
        when (notice) {
            SaveResult.SENT -> R.string.record_saved
            SaveResult.QUEUED -> R.string.record_queued
            SaveResult.CONFLICTED -> R.string.record_conflicted
        }
    Banner(
        stringResource(message),
        Modifier.testTag(TAG_CLASS_NOTICE),
        tone = if (notice == SaveResult.CONFLICTED) BannerTone.ERROR else BannerTone.INFO,
    )
}
