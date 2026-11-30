package com.shikkhokplus.app.feature.attendance.ui

import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.shikkhokplus.app.core.designsystem.ShikkhokTheme
import com.shikkhokplus.app.core.designsystem.TAG_CONFIRM
import com.shikkhokplus.app.core.designsystem.TAG_CONFIRM_DISMISS
import com.shikkhokplus.app.core.designsystem.TAG_INLINE_ERROR_RETRY
import com.shikkhokplus.app.core.designsystem.TAG_SCAFFOLD_BACK
import com.shikkhokplus.app.feature.attendance.AttendanceSeat
import com.shikkhokplus.app.feature.attendance.AttendanceUiState
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/**
 * The one Class screen (T-Class-M): the live count over a docked Save,
 * "All present", one named pair of marks per student, and a guard before
 * unsaved marks are thrown away.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ClassScreenTest {

    @get:Rule
    val compose = createComposeRule()

    private val seats =
        listOf(
            AttendanceSeat("e-1", "তাসনিম জাহান", true),
            AttendanceSeat("e-2", "সাকিব হাসান", false),
            AttendanceSeat("e-3", "Rafi", true),
        )

    @Test
    fun `the count follows the marks and All present marks everyone`() {
        var shown by mutableStateOf(seats)
        var allPresent = 0
        compose.setContent {
            ShikkhokTheme {
                ClassScreen(
                    title = "Physics · Batch A",
                    subtitle = null,
                    roster = ClassRosterUi.Marking(shown, writable = true),
                    dock = ClassDock.Save("Save class", enabled = true),
                    onBack = {},
                    onSave = {},
                    onToggle = { seat, now ->
                        shown = shown.map { if (it.enrollmentId == seat.enrollmentId) it.copy(present = now) else it }
                    },
                    onAllPresent = {
                        allPresent++
                        shown = shown.map { it.copy(present = true) }
                    },
                )
            }
        }

        compose.onNodeWithTag(TAG_CLASS_TALLY).assertTextEquals("2 present · 1 absent")
        compose.onNode(hasContentDescription("Absent, Rafi")).performClick()
        compose.onNodeWithTag(TAG_CLASS_TALLY).assertTextEquals("1 present · 2 absent")

        compose.onNodeWithTag(TAG_CLASS_ALL_PRESENT).performClick()
        assertEquals(1, allPresent)
        compose.onNodeWithTag(TAG_CLASS_TALLY).assertTextEquals("3 present · 0 absent")
        // Nothing left to mark present: the button says so by being off.
        compose.onNodeWithTag(TAG_CLASS_ALL_PRESENT).assertIsNotEnabled()
    }

    @Test
    fun `every student's marks carry that student's name`() {
        compose.setContent {
            ShikkhokTheme {
                ClassScreen(
                    title = "Physics · Batch A",
                    subtitle = null,
                    roster = ClassRosterUi.Marking(seats, writable = true),
                    dock = ClassDock.Save("Save class", enabled = true),
                    onBack = {},
                    onSave = {},
                )
            }
        }
        seats.forEach { seat ->
            compose.onNode(hasContentDescription("Present, ${seat.displayName}")).assertExists()
            compose.onNode(hasContentDescription("Absent, ${seat.displayName}")).assertExists()
        }
        compose.onAllNodesWithTag(TAG_ATTENDANCE_PRESENT).fetchSemanticsNodes().let { assertEquals(3, it.size) }
    }

    @Test
    fun `leaving with unsaved marks asks first, and Keep editing stays`() {
        var left = 0
        compose.setContent {
            ShikkhokTheme {
                ClassScreen(
                    title = "Physics · Batch A",
                    subtitle = null,
                    roster = ClassRosterUi.Marking(seats, writable = true),
                    dock = ClassDock.Save("Save class", enabled = true),
                    onBack = { left++ },
                    onSave = {},
                    dirty = true,
                )
            }
        }

        compose.onNodeWithTag(TAG_SCAFFOLD_BACK).performClick()
        compose.onNodeWithText("Discard this class record?").assertIsDisplayed()
        val body = "Your attendance marks (1 absent) and topic are only on this screen. Nothing has been saved yet."
        compose.onNodeWithText(body).assertExists()
        compose.onNodeWithTag(TAG_CONFIRM_DISMISS).performSemanticsAction(SemanticsActions.OnClick)
        assertEquals(0, left)

        compose.onNodeWithTag(TAG_SCAFFOLD_BACK).performClick()
        compose.onNodeWithTag(TAG_CONFIRM).assertTextEquals("Discard changes")
            .performSemanticsAction(SemanticsActions.OnClick)
        assertEquals(1, left)
    }

    @Test
    fun `with nothing changed, back leaves at once`() {
        var left = 0
        compose.setContent {
            ShikkhokTheme {
                ClassScreen(
                    title = "Physics · Batch A",
                    subtitle = null,
                    roster = ClassRosterUi.Marking(seats, writable = true),
                    dock = ClassDock.Save("Save class", enabled = true),
                    onBack = { left++ },
                    onSave = {},
                )
            }
        }
        compose.onNodeWithTag(TAG_SCAFFOLD_BACK).performClick()
        assertEquals(1, left)
    }

    @Test
    fun `Save waits for the roster, and a roster that failed offers Retry`() {
        var retried = 0
        var roster by mutableStateOf<ClassRosterUi>(ClassRosterUi.Loading)
        compose.setContent {
            ShikkhokTheme {
                ClassScreen(
                    title = "Physics · Batch A",
                    subtitle = null,
                    roster = roster,
                    dock = ClassDock.Save("Save class", enabled = roster is ClassRosterUi.Marking),
                    onBack = {},
                    onSave = {},
                )
            }
        }
        compose.onNodeWithTag(TAG_CLASS_SAVE).assertIsNotEnabled()
        compose.onNodeWithTag(TAG_CLASS_ROSTER_LOADING).assertExists()

        roster = ClassRosterUi.Failed("Couldn't load this class") { retried++ }
        compose.waitForIdle()
        compose.onNodeWithTag(TAG_CLASS_ROSTER_FAILED).assertExists()
        compose.onNodeWithTag(TAG_INLINE_ERROR_RETRY).performClick()
        assertEquals(1, retried)

        roster = ClassRosterUi.Marking(seats, writable = true)
        compose.waitForIdle()
        compose.onNodeWithTag(TAG_CLASS_SAVE).assertIsEnabled()
    }

    @Test
    fun `a write kept on the phone says so, never that it is saved`() {
        var done = 0
        compose.setContent {
            ShikkhokTheme {
                AttendanceScreen(AttendanceUiState.Queued("q-1", "2026-11-29"), onBack = { done++ })
            }
        }
        compose.onNodeWithTag(TAG_ATTENDANCE_QUEUED).assertIsDisplayed()
        compose.onNodeWithText("Saved on this phone · sends when online", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag(TAG_CLASS_DONE_DOCK).performClick()
        assertEquals(1, done)
    }

    @Test
    fun `a failed write keeps a Retry for that write`() {
        val retried = mutableListOf<String>()
        compose.setContent {
            ShikkhokTheme {
                AttendanceScreen(
                    AttendanceUiState.Failed("error.network.unreachable", retryable = true, itemId = "q-1"),
                    onRetry = { retried += it },
                )
            }
        }
        compose.onNodeWithTag(TAG_ATTENDANCE_ERROR).assertExists()
        compose.onNodeWithTag(TAG_INLINE_ERROR_RETRY).performClick()
        assertEquals(listOf("q-1"), retried)
    }

    @Test
    fun `the conflict counts the students who differ`() {
        val mine = listOf(AttendanceSeat("e-1", "A", false), AttendanceSeat("e-2", "B", true))
        val theirs =
            listOf(AttendanceSeat("e-1", "A", true), AttendanceSeat("e-2", "B", true), AttendanceSeat("e-3", "C", true))
        assertEquals(2, differing(mine, theirs))
        assertEquals(0, differing(mine, emptyList()))
    }
}
