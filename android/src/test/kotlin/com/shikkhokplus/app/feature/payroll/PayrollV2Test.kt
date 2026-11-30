package com.shikkhokplus.app.feature.payroll

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import com.shikkhokplus.app.core.designsystem.ShikkhokTheme
import com.shikkhokplus.app.core.designsystem.TAG_CONFIRM
import com.shikkhokplus.app.core.model.Money
import com.shikkhokplus.app.core.network.AdjustmentBodyDto
import com.shikkhokplus.app.core.network.ErrorBody
import com.shikkhokplus.app.core.network.ErrorEnvelope
import com.shikkhokplus.app.core.network.SalaryAdjustmentDto
import com.shikkhokplus.app.core.network.SalaryLineDto
import com.shikkhokplus.app.core.network.SalaryPaymentBodyDto
import com.shikkhokplus.app.feature.auth.AuthResult
import com.shikkhokplus.app.feature.myexams.Loadable
import com.shikkhokplus.app.feature.payroll.ui.PayrollActions
import com.shikkhokplus.app.feature.payroll.ui.PayrollScreen
import com.shikkhokplus.app.feature.payroll.ui.TAG_PAYROLL_APPROVE_ALL
import com.shikkhokplus.app.feature.payroll.ui.TAG_PAYROLL_BULK
import com.shikkhokplus.app.feature.payroll.ui.TAG_PAYROLL_DRAW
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
import kotlin.test.assertTrue

