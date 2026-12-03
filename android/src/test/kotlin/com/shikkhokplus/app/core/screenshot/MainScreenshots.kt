package com.shikkhokplus.app.core.screenshot

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.shikkhokplus.app.core.designsystem.BottomNav
import com.shikkhokplus.app.core.designsystem.GuardianScale
import com.shikkhokplus.app.core.model.ClaimOutcome
import com.shikkhokplus.app.core.model.HistoryLine
import com.shikkhokplus.app.core.model.Money
import com.shikkhokplus.app.feature.roster.RosterUiState
import com.shikkhokplus.app.feature.roster.RosterRow
import com.shikkhokplus.app.core.model.LinkState
import com.shikkhokplus.app.feature.roster.AcceptedCount
import com.shikkhokplus.app.feature.batchdetail.ui.StudentsTab
import com.shikkhokplus.app.feature.batchdetail.FeeChips
import com.shikkhokplus.app.feature.batchdetail.FeeChipKind
import com.shikkhokplus.app.feature.batchdetail.FeeChip
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.network.DuesGroupDto
import com.shikkhokplus.app.core.network.DuesResponseDto
import com.shikkhokplus.app.core.network.DuesRowDto
import com.shikkhokplus.app.core.network.DuesSummaryDto
import com.shikkhokplus.app.core.network.GuardianHomeDto
import com.shikkhokplus.app.core.network.OutstandingDto
import com.shikkhokplus.app.core.network.TodayClassDto
import com.shikkhokplus.app.core.network.TodayDto
import com.shikkhokplus.app.core.session.Lens
import com.shikkhokplus.app.feature.dues.DuesStateMapper
import com.shikkhokplus.app.feature.dues.ui.DuesActions
import com.shikkhokplus.app.feature.dues.ui.DuesScreen
import com.shikkhokplus.app.feature.familyfees.FamilyFeesUiState
import com.shikkhokplus.app.feature.familyfees.FeeGroup
import com.shikkhokplus.app.feature.familyfees.MonthPayment
import com.shikkhokplus.app.feature.familyfees.OwedMonth
import com.shikkhokplus.app.feature.familyfees.SeatFees
import com.shikkhokplus.app.feature.familyfees.ui.FamilyFeesActions
import com.shikkhokplus.app.feature.familyfees.ui.FamilyFeesScreen
import com.shikkhokplus.app.feature.guardian.GuardianStateMapper
import com.shikkhokplus.app.feature.guardian.childDto
import com.shikkhokplus.app.feature.guardian.ui.GuardianActions
import com.shikkhokplus.app.feature.guardian.ui.GuardianHomeScreen
import com.shikkhokplus.app.feature.today.TodayStateMapper
import com.shikkhokplus.app.feature.today.ui.TodayScreen
import com.shikkhokplus.app.core.network.RecentDecisionDto
import com.shikkhokplus.app.core.network.ReviewMethodDto
import com.shikkhokplus.app.core.network.VerificationQueueDto
import com.shikkhokplus.app.feature.verify.VerifyStateMapper
import com.shikkhokplus.app.feature.verify.review
import com.shikkhokplus.app.feature.verify.ui.QueueDecisions
import com.shikkhokplus.app.feature.verify.ui.VerifyScreen
import com.shikkhokplus.app.feature.verify.reviewChild
import com.shikkhokplus.app.navigation.navDestinationsFor

/*
 * The four screens the declutter plan starts from, with sample data shaped
 * like a real teacher's month: three batches, payments waiting, a few
 * families late. Names are invented. One child's name is in Bangla because
 * teachers type names in either script, and the layout has to hold both.
 *
 * State goes through each feature's own mapper wherever one exists, so the
 * image shows what the app would draw for that server response rather than
 * a hand-assembled state the app could never reach.
 */

private const val EVENING = "SSC 2027 Science - Evening"
private const val MORNING = "SSC 2027 Science - Morning"
private const val SPECIAL = "Math Special Care"

/** The teacher's tab bar as the shell draws it, on [selected]. */
@Composable
private fun TeacherTabs(selected: Int) = BottomNav(navDestinationsFor(Lens.TEACHER, verifyCount = 8), selected, {})

/** The guardian's tab bar as the shell draws it, on [selected]. */
@Composable
private fun GuardianTabs(selected: Int) = BottomNav(navDestinationsFor(Lens.GUARDIAN, verifyCount = null), selected, {})

/** T1, the teacher's day. */
class TeacherTodayScreenshot : ScreenshotTest() {
    override val name = "teacher-today"

