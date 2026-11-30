package com.shikkhokplus.app.navigation

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavHostController
import com.shikkhokplus.app.core.network.HttpPayRepository
import com.shikkhokplus.app.feature.fees.FeeReader
import com.shikkhokplus.app.feature.pay.PayViewModel
import com.shikkhokplus.app.feature.pay.ui.PayActions
import com.shikkhokplus.app.feature.pay.ui.PayScreen
import com.shikkhokplus.app.feature.student.FamilyReader
import io.ktor.client.HttpClient

/**
 * The pay flow (S3) on one of its routes: `me/fee-pay?seat=` for a
 * student, `children/{seat}/pay` for a guardian. One form and one set of
 * rules for both [BR7.2].
 *
 * "Back to fees" goes to the Fees tab, which reads again and shows the
 * payment as being checked; "View payment" opens the seat's fee history.
 *
 * @param client The authenticated HTTP client
 * @param navController The app's controller
 * @param reader Whether a student or a guardian is paying
 * @param seat The seat to open on, or null to choose
 * @param key The view model's key, so two routes never share a flow
 */
@Composable
internal fun PayFlowRoute(
    client: HttpClient,
    navController: NavHostController,
    reader: FamilyReader,
    seat: String?,
    key: String,
) {
    val model: PayViewModel = viewModel(key = key) { PayViewModel(HttpPayRepository(client, reader)) }
    val state by model.state.collectAsState()

    LaunchedEffect(seat) { model.load(seat) }

    PayScreen(
        state = state,
        typed = model.hasTyped(),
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
                onPick = model::pick,
                onContinue = model::proceed,
                onSentMoney = model::sentMoney,
                onTellCash = model::tellCash,
                onDone = { navController.openTopLevel(Destination.FamilyFees.route) },
                onViewPayment = { enrollmentId ->
                    navController.navigate(
                        Destination.FeeHistory.of(
                            enrollmentId,
                            (if (reader == FamilyReader.GUARDIAN) FeeReader.GUARDIAN else FeeReader.STUDENT).name,
                        ),
                    )
                },
            ),
    )
}
