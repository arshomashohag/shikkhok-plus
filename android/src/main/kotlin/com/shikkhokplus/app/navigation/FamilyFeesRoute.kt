package com.shikkhokplus.app.navigation

import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavHostController
import androidx.navigation.compose.composable
import com.shikkhokplus.app.core.network.HttpFamilyFeesRepository
import com.shikkhokplus.app.core.session.Lens
import com.shikkhokplus.app.feature.familyfees.FamilyFeesViewModel
import com.shikkhokplus.app.feature.familyfees.ui.FamilyFeesActions
import com.shikkhokplus.app.feature.familyfees.ui.FamilyFeesScreen
import com.shikkhokplus.app.feature.fees.FeeReader
import com.shikkhokplus.app.feature.student.FamilyReader
import io.ktor.client.HttpClient

/**
 * The family's Fees tab ([Destination.FamilyFees]): student "My batches ·
 * Fees · More", guardian "Children · Fees · More" (v2).
 *
 * Per seat, what is owed, what is being checked and what was not
 * accepted, from each seat's own reads; "Pay ৳X" opens THAT seat's pay
 * flow, on the lens's own route — `me/fee-pay?seat=` for a student,
 * `children/{seat}/pay` for a guardian.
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
        val model: FamilyFeesViewModel =
            viewModel(key = "family-fees-${reader.name}") {
                FamilyFeesViewModel(HttpFamilyFeesRepository(client, reader))
            }
        val state by model.state.collectAsState()

        // Read on every visit: coming back from paying must show the
        // payment as being checked, not the stale "Pay" it replaced.
        LaunchedEffect(Unit) { model.load() }

        TopLevel(client, navController) {
            FamilyFeesScreen(
                state = state,
                actions =
                    FamilyFeesActions(
                        onPay = { seat -> navController.navigate(payRouteFor(reader, seat)) },
                        onHistory = { seat ->
                            navController.navigate(
                                Destination.FeeHistory.of(
                                    seat.enrollmentId,
                                    feeReaderFor(reader).name,
                                    batch = seat.batchName,
                                ),
                            )
                        },
                        onRetry = model::load,
                    ),
            )
        }
    }
}

/**
 * The fee history's reader for a family reader.
 *
 * @param reader Whether a student or a guardian is reading
 * @return The fee history reader
 */
internal fun feeReaderFor(reader: FamilyReader): FeeReader =
    if (reader == FamilyReader.GUARDIAN) FeeReader.GUARDIAN else FeeReader.STUDENT

/**
 * The pay flow for one seat, on the reader's own route.
 *
 * @param reader Whether a student or a guardian is paying
 * @param seat The seat
 * @return The route
 */
internal fun payRouteFor(reader: FamilyReader, seat: String): String =
    if (reader == FamilyReader.GUARDIAN) Destination.ChildPay.of(seat) else Destination.Pay.of(seat)
