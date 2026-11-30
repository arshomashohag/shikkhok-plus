package com.shikkhokplus.app.feature.verify

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.performSemanticsAction
import com.shikkhokplus.app.core.designsystem.TAG_CONFIRM
import com.shikkhokplus.app.feature.verify.ui.TAG_REJECT_SHEET_CONFIRM
import com.shikkhokplus.app.feature.verify.ui.TAG_REVIEW_CHECKS
import com.shikkhokplus.app.feature.verify.ui.rejectReasonTag
import kotlin.test.assertTrue
import kotlin.test.assertIs
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import com.shikkhokplus.app.feature.verify.ui.purposeChoiceTag
import com.shikkhokplus.app.feature.verify.ui.TAG_REVIEW_PURPOSE_CHANGED
import com.shikkhokplus.app.feature.verify.ui.TAG_REVIEW_PURPOSE
import com.shikkhokplus.app.core.network.ExtraFeeRefDto
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.shikkhokplus.app.core.designsystem.ShikkhokTheme
import com.shikkhokplus.app.feature.verify.ui.PaymentReviewScreen
import com.shikkhokplus.app.feature.verify.ui.ReviewActions
import com.shikkhokplus.app.feature.verify.ui.SheetActions
import com.shikkhokplus.app.feature.verify.ui.TAG_REVIEW_APPROVE_OTHER
import com.shikkhokplus.app.feature.verify.ui.TAG_REVIEW_CHANGE
import com.shikkhokplus.app.feature.verify.ui.TAG_REVIEW_CHILD
import com.shikkhokplus.app.feature.verify.ui.TAG_REVIEW_OWED_TOGETHER
import com.shikkhokplus.app.feature.verify.ui.TAG_REVIEW_DECISION_NOTE
import com.shikkhokplus.app.feature.verify.ui.TAG_SHEET_CARRY
import com.shikkhokplus.app.feature.verify.ui.TAG_SHEET_CONFIRM
import com.shikkhokplus.app.feature.verify.ui.TAG_SHEET_LINE
import com.shikkhokplus.app.feature.verify.ui.TAG_VERIFY_APPROVE
import com.shikkhokplus.app.feature.verify.ui.TAG_VERIFY_REJECT
import com.shikkhokplus.app.feature.verify.ui.TAG_SHEET_TITLE
import com.shikkhokplus.app.core.network.DuplicatePaymentDto
import com.shikkhokplus.app.core.model.Money
import androidx.compose.ui.test.onNodeWithText
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNotNull

