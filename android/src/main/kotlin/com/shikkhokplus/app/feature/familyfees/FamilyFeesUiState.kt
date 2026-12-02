package com.shikkhokplus.app.feature.familyfees

import com.shikkhokplus.app.core.model.HistoryLine
import com.shikkhokplus.app.core.model.Money

/**
 * One seat the Fees tab reads, before its fees are read.
 *
 * @property enrollmentId The seat
 * @property batchName The batch
 * @property teacherName The teacher, if they gave a name
 */
data class FeeSeatRef(val enrollmentId: String, val batchName: String, val teacherName: String?)

/**
 * Whose seats: the student's own, or one of a guardian's children.
 *
 * @property key Tells two groups apart
 * @property name The child, or null for the student's own seats
 * @property seats The seats, in the server's order
 */
data class FeeGroupRef(val key: String, val name: String?, val seats: List<FeeSeatRef>)

/**
 * What the server says a seat can pay now, from its payables.
 *
 * @property period The earliest month owed, `YYYY-MM`
 * @property amountDue What is owed on that month
 * @property totalDue Everything the seat owes, as the server folded it;
 *   the "Pay ৳X" figure
 * @property laterPeriods How many later months also owe
 * @property daysLate Days past the oldest late due date, or null
 */
data class SeatPayable(
    val period: String,
    val amountDue: Money,
    val totalDue: Money,
    val laterPeriods: Int,
    val daysLate: Int?,
)

/**
 * A month the server still lists as owed.
 *
 * @property period `YYYY-MM`
 * @property partlyPaid Whether the server's status is `partly_paid`
 *   rather than `unpaid`
 * @property outstanding What is still owed, the server's figure
 * @property charged What the month charged
 * @property dueDate When it is due, `yyyy-MM-dd`
 */
data class OwedMonth(
    val period: String,
    val partlyPaid: Boolean,
    val outstanding: Money,
    val charged: Money,
    val dueDate: String,
)

/**
 * A payment line attached to the month it was sent for.
 *
 * @property period `YYYY-MM`
 * @property line The server's latest claim for that month
 */
data class MonthPayment(val period: String, val line: HistoryLine)

/**
 * An exam or other fee still owed.
 *
 * @property id The fee
 * @property label Its name, as the teacher typed it
 * @property owed What is still owed on it
 * @property dueOn When it is due, `yyyy-MM-dd`
 * @property partlyPaid Whether the server's status is `partly_paid`
 */
data class OwedExtra(
    val id: String,
    val label: String,
    val owed: Money,
    val dueOn: String,
    val partlyPaid: Boolean,
)

/** One seat on the Fees tab. */
sealed interface SeatFees {
    /** The seat. */
    val enrollmentId: String

    /** Its batch. */
    val batchName: String

    /**
     * The seat's own reads answered.
     *
     * @property teacherName Who checks its payments, if named
     * @property payable What the server lists as payable now, or null
     * @property outstanding The server's outstanding total, or null when
     *   nothing has been charged yet
     * @property owed Months still owed, oldest first
     * @property waiting Payments sent and not yet checked, newest first
     * @property rejected Payments the teacher did not accept on months
     *   not since settled, newest first
     * @property extra Exam and other fees still owed
     */
    data class Loaded(
        override val enrollmentId: String,
        override val batchName: String,
        val teacherName: String?,
        val payable: SeatPayable?,
        val outstanding: Money?,
        val owed: List<OwedMonth>,
        val waiting: List<MonthPayment>,
        val rejected: List<MonthPayment>,
        val extra: List<OwedExtra>,
    ) : SeatFees {
        /** Nothing owed, waiting, refused or extra: the "nothing due" line. */
        val quiet: Boolean
            get() = owed.isEmpty() && waiting.isEmpty() && rejected.isEmpty() && extra.isEmpty()
    }

    /**
     * The seat's fee history could not be read: named, never guessed at.
     *
     * @property enrollmentId The seat
     * @property batchName The batch
     */
    data class Unavailable(override val enrollmentId: String, override val batchName: String) : SeatFees
}

/**
 * One group of seats on the tab.
 *
 * @property key Tells two groups apart
 * @property name The child, or null for the student's own seats
 * @property seats The seats
 */
data class FeeGroup(val key: String, val name: String?, val seats: List<SeatFees>)

/**
 * The line that heads the family Fees tab.
 *
 * **Three cases cover every seat that loaded.** A seat the family accepted
 * that still owes money is either listed as payable or listed as waiting,
 * because a payment for it is already being checked; the server never
 * leaves it as neither (app/fees/payables.py). So "nothing due" is said
 * only when neither list holds anything, and a seat whose payment is being
 * checked is never headed "nothing due" while its money is still owed.
 */
enum class FeesHeadline {
    /** Something is payable: "Fees due". */
    DUE,

    /** Nothing is payable because payments are being checked. */
    CHECKING,

    /** Nothing payable and nothing being checked. */
    NOTHING_DUE,
}

/** Everything the family Fees tab renders. */
sealed interface FamilyFeesUiState {
    /** Reading. */
    data object Loading : FamilyFeesUiState

    /**
     * Read.
     *
     * @property groups The student's own seats as one unnamed group, or
     *   one group per child
     * @property guardian Whether a guardian is reading
     */
    data class Loaded(val groups: List<FeeGroup>, val guardian: Boolean) : FamilyFeesUiState {
        /** Every seat, in order. */
        val seats: List<SeatFees>
            get() = groups.flatMap { it.seats }
    }

    /**
     * The list of seats could not be read.
     *
     * @property messageKey Names a string resource
     * @property retryable Read from the server's envelope
     */
    data class Failed(val messageKey: String, val retryable: Boolean) : FamilyFeesUiState
}
