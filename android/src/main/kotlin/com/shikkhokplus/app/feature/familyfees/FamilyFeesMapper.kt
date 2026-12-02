package com.shikkhokplus.app.feature.familyfees

import com.shikkhokplus.app.core.network.FeeHistoryDto
import com.shikkhokplus.app.core.network.PayablesDto
import com.shikkhokplus.app.core.network.SeatExtraFeesDto
import com.shikkhokplus.app.core.network.toHistoryLine
import com.shikkhokplus.app.core.model.ClaimOutcome

/**
 * The family Fees tab's reading of each seat's own answers [v2].
 *
 * **Nothing here computes money or a status** [TC-9]. There is no
 * cross-seat endpoint, so each seat's answers are put side by side: the
 * months still owed are the cycles the server marked `unpaid` or
 * `partly_paid`, with the outstanding figure it sent; a payment being
 * checked and one not accepted are the month's latest payment line,
 * attached to the seat whose history it came from; "Pay" is offered only
 * for a seat the server lists as payable, for the amount it sent. No
 * figure is added to another. The web client reads the same way
 * (`web/src/features/family/fees/mappers.ts`).
 */
object FamilyFeesMapper {
    private val owedStatuses = setOf("unpaid", "partly_paid")

    /** Month states after which a refusal is history, not news. */
    private val settledMonths = setOf("paid", "waived")

    /**
     * The payables the server listed, by seat; the first row per seat,
     * which is its earliest month owed.
     *
     * @param dto The server's payables
     * @return One entry per payable seat
     */
    fun payablesBySeat(dto: PayablesDto): Map<String, SeatPayable> {
        val out = LinkedHashMap<String, SeatPayable>()
        dto.payable.forEach { p ->
            if (p.enrollmentId in out) return@forEach
            out[p.enrollmentId] =
                SeatPayable(
                    period = p.period,
                    amountDue = p.amountDue,
                    // The server's whole figure when it sent one; the
                    // month's own figure is the whole figure otherwise.
                    totalDue = p.totalDue ?: p.amountDue,
                    laterPeriods = p.laterPeriods,
                    daysLate = p.daysLate,
                )
        }
        return out
    }

    /**
     * One seat's dues from its history, payable row and extra fees.
     *
     * @param seat Which seat
     * @param history The seat's fee history, as the server sent it
     * @param payable The server's payable row for it, if listed
     * @param extras The seat's exam and other fees, or null when they
     *   failed to load; the months still stand without them
     * @return The seat
     */
    fun seat(
        seat: FeeSeatRef,
        history: FeeHistoryDto,
        payable: SeatPayable?,
        extras: SeatExtraFeesDto?,
    ): SeatFees.Loaded {
        val owed =
            history.cycles
                .filter { it.status in owedStatuses }
                .map { OwedMonth(it.period, it.status == "partly_paid", it.outstanding, it.charged, it.dueDate) }
                .sortedBy { it.period }
        val waiting = mutableListOf<MonthPayment>()
        val rejected = mutableListOf<MonthPayment>()
        history.monthStates.sortedByDescending { it.period }.forEach { month ->
            val line = month.historyLine?.toHistoryLine() ?: return@forEach
            when {
                line.outcome == ClaimOutcome.PENDING -> waiting += MonthPayment(month.period, line)
                line.outcome == ClaimOutcome.REJECTED && month.state !in settledMonths ->
                    rejected += MonthPayment(month.period, line)
            }
        }
        val extra =
            extras?.fees.orEmpty()
                .filter { it.status in owedStatuses }
                .map { OwedExtra(it.extraFeeId, it.label, it.owed, it.dueOn, it.status == "partly_paid") }
        return SeatFees.Loaded(
            enrollmentId = seat.enrollmentId,
            batchName = seat.batchName,
            teacherName = seat.teacherName,
            payable = payable,
            // Nothing charged yet is not the same as everything paid.
            outstanding = history.totalOutstanding.takeIf { history.cycles.isNotEmpty() },
            owed = owed,
            waiting = waiting,
            rejected = rejected,
            extra = extra,
        )
    }

    /**
     * How many payments on the tab are waiting for a teacher's check: a
     * count of rows, not a sum of money.
     *
     * @param seats Every seat
     * @return The count
     */
    fun waitingCount(seats: List<SeatFees>): Int = seats.sumOf { (it as? SeatFees.Loaded)?.waiting?.size ?: 0 }

    /**
     * Whether the server listed anything payable on any seat.
     *
     * @param seats Every seat
     * @return Whether "Fees due" heads the tab
     */
    fun anyPayable(seats: List<SeatFees>): Boolean = seats.any { (it as? SeatFees.Loaded)?.payable != null }

    /**
     * Which line heads the tab, from what the server listed: payable
     * seats first, then payments being checked.
     *
     * **None when a seat failed to load** and nothing else is payable or
     * being checked: that seat may owe, so "Nothing due now" would claim
     * what nobody knows, beside the seat's own "couldn't load" notice.
     *
     * @param seats Every seat
     * @return The headline, or null to draw none
     */
    fun headline(seats: List<SeatFees>): FeesHeadline? =
        when {
            anyPayable(seats) -> FeesHeadline.DUE
            waitingCount(seats) > 0 -> FeesHeadline.CHECKING
            seats.any { it is SeatFees.Unavailable } -> null
            else -> FeesHeadline.NOTHING_DUE
        }
}
