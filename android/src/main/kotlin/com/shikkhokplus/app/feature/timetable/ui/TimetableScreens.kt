package com.shikkhokplus.app.feature.timetable.ui

import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import com.shikkhokplus.app.core.designsystem.BadgeTone
import com.shikkhokplus.app.core.designsystem.ConfirmationSheet
import com.shikkhokplus.app.core.designsystem.InlineErrorBanner
import com.shikkhokplus.app.core.designsystem.SecondaryButton
import com.shikkhokplus.app.core.designsystem.ShikkhokBottomSheet
import com.shikkhokplus.app.core.designsystem.ShikkhokFilterChip
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.StatusBadge
import com.shikkhokplus.app.core.format.dayMonthYear
import com.shikkhokplus.app.feature.timetable.weekFrom
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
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
import com.shikkhokplus.app.core.designsystem.Banner
import com.shikkhokplus.app.core.designsystem.BannerTone
import com.shikkhokplus.app.core.designsystem.ErrorCard
import com.shikkhokplus.app.core.designsystem.PrimaryButton
import com.shikkhokplus.app.core.designsystem.ScreenScaffold
import com.shikkhokplus.app.core.designsystem.ShikkhokCard
import com.shikkhokplus.app.core.designsystem.ShikkhokTextField
import com.shikkhokplus.app.core.designsystem.SkeletonList
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.designsystem.asHeading
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.format.dayHeading
import com.shikkhokplus.app.core.network.TimetableClassDto
import com.shikkhokplus.app.core.network.RoomDto
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.timetable.RoomsUiState
import com.shikkhokplus.app.feature.timetable.TimetableBody
import com.shikkhokplus.app.feature.timetable.TimetableFailure
import com.shikkhokplus.app.feature.timetable.TimetableUiState

/** The previous-week control. */
const val TAG_TIMETABLE_PREVIOUS: String = "timetable_previous"

/** The next-week control. */
const val TAG_TIMETABLE_NEXT: String = "timetable_next"

/** The change sheet's save button. */
const val TAG_TIMETABLE_SAVE: String = "timetable_save"

/** The change sheet's refusal. */
const val TAG_TIMETABLE_FAILURE: String = "timetable_failure"

/** The add-room button. */
const val TAG_ROOMS_ADD: String = "rooms_add"

/**
 * Tag for one class on the timetable.
 *
 * @param sessionId The class
 * @return The tag
 */
fun timetableClassTag(sessionId: String): String = "timetable_class_$sessionId"

/**
 * Tag for one teacher choice in the change sheet.
 *
 * @param memberId The member, or `none`
 * @return The tag
 */
fun teacherChoiceTag(memberId: String): String = "timetable_teacher_$memberId"

/**
 * Tag for one swap choice in the change sheet.
 *
 * @param sessionId The other class, or `none`
 * @return The tag
 */
fun swapChoiceTag(sessionId: String): String = "timetable_swap_$sessionId"

/**
 * Tag for one room's stop-or-resume action.
 *
 * @param roomId The room
 * @return The tag
 */
fun roomArchiveTag(roomId: String): String = "rooms_archive_$roomId"

/**
 * What the timetable's controls call.
 *
 * @property onShift Moves the week by -1 or 1
 * @property onOpen Opens one class's change sheet
 * @property onTeacher Chooses a teacher, or null for nobody yet
 * @property onRoom Chooses a room, or null for none
 * @property onSwapWith Chooses a class to swap teachers with, or null
 * @property onSave Sends the change
 * @property onClose Closes the change sheet
 * @property onRooms Opens the rooms
 * @property onRetry Reads again
 * @property onBack Leaves the screen
 * @property onThisWeek Jumps back to the week that holds today
 */
