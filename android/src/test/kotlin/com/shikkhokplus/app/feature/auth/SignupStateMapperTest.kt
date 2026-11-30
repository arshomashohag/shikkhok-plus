package com.shikkhokplus.app.feature.auth

import com.shikkhokplus.app.core.model.PostalAddress
import com.shikkhokplus.app.core.model.SignupRole
import com.shikkhokplus.app.core.network.AlreadyAddedDto
import com.shikkhokplus.app.core.network.ApiClient
import com.shikkhokplus.app.core.network.ErrorBody
import com.shikkhokplus.app.core.network.ErrorEnvelope
import com.shikkhokplus.app.core.network.SignupResponseDto
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull

/**
 * The signup screen's decisions, mapped from server answers.
 *
 * The two that carry weight are the role LOCK on the already-added
 * path -- where a wrong lock contradicts a person's own seat -- and the
 * boundary between what this client validates and what the server
 * decides.
 */
class SignupStateMapperTest {

    private companion object {
        val HOME = PostalAddress("House 12", "Road 5", "Dhaka", "1205")
    }

    @Test
    fun `the address is optional and only a typed postcode must be four digits`() {
        // v2 (owner decision 2026-11-29) replaced "required, in four
        // parts" with optional in every part; this test changed with it.
        val missingRoad = SignupStateMapper.validate("+8801700000000", "Rahim", HOME.copy(road = " "))
        val none = SignupStateMapper.validate("+8801700000000", "Rahim", PostalAddress())
        val shortPostcode = SignupStateMapper.validate("+8801700000000", "Rahim", HOME.copy(postcode = "120"))

        assertNull(missingRoad)
        assertNull(none)
        assertEquals(listOf(SignupStateMapper.ADDRESS_KEY), shortPostcode?.fieldKeys)
        assertNull(SignupStateMapper.validate("+8801700000000", "Rahim", HOME.copy(postcode = "১২০৫")))
    }


    @Test
    fun `a number with no seat gives the empty form`() {
        val state = SignupStateMapper.afterLookup(AlreadyAddedDto(alreadyAdded = false))

        assertIs<SignupUiState.Empty>(state)
    }

    @Test
    fun `an added number locks the role`() {
        // AC1.12.1. The role is locked; no name is carried [C-06].
        val state =
            SignupStateMapper.afterLookup(
                AlreadyAddedDto(alreadyAdded = true, role = "guardian"),
            )

        val added = assertIs<SignupUiState.AlreadyAdded>(state)
        assertEquals(SignupRole.GUARDIAN, added.lockedRole)
    }

    @Test
    fun `an unknown role fails rather than locking to a guess`() {
        // Locking the form to a guessed role contradicts the seat the
        // person actually holds, which is worse than not locking it.
        val state =
            SignupStateMapper.afterLookup(
                AlreadyAddedDto(alreadyAdded = true, role = "headmaster"),
            )

        val failed = assertIs<SignupUiState.Failed>(state)
        assertEquals(SignupStateMapper.UNEXPECTED_KEY, failed.messageKey)
    }

    @Test
    fun `a seat claimed without a role is a failure`() {
        val state =
            SignupStateMapper.afterLookup(AlreadyAddedDto(alreadyAdded = true))

        assertIs<SignupUiState.Failed>(state)
    }

    @Test
    fun `the server's deprecated empty display name is parsed and ignored`() {
        // The live server still sends display_name = "" [C-06]. It must
        // decode, and must not become anything the screen could copy.
        val dto =
            ApiClient.json.decodeFromString<AlreadyAddedDto>(
                """{"already_added": true, "display_name": "", "role": "student"}""",
            )

        assertEquals(
            SignupUiState.AlreadyAdded(lockedRole = SignupRole.STUDENT),
            SignupStateMapper.afterLookup(dto),
        )
    }

    @Test
    fun `validation checks format and never policy`() {
        // **The layer boundary** [team: Layer boundaries]. Client-side
        // validation is format-only. Whether a number already has an
        // account is a server decision, and a client copy of that rule
        // is the validation-divergence erosion path.
        assertNull(SignupStateMapper.validate("+8801700000000", "Rahim", HOME))

        val tooShort = SignupStateMapper.validate("123", "Rahim", HOME)
        assertEquals(listOf(SignupStateMapper.PHONE_KEY), tooShort?.fieldKeys)

        val blankName = SignupStateMapper.validate("+8801700000000", "   ", HOME)
        assertEquals(listOf(SignupStateMapper.NAME_KEY), blankName?.fieldKeys)
    }

