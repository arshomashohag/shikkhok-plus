package com.shikkhokplus.app.core.network

import com.shikkhokplus.app.feature.auth.AuthResult
import com.shikkhokplus.app.feature.familyfees.SeatDuesRepository
import io.ktor.client.HttpClient
import io.ktor.client.request.get

/**
 * The student's payables, over HTTP, under their own lens.
 *
 * @property client The authenticated HTTP client
 */
class HttpSeatDuesRepository(private val client: HttpClient) : SeatDuesRepository {
    override suspend fun payables(): AuthResult<PayablesDto> = call { client.get("/v1/me/payables") }
}
