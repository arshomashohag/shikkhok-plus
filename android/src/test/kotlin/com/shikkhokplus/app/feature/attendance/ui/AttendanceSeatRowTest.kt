package com.shikkhokplus.app.feature.attendance.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.createComposeRule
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
 * The seat's P and A (T-Class-M): two 48dp radio buttons, each named by
 * the student so TalkBack never reads forty identical "P" buttons, and
 * each stating whether it is the seat's mark. Replaces the switch row:
 * the approved design marks attendance with letters, not a switch.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class AttendanceSeatRowTest {

    @get:Rule
    val compose = createComposeRule()

    private val name = "মোহাম্মদ আব্দুল্লাহ আল মামুন"

    private val radio = SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.RadioButton)

    private fun present() = compose.onNodeWithTag(TAG_ATTENDANCE_PRESENT)

    private fun absent() = compose.onNodeWithTag(TAG_ATTENDANCE_TOGGLE)

    @Test
    fun `each mark is a radio button named by the student, and tapping A marks the seat absent`() {
        val toggles = mutableListOf<Boolean>()
        compose.setContent {
            ShikkhokTheme {
                var here by remember { mutableStateOf(true) }
                AttendanceSeatRow(AttendanceSeat("e-1", name, here), enabled = true, showWord = true) { _, now ->
                    toggles += now
                    here = now
                }
            }
        }

        present().assert(radio).assert(hasContentDescription("Present, $name")).assertIsSelected()
        absent().assert(radio).assert(hasContentDescription("Absent, $name")).assertIsNotSelected()

        absent().performClick()
        absent().assertIsSelected()
        present().assertIsNotSelected()
        // Tapping the mark the seat already has sends nothing.
        absent().performClick()
        assertEquals(listOf(false), toggles)
    }

    @Test
    fun `a seat the server will not let change has both marks disabled, still named`() {
        compose.setContent {
            ShikkhokTheme {
                AttendanceSeatRow(AttendanceSeat("e-1", name, false), enabled = false, showWord = false) { _, _ -> }
            }
        }
        absent().assertIsSelected().assertIsNotEnabled().assert(hasContentDescription("Absent, $name"))
        present().assertIsNotEnabled()
    }

    @Test
    fun `the attendance screen's seats carry the same named marks`() {
        var toggled: Pair<String, Boolean>? = null
        compose.setContent {
            ShikkhokTheme {
                AttendanceScreen(
                    AttendanceUiState.Marking(
                        "s-1",
                        "2026-11-11",
                        listOf(AttendanceSeat("e-1", name, true)),
                        attendanceVersion = 2,
                        writable = true,
                    ),
                    onToggle = { seat, now -> toggled = seat.enrollmentId to now },
                    onSubmit = {},
                    onRetry = {},
                )
            }
        }
        present().assertIsSelected()
        absent().performClick()
        assertEquals("e-1" to false, toggled)
    }
}
