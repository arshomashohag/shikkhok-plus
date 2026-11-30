package com.shikkhokplus.app.feature.timetable

import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.shikkhokplus.app.core.designsystem.ShikkhokTheme
import com.shikkhokplus.app.core.network.MemberDto
import com.shikkhokplus.app.core.network.RoomDto
import com.shikkhokplus.app.core.network.TimetableClassDto
import com.shikkhokplus.app.feature.auth.AuthResult
import com.shikkhokplus.app.feature.timetable.ui.TAG_TIMETABLE_CANCELLED
import com.shikkhokplus.app.feature.timetable.ui.TAG_TIMETABLE_THIS_WEEK
import com.shikkhokplus.app.feature.timetable.ui.TAG_TIMETABLE_WEEK
import com.shikkhokplus.app.feature.timetable.ui.TimetableActions
import com.shikkhokplus.app.feature.timetable.ui.TimetableScreen
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** The v2 timetable: a week named with its dates and year, and "This week". */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class TimetableV2Test {

    @get:Rule
    val compose = createComposeRule()

    private val dispatcher = StandardTestDispatcher()

    @Before
    fun setUp() = Dispatchers.setMain(dispatcher)

    @After
    fun tearDown() = Dispatchers.resetMain()

    private class Fake : TimetableRepository {
        val reads = mutableListOf<String>()

        override suspend fun timetable(from: String, to: String): AuthResult<List<TimetableClassDto>> {
            reads += from
            return AuthResult.Ok(emptyList())
        }

        override suspend fun members(): AuthResult<List<MemberDto>> = AuthResult.Ok(emptyList())

        override suspend fun rooms(): AuthResult<List<RoomDto>> = AuthResult.Ok(emptyList())

        override suspend fun assign(sessionId: String, teacherMemberId: String?, roomId: String?) =
            AuthResult.TransportFailure

        override suspend fun swap(first: String, second: String) = AuthResult.TransportFailure

        override suspend fun addRoom(name: String) = AuthResult.TransportFailure

        override suspend fun archiveRoom(roomId: String, archived: Boolean) = AuthResult.TransportFailure
    }

    @Test
    fun `this week jumps back to the week that holds today, and only from another week`() = runTest(dispatcher) {
        val fake = Fake()
        val model = TimetableViewModel(fake, today = "2026-11-30")
        model.load()
        advanceUntilIdle()
        assertTrue(model.state.value.isThisWeek)

        model.thisWeek()
        advanceUntilIdle()
        assertEquals(listOf("2026-11-30"), fake.reads)

        model.shift(2)
        advanceUntilIdle()
        assertFalse(model.state.value.isThisWeek)
        model.thisWeek()
        advanceUntilIdle()

        assertEquals(listOf("2026-11-30", "2026-12-14", "2026-11-30"), fake.reads)
        assertTrue(model.state.value.isThisWeek)
    }

    @Test
    fun `the week is named with its dates and year, and a cancelled class is badged`() {
        var jumped = 0
        val cancelled =
            TimetableClassDto(
                sessionId = "c-1",
                batchId = "b-1",
                batchName = "Physics",
                date = "2026-12-14",
                startTime = "16:00",
                status = "cancelled",
            )
        compose.setContent {
            ShikkhokTheme {
                TimetableScreen(
                    state =
                        TimetableUiState(
                            weekStart = "2026-12-14",
                            thisWeekStart = "2026-11-30",
                            body =
                                TimetableBody.Loaded(
                                    listOf("2026-12-14" to listOf(cancelled)) +
                                        weekFrom("2026-12-15").take(6).map { it to emptyList() },
                                ),
                        ),
                    actions = TimetableActions(onThisWeek = { jumped++ }),
                )
            }
        }

        compose.onNodeWithTag(TAG_TIMETABLE_WEEK).assertTextContains("14 Dec 2026 – 20 Dec 2026")
        compose.onNodeWithTag(TAG_TIMETABLE_CANCELLED, useUnmergedTree = true).assertExists()
        compose.onNodeWithText("Cancelled", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag(TAG_TIMETABLE_THIS_WEEK).performClick()
        assertEquals(1, jumped)
    }
}
