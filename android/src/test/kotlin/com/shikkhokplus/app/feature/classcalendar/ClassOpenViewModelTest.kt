package com.shikkhokplus.app.feature.classcalendar

import com.shikkhokplus.app.core.network.CalendarClassDto
import com.shikkhokplus.app.core.network.CalendarDayDto
import com.shikkhokplus.app.core.network.MonthViewDto
import com.shikkhokplus.app.core.network.SessionDetailDto
import com.shikkhokplus.app.core.network.SessionDto
import com.shikkhokplus.app.core.ui.CalendarState
import com.shikkhokplus.app.feature.auth.AuthResult
import com.shikkhokplus.app.feature.sessions.SessionsRepository
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs

/**
 * Opening a class by its link (audit P13): which screen it opens is the
 * calendar's flags, read from the class's own month; a guessed date that
 * is wrong costs one more read, never a wrong screen.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class ClassOpenViewModelTest {

    private val dispatcher = StandardTestDispatcher()

    @BeforeTest
    fun setUp() = Dispatchers.setMain(dispatcher)

    @AfterTest
    fun tearDown() = Dispatchers.resetMain()

    private fun month(month: Int, vararg classes: CalendarClassDto) =
        MonthViewDto(
            2026,
            month,
            "2026-09",
            "2026-12",
            days = classes.map { CalendarDayDto(it.date, it.state, listOf(it)) },
            today = "2026-11-29",
        )

    private fun klass(
        id: String,
        date: String,
        state: String = "today",
        recordable: Boolean = false,
        plannable: Boolean = false,
    ) = CalendarClassDto(
        sessionId = id,
        date = date,
        startTime = "16:00:00",
        state = state,
        recordable = recordable,
        plannable = plannable,
    )

    private class Calendar(private val months: Map<Int, AuthResult<MonthViewDto>>) : ClassCalendarRepository {
        val asked = mutableListOf<Int>()

        override suspend fun month(batchId: String, year: Int, month: Int): AuthResult<MonthViewDto> {
            asked += month
            return months[month] ?: AuthResult.TransportFailure
        }
    }

    private class Sessions(private val date: String, private val status: String = "held") : SessionsRepository {
        var reads = 0

        override suspend fun sessions(batchId: String) = AuthResult.Ok(emptyList<SessionDto>())

        override suspend fun sessionDetail(sessionId: String): AuthResult<SessionDetailDto> {
            reads++
            return AuthResult.Ok(
                SessionDetailDto(
                    SessionDto(
                        sessionId = sessionId,
                        date = date,
                        startTime = "16:00:00",
                        origin = "recurrence",
                        status = status,
                        topic = "Optics",
                        topicLogged = true,
                    ),
                ),
            )
        }

        override suspend fun createAdHoc(batchId: String, date: String, startTime: String, batchSubjectId: String?) =
            AuthResult.Ok(Unit)

        override suspend fun reschedule(sessionId: String, date: String, startTime: String) = AuthResult.Ok(Unit)

        override suspend fun cancel(sessionId: String) = AuthResult.Ok(Unit)
    }

    @Test
    fun `a link with the right date opens the class in one read, as its flags say`() = runTest(dispatcher) {
        val calendar = Calendar(mapOf(11 to AuthResult.Ok(month(11, klass("s-1", "2026-11-29", recordable = true)))))
        val sessions = Sessions("2026-11-29")
        val model = ClassOpenViewModel(calendar, sessions)

        model.open("b-1", "s-1", "2026-11-29")
        assertIs<ClassOpenState.Loading>(model.state.value)
        advanceUntilIdle()

        val ready = assertIs<ClassOpenState.Ready>(model.state.value)
        assertIs<ClassTarget.Record>(ready.target)
        assertEquals("2026-11-29", ready.today)
        assertEquals(listOf(11), calendar.asked)
        assertEquals(0, sessions.reads, "the class itself is not read when its month already holds it")
    }

    @Test
    fun `a class moved to another month is found from its own date`() = runTest(dispatcher) {
        val calendar =
            Calendar(
                mapOf(
                    11 to AuthResult.Ok(month(11)),
                    12 to AuthResult.Ok(month(12, klass("s-1", "2026-12-02", "upcoming", plannable = true))),
                ),
            )
        val model = ClassOpenViewModel(calendar, Sessions("2026-12-02", status = "scheduled"))

        model.open("b-1", "s-1", "2026-11-29")
        advanceUntilIdle()

        assertIs<ClassTarget.Plan>(assertIs<ClassOpenState.Ready>(model.state.value).target)
        assertEquals(listOf(11, 12), calendar.asked)
    }

    @Test
    fun `a class missing from its month opens read-only and never as writable`() = runTest(dispatcher) {
        val calendar = Calendar(mapOf(11 to AuthResult.Ok(month(11))))
        val model = ClassOpenViewModel(calendar, Sessions("2026-11-20"))

        model.open("b-1", "s-1", null)
        advanceUntilIdle()

        val read = assertIs<ClassTarget.ReadOnly>(assertIs<ClassOpenState.Ready>(model.state.value).target)
        assertEquals(CalendarState.TAKEN, read.clazz.state)
        assertFalse(read.clazz.recordable)
        assertFalse(read.clazz.plannable)
        assertEquals("Optics", read.clazz.topic)
    }

    @Test
    fun `a month that cannot be read fails with a retry, and the retry reads again`() = runTest(dispatcher) {
        var answer: AuthResult<MonthViewDto> = AuthResult.TransportFailure
        val calendar =
            object : ClassCalendarRepository {
                override suspend fun month(batchId: String, year: Int, month: Int) = answer
            }
        val model = ClassOpenViewModel(calendar, Sessions("2026-11-29"))

        model.open("b-1", "s-1", "2026-11-29")
        advanceUntilIdle()
        val failed = assertIs<ClassOpenState.Failed>(model.state.value)
        assertEquals(ClassCalendarViewModel.OFFLINE_KEY, failed.messageKey)

        answer = AuthResult.Ok(month(11, klass("s-1", "2026-11-29", "taken")))
        model.retry()
        advanceUntilIdle()

        assertIs<ClassTarget.ReadOnly>(assertIs<ClassOpenState.Ready>(model.state.value).target)
    }

    @Test
    fun `opening the class already open changes nothing`() = runTest(dispatcher) {
        val calendar = Calendar(mapOf(11 to AuthResult.Ok(month(11, klass("s-1", "2026-11-29", recordable = true)))))
        val model = ClassOpenViewModel(calendar, Sessions("2026-11-29"))

        model.open("b-1", "s-1", "2026-11-29")
        advanceUntilIdle()
        model.open("b-1", "s-1", "2026-11-29")
        advanceUntilIdle()

        assertEquals(listOf(11), calendar.asked)
    }
}
