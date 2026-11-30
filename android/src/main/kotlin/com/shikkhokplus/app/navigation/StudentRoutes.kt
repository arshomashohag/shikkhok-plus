package com.shikkhokplus.app.navigation

import com.shikkhokplus.app.core.offline.OfflineStudentRepository
import com.shikkhokplus.app.core.offline.LocalOfflineCopies
import com.shikkhokplus.app.feature.pay.ui.PayScreen
import com.shikkhokplus.app.feature.pay.ui.PayActions
import com.shikkhokplus.app.feature.pay.PayViewModel
import com.shikkhokplus.app.core.network.HttpPayRepository
import com.shikkhokplus.app.core.network.HttpInboxRepository
import com.shikkhokplus.app.feature.inbox.InboxDetailViewModel
import com.shikkhokplus.app.feature.inbox.InboxTarget
import com.shikkhokplus.app.feature.inbox.InboxUiState
import com.shikkhokplus.app.feature.inbox.ui.InboxDetailScreen
import com.shikkhokplus.app.feature.inbox.InboxViewModel
import com.shikkhokplus.app.feature.inbox.ui.InboxBell
import com.shikkhokplus.app.feature.inbox.ui.InboxScreen
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.composable
import androidx.navigation.navArgument
import com.shikkhokplus.app.core.network.HttpStudentRepository
import com.shikkhokplus.app.feature.fees.FeeReader
import com.shikkhokplus.app.feature.marks.MarksheetReader
import com.shikkhokplus.app.feature.student.MyBatchesViewModel
import com.shikkhokplus.app.feature.student.FamilyReader
import com.shikkhokplus.app.feature.student.ui.MyBatchesScreen
import io.ktor.client.HttpClient

/**
 * The student's own screens: S1, their batches, and S2, one batch.
 *
 * Kept out of the host for the same reason as [teachingRoutes]: the
 * host's graph builder is one function, and every screen added to it
 * pushes it past the complexity limit.
 *
 * @param client The authenticated HTTP client
 * @param navController The controller to navigate with
 * @param bottomBar A screen-level bar on S1; none by default, because the
 *   shell draws the tabs (AppShell)
 */
internal fun NavGraphBuilder.studentRoutes(
    client: HttpClient,
    navController: NavHostController,
    bottomBar: @Composable () -> Unit = {},
) {
    composable(Destination.MyBatches.route) {
        val copies = LocalOfflineCopies.current
        val model: MyBatchesViewModel =
            viewModel {
                val network = HttpStudentRepository(client)
                val reader = FamilyReader.SELF.name
                MyBatchesViewModel(copies?.let { OfflineStudentRepository(network, it, reader) } ?: network)
            }
        val state by model.state.collectAsState()

        LaunchedEffect(Unit) { model.load() }

        // v2: the student has a bar (My batches · Fees · More), so More is
        // a tab, and the bell comes from TopLevel as on every home.
        TopLevel(client, navController) {
            MyBatchesScreen(
                state = state,
                onOpen = { seat -> navController.navigate(Destination.StudentBatch.of(seat)) },
                onRetry = model::retry,
                bottomBar = bottomBar,
                // The student's own pay flow, at `me/fee-pay` (audit P1).
                onPay = { navController.navigate(Destination.Pay.of()) },
            )
        }
    }

    composable(
        route = Destination.Pay.route,
        arguments =
            listOf(
                navArgument(Destination.Pay.ARG_SEAT) {
                    type = NavType.StringType
                    nullable = true
                    defaultValue = null
                },
            ),
    ) { entry ->
        val seat = entry.arguments?.getString(Destination.Pay.ARG_SEAT)
        val model: PayViewModel = viewModel { PayViewModel(HttpPayRepository(client)) }
        val state by model.state.collectAsState()

        LaunchedEffect(seat) { model.load(seat) }

        PayScreen(
            state = state,
            actions =
                PayActions(
                    onClose = { navController.popBackStack() },
                    onChoose = model::choose,
                    onBack = model::back,
                    onBatch = model::chooseBatch,
                    onToggleChild = model::toggleChild,
                    onChooseFee = model::chooseFee,
                    onType = model::type,
                    onSend = model::send,
                    onRetry = { model.load(seat) },
                ),
        )
    }

    composable(Destination.Inbox.route) {
        val model: InboxViewModel = viewModel { InboxViewModel(HttpInboxRepository(client)) }
        val state by model.state.collectAsState()
        val refreshing by model.refreshing.collectAsState()

        LaunchedEffect(Unit) { model.open() }

        InboxScreen(
            state = state,
            onBack = { navController.popBackStack() },
            onRetry = model::open,
            onSelect = { message -> model.select(message) { target -> navController.openInboxTarget(target) } },
            onMarkAllRead = model::markAllRead,
            refreshing = refreshing,
            onRefresh = model::refresh,
        )
    }

    composable(
        route = Destination.InboxDetail.route,
        arguments = listOf(navArgument(Destination.InboxDetail.ARG_ID) { type = NavType.StringType }),
    ) { entry ->
        val id = entry.arguments?.getString(Destination.InboxDetail.ARG_ID).orEmpty()
        val model: InboxDetailViewModel = viewModel(key = id) { InboxDetailViewModel(HttpInboxRepository(client)) }
        val state by model.state.collectAsState()

        LaunchedEffect(id) { model.load(id) }

        InboxDetailScreen(state = state, onBack = { navController.popBackStack() }, onRetry = { model.load(id) })
    }

    composable(
        route = Destination.StudentBatch.route,
        arguments = listOf(navArgument(Destination.StudentBatch.ARG_SEAT) { type = NavType.StringType }),
    ) { entry ->
        val seat = entry.arguments?.getString(Destination.StudentBatch.ARG_SEAT).orEmpty()
        FamilyBatchRoute(client, navController, FamilyReader.SELF, seat)
    }

    familyRoutes(client, navController)
}


