package com.shikkhokplus.app.feature.pay

import com.shikkhokplus.app.core.model.Money
import com.shikkhokplus.app.core.network.ExtraFeeRefDto
import com.shikkhokplus.app.core.network.FamilyPaymentMethodsDto
import com.shikkhokplus.app.core.network.OwedChildDto
import com.shikkhokplus.app.core.network.OwedTogetherDto
import com.shikkhokplus.app.core.network.PaymentMethodDto
import com.shikkhokplus.app.core.network.PaymentSubmitDto
import com.shikkhokplus.app.core.network.PaymentSubmittedDto
import com.shikkhokplus.app.core.network.StudentBatchDto
import com.shikkhokplus.app.feature.auth.AuthResult
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The pay flow's three steps [v2]: choose how (with what is owed read
 * first), send the money, tell the teacher; and what still stops
 * "Send for checking".
 */
@OptIn(ExperimentalCoroutinesApi::class)
class PayStepsTest {
    private val dispatcher = StandardTestDispatcher()

    @BeforeTest
    fun setUp() = Dispatchers.setMain(dispatcher)

    @AfterTest
    fun tearDown() = Dispatchers.resetMain()

    private val bkash = PaymentMethodDto("m-1", "mobile", "bKash", mobileNumber = "01712345678")
    private val bank = PaymentMethodDto("m-2", "bank", "Dutch-Bangla", accountNumber = "1051", branchName = "Mirpur")
    private val examFee = ExtraFeeRefDto("f-1", "Half-yearly exam", "exam", "2026-11-20")

    private fun owed(total: String, options: List<ExtraFeeRefDto> = emptyList()) =
        OwedTogetherDto(Money.of(total), listOf(OwedChildDto("e-1", "Tanvir", Money.of(total))), options)

    private class Fake(
        var owed: AuthResult<OwedTogetherDto>,
        var owedForFee: AuthResult<OwedTogetherDto>? = null,
    ) : PayRepository {
        val owedReads = mutableListOf<List<String>>()

        override suspend fun seats() = AuthResult.Ok(listOf(StudentBatchDto("e-1", "Physics", "Najma")))

        override suspend fun methods(enrollmentId: String) =
            AuthResult.Ok(
                FamilyPaymentMethodsDto(
                    listOf(
                        PaymentMethodDto("m-1", "mobile", "bKash", mobileNumber = "01712345678"),
                        PaymentMethodDto("m-2", "bank", "Dutch-Bangla", accountNumber = "1051", branchName = "Mirpur"),
                    ),
                    listOf("bKash"),
                    "Rahima",
                ),
            )

        override suspend fun owed(enrollmentIds: List<String>, extraFeeId: String?): AuthResult<OwedTogetherDto> {
            owedReads += enrollmentIds
            return if (extraFeeId != null) owedForFee ?: owed else owed
        }

        override suspend fun submit(payment: PaymentSubmitDto): AuthResult<PaymentSubmittedDto> {
            return AuthResult.TransportFailure
        }
    }

    private fun fake(owed: AuthResult<OwedTogetherDto> = AuthResult.Ok(owed("1000.00"))) = Fake(owed)

    private fun withFeeOptions() =
        Fake(AuthResult.Ok(owed("1000.00", listOf(examFee))), AuthResult.Ok(owed("300.00")))

    private fun model(fake: Fake) = PayViewModel(fake, today = { "2026-11-02" })

    private suspend fun TestScope.filling(
        model: PayViewModel,
        choice: PayChoice = PayChoice.Method(bkash),
    ): PayUiState.Filling {
        model.load()
        advanceUntilIdle()
        model.choose(choice)
        advanceUntilIdle()
        return assertIs(model.state.value)
    }

    // ------------------------------------------------------------------
    // The three steps [v2]: choose, send the money, tell the teacher.
    // ------------------------------------------------------------------

    @Test
    fun `step 1 reads what is owed before a way of paying is opened`() = runTest(dispatcher) {
        val fake = fake()
        val model = model(fake)

        model.load()
        advanceUntilIdle()

        val methods = assertIs<PayUiState.Methods>(model.state.value)
        assertEquals(Money.of("1000.00"), methods.owed?.owedTogether)
        assertEquals(false, methods.owedLoading)
        assertEquals(listOf(listOf("e-1")), fake.owedReads)
    }

    @Test
    fun `a failed owed read on step 1 says so and still lets the payer continue`() = runTest(dispatcher) {
        val model = model(fake(owed = AuthResult.TransportFailure))

        model.load()
        advanceUntilIdle()
        model.pick(PayChoice.Cash)
        model.proceed()

        val methods = (model.state.value as? PayUiState.Methods)
        assertNull(methods, "Continue opened the way of paying")
        assertEquals("", assertIs<PayUiState.Filling>(model.state.value).form.amount)
    }