    @Test
    fun `an address is never rejected for its shape`() {
        // Bangladesh addresses do not decompose cleanly into line, city
        // and postcode, so a format rule would reject real ones. The
        // field is optional and unvalidated by design.
        assertNull(SignupStateMapper.validate("+8801700000000", "Rahim", HOME))
    }

    @Test
    fun `a successful signup names the number the code went to`() {
        // AC1.11.4: the submit action states its destination, so a
        // person can tell which number they are about to be texted.
        val state =
            SignupStateMapper.afterSignup(
                SignupResponseDto(
                    accountId = "a-1",
                    codeSentTo = "+8801700000000",
                ),
            )

        assertEquals(
            "+8801700000000",
            assertIs<SignupUiState.CodeSent>(state).codeSentTo,
        )
    }

    @Test
    fun `a duplicate number arrives as a server-named failure`() {
        // BR4.4, AC1.12.4. The server names the string and says whether
        // a retry would help; the client renders it beside a path to
        // log in and decides neither.
        val state =
            SignupStateMapper.afterError(
                ErrorEnvelope(
                    ErrorBody(
                        code = "ACCOUNT_EXISTS",
                        retryable = false,
                        messageKey = "signup.number.already_registered",
                    ),
                ),
            )

        val failed = assertIs<SignupUiState.Failed>(state)
        assertEquals("signup.number.already_registered", failed.messageKey)
        assertEquals(false, failed.retryable)
    }

    @Test
    fun `a transport failure is retryable and names no server string`() {
        val failed =
            assertIs<SignupUiState.Failed>(
                SignupStateMapper.afterTransportFailure(),
            )

        assertEquals(SignupStateMapper.OFFLINE_KEY, failed.messageKey)
        assertEquals(true, failed.retryable)
    }

    // --- U3: the username [FR2.1, FR11.3, NFR3.9] ---------------------------

    private fun form(username: String) =
        SignupForm(
            identifier = com.shikkhokplus.app.core.model.Identifier.phone("+8801700000000"),
            selfName = "Rahim",
            address = HOME,
            role = SignupRole.STUDENT,
            password = "correct horse",
            confirm = "correct horse",
            username = username,
        )

    @Test
    fun `a blank username is the only username rule on the form`() {
        assertEquals(
            SignupUiState.Invalid(listOf(SignupStateMapper.USERNAME_REQUIRED_KEY)),
            SignupStateMapper.validate(form("  ")),
        )
        // FR1's rules are the server's: none of these is refused here.
        listOf("ab", "a".repeat(21), "9lives", "bad..dot", "bad.", "admin", "নাম").forEach {
            assertNull(SignupStateMapper.validate(form(it)), it)
        }
    }

    @Test
    fun `username refusals route to the field and nothing else does`() {
        assertEquals(
            "account.username.unavailable",
            SignupStateMapper.usernameKeyOf(SignupUiState.Failed("account.username.unavailable", false)),
        )
        assertEquals(
            SignupStateMapper.USERNAME_REQUIRED_KEY,
            SignupStateMapper.usernameKeyOf(
                SignupUiState.Invalid(listOf(SignupStateMapper.NAME_KEY, SignupStateMapper.USERNAME_REQUIRED_KEY)),
            ),
        )
        assertNull(SignupStateMapper.usernameKeyOf(SignupUiState.Failed("signup.number.already_registered", false)))
        assertNull(SignupStateMapper.usernameKeyOf(SignupUiState.Invalid(listOf(SignupStateMapper.NAME_KEY))))
        assertNull(SignupStateMapper.usernameKeyOf(SignupUiState.Empty))
    }

    @Test
    fun `every username key the field shows has a string`() {
        SignupStateMapper.USERNAME_MESSAGE_KEYS.forEach {
            kotlin.test.assertTrue(MessageKeys.isKnown(it), it)
        }
    }
}
