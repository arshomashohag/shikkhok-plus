package com.shikkhokplus.app.feature.myclasses

import com.shikkhokplus.app.core.network.ClassAttendanceBodyDto
import com.shikkhokplus.app.core.network.ClassAttendanceResultDto
import com.shikkhokplus.app.core.network.ClassRosterDto
import com.shikkhokplus.app.core.network.ClassTopicBodyDto
import com.shikkhokplus.app.core.network.ClassTopicResultDto
import com.shikkhokplus.app.core.network.ErrorBody
import com.shikkhokplus.app.core.network.ErrorEnvelope
import com.shikkhokplus.app.core.network.MyClassDto
import com.shikkhokplus.app.core.network.RosterSeatDto
import com.shikkhokplus.app.feature.auth.AuthResult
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
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue

/**
 * A class teacher's one Save on the shared class screen (CT-Class-M):
 * what was taught when it changed, then the whole roster, online only.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class MyClassSaveTest {

    private val dispatcher = StandardTestDispatcher()

    @BeforeTest
    fun setUp() = Dispatchers.setMain(dispatcher)

    @AfterTest
    fun tearDown() = Dispatchers.resetMain()

    private class Fake(writable: Boolean = true) : MyClassesRepository {
        var roster: ClassRosterDto =
            ClassRosterDto(
                seats = listOf(RosterSeatDto("e-1", "Rafi", false), RosterSeatDto("e-2", "Mitu")),
                attendanceVersion = 3,
                writable = writable,
                topic = "Vectors",
                topicVersion = 2,
            )
        var attendanceResult: AuthResult<ClassAttendanceResultDto> = AuthResult.Ok(ClassAttendanceResultDto(4))
        var topicResult: AuthResult<ClassTopicResultDto> = AuthResult.Ok(ClassTopicResultDto(3))
        val attendance = mutableListOf<ClassAttendanceBodyDto>()
        val topics = mutableListOf<ClassTopicBodyDto>()

        override suspend fun classes(from: String, to: String) = AuthResult.Ok(emptyList<MyClassDto>())

        override suspend fun roster(sessionId: String) = AuthResult.Ok(roster)

        override suspend fun submitAttendance(sessionId: String, body: ClassAttendanceBodyDto) =
            attendanceResult.also { attendance += body }

        override suspend fun writeTopic(sessionId: String, body: ClassTopicBodyDto) =
            topicResult.also { topics += body }
    }

    private fun keys(): () -> String {
        var n = 0
        return { "k-${++n}" }
    }

    @Test
    fun `Save sends a changed topic, then every seat, and is saved`() = runTest(dispatcher) {
        val fake = Fake()
        val model = MyClassViewModel(fake, "c-1", keys())
        model.load()
        advanceUntilIdle()

        model.topic("  Newton's laws ")
        model.markAllPresent()
        model.save()
        assertTrue(model.state.value.saving)
        advanceUntilIdle()

        assertEquals("Newton's laws", fake.topics.single().topic)
        assertEquals(listOf(true, true), fake.attendance.single().seats.map { it.present })
        val roster = assertIs<MyClassBody.Loaded>(model.state.value.body).roster
        assertEquals(3, roster.topicVersion)
        assertEquals(4, roster.attendanceVersion)
        assertTrue(model.state.value.saved)
    }

    @Test
    fun `an unchanged topic is not sent again`() = runTest(dispatcher) {
        val fake = Fake()
        val model = MyClassViewModel(fake, "c-1", keys())
        model.load()
        advanceUntilIdle()

        model.save()
        advanceUntilIdle()

        assertTrue(fake.topics.isEmpty())
        assertEquals(1, fake.attendance.size)
    }

    @Test
    fun `a failed roster keeps the saved topic, says why, and Save again replays the same key`() =
        runTest(dispatcher) {
            val fake = Fake().apply { attendanceResult = AuthResult.TransportFailure }
            val model = MyClassViewModel(fake, "c-1", keys())
            model.load()
            advanceUntilIdle()

            model.topic("Optics")
            model.save()
            advanceUntilIdle()
            assertEquals("error.network.unreachable", model.state.value.failureKey)
            assertFalse(model.state.value.saved)
            assertEquals("Optics", assertIs<MyClassBody.Loaded>(model.state.value.body).roster.topic)

            fake.attendanceResult = AuthResult.Ok(ClassAttendanceResultDto(4))
            model.save()
            advanceUntilIdle()

            assertEquals(1, fake.topics.size, "the topic that saved is not sent twice")
            assertEquals(fake.attendance[0].clientMutationId, fake.attendance[1].clientMutationId)
            assertTrue(model.state.value.saved)
        }

    @Test
    fun `a refused topic stops before the roster is sent`() = runTest(dispatcher) {
        val fake =
            Fake().apply {
                topicResult =
                    AuthResult.Refused(ErrorEnvelope(ErrorBody("CLASS_REASSIGNED", false, "class.reassigned")))
            }
        val model = MyClassViewModel(fake, "c-1", keys())
        model.load()
        advanceUntilIdle()

        model.topic("Optics")
        model.save()
        advanceUntilIdle()

        assertEquals("class.reassigned", model.state.value.failureKey)
        assertTrue(fake.attendance.isEmpty())
    }

    @Test
    fun `a closed class with no new topic sends nothing`() = runTest(dispatcher) {
        val fake = Fake(writable = false)
        val model = MyClassViewModel(fake, "c-1", keys())
        model.load()
        advanceUntilIdle()

        model.markAllPresent()
        model.save()
        advanceUntilIdle()

        assertTrue(fake.attendance.isEmpty())
        assertTrue(fake.topics.isEmpty())
        assertEquals(setOf("e-1"), model.state.value.absent)
    }
}
