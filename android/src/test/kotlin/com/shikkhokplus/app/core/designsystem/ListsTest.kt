package com.shikkhokplus.app.core.designsystem

import androidx.activity.ComponentActivity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertHasNoClickAction
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.text.TextLayoutResult
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The shared list row and section hold screens to their rules. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w360dp-h800dp")
class ListsTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private fun lineCount(tag: String): Int {
        val node = compose.onNodeWithTag(tag, useUnmergedTree = true).fetchSemanticsNode()
        val layouts = mutableListOf<TextLayoutResult>()
        node.config[SemanticsActions.GetTextLayoutResult].action?.invoke(layouts)
        return layouts.single().lineCount
    }

    @Test
    fun `a row holds one meta line however long the meta`() {
        compose.setContent {
            ShikkhokTheme {
                ListRow(
                    primary = "Rifat Saha",
                    meta = "SSC 2027 Science - Evening · bKash · December 2026 · 16 hours ago · and more",
                )
            }
        }
        assertEquals(1, lineCount(TAG_LIST_ROW_META))
        compose.onNodeWithTag(TAG_LIST_ROW_FLAG, useUnmergedTree = true).assertDoesNotExist()
    }

    @Test
    fun `an exception line shows only when given`() {
        compose.setContent {
            ShikkhokTheme { ListRow(primary = "Prova Saha", meta = "Morning", flag = "Never reminded") }
        }
        compose.onNodeWithTag(TAG_LIST_ROW_FLAG, useUnmergedTree = true).assertExists()
        compose.onNodeWithText("Never reminded", useUnmergedTree = true).assertExists()
    }

    @Test
    fun `a row with somewhere to go is one tap target, one without is not`() {
        var opened = 0
        compose.setContent {
            ShikkhokTheme {
                androidx.compose.foundation.layout.Column {
                    ListRow(primary = "Opens", onClick = { opened++ })
                    ListRow(primary = "Stays")
                }
            }
        }
        compose.onNodeWithText("Opens").assertHasClickAction().performClick()
        compose.onNodeWithText("Stays").assertHasNoClickAction()
        assertEquals(1, opened)
    }

    @Test
    fun `an avatar takes a whole Bangla letter, vowel sign included`() {
        assertEquals("R", firstLetter("Rifat Saha"))
        assertEquals("তা", firstLetter(" তাসনিম জাহান"))
        assertEquals("?", firstLetter("   "))
    }

    @Test
    fun `a section says its empty line, and its count is part of its heading`() {
        compose.setContent {
            ShikkhokTheme {
                ListSection(title = "To verify", items = emptyList<String>(), count = 0, empty = "Nothing to check") {
                    ListRow(primary = it)
                }
            }
        }
        compose.onNodeWithText("Nothing to check").assertExists()
        val heading =
            compose
                .onNode(androidx.compose.ui.test.isHeading())
                .fetchSemanticsNode()
                .config
        val said = heading.getOrElse(SemanticsProperties.Text) { emptyList() }.joinToString(" ") { it.text }
        assertTrue("To verify" in said && "0" in said, said)
    }

    @Test
    fun `a section's action opens what it names`() {
        var opened = 0
        compose.setContent {
            ShikkhokTheme {
                ListSection(
                    title = "To verify",
                    items = listOf("Rifat Saha"),
                    count = 8,
                    action = SectionAction("Review payments", { opened++ }, tag = "see_all"),
                ) { ListRow(primary = it) }
            }
        }
        compose.onNodeWithTag("see_all").performClick()
        compose.onNodeWithText("Rifat Saha").assertExists()
        assertEquals(1, opened)
    }
}
