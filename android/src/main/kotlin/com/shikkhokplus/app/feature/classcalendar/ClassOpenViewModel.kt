package com.shikkhokplus.app.feature.classcalendar

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.shikkhokplus.app.core.network.SessionDto
import com.shikkhokplus.app.core.ui.CalendarClassUi
import com.shikkhokplus.app.core.ui.CalendarMapper
import com.shikkhokplus.app.core.ui.CalendarState
import com.shikkhokplus.app.feature.auth.AuthResult
import com.shikkhokplus.app.feature.sessions.SessionsRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** Where opening a class by its link stands. */
sealed interface ClassOpenState {
    /** Reading the class. */
    data object Loading : ClassOpenState

    /**
     * The class, and which screen the server's flags call for.
     *
     * @property target Record, plan or read
     * @property today The server's date, `YYYY-MM-DD`, when the month carried it
     */
    data class Ready(val target: ClassTarget, val today: String?) : ClassOpenState

    /**
     * The class could not be read.
     *
     * @property messageKey Names a string resource
     * @property retryable Read from the server's envelope
     */
    data class Failed(val messageKey: String, val retryable: Boolean) : ClassOpenState
}

/**
 * Opens one class from a link (`batches/{id}/classes/{session}`), so the
 * class screen is a real destination: Today's "Take attendance", the
 * calendar and a notification all land on the same screen, and it
 * survives the process being recreated (audit P13).
 *
 * **The flags are the calendar's, as everywhere else.** The month the
 * class sits in carries `recordable`, `plannable` and its notes, and
 * [ClassTapRouter] turns them into a screen exactly as a tap on the
 * calendar does. The link's date is a guess that saves a round trip:
 * a class moved to another month since is found from its own date.
 *
 * A class missing from its month opens read-only from what the class
 * itself says, never as something the teacher may write.
 *
 * @property calendar Where months come from
 * @property sessions Where one class is read
 */
class ClassOpenViewModel(
    private val calendar: ClassCalendarRepository,
    private val sessions: SessionsRepository,
) : ViewModel() {

    private val _state = MutableStateFlow<ClassOpenState>(ClassOpenState.Loading)

    /** What the destination renders. */
    val state: StateFlow<ClassOpenState> = _state.asStateFlow()

    private var asked: Triple<String, String, String?>? = null

    /**
     * Open a class. Opening the one already open changes nothing, so a
     * recreated screen keeps its place.
     *
     * @param batchId The class's batch
     * @param sessionId The class
     * @param date Its date, `YYYY-MM-DD`, if the link carried one
     */
    fun open(batchId: String, sessionId: String, date: String?) {
        val request = Triple(batchId, sessionId, date)
        if (asked == request && _state.value !is ClassOpenState.Failed) return
        asked = request
        _state.value = ClassOpenState.Loading
        viewModelScope.launch { _state.value = find(batchId, sessionId, date) }
    }

    /** Read again after a failure. */
    fun retry() {
        val (batchId, sessionId, date) = asked ?: return
        asked = null
        open(batchId, sessionId, date)
    }

    private suspend fun find(batchId: String, sessionId: String, date: String?): ClassOpenState =
        when (val guessed = date?.let { inMonth(batchId, sessionId, it) }) {
            is Found.Yes -> guessed.state
            is Found.Error -> guessed.state
            else -> fromSession(batchId, sessionId, date)
        }

    /**
     * Read the class itself for its date, then its own month; a class its
     * month does not list opens read-only.
     */
    private suspend fun fromSession(batchId: String, sessionId: String, date: String?): ClassOpenState =
        when (val result = sessions.sessionDetail(sessionId)) {
            is AuthResult.Ok -> {
                val session = result.value.session
                val found = if (session.date != date) inMonth(batchId, sessionId, session.date) else Found.No
                (found as? Found.Yes)?.state
                    ?: ClassOpenState.Ready(ClassTarget.ReadOnly(readOnly(session)), today = null)
            }
            is AuthResult.Refused ->
                ClassOpenState.Failed(result.envelope.error.messageKey, result.envelope.error.retryable)
            AuthResult.TransportFailure -> ClassOpenState.Failed(ClassCalendarViewModel.OFFLINE_KEY, true)
        }

    private sealed interface Found {
        data class Yes(val state: ClassOpenState.Ready) : Found

        data class Error(val state: ClassOpenState.Failed) : Found

        data object No : Found
    }

    private suspend fun inMonth(batchId: String, sessionId: String, date: String): Found {
        val year = date.take(YEAR_DIGITS).toIntOrNull() ?: return Found.No
        val month = date.drop(YEAR_DIGITS + 1).take(2).toIntOrNull() ?: return Found.No
        return when (val result = calendar.month(batchId, year, month)) {
            is AuthResult.Ok -> {
                val view = CalendarMapper.toUi(result.value)
                view.days.flatMap { it.classes }.firstOrNull { it.sessionId == sessionId }
                    ?.let { Found.Yes(ClassOpenState.Ready(ClassTapRouter.forClass(it), view.today)) }
                    ?: Found.No
            }
            is AuthResult.Refused ->
                Found.Error(ClassOpenState.Failed(result.envelope.error.messageKey, result.envelope.error.retryable))
            AuthResult.TransportFailure -> Found.Error(ClassOpenState.Failed(ClassCalendarViewModel.OFFLINE_KEY, true))
        }
    }

    private companion object {
        const val YEAR_DIGITS = 4

        /**
         * A class the calendar does not list, shown as it is and never as
         * writable: the server's own status word picks the heading.
         */
        fun readOnly(session: SessionDto): CalendarClassUi =
            CalendarClassUi(
                sessionId = session.sessionId,
                date = session.date,
                startTime = session.startTime,
                endTime = null,
                subjectName = session.subjectName,
                state =
                    when (session.status) {
                        "held" -> CalendarState.TAKEN
                        "cancelled" -> CalendarState.CANCELLED
                        else -> CalendarState.UPCOMING
                    },
                topic = session.topic,
                notes = null,
                plannable = false,
                recordable = false,
                mark = null,
                topicVersion = session.topicVersion,
                attendanceVersion = session.attendanceVersion,
            )
    }
}
