package com.shikkhokplus.app.feature.attendance

import com.shikkhokplus.app.core.network.RosterSeatDto
import com.shikkhokplus.app.core.network.SessionDetailDto
import com.shikkhokplus.app.core.network.SessionDto
import com.shikkhokplus.app.core.network.SessionRosterDto
import com.shikkhokplus.app.core.queue.QueueStore
import com.shikkhokplus.app.core.queue.QueuedWrite
import com.shikkhokplus.app.core.queue.SendOutcome
import com.shikkhokplus.app.core.queue.TestQueueCipher
import com.shikkhokplus.app.feature.auth.AuthResult
import com.shikkhokplus.app.feature.sessions.SessionsRepository
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue

/**
 * "All present" and the edited flag the class screen's discard guard
 * reads: both on the device only, and neither on a roster the server
 * will not take.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class AttendanceAllPresentTest {

    @get:Rule
    val folder: TemporaryFolder = TemporaryFolder()

    private val dispatcher = StandardTestDispatcher()

    @Before
    fun setUp() = Dispatchers.setMain(dispatcher)

    @After
    fun tearDown() = Dispatchers.resetMain()

    private fun model(writable: Boolean): AttendanceViewModel {
        val detail =
            SessionDetailDto(
                SessionDto(
                    sessionId = "s-1",
                    date = "2026-11-29",
                    startTime = "16:00",
                    origin = "recurrence",
                    status = "scheduled",
                    attendanceVersion = 3,
                ),
                seats = listOf(RosterSeatDto("e-1", "Rahim", false), RosterSeatDto("e-2", "Karim", true)),
                writable = writable,
            )
        val sessions =
            object : SessionsRepository {
                override suspend fun sessions(batchId: String) = AuthResult.Ok(emptyList<SessionDto>())

                override suspend fun sessionDetail(sessionId: String) = AuthResult.Ok(detail)

                override suspend fun createAdHoc(
                    batchId: String,
                    date: String,
                    startTime: String,
                    batchSubjectId: String?,
                ) = AuthResult.Ok(Unit)

                override suspend fun reschedule(sessionId: String, date: String, startTime: String) =
                    AuthResult.Ok(Unit)

                override suspend fun cancel(sessionId: String) = AuthResult.Ok(Unit)
            }
        val repository =
            object : AttendanceRepository {
                override suspend fun submit(item: QueuedWrite) = SendOutcome.Applied(item.baseVersion + 1)

                override suspend fun currentRoster(sessionId: String) =
                    AuthResult.Ok(SessionRosterDto(emptyList(), 0, writable = true))
            }
        return AttendanceViewModel(
            repository,
            sessions,
            QueueStore(File(folder.root, QueueStore.FILE_NAME), TestQueueCipher),
        )
    }

    @Test
    fun `a fresh roster is not edited, and All present marks every seat and is`() = runTest(dispatcher) {
        val model = model(writable = true)
        model.load("s-1")
        advanceUntilIdle()
        assertFalse(assertIs<AttendanceUiState.Marking>(model.state.value).edited)

        model.markAllPresent()

        val marking = assertIs<AttendanceUiState.Marking>(model.state.value)
        assertTrue(marking.seats.all { it.present })
        assertTrue(marking.edited)
    }

    @Test
    fun `a toggle marks the roster edited`() = runTest(dispatcher) {
        val model = model(writable = true)
        model.load("s-1")
        advanceUntilIdle()
        val seat = assertIs<AttendanceUiState.Marking>(model.state.value).seats.first()

        model.toggle(seat, false)

        assertTrue(assertIs<AttendanceUiState.Marking>(model.state.value).edited)
    }

    @Test
    fun `All present changes nothing on a roster the server will not take`() = runTest(dispatcher) {
        val model = model(writable = false)
        model.load("s-1")
        advanceUntilIdle()
        val before = model.state.value

        model.markAllPresent()

        assertEquals(before, model.state.value)
    }
}
