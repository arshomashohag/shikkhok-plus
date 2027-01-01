package com.shikkhokplus.app.e2e

import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.printToString
import androidx.work.testing.WorkManagerTestInitHelper
import com.shikkhokplus.app.BuildConfig
import com.shikkhokplus.app.MainActivity
import com.shikkhokplus.app.core.designsystem.TAG_ERROR_RETRY
import com.shikkhokplus.app.core.designsystem.TAG_INLINE_ERROR
import com.shikkhokplus.app.core.designsystem.TAG_OTP_FIELD
import com.shikkhokplus.app.core.designsystem.TAG_SKELETON
import com.shikkhokplus.app.feature.account.ui.TAG_CHOOSE_USERNAME_CONTINUE
import com.shikkhokplus.app.feature.account.ui.TAG_CHOOSE_USERNAME_FIELD
import com.shikkhokplus.app.feature.auth.ui.TAG_CODE_INSTEAD
import com.shikkhokplus.app.feature.auth.ui.TAG_ERROR
import com.shikkhokplus.app.feature.auth.ui.TAG_IDENTIFIER_FIELD
import com.shikkhokplus.app.feature.auth.ui.TAG_PASSWORD_FIELD
import com.shikkhokplus.app.feature.auth.ui.TAG_REQUEST_CODE
import com.shikkhokplus.app.feature.auth.ui.TAG_SETUP_SUBMIT
import com.shikkhokplus.app.core.ui.TAG_CONFIRM_PASSWORD
import com.shikkhokplus.app.core.ui.TAG_NEW_PASSWORD
import com.shikkhokplus.app.feature.auth.ui.TAG_SIGN_IN
import com.shikkhokplus.app.feature.verify.ui.TAG_VERIFY_CARD
import com.shikkhokplus.app.feature.verify.ui.TAG_VERIFY_CARD_APPROVE
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.ExternalResource
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.net.URL
import java.net.URLEncoder
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The whole app, from [MainActivity], against a running API.
 *
 * Every other test here answers the client from a fixture, so a fixture
 * that has drifted from the server passes. These do not: `scripts/e2e.sh
 * android` starts the API on a seeded database and passes its address, and
 * the build runs this package only then (`-Pe2e`).
 *
 * Robolectric, not a phone: real screens, view models, HTTP and JSON, but
 * not the device's keystore, keyboard or SMS reader.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w411dp-h891dp")
class LiveAppTest {

    /**
     * WorkManager starts from a content provider on a phone, which Robolectric
     * does not run. Ordered first: the rule below opens the app, and the signed-in
     * app schedules its unread check at once.
     */
    @get:Rule(order = 0)
    val workManager =
        object : ExternalResource() {
            override fun before() {
                WorkManagerTestInitHelper.initializeTestWorkManager(RuntimeEnvironment.getApplication())
            }
        }

    @get:Rule(order = 1)
    val compose = createAndroidComposeRule<MainActivity>()

    private val teacher = checkNotNull(System.getenv("E2E_TEACHER_PHONE")) { "run scripts/e2e.sh android" }

    /** A seeded guardian, not the one the web suite signs in as. */
    private val guardian = checkNotNull(System.getenv("E2E_APP_GUARDIAN_PHONE")) { "run scripts/e2e.sh android" }

    @Before
    fun `the app is pointed at the test API`() {
        assertEquals(System.getenv("E2E_API_URL"), BuildConfig.API_BASE_URL)
    }

    private fun count(matcher: SemanticsMatcher) =
        compose.onAllNodes(matcher, useUnmergedTree = true).fetchSemanticsNodes().size

    /** Wait on the real server, and show the screen when it never comes. */
    private fun await(what: String, condition: () -> Boolean) {
        try {
            compose.waitUntil(timeoutMillis = 20_000, condition)
        } catch (e: Throwable) {
            val screen = compose.onAllNodes(isRoot()).onFirst().printToString(maxDepth = 40)
            throw AssertionError("$what never happened. On screen:\n$screen", e)
        }
    }

