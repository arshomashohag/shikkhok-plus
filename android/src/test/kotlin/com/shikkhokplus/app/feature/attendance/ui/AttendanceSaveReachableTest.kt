package com.shikkhokplus.app.feature.attendance.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import com.shikkhokplus.app.core.designsystem.ShikkhokTheme
import com.shikkhokplus.app.feature.attendance.AttendanceSeat
import com.shikkhokplus.app.feature.attendance.AttendanceUiState
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/**
 * Audit P3: on a roster longer than the screen, Save attendance must still
 * be on screen. It sat below a list with no weight, got no height, and
 * could not be reached — on the mid-class path.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w360dp-h640dp")
class AttendanceSaveReachableTest {

    @get:Rule
    val compose = createComposeRule()

    private fun marking(writable: Boolean) =
        AttendanceUiState.Marking(
            sessionId = "s1",
            dateLabel = "Sat, 17 Oct",
            seats = (1..40).map { AttendanceSeat("e$it", "শিক্ষার্থী $it", present = true) },
            attendanceVersion = 1,
            writable = writable,
        )

    @Test
    fun `Save is docked and reachable on a forty-seat roster`() {
        var saved = 0
        compose.setContent { ShikkhokTheme { AttendanceScreen(state = marking(true), onSubmit = { saved++ }) } }
        compose.onNodeWithTag(TAG_ATTENDANCE_SUBMIT).assertIsDisplayed().performClick()
        assertEquals(1, saved)
    }

    @Test
    fun `a read-only roster offers no Save`() {
        compose.setContent { ShikkhokTheme { AttendanceScreen(state = marking(false)) } }
        assertEquals(0, compose.onAllNodesWithTag(TAG_ATTENDANCE_SUBMIT).fetchSemanticsNodes().size)
        compose.onNodeWithTag(TAG_ATTENDANCE_READ_ONLY).assertIsDisplayed()
    }
}
