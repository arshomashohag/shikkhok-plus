package com.shikkhokplus.app.feature.dues

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.core.designsystem.ShikkhokTheme
import com.shikkhokplus.app.feature.dues.ui.DuesActions
import com.shikkhokplus.app.feature.dues.ui.DuesScreen
import com.shikkhokplus.app.feature.dues.ui.TAG_DUES_FILTER
import com.shikkhokplus.app.feature.dues.ui.TAG_DUES_LIST
import com.shikkhokplus.app.feature.dues.ui.TAG_DUES_ROW
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** The v2 dues list: rows open the seat, 48dp filter chips, months with the year. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class DuesV2Test {

    @get:Rule
    val compose = createComposeRule()

    @Test
    fun `every row opens the seat, and the filters are 48dp toggles`() {
        val opened = mutableListOf<String>()
        val state =
            DuesStateMapper.afterLoad(
                duesResponse(duesRow("Jannatul", bucket = "over_30", remindable = true), duesRow("Nusrat")),
            ) as DuesUiState.Loaded
        compose.setContent {
            ShikkhokTheme {
                DuesScreen(state = state, actions = DuesActions(onOpenSeat = { opened += it.enrollmentId }))
            }
        }

        compose.onNodeWithTag(TAG_DUES_LIST).performScrollToNode(hasText("Jannatul"))
        // One meta line: the batch. The months are on the seat (declutter).
        compose.onNodeWithText("Batch b-1", useUnmergedTree = true).assertExists()
        compose.onAllNodesWithTag(TAG_DUES_ROW)[0].performClick()
        assertEquals(listOf("seat-Jannatul"), opened)

        val chips = compose.onAllNodesWithTag(TAG_DUES_FILTER).fetchSemanticsNodes()
        assertEquals(3, chips.size)
        chips.forEach { chip ->
            assertTrue(chip.size.height >= with(chip.layoutInfo.density) { 48.dp.roundToPx() })
        }
        compose
            .onAllNodesWithTag(TAG_DUES_FILTER)[1]
            .assert(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Checkbox))
    }
}
