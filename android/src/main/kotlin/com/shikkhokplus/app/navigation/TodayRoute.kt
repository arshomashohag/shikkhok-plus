package com.shikkhokplus.app.navigation

import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavHostController
import androidx.navigation.compose.composable
import com.shikkhokplus.app.core.network.HttpAnalyticsRepository
import com.shikkhokplus.app.core.offline.LocalOfflineCopies
import com.shikkhokplus.app.core.offline.OfflineTodayRepository
import com.shikkhokplus.app.core.queue.QueueStore
import com.shikkhokplus.app.core.queue.QueuedWrite
import com.shikkhokplus.app.feature.today.TodayUiState
import com.shikkhokplus.app.feature.today.TodayViewModel
import com.shikkhokplus.app.feature.today.ui.TodaySetupActions
import com.shikkhokplus.app.feature.today.ui.TodayScreen
import io.ktor.client.HttpClient

/**
 * The teacher's Today (T1).
 *
 * **"Take attendance" and every class row open the one Class screen**
 * ([Destination.BatchClass]), which replaced the record sheet and the
 * legacy attendance list on this path (audit P3, P4). When the class is
 * saved it comes back here and its result is said in a snackbar:
 * "Batch A attendance saved · 16 present · 2 absent".
 *
 * Kept out of the host for the same reason as [teachingRoutes]: the
 * host's graph builder is one function near its complexity limit.
 *
 * @param client The authenticated HTTP client
 * @param queue The device's queue of unsent writes
 * @param navController The controller to navigate with
 * @param onOpenDues Called to switch to the Dues tab
 * @param bottomBar A screen-level bar; none by default, because the shell
 *   draws the tabs (AppShell)
 */
internal fun NavGraphBuilder.todayRoute(
    client: HttpClient,
    queue: QueueStore,
    navController: NavHostController,
    onOpenDues: () -> Unit,
    bottomBar: @Composable () -> Unit = {},
) {
    composable(Destination.Today.route) { entry ->
        val copies = LocalOfflineCopies.current
        val model: TodayViewModel =
            viewModel {
                val network = HttpAnalyticsRepository(client)
                TodayViewModel(copies?.let { OfflineTodayRepository(network, it) } ?: network, dues = network)
            }
        val refreshing by model.refreshing.collectAsState()
        val state by model.state.collectAsState()
        val snackbar = remember { SnackbarHostState() }
        val result by entry.savedStateHandle.getStateFlow<String?>(CLASS_RESULT_KEY, null).collectAsState()
        // Topics kept on the phone show on their class until the queue sends them.
        val pending = remember(state, result) { QueuedWrite.pendingTopics(queue.read()) }

        LaunchedEffect(Unit) { model.load() }
        LaunchedEffect(result) {
            val said = result ?: return@LaunchedEffect
            entry.savedStateHandle[CLASS_RESULT_KEY] = null
            model.refresh()
            snackbar.showSnackbar(said)
        }

        TopLevel(client, navController) {
            TodayScreen(
                state = state,
                onRetry = model::retry,
                refreshing = refreshing,
                onRefresh = model::refresh,
                onOpenDues = onOpenDues,
                onRecord = { row ->
                    val date = (state as? TodayUiState.Loaded)?.date
                    navController.navigate(Destination.BatchClass.of(row.batchId, row.sessionId, date, row.batchName))
                },
                onMarks = { examId -> navController.navigate(Destination.MarkEntry.of(examId)) },
                // To verify is the Money tab's first segment: a tab switch.
                onVerifyAll = { navController.openTopLevel(Destination.Verify.route) },
                onOpenPayment = { navController.navigate(Destination.PaymentReview.of(it)) },
                onCreateBatch = { navController.navigate(Destination.CreateBatch.route) },
                bottomBar = bottomBar,
                pending = pending,
                setup =
                    TodaySetupActions(
                        onPaymentMethods = { navController.navigate(Destination.PaymentMethods.route) },
                        onHubListing = { navController.navigate(Destination.HubListing.route) },
                    ),
                snackbarHostState = snackbar,
            )
        }
    }
}
