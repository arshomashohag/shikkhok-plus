package com.shikkhokplus.app.feature.familyfees

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.shikkhokplus.app.core.model.Money
import com.shikkhokplus.app.core.network.PayablesDto
import com.shikkhokplus.app.feature.auth.AuthResult
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** The student's payables, for the "Fees due" card on My batches. */
fun interface SeatDuesRepository {
    /**
     * Read what the student's seats can pay now.
     *
     * @return The server's payables
     */
    suspend fun payables(): AuthResult<PayablesDto>
}

/**
 * One seat the server lists as payable, as a home card shows it.
 *
 * @property enrollmentId The seat; its "Pay ৳X" opens THAT seat's flow
 * @property batchName The batch
 * @property period The earliest month owed, `YYYY-MM`
 * @property totalDue Everything the seat owes, the server's figure
 * @property laterPeriods How many later months also owe
 */
data class DueSeat(
    val enrollmentId: String,
    val batchName: String,
    val period: String,
    val totalDue: Money,
    val laterPeriods: Int,
)

/** What the home's "Fees due" card shows. */
sealed interface SeatDuesUiState {
    /** Reading; the card says only "Fees". */
    data object Loading : SeatDuesUiState

    /**
     * Read.
     *
     * @property seats One per payable seat, in the server's order; empty
     *   is "Nothing due now"
     */
    data class Loaded(val seats: List<DueSeat>) : SeatDuesUiState

    /** The read failed: no claim either way about what is owed. */
    data object Failed : SeatDuesUiState
}

/**
 * Holds the student home's "Fees due" card [v2]: "Pay ৳X" for each seat
 * the server lists as payable, and nothing worked out from the chips
 * [TC-9]. A failed read says payments cannot be shown, never "Nothing
 * due".
 *
 * @property repository The network
 */
class SeatDuesViewModel(private val repository: SeatDuesRepository) : ViewModel() {
    private val _state = MutableStateFlow<SeatDuesUiState>(SeatDuesUiState.Loading)

    /** What the card renders. */
    val state: StateFlow<SeatDuesUiState> = _state.asStateFlow()

    /** Read the payables; also the retry. */
    fun load() {
        viewModelScope.launch {
            _state.value =
                when (val result = repository.payables()) {
                    is AuthResult.Ok -> SeatDuesUiState.Loaded(dueSeats(result.value))
                    else -> SeatDuesUiState.Failed
                }
        }
    }

    /** The mapping, for the tests. */
    internal companion object {
        /**
         * One row per payable seat: its first, earliest-month row.
         *
         * @param dto The server's payables
         * @return The seats
         */
        fun dueSeats(dto: PayablesDto): List<DueSeat> =
            FamilyFeesMapper.payablesBySeat(dto).map { (seat, payable) ->
                DueSeat(
                    enrollmentId = seat,
                    batchName = dto.payable.first { it.enrollmentId == seat }.batchName,
                    period = payable.period,
                    totalDue = payable.totalDue,
                    laterPeriods = payable.laterPeriods,
                )
            }
    }
}