/**
 * The inbox bell, reading its own unread count each time the home
 * screen it sits on is shown.
 *
 * @param client The authenticated HTTP client
 * @param onOpen Called to open the inbox
 */
@Composable
internal fun InboxBellFor(client: HttpClient, onOpen: () -> Unit) {
    val model: InboxViewModel = viewModel(key = "inbox-bell") { InboxViewModel(HttpInboxRepository(client)) }
    val state by model.state.collectAsState()

    LaunchedEffect(Unit) { model.load() }

    InboxBell(unread = (state as? InboxUiState.Loaded)?.unread ?: 0, onClick = onOpen)
}

/**
 * The route an inbox target opens.
 *
 * @return The route to navigate to
 */
internal fun InboxTarget.route(): String =
    when (this) {
        is InboxTarget.Detail -> Destination.InboxDetail.of(id)
        is InboxTarget.Marksheet ->
            Destination.Marksheet.of(
                examId,
                enrollmentId,
                (if (guardian) MarksheetReader.CHILD else MarksheetReader.SELF).name,
            )
        is InboxTarget.Fees ->
            Destination.FeeHistory.of(enrollmentId, (if (guardian) FeeReader.GUARDIAN else FeeReader.STUDENT).name)
        InboxTarget.Verify -> Destination.Verify.route
        InboxTarget.HubListing -> Destination.HubListing.route
        is InboxTarget.HubFeedback -> Destination.HubFeedback.of(ownerId, day)
        is InboxTarget.HubReviewEditor -> Destination.HubReviewEditor.of(batchId, title)
        InboxTarget.HubOwnerReviews -> Destination.HubOwnerReviews.route
        is InboxTarget.HubOwnerEnquiry -> Destination.HubOwnerEnquiry.of(enquiryId)
        InboxTarget.HubMyEnquiries -> Destination.HubMyEnquiries.route
        is InboxTarget.Payment -> Destination.PaymentReview.of(submissionId)
    }

/**
 * Open what an inbox item points at.
 *
 * **"Payments to verify" opens the Money tab, as a tab** (v2): Verify is
 * a top-level screen now, so pushing it would stack a second copy of a
 * tab on top of the inbox.
 *
 * @param target What the item points at
 */
internal fun NavHostController.openInboxTarget(target: InboxTarget) {
    if (target == InboxTarget.Verify) openTopLevel(Destination.Verify.route) else navigate(target.route())
}
