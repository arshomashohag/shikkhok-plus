package com.shikkhokplus.app.navigation

import androidx.compose.material3.MaterialTheme
import com.shikkhokplus.app.feature.verify.ReviewUiState
import com.shikkhokplus.app.feature.verify.ui.DecisionToast
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.composable
import androidx.navigation.navArgument
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.EmptyState
import com.shikkhokplus.app.core.designsystem.LocalNavLayout
import com.shikkhokplus.app.core.designsystem.NavLayout
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.statusColors
import com.shikkhokplus.app.core.network.HttpVerificationRepository
import com.shikkhokplus.app.feature.verify.PaymentReviewViewModel
import com.shikkhokplus.app.feature.verify.VerifyViewModel
import com.shikkhokplus.app.feature.verify.ui.PaymentReviewScreen
import com.shikkhokplus.app.feature.verify.ui.QueueDecisions
import com.shikkhokplus.app.feature.verify.ui.ReviewActions
import com.shikkhokplus.app.feature.verify.ui.ReviewStart
import com.shikkhokplus.app.feature.verify.ui.SheetActions
import com.shikkhokplus.app.feature.verify.ui.VerifyScreen
import io.ktor.client.HttpClient

/**
 * The Money tab's "To verify" segment and one payment (v2).
 *
 * **List–detail on a tablet.** With the rail showing, the queue keeps
 * the left of the window and the chosen payment is decided beside it,
 * as the web's wide window does; a phone pushes the payment as before.
 * Both routes stay, so a notification or Today's preview still opens a
 * payment directly.
 *
 * @param client The authenticated HTTP client
 * @param navController The host's controller
 */
internal fun NavGraphBuilder.verifyRoutes(client: HttpClient, navController: NavHostController) {
    composable(Destination.Verify.route) {
        val model: VerifyViewModel =
            viewModel {
                HttpVerificationRepository(client).let { repository -> VerifyViewModel(repository, repository) }
            }
        val state by model.state.collectAsState()
        val refreshing by model.refreshing.collectAsState()
        val deciding by model.deciding.collectAsState()
        val decisionError by model.decisionError.collectAsState()
        val result by model.result.collectAsState()
        val snackbar = remember { SnackbarHostState() }
        val wide = LocalNavLayout.current != NavLayout.BOTTOM_BAR
        var selected by rememberSaveable { mutableStateOf<String?>(null) }
        var selectedAct by rememberSaveable { mutableStateOf<String?>(null) }

        LaunchedEffect(Unit) { model.load() }

        val open: (String, String?) -> Unit = { id, act ->
            if (wide) {
                selected = id
                selectedAct = act
            } else {
                navController.navigate(Destination.PaymentReview.of(id, act))
            }
        }

        // The inline approval's result, with "Change decision…" (v2).
        DecisionToast(result, snackbar, model::acknowledgeResult) {
            open(it.card.submissionId, Destination.PaymentReview.ACT_CHANGE)
        }

        // **The Money tab's first segment** (v2): a top-level screen, so
        // no back arrow, the bell in the bar and the segments above.
        TopLevel(client, navController) {
            val queue: @Composable (Modifier) -> Unit = { modifier ->
                VerifyScreen(
                    state = state,
                    onBack = null,
                    onOpen = { open(it, null) },
                    onRetry = model::retry,
                    modifier = modifier,
                    refreshing = refreshing,
                    onRefresh = model::refresh,
                    decisions =
                        QueueDecisions(
                            onApprove = model::approveAsReported,
                            deciding = deciding,
                            errorKey = decisionError,
                            onOpenApprove = { open(it, Destination.PaymentReview.ACT_APPROVE) },
                        ),
                    header = {
                        MoneySegments(navController, Destination.Verify.route)
                        MoneyTools(navController)
                    },
                    onChange = { open(it, Destination.PaymentReview.ACT_CHANGE) },
                    snackbarHostState = snackbar,
                    selected = selected.takeIf { wide },
                )
            }
            if (!wide) {
                queue(Modifier)
            } else {
                Row {
                    queue(Modifier.weight(1f))
                    VerticalDivider(color = MaterialTheme.statusColors.hairline)
                    Box(Modifier.weight(QUEUE_TO_DETAIL).fillMaxHeight()) {
                        val id = selected
                        if (id == null) {
                            EmptyState(
                                title = stringResource(R.string.verify_pane_empty),
                                body = stringResource(R.string.verify_pane_empty_body),
                                modifier = Modifier.padding(Spacing.screen),
                            )
                        } else {
                            PaymentReviewRoute(
                                id = id,
                                act = selectedAct,
                                client = client,
                                navController = navController,
                                onBack = { selected = null },
                                onDecided = model::refresh,
                            )
                        }
                    }
                }
            }
        }
    }

    composable(
        route = Destination.PaymentReview.route,
        arguments =
            listOf(
                navArgument(Destination.PaymentReview.ARG_ID) { type = NavType.StringType },
                navArgument(Destination.PaymentReview.ARG_ACT) {
                    type = NavType.StringType
                    nullable = true
                    defaultValue = null
                },
            ),
    ) { entry ->
        PaymentReviewRoute(
            id = entry.arguments?.getString(Destination.PaymentReview.ARG_ID).orEmpty(),
            act = entry.arguments?.getString(Destination.PaymentReview.ARG_ACT),
            client = client,
            navController = navController,
            onBack = { navController.popBackStack() },
        )
    }
}

