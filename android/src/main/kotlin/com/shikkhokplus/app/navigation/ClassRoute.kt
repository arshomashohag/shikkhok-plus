package com.shikkhokplus.app.navigation

import androidx.activity.compose.BackHandler
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.composable
import androidx.navigation.navArgument
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.network.HttpAttendanceRepository
import com.shikkhokplus.app.core.network.HttpClassCalendarRepository
import com.shikkhokplus.app.core.network.HttpRecordRepository
import com.shikkhokplus.app.core.network.HttpSessionsRepository
import com.shikkhokplus.app.core.queue.QueueStore
import com.shikkhokplus.app.core.ui.CalendarClassUi
import com.shikkhokplus.app.core.ui.CalendarState
import com.shikkhokplus.app.feature.attendance.AttendanceUiState
import com.shikkhokplus.app.feature.attendance.AttendanceViewModel
import com.shikkhokplus.app.feature.attendance.ui.ClassDock
import com.shikkhokplus.app.feature.attendance.ui.ClassRosterUi
import com.shikkhokplus.app.feature.attendance.ui.ClassScreen
import com.shikkhokplus.app.feature.attendance.ui.ConflictScreen
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.classcalendar.ClassDayViewModel
import com.shikkhokplus.app.feature.classcalendar.ClassOpenState
import com.shikkhokplus.app.feature.classcalendar.ClassOpenViewModel
import com.shikkhokplus.app.feature.classcalendar.ClassSubjects
import com.shikkhokplus.app.feature.classcalendar.ClassTarget
import com.shikkhokplus.app.feature.classcalendar.PlanClassViewModel
import com.shikkhokplus.app.feature.classcalendar.TopicWriter
import com.shikkhokplus.app.feature.classcalendar.ui.ClassDayScreen
import com.shikkhokplus.app.feature.classcalendar.ui.ClassReadOnlyScreen
import com.shikkhokplus.app.feature.classcalendar.ui.PlanClassScreen
import com.shikkhokplus.app.feature.record.SaveResult
import io.ktor.client.HttpClient

/**
 * Where a class screen leaves its one-line result for the screen it
 * returns to ("Batch A attendance saved · 16 present · 2 absent"), on
 * that screen's saved state. Not user-visible text.
 */
internal const val CLASS_RESULT_KEY: String = "class_result"

/**
 * The class destination (T-Class-M): `batches/{id}/classes/{session}`.
 *
 * Opened by Today's "Take attendance" and class rows, by the batch's
 * calendar, and by any link. Which screen it shows is the server's
 * `recordable` and `plannable` flags, read from the class's month; a
 * recorded class opens read-only first, with "Edit record" where the
 * server still lets it be recorded.
 *
 * @param client The authenticated HTTP client
 * @param queue The device's queue of unsent writes [BR3.5]
 * @param navController The controller to navigate with
 */
