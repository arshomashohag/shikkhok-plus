package com.shikkhokplus.app.feature.fees

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import com.shikkhokplus.app.core.designsystem.ShikkhokTheme
import com.shikkhokplus.app.core.model.Money
import com.shikkhokplus.app.core.network.ApiClient
import com.shikkhokplus.app.core.network.FeeCycleDto
import com.shikkhokplus.app.core.network.FeeHistoryDto
import com.shikkhokplus.app.core.network.PaymentReviewDto
import com.shikkhokplus.app.core.network.RecordPaymentBodyDto
import com.shikkhokplus.app.core.network.SeatExtraFeesDto
import com.shikkhokplus.app.feature.auth.AuthResult
import com.shikkhokplus.app.feature.fees.ui.RecordActions
import com.shikkhokplus.app.feature.fees.ui.RecordPaymentSheetView
import com.shikkhokplus.app.feature.fees.ui.SEAT_TAB_TAGS
import com.shikkhokplus.app.feature.fees.ui.SeatActions
import com.shikkhokplus.app.feature.fees.ui.SeatScreen
import com.shikkhokplus.app.feature.fees.ui.SeatTab
import com.shikkhokplus.app.feature.fees.ui.TAG_FEES_RECORD
import com.shikkhokplus.app.feature.fees.ui.TAG_FEES_TOTAL
import com.shikkhokplus.app.feature.fees.ui.TAG_RECORD_DATE
import com.shikkhokplus.app.feature.fees.ui.TAG_SEAT_CARRY_LINE
import com.shikkhokplus.app.feature.fees.ui.TAG_SEAT_OPEN_DUES
import com.shikkhokplus.app.feature.fees.ui.TAG_SEAT_YEAR
import com.shikkhokplus.app.feature.fees.ui.unpaidMonths
import com.shikkhokplus.app.feature.verify.ui.TAG_SHEET_WAIVE
import com.shikkhokplus.app.feature.verify.review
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
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The v2 seat: one screen with Fee history and Progress, the server's
 * header, a ledger under its years, and "Date received" on a record.
 */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SeatV2Test {

    @get:Rule
    val compose = createComposeRule()

    private val dispatcher = StandardTestDispatcher()

    @Before
    fun setUp() = Dispatchers.setMain(dispatcher)

    @After
    fun tearDown() = Dispatchers.resetMain()

    private fun row(period: String, status: String, outstanding: String = "0.00") =
        FeeCycleRow(
            period = period,
            periodLabel = period,
            dueDateLabel = "$period-10",
            charged = Money.of("1200.00"),
            outstanding = Money.of(outstanding),
            statusLabel = "fees.status.$status",
            isSettled = status == "paid" || status == "waived",
        )

    private val ledger =
        FeeUiState.Loaded(
            rows =
                listOf(
                    row("2027-01", "unpaid", "1200.00"),
                    row("2026-12", "partly_paid", "400.00"),
                    row("2026-11", "waived"),
                    row("2026-10", "paid"),
                ),
            totalOutstanding = Money.of("1600.00"),
        )

    @Test
    fun `the unpaid months follow the server's statuses and always carry the year`() {
        assertEquals("Dec 2026–Jan 2027", unpaidMonths(ledger))
        assertEquals(
            "Nov–Dec 2026",
            unpaidMonths(FeeUiState.Loaded(listOf(row("2026-12", "unpaid"), row("2026-11", "unpaid")), Money.ZERO)),
        )
        assertEquals("Oct 2026", unpaidMonths(FeeUiState.Loaded(listOf(row("2026-10", "unpaid")), Money.ZERO)))
        assertNull(unpaidMonths(FeeUiState.Loaded(listOf(row("2026-10", "waived")), Money.ZERO)))
    }

    @Test
    fun `the seat shows what is owed, its years, and kept-owed and waived lines`() {
        val tabs = mutableListOf<SeatTab>()
        var recorded = 0
        var dues = 0
        compose.setContent {
            ShikkhokTheme {
                SeatScreen(
                    fees = ledger,
                    tab = SeatTab.FEES,
                    name = "Rafsan",
                    batch = "Physics A",
                    actions =
                        SeatActions(
                            onBack = {},
                            onTab = { tabs += it },
                            onRetry = {},
                            onRecordPayment = { recorded++ },
                            onOpenDues = { dues++ },
                        ),
                )
            }
        }

        compose.onNodeWithTag(TAG_FEES_TOTAL, useUnmergedTree = true).assertTextContains("৳1,600")
        compose.onNodeWithText("Unpaid: Dec 2026–Jan 2027").assertExists()
        assertEquals(2, compose.onAllNodesWithTag(TAG_SEAT_YEAR).fetchSemanticsNodes().size)
        compose.onNodeWithText("Rest kept owed: ৳400 stays on this month.", useUnmergedTree = true).assertExists()
        compose.onNodeWithText("Waived: nothing more is owed for this month.", useUnmergedTree = true).assertExists()
        val carried = compose.onAllNodesWithTag(TAG_SEAT_CARRY_LINE, useUnmergedTree = true)
        assertEquals(2, carried.fetchSemanticsNodes().size)

        compose.onNodeWithTag(TAG_FEES_RECORD).assertIsDisplayed().performClick()
        compose.onNodeWithTag(SEAT_TAB_TAGS[1]).performClick()
        compose.onNodeWithTag(TAG_SEAT_OPEN_DUES).performClick()

        assertEquals(1, recorded)
        assertEquals(listOf(SeatTab.PROGRESS), tabs)
        assertEquals(1, dues)
    }

    @Test
    fun `the progress tab shows the progress content under the same header`() {
        compose.setContent {
            ShikkhokTheme {
                SeatScreen(
                    fees = ledger,
                    tab = SeatTab.PROGRESS,
                    actions = SeatActions(onBack = {}, onTab = {}, onRetry = {}, onRecordPayment = null),
                    progress = { androidx.compose.material3.Text("progress here") },
                )
            }
        }

        compose.onNodeWithText("progress here").assertExists()
        compose.onNodeWithTag(TAG_FEES_TOTAL, useUnmergedTree = true).assertExists()
        assertTrue(compose.onAllNodesWithTag(TAG_SEAT_YEAR).fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithTag(TAG_FEES_RECORD).fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun `a short record offers the waive choice worded from the rule, with the months`() {
        val dates = mutableListOf<String>()
        val sheet = RecordSheet.open(Money.of("1600.00"), "k-1").copy(typed = "1000")
        compose.setContent {
            ShikkhokTheme {
                RecordPaymentSheetView(
                    sheet = sheet,
                    months = "Dec 2026–Jan 2027",
                    today = "2026-11-30",
                    actions =
                        RecordActions(
                            onType = {},
                            onChannel = {},
                            onReference = {},
                            onNote = {},
                            onDisposition = {},
                            onConfirm = {},
                            onDismiss = {},
                            onDate = { dates += it },
                        ),
                )
            }
        }

        compose
            .onNodeWithTag(TAG_SHEET_WAIVE)
            .assertTextContains("Waive the shortfall in every unpaid month (Dec 2026–Jan 2027)", substring = true)
        compose.onNodeWithTag(TAG_RECORD_DATE).assertTextContains("30 Nov 2026")
    }

    @Test
    fun `a record sends the day received only when it is not today`() {
        val today = RecordSheet.open(Money.of("1200.00"), "k-1")
        assertNull(assertNotNull(today.body()).paidOn)
        val earlier = today.copy(paidOn = "2026-11-20")
        assertEquals("2026-11-20", assertNotNull(earlier.body()).paidOn)

        val json = ApiClient.json
        assertFalse("paid_on" in json.encodeToString(RecordPaymentBodyDto.serializer(), assertNotNull(today.body())))
        assertTrue(
            "\"paid_on\":\"2026-11-20\"" in
                json.encodeToString(RecordPaymentBodyDto.serializer(), assertNotNull(earlier.body())),
        )
    }

    private class Reads : FeesRepository {
        private val history =
            FeeHistoryDto(
                cycles =
                    listOf(
                        FeeCycleDto("2026-11", "2026-11-10", Money.of("1200.00"), Money.of("1200.00"), "unpaid"),
                    ),
                totalOutstanding = Money.of("1200.00"),
            )

        override suspend fun myFees(enrollmentId: String): AuthResult<FeeHistoryDto> = AuthResult.Ok(history)

        override suspend fun childFees(enrollmentId: String): AuthResult<FeeHistoryDto> = AuthResult.Ok(history)

        override suspend fun enrollmentFees(enrollmentId: String): AuthResult<FeeHistoryDto> = AuthResult.Ok(history)

        override suspend fun seatExtraFees(enrollmentId: String): AuthResult<SeatExtraFeesDto> =
            AuthResult.Ok(SeatExtraFeesDto())
    }

    private class Writes : RecordPaymentRepository {
        val sent = mutableListOf<RecordPaymentBodyDto>()

        override suspend fun recordPayment(
            enrollmentId: String,
            body: RecordPaymentBodyDto,
        ): AuthResult<PaymentReviewDto> {
            sent += body
            return AuthResult.Ok(review(status = "approved"))
        }
    }

    @Test
    fun `the date picked is kept on the sheet and sent with the record`() = runTest(dispatcher) {
        val writes = Writes()
        val model = FeesViewModel(Reads(), writes) { "k-1" }
        model.load("e-1", FeeReader.TEACHER)
        advanceUntilIdle()
        model.openRecord()

        model.chooseRecordDate("2026-11-30", today = "2026-11-30")
        assertNull(model.sheet.value?.paidOn)
        model.chooseRecordDate("2026-11-20", today = "2026-11-30")
        assertEquals("2026-11-20", model.sheet.value?.paidOn)

        model.confirmRecord()
        advanceUntilIdle()

        assertEquals("2026-11-20", writes.sent.single().paidOn)
        assertTrue(model.recorded.value)
    }

    @Test
    fun `the record payment button also works from the semantics tree`() {
        var recorded = 0
        compose.setContent {
            ShikkhokTheme {
                SeatScreen(
                    fees = FeeUiState.Empty,
                    tab = SeatTab.FEES,
                    actions = SeatActions(onBack = {}, onTab = {}, onRetry = {}, onRecordPayment = { recorded++ }),
                )
            }
        }
        compose.onNodeWithTag(TAG_FEES_RECORD).performSemanticsAction(SemanticsActions.OnClick)
        assertEquals(1, recorded)
    }
}
