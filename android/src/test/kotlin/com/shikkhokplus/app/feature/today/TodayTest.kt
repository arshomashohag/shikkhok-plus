package com.shikkhokplus.app.feature.today

import androidx.activity.ComponentActivity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.shikkhokplus.app.core.designsystem.ShikkhokTheme
import com.shikkhokplus.app.core.model.Money
import com.shikkhokplus.app.core.network.OutstandingDto
import com.shikkhokplus.app.core.network.TodayClassDto
import com.shikkhokplus.app.core.network.TodayDto
import com.shikkhokplus.app.feature.today.ui.TAG_TODAY_FIRST_RUN
import com.shikkhokplus.app.feature.today.ui.TAG_TODAY_MARKS
import com.shikkhokplus.app.feature.today.ui.TAG_TODAY_OWED
import com.shikkhokplus.app.feature.today.ui.TAG_TODAY_RECORD
import com.shikkhokplus.app.feature.today.ui.TAG_TODAY_VERIFY_ROW
import com.shikkhokplus.app.feature.verify.review
import com.shikkhokplus.app.navigation.Destination
import com.shikkhokplus.app.feature.today.ui.TodayScreen
import com.shikkhokplus.app.feature.today.ui.TAG_TODAY_FIRST_RUN_OUTSTANDING
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/**
 * T1, the teacher's day, rendered: what the screen offers.
 *
 * Every figure and every "next" arrives from the server; these pin
 * that the client shows them and decides nothing.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class TodayTest {

    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private fun lesson(
        id: String,
        start: String,
        next: Boolean = false,
        topic: String? = null,
        exam: String? = null,
        status: String = "scheduled",
    ) = TodayClassDto(
        sessionId = id,
        batchId = "b-1",
        batchName = "Batch A",
        subjectName = "Physics",
        startTime = start,
        status = status,
        topic = topic,
        topicLogged = topic != null,
        attendanceVersion = 0,
        topicVersion = 0,
        isNext = next,
        startsInMinutes = if (next) 35 else null,
        examId = exam?.let { "x-1" },
        examTitle = exam,
    )

    private fun day(
        classes: List<TodayClassDto> = emptyList(),
        overdueStudents: Int = 12,
        hasBatches: Boolean = true,
    ) = TodayDto(
        date = "2026-10-17",
        outstanding = OutstandingDto(Money.of("48600.00"), Money.of("31200.00"), overdueStudents, 7),
        classes = classes,
        toVerifyCount = 0,
        hasBatches = hasBatches,
    )

    @Test
    fun `the next class offers Take attendance, an exam class offers Marks, a recorded one neither`() {
        val recorded = mutableListOf<String>()
        val marked = mutableListOf<String>()
        val state =
            TodayStateMapper.afterLoad(
                day(
                    listOf(
                        lesson("s-1", "10:00:00", topic = "Trigonometry"),
                        lesson("s-2", "16:00:00", next = true),
                        lesson("s-3", "19:30:00", exam = "Class test 2"),
                    ),
                ),
            )
        compose.setContent {
            ShikkhokTheme {
                TodayScreen(
                    state = state,
                    onOpenDues = {},
                    onRecord = { recorded += it.sessionId },
                    onMarks = { marked += it },
                    onVerifyAll = {},
                    onOpenPayment = {},
                    onCreateBatch = {},
                    onRetry = {},
                )
            }
        }

        compose.onNodeWithText("Next · in 35 min").assertExists()
        compose.onNodeWithText("Exam · Class test 2", substring = true).assertExists()
        compose.onNodeWithTag(TAG_TODAY_RECORD).performScrollTo().performClick()
        compose.onNodeWithTag(TAG_TODAY_MARKS).performScrollTo().performClick()

        assertEquals(listOf("s-2"), recorded)
        assertEquals(listOf("x-1"), marked)
    }

    @Test
    fun `the owed card shows the server's figures and opens dues`() {
        var opened = 0
        compose.setContent {
            ShikkhokTheme {
                TodayScreen(
                    state = TodayStateMapper.afterLoad(day()),
                    onOpenDues = { opened++ },
                    onRecord = {},
                    onMarks = {},
                    onVerifyAll = {},
                    onOpenPayment = {},
                    onCreateBatch = {},
                    onRetry = {},
                )
            }
        }

        compose.onNodeWithText("৳48,600", useUnmergedTree = true).assertExists()
        compose.onNodeWithText("৳31,200 overdue · 12 students", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag(TAG_TODAY_OWED).performClick()

        assertEquals(1, opened)
    }

    @Test
    fun `a payment to verify opens that payment, not the queue`() {
        val opened = mutableListOf<String>()
        var queue = 0
        val dto = day().copy(toVerifyCount = 1, toVerify = listOf(review(id = "s-9")))
        compose.setContent {
            ShikkhokTheme {
                TodayScreen(
                    state = TodayStateMapper.afterLoad(dto),
                    onOpenDues = {},
                    onRecord = {},
                    onMarks = {},
                    onVerifyAll = { queue++ },
                    onOpenPayment = { opened += it },
                    onCreateBatch = {},
                    onRetry = {},
                )
            }
        }

        compose.onNodeWithTag(TAG_TODAY_VERIFY_ROW).performScrollTo().performClick()

        assertEquals(listOf("s-9"), opened)
        assertEquals(0, queue)
        assertEquals("verify/s-9", Destination.PaymentReview.of("s-9"))
    }

    @Test
    fun `the first run still shows the server's outstanding total`() {
        // T1's first run keeps "Outstanding · ৳0" at the foot, as the
        // server reports it, so the screen has the shape it will keep.
        compose.setContent {
            ShikkhokTheme {
                TodayScreen(
                    state = TodayUiState.FirstRun("2026-10-17", outstanding = Money.of("0.00")),
                    onOpenDues = {},
                    onRecord = {},
                    onMarks = {},
                    onVerifyAll = {},
                    onOpenPayment = {},
                    onCreateBatch = {},
                    onRetry = {},
                )
            }
        }

        compose.onNodeWithTag(TAG_TODAY_FIRST_RUN_OUTSTANDING).performScrollTo().assertExists()
        compose.onNodeWithText("Total owed across all batches").assertExists()
    }

    @Test
    fun `the first run offers to create a batch`() {
        var created = 0
        compose.setContent {
            ShikkhokTheme {
                TodayScreen(
                    state = TodayUiState.FirstRun("2026-10-17"),
                    onOpenDues = {},
                    onRecord = {},
                    onMarks = {},
                    onVerifyAll = {},
                    onOpenPayment = {},
                    onCreateBatch = { created++ },
                    onRetry = {},
                )
            }
        }

        compose.onNodeWithTag(TAG_TODAY_FIRST_RUN).assertExists()
        compose.onNodeWithText("Create batch").performClick()

        assertEquals(1, created)
    }
}
