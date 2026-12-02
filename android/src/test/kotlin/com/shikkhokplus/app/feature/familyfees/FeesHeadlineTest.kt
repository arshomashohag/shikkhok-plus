package com.shikkhokplus.app.feature.familyfees

import com.shikkhokplus.app.core.model.ClaimOutcome
import com.shikkhokplus.app.core.model.HistoryLine
import com.shikkhokplus.app.core.model.Money
import kotlin.test.assertEquals
import kotlin.test.assertNull
import org.junit.Test

/**
 * Which line heads the family Fees tab, from what the server listed.
 *
 * The rule leans on the server's own: a seat that still owes is either
 * payable or waiting on a payment being checked (app/fees/payables.py), so
 * "nothing due" follows only from neither.
 */
class FeesHeadlineTest {
    private fun seat(payable: Boolean = false, waiting: Boolean = false) =
        SeatFees.Loaded(
            enrollmentId = "e-1",
            batchName = "Physics",
            teacherName = null,
            payable = if (payable) SeatPayable("2026-12", Money.of("1500.00"), Money.of("1500.00"), 0, null) else null,
            outstanding = Money.of(if (payable || waiting) "1500.00" else "0.00"),
            owed =
                if (payable || waiting) {
                    listOf(OwedMonth("2026-12", false, Money.of("1500.00"), Money.of("1500.00"), "2026-12-10"))
                } else {
                    emptyList()
                },
            waiting =
                if (waiting) {
                    val line = HistoryLine(Money.of("1500.00"), "Nagad", "2026-12-02", ClaimOutcome.PENDING, null)
                    listOf(MonthPayment("2026-12", line))
                } else {
                    emptyList()
                },
            rejected = emptyList(),
            extra = emptyList(),
        )

    private val failed = SeatFees.Unavailable("e-9", "Biology")

    @Test
    fun `something payable is fees due, even beside a payment being checked`() {
        assertEquals(FeesHeadline.DUE, FamilyFeesMapper.headline(listOf(seat(payable = true), seat(waiting = true))))
    }

    @Test
    fun `nothing payable while a payment is checked is checking, not nothing due`() {
        assertEquals(FeesHeadline.CHECKING, FamilyFeesMapper.headline(listOf(seat(waiting = true))))
    }

    @Test
    fun `nothing payable and nothing waiting is nothing due`() {
        assertEquals(FeesHeadline.NOTHING_DUE, FamilyFeesMapper.headline(listOf(seat())))
    }

    @Test
    fun `a seat that failed to load is never summed up as nothing due`() {
        assertNull(FamilyFeesMapper.headline(listOf(seat(), failed)))
    }

    @Test
    fun `a failed seat does not hide what the others make known`() {
        assertEquals(FeesHeadline.DUE, FamilyFeesMapper.headline(listOf(seat(payable = true), failed)))
        assertEquals(FeesHeadline.CHECKING, FamilyFeesMapper.headline(listOf(seat(waiting = true), failed)))
    }
}
