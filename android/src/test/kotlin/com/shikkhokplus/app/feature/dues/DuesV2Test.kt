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
import com.shikkhokplus.app.core.model.Money
import com.shikkhokplus.app.feature.dues.ui.DuesActions
import com.shikkhokplus.app.feature.dues.ui.DuesScreen
import com.shikkhokplus.app.feature.dues.ui.TAG_DUES_FILTER
import com.shikkhokplus.app.feature.dues.ui.TAG_DUES_LIST
import com.shikkhokplus.app.feature.dues.ui.TAG_DUES_ROW
import com.shikkhokplus.app.feature.dues.ui.monthRange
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

    private fun row(oldest: String?, latest: String?) =
        DuesRow(
            enrollmentId = "e-1",
            displayName = "Rafsan",
            batchName = "Physics A",
            outstanding = Money.of("1000.00"),
            oldestUnpaidPeriod = oldest,
            latestUnpaidPeriod = latest,
        )

    @Test
    fun `a debt's months always carry the year`() {
        assertEquals("Oct 2026", monthRange(row("2026-10", null)))
        assertEquals("Oct 2026", monthRange(row("2026-10", "2026-10")))
        assertEquals("Aug–Oct 2026", monthRange(row("2026-08", "2026-10")))
        assertEquals("Nov 2025–Jan 2026", monthRange(row("2025-11", "2026-01")))
        assertEquals(null, monthRange(row(null, null)))
    }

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
        compose.onNodeWithText("Batch b-1 · Oct 2026", useUnmergedTree = true).assertExists()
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
