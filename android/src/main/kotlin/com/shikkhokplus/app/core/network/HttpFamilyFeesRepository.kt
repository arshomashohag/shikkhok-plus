package com.shikkhokplus.app.core.network

import com.shikkhokplus.app.feature.auth.AuthResult
import com.shikkhokplus.app.feature.familyfees.FamilyFeesRepository
import com.shikkhokplus.app.feature.familyfees.FeeGroupRef
import com.shikkhokplus.app.feature.familyfees.FeeSeatRef
import com.shikkhokplus.app.feature.student.FamilyReader
import io.ktor.client.HttpClient
import io.ktor.client.request.get
import io.ktor.client.request.parameter

/**
 * The family Fees tab's reads, over HTTP.
 *
 * Each read goes to the reader's own path, so the server resolves the
 * lens [TC-11, D-2]: the student's seats and payables under `/v1/me`, a
 * guardian's under `/v1/guardian/home` and `/v1/children/{seat}`. The
 * extra-fees read is one path for both, checked server-side.
 *
 * @property client The authenticated HTTP client
 * @property reader Whether a student or a guardian is reading
 */
class HttpFamilyFeesRepository(
    private val client: HttpClient,
    private val reader: FamilyReader,
) : FamilyFeesRepository {

    override val guardian: Boolean
        get() = reader == FamilyReader.GUARDIAN

    override suspend fun groups(): AuthResult<List<FeeGroupRef>> =
        when (reader) {
            FamilyReader.SELF ->
                when (val seats = call<List<StudentBatchDto>> { client.get("/v1/me/enrollments") }) {
                    is AuthResult.Ok ->
                        AuthResult.Ok(
                            listOf(
                                FeeGroupRef(
                                    SELF_KEY,
                                    null,
                                    seats.value.map { seat ->
                                        FeeSeatRef(seat.enrollmentId, seat.batchName, seat.teacherDisplayName)
                                    },
                                ),
                            ),
                        )
                    is AuthResult.Refused -> seats
                    AuthResult.TransportFailure -> AuthResult.TransportFailure
                }
            FamilyReader.GUARDIAN ->
                when (val home = call<GuardianHomeDto> { client.get("/v1/guardian/home") }) {
                    is AuthResult.Ok ->
                        AuthResult.Ok(
                            home.value.children.map { child ->
                                FeeGroupRef(
                                    child.key,
                                    child.displayName,
                                    child.batches.map { batch ->
                                        FeeSeatRef(batch.enrollmentId, batch.batchName, batch.teacherDisplayName)
                                    },
                                )
                            },
                        )
                    is AuthResult.Refused -> home
                    AuthResult.TransportFailure -> AuthResult.TransportFailure
                }
        }

    override suspend fun payables(group: FeeGroupRef): AuthResult<PayablesDto> {
        // A child's payables come from any one of their seats.
        val seat = group.seats.first().enrollmentId
        return when (reader) {
            FamilyReader.SELF -> call { client.get("/v1/me/payables") }
            FamilyReader.GUARDIAN -> call { client.get("/v1/children/$seat/payables") }
        }
    }

    override suspend fun fees(enrollmentId: String): AuthResult<FeeHistoryDto> =
        when (reader) {
            FamilyReader.SELF -> call { client.get("/v1/me/fees") { parameter("enrollment_id", enrollmentId) } }
            FamilyReader.GUARDIAN -> call { client.get("/v1/children/$enrollmentId/fees") }
        }

    override suspend fun extraFees(enrollmentId: String): AuthResult<SeatExtraFeesDto> =
        call { client.get("/v1/enrollments/$enrollmentId/extra-fees") }

    private companion object {
        /** The student's own seats' group key. Not user-visible text. */
        const val SELF_KEY: String = "me"
    }
}
