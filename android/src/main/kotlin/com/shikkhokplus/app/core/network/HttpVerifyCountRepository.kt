package com.shikkhokplus.app.core.network

import com.shikkhokplus.app.feature.auth.AuthResult
import com.shikkhokplus.app.navigation.VerifyCountSource
import io.ktor.client.HttpClient
import io.ktor.client.request.get
import kotlinx.serialization.Serializable

/**
 * How many payments wait for the teacher, for the Money tab's badge.
 *
 * The body of `GET /v1/claims/queue/count`: the length of the queue's
 * `pending` list, counted by the server in one statement that builds no
 * review [C-13]. The badge shows this number and never counts a list
 * itself.
 *
 * @property pending Waiting submissions
 */
@Serializable
data class VerificationQueueCountDto(
    val pending: Int,
)

/**
 * The to-verify count over HTTP.
 *
 * Its own small repository, apart from [HttpVerificationRepository], so
 * the shell asks the count route and does not read the whole queue on
 * every navigation only to take its length.
 *
 * @property client The authenticated HTTP client
 */
class HttpVerifyCountRepository(
    private val client: HttpClient,
) : VerifyCountSource {
    override suspend fun pendingCount(): AuthResult<Int> =
        when (val result = call<VerificationQueueCountDto> { client.get("/v1/claims/queue/count") }) {
            is AuthResult.Ok -> AuthResult.Ok(result.value.pending, result.savedAt)
            is AuthResult.Refused -> result
            AuthResult.TransportFailure -> AuthResult.TransportFailure
        }
}
