package com.shikkhokplus.app.navigation

import com.shikkhokplus.app.core.network.ApiClient
import com.shikkhokplus.app.core.network.ErrorBody
import com.shikkhokplus.app.core.network.ErrorEnvelope
import com.shikkhokplus.app.core.network.HttpVerifyCountRepository
import com.shikkhokplus.app.core.network.TokenStore
import com.shikkhokplus.app.feature.auth.AuthResult
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/**
 * The Money tab's to-verify count: the server's number, or none.
 *
 * The badge is a convenience, so its state machine is small and every
 * edge is a test: it starts unknown, takes the server's count, hides on
 * any failure rather than guessing, and recovers on the next ask.
 */
class VerifyCountModelTest {

    private fun model(vararg answers: AuthResult<Int>): VerifyCountModel {
        val queue = ArrayDeque(answers.toList())
        return VerifyCountModel { queue.removeFirst() }
    }

    @Test
    fun `it starts loading, with no count to badge`() {
        val model = model()
        assertEquals(VerifyCountState.Loading, model.state.value)
        assertNull(model.count)
    }

    @Test
    fun `a count from the server is the count it badges`() = runTest {
        val model = model(AuthResult.Ok(4))
        model.refresh()
        assertEquals(VerifyCountState.Known(4), model.state.value)
        assertEquals(4, model.count)
    }

    @Test
    fun `a refusal hides the badge rather than showing a stale number`() = runTest {
        val refused = AuthResult.Refused(ErrorEnvelope(ErrorBody("FORBIDDEN", false, "error.forbidden")))
        val model = model(AuthResult.Ok(3), refused)
        model.refresh()
        model.refresh()
        assertEquals(VerifyCountState.Failed, model.state.value)
        assertNull(model.count)
    }

    @Test
    fun `no answer hides the badge, and the next ask recovers it`() = runTest {
        val model = model(AuthResult.TransportFailure, AuthResult.Ok(2))
        model.refresh()
        assertEquals(VerifyCountState.Failed, model.state.value)
        model.refresh()
        assertEquals(VerifyCountState.Known(2), model.state.value)
    }

    @Test
    fun `a negative count from a confused server is shown as none waiting`() = runTest {
        val model = model(AuthResult.Ok(-1))
        model.refresh()
        assertEquals(0, model.count)
    }

    @Test
    fun `the repository reads the count route and nothing else`() = runTest {
        var asked: String? = null
        val client =
            ApiClient.build(
                "https://staging.example",
                MockEngine { request ->
                    asked = request.url.encodedPath
                    respond(
                        """{"pending":7}""",
                        HttpStatusCode.OK,
                        headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()),
                    )
                },
                TokenStore.InMemory().apply { save("a", "r") },
            )
        val result = HttpVerifyCountRepository(client).pendingCount()
        assertEquals("/v1/claims/queue/count", asked)
        assertEquals(7, (result as AuthResult.Ok).value)
    }

    @Test
    fun `the repository passes a refusal through`() = runTest {
        val client =
            ApiClient.build(
                "https://staging.example",
                MockEngine {
                    respond(
                        """{"error":{"code":"FORBIDDEN","retryable":false,"message_key":"error.forbidden"}}""",
                        HttpStatusCode.Forbidden,
                        headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()),
                    )
                },
                TokenStore.InMemory().apply { save("a", "r") },
            )
        val result = HttpVerifyCountRepository(client).pendingCount()
        assertEquals(AuthResult.Refused::class, result::class)
    }
}
