package com.shikkhokplus.app.feature.verify

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performSemanticsAction
import com.shikkhokplus.app.core.designsystem.ShikkhokTheme
import com.shikkhokplus.app.core.model.Money
import com.shikkhokplus.app.core.network.DuplicatePaymentDto
import com.shikkhokplus.app.core.network.ErrorBody
import com.shikkhokplus.app.core.network.ErrorEnvelope
import com.shikkhokplus.app.core.network.PaymentApprovalBodyDto
import com.shikkhokplus.app.core.network.PaymentReviewDto
import com.shikkhokplus.app.core.network.RecentDecisionDto
import com.shikkhokplus.app.core.network.VerificationQueueDto
import com.shikkhokplus.app.feature.auth.AuthResult
import com.shikkhokplus.app.feature.verify.ui.QueueDecisions
import com.shikkhokplus.app.feature.verify.ui.TAG_VERIFY_CARD
import com.shikkhokplus.app.feature.verify.ui.TAG_VERIFY_CARD_APPROVE
import com.shikkhokplus.app.feature.verify.ui.TAG_VERIFY_CARD_STALE_REASON
import com.shikkhokplus.app.feature.verify.ui.TAG_VERIFY_STALE
import com.shikkhokplus.app.feature.verify.ui.VerifyScreen
import com.shikkhokplus.app.feature.verify.ui.coveredMonths
import com.shikkhokplus.app.feature.verify.ui.rejectionNote
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/**
 * The v2 verify flow: the filled button follows the server's flags, a
 * stale queue keeps its cards but not its Approve, and every decision
 * that lands leaves a result for the toast.
 */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class VerifyV2Test {

    @get:Rule
    val compose = createComposeRule()

    private val dispatcher = StandardTestDispatcher()

    @Before
    fun setUp() = Dispatchers.setMain(dispatcher)

    @After
    fun tearDown() = Dispatchers.resetMain()

    private val earlier = DuplicatePaymentDto("s-0", "Rafsan", "approved", Money.of("2000.00"), "2026-10-12T09:00:00Z")

    private fun card(dto: PaymentReviewDto = review()) = assertNotNull(VerifyStateMapper.toCard(dto))

    @Test
    fun `the filled button follows the server's comparison and duplicate flags`() {
        assertEquals(PrimaryAction.APPROVE, card().primaryAction)
        assertEquals(PrimaryAction.APPROVE_PART, card(review(comparison = "short")).primaryAction)
        assertEquals(PrimaryAction.APPROVE_OVER, card(review(comparison = "over")).primaryAction)
        // A reused TrxID leads with rejecting, whatever the amount says.
        assertEquals(PrimaryAction.REJECT_DUPLICATE, card(review().copy(duplicateOf = earlier)).primaryAction)
    }

    @Test
    fun `the months a payment covers carry their years, once each, oldest first`() {
        val children =
            listOf(
                reviewChild("e-1", "Rafsan").copy(period = "2026-11"),
                reviewChild("e-2", "Tasnim").copy(period = "2026-10"),
                reviewChild("e-3", "Nabil").copy(period = "2026-11"),
            )
        val payment = card(review(children = children))

        assertEquals(listOf("2026-10", "2026-11"), payment.periods)
        assertEquals("Oct 2026, Nov 2026", coveredMonths(payment))
    }

    @Test
    fun `a rejection note joins the chosen reasons and the typed words within the limit`() {
        assertEquals("", rejectionNote(emptyList(), "  "))
        assertEquals("Not in my statement. Sent twice", rejectionNote(listOf("Not in my statement."), " Sent twice "))
        assertEquals(REVIEW_NOTE_MAX, rejectionNote(listOf("x".repeat(REVIEW_NOTE_MAX)), "more").length)
    }

    private class Queue(var answer: AuthResult<VerificationQueueDto>) : VerifyRepository {
        override suspend fun queue(): AuthResult<VerificationQueueDto> = answer
    }

    private class Decisions(var detail: PaymentReviewDto = review()) : PaymentReviewRepository {
        val sent = mutableListOf<String>()

        override suspend fun detail(submissionId: String, purpose: String?, extraFeeId: String?) =
            AuthResult.Ok(detail)

        override suspend fun approve(submissionId: String, body: PaymentApprovalBodyDto): AuthResult<PaymentReviewDto> {
            sent += "approve:${body.receivedAmount}"
            return AuthResult.Ok(detail.copy(status = "approved"))
        }

        override suspend fun reject(
            submissionId: String,
            note: String?,
            correcting: Boolean,
        ): AuthResult<PaymentReviewDto> {
            sent += "reject:$note:$correcting"
            return AuthResult.Ok(detail.copy(status = "rejected", decisionNote = note))
        }
    }

    private val offline = AuthResult.TransportFailure

    @Test
    fun `a refresh that fails keeps the cards, marks them stale and holds approve back`() = runTest(dispatcher) {
        val queue = Queue(AuthResult.Ok(VerificationQueueDto(pending = listOf(review()))))
        val decisions = Decisions()
        val model = VerifyViewModel(queue, decisions)
        model.load()
        advanceUntilIdle()

        queue.answer = offline
        model.refresh()
        advanceUntilIdle()

        val stale = assertIs<VerifyUiState.Waiting>(model.state.value)
        assertEquals(VerifyStateMapper.OFFLINE_KEY, stale.staleKey)
        assertEquals("s-1", stale.pending.single().submissionId)

        model.approveAsReported(stale.pending.single())
        advanceUntilIdle()
        assertEquals(emptyList<String>(), decisions.sent)

        // A refresh that lands makes it fresh again.
        queue.answer = AuthResult.Ok(VerificationQueueDto(pending = listOf(review())))
        model.refresh()
        advanceUntilIdle()
        assertNull(assertIs<VerifyUiState.Waiting>(model.state.value).staleKey)
    }

    @Test
    fun `a first load that fails is a failure, not a stale queue`() = runTest(dispatcher) {
        val model = VerifyViewModel(Queue(offline))
        model.load()
        advanceUntilIdle()

        assertIs<VerifyUiState.Failed>(model.state.value)
    }

    @Test
    fun `an inline approval leaves its result for the toast until it is shown`() = runTest(dispatcher) {
        val queue = Queue(AuthResult.Ok(VerificationQueueDto(pending = listOf(review()))))
        val model = VerifyViewModel(queue, Decisions())
        model.load()
        advanceUntilIdle()
        val pending = assertIs<VerifyUiState.Waiting>(model.state.value).pending.single()

        queue.answer = AuthResult.Ok(VerificationQueueDto())
        model.approveAsReported(pending)
        advanceUntilIdle()

        val result = assertNotNull(model.result.value)
        assertEquals(ReviewStatus.APPROVED, result.card.status)
        assertEquals(Money.of("2000.00"), result.approved)

        model.acknowledgeResult()
        assertNull(model.result.value)
    }

    @Test
    fun `a refused inline approval leaves no result`() = runTest(dispatcher) {
        val refusing =
            object : PaymentReviewRepository by Decisions() {
                override suspend fun approve(
                    submissionId: String,
                    body: PaymentApprovalBodyDto,
                ): AuthResult<PaymentReviewDto> =
                    AuthResult.Refused(ErrorEnvelope(ErrorBody("PAYMENT_ALREADY_DECIDED", false, "verify.decided")))
            }
        val model = VerifyViewModel(Queue(AuthResult.Ok(VerificationQueueDto(pending = listOf(review())))), refusing)
        model.load()
        advanceUntilIdle()

        model.approveAsReported(assertIs<VerifyUiState.Waiting>(model.state.value).pending.single())
        advanceUntilIdle()

        assertNull(model.result.value)
        assertEquals("verify.decided", model.decisionError.value)
    }

    @Test
    fun `a review decision leaves its result, with the amount only for an approval`() = runTest(dispatcher) {
        val decisions = Decisions()
        val model = PaymentReviewViewModel(decisions)
        model.load("s-1")
        advanceUntilIdle()

        model.reject("TrxID already used.")
        advanceUntilIdle()
        val rejected = assertNotNull(model.result.value)
        assertEquals(ReviewStatus.REJECTED, rejected.card.status)
        assertNull(rejected.approved)
        model.acknowledgeResult()

        // Changing it is the server's `correcting`, then approving as reported.
        decisions.detail = review(status = "rejected")
        model.retry()
        advanceUntilIdle()
        model.changeDecision()
        model.approve()
        advanceUntilIdle()

        assertEquals(listOf("reject:TrxID already used.:false", "approve:2000.00"), decisions.sent)
        assertEquals(Money.of("2000.00"), assertNotNull(model.result.value).approved)
    }

    private fun showQueue(state: VerifyUiState, decisions: QueueDecisions, onOpen: (String) -> Unit = {}) {
        compose.setContent {
            ShikkhokTheme {
                VerifyScreen(
                    state = state,
                    onBack = null,
                    onOpen = onOpen,
                    onRetry = {},
                    decisions = decisions,
                )
            }
        }
    }

    @Test
    fun `a stale queue says why and keeps approve off`() {
        showQueue(
            VerifyUiState.Waiting(listOf(card()), emptyList(), staleKey = VerifyStateMapper.OFFLINE_KEY),
            QueueDecisions(onApprove = {}),
        )

        compose.onNodeWithTag(TAG_VERIFY_STALE).assertExists()
        compose.onNodeWithTag(TAG_VERIFY_CARD_APPROVE).assertTextContains("Approve ৳2,000").assertIsNotEnabled()
        compose.onNodeWithTag(TAG_VERIFY_CARD_STALE_REASON, useUnmergedTree = true).assertExists()
    }

    @Test
    fun `a reused TrxID or an over payment has no Approve on the list, and its row opens it`() {
        val opened = mutableListOf<String>()
        showQueue(
            VerifyUiState.Waiting(
                listOf(
                    card(review().copy(duplicateOf = earlier)),
                    card(review(comparison = "over", difference = "300.00", id = "s-2")),
                ),
                emptyList(),
            ),
            QueueDecisions(onApprove = {}),
            onOpen = { opened += it },
        )

        compose.onAllNodesWithTag(TAG_VERIFY_CARD_APPROVE).assertCountEquals(0)
        // The reused TrxID is the row's exception line; the over payment says by how much.
        compose.onNodeWithText("TrxID used before · 12 Oct 2026", useUnmergedTree = true).assertExists()
        compose.onNodeWithText("৳300 over", useUnmergedTree = true).assertExists()
        compose.onAllNodesWithTag(TAG_VERIFY_CARD)[1].performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(listOf("s-2"), opened)
    }

    @Test
    fun `a decision from today opens its payment, where it can be changed`() {
        val opened = mutableListOf<String>()
        val recent =
            RecentDecisionDto("s-9", "Nabil", "Physics A", "approved", Money.of("1200.00"), "2026-11-30T08:00:00Z")
        showQueue(
            assertIs<VerifyUiState.AllCaughtUp>(
                VerifyStateMapper.afterLoad(VerificationQueueDto(decidedRecently = listOf(recent))),
            ),
            QueueDecisions(),
            onOpen = { opened += it },
        )

        compose.onNodeWithText("Decided today", substring = true).assertExists()
        compose.onNodeWithText("Nabil").performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(listOf("s-9"), opened)
    }
}