/** How much wider the payment is than the queue beside it. */
private const val QUEUE_TO_DETAIL = 1.25f

/**
 * One payment, as a pushed screen or as the pane beside the queue.
 *
 * @param id The payment
 * @param act What to open on arrival, or null
 * @param client The authenticated HTTP client
 * @param navController The host's controller
 * @param onBack Leaves the payment
 * @param onDecided Called when a decision lands, so the queue beside it
 *   can re-read
 */
@Composable
private fun PaymentReviewRoute(
    id: String,
    act: String?,
    client: HttpClient,
    navController: NavHostController,
    onBack: () -> Unit,
    onDecided: () -> Unit = {},
) {
    val model: PaymentReviewViewModel =
        viewModel(key = "review-$id") { PaymentReviewViewModel(HttpVerificationRepository(client)) }
    val state by model.state.collectAsState()
    val sheet by model.sheet.collectAsState()
    val result by model.result.collectAsState()

    LaunchedEffect(id) { model.load(id) }
    LaunchedEffect(result) { if (result != null) onDecided() }

    PaymentReviewScreen(
        state = state,
        sheet = sheet,
        result = result,
        start =
            when (act) {
                Destination.PaymentReview.ACT_APPROVE -> ReviewStart.APPROVE
                Destination.PaymentReview.ACT_CHANGE -> ReviewStart.CHANGE
                else -> ReviewStart.NONE
            },
        actions =
            ReviewActions(
                onBack = onBack,
                onApprove = model::approve,
                onApproveOther = model::openSheet,
                onReject = model::reject,
                onChangeDecision = model::changeDecision,
                onRetry = model::retry,
                onChoosePurpose = model::choosePurpose,
                onOpenSeat = { child ->
                    val batch = (state as? ReviewUiState.Loaded)?.card?.batchName
                    navController.navigate(
                        Destination.FeeHistory.of(
                            child.enrollmentId,
                            TEACHER_READER,
                            child.displayName,
                            batch.orEmpty(),
                        ),
                    )
                },
                onResultShown = model::acknowledgeResult,
                sheet =
                    SheetActions(
                        onType = model::typeAmount,
                        onDisposition = model::chooseDisposition,
                        onChild = model::chooseChild,
                        onNote = model::typeNote,
                        onConfirm = model::confirmApproval,
                        onDismiss = model::closeSheet,
                    ),
            ),
    )
}

/** The fee history's reader for a teacher. */
private const val TEACHER_READER = "TEACHER"