    @Test
    fun `pick marks a way of paying and Continue opens it on its first step`() = runTest(dispatcher) {
        val model = model(fake())
        model.load()
        advanceUntilIdle()

        model.proceed()
        assertIs<PayUiState.Methods>(model.state.value, "nothing picked, nothing opened")

        model.pick(PayChoice.Method(bkash))
        assertEquals(PayChoice.Method(bkash), assertIs<PayUiState.Methods>(model.state.value).picked)
        model.proceed()
        val send = assertIs<PayUiState.Filling>(model.state.value)
        assertEquals(PayStep.SEND, send.step, "mobile money sends first")
        assertEquals("1000.00", send.form.amount)

        model.sentMoney()
        assertEquals(PayStep.TELL, assertIs<PayUiState.Filling>(model.state.value).step)
        model.back()
        assertEquals(PayStep.SEND, assertIs<PayUiState.Filling>(model.state.value).step)
    }

    @Test
    fun `a bank opens on its details and form together, cash on hand it over`() = runTest(dispatcher) {
        val bankModel = model(fake())
        filling(bankModel, PayChoice.Method(bank)).let { assertEquals(PayStep.TELL, it.step) }

        val cashModel = model(fake())
        val cash = filling(cashModel, PayChoice.Cash)
        assertEquals(PayStep.CASH, cash.step)
        cashModel.sentMoney()
        assertEquals(PayStep.CASH, assertIs<PayUiState.Filling>(cashModel.state.value).step, "no send step for cash")
        cashModel.tellCash()
        assertEquals(PayStep.TELL, assertIs<PayUiState.Filling>(cashModel.state.value).step)
        cashModel.back()
        assertEquals(PayStep.CASH, assertIs<PayUiState.Filling>(cashModel.state.value).step)
    }

    @Test
    fun `going back to step 1 keeps what was typed and the way of paying`() = runTest(dispatcher) {
        val model = model(fake())
        val form = filling(model, PayChoice.Method(bank))
        model.type(form.form.copy(fromAccount = "Last 4: 7781"))
        assertTrue(model.hasTyped())

        model.back()
        val methods = assertIs<PayUiState.Methods>(model.state.value)
        assertEquals(PayChoice.Method(bank), methods.picked)
        assertTrue(model.hasTyped(), "the draft is kept, so leaving still asks first")

        model.proceed()
        assertEquals("Last 4: 7781", assertIs<PayUiState.Filling>(model.state.value).form.fromAccount)
    }

    @Test
    fun `the amount the form filled in is not typed input`() = runTest(dispatcher) {
        val model = model(fake())
        val form = filling(model, PayChoice.Cash)

        assertEquals("1000.00", form.form.amount)
        assertEquals(false, model.hasTyped())
        model.type(form.form.copy(amount = "700"))
        assertTrue(model.hasTyped())
    }

    @Test
    fun `step 1 lets a guardian choose the children and the fee before choosing how`() = runTest(dispatcher) {
        val fake = withFeeOptions()
        val model = model(fake)
        model.load()
        advanceUntilIdle()

        assertEquals(listOf(examFee), assertIs<PayUiState.Methods>(model.state.value).feeOptions)
        model.chooseFee("f-1")
        advanceUntilIdle()
        val methods = assertIs<PayUiState.Methods>(model.state.value)
        assertEquals("f-1", methods.forFee)
        assertEquals(Money.of("300.00"), methods.owed?.owedTogether)

        model.pick(PayChoice.Cash)
        model.proceed()
        val filling = assertIs<PayUiState.Filling>(model.state.value)
        assertEquals("f-1", filling.forFee)
        assertEquals("300.00", filling.form.amount)
    }

    @Test
    fun `send for checking names what is missing`() {
        val scope =
            PayScope(
                listOf(PayBatch("b", "Physics", listOf(PaySeat("e-1", null)))),
                PayBatch("b", "Physics", listOf(PaySeat("e-1", null))),
                listOf("e-1"),
                listOf(bkash, bank),
                "Rahima",
            )
        val mobile = PayUiState.Filling(scope, PayChoice.Method(bkash), null, PayForm("2026-11-02"))
        val bankForm = PayUiState.Filling(scope, PayChoice.Method(bank), null, PayForm("", amount = "500"))
        val cash =
            PayUiState.Filling(
                scope.copy(selected = emptyList()),
                PayChoice.Cash,
                null,
                PayForm("2026-11-02", amount = "500"),
            )

        assertEquals(listOf(Missing.TRANSACTION_ID, Missing.AMOUNT), PayMapper.missing(mobile))
        assertEquals(listOf(Missing.FROM_ACCOUNT, Missing.PAID_ON), PayMapper.missing(bankForm))
        assertEquals(listOf(Missing.SEATS), PayMapper.missing(cash))
        val complete = mobile.copy(form = mobile.form.copy(transactionId = "9KD7Q2XL1M", amount = "1"))
        assertTrue(PayMapper.missing(complete).isEmpty())
    }

    @Test
    fun `the figure a step names is typed first, then the server's, never a sum`() {
        assertEquals(Money.of("700.00"), PayMapper.shownAmount("700", Money.of("1000.00")))
        assertEquals(Money.of("1000.00"), PayMapper.shownAmount("", Money.of("1000.00")))
        assertEquals(Money.of("1000.00"), PayMapper.shownAmount("0", Money.of("1000.00")))
        assertNull(PayMapper.shownAmount("", Money.of("0.00")))
        assertEquals("1200", PayMapper.copyText(Money.of("1200.00")))
        assertEquals("1200.50", PayMapper.copyText(Money.of("1200.50")))
    }
}
