package com.shikkhokplus.app.feature.marks

import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import com.shikkhokplus.app.core.designsystem.ShikkhokTheme
import com.shikkhokplus.app.core.designsystem.TAG_CONFIRM
import com.shikkhokplus.app.core.network.ExamResultDto
import com.shikkhokplus.app.core.network.ExaminerResultsDto
import com.shikkhokplus.app.core.network.MyExamDto
import com.shikkhokplus.app.feature.marks.ui.MarkEntryScreen
import com.shikkhokplus.app.feature.marks.ui.TAG_MARK_CORRECT_ABSENT
import com.shikkhokplus.app.feature.marks.ui.TAG_MARK_CORRECT_FIELD
import com.shikkhokplus.app.feature.marks.ui.TAG_MARK_ENTRY_DOCK
import com.shikkhokplus.app.feature.marks.ui.TAG_MARK_ENTRY_PUBLISH
import com.shikkhokplus.app.feature.marks.ui.TAG_MARK_ENTRY_ROW
import com.shikkhokplus.app.feature.marks.ui.markText
import com.shikkhokplus.app.feature.myexams.Loadable
import com.shikkhokplus.app.feature.myexams.MyExamMarksUiState
import com.shikkhokplus.app.feature.myexams.ui.entryOf
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertIs

/**
 * Marks after the keypad (T-Marks-Publish-M, T-Results-M): Publish names
 * who is told, a published sheet is corrected one mark at a time in a
 * sheet, every row is named per student, and the examiner's sheet maps
 * onto the same screen.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w411dp-h1400dp")
class MarkResultsTest {

    @get:Rule
    val compose = createComposeRule()

    private fun entry(published: Boolean = false) =
        MarksUiState.EntryLoaded(
            examId = "x-1",
            examTitle = "Class test 2",
            totalMarks = 25,
            rows =
                listOf(
                    MarkRow("e-1", "তাসনিম", "mark.state.marked", 18.0, isEditable = true, hasHistory = true),
                    MarkRow("e-2", "Rafi", "mark.state.absent", null, isEditable = true, hasHistory = true),
                ),
            writable = true,
            published = published,
        )

    private fun hasClickLabel(label: String) =
        SemanticsMatcher("click label $label") { it.config.getOrNull(SemanticsActions.OnClick)?.label == label }

    @Test
    fun `publish asks first and names how many students are told`() {
        var published = 0
        compose.setContent { ShikkhokTheme { MarkEntryScreen(state = entry(), onPublish = { published++ }) } }

        compose.onNodeWithTag(TAG_MARK_ENTRY_PUBLISH).performClick()
        compose.onNodeWithText("Publish marks to 2 students and their guardians?").assertIsDisplayed()
        assertEquals(0, published)
        compose.onNodeWithTag(TAG_CONFIRM).performSemanticsAction(SemanticsActions.OnClick)
        assertEquals(1, published)
    }

    @Test
    fun `each row is named for TalkBack by its student and the total`() {
        compose.setContent { ShikkhokTheme { MarkEntryScreen(state = entry()) } }
        compose.onNode(hasClickLabel("Mark for তাসনিম, out of 25")).assertExists()
        compose.onNode(hasClickLabel("Mark for Rafi, out of 25")).assertExists()
    }

    @Test
    fun `a published sheet has no keypad and corrects a mark in a sheet`() {
        val marks = mutableListOf<Pair<String, Double>>()
        val absent = mutableListOf<String>()
        compose.setContent {
            ShikkhokTheme {
                MarkEntryScreen(
                    state = entry(published = true),
                    onMark = { row, value -> marks += row.enrollmentId to value },
                    onAbsent = { absent += it.enrollmentId },
                )
            }
        }
        compose.onNodeWithTag(TAG_MARK_ENTRY_DOCK).assertDoesNotExist()

        compose.onAllNodesWithTag(TAG_MARK_ENTRY_ROW)[0].performClick()
        compose.onNodeWithText("Correct তাসনিম's mark").assertIsDisplayed()
        compose.onNodeWithTag(TAG_MARK_CORRECT_FIELD).performTextReplacement("19.5")
        compose.onNodeWithTag(TAG_CONFIRM).performSemanticsAction(SemanticsActions.OnClick)
        assertEquals(listOf("e-1" to 19.5), marks)

        compose.onAllNodesWithTag(TAG_MARK_ENTRY_ROW)[1].performClick()
        compose.onNodeWithTag(TAG_MARK_CORRECT_ABSENT).performSemanticsAction(SemanticsActions.OnClick)
        assertEquals(listOf("e-2"), absent)
    }

    @Test
    fun `a typed correction keeps digits and one point only`() {
        assertEquals("19.5", markText("19.5"))
        assertEquals("19.50", markText("1a9.5.0"))
        assertEquals("", markText("১৯"))
        assertEquals("123", markText("1234"))
    }

    @Test
    fun `an examiner's sheet maps onto the teacher's mark entry, with a refusal under Publish`() {
        val sheet =
            ExaminerResultsDto(
                exam = MyExamDto("x-1", "Alo", "Batch C", "Chemistry", "Unit test", "2026-11-20", 20),
                results =
                    listOf(
                        ExamResultDto("e-1", "Rafi", "marked", 17.5),
                        ExamResultDto("e-2", "Mitu", "joined_after"),
                    ),
                writable = true,
            )
        val state = entryOf(MyExamMarksUiState(sheet = Loadable.Loaded(sheet), failureKey = "exam.not_complete"))

        val loaded = assertIs<MarksUiState.EntryLoaded>(state)
        assertEquals("Unit test", loaded.examTitle)
        assertEquals(listOf(true, false), loaded.rows.map { it.isEditable })
        assertEquals("exam.not_complete", loaded.publishError)
        assertIs<MarksUiState.Loading>(entryOf(MyExamMarksUiState()))
        assertIs<MarksUiState.Failed>(entryOf(MyExamMarksUiState(sheet = Loadable.Failed("x", retryable = true))))
    }
}
