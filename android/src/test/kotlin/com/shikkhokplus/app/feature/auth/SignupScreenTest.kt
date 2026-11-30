package com.shikkhokplus.app.feature.auth

import com.shikkhokplus.app.feature.auth.ui.TAG_SIGNUP_CENTRE_NAME
import com.shikkhokplus.app.core.ui.TAG_ADDRESS_HOUSE
import com.shikkhokplus.app.core.model.PostalAddress
import com.shikkhokplus.app.core.model.Identifier
import com.shikkhokplus.app.core.ui.TAG_KIND_EMAIL
import com.shikkhokplus.app.feature.auth.ui.TAG_SIGNUP_CONFIRM
import com.shikkhokplus.app.feature.auth.ui.TAG_SIGNUP_PASSWORD
import com.shikkhokplus.app.feature.auth.ui.TAG_SIGNUP_USERNAME
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import com.shikkhokplus.app.core.model.SignupRole
import com.shikkhokplus.app.feature.auth.ui.SignupScreen
import com.shikkhokplus.app.feature.auth.ui.TAG_SIGNUP_NAME
import com.shikkhokplus.app.feature.auth.ui.TAG_SIGNUP_PHONE
import com.shikkhokplus.app.feature.auth.ui.TAG_SIGNUP_SUBMIT
import com.shikkhokplus.app.feature.auth.ui.TAG_SIGNUP_SUBMITTING
import com.shikkhokplus.app.feature.auth.ui.TAG_SIGNUP_CONTINUE
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/**
 * `O1` signup, rendered.
 *
 * The mapper tests prove the right state is produced; these prove the
 * right screen is shown for it. A correct state rendered as the wrong
 * control is still a broken screen, and that half is invisible to a
 * mapper test.
 *
 * Two of this unit's rules are assertable only here, because they are
 * about what the screen does NOT show:
 *
 * * the already-added notice names neither teacher nor batch
 *   [BR2.3, AC1.12.2];
 * * the role is locked rather than hidden [BR4.5, AC1.12.1].
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SignupScreenTest {

    @get:Rule
    val compose = createComposeRule()

    private fun render(
        state: SignupUiState,
        onSubmit: (SignupForm) -> Unit = {},
        onGoToLogin: () -> Unit = {},
        onRetry: () -> Unit = {},
    ) {
        compose.setContent {
            SignupScreen(
                state = state,
                onSubmit = onSubmit,
                onGoToLogin = onGoToLogin,
                onRetry = onRetry,
            )
        }
    }

    /** Step 1 and 2's Continue (v2: sign-up is in steps). */
    private fun next() {
        compose.onNodeWithTag(TAG_SIGNUP_CONTINUE).performScrollTo().performClick()
    }

    /** Choose a role on step 1 and go on to step 2. */
    private fun toDetails(role: String = "Student") {
        compose.onNodeWithText(role).performScrollTo().performClick()
        next()
    }

    /** Fill step 2 and go on to step 3, the username and password. */
    private fun toAccount(role: String = "Student", name: String = "Rahim", phone: String = "01711-234567") {
        toDetails(role)
        compose.onNodeWithTag(TAG_SIGNUP_NAME).performTextInput(name)
        compose.onNodeWithTag(TAG_SIGNUP_PHONE).performTextInput(phone)
        next()
    }

    @Test
    fun `the empty form offers every role`() {
        render(SignupUiState.Empty)

        compose.onNodeWithText("Teacher").assertIsEnabled()
        compose.onNodeWithText("Student").assertIsEnabled()
        compose.onNodeWithText("Guardian").assertIsEnabled()
    }

    @Test
    fun `an already-added number locks the role rather than hiding it`() {
        render(
            SignupUiState.AlreadyAdded(lockedRole = SignupRole.STUDENT),
        )

        // Present, so the person can see which role the seat carries —
        // asserted as existence rather than display, because the
        // already-added notice can push the chips below the fold on a
        // short viewport and that is a layout fact, not the rule.
        compose.onNodeWithText("Student").assertExists()
        // Not changeable, which IS the rule [BR4.5]: locked, not hidden.
        compose.onNodeWithText("Student").assertIsNotEnabled()
        compose.onNodeWithText("Teacher").assertIsNotEnabled()
    }

    @Test
    fun `an already-added number names neither the teacher nor the batch`() {
        render(
            SignupUiState.AlreadyAdded(lockedRole = SignupRole.STUDENT),
        )

        // The notice says a teacher added this number and stops there
        // [AC1.12.2]. The state holds no teacher and no batch, so this
        // asserts the screen invented neither.
        compose
            .onAllNodesWithText("Ms", substring = true)
            .fetchSemanticsNodes()
            .let { assertEquals(0, it.size) }
        compose
            .onAllNodesWithText("batch", substring = true, ignoreCase = true)
            .fetchSemanticsNodes()
            .let { assertEquals(0, it.size) }
    }

    @Test
    fun `a typed name survives the already-added answer`() {
        // Regression: the lookup answers as the person leaves the number
        // field, after they may already have typed their name. The
        // server's display_name is an empty string [C-06], and copying
        // it into the field erased the typed name. Nothing is copied now.
        var state: SignupUiState by mutableStateOf(SignupUiState.Empty)
        compose.setContent {
            SignupScreen(state = state, onSubmit = {}, onGoToLogin = {}, onRetry = {})
        }
        toDetails()
        compose.onNodeWithTag(TAG_SIGNUP_NAME).performTextInput("Rahim")

        state = SignupUiState.AlreadyAdded(lockedRole = SignupRole.STUDENT)
        compose.waitForIdle()

        compose.onNodeWithText("Rahim").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Rahim").assertIsEnabled()
        compose.onNodeWithText("A teacher has already added this number.").assertExists()
    }

    @Test
    fun `the code-sent state never repeats the number back`() {
        render(SignupUiState.CodeSent(codeSentTo = "01712345678"))

        compose.onNodeWithText("We sent a code to your number.").assertExists()
        compose
            .onAllNodesWithText("01712345678", substring = true)
            .fetchSemanticsNodes()
            .let { assertEquals(0, it.size) }
    }

    @Test
    fun `an already-registered number offers a way to log in`() {
        var wentToLogin = false
        render(
            SignupUiState.Failed(
                messageKey = "signup.number.already_registered",
                retryable = false,
            ),
            onGoToLogin = { wentToLogin = true },
        )

        // Under the number, beside the refusal (O1's error board).
        compose.onNodeWithText("This number already has an account.").assertExists()
        compose.onNodeWithText("Sign in").performScrollTo().performClick()
        assertEquals(true, wentToLogin)
    }

    @Test
    fun `a non-retryable failure offers no retry`() {
        render(
            SignupUiState.Failed(
                messageKey = "signup.number.already_registered",
                retryable = false,
            ),
        )

        compose
            .onAllNodesWithText("Try again", substring = true)
            .fetchSemanticsNodes()
            .let { assertEquals(0, it.size) }
    }

    @Test
    fun `a refused number keeps the form and says so under the field`() {
        // **Reported from a device: the whole form went blank.** A
        // refusal of the number replaced the form with an error, so the
        // person lost what they had typed to learn one field was wrong.
        render(
            SignupUiState.Failed(
                messageKey = "phone.invalid",
                retryable = false,
            ),
        )

        // v2: the refusal takes the person back to step 2, where the number is.
        compose.onNodeWithTag(TAG_SIGNUP_PHONE).assertExists()
        compose.onNodeWithTag(TAG_SIGNUP_CONTINUE).assertExists()
        compose
            .onNodeWithText("Bangladeshi mobile numbers have 11 digits, starting 01.")
            .assertExists()
    }

    @Test
    fun `a submit-time check names the number under its field`() {
        render(SignupUiState.Invalid(listOf("signup.phone.invalid")))

        compose.onNodeWithTag(TAG_SIGNUP_CONTINUE).assertExists()
        compose
            .onNodeWithText("Bangladeshi mobile numbers have 11 digits, starting 01.")
            .assertExists()
    }

    @Test
    fun `a retryable failure offers a retry the server permitted`() {
        var retried = false
        render(
            SignupUiState.Failed(
                messageKey = "error.network.unreachable",
                retryable = true,
            ),
            onRetry = { retried = true },
        )

        compose.onNodeWithText("Try again", substring = true).performClick()
        assertEquals(true, retried)
    }

    @Test
    fun `submitting shows progress over a form that cannot resubmit`() {
        render(SignupUiState.Submitting)

        compose.onNodeWithTag(TAG_SIGNUP_SUBMITTING).assertIsDisplayed()
        compose.onNodeWithTag(TAG_SIGNUP_CONTINUE).assertIsNotEnabled()
    }

    @Test
    fun `no role is chosen for the person, so the form cannot be sent yet`() {
        // v2: step 1 has no default role, and Continue says why it waits.
        render(SignupUiState.Empty)

        compose.onNodeWithTag(TAG_SIGNUP_CONTINUE).performScrollTo().assertIsNotEnabled()
        compose.onNodeWithText("Choose who the account is for to continue.").assertExists()

        compose.onNodeWithText("Teacher").performScrollTo().performClick()
        compose.onNodeWithTag(TAG_SIGNUP_CONTINUE).performScrollTo().assertIsEnabled()
    }

    @Test
    fun `the chosen role is submitted, and no address is asked before the code`() {
        // v2 (owner decision 2026-11-29): the address is optional and is
        // asked after the code, so the form sends none.
        var submitted: Pair<SignupRole, PostalAddress>? = null
        render(SignupUiState.Empty, onSubmit = { submitted = it.role to it.address })
        toAccount(role = "Guardian", name = "Rokshana", phone = "01819-552041")
        typePasswords()
        compose.onNodeWithTag(TAG_SIGNUP_SUBMIT).performScrollTo().performClick()

        assertEquals(SignupRole.GUARDIAN to PostalAddress(), submitted)
        compose.onNodeWithTag(TAG_ADDRESS_HOUSE).assertDoesNotExist()
    }

    @Test
    fun `step 2 names a malformed number under the field and stays`() {
        render(SignupUiState.Empty)
        toDetails()
        compose.onNodeWithTag(TAG_SIGNUP_NAME).performTextInput("Rahim")
        compose.onNodeWithTag(TAG_SIGNUP_PHONE).performTextInput("0171")
        next()

        compose
            .onNodeWithText("Bangladeshi mobile numbers have 11 digits, starting 01.")
            .assertExists()
        compose.onNodeWithTag(TAG_SIGNUP_USERNAME).assertDoesNotExist()
    }

    /**
     * Type the sign-in credentials: the username (required since U3), the
     * password and its second copy.
     */
    private fun typePasswords(confirm: String = "correct horse") {
        compose.onNodeWithTag(TAG_SIGNUP_USERNAME).performScrollTo().performTextInput("rahim_math")
        compose.onNodeWithTag(TAG_SIGNUP_PASSWORD).performScrollTo().performTextInput("correct horse")
        compose.onNodeWithTag(TAG_SIGNUP_CONFIRM).performScrollTo().performTextInput(confirm)
    }


    @Test
    fun `coaching asks for the centre's name and waits for it`() {
        var submitted: Pair<SignupRole, String?>? = null
        render(SignupUiState.Empty, onSubmit = { submitted = it.role to it.centreName })
        toDetails("Coaching")
        compose.onNodeWithTag(TAG_SIGNUP_NAME).performTextInput("Rahima")
        compose.onNodeWithTag(TAG_SIGNUP_PHONE).performTextInput("01711-234567")

        compose.onNodeWithTag(TAG_SIGNUP_CONTINUE).performScrollTo().assertIsNotEnabled()
        compose.onNodeWithTag(TAG_SIGNUP_CENTRE_NAME).performScrollTo().performTextInput("Udayan Coaching")
        next()
        typePasswords()
        compose.onNodeWithTag(TAG_SIGNUP_SUBMIT).performScrollTo().assertIsEnabled().performClick()

        assertEquals(SignupRole.COACHING to "Udayan Coaching", submitted)
    }

    @Test
    fun `send code waits for the password and its second copy`() {
        render(SignupUiState.Empty)
        toAccount()
        // Required since U3; typed first so only the passwords are missing.
        compose.onNodeWithTag(TAG_SIGNUP_USERNAME).performScrollTo().performTextInput("rahim_math")

        compose.onNodeWithTag(TAG_SIGNUP_SUBMIT).performScrollTo().assertIsNotEnabled()
        compose.onNodeWithTag(TAG_SIGNUP_PASSWORD).performScrollTo().performTextInput("correct horse")
        compose.onNodeWithTag(TAG_SIGNUP_SUBMIT).performScrollTo().assertIsNotEnabled()
        compose.onNodeWithTag(TAG_SIGNUP_CONFIRM).performScrollTo().performTextInput("correct horse")
        compose.onNodeWithTag(TAG_SIGNUP_SUBMIT).performScrollTo().assertIsEnabled()
    }

    @Test
    fun `an email sign-up submits an email and both passwords as typed`() {
        var submitted: SignupForm? = null
        render(SignupUiState.Empty, onSubmit = { submitted = it })
        toDetails("Teacher")
        compose.onNodeWithTag(TAG_SIGNUP_NAME).performTextInput("Rokshana")
        compose.onNodeWithTag(TAG_KIND_EMAIL).performScrollTo().performClick()
        compose.onNodeWithTag(TAG_SIGNUP_PHONE).performScrollTo().performTextInput("rokshana@example.com")
        next()
        typePasswords(confirm = "correct horsE")
        compose.onNodeWithTag(TAG_SIGNUP_SUBMIT).performScrollTo().performClick()

        // The screen sends what was typed; the mismatch is the mapper's to
        // find, so the screen holds no rule about it.
        val form = requireNotNull(submitted)
        assertEquals(Identifier.email("rokshana@example.com"), form.identifier)
        assertEquals("correct horse", form.password)
        assertEquals("correct horsE", form.confirm)
    }

    @Test
    fun `a password refusal is named under the password`() {
        render(SignupUiState.Invalid(listOf(PasswordRules.MISMATCH_KEY)))

        compose.onNodeWithText("The two passwords are not the same.").performScrollTo().assertIsDisplayed()
    }

    @Test
    fun `an already-added number keeps the toggle on phone`() {
        render(SignupUiState.AlreadyAdded(lockedRole = SignupRole.STUDENT))
        // The locked role counts as chosen; the toggle is on step 2.
        next()

        compose.onNodeWithTag(TAG_KIND_EMAIL).assertIsNotEnabled()
    }

    @Test
    fun `no other role shows the centre's name`() {
        render(SignupUiState.Empty)
        toDetails("Teacher")

        compose.onNodeWithTag(TAG_SIGNUP_NAME).assertExists()
        compose.onNodeWithTag(TAG_SIGNUP_CENTRE_NAME).assertDoesNotExist()
    }

    @Test
    fun `an email the server refuses is named under the email field`() {
        render(SignupUiState.Failed("email.invalid", retryable = false))
        compose.onNodeWithTag(TAG_KIND_EMAIL).performScrollTo().performClick()

        compose.onNodeWithText("Enter an email address, like name@example.com.").performScrollTo().assertIsDisplayed()
    }

    // --- U3: the username [W1] ------------------------------------------------

    @Test
    fun `the username field renders with its help line, and its text is submitted`() {
        var submitted: String? = null
        render(SignupUiState.Empty, onSubmit = { submitted = it.username })
        toAccount()
        compose.onNodeWithTag(TAG_SIGNUP_USERNAME).performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("You will sign in with this. Letters, numbers, _ and .").performScrollTo()
            .assertIsDisplayed()

        typePasswords()
        compose.onNodeWithTag(TAG_SIGNUP_SUBMIT).performScrollTo().performClick()

        assertEquals("rahim_math", submitted)
    }

    @Test
    fun `send code waits for a username`() {
        render(SignupUiState.Empty)
        toAccount()
        compose.onNodeWithTag(TAG_SIGNUP_PASSWORD).performScrollTo().performTextInput("correct horse")
        compose.onNodeWithTag(TAG_SIGNUP_CONFIRM).performScrollTo().performTextInput("correct horse")

        compose.onNodeWithTag(TAG_SIGNUP_SUBMIT).performScrollTo().assertIsNotEnabled()
    }

    @Test
    fun `a taken username is named under the username field`() {
        render(SignupUiState.Failed("account.username.unavailable", retryable = false))

        compose.onNodeWithText("This username is not available.").performScrollTo().assertIsDisplayed()
    }

    @Test
    fun `after recreation the username survives and both passwords are empty`() {
        val restore = StateRestorationTester(compose)
        restore.setContent { SignupScreen(state = SignupUiState.Empty, onSubmit = {}, onGoToLogin = {}, onRetry = {}) }
        toAccount()
        typePasswords()

        restore.emulateSavedInstanceStateRestore()

        compose.onNodeWithTag(TAG_SIGNUP_USERNAME).performScrollTo()
            .assert(SemanticsMatcher.expectValue(SemanticsProperties.EditableText, AnnotatedString("rahim_math")))
        listOf(TAG_SIGNUP_PASSWORD, TAG_SIGNUP_CONFIRM).forEach {
            compose.onNodeWithTag(it).performScrollTo()
                .assert(SemanticsMatcher.expectValue(SemanticsProperties.EditableText, AnnotatedString("")))
        }
    }
}
