package com.shikkhokplus.app.feature.batchdetail

import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.shikkhokplus.app.core.designsystem.ShikkhokTheme
import com.shikkhokplus.app.feature.batchdetail.ui.BatchDetailScreen
import com.shikkhokplus.app.feature.batchdetail.ui.FeesTab
import com.shikkhokplus.app.feature.batchdetail.ui.TAG_BATCH_FAB
import com.shikkhokplus.app.feature.batchdetail.ui.TAG_BATCH_TAB
import com.shikkhokplus.app.feature.batchdetail.ui.TAG_FEES_TAB_EXTRA
import com.shikkhokplus.app.feature.batchdetail.ui.TAG_FEES_TAB_MONTH
import com.shikkhokplus.app.feature.batchdetail.ui.TAG_FEES_TAB_RAISE
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/**
 * The batch's Fees tab (T-Batch-Fees-M): five tabs, the fees one opens
 * the Money area's screens, and the extra fees moved there from the chip.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class FeesTabTest {

    @get:Rule
    val compose = createComposeRule()

    @Test
    fun `the batch has five tabs, Fees between Classes and Exams, and Fees has no add button`() {
        val chosen = mutableListOf<BatchTab>()
        compose.setContent {
            ShikkhokTheme {
                BatchDetailScreen(
                    batchName = "Physics A",
                    header = null,
                    tab = BatchTab.FEES,
                    onSelect = { chosen += it },
                    onBack = {},
                    onAdd = {},
                    onSchedule = {},
                ) { shown -> if (shown == BatchTab.FEES) FeesTab({}, {}, {}) }
            }
        }
        assertEquals(5, compose.onAllNodesWithTag(TAG_BATCH_TAB).fetchSemanticsNodes().size)
        compose.onNodeWithText("Fees").assertExists()
        compose.onNodeWithTag(TAG_BATCH_FAB).assertDoesNotExist()
        compose.onNodeWithTag(TAG_FEES_TAB_MONTH).assertExists()
        compose.onAllNodesWithTag(TAG_BATCH_TAB)[3].performClick()
        assertEquals(BatchTab.EXAMS, chosen.last())
    }

    @Test
    fun `each row opens its money screen`() {
        val opened = mutableListOf<String>()
        compose.setContent {
            ShikkhokTheme {
                FeesTab(
                    onMonth = { opened += "month" },
                    onExtraFees = { opened += "extra" },
                    onRaiseFee = { opened += "raise" },
                )
            }
        }
        compose.onNodeWithTag(TAG_FEES_TAB_MONTH).performClick()
        compose.onNodeWithTag(TAG_FEES_TAB_EXTRA).performClick()
        compose.onNodeWithTag(TAG_FEES_TAB_RAISE).performClick()
        assertEquals(listOf("month", "extra", "raise"), opened)
    }
}