    private val day =
        TodayDto(
            date = "2026-12-02",
            outstanding = OutstandingDto(Money.of("83200.00"), Money.of("6800.00"), 5, 3),
            classes =
                listOf(
                    TodayClassDto(
                        sessionId = "c-1",
                        batchId = "b-2",
                        batchName = MORNING,
                        subjectName = "Physics",
                        startTime = "07:30:00",
                        endTime = "09:00:00",
                        status = "held",
                        topic = "Current electricity: series and parallel circuits",
                        topicLogged = true,
                        attendanceVersion = 1,
                        topicVersion = 1,
                        isNext = false,
                    ),
                    TodayClassDto(
                        sessionId = "c-2",
                        batchId = "b-3",
                        batchName = SPECIAL,
                        subjectName = "Math",
                        startTime = "19:00:00",
                        endTime = "20:00:00",
                        status = "scheduled",
                        topicLogged = false,
                        attendanceVersion = 0,
                        topicVersion = 0,
                        isNext = true,
                        startsInMinutes = 35,
                    ),
                ),
            toVerifyCount = 8,
            toVerify =
                listOf(
                    review(
                        id = "s-1",
                        total = "1200.00",
                        owedTogether = "1200.00",
                        children = listOf(reviewChild("e-1", "Rifat Saha", "1200.00")),
                    ).copy(batchName = EVENING),
                    review(
                        id = "s-2",
                        total = "1500.00",
                        owedTogether = "1500.00",
                        children = listOf(reviewChild("e-2", "তাসনিম জাহান", "1500.00")),
                    ).copy(batchName = MORNING),
                ),
            hasBatches = true,
        )

    @Composable
    override fun Screen() {
        TodayScreen(
            state = TodayStateMapper.afterLoad(day),
            onOpenDues = {},
            onRecord = {},
            onMarks = {},
            onVerifyAll = {},
            onOpenPayment = {},
            onCreateBatch = {},
            onRetry = {},
            bottomBar = { TeacherTabs(selected = 0) },
        )
    }
}

/** T5, everyone who owes the teacher money. */
class TeacherDuesScreenshot : ScreenshotTest() {
    override val name = "teacher-dues"

    private fun row(
        name: String,
        batch: String,
        owed: String,
        bucket: String,
        daysLate: Int?,
        reminded: String?,
        from: String = "2026-11",
    ) = DuesRowDto(
        enrollmentId = "seat-$name-$batch",
        batchId = batch,
        batchName = batch,
        displayName = name,
        outstanding = Money.of(owed),
        oldestUnpaidPeriod = from,
        latestUnpaidPeriod = "2026-12",
        daysLate = daysLate,
        bucket = bucket,
        lastRemindedAt = reminded,
        remindable = bucket != "not_late",
    )

    private val response =
        DuesResponseDto(
            summary =
                DuesSummaryDto(
                    total = Money.of("83200.00"),
                    count = 56,
                    lateTotal = Money.of("12100.00"),
                    remindable = 4,
                    groups =
                        listOf(
                            DuesGroupDto("over_30", Money.of("0.00"), 0, 0),
                            DuesGroupDto("late", Money.of("12100.00"), 5, 15),
                            DuesGroupDto("not_late", Money.of("71100.00"), 51, 85),
                        ),
                ),
            rows =
                listOf(
                    row("Ishita Uddin", EVENING, "3600.00", "late", 27, "2026-11-14T06:00:00Z"),
                    row("Rashed Chowdhury", MORNING, "3000.00", "late", 22, "2026-11-19T06:00:00Z"),
                    row("Nafis Alam", MORNING, "2000.00", "late", 22, "2026-11-19T06:00:00Z"),
                    row("Prova Saha", MORNING, "1500.00", "late", 22, null, from = "2026-11"),
                    row("তাসনিম জাহান", SPECIAL, "2000.00", "late", 17, "2026-11-24T06:00:00Z"),
                    row("Afia Alam", SPECIAL, "1000.00", "not_late", null, null, from = "2026-12"),
                ),
        )

    @Composable
    override fun Screen() {
        DuesScreen(
            state = DuesStateMapper.afterLoad(response),
            actions = DuesActions(),
            bottomBar = { TeacherTabs(selected = 3) },
        )
    }
}

/**
 * G2, a guardian's Fees tab, with the case the web client showed wrongly:
 * December's ৳1,500 still owed while the payment for it is being checked.
 */
class GuardianFeesScreenshot : ScreenshotTest() {
    override val name = "guardian-fees"

    private val seat =
        SeatFees.Loaded(
            enrollmentId = "e-1",
            batchName = MORNING,
            teacherName = "Farzana Haque",
            payable = null,
            outstanding = Money.of("1500.00"),
            owed = listOf(OwedMonth("2026-12", false, Money.of("1500.00"), Money.of("1500.00"), "2026-12-10")),
            waiting =
                listOf(
                    MonthPayment(
                        "2026-12",
                        HistoryLine(Money.of("1500.00"), "Nagad", "2026-12-02", ClaimOutcome.PENDING, null),
                    ),
                ),
            rejected = emptyList(),
            extra = emptyList(),
        )

    @Composable
    override fun Screen() {
        // The shell puts the tab bar under this screen, which has no slot
        // for one; a column draws the two the same way.
        GuardianScale(enabled = true) {
            Column(Modifier.fillMaxSize()) {
                FamilyFeesScreen(
                    state =
                        FamilyFeesUiState.Loaded(
                            listOf(FeeGroup("c-1", "Sadia Rahman", listOf(seat))),
                            guardian = true,
                        ),
                    actions = FamilyFeesActions(),
                    modifier = Modifier.weight(1f),
                )
                GuardianTabs(selected = 1)
            }
        }
    }
}