internal fun NavGraphBuilder.classRoute(client: HttpClient, queue: QueueStore, navController: NavHostController) {
    composable(
        route = Destination.BatchClass.route,
        arguments =
            listOf(
                navArgument(Destination.BatchClass.ARG_BATCH) { type = NavType.StringType },
                navArgument(Destination.BatchClass.ARG_SESSION) { type = NavType.StringType },
                navArgument(Destination.BatchClass.ARG_DATE) {
                    type = NavType.StringType
                    defaultValue = ""
                },
                navArgument(Destination.BatchClass.ARG_NAME) {
                    type = NavType.StringType
                    defaultValue = ""
                },
            ),
    ) { entry ->
        val args = entry.arguments
        val batchId = args?.getString(Destination.BatchClass.ARG_BATCH).orEmpty()
        val sessionId = args?.getString(Destination.BatchClass.ARG_SESSION).orEmpty()
        val date = args?.getString(Destination.BatchClass.ARG_DATE)?.takeIf { it.isNotBlank() }
        val name = args?.getString(Destination.BatchClass.ARG_NAME).orEmpty()
        val opener: ClassOpenViewModel =
            viewModel(key = "class-open-$sessionId") {
                ClassOpenViewModel(HttpClassCalendarRepository(client), HttpSessionsRepository(client))
            }
        val state by opener.state.collectAsState()
        LaunchedEffect(sessionId) { opener.open(batchId, sessionId, date) }
        val leave: (String?) -> Unit = { result ->
            result?.let { navController.previousBackStackEntry?.savedStateHandle?.set(CLASS_RESULT_KEY, it) }
            navController.popBackStack()
        }
        when (val open = state) {
            ClassOpenState.Loading ->
                ClassScreen(
                    title = name.ifBlank { stringResource(R.string.classread_title) }.let(Numerals::freeText),
                    subtitle = null,
                    roster = ClassRosterUi.Loading,
                    dock =
                        ClassDock.Save(
                            stringResource(R.string.classday_save),
                            enabled = false,
                            hint = stringResource(R.string.class_save_waits),
                        ),
                    onBack = { leave(null) },
                    onSave = {},
                )
            is ClassOpenState.Failed ->
                ClassScreen(
                    title = name.ifBlank { stringResource(R.string.classread_title) }.let(Numerals::freeText),
                    subtitle = null,
                    roster =
                        ClassRosterUi.Failed(
                            stringResource(R.string.class_load_failed) + ". " +
                                stringResource(MessageKeys.resolve(open.messageKey)),
                            opener::retry.takeIf { open.retryable },
                        ),
                    dock = ClassDock.None,
                    onBack = { leave(null) },
                    onSave = {},
                )
            is ClassOpenState.Ready ->
                ClassDestination(client, queue, ClassPlace(batchId, name, open.today), open.target, leave)
        }
    }
}

/**
 * Where a class sits: its batch, the batch's name for the title, and the
 * server's date.
 *
 * @property batchId The batch
 * @property batchName The teacher's name for it, or blank
 * @property today The server's date, when known
 */
internal data class ClassPlace(val batchId: String?, val batchName: String, val today: String?)

/**
 * The screen a class opens to, by its target. Shared by the destination
 * and by tests that host it without a navigation graph.
 *
 * @param client The authenticated HTTP client
 * @param queue The device's queue of unsent writes
 * @param place The class's batch and the server's date
 * @param target What the server's flags call for
 * @param onLeave Leaves, with a one-line result for the screen returned to, or null
 */
@Composable
internal fun ClassDestination(
    client: HttpClient,
    queue: QueueStore,
    place: ClassPlace,
    target: ClassTarget,
    onLeave: (String?) -> Unit,
) {
    val title = place.batchName.takeIf { it.isNotBlank() }?.let(Numerals::freeText)
    // Back leaves through the same door as the back arrow, so a screen's
    // own close runs; the class screen's discard guard sits above this
    // and asks first while marks are unsaved.
    BackHandler { onLeave(null) }
    when (target) {
        is ClassTarget.Record -> RecordOrRead(client, queue, target.clazz, place, title, onLeave)
        is ClassTarget.Plan -> PlanDay(client, queue, target.clazz, place, onLeave)
        is ClassTarget.ReadOnly -> ClassReadOnlyScreen(target.clazz, { onLeave(null) }, title)
        // A list of several classes is the calendar's dialog, never a destination.
        is ClassTarget.Choose -> Unit
    }
}

/**
 * A recordable class: read-only first when it is already recorded, the
 * class screen otherwise or once the teacher chooses "Edit record".
 */
@Composable
private fun RecordOrRead(
    client: HttpClient,
    queue: QueueStore,
    clazz: CalendarClassUi,
    place: ClassPlace,
    title: String?,
    onLeave: (String?) -> Unit,
) {
    var editing by rememberSaveable(clazz.sessionId) { mutableStateOf(clazz.state != CalendarState.TAKEN) }
    val attendance: AttendanceViewModel =
        viewModel(key = "classday-attendance-${clazz.sessionId}") {
            AttendanceViewModel(HttpAttendanceRepository(client), HttpSessionsRepository(client), queue)
        }
    if (!editing) {
        val roster by attendance.state.collectAsState()
        LaunchedEffect(clazz.sessionId) { attendance.load(clazz.sessionId) }
        ClassReadOnlyScreen(
            clazz = clazz,
            onBack = { onLeave(null) },
            title = title,
            seats = (roster as? AttendanceUiState.Marking)?.seats.orEmpty(),
            onEdit = { editing = true },
        )
        return
    }
    RecordDay(client, queue, attendance, clazz, place, onLeave)
}

