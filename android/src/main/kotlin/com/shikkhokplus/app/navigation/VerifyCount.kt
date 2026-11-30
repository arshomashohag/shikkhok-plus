package com.shikkhokplus.app.navigation

import androidx.compose.runtime.compositionLocalOf
import com.shikkhokplus.app.feature.auth.AuthResult
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Where the to-verify count comes from: the server's count route. */
fun interface VerifyCountSource {
    /**
     * Ask how many payments wait for this teacher.
     *
     * @return The server's count, or why there is none
     */
    suspend fun pendingCount(): AuthResult<Int>
}

/** Where the to-verify count stands. */
sealed interface VerifyCountState {
    /** Not asked yet, or asking for the first time. */
    data object Loading : VerifyCountState

    /**
     * The server's count.
     *
     * @property count How many payments wait
     */
    data class Known(val count: Int) : VerifyCountState

    /**
     * The count could not be read. The badge shows nothing rather than a
     * stale or guessed number; the next navigation asks again.
     */
    data object Failed : VerifyCountState
}

/**
 * The Money tab's to-verify count, read by the shell and shared with the
 * screens that show it (the bar's badge and the "To verify (n)" segment),
 * so one navigation makes one request.
 *
 * **A convenience that never blocks a screen**, as the web's is: a
 * failed read hides the badge, it does not show an error. Re-asked on
 * every top-level navigation, so a payment approved on the Verify screen
 * drops out of the badge when the teacher moves on.
 *
 * A plain state holder rather than an AndroidX ViewModel because it
 * lives inside the session's composition: a ViewModel would sit in the
 * activity's store and could show one account's count to the next.
 *
 * @property source The count route
 */
class VerifyCountModel(
    private val source: VerifyCountSource,
) {
    private val _state = MutableStateFlow<VerifyCountState>(VerifyCountState.Loading)

    /** Where the count stands. */
    val state: StateFlow<VerifyCountState> = _state.asStateFlow()

    /**
     * Ask the server again. While a count is already known it stays on
     * screen until the answer replaces it, so the badge does not blink.
     */
    suspend fun refresh() {
        _state.value =
            when (val result = source.pendingCount()) {
                is AuthResult.Ok -> VerifyCountState.Known(result.value.coerceAtLeast(0))
                is AuthResult.Refused, AuthResult.TransportFailure -> VerifyCountState.Failed
            }
    }

    /** The count to badge, or null when none is known. */
    val count: Int?
        get() = (state.value as? VerifyCountState.Known)?.count
}

/**
 * The to-verify count for the screens under the Money tab, or null when
 * unknown (and always null outside the teacher lens).
 */
val LocalVerifyCount = compositionLocalOf<Int?> { null }
