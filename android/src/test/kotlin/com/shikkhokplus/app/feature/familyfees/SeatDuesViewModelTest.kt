package com.shikkhokplus.app.feature.familyfees

import com.shikkhokplus.app.core.model.Money
import com.shikkhokplus.app.core.network.PayableDto
import com.shikkhokplus.app.core.network.PayablesDto
import com.shikkhokplus.app.feature.auth.AuthResult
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

/** The student home's "Fees due": one Pay per payable seat, from the server's list. */
@OptIn(ExperimentalCoroutinesApi::class)
class SeatDuesViewModelTest {
    private val dispatcher = StandardTestDispatcher()

    @BeforeTest
    fun setUp() = Dispatchers.setMain(dispatcher)

    @AfterTest
    fun tearDown() = Dispatchers.resetMain()

    @Test
    fun `one row per payable seat, with the server's whole figure`() = runTest(dispatcher) {
        var answer: AuthResult<PayablesDto> =
            AuthResult.Ok(
                PayablesDto(
                    listOf(
                        PayableDto("e-1", "Physics", "2026-10", Money.of("600.00"), null, Money.of("1800.00"), 1),
                        PayableDto("e-1", "Physics", "2026-11", Money.of("1200.00"), null, Money.of("1800.00")),
                        PayableDto("e-2", "Chemistry", "2026-11", Money.of("1500.00")),
                    ),
                ),
            )
        val model = SeatDuesViewModel { answer }
        assertEquals(SeatDuesUiState.Loading, model.state.value)

        model.load()
        advanceUntilIdle()

        assertEquals(
            SeatDuesUiState.Loaded(
                listOf(
                    DueSeat("e-1", "Physics", "2026-10", Money.of("1800.00"), 1),
                    // No total sent: the month's own figure is the whole figure.
                    DueSeat("e-2", "Chemistry", "2026-11", Money.of("1500.00"), 0),
                ),
            ),
            model.state.value,
        )

        answer = AuthResult.TransportFailure
        model.load()
        advanceUntilIdle()
        assertEquals(SeatDuesUiState.Failed, model.state.value, "a failed read never says nothing is due")

        answer = AuthResult.Ok(PayablesDto())
        model.load()
        advanceUntilIdle()
        assertEquals(SeatDuesUiState.Loaded(emptyList()), model.state.value)
    }
}
