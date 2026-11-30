package com.shikkhokplus.app.feature.today

import com.shikkhokplus.app.core.model.Money
import com.shikkhokplus.app.core.network.DuesGroupDto
import com.shikkhokplus.app.core.network.DuesResponseDto
import com.shikkhokplus.app.core.network.DuesRowDto
import com.shikkhokplus.app.core.network.DuesSummaryDto
import com.shikkhokplus.app.core.network.OutstandingDto
import com.shikkhokplus.app.core.network.ReminderResultDto
import com.shikkhokplus.app.core.network.TodayDto
import com.shikkhokplus.app.feature.auth.AuthResult
import com.shikkhokplus.app.feature.dues.DuesGroupKind
import com.shikkhokplus.app.feature.dues.DuesRepository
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
import kotlin.test.assertIs
import kotlin.test.assertNull

/**
 * Today's outstanding card reads the server's dues groups beside the day
 * (T-Today-M): the bar's "not late yet" part is the server's group and
 * share, and a dues read that fails never fails the day.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class TodayDuesTest {

    private val dispatcher = StandardTestDispatcher()

    @BeforeTest
    fun setUp() = Dispatchers.setMain(dispatcher)

    @AfterTest
    fun tearDown() = Dispatchers.resetMain()

    private val day =
        TodayDto(
            date = "2026-11-29",
            outstanding = OutstandingDto(Money.of("48600.00"), Money.of("18000.00"), 7, 4),
            toVerifyCount = 0,
            hasBatches = true,
        )

    private val today =
        object : TodayRepository {
            override suspend fun today() = AuthResult.Ok(day)
        }

    private class Dues(private val answer: AuthResult<DuesResponseDto>) : DuesRepository {
        override suspend fun dues() = answer

        override suspend fun remind(enrollmentIds: List<String>) = AuthResult.Ok(ReminderResultDto(0, 0))
    }

    private val owed =
        DuesResponseDto(
            summary =
                DuesSummaryDto(
                    total = Money.of("48600.00"),
                    count = 31,
                    lateTotal = Money.of("31200.00"),
                    remindable = 20,
                    groups =
                        listOf(
                            DuesGroupDto("over_30", Money.of("18000.00"), 7, 37),
                            DuesGroupDto("late", Money.of("13200.00"), 11, 27),
                            DuesGroupDto("not_late", Money.of("17400.00"), 13, 36),
                        ),
                ),
            rows = listOf(DuesRowDto("e-1", "b-1", "Batch A", "Rafi", Money.of("1200.00"))),
        )

    @Test
    fun `the day carries the server's groups, not late included`() = runTest(dispatcher) {
        val model = TodayViewModel(today, Dues(AuthResult.Ok(owed)))
        model.load()
        advanceUntilIdle()

        val dues = assertIs<TodayUiState.Loaded>(model.state.value).dues
        assertEquals(31, dues?.count)
        val notLate = dues?.groups?.single { it.kind == DuesGroupKind.NOT_LATE }
        assertEquals(36, notLate?.share)
        assertEquals(Money.of("17400.00"), notLate?.total)
    }

    @Test
    fun `a dues read that fails leaves the day, without the bar`() = runTest(dispatcher) {
        val model = TodayViewModel(today, Dues(AuthResult.TransportFailure))
        model.load()
        advanceUntilIdle()

        assertNull(assertIs<TodayUiState.Loaded>(model.state.value).dues)
    }

    @Test
    fun `a class's end time is carried for the agenda's range`() {
        val state =
            TodayStateMapper.afterLoad(
                day.copy(
                    classes =
                        listOf(
                            com.shikkhokplus.app.core.network.TodayClassDto(
                                sessionId = "s-1",
                                batchId = "b-1",
                                batchName = "Batch A",
                                startTime = "16:00:00",
                                endTime = "17:30:00",
                                status = "scheduled",
                                topicLogged = false,
                                attendanceVersion = 0,
                                topicVersion = 0,
                                isNext = true,
                            ),
                        ),
                ),
            )
        assertEquals("17:30", assertIs<TodayUiState.Loaded>(state).classes.single().endTime)
    }
}