data class TimetableActions(
    val onShift: (Int) -> Unit = {},
    val onOpen: (String) -> Unit = {},
    val onTeacher: (String?) -> Unit = {},
    val onRoom: (String?) -> Unit = {},
    val onSwapWith: (String?) -> Unit = {},
    val onSave: () -> Unit = {},
    val onClose: () -> Unit = {},
    val onRooms: () -> Unit = {},
    val onRetry: () -> Unit = {},
    val onBack: () -> Unit = {},
    val onThisWeek: () -> Unit = {},
)

/** The week's label. Not user-visible text. */
const val TAG_TIMETABLE_WEEK: String = "timetable_week"

/** "This week". Not user-visible text. */
const val TAG_TIMETABLE_THIS_WEEK: String = "timetable_this_week"

/** A cancelled class's badge. Not user-visible text. */
const val TAG_TIMETABLE_CANCELLED: String = "timetable_cancelled"

/**
 * The centre's timetable: a week of classes with their teacher and room.
 * Tapping a class changes its teacher and room for that class only, or
 * swaps its teacher with another class that day.
 *
 * @param state What to render
 * @param actions What the controls call
 * @param modifier Layout modifier from the caller
 */
@Composable
fun TimetableScreen(
    state: TimetableUiState,
    actions: TimetableActions,
    modifier: Modifier = Modifier,
) {
    ScreenScaffold(
        title = stringResource(R.string.timetable_title),
        subtitle = stringResource(R.string.timetable_sub),
        modifier = modifier,
        onBack = actions.onBack,
        actions = { TextAction(stringResource(R.string.rooms_title), actions.onRooms) },
    ) {
        WeekBar(state, actions)
        when (val body = state.body) {
            TimetableBody.Loading -> SkeletonList(rows = 5)
            is TimetableBody.Loaded -> body.days.forEach { (day, classes) -> Day(day, classes, actions.onOpen) }
            is TimetableBody.Failed ->
                ErrorCard(
                    title = stringResource(MessageKeys.resolve(body.messageKey)),
                    body = null,
                    retryLabel = if (body.retryable) stringResource(R.string.auth_retry) else null,
                    onRetry = if (body.retryable) actions.onRetry else null,
                )
        }
    }
    if (state.change != null) ChangeSheet(state, actions)
}

/**
 * The week (v2): its dates with the year, "24 Nov – 30 Nov 2026", the
 * previous and next weeks, and "This week" whenever another is shown.
 *
 * @param state The timetable
 * @param actions What the controls call
 */
@Composable
private fun WeekBar(state: TimetableUiState, actions: TimetableActions) {
    val days = weekFrom(state.weekStart)
    val label = stringResource(R.string.timetable_week_of, dayMonthYear(days.first()), dayMonthYear(days.last()))
    Text(
        label,
        style = MaterialTheme.typography.titleMedium,
        modifier = Modifier.fillMaxWidth().asHeading().testTag(TAG_TIMETABLE_WEEK),
    )
    Row(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        TextAction(
            text = stringResource(R.string.timetable_prev_week),
            onClick = { actions.onShift(-1) },
            modifier = Modifier.testTag(TAG_TIMETABLE_PREVIOUS),
        )
        if (!state.isThisWeek) {
            SecondaryButton(
                text = stringResource(R.string.timetable_this_week),
                onClick = actions.onThisWeek,
                modifier = Modifier.testTag(TAG_TIMETABLE_THIS_WEEK),
            )
        }
        TextAction(
            text = stringResource(R.string.timetable_next_week),
            onClick = { actions.onShift(1) },
            modifier = Modifier.testTag(TAG_TIMETABLE_NEXT),
        )
    }
}

