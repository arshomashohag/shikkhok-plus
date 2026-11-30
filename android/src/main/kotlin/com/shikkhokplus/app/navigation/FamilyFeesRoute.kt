package com.shikkhokplus.app.navigation

import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavHostController
import androidx.navigation.compose.composable
import com.shikkhokplus.app.core.network.HttpPayRepository
import com.shikkhokplus.app.core.session.Lens
import com.shikkhokplus.app.feature.pay.PayViewModel
import com.shikkhokplus.app.feature.pay.ui.PayActions
import com.shikkhokplus.app.feature.pay.ui.PayScreen
import com.shikkhokplus.app.feature.student.FamilyReader
import io.ktor.client.HttpClient

/**
 * The family's Fees tab ([Destination.FamilyFees]): student "My batches ·
 * Fees · More", guardian "Children · Fees · More" (v2).
 *
 * **Interim, and named so.** The family module builds the proper Fees
 * screen (what is due per seat, the server's status, "Pay ৳X" per seat).
 * Until then the tab opens the existing pay flow on the lens's own seats
 * — the student's, or the guardian's children's — which already lists
 * what each seat owes, as the server computes it, before any money is
 * sent. Leaving the flow returns to the lens's home tab.
 *
 * @param client The authenticated HTTP client
 * @param navController The app's controller
 * @param lens The lens in use
 */
internal fun NavGraphBuilder.familyFeesRoute(
    client: HttpClient,
    navController: NavHostController,
    lens: Lens?,
) {
    composable(Destination.FamilyFees.route) {
        val reader = if (lens == Lens.GUARDIAN) FamilyReader.GUARDIAN else FamilyReader.SELF
        val model: PayViewModel =
            viewModel(key = "family-fees-${reader.name}") { PayViewModel(HttpPayRepository(client, reader)) }
        val state by model.state.collectAsState()

        LaunchedEffect(reader) { model.load(null) }

        TopLevel(client, navController) {
            PayScreen(
                state = state,
                actions =
                    PayActions(
                        onClose = { navController.openTopLevel(homeFor(lens)) },
                        onChoose = model::choose,
                        onBack = model::back,
                        onBatch = model::chooseBatch,
                        onToggleChild = model::toggleChild,
                        onChooseFee = model::chooseFee,
                        onType = model::type,
                        onSend = model::send,
                        onRetry = { model.load(null) },
                    ),
            )
        }
    }
}
