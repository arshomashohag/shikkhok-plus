package com.shikkhokplus.app.feature.pay

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.assertIsSelected
import com.shikkhokplus.app.feature.pay.ui.payForFeeTag
import com.shikkhokplus.app.feature.pay.ui.TAG_PAY_FOR_MONTHLY
import com.shikkhokplus.app.core.network.ExtraFeeRefDto
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.ShikkhokTheme
import com.shikkhokplus.app.core.model.Money
import com.shikkhokplus.app.core.network.OwedChildDto
import com.shikkhokplus.app.core.network.OwedTogetherDto
import com.shikkhokplus.app.core.network.PaymentMethodDto
import com.shikkhokplus.app.core.network.PaymentSubmittedDto
import com.shikkhokplus.app.core.network.SubmittedClaimDto
import com.shikkhokplus.app.feature.pay.ui.PayActions
import com.shikkhokplus.app.feature.pay.ui.PayScreen
import com.shikkhokplus.app.feature.pay.ui.TAG_PAY_ACCOUNT
import com.shikkhokplus.app.feature.pay.ui.TAG_PAY_CASH
import com.shikkhokplus.app.feature.pay.ui.TAG_PAY_CHILD
import com.shikkhokplus.app.feature.pay.ui.TAG_PAY_ID
import com.shikkhokplus.app.feature.pay.ui.TAG_PAY_METHOD
import com.shikkhokplus.app.feature.pay.ui.TAG_PAY_OWED
import com.shikkhokplus.app.feature.pay.ui.TAG_PAY_SEND
import com.shikkhokplus.app.feature.pay.ui.TAG_PAY_SENT
import com.shikkhokplus.app.feature.pay.ui.TAG_PAY_CASH_TELL
import com.shikkhokplus.app.feature.pay.ui.TAG_PAY_CONTINUE
import com.shikkhokplus.app.feature.pay.ui.TAG_PAY_COPY
import com.shikkhokplus.app.feature.pay.ui.TAG_PAY_MISSING
import androidx.compose.runtime.getValue
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.performSemanticsAction
import com.shikkhokplus.app.core.designsystem.TAG_CONFIRM
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** The pay screens rendered: choosing, each form's send rule, and the sent page. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PayScreenTest {

    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val bkash = PaymentMethodDto("m-1", "mobile", "bKash", mobileNumber = "01712345678")
    private val bank = PaymentMethodDto("m-2", "bank", "Dutch-Bangla", accountNumber = "1051", branchName = "Mirpur")
    private val twin =
        PayBatch("b", "Physics", listOf(PaySeat("e-1", "Tanvir"), PaySeat("e-2", "Tania")))
    private val scope = PayScope(listOf(twin), twin, listOf("e-1", "e-2"), listOf(bkash, bank), "Rahima")

    private fun filling(choice: PayChoice, form: PayForm, sending: Boolean = false) =
        PayUiState.Filling(
            scope,
            choice,
            OwedTogetherDto(
                Money.of("2000.00"),
                listOf(
                    OwedChildDto("e-1", "Tanvir", Money.of("1000.00")),
                    OwedChildDto("e-2", "Tania", Money.of("1000.00")),
                ),
            ),
            form,
            sending = sending,
        )

    @Test
    fun `step 1 picks a way of paying and Continue opens it`() {
        // v2: a tap marks the way of paying; the docked Continue opens it
        // (previously a tap opened the form at once).
        val picked = mutableListOf<PayChoice>()
        var continued = 0
        compose.setContent {
            ShikkhokTheme {
                PayScreen(
                    PayUiState.Methods(scope, picked = PayChoice.Cash),
                    PayActions(onPick = { picked += it }, onContinue = { continued++ }),
                )
            }
        }

        compose.onAllNodesWithTag(TAG_PAY_METHOD)[1].performScrollTo().performClick()
        compose.onNodeWithTag(TAG_PAY_CASH).performScrollTo().assertIsSelected().performClick()
        compose.onNodeWithTag(TAG_PAY_CONTINUE).assertIsEnabled().performClick()

        assertEquals(listOf(PayChoice.Method(bank), PayChoice.Cash), picked)
        assertEquals(1, continued)
    }

    @Test
    fun `Continue waits for a way of paying and for what is owed, and says why`() {
        var state by mutableStateOf<PayUiState>(PayUiState.Methods(scope))
        compose.setContent { ShikkhokTheme { PayScreen(state, PayActions()) } }

        compose.onNodeWithTag(TAG_PAY_CONTINUE).assertIsNotEnabled()
        compose.onNodeWithText("Choose how you will pay to continue.").assertExists()

        state = PayUiState.Methods(scope, picked = PayChoice.Cash, owedLoading = true)
        compose.waitForIdle()
        compose.onNodeWithTag(TAG_PAY_CONTINUE).assertIsNotEnabled()
    }

    @Test
    fun `mobile money step 2 shows the number and amount with Copy, then I've sent`() {
        var sent = 0
        compose.setContent {
            ShikkhokTheme {
                PayScreen(
                    filling(PayChoice.Method(bkash), PayForm("2026-11-02", amount = "2000.00"))
                        .copy(step = PayStep.SEND),
                    PayActions(onSentMoney = { sent++ }),
                    todayIso = "2026-11-02",
                )
            }
        }

        assertEquals(2, compose.onAllNodesWithTag(TAG_PAY_COPY).fetchSemanticsNodes().size)
        compose.onNodeWithTag(TAG_PAY_ID).assertDoesNotExist()
        compose.onNodeWithTag(TAG_PAY_SEND).performClick()
        assertEquals(1, sent)
    }

    @Test
    fun `cash says to hand it over and keeps the way to tell the teacher`() {
        var told = 0
        var done = 0
        compose.setContent {
            ShikkhokTheme {
                PayScreen(
                    filling(PayChoice.Cash, PayForm("2026-11-02", amount = "2000.00")).copy(step = PayStep.CASH),
                    PayActions(onTellCash = { told++ }, onDone = { done++ }),
                    todayIso = "2026-11-02",
                )
            }
        }

        compose.onNodeWithTag(TAG_PAY_CASH_TELL).performScrollTo().performClick()
        compose.onNodeWithTag(TAG_PAY_SEND).performClick()
        assertEquals(1, told)
        assertEquals(1, done)
    }

    @Test
    fun `send for checking lists what is still missing`() {
        compose.setContent {
            ShikkhokTheme {
                PayScreen(
                    filling(PayChoice.Method(bkash), PayForm("2026-11-02")),
                    PayActions(),
                    todayIso = "2026-11-02",
                )
            }
        }

        compose.onNodeWithTag(TAG_PAY_SEND).assertIsNotEnabled()
        compose.onNodeWithTag(TAG_PAY_MISSING).assertExists()
        compose.onNodeWithText("• The transaction ID from the bKash SMS", substring = true).assertExists()
        compose.onNodeWithText("• The amount you sent", substring = true).assertExists()
    }

    @Test
    fun `leaving with typed input asks first`() {
        var closed = 0
        compose.setContent {
            ShikkhokTheme {
                PayScreen(PayUiState.Methods(scope), PayActions(onClose = { closed++ }), typed = true)
            }
        }

        compose.runOnUiThread { compose.activity.onBackPressedDispatcher.onBackPressed() }
        compose.waitForIdle()
        assertEquals(0, closed)
        // The sheet's window takes the semantics action, as PatternsTest does.
        compose.onNodeWithTag(TAG_CONFIRM).assertIsDisplayed().performSemanticsAction(SemanticsActions.OnClick)
        assertEquals(1, closed)
    }

    @Test
    fun `mobile form sends once it has an id and an amount`() {
        var sends = 0
        compose.setContent {
            ShikkhokTheme {
                PayScreen(
                    filling(
                        PayChoice.Method(bkash),
                        PayForm("2026-11-02", transactionId = "9KD7Q2XL1M", amount = "2000.00"),
                    ),
                    PayActions(onSend = { sends++ }),
                    todayIso = "2026-11-02",
                )
            }
        }

        compose.onNodeWithTag(TAG_PAY_SEND).assertIsEnabled().performClick()

        assertEquals(1, sends)
        compose.onNodeWithTag(TAG_PAY_ID).assertExists()
        compose.onNodeWithTag(TAG_PAY_OWED, useUnmergedTree = true).assertExists()
    }

    @Test
    fun `mobile form without an id cannot send, and a bank form asks for the account`() {
        compose.setContent {
            ShikkhokTheme {
                PayScreen(
                    filling(PayChoice.Method(bank), PayForm("2026-11-02", amount = "2000.00")),
                    PayActions(),
                    todayIso = "2026-11-02",
                )
            }
        }

        compose.onNodeWithTag(TAG_PAY_SEND).assertIsNotEnabled()
        compose.onNodeWithTag(TAG_PAY_ACCOUNT).assertExists()
    }

    @Test
    fun `send is disabled while sending`() {
        compose.setContent {
            ShikkhokTheme {
                PayScreen(
                    filling(PayChoice.Cash, PayForm("2026-11-02", amount = "500.00"), sending = true),
                    PayActions(),
                    todayIso = "2026-11-02",
                )
            }
        }

        compose.onNodeWithTag(TAG_PAY_SEND).assertIsNotEnabled()
    }

    @Test
    fun `the for field lets a guardian toggle each child`() {
        val toggled = mutableListOf<String>()
        compose.setContent {
            ShikkhokTheme {
                // v2: who the payment is for is asked on step 1.
                PayScreen(PayUiState.Methods(scope), PayActions(onToggleChild = { toggled += it }))
            }
        }

        compose.onAllNodesWithTag(TAG_PAY_CHILD)[1].performScrollTo().performClick()

        assertEquals(2, compose.onAllNodesWithTag(TAG_PAY_CHILD).fetchSemanticsNodes().size)
        assertEquals(listOf("e-2"), toggled)
    }

    @Test
    fun `the sent page shows the payment and that it is pending`() {
        val payment =
            PaymentSubmittedDto(
                "s-1",
                "pending",
                Money.of("1000.00"),
                "2026-11-02",
                listOf(SubmittedClaimDto("c-1", Money.of("1000.00"), "Tanvir", "e-1", "2026-11")),
            )
        compose.setContent {
            ShikkhokTheme {
                PayScreen(
                    PayUiState.Sent("Physics", "Rahima", PayChoice.Method(bkash), payment, "9KD7Q2XL1M"),
                    PayActions(),
                )
            }
        }

        compose.onNodeWithTag(TAG_PAY_SENT).assertExists()
    }

    @Test
    fun `a resend the teacher already approved says so rather than pending`() {
        // A replay returns the original submission with its stored
        // status; "Sent for checking" would be false for a payment the
        // teacher has already approved.
        val payment =
            PaymentSubmittedDto(
                "s-1",
                "approved",
                Money.of("1000.00"),
                "2026-11-02",
                listOf(SubmittedClaimDto("c-1", Money.of("1000.00"), "Tanvir", "e-1", "2026-11")),
            )
        compose.setContent {
            ShikkhokTheme {
                PayScreen(
                    PayUiState.Sent(
                        "Physics",
                        "Rahima",
                        PayChoice.Method(bkash),
                        payment,
                        "9KD7Q2XL1M",
                        SentOutcome.APPROVED,
                    ),
                    PayActions(),
                )
            }
        }

        val shown = { id: Int -> compose.onAllNodesWithText(compose.activity.getString(id)).fetchSemanticsNodes() }
        assertTrue(shown(R.string.pay_recorded_title).isNotEmpty(), "the decided title")
        assertTrue(shown(R.string.inbox_outcome_approved).isNotEmpty(), "the approved status")
        assertTrue(shown(R.string.pay_pending).isEmpty(), "nothing says pending")
    }

    @Test
    fun `the payment-for question lists monthly and each fee and reports the choice`() {
        val chosen = mutableListOf<String?>()
        val fee = ExtraFeeRefDto("f-1", "Half-yearly exam", "exam", "2026-11-20")
        compose.setContent {
            ShikkhokTheme {
                // v2: what the payment is for is asked on step 1.
                PayScreen(
                    PayUiState.Methods(scope, feeOptions = listOf(fee)),
                    PayActions(onChooseFee = { chosen += it }),
                )
            }
        }

        compose.onNodeWithText("What is this payment for?").performScrollTo().assertIsDisplayed()
        compose.onNodeWithTag(TAG_PAY_FOR_MONTHLY).performScrollTo().assertIsSelected()
        compose.onNodeWithTag(payForFeeTag("f-1")).performScrollTo().performClick()

        assertEquals(listOf<String?>("f-1"), chosen)
    }

    @Test
    fun `with no fee to choose the payment-for question is not asked`() {
        compose.setContent {
            ShikkhokTheme {
                PayScreen(PayUiState.Methods(scope), PayActions())
            }
        }

        compose.onNodeWithTag(TAG_PAY_FOR_MONTHLY).assertDoesNotExist()
    }

}
