package com.shikkhokplus.app.feature.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.shikkhokplus.app.core.model.PostalAddress
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** Saves a new account's address, through the profile route. */
fun interface AddressSaver {
    /**
     * Save the address.
     *
     * @param address The parts typed; an empty part is sent as `""`,
     *   which the profile route reads as no value
     * @return What the server answered
     */
    suspend fun save(address: PostalAddress): AuthResult<*>
}

/**
 * Sign-up step 5 of 5: the address, optional for every role [v2,
 * Auth-SignUp-Address-M] (owner decision 2026-11-29).
 *
 * @property address What is typed; every part may be empty
 * @property postcodeInvalid A postcode was typed that is not four digits
 * @property saving The address is with the server
 * @property failedKey Why the last save failed, or null; the input is kept
 * @property done Finished or skipped: the home opens
 */
data class SignupAddressUiState(
    val address: PostalAddress = PostalAddress(),
    val postcodeInvalid: Boolean = false,
    val saving: Boolean = false,
    val failedKey: String? = null,
    val done: Boolean = false,
)

/**
 * Holds the optional address step a brand-new account sees once, after
 * its code (never for a number that already had an account).
 *
 * **Online only** [D-9]: a failed save keeps what was typed and offers
 * Retry, or Skip. "Skip for now", or Finish with nothing typed, sends
 * nothing. A part that is given is still checked for its format — a
 * postcode is four digits — and the server checks the rest.
 *
 * @property repository Saves the address through the profile route
 */
class SignupAddressViewModel(private val repository: AddressSaver) : ViewModel() {
    private val _state = MutableStateFlow(SignupAddressUiState())

    /** What the step renders. */
    val state: StateFlow<SignupAddressUiState> = _state.asStateFlow()

    /**
     * The address changed.
     *
     * @param address What is typed now
     */
    fun edit(address: PostalAddress) {
        _state.update { it.copy(address = address, postcodeInvalid = false) }
    }

    /** "Skip for now": nothing is sent. */
    fun skip() {
        _state.update { if (it.saving) it else it.copy(done = true) }
    }

    /** "Finish": save the parts given, or nothing when none are. */
    fun finish() {
        val current = _state.value
        if (current.saving) return
        val address = current.address
        val postcode = address.postcode.trim()
        if (postcode.isNotEmpty() && !PostalAddress.postcodeIsValid(postcode)) {
            _state.value = current.copy(postcodeInvalid = true)
            return
        }
        if (address.oneLine() == null) {
            _state.value = current.copy(done = true)
            return
        }
        _state.value = current.copy(saving = true, failedKey = null)
        viewModelScope.launch {
            _state.value =
                when (val result = repository.save(address)) {
                    is AuthResult.Ok -> _state.value.copy(saving = false, done = true)
                    is AuthResult.Refused ->
                        _state.value.copy(saving = false, failedKey = result.envelope.error.messageKey)
                    AuthResult.TransportFailure -> _state.value.copy(saving = false, failedKey = OFFLINE_KEY)
                }
        }
    }

    private companion object {
        /** The key shown when the device cannot reach the server at all. */
        const val OFFLINE_KEY: String = "error.network.unreachable"
    }
}