@Composable
private fun RecordDay(
    client: HttpClient,
    queue: QueueStore,
    attendance: AttendanceViewModel,
    clazz: CalendarClassUi,
    place: ClassPlace,
    onLeave: (String?) -> Unit,
) {
    val title = place.batchName.takeIf { it.isNotBlank() }?.let(Numerals::freeText)
    val model: ClassDayViewModel =
        viewModel(key = "classday-${clazz.sessionId}") {
            val records = HttpRecordRepository(client)
            ClassDayViewModel(attendance, TopicWriter(queue, records), queue, ClassSubjects(records))
        }
    val state by model.state.collectAsState()
    val roster by attendance.state.collectAsState()
    LaunchedEffect(clazz.sessionId) { model.open(clazz, place.batchId) }
    // The marks as they were sent, for the result line once the server has them.
    var sent by remember { mutableStateOf<Pair<Int, Int>?>(null) }
    val close: (String?) -> Unit = { result ->
        model.close()
        onLeave(result)
    }
    val savedLine =
        sent?.let { (present, absent) ->
            stringResource(
                R.string.class_saved_tally,
                title ?: stringResource(R.string.record_title),
                Numerals.count(present),
                Numerals.count(absent),
            )
        } ?: stringResource(R.string.class_saved)

    val fields = state ?: return
    // **Fully saved: back where the teacher came from, with the result said
    // there** (T-Class-States-M, 4). Anything short of that -- kept on the
    // phone, refused, failed -- stays on this screen to be read.
    val fullySaved =
        fields.result == SaveResult.SENT &&
            if (sent != null) {
                roster is AttendanceUiState.Confirmed
            } else {
                roster !is AttendanceUiState.Queued && roster !is AttendanceUiState.Failed
            }
    LaunchedEffect(fullySaved) { if (fullySaved) close(savedLine) }
    val conflict = roster
    if (conflict is AttendanceUiState.Conflicted) {
        ConflictScreen(conflict, onReapply = attendance::reapply, onDiscard = attendance::discard)
        return
    }
    ClassDayScreen(
        state = fields,
        attendance = roster,
        onTopic = model::typeTopic,
        onNotes = model::typeNotes,
        onSubject = model::chooseSubject,
        onToggle = attendance::toggle,
        onSave = {
            (roster as? AttendanceUiState.Marking)?.takeIf { it.writable }?.let { marking ->
                val present = marking.seats.count { it.present }
                sent = present to marking.seats.size - present
            }
            model.save()
        },
        onSaveAsCovered = model::saveAsCovered,
        onDiscardPlan = model::discardPlan,
        onRetry = attendance::retry,
        onDone = { close(null) },
        onBack = { close(null) },
        title = title,
        onAllPresent = attendance::markAllPresent,
        onReloadRoster = { attendance.load(clazz.sessionId) },
        onSuggestion = model::useSuggestion,
    )
}

@Composable
private fun PlanDay(
    client: HttpClient,
    queue: QueueStore,
    clazz: CalendarClassUi,
    place: ClassPlace,
    onLeave: (String?) -> Unit,
) {
    val model: PlanClassViewModel =
        viewModel(key = "classplan-${clazz.sessionId}") {
            val records = HttpRecordRepository(client)
            PlanClassViewModel(TopicWriter(queue, records), queue, ClassSubjects(records))
        }
    val state by model.state.collectAsState()
    LaunchedEffect(clazz.sessionId) { model.open(clazz, place.batchId, place.today) }
    val close = {
        model.close()
        onLeave(null)
    }
    var opened by remember { mutableStateOf(false) }
    LaunchedEffect(state == null) {
        if (state != null) opened = true else if (opened) onLeave(null)
    }
    val screen = state ?: return
    PlanClassScreen(
        state = screen,
        onTopic = model::typeTopic,
        onNotes = model::typeNotes,
        onSubject = model::chooseSubject,
        onSave = model::save,
        onSaveAsCovered = model::saveAsCovered,
        onDiscard = model::discardPlan,
        onDone = close,
        onBack = close,
    )
}
