package com.shikkhokplus.app.feature.familyfees

import androidx.activity.ComponentActivity
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.hasAnyDescendant
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.shikkhokplus.app.core.designsystem.ShikkhokTheme
import com.shikkhokplus.app.core.model.ClaimOutcome
import com.shikkhokplus.app.core.model.HistoryLine
import com.shikkhokplus.app.core.model.Money
import com.shikkhokplus.app.feature.familyfees.ui.FamilyFeesActions
import com.shikkhokplus.app.feature.familyfees.ui.FamilyFeesScreen
import com.shikkhokplus.app.feature.familyfees.ui.TAG_FEES_ERROR
import com.shikkhokplus.app.feature.familyfees.ui.TAG_FEES_HEADLINE
import com.shikkhokplus.app.feature.familyfees.ui.TAG_FEES_PAY
import com.shikkhokplus.app.feature.familyfees.ui.TAG_FEES_REJECTED
import com.shikkhokplus.app.feature.familyfees.ui.TAG_FEES_WAITING
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/** The family Fees tab rendered: Pay per payable seat, notes on their seat, and the failure. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class FamilyFeesScreenTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private fun line(outcome: ClaimOutcome, note: String? = null) =
        HistoryLine(Money.of("1200.00"), "bKash", "2026-10-05", outcome, note)

    private val physics =
        SeatFees.Loaded(
            enrollmentId = "e-1",
            batchName = "Physics",
            teacherName = "Rahima",
            payable = SeatPayable("2026-11", Money.of("1200.00"), Money.of("2400.00"), 1, null),
            outstanding = Money.of("2400.00"),
            owed = listOf(OwedMonth("2026-11", false, Money.of("1200.00"), Money.of("1200.00"), "2026-11-10")),
            waiting = emptyList(),
            rejected = listOf(MonthPayment("2026-10", line(ClaimOutcome.REJECTED, "ID used before"))),
            extra = emptyList(),
        )
    private val chemistry =
        SeatFees.Loaded(
            enrollmentId = "e-2",
            batchName = "Chemistry",
            teacherName = null,
            payable = null,
            outstanding = Money.of("0.00"),
            owed = emptyList(),
            waiting = listOf(MonthPayment("2026-11", line(ClaimOutcome.PENDING))),
            rejected = emptyList(),
            extra = emptyList(),
        )

    @Test
    fun `Pay is drawn only for the payable seat and opens that seat`() {
        val paid = mutableListOf<String>()
        compose.setContent {
            ShikkhokTheme {
                FamilyFeesScreen(
                    FamilyFeesUiState.Loaded(
                        listOf(FeeGroup("me", null, listOf(physics, chemistry))),
                        guardian = false,
                    ),
                    FamilyFeesActions(onPay = { paid += it }),
                )
            }
        }

        assertEquals(1, compose.onAllNodesWithTag(TAG_FEES_PAY).fetchSemanticsNodes().size)
        compose.onNodeWithText("Pay ৳2,400").performScrollTo().performClick()
        assertEquals(listOf("e-1"), paid)
        compose.onNodeWithTag(TAG_FEES_REJECTED).performScrollTo()
        compose.onNodeWithText("Teacher's reason: “ID used before”").assertExists()
        compose.onNodeWithTag(TAG_FEES_WAITING).performScrollTo()
        compose.onNodeWithText("Fees due").assertExists()
    }

    @Test
    fun `a guardian sees each child's name over their seats`() {
        compose.setContent {
            ShikkhokTheme {
                FamilyFeesScreen(
                    FamilyFeesUiState.Loaded(listOf(FeeGroup("c-1", "Tasnim", listOf(chemistry))), guardian = true),
                    FamilyFeesActions(),
                )
            }
        }

        compose.onNodeWithText("Tasnim").assertExists()
    }

    @Test
    fun `a payment being checked heads the tab with nothing to pay, never nothing due`() {
        // The seat still owes December while its payment waits. "Nothing
        // due now" above "Unpaid ৳1,500" told a guardian the opposite of
        // the seat underneath it.
        val owing =
            chemistry.copy(
                outstanding = Money.of("1500.00"),
                owed = listOf(OwedMonth("2026-12", false, Money.of("1500.00"), Money.of("1500.00"), "2026-12-10")),
            )
        compose.setContent {
            ShikkhokTheme {
                FamilyFeesScreen(
                    FamilyFeesUiState.Loaded(listOf(FeeGroup("c-1", "Tasnim", listOf(owing))), guardian = true),
                    FamilyFeesActions(),
                )
            }
        }

        compose
            .onNodeWithTag(TAG_FEES_HEADLINE)
            .assert(hasAnyDescendant(hasText("Nothing to pay until the teacher checks")))
        compose.onNodeWithText("Payments waiting to be checked: 1").assertExists()
        compose.onNodeWithText("Nothing due now").assertDoesNotExist()
        // A teacher with no name, inside a sentence: lower case.
        compose
            .onNodeWithText("Waiting for your teacher to check it. Please don't pay this again.")
            .performScrollTo()
            .assertExists()
    }

    @Test
    fun `nothing payable and nothing being checked is nothing due`() {
        val settled = chemistry.copy(waiting = emptyList())
        compose.setContent {
            ShikkhokTheme {
                FamilyFeesScreen(
                    FamilyFeesUiState.Loaded(listOf(FeeGroup("me", null, listOf(settled))), guardian = false),
                    FamilyFeesActions(),
                )
            }
        }

        compose.onNodeWithTag(TAG_FEES_HEADLINE).assert(hasAnyDescendant(hasText("Nothing due now")))
    }

    @Test
    fun `a seat that failed to load leaves the tab without a headline`() {
        compose.setContent {
            ShikkhokTheme {
                FamilyFeesScreen(
                    FamilyFeesUiState.Loaded(
                        listOf(FeeGroup("me", null, listOf(SeatFees.Unavailable("e-3", "Biology")))),
                        guardian = false,
                    ),
                    FamilyFeesActions(),
                )
            }
        }

        compose.onNodeWithTag(TAG_FEES_HEADLINE).assertDoesNotExist()
        compose.onNodeWithText("Nothing due now").assertDoesNotExist()
    }

    @Test
    fun `a failed read says not to pay again and offers a retry`() {
        var retried = 0
        compose.setContent {
            ShikkhokTheme {
                FamilyFeesScreen(
                    FamilyFeesUiState.Failed("error.network.unreachable", true),
                    FamilyFeesActions(onRetry = { retried++ }),
                )
            }
        }

        compose.onNodeWithTag(TAG_FEES_ERROR).assertExists()
        compose.onNodeWithText("Retry").performClick()
        assertEquals(1, retried)
    }
}
