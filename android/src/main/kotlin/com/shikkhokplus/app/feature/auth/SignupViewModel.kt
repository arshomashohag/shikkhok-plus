package com.shikkhokplus.app.feature.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.shikkhokplus.app.core.model.Identifier
import com.shikkhokplus.app.core.model.IdentifierKind
import com.shikkhokplus.app.core.model.PostalAddress
import com.shikkhokplus.app.core.model.SignupRole
import com.shikkhokplus.app.core.ui.UsernameAvailabilityChecker
import com.shikkhokplus.app.core.network.SignupResponseDto
import com.shikkhokplus.app.core.network.UsernameAvailabilityDto
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * What the signup screen needs from the network.
 *
 * Declared here rather than in `core.network` for the same reason
 * [AuthRepository] is: the feature states what it needs and the
 * network layer supplies it, so the dependency points inward.
 */
interface SignupRepository {
    /**
     * Ask the public lookup whether a username could be taken [FR3.1].
     *
     * @param username The candidate, trimmed
     * @return The server's answer, a refusal, or a transport failure
     */
    suspend fun checkUsername(username: String): AuthResult<UsernameAvailabilityDto>

    /**
     * Create an account for a phone or an email nobody has registered.
     *
     * @param identifier The phone or email this identity is keyed on
     * @param role The claimed role; nothing verifies it
     * @param selfName The name the person chose for themselves
     * @param address Owner-private, in its four parts; required
     * @param username The username, as typed; judged by the server [FR2.1]
     * @param centreName The coaching centre to open, with `coaching` only
     * @return The new account, a refusal, or a transport failure
     */
    suspend fun signup(
        identifier: Identifier,
        role: String,
        selfName: String,
        address: PostalAddress,
        username: String,
        centreName: String? = null,
    ): AuthResult<SignupResponseDto>
}

/**
 * Holds the signup screen's state. Holds no business logic [TC-9, D-31].
 *
 * Every decision is delegated to [SignupStateMapper], which is the unit
 * the tests target. This class owns the coroutine and the state holder
 * and nothing else, matching [AuthViewModel] deliberately: two screens
 * in one flow that held state differently would be two shapes for the
 * next reader to learn.
 *
 * **V1 accepts no write without connectivity** [TC-8, D-9]. A failure
 * surfaces a state the screen renders with an explicit retry
 * affordance, and [retry] runs only when the person asks.
 */
class SignupViewModel(
    private val repository: SignupRepository,
) : ViewModel() {

    private val _state = MutableStateFlow<SignupUiState>(SignupUiState.Empty)

    /** What the screen renders. */
    val state: StateFlow<SignupUiState> = _state.asStateFlow()

    /**
     * The number the lookup ran against.
     *
     * **Exposed because the screen's `onSubmit` does not carry it.**
     * `SignupScreen` holds the typed number in its own `remember` and
     * its submit callback passes name, address and role only — a
     * contract its Robolectric tests already pin. Reaching back for the
     * number here is cheaper than widening a tested signature, and the
     * value is the same one [lookup] was called with moments earlier.
     */
    var lastPhone: String = ""
        private set

    /**
     * The username the last submitted form carried, trimmed.
     *
     * Handed to the code step with the identifier and the password, so a
     * replacement after `account.username.unavailable` can name what the
     * person typed [FR2.2, NFR1.4]. Not a secret, but owner-private: it
     * is kept in memory only.
     */
    var lastUsername: String = ""
        private set

    /**
     * The live availability check behind the Username field, on the
     * public lookup [FR3.1]. Never disables Create account [FR3.2].
     */
    val availability: UsernameAvailabilityChecker =
        UsernameAvailabilityChecker(viewModelScope, repository::checkUsername)

    private var lastAction: (() -> Unit)? = null

    // The password chosen on the form, between the account being created
    // and the code step taking it. Memory only.
    private var pendingPassword: String? = null

    /**
     * The Username field changed: schedule an availability check, and
     * drop a username refusal that was about the old text.
     *
     * @param text What the field holds now
     */
    fun usernameEdited(text: String) {
        availability.edited(text)
        if (SignupStateMapper.usernameKeyOf(_state.value) != null) _state.value = SignupUiState.Empty
    }

    /**
     * Forget what was said about the number, because it is being changed.
     *
     * **Not a check.** Nothing about the new number is judged here; that
     * is the server's, after the code. This only stops a refusal about
     * the PREVIOUS number from standing beside a number it was never
     * about.
     */
    fun numberEdited() {
        when (_state.value) {
            is SignupUiState.Invalid,
            is SignupUiState.Failed,
            -> _state.value = SignupUiState.Empty
            else -> Unit
        }
    }

    /**
     * Submit the completed form.
     *
     * The shape check is the mapper's and runs first, so a blank name or
     * a short password never reaches the network. Whether the phone or
     * email is already registered, or the password too common, is **not**
     * checked here: those are the server's decisions, and a client copy
     * of either is the validation-divergence path the layer rule names.
     *
     * **The password is not sent with the account.** It is held here in
     * memory until the code is on its way, then handed over once through
     * [takePassword] to the step that verifies the code and sets it.
     *
     * @param form Everything the form holds
     */
    fun submit(form: SignupForm) {
        lastPhone = form.identifier.phone.orEmpty()
        lastUsername = form.username.trim()
        lastAction = { submit(form) }
        pendingPassword = null

        val invalid = SignupStateMapper.validate(form)
        if (invalid != null) {
            _state.value = invalid
            return
        }

        _state.value = SignupUiState.Submitting
        viewModelScope.launch {
            val role = form.role
            val result =
                repository.signup(
                    identifier = form.identifier,
                    role = role.wire,
                    selfName = form.selfName,
                    address = form.address,
                    username = form.username.trim(),
                    centreName = form.centreName?.trim()?.takeIf { role == SignupRole.COACHING && it.isNotEmpty() },
                )
            if (result is AuthResult.Ok) {
                pendingPassword = form.password
                lastAction = null
            }
            _state.value =
                when (result) {
                    is AuthResult.Ok -> SignupStateMapper.afterSignup(result.value, form.identifier.kind)
                    is AuthResult.Refused -> SignupStateMapper.afterError(result.envelope)
                    AuthResult.TransportFailure -> SignupStateMapper.afterTransportFailure()
                }
        }
    }

    /**
     * Hand over the password chosen on the form, once.
     *
     * Called when the code is on its way, by the step that will verify
     * it. The second call returns null: this ViewModel keeps no copy
     * after handing it over.
     *
     * @return The password, or null when there is none to hand over
     */
    fun takePassword(): String? = pendingPassword.also { pendingPassword = null }

    /**
     * Forget what was said about the identifier, because its kind changed
     * between Phone and Email.
     *
     * @param kind The kind now chosen
     */
    fun kindChanged(kind: IdentifierKind) {
        numberEdited()
        if (kind == IdentifierKind.EMAIL) lastPhone = ""
    }

    override fun onCleared() {
        pendingPassword = null
        lastAction = null
        super.onCleared()
    }

    /**
     * Repeat the last action, when the person asks.
     *
     * Never automatic: there is no local queue in V1, so a retry the
     * person did not request would be the app deciding to write
     * without connectivity [TC-8, D-9].
     */
    fun retry() {
        lastAction?.invoke()
    }
}
