package com.shikkhokplus.app.feature.familyfees

import com.shikkhokplus.app.core.model.ClaimOutcome
import com.shikkhokplus.app.core.model.Money
import com.shikkhokplus.app.core.network.ErrorBody
import com.shikkhokplus.app.core.network.ErrorEnvelope
import com.shikkhokplus.app.core.network.FeeCycleDto
import com.shikkhokplus.app.core.network.FeeHistoryDto
import com.shikkhokplus.app.core.network.HistoryLineDto
import com.shikkhokplus.app.core.network.MonthStateDto
import com.shikkhokplus.app.core.network.PayableDto
import com.shikkhokplus.app.core.network.PayablesDto
import com.shikkhokplus.app.core.network.SeatExtraFeeDto
import com.shikkhokplus.app.core.network.SeatExtraFeesDto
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
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The family Fees tab [v2]: per seat what the server says is owed, what
 * is waiting and what was refused, attached to the right seat, and Pay
 * only where the server lists the seat as payable.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class FamilyFeesViewModelTest {
    private val dispatcher = StandardTestDispatcher()

    @BeforeTest
    fun setUp() = Dispatchers.setMain(dispatcher)

    @AfterTest
    fun tearDown() = Dispatchers.resetMain()

    private val physics = FeeSeatRef("e-1", "Physics", "Rahima")
    private val chemistry = FeeSeatRef("e-2", "Chemistry", null)

    private fun history(
        cycles: List<FeeCycleDto> = emptyList(),
        total: String = "0.00",
        months: List<MonthStateDto> = emptyList(),
    ) = FeeHistoryDto(cycles, Money.of(total), months)

    private fun cycle(period: String, status: String, outstanding: String = "1200.00") =
        FeeCycleDto(period, "$period-10", Money.of("1200.00"), Money.of(outstanding), status)

    private fun line(status: String, note: String? = null) =
        HistoryLineDto(Money.of("1200.00"), "bKash", "2026-10-05", status, note)

    private class Fake(
        var groups: AuthResult<List<FeeGroupRef>>,
        var payables: AuthResult<PayablesDto> = AuthResult.Ok(PayablesDto()),
        val fees: MutableMap<String, AuthResult<FeeHistoryDto>> = mutableMapOf(),
        val extras: MutableMap<String, AuthResult<SeatExtraFeesDto>> = mutableMapOf(),
        override val guardian: Boolean = false,
    ) : FamilyFeesRepository {
        val payableReads = mutableListOf<String>()

        override suspend fun groups() = groups

        override suspend fun payables(group: FeeGroupRef): AuthResult<PayablesDto> {
            payableReads += group.key
            return payables
        }

        override suspend fun fees(enrollmentId: String) = fees.getValue(enrollmentId)

        override suspend fun extraFees(enrollmentId: String) =
            extras[enrollmentId] ?: AuthResult.Ok(SeatExtraFeesDto())
    }

    @Test
    fun `each seat shows its own owed months, waiting and refused payments`() = runTest(dispatcher) {
        val fake =
            Fake(
                AuthResult.Ok(listOf(FeeGroupRef("me", null, listOf(physics, chemistry)))),
                fees =
                    mutableMapOf(
                        "e-1" to
                            AuthResult.Ok(
                                history(
                                    listOf(
                                        cycle("2026-11", "unpaid"),
                                        cycle("2026-10", "partly_paid", "600.00"),
                                        cycle("2026-09", "paid", "0.00"),
                                        cycle("2026-08", "waived", "0.00"),
                                    ),
                                    total = "1800.00",
                                    months =
                                        listOf(
                                            MonthStateDto("2026-10", "checking", line("pending")),
                                            MonthStateDto("2026-11", "unpaid", line("rejected", "ID used before")),
                                        ),
                                ),
                            ),
                        "e-2" to
                            AuthResult.Ok(
                                history(
                                    listOf(cycle("2026-11", "paid", "0.00")),
                                    months = listOf(MonthStateDto("2026-11", "paid", line("rejected"))),
                                ),
                            ),
                    ),
            )
        val model = FamilyFeesViewModel(fake)

        model.load()
        advanceUntilIdle()

        val loaded = assertIs<FamilyFeesUiState.Loaded>(model.state.value)
        val (first, second) = loaded.seats.map { assertIs<SeatFees.Loaded>(it) }
        assertEquals(listOf("2026-10", "2026-11"), first.owed.map { it.period }, "unpaid and partly paid, oldest first")
        assertTrue(first.owed.first().partlyPaid)
        assertEquals(Money.of("1800.00"), first.outstanding, "the server's total, never a sum")
        assertEquals(listOf("2026-10"), first.waiting.map { it.period })
        assertEquals("ID used before", first.rejected.single().line.decisionNote)
        assertEquals(ClaimOutcome.REJECTED, first.rejected.single().line.outcome)
        assertTrue(second.rejected.isEmpty(), "a refusal on a month since paid is history, not news")
        assertTrue(second.quiet)
        assertEquals(1, FamilyFeesMapper.waitingCount(loaded.seats))
    }

    @Test
    fun `Pay is offered only for a seat the server lists, for its whole figure`() = runTest(dispatcher) {
        val fake =
            Fake(
                AuthResult.Ok(listOf(FeeGroupRef("me", null, listOf(physics, chemistry)))),
                payables =
                    AuthResult.Ok(
                        PayablesDto(
                            listOf(
                                PayableDto(
                                    "e-1",
                                    "Physics",
                                    "2026-10",
                                    Money.of("600.00"),
                                    null,
                                    Money.of("1800.00"),
                                    1,
                                    12,
                                ),
                                PayableDto("e-1", "Physics", "2026-11", Money.of("1200.00"), null, Money.of("1800.00")),
                            ),
                        ),
                    ),
                fees = mutableMapOf("e-1" to AuthResult.Ok(history()), "e-2" to AuthResult.Ok(history())),
            )
        val model = FamilyFeesViewModel(fake)

        model.load()
        advanceUntilIdle()

        val seats = assertIs<FamilyFeesUiState.Loaded>(model.state.value).seats.map { it as SeatFees.Loaded }
        val payable = seats[0].payable!!
        assertEquals("2026-10", payable.period, "the earliest month owed")
        assertEquals(Money.of("1800.00"), payable.totalDue)
        assertEquals(12, payable.daysLate)
        assertNull(seats[1].payable)
        assertNull(seats[0].outstanding, "nothing charged is not the same as paid")
        assertTrue(FamilyFeesMapper.anyPayable(seats))
    }

    @Test
    fun `a guardian reads payables per child and the seats under each child`() = runTest(dispatcher) {
        val fake =
            Fake(
                AuthResult.Ok(
                    listOf(
                        FeeGroupRef("c-1", "Tasnim", listOf(physics)),
                        FeeGroupRef("c-2", "Rafi", listOf(chemistry)),
                    ),
                ),
                fees = mutableMapOf("e-1" to AuthResult.Ok(history()), "e-2" to AuthResult.Ok(history())),
                guardian = true,
            )
        val model = FamilyFeesViewModel(fake)

        model.load()
        advanceUntilIdle()

        val loaded = assertIs<FamilyFeesUiState.Loaded>(model.state.value)
        assertTrue(loaded.guardian)
        assertEquals(listOf("Tasnim", "Rafi"), loaded.groups.map { it.name })
        assertEquals(listOf("c-1", "c-2"), fake.payableReads)
    }

    @Test
    fun `a seat whose history fails is unavailable on its own, and extras failing keeps the months`() =
        runTest(dispatcher) {
            val fake =
                Fake(
                    AuthResult.Ok(listOf(FeeGroupRef("me", null, listOf(physics, chemistry)))),
                    fees =
                        mutableMapOf(
                            "e-1" to AuthResult.TransportFailure,
                            "e-2" to AuthResult.Ok(history(listOf(cycle("2026-11", "unpaid")), "1200.00")),
                        ),
                    extras = mutableMapOf("e-2" to AuthResult.TransportFailure),
                )
            val model = FamilyFeesViewModel(fake)

            model.load()
            advanceUntilIdle()

            val seats = assertIs<FamilyFeesUiState.Loaded>(model.state.value).seats
            assertIs<SeatFees.Unavailable>(seats[0])
            assertEquals(1, assertIs<SeatFees.Loaded>(seats[1]).owed.size)
        }

    @Test
    fun `exam and other fees still owed are listed, and settled ones are not`() = runTest(dispatcher) {
        val fee = { id: String, status: String ->
            val owed = Money.of("300.00")
            SeatExtraFeeDto(id, "Model test", "exam", "2026-11-20", owed, Money.of("0.00"), owed, status)
        }
        val fake =
            Fake(
                AuthResult.Ok(listOf(FeeGroupRef("me", null, listOf(physics)))),
                fees = mutableMapOf("e-1" to AuthResult.Ok(history())),
                extras =
                    mutableMapOf(
                        "e-1" to AuthResult.Ok(SeatExtraFeesDto(listOf(fee("f-1", "unpaid"), fee("f-2", "paid")))),
                    ),
            )
        val model = FamilyFeesViewModel(fake)

        model.load()
        advanceUntilIdle()

        val seat = assertIs<FamilyFeesUiState.Loaded>(model.state.value).seats.single() as SeatFees.Loaded
        assertEquals(listOf("f-1"), seat.extra.map { it.id })
        assertFalse(seat.quiet)
    }

    @Test
    fun `a failed list or payables read fails the tab, and retry reads again`() = runTest(dispatcher) {
        val refused = AuthResult.Refused(ErrorEnvelope(ErrorBody("FORBIDDEN", false, "error.forbidden")))
        val fake =
            Fake(
                AuthResult.TransportFailure,
                fees = mutableMapOf("e-1" to AuthResult.Ok(history())),
            )
        val model = FamilyFeesViewModel(fake)
        assertEquals(FamilyFeesUiState.Loading, model.state.value)

        model.load()
        advanceUntilIdle()
        assertEquals(FamilyFeesUiState.Failed("error.network.unreachable", true), model.state.value)

        fake.groups = AuthResult.Ok(listOf(FeeGroupRef("me", null, listOf(physics))))
        fake.payables = refused
        model.load()
        advanceUntilIdle()
        assertEquals(FamilyFeesUiState.Failed("error.forbidden", false), model.state.value)

        fake.payables = AuthResult.Ok(PayablesDto())
        model.load()
        advanceUntilIdle()
        assertIs<FamilyFeesUiState.Loaded>(model.state.value)
    }

    @Test
    fun `no seats is an empty tab, not a failure`() = runTest(dispatcher) {
        val model = FamilyFeesViewModel(Fake(AuthResult.Ok(listOf(FeeGroupRef("me", null, emptyList())))))

        model.load()
        advanceUntilIdle()

        assertTrue(assertIs<FamilyFeesUiState.Loaded>(model.state.value).seats.isEmpty())
    }
}
