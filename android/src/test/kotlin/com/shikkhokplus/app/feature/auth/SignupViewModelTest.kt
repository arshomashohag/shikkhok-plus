package com.shikkhokplus.app.feature.auth

import com.shikkhokplus.app.core.model.Identifier
import com.shikkhokplus.app.core.model.IdentifierKind
import com.shikkhokplus.app.core.model.PostalAddress
import com.shikkhokplus.app.core.model.SignupRole
import com.shikkhokplus.app.core.network.ErrorBody
import com.shikkhokplus.app.core.network.ErrorEnvelope
import com.shikkhokplus.app.core.network.SignupResponseDto
import com.shikkhokplus.app.core.network.UsernameAvailabilityDto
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
import kotlin.test.assertIs
import kotlin.test.assertTrue

/**
 * The signup ViewModel's own state machine.
 *
 * [SignupStateMapper] already covers the mapping decisions; this file
 * covers what only the ViewModel has — the in-flight states, the
 * shape check that keeps a bad form off the network, and the
 * **explicit retry** [TC-8, D-9] requires because V1 accepts no write
 * without connectivity.
 *
 * This is the half that did not exist. D1 shipped the screen, the
 * state and the mapper with tests, and no ViewModel and no repository,
 * so nothing could reach the server and the screen was unreachable.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class SignupViewModelTest {

    private companion object {
        val HOME = PostalAddress("House 12", "Road 5", "Dhaka", "1205")
    }


    private val dispatcher = StandardTestDispatcher()

    @BeforeTest
    fun setUp() {
        Dispatchers.setMain(dispatcher)
    }

    @AfterTest
    fun tearDown() {
        Dispatchers.resetMain()
    }

    private class FakeRepository(
        var signupResult: AuthResult<SignupResponseDto> =
            AuthResult.Ok(SignupResponseDto("acc-1", "+8801700000000")),
    ) : SignupRepository {
        var signupCalls = 0
        val sentRoles = mutableListOf<Pair<String, String?>>()

        val sentIdentifiers = mutableListOf<Identifier>()
        val sentUsernames = mutableListOf<String>()
        val usernameLookups = mutableListOf<String>()
        var usernameResult: AuthResult<UsernameAvailabilityDto> = AuthResult.Ok(UsernameAvailabilityDto("available"))

        override suspend fun checkUsername(username: String): AuthResult<UsernameAvailabilityDto> {
            usernameLookups += username
            return usernameResult
        }

        override suspend fun signup(
            identifier: Identifier,
            role: String,
            selfName: String,
            address: PostalAddress,
            username: String,
            centreName: String?,
        ): AuthResult<SignupResponseDto> {
            signupCalls++
            sentIdentifiers += identifier
            sentUsernames += username
            sentRoles += role to centreName
            return signupResult
        }
    }

    private fun refused(
        key: String,
        retryable: Boolean,
    ) = ErrorEnvelope(ErrorBody(code = "REFUSED", messageKey = key, retryable = retryable))

    /** A complete form, by phone unless an identifier is given. */
    private fun form(
        phone: String,
        selfName: String = "Rahim",
        address: PostalAddress = HOME,
        role: SignupRole = SignupRole.STUDENT,
        centreName: String? = null,
        identifier: Identifier = Identifier.phone(phone),
        password: String = "correct horse",
        confirm: String = password,
        username: String = "rahim_math",
    ) = SignupForm(identifier, selfName, address, role, password, confirm, centreName, username)

    @Test
    fun `a refusal about the old number is dropped when it is edited`() = runTest(dispatcher) {
        val model =
            SignupViewModel(FakeRepository(signupResult = AuthResult.Refused(refused("phone.invalid", false))))
        model.submit(form("+8801700000000"))
        advanceUntilIdle()
        assertIs<SignupUiState.Failed>(model.state.value)

        model.numberEdited()

        assertEquals(SignupUiState.Empty, model.state.value)
    }

    @Test
    fun `a malformed number is refused on submit`() = runTest(dispatcher) {
        // The rule still bites — at the point the person says they are
        // done, rather than while they are typing.
        val repo = FakeRepository()
        val model = SignupViewModel(repo)

        model.submit(form("12"))
        advanceUntilIdle()

        assertIs<SignupUiState.Invalid>(model.state.value)
        assertEquals(0, repo.signupCalls, "a bad number must not be sent")
    }

    @Test
    fun `a blank name never reaches the network`() = runTest(dispatcher) {
        val repo = FakeRepository()
        val model = SignupViewModel(repo)

        model.submit(form("+8801700000000", selfName = "  "))
        advanceUntilIdle()

        assertIs<SignupUiState.Invalid>(model.state.value)
        assertEquals(0, repo.signupCalls, "a blank name must not be sent")
    }

    @Test
    fun `a successful signup names where the code went`() = runTest(dispatcher) {
        val repo = FakeRepository()
        val model = SignupViewModel(repo)

        model.submit(form("+8801700000000"))
        advanceUntilIdle()

        val state = assertIs<SignupUiState.CodeSent>(model.state.value)
        assertEquals("+8801700000000", state.codeSentTo)
    }

    @Test
    fun `a server refusal carries the server's own message and retryability`() =
        runTest(dispatcher) {
            // The client decides neither. A number already registered
            // arrives through here like any other refusal: the server
            // names the string and says whether retrying would help.
            val repo =
                FakeRepository(
                    signupResult =
                        AuthResult.Refused(refused("signup.already_registered", false)),
                )
            val model = SignupViewModel(repo)

            model.submit(form("+8801700000000"))
            advanceUntilIdle()

            val state = assertIs<SignupUiState.Failed>(model.state.value)
            assertEquals("signup.already_registered", state.messageKey)
            assertEquals(false, state.retryable)
        }

    @Test
    fun `a transport failure is retryable and retry repeats the last action`() =
        runTest(dispatcher) {
            // **Never automatic.** There is no local queue in V1, so a
            // retry the person did not ask for would be the app
            // deciding to write without connectivity.
            val repo = FakeRepository(signupResult = AuthResult.TransportFailure)
            val model = SignupViewModel(repo)

            model.submit(form("+8801700000000"))
            advanceUntilIdle()

            val state = assertIs<SignupUiState.Failed>(model.state.value)
            assertEquals(true, state.retryable)
            assertEquals(1, repo.signupCalls)

            model.retry()
            advanceUntilIdle()
            assertEquals(2, repo.signupCalls, "retry must repeat the submit")
        }

    @Test
    fun `the phone the form sent is kept for the code step`() = runTest(dispatcher) {
        val repo = FakeRepository()
        val model = SignupViewModel(repo)

        model.submit(form("Rahim", identifier = Identifier.phone("+8801711111111")))
        advanceUntilIdle()

        assertEquals("+8801711111111", model.lastPhone)
    }

    @Test
    fun `a coaching sign-up sends the centre's name, trimmed`() = runTest(dispatcher) {
        val repo = FakeRepository()
        val model = SignupViewModel(repo)

        model.submit(form("+8801700000000", "Rahima", role = SignupRole.COACHING, centreName = "  Udayan Coaching "))
        advanceUntilIdle()

        assertEquals(listOf<Pair<String, String?>>("coaching" to "Udayan Coaching"), repo.sentRoles)
    }

    @Test
    fun `any other role sends no centre name`() = runTest(dispatcher) {
        val repo = FakeRepository()
        val model = SignupViewModel(repo)

        model.submit(form("+8801700000000", role = SignupRole.TEACHER, centreName = "Stale"))
        advanceUntilIdle()

        assertEquals(listOf<Pair<String, String?>>("teacher" to null), repo.sentRoles)
    }

    @Test
    fun `an email sign-up sends the email and asks nothing about a number`() = runTest(dispatcher) {
        val repo = FakeRepository(signupResult = AuthResult.Ok(SignupResponseDto("acc-1", "rafi@example.com")))
        val model = SignupViewModel(repo)

        model.kindChanged(IdentifierKind.EMAIL)
        model.submit(form("", identifier = Identifier.email("rafi@example.com")))
        advanceUntilIdle()

        assertEquals(listOf(Identifier.email("rafi@example.com")), repo.sentIdentifiers)
        assertEquals(SignupUiState.CodeSent("rafi@example.com", IdentifierKind.EMAIL), model.state.value)
    }

    @Test
    fun `a malformed email is refused on submit and never sent`() = runTest(dispatcher) {
        val repo = FakeRepository()
        val model = SignupViewModel(repo)

        model.submit(form("", identifier = Identifier.email("rafi.example.com")))
        advanceUntilIdle()

        assertEquals(SignupUiState.Invalid(listOf(SignupStateMapper.EMAIL_KEY)), model.state.value)
        assertEquals(0, repo.signupCalls)
    }

    @Test
    fun `a short or mismatched password is refused on submit and never sent`() = runTest(dispatcher) {
        val repo = FakeRepository()
        val model = SignupViewModel(repo)

        model.submit(form("+8801700000000", password = "short"))
        assertEquals(SignupUiState.Invalid(listOf(PasswordRules.TOO_SHORT_KEY)), model.state.value)

        model.submit(form("+8801700000000", password = "correct horse", confirm = "correct horsE"))
        assertEquals(SignupUiState.Invalid(listOf(PasswordRules.MISMATCH_KEY)), model.state.value)

        advanceUntilIdle()
        assertEquals(0, repo.signupCalls)
    }

    @Test
    fun `the password is handed over once, and only after the account exists`() = runTest(dispatcher) {
        val repo = FakeRepository(signupResult = AuthResult.TransportFailure)
        val model = SignupViewModel(repo)

        model.submit(form("+8801700000000"))
        advanceUntilIdle()
        assertEquals(null, model.takePassword(), "no account, so nothing to hand over")

        repo.signupResult = AuthResult.Ok(SignupResponseDto("acc-1", "+8801700000000"))
        model.retry()
        advanceUntilIdle()

        assertEquals("correct horse", model.takePassword())
        assertEquals(null, model.takePassword(), "this ViewModel keeps no copy after handing it over")
    }

    @Test
    fun `the form never prints a password`() {
        val printed = form("+8801700000000", password = "correct horse").toString()

        assertTrue("correct horse" !in printed)
    }

    // --- U3: the username and the email lookup [FR2.1, FR3.1, W1, W9] -------

    @Test
    fun `a blank username is refused on the form and nothing is sent`() = runTest(dispatcher) {
        val repo = FakeRepository()
        val model = SignupViewModel(repo)

        model.submit(form("+8801700000000", username = "   "))
        advanceUntilIdle()

        assertEquals(SignupUiState.Invalid(listOf(SignupStateMapper.USERNAME_REQUIRED_KEY)), model.state.value)
        assertEquals(0, repo.signupCalls)
    }

    @Test
    fun `the username is sent trimmed with the account and handed on`() = runTest(dispatcher) {
        val repo = FakeRepository()
        val model = SignupViewModel(repo)

        model.submit(form("+8801700000000", username = "  Rahim.Uddin "))
        advanceUntilIdle()

        assertEquals(listOf("Rahim.Uddin"), repo.sentUsernames)
        assertIs<SignupUiState.CodeSent>(model.state.value)
        // Handed to the code step with the identifier and the password.
        assertEquals("Rahim.Uddin", model.lastUsername)
        assertEquals("correct horse", model.takePassword())
    }

    @Test
    fun `each username refusal is kept for the field and the form is kept`() = runTest(dispatcher) {
        listOf(
            "account.username.too_short",
            "account.username.too_long",
            "account.username.invalid_character",
            "account.username.must_start_with_letter",
            "account.username.bad_dot",
            "account.username.reserved",
            "account.username.unavailable",
        ).forEach { key ->
            val model = SignupViewModel(FakeRepository(signupResult = AuthResult.Refused(refused(key, false))))

            model.submit(form("+8801700000000"))
            advanceUntilIdle()

            assertEquals(SignupUiState.Failed(key, retryable = false), model.state.value)
            assertEquals(key, SignupStateMapper.usernameKeyOf(model.state.value))
        }
    }

    @Test
    fun `a lost connection retries the same form, username included`() = runTest(dispatcher) {
        val repo = FakeRepository(signupResult = AuthResult.TransportFailure)
        val model = SignupViewModel(repo)
        model.submit(form("+8801700000000", username = "nadia_k"))
        advanceUntilIdle()
        assertEquals(SignupUiState.Failed(SignupStateMapper.OFFLINE_KEY, retryable = true), model.state.value)

        repo.signupResult = AuthResult.Ok(SignupResponseDto("acc-1", "+8801700000000"))
        model.retry()
        advanceUntilIdle()

        assertEquals(listOf("nadia_k", "nadia_k"), repo.sentUsernames)
        assertIs<SignupUiState.CodeSent>(model.state.value)
    }

    @Test
    fun `editing the username drops a refusal that was about the old text`() = runTest(dispatcher) {
        val model =
            SignupViewModel(
                FakeRepository(signupResult = AuthResult.Refused(refused("account.username.unavailable", false))),
            )
        model.submit(form("+8801700000000"))
        advanceUntilIdle()

        model.usernameEdited("nadia_k2")

        assertEquals(SignupUiState.Empty, model.state.value)
    }

    @Test
    fun `the username is checked on the public lookup after the pause`() = runTest(dispatcher) {
        val repo = FakeRepository()
        val model = SignupViewModel(repo)

        model.usernameEdited("nadia_k")
        advanceUntilIdle()

        assertEquals(listOf("nadia_k"), repo.usernameLookups)
        assertEquals(com.shikkhokplus.app.core.ui.AvailabilityState.Available, model.availability.state.value)
    }

    @Test
    fun `an unavailable hint does not stop the form being sent`() = runTest(dispatcher) {
        // FR3.2, FR11.3: the hint can be stale; the server's answer stands.
        val repo = FakeRepository()
        repo.usernameResult = AuthResult.Ok(UsernameAvailabilityDto("unavailable"))
        val model = SignupViewModel(repo)
        model.usernameEdited("nadia_k")
        advanceUntilIdle()

        model.submit(form("+8801700000000", username = "nadia_k"))
        advanceUntilIdle()

        assertEquals(1, repo.signupCalls)
    }

    @Test
    fun `the form never prints the username, the identifier or the passwords`() {
        val printed =
            form(
                "+8801999999999",
                identifier = Identifier.email("sentinel@example.invalid"),
                password = "sentinel-pass",
                username = "sentinel_user_7",
            ).toString()

        listOf("sentinel_user_7", "sentinel@example.invalid", "sentinel-pass").forEach {
            assertTrue(it !in printed, printed)
        }
    }

    @Test
    fun `a ViewModel that is cleared drops the password it held`() = runTest(dispatcher) {
        val store = androidx.lifecycle.ViewModelStore()
        val model =
            androidx.lifecycle.ViewModelProvider(
                store,
                object : androidx.lifecycle.ViewModelProvider.Factory {
                    @Suppress("UNCHECKED_CAST")
                    override fun <T : androidx.lifecycle.ViewModel> create(modelClass: Class<T>): T =
                        SignupViewModel(FakeRepository()) as T
                },
            )[SignupViewModel::class.java]
        model.submit(form("+8801700000000"))
        advanceUntilIdle()

        store.clear()

        assertEquals(null, model.takePassword())
    }
}