/** The v2 payroll: draw, approve each or all with named verbs, bulk failures named. */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PayrollV2Test {

    @get:Rule
    val compose = createComposeRule()

    private val dispatcher = StandardTestDispatcher()

    @Before
    fun setUp() = Dispatchers.setMain(dispatcher)

    @After
    fun tearDown() = Dispatchers.resetMain()

    private fun line(id: String, name: String, status: String = "draft") =
        SalaryLineDto(
            lineId = id,
            staffId = "s-$id",
            staffName = name,
            centreName = "Alo Coaching",
            period = "2026-11",
            basis = "monthly",
            rate = Money.of("5000.00"),
            base = Money.of("5000.00"),
            adjustments = listOf(SalaryAdjustmentDto("a-$id", ADDITION, "Eid bonus", Money.of("500.00"))),
            owed = Money.of("5500.00"),
            paid = Money.of("0.00"),
            remaining = Money.of("5500.00"),
            status = status,
        )

    private class Fake(val lines: List<SalaryLineDto>, val refuse: Set<String> = emptySet()) : PayrollRepository {
        val approved = mutableListOf<String>()

        override suspend fun month(period: String): AuthResult<List<SalaryLineDto>> = AuthResult.Ok(lines)

        override suspend fun draw(period: String): AuthResult<List<SalaryLineDto>> = AuthResult.Ok(lines)

        override suspend fun adjust(lineId: String, body: AdjustmentBodyDto): AuthResult<SalaryLineDto> =
            AuthResult.Ok(lines.first { it.lineId == lineId })

        override suspend fun removeAdjustment(lineId: String, adjustmentId: String): AuthResult<SalaryLineDto> =
            AuthResult.Ok(lines.first { it.lineId == lineId })

        override suspend fun approve(lineId: String): AuthResult<SalaryLineDto> {
            if (lineId in refuse) {
                return AuthResult.Refused(ErrorEnvelope(ErrorBody("PAYROLL_LOCKED", true, "payroll.locked")))
            }
            approved += lineId
            return AuthResult.Ok(lines.first { it.lineId == lineId }.copy(status = "approved"))
        }

        override suspend fun pay(lineId: String, body: SalaryPaymentBodyDto): AuthResult<SalaryLineDto> =
            AuthResult.Ok(lines.first { it.lineId == lineId })

        override suspend fun myPay(): AuthResult<List<SalaryLineDto>> = AuthResult.Ok(emptyList())
    }

    @Test
    fun `approve all sends each draft once and names the one that failed`() = runTest(dispatcher) {
        val fake =
            Fake(
                listOf(line("l-1", "Karim"), line("l-2", "Salma"), line("l-3", "Rahim", status = "approved")),
                refuse = setOf("l-2"),
            )
        val model = PayrollViewModel(fake, month = "2026-11")
        model.load()
        advanceUntilIdle()

        model.approveAll()
        advanceUntilIdle()

        // Only the drafts are sent; the approved line is left alone.
        assertEquals(listOf("l-1"), fake.approved)
        val bulk = assertNotNull(model.state.value.bulk)
        assertEquals(1, bulk.approved)
        assertEquals(listOf(BulkFailure("Salma", "payroll.locked")), bulk.failed)
        val lines = assertIs<Loadable.Loaded<List<SalaryLineDto>>>(model.state.value.lines).value
        assertEquals(listOf("approved", "draft", "approved"), lines.map { it.status })

        model.dismissBulk()
        assertEquals(null, model.state.value.bulk)
    }

    @Test
    fun `approve all with nothing in draft sends nothing`() = runTest(dispatcher) {
        val fake = Fake(listOf(line("l-1", "Karim", status = "approved")))
        val model = PayrollViewModel(fake, month = "2026-11")
        model.load()
        advanceUntilIdle()

        model.approveAll()
        advanceUntilIdle()

        assertTrue(fake.approved.isEmpty())
        assertEquals(null, model.state.value.bulk)
    }

    @Test
    fun `approve all asks first with the count and month, then reports partial failures`() {
        var approvedAll = 0
        compose.setContent {
            ShikkhokTheme {
                PayrollScreen(
                    state =
                        PayrollUiState(
                            month = "2026-11",
                            lines = Loadable.Loaded(listOf(line("l-1", "Karim"), line("l-2", "Salma"))),
                            bulk = BulkApproval(1, listOf(BulkFailure("Salma", "error.unexpected"))),
                        ),
                    actions = PayrollActions(onApproveAll = { approvedAll++ }),
                )
            }
        }

        compose.onNodeWithTag(TAG_PAYROLL_BULK).assertExists()
        compose.onNodeWithText("1 approved, 1 failed.").assertExists()
        compose.onNodeWithText("Salma's salary was not approved", substring = true).assertExists()
        compose.onNodeWithTag(TAG_PAYROLL_APPROVE_ALL).assertTextContains("Approve all drafts (2)").performClick()
        compose.onNodeWithText("Approve 2 Nov 2026 salaries?").assertExists()
        compose.onNodeWithTag(TAG_CONFIRM).assertTextContains("Approve 2 salaries")
            .performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(1, approvedAll)
    }

    @Test
    fun `an empty month offers to draw it, and removing a bonus is confirmed`() {
        var drew = 0
        compose.setContent {
            ShikkhokTheme {
                PayrollScreen(
                    state = PayrollUiState(month = "2026-11", lines = Loadable.Loaded(emptyList())),
                    actions = PayrollActions(onDraw = { drew++ }),
                )
            }
        }

        compose.onNodeWithText("Nov 2026 salaries are not drawn yet").assertIsDisplayed()
        compose.onNodeWithTag(TAG_PAYROLL_DRAW).assertTextContains("Draw Nov 2026 payroll").performClick()
        compose.onNodeWithTag(TAG_CONFIRM).performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(1, drew)
    }

    @Test
    fun `removing a bonus names it and asks first`() {
        val removed = mutableListOf<Pair<String, String>>()
        compose.setContent {
            ShikkhokTheme {
                PayrollScreen(
                    state = PayrollUiState(month = "2026-11", lines = Loadable.Loaded(listOf(line("l-1", "Karim")))),
                    actions = PayrollActions(onRemoveAdjustment = { l, a -> removed += l to a }),
                )
            }
        }

        compose.onNodeWithText("Remove").performClick()
        compose.onNodeWithTag(TAG_CONFIRM).assertTextContains("Remove Eid bonus")
            .performSemanticsAction(SemanticsActions.OnClick)

        assertEquals(listOf("l-1" to "a-l-1"), removed)
    }
}