@Composable
private fun Day(day: String, classes: List<TimetableClassDto>, onOpen: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(dayHeading(day), style = MaterialTheme.typography.titleSmall, modifier = Modifier.asHeading())
        if (classes.isEmpty()) {
            Text(
                stringResource(R.string.timetable_empty),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        classes.forEach { item ->
            ShikkhokCard(
                modifier = Modifier.testTag(timetableClassTag(item.sessionId)),
                onClick = if (item.cancelled) null else ({ onOpen(item.sessionId) }),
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
                            listOfNotNull(
                                item.teacherName?.let(Numerals::freeText)
                                    ?: stringResource(R.string.timetable_unassigned),
                                item.roomName?.let(Numerals::freeText),
                            ).joinToString(" · "),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        when {
                            item.cancelled ->
                                StatusBadge(
                                    stringResource(R.string.timetable_cancelled),
                                    BadgeTone.DANGER,
                                    Modifier.padding(top = 4.dp).testTag(TAG_TIMETABLE_CANCELLED),
                                )
                            item.overridden ->
                                StatusBadge(
                                    stringResource(R.string.timetable_overridden),
                                    BadgeTone.INFO,
                                    Modifier.padding(top = 4.dp),
                                )
                            else -> Unit
                        }
                    }
                }
            }
        }
    }
}

/**
 * The text for a refused change: the server's reason, and the other
 * class when it named one.
 *
 * @param failure The refusal
 * @return The text
 */
