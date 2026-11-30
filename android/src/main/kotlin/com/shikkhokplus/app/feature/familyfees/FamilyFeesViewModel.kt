package com.shikkhokplus.app.feature.familyfees

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.shikkhokplus.app.core.network.FeeHistoryDto
import com.shikkhokplus.app.core.network.PayablesDto
import com.shikkhokplus.app.core.network.SeatExtraFeesDto
import com.shikkhokplus.app.feature.auth.AuthResult
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** What the family Fees tab reads, each under the reader's own lens. */
interface FamilyFeesRepository {
    /** Whether a guardian is reading. */
    val guardian: Boolean

    /**
     * The seats to show: the student's own as one group, or one group
     * per child.
     *
     * @return The groups, in the server's order
     */
    suspend fun groups(): AuthResult<List<FeeGroupRef>>

    /**
     * What the group's seats can pay now.
     *
     * @param group The student's seats, or one child's
     * @return The server's payables
     */
    suspend fun payables(group: FeeGroupRef): AuthResult<PayablesDto>

    /**
     * One seat's fee history.
     *
     * @param enrollmentId The seat
     * @return The history
     */
    suspend fun fees(enrollmentId: String): AuthResult<FeeHistoryDto>

    /**
     * One seat's exam and other fees.
     *
     * @param enrollmentId The seat
     * @return The fees
     */
    suspend fun extraFees(enrollmentId: String): AuthResult<SeatExtraFeesDto>
}

/**
 * Holds the family Fees tab [v2]: per seat, what is owed, what is being
 * checked, what was not accepted and why, and "Pay ৳X" where the server
 * lists the seat as payable.
 *
 * Every figure and status is the server's [TC-9]. A seat whose history
 * fails to read is shown as unavailable on its own, never as nothing
 * owed; a failed list of seats, or of what is payable, fails the tab
 * with a retry, because "Nothing due now" must not be said on a guess.
 *
 * @property repository The network
 */
class FamilyFeesViewModel(private val repository: FamilyFeesRepository) : ViewModel() {
    private val _state = MutableStateFlow<FamilyFeesUiState>(FamilyFeesUiState.Loading)

    /** What the screen renders. */
    val state: StateFlow<FamilyFeesUiState> = _state.asStateFlow()

    /** Read everything again; also the retry. */
    fun load() {
        _state.value = FamilyFeesUiState.Loading
        viewModelScope.launch { _state.value = read() }
    }

    private suspend fun read(): FamilyFeesUiState {
        val groups =
            when (val result = repository.groups()) {
                is AuthResult.Ok -> result.value
                is AuthResult.Refused -> return failed(result)
                AuthResult.TransportFailure -> return FamilyFeesUiState.Failed(OFFLINE_KEY, true)
            }
        return coroutineScope {
            val read = groups.map { group -> async { readGroup(group) } }.awaitAll()
            read.firstNotNullOfOrNull { it.second } ?: FamilyFeesUiState.Loaded(
                read.mapNotNull { it.first },
                repository.guardian,
            )
        }
    }

    private suspend fun readGroup(group: FeeGroupRef): Pair<FeeGroup?, FamilyFeesUiState.Failed?> {
        if (group.seats.isEmpty()) return FeeGroup(group.key, group.name, emptyList()) to null
        val payables =
            when (val result = repository.payables(group)) {
                is AuthResult.Ok -> FamilyFeesMapper.payablesBySeat(result.value)
                is AuthResult.Refused -> return null to failed(result)
                AuthResult.TransportFailure -> return null to FamilyFeesUiState.Failed(OFFLINE_KEY, true)
            }
        val seats = coroutineScope { group.seats.map { seat -> async { readSeat(seat, payables[seat.enrollmentId]) } } }
        return FeeGroup(group.key, group.name, seats.awaitAll()) to null
    }

    private suspend fun readSeat(seat: FeeSeatRef, payable: SeatPayable?): SeatFees =
        coroutineScope {
            val history = async { repository.fees(seat.enrollmentId) }
            val extras = async { repository.extraFees(seat.enrollmentId) }
            when (val fees = history.await()) {
                is AuthResult.Ok ->
                    FamilyFeesMapper.seat(
                        seat,
                        fees.value,
                        payable,
                        (extras.await() as? AuthResult.Ok)?.value,
                    )
                else -> SeatFees.Unavailable(seat.enrollmentId, seat.batchName)
            }
        }

    private fun failed(refused: AuthResult.Refused): FamilyFeesUiState.Failed =
        FamilyFeesUiState.Failed(refused.envelope.error.messageKey, refused.envelope.error.retryable)

    private companion object {
        /** The key shown when the device cannot reach the server at all. */
        const val OFFLINE_KEY: String = "error.network.unreachable"
    }
}