    private fun awaitTag(tag: String) = await("'$tag' appearing") { count(hasTestTag(tag)) > 0 }

    private fun type(tag: String, text: String) {
        awaitTag(tag)
        compose.onAllNodes(hasTestTag(tag) and hasSetTextAction()).onFirst().performTextInput(text)
    }

    private fun tap(tag: String, scroll: Boolean = true) {
        awaitTag(tag)
        val node = compose.onAllNodes(hasTestTag(tag)).onFirst()
        if (scroll) node.performScrollTo()
        node.performClick()
    }

    private fun codeFor(phone: String): String {
        val query = URLEncoder.encode(phone, "UTF-8")
        val answer = URL("${BuildConfig.API_BASE_URL}/staging/last-otp?phone=$query").readText()
        return checkNotNull(Regex("""\b\d{6}\b""").find(answer)).value
    }

    /** First sign-in: the code, a password, and a username if it has none. */
    private fun signIn(phone: String, username: String, home: String) {
        tap(TAG_CODE_INSTEAD)
        type(TAG_IDENTIFIER_FIELD, phone.removePrefix("+88"))
        tap(TAG_REQUEST_CODE)
        awaitTag(TAG_OTP_FIELD)
        // It checks by itself after the sixth digit.
        type(TAG_OTP_FIELD, codeFor(phone))
        type(TAG_NEW_PASSWORD, PASSWORD)
        type(TAG_CONFIRM_PASSWORD, PASSWORD)
        tap(TAG_SETUP_SUBMIT)
        await("the app opening") { count(hasTestTag(home)) > 0 || count(hasTestTag(TAG_CHOOSE_USERNAME_FIELD)) > 0 }
        if (count(hasTestTag(TAG_CHOOSE_USERNAME_FIELD)) > 0) {
            type(TAG_CHOOSE_USERNAME_FIELD, username)
            tap(TAG_CHOOSE_USERNAME_CONTINUE)
            awaitTag(home)
        }
    }

    /** Open each tab: it is marked current, finishes loading and shows no error. */
    private fun openEvery(tabs: List<String>) {
        for (tab in tabs) {
            tap(tab, scroll = false)
            compose.onAllNodes(hasTestTag(tab)).onFirst().assertIsSelected()
            await("$tab finishing loading") { count(hasTestTag(TAG_SKELETON)) == 0 }
            assertEquals(0, count(hasTestTag(TAG_ERROR_RETRY)), "$tab shows an error")
            assertEquals(0, count(hasTestTag(TAG_INLINE_ERROR)), "$tab shows an error")
        }
    }

    @Test
    fun `a teacher signs in, opens every tab and approves a payment`() {
        signIn(teacher, "e2e_teacher_app", home = "nav_tab_today")
        openEvery(listOf("nav_tab_batches", "nav_tab_students", "nav_tab_more", "nav_tab_today"))

        tap("nav_tab_money", scroll = false)
        awaitTag(TAG_VERIFY_CARD_APPROVE)
        val waiting = count(hasTestTag(TAG_VERIFY_CARD))
        assertTrue(waiting > 0, "the seed leaves payments to verify")
        tap(TAG_VERIFY_CARD_APPROVE)
        await("the approved payment leaving the queue") { count(hasTestTag(TAG_VERIFY_CARD)) == waiting - 1 }
    }

    @Test
    fun `a guardian signs in and opens every tab`() {
        signIn(guardian, "e2e_guardian_app", home = "nav_tab_children")
        openEvery(listOf("nav_tab_fees", "nav_tab_more", "nav_tab_children"))
    }

    @Test
    fun `a wrong password is refused on the sign-in screen`() {
        type(TAG_IDENTIFIER_FIELD, teacher.removePrefix("+88"))
        type(TAG_PASSWORD_FIELD, "not the password 1")
        tap(TAG_SIGN_IN)
        awaitTag(TAG_ERROR)
        assertEquals(0, count(hasTestTag("nav_tab_today")), "signed in with a wrong password")
    }

    private companion object {
        /** A test value for a throwaway database. */
        const val PASSWORD = "quiet river stone 42"
    }
}