@Composable
fun failureText(failure: TimetableFailure): String {
    val reason = stringResource(MessageKeys.resolve(failure.messageKey))
    val batch = failure.clashBatch ?: return reason
    val time = failure.clashTime ?: return reason
    return "$reason ${stringResource(R.string.timetable_clash_detail, Numerals.freeText(batch), time)}"
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ChangeSheet(state: TimetableUiState, actions: TimetableActions) {
    val change = state.change ?: return
    val title = "${Numerals.freeText(change.target.batchName)} · ${change.target.startTime}"
    ShikkhokBottomSheet(onDismissRequest = { if (!state.saving) actions.onClose() }) {
        Column(
            Modifier
                .fillMaxWidth()
                .semantics { paneTitle = title }
                .verticalScroll(rememberScrollState())
                .padding(horizontal = Spacing.screen)
                .padding(bottom = Spacing.section),
            verticalArrangement = Arrangement.spacedBy(Spacing.tight),
        ) {
            Text(title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.asHeading())
            Text(dayMonthYear(change.target.date), style = MaterialTheme.typography.bodyMedium)
            state.failure?.let {
                InlineErrorBanner(title = failureText(it), modifier = Modifier.testTag(TAG_TIMETABLE_FAILURE))
            }
            Text(stringResource(R.string.timetable_teacher_label), style = MaterialTheme.typography.labelLarge)
            FlowRow(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ShikkhokFilterChip(
                    label = stringResource(R.string.timetable_none_option),
                    selected = change.teacherMemberId == null,
                    onClick = { actions.onTeacher(null) },
                    singleChoice = true,
                    modifier = Modifier.testTag(teacherChoiceTag("none")),
                )
                state.teachers.forEach { member ->
                    ShikkhokFilterChip(
                        label = Numerals.freeText(member.displayName),
                        selected = change.teacherMemberId == member.memberId,
                        onClick = { actions.onTeacher(member.memberId) },
                        singleChoice = true,
                        modifier = Modifier.testTag(teacherChoiceTag(member.memberId)),
                    )
                }
            }
            Text(stringResource(R.string.timetable_room_label), style = MaterialTheme.typography.labelLarge)
            FlowRow(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ShikkhokFilterChip(
                    label = stringResource(R.string.timetable_none_option),
                    selected = change.roomId == null,
                    onClick = { actions.onRoom(null) },
                    singleChoice = true,
                )
                state.rooms.forEach { room ->
                    ShikkhokFilterChip(
                        label = Numerals.freeText(room.name),
                        selected = change.roomId == room.roomId,
                        onClick = { actions.onRoom(room.roomId) },
                        singleChoice = true,
                    )
                }
            }
            Text(
                stringResource(R.string.timetable_this_class_only),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (state.swapCandidates.isNotEmpty()) {
                Text(stringResource(R.string.timetable_swap_label), style = MaterialTheme.typography.labelLarge)
                FlowRow(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ShikkhokFilterChip(
                        label = stringResource(R.string.timetable_swap_none),
                        selected = change.swapWith == null,
                        onClick = { actions.onSwapWith(null) },
                        singleChoice = true,
                        modifier = Modifier.testTag(swapChoiceTag("none")),
                    )
                    state.swapCandidates.forEach { other ->
                        ShikkhokFilterChip(
                            label = "${other.startTime} · ${Numerals.freeText(other.batchName)}",
                            selected = change.swapWith == other.sessionId,
                            onClick = { actions.onSwapWith(other.sessionId) },
                            singleChoice = true,
                            modifier = Modifier.testTag(swapChoiceTag(other.sessionId)),
                        )
                    }
                }
            }
            PrimaryButton(
                text =
                    stringResource(
                        if (change.swapWith != null) R.string.timetable_swap_submit else R.string.timetable_save_change,
                    ),
                onClick = actions.onSave,
                enabled = !state.saving,
                modifier = Modifier.fillMaxWidth().padding(top = Spacing.tight).testTag(TAG_TIMETABLE_SAVE),
            )
            TextAction(
                stringResource(R.string.action_go_back),
                actions.onClose,
                Modifier.fillMaxWidth(),
                enabled = !state.saving,
            )
        }
    }
}

/**
 * What the rooms screen's controls call.
 *
 * @property onName Edits the new room's name
 * @property onAdd Adds the room
 * @property onArchive Stops (true) or resumes (false) using a room
 * @property onBack Leaves the screen
 */
data class RoomsActions(
    val onName: (String) -> Unit = {},
    val onAdd: () -> Unit = {},
    val onArchive: (String, Boolean) -> Unit = { _, _ -> },
    val onBack: () -> Unit = {},
)

/**
 * The centre's rooms. A room is never deleted, only stopped: classes
 * already held in it keep naming it.
 *
 * @param state What to render
 * @param actions What the controls call
 * @param modifier Layout modifier from the caller
 */
@Composable
fun RoomsScreen(
    state: RoomsUiState,
    actions: RoomsActions,
    modifier: Modifier = Modifier,
) {
    var stopping by remember { mutableStateOf<RoomDto?>(null) }
    stopping?.let { room ->
        ConfirmationSheet(
            title = stringResource(R.string.rooms_archive_title, Numerals.freeText(room.name)),
            consequence = stringResource(R.string.rooms_archive_body),
            confirmLabel = stringResource(R.string.rooms_archive),
            onConfirm = {
                stopping = null
                actions.onArchive(room.roomId, true)
            },
            onDismiss = { stopping = null },
        )
    }
    ScreenScaffold(title = stringResource(R.string.rooms_title), modifier = modifier, onBack = actions.onBack) {
        state.failureKey?.let { Banner(title = stringResource(MessageKeys.resolve(it)), tone = BannerTone.ERROR) }
        if (state.loading) {
            SkeletonList(rows = 3)
        } else if (state.rooms.isEmpty()) {
            Text(stringResource(R.string.rooms_empty), style = MaterialTheme.typography.bodyLarge)
        }
        state.rooms.forEach { room ->
            ShikkhokCard {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(Numerals.freeText(room.name), style = MaterialTheme.typography.titleMedium)
                        if (room.archived) {
                            Text(
                                stringResource(R.string.rooms_archived),
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                    TextAction(
                        text = stringResource(if (room.archived) R.string.rooms_restore else R.string.rooms_archive),
                        onClick = {
                            if (room.archived) actions.onArchive(room.roomId, false) else stopping = room
                        },
                        enabled = !state.saving,
                        modifier = Modifier.testTag(roomArchiveTag(room.roomId)),
                    )
                }
            }
        }
        ShikkhokTextField(
            value = state.typedName,
            onValueChange = actions.onName,
            label = stringResource(R.string.rooms_name_label),
        )
        PrimaryButton(
            text = stringResource(R.string.rooms_add),
            onClick = actions.onAdd,
            enabled = !state.saving && state.typedName.isNotBlank(),
            modifier = Modifier.fillMaxWidth().testTag(TAG_ROOMS_ADD),
        )
    }
}
