package com.shikkhokplus.app.feature.auth

import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import com.shikkhokplus.app.core.network.ApiClient
import com.shikkhokplus.app.core.network.HttpSignupRepository
import com.shikkhokplus.app.core.network.TokenStore
import com.shikkhokplus.app.feature.auth.ui.SignupScreen
import com.shikkhokplus.app.feature.auth.ui.TAG_SIGNUP_CONFIRM
import com.shikkhokplus.app.feature.auth.ui.TAG_SIGNUP_CONTINUE
import com.shikkhokplus.app.feature.auth.ui.TAG_SIGNUP_NAME
import com.shikkhokplus.app.feature.auth.ui.TAG_SIGNUP_PASSWORD
import com.shikkhokplus.app.feature.auth.ui.TAG_SIGNUP_PHONE
import com.shikkhokplus.app.feature.auth.ui.TAG_SIGNUP_SUBMIT
import com.shikkhokplus.app.feature.auth.ui.TAG_SIGNUP_USERNAME
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.Collections
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * **Sign-up never asks, before the code, whether a number already has an
 * account** (Decisions #2; mirrors the web's SignUp test). Only after
 * the code is typed back does verify say `existing_account`, to the
 * person who holds the number. Driven over a mock HTTP engine, so every
 * request the real repository makes is seen.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SignupNeverAsksTest {
    @get:Rule
    val compose = createComposeRule()

    private val requests: MutableList<Pair<HttpMethod, String>> = Collections.synchronizedList(mutableListOf())

    private fun repository(): HttpSignupRepository {
        val json = headersOf("Content-Type", "application/json")
        val engine =
            MockEngine { request ->
                requests += request.method to request.url.encodedPath
                when (request.url.encodedPath) {
                    "/v1/accounts" ->
                        respond("""{"account_id":"a1","code_sent_to":"+8801711234567"}""", HttpStatusCode.Created, json)
                    "/v1/accounts/username-availability" ->
                        respond("""{"status":"available","message_key":null}""", HttpStatusCode.OK, json)
                    else -> respond("""{}""", HttpStatusCode.NotFound, json)
                }
            }
        return HttpSignupRepository(ApiClient.build("https://staging.example", engine, TokenStore.InMemory()))
    }

    @Test
    fun `sign-up sends the code without asking whether the number has an account`() {
        val model = SignupViewModel(repository())
        compose.setContent {
            val state by model.state.collectAsState()
            SignupScreen(
                state = state,
                onSubmit = model::submit,
                onGoToLogin = {},
                onRetry = model::retry,
                onNumberEdited = model::numberEdited,
                onKindChange = model::kindChanged,
                onUsernameEdited = model::usernameEdited,
            )
        }

        compose.onNodeWithText("Student").performScrollTo().performClick()
        compose.onNodeWithTag(TAG_SIGNUP_CONTINUE).performScrollTo().performClick()
        compose.onNodeWithTag(TAG_SIGNUP_NAME).performTextInput("Rahim")
        compose.onNodeWithTag(TAG_SIGNUP_PHONE).performTextInput("01711-234567")
        compose.onNodeWithTag(TAG_SIGNUP_CONTINUE).performScrollTo().performClick()
        compose.onNodeWithTag(TAG_SIGNUP_USERNAME).performScrollTo().performTextInput("rahim_math")
        compose.onNodeWithTag(TAG_SIGNUP_PASSWORD).performScrollTo().performTextInput("correct horse")
        compose.onNodeWithTag(TAG_SIGNUP_CONFIRM).performScrollTo().performTextInput("correct horse")
        compose.onNodeWithTag(TAG_SIGNUP_SUBMIT).performScrollTo().performClick()

        // The sign-up POST is what sends the code: everything before it
        // is "before the code".
        compose.waitUntil(TIMEOUT_MS) { requests.any { it == HttpMethod.Post to "/v1/accounts" } }

        val paths = requests.map { it.second }.toSet()
        assertTrue(paths.none { "already" in it }, "asked about the number before the code: $paths")
        assertEquals(setOf("/v1/accounts"), paths - "/v1/accounts/username-availability")
        // "Already have an account? Sign in" is a link for anyone, not a
        // statement about this number; what must never show is a reveal.
        listOf("already has an account", "added already", "already added", "already registered").forEach { reveal ->
            assertEquals(
                0,
                compose.onAllNodesWithText(reveal, substring = true, ignoreCase = true).fetchSemanticsNodes().size,
                "\"$reveal\" shown before the code",
            )
        }
    }

    private companion object {
        const val TIMEOUT_MS = 10_000L
    }
}