/** G1, a guardian's home: two children, one named in Bangla. */
class GuardianHomeScreenshot : ScreenshotTest() {
    override val name = "guardian-home"

    @Composable
    override fun Screen() {
        GuardianScale(enabled = true) {
            GuardianHomeScreen(
                state =
                    GuardianStateMapper.afterLoad(
                        GuardianHomeDto(listOf(childDto("Sadia Rahman"), childDto("তাসনিম জাহান"))),
                        null,
                    ),
                actions = GuardianActions(),
                bottomBar = { GuardianTabs(selected = 0) },
            )
        }
    }
}

/** T7, a batch's Students tab: every kind of seat the roster draws. */
class BatchStudentsScreenshot : ScreenshotTest() {
    override val name = "batch-students"

    private fun seat(
        name: String,
        student: LinkState = LinkState.ACCEPTED,
        guardian: LinkState = LinkState.ACCEPTED,
        phone: String? = "01367992030",
        declined: Boolean = false,
    ) = RosterRow(
        enrollmentId = "e-$name",
        displayName = name,
        statusLabel = "roster.status.active",
        fee = null,
        guardianPhone = phone,
        studentState = student,
        guardianState = guardian,
        displayLabel = if (declined) "01367992040" else name,
        isDeclined = declined,
        isRemovable = declined,
        guardianContactLine = phone?.let(Numerals::phone),
    )

    private val rows =
        listOf(
            seat("Afia Alam"),
            seat("Declined seat", declined = true),
            seat("Anika Siddique", student = LinkState.PENDING),
            seat("Farhan Sheikh", guardian = LinkState.DECLINED),
            seat("তাসনিম জাহান"),
            seat("Ishita Uddin", phone = null),
            seat("Labib Mia"),
        )

    private val chips =
        FeeChips.Loaded(
            mapOf(
                "e-Afia Alam" to FeeChip(FeeChipKind.WAIVED),
                "e-Anika Siddique" to FeeChip(FeeChipKind.DUE, dueDate = "2026-12-15"),
                "e-Farhan Sheikh" to FeeChip(FeeChipKind.OVERDUE, Money.of("2000.00"), 17),
                "e-তাসনিম জাহান" to FeeChip(FeeChipKind.VERIFYING, Money.of("1000.00")),
                "e-Ishita Uddin" to FeeChip(FeeChipKind.PARTIAL, Money.of("400.00")),
                "e-Labib Mia" to FeeChip(FeeChipKind.PAID),
            ),
        )

    @Composable
    override fun Screen() {
        StudentsTab(
            roster =
                RosterUiState.Loaded(
                    batchName = "Math Special Care",
                    rows = rows,
                    fetchedAtLabel = null,
                    accepted = AcceptedCount(accepted = 5, total = 7),
                ),
            fees = chips,
            onAddFirst = {},
            onFeeHistory = {},
            onMarkInactive = {},
            onAskRemove = {},
            onRemove = {},
            onCancelRemoval = {},
            onRetry = {},
            onRetryFees = {},
        )
    }
}

/** R1, the payments waiting for the teacher to check. */
class TeacherVerifyScreenshot : ScreenshotTest() {
    override val name = "teacher-verify"

    private fun decided(id: String, name: String, batch: String, status: String, amount: String) =
        RecentDecisionDto(id, name, batch, status, Money.of(amount), "2026-12-02T08:00:00Z")

    private val queue =
        VerificationQueueDto(
            pending =
                listOf(
                    review(
                        id = "s-1",
                        total = "1200.00",
                        owedTogether = "1200.00",
                        children = listOf(reviewChild("e-1", "Rifat Saha", "1200.00")),
                    ).copy(batchName = EVENING),
                    review(
                        id = "s-2",
                        comparison = "short",
                        total = "1000.00",
                        owedTogether = "1500.00",
                        difference = "500.00",
                        children = listOf(reviewChild("e-2", "তাসনিম জাহান", "1500.00")),
                    ).copy(batchName = MORNING),
                    review(
                        id = "s-3",
                        total = "2000.00",
                        owedTogether = "2000.00",
                        children = listOf(reviewChild("e-3", "Nafis Alam"), reviewChild("e-4", "Afia Alam")),
                    ).copy(batchName = SPECIAL),
                    review(
                        id = "s-4",
                        total = "1500.00",
                        owedTogether = "1500.00",
                        children = listOf(reviewChild("e-5", "Prova Saha", "1500.00")),
                        method = ReviewMethodDto(kind = "cash"),
                    ).copy(batchName = MORNING, transactionId = null),
                ),
            decidedRecently =
                listOf(
                    decided("s-9", "Ishita Uddin", EVENING, "approved", "1200.00"),
                    decided("s-8", "Rashed Chowdhury", MORNING, "rejected", "1500.00"),
                ),
        )

    @Composable
    override fun Screen() {
        VerifyScreen(
            state = VerifyStateMapper.afterLoad(queue),
            onBack = null,
            onOpen = {},
            onRetry = {},
            decisions = QueueDecisions(onApprove = {}),
        )
    }
}