/** R2 to R4, rendered. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PaymentReviewScreenTest {

    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private fun card(status: String = "pending", note: String? = null) =
        assertNotNull(VerifyStateMapper.toCard(review(status = status, decisionNote = note)))

    private fun actions(log: MutableList<String>) =
        ReviewActions(
            onBack = {},
            onApprove = { log += "approve:$it" },
            onApproveOther = { log += "other" },
            onReject = { log += "reject:$it" },
            onChangeDecision = { log += "change" },
            onRetry = {},
            onChoosePurpose = { log += "purpose:$it" },
            sheet =
                SheetActions(
                    onType = {},
                    onDisposition = {},
                    onChild = {},
                    onNote = {},
                    onConfirm = { log += "confirm" },
                    onDismiss = {},
                ),
        )

    private fun render(
        state: ReviewUiState,
        sheet: ApprovalSheet? = null,
        log: MutableList<String>,
        result: DecisionResult? = null,
    ) {
        compose.setContent {
            ShikkhokTheme {
                PaymentReviewScreen(state = state, sheet = sheet, actions = actions(log), result = result)
            }
        }
    }

    @Test
    fun `a pending payment offers approve reject and a different amount`() {
        // v2: the decision is docked, so no scrolling; the filled button
        // carries the amount, and Reject opens the reject sheet, whose
        // "Reject payment" sends it.
        val log = mutableListOf<String>()
        render(ReviewUiState.Loaded(card()), log = log)

        compose.onNodeWithTag(TAG_VERIFY_APPROVE).assertTextContains("Approve ৳2,000").performClick()
        compose.onNodeWithTag(TAG_REVIEW_APPROVE_OTHER).performClick()
        compose.onNodeWithTag(TAG_VERIFY_REJECT).performClick()
        compose.onNodeWithTag(TAG_REJECT_SHEET_CONFIRM).performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(listOf("approve:", "other", "reject:"), log)
    }

    @Test
    fun `a quick reason adds its sentence to the rejection note`() {
        val log = mutableListOf<String>()
        render(ReviewUiState.Loaded(card()), log = log)

        compose.onNodeWithTag(TAG_VERIFY_REJECT).performClick()
        compose.onNodeWithTag(rejectReasonTag(1)).performSemanticsAction(SemanticsActions.OnClick)
        compose.onNodeWithTag(TAG_REJECT_SHEET_CONFIRM).performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(listOf("reject:Not in my statement."), log)
    }

    @Test
    fun `a short payment leads with approve part and its amount`() {
        val log = mutableListOf<String>()
        val short = assertNotNull(VerifyStateMapper.toCard(review(comparison = "short", total = "1500.00")))
        render(ReviewUiState.Loaded(short), log = log)

        compose.onNodeWithTag(TAG_VERIFY_APPROVE).assertTextContains("Approve part ৳1,500…").performClick()

        assertEquals(listOf("other"), log)
    }

    @Test
    fun `the checks come before the details`() {
        render(ReviewUiState.Loaded(card()), log = mutableListOf())

        val checks = compose.onNodeWithTag(TAG_REVIEW_CHECKS, useUnmergedTree = true).fetchSemanticsNode()
        val details = compose.onNodeWithText("Details", useUnmergedTree = true).fetchSemanticsNode()
        assertTrue(
            checks.positionInRoot.y < details.positionInRoot.y,
            "checks at ${checks.positionInRoot.y}, details at ${details.positionInRoot.y}",
        )
        compose.onNodeWithText("Matches the Oct 2026 fee").assertExists()
    }

    @Test
    fun `a decision that lands names the result and offers change decision`() {
        val decided = card("approved")
        render(
            ReviewUiState.Loaded(decided),
            log = mutableListOf(),
            result = DecisionResult(decided, Money.of("2000.00")),
        )

        compose.onNodeWithText("Approved ৳2,000 for Rafsan, Tasnim · Oct 2026").assertExists()
    }

    @Test
    fun `the detail lists each child with the month and what they owe, then the total owed`() {
        render(ReviewUiState.Loaded(card()), log = mutableListOf())

        compose.onNodeWithTag(TAG_REVIEW_CHILD + "_e-1").assertTextContains("Rafsan", substring = true)
        compose.onNodeWithTag(TAG_REVIEW_CHILD + "_e-1").assertTextContains("Oct", substring = true)
        compose.onNodeWithTag(TAG_REVIEW_CHILD + "_e-1").assertTextContains("৳1,000", substring = true)
        compose.onNodeWithTag(TAG_REVIEW_CHILD + "_e-2").assertTextContains("Tasnim", substring = true)
        compose.onNodeWithTag(TAG_REVIEW_OWED_TOGETHER).assertTextContains("৳2,000", substring = true)
    }

    @Test
    fun `a rejected payment shows the teacher's note and offers change decision`() {
        val log = mutableListOf<String>()
        render(ReviewUiState.Loaded(card("rejected", "Wrong number")), log = log)

        compose.onNodeWithTag(TAG_REVIEW_DECISION_NOTE).assertExists()
        compose.onNodeWithTag(TAG_VERIFY_APPROVE).assertDoesNotExist()
        // v2: "Change decision…" asks "Change this decision?" first; for a
        // rejection, "Approve instead…" re-opens it and opens the sheet.
        compose.onNodeWithTag(TAG_REVIEW_CHANGE).performClick()
        compose
            .onNodeWithTag(TAG_CONFIRM)
            .assertTextContains("Approve instead…")
            .performSemanticsAction(SemanticsActions.OnClick)
        assertEquals(listOf("change", "other"), log)
    }

    @Test
    fun `the sheet for an exact amount shows no carry or waive`() {
        val log = mutableListOf<String>()
        val loaded = ReviewUiState.Loaded(card())
        render(loaded, ApprovalSheet(loaded.card, "2000.00"), log)

        compose.onNodeWithTag(TAG_SHEET_LINE).assertExists()
        compose.onNodeWithTag(TAG_SHEET_CARRY).assertDoesNotExist()
        compose.onNodeWithTag(TAG_SHEET_CONFIRM).assertIsEnabled()
    }

    @Test
    fun `the sheet for a short amount holds approve until carry or waive is chosen`() {
        val log = mutableListOf<String>()
        val loaded = ReviewUiState.Loaded(card())
        render(loaded, ApprovalSheet(loaded.card, "1500.00"), log)

        compose.onNodeWithTag(TAG_SHEET_CARRY).assertExists()
        compose.onNodeWithTag(TAG_SHEET_CONFIRM).assertIsNotEnabled()
    }

    @Test
    fun `a short amount titles the sheet with both figures`() {
        // T4: "Approve ৳1,500 of ৳2,000".
        val loaded = ReviewUiState.Loaded(card())
        render(loaded, ApprovalSheet(loaded.card, "1500.00"), mutableListOf())

        compose.onNodeWithTag(TAG_SHEET_TITLE).assertTextContains("Approve ৳1,500 of ৳2,000")
    }

    @Test
    fun `an exact amount keeps the plain title`() {
        val loaded = ReviewUiState.Loaded(card())
        render(loaded, ApprovalSheet(loaded.card, "2000.00"), mutableListOf())

        compose.onNodeWithTag(TAG_SHEET_TITLE).assertTextContains("Approve payment")
    }

    @Test
    fun `a reused transaction ID makes reject the filled choice`() {
        // T4 "Error · duplicate": "Reject as duplicate" first, "Approve
        // anyway" as the deliberate one, so habit does not approve twice.
        val log = mutableListOf<String>()
        val duplicate = DuplicatePaymentDto("s-0", "Rafsan", "approved", Money.of("2000.00"), "2026-10-20T09:00:00Z")
        val card = assertNotNull(VerifyStateMapper.toCard(review().copy(duplicateOf = duplicate)))
        render(ReviewUiState.Loaded(card), log = log)

        // v2: the red "Reject as duplicate…" leads; "Approve anyway ৳2,000"
        // asks first, naming the earlier payment.
        compose.onNodeWithTag(TAG_VERIFY_REJECT).assertTextContains("Reject as duplicate…")
        compose.onNodeWithText("Approve anyway ৳2,000").performClick()
        assertEquals(emptyList<String>(), log)
        compose.onNodeWithTag(TAG_CONFIRM).performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(listOf("approve:"), log)
    }

    private val examFee = ExtraFeeRefDto("f-1", "Half-yearly exam", "exam", "2026-11-20")

    private fun loaded(purpose: PaymentPurposeView, status: String = "pending") =
        assertIs<ReviewUiState.Loaded>(VerifyStateMapper.afterDetail(review(status = status))).copy(purpose = purpose)

    @Test
    fun `payment for lists monthly and each fee, marks the family's choice and reports a new one`() {
        val log = mutableListOf<String>()
        render(loaded(PaymentPurposeView(applied = examFee, requested = examFee, options = listOf(examFee))), log = log)

        compose.onNodeWithTag(TAG_REVIEW_PURPOSE).performScrollTo().assertIsDisplayed()
        compose.onNodeWithTag(purposeChoiceTag("f-1")).assertIsSelected()
        compose.onNodeWithText("Family chose").assertIsDisplayed()
        compose.onNodeWithTag(TAG_REVIEW_PURPOSE_CHANGED).assertDoesNotExist()

        compose.onNodeWithTag(purposeChoiceTag("monthly")).performScrollTo().performClick()
        assertEquals(listOf("purpose:monthly"), log)
    }

    @Test
    fun `applying elsewhere than the family chose says so`() {
        render(
            loaded(PaymentPurposeView(applied = null, requested = examFee, options = listOf(examFee))),
            log = mutableListOf(),
        )

        compose.onNodeWithTag(TAG_REVIEW_PURPOSE_CHANGED).performScrollTo().assertIsDisplayed()
    }

    @Test
    fun `a decided payment states what it was applied to`() {
        render(
            loaded(PaymentPurposeView(applied = null, requested = examFee), status = "approved"),
            log = mutableListOf(),
        )

        compose
            .onNodeWithText("Applied to Monthly fee · they chose Half-yearly exam")
            .performScrollTo()
            .assertIsDisplayed()
        compose.onNodeWithTag(purposeChoiceTag("monthly")).assertDoesNotExist()
    }

    @Test
    fun `no fee in play draws no payment-for section`() {
        render(loaded(PaymentPurposeView()), log = mutableListOf())

        compose.onNodeWithTag(TAG_REVIEW_PURPOSE).assertDoesNotExist()
    }

}
