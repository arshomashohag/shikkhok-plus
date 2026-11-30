package com.shikkhokplus.app.core.designsystem

import androidx.compose.foundation.layout.Column
import androidx.compose.material3.Text
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/**
 * The v2 shared patterns every module builds on (DS-Patterns).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PatternsTest {

    @get:Rule
    val compose = createComposeRule()

    private fun hasRole(role: Role) = SemanticsMatcher.expectValue(SemanticsProperties.Role, role)

    private fun liveRegion() = SemanticsMatcher.keyIsDefined(SemanticsProperties.LiveRegion)

    @Test
    fun `a confirmation names its verb and offers Go back`() {
        var confirmed = 0
        var dismissed = 0
        compose.setContent {
            ShikkhokTheme {
                ConfirmationSheet(
                    title = "Remove from Batch A?",
                    consequence = "Future fees stop. Dues already owed stay on record.",
                    confirmLabel = "Remove student",
                    onConfirm = { confirmed++ },
                    onDismiss = { dismissed++ },
                    destructive = true,
                )
            }
        }
        compose.onNodeWithText("Remove from Batch A?").assertIsDisplayed()
        compose.onNodeWithText("Future fees stop. Dues already owed stay on record.").assertIsDisplayed()
        compose.onNodeWithTag(TAG_CONFIRM).assertIsDisplayed().performClick()
        compose.onNodeWithText("Go back").performClick()
        assertEquals(1, confirmed)
        assertEquals(1, dismissed)
    }

    @Test
    fun `a confirmation in flight locks both buttons and shows its failure`() {
        compose.setContent {
            ShikkhokTheme {
                ConfirmationSheet(
                    title = "Publish marks?",
                    consequence = "Students and guardians are notified.",
                    confirmLabel = "Publish marks",
                    onConfirm = {},
                    onDismiss = {},
                    confirming = true,
                    error = "Marks not published.",
                )
            }
        }
        compose.onNodeWithTag(TAG_CONFIRM).assertIsNotEnabled()
        compose.onNodeWithTag(TAG_CONFIRM_DISMISS).assertIsNotEnabled()
        compose.onNodeWithTag(TAG_INLINE_ERROR).assertIsDisplayed()
    }

    @Test
    fun `on a tablet the confirmation is a centred dialog`() {
        compose.setContent {
            ShikkhokTheme {
                CompositionLocalProvider(LocalNavLayout provides NavLayout.RAIL) {
                    ConfirmationSheet(
                        title = "Reject this payment?",
                        consequence = "The fee stays owed.",
                        confirmLabel = "Reject payment",
                        onConfirm = {},
                        onDismiss = {},
                        destructive = true,
                    )
                }
            }
        }
        compose.onNodeWithText("Reject this payment?").assertIsDisplayed()
        compose.onNodeWithTag(TAG_CONFIRM).assertIsDisplayed()
    }

    @Test
    fun `an inline error is announced and offers Retry`() {
        var retried = 0
        compose.setContent {
            ShikkhokTheme {
                InlineErrorBanner(title = "Attendance not saved.", body = "No connection.", onRetry = { retried++ })
            }
        }
        compose.onNodeWithTag(TAG_INLINE_ERROR).assert(liveRegion())
        compose.onNodeWithTag(TAG_INLINE_ERROR_RETRY).performClick()
        assertEquals(1, retried)
    }

    @Test
    fun `a filter chip is a 48dp checkbox that states whether it is on`() {
        // Audit P8: the Dues and Collections pills were 32dp with no role.
        compose.setContent {
            ShikkhokTheme {
                Column {
                    ShikkhokFilterChip("Late only", selected = true, onClick = {}, modifier = Modifier.testTag("on"))
                    ShikkhokFilterChip("Not reminded", selected = false, onClick = {}, modifier = Modifier.testTag("off"))
                }
            }
        }
        compose.onNodeWithTag("on").assert(hasRole(Role.Checkbox)).assertIsOn().assertHeightIsAtLeast(48.dp)
        compose.onNodeWithTag("off").assertIsOff()
    }

    @Test
    fun `a single-choice filter chip is a radio button`() {
        compose.setContent {
            ShikkhokTheme {
                FilterChipRow {
                    ShikkhokFilterChip(
                        "All batches",
                        selected = true,
                        onClick = {},
                        singleChoice = true,
                        modifier = Modifier.testTag("all"),
                    )
                }
            }
        }
        compose.onNodeWithTag("all").assert(hasRole(Role.RadioButton)).assertIsSelected()
    }

    @Test
    fun `segments are tabs, and the chosen one is selected`() {
        var chosen = -1
        compose.setContent {
            ShikkhokTheme {
                SegmentedTabs(
                    options = listOf("To verify (4)", "Dues", "This month"),
                    selectedIndex = 0,
                    onSelect = { chosen = it },
                    tags = listOf("a", "b", "c"),
                )
            }
        }
        compose.onNodeWithTag("a").assert(hasRole(Role.Tab)).assertIsSelected().assertHeightIsAtLeast(42.dp)
        compose.onNodeWithTag("b").performClick()
        assertEquals(1, chosen)
    }

    @Test
    fun `the docked bar holds its action`() {
        compose.setContent {
            ShikkhokTheme {
                DockedActionBar(above = { Text("28 present · 2 absent") }) {
                    PrimaryButton("Save attendance", onClick = {})
                }
            }
        }
        compose.onNodeWithTag(TAG_DOCKED_ACTIONS).assertIsDisplayed()
        compose.onNodeWithText("Save attendance").assertIsDisplayed()
        compose.onNodeWithText("28 present · 2 absent").assertIsDisplayed()
    }

    @Test
    fun `an urgent count speaks its words, not the bare number`() {
        compose.setContent {
            ShikkhokTheme { UrgentCountBadge(count = 120, description = "120 payments to verify") }
        }
        compose
            .onNodeWithTag(TAG_URGENT_COUNT)
            .assert(SemanticsMatcher.expectValue(SemanticsProperties.ContentDescription, listOf("120 payments to verify")))
    }
}
