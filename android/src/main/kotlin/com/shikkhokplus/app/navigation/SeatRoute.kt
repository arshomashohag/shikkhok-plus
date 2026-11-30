package com.shikkhokplus.app.navigation

import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavHostController
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.network.HttpDashboardRepository
import com.shikkhokplus.app.core.network.HttpFeesRepository
import com.shikkhokplus.app.feature.dashboard.DashboardReader
import com.shikkhokplus.app.feature.dashboard.DashboardUiState
import com.shikkhokplus.app.feature.dashboard.DashboardViewModel
import com.shikkhokplus.app.feature.dashboard.ui.DashboardActions
import com.shikkhokplus.app.feature.dashboard.ui.DashboardBody
import com.shikkhokplus.app.feature.fees.FeeReader
import com.shikkhokplus.app.feature.fees.FeeUiState
import com.shikkhokplus.app.feature.fees.FeesViewModel
import com.shikkhokplus.app.feature.fees.ui.RecordActions
import com.shikkhokplus.app.feature.fees.ui.RecordPaymentSheetView
import com.shikkhokplus.app.feature.fees.ui.SeatActions
import com.shikkhokplus.app.feature.fees.ui.SeatScreen
import com.shikkhokplus.app.feature.fees.ui.SeatTab
import com.shikkhokplus.app.feature.fees.ui.unpaidMonths
import io.ktor.client.HttpClient

/**
 * One seat as its teacher reads it (v2): Fee history and Progress on one
 * screen. **Both routes stay** — `fees/{seat}?reader=TEACHER` opens it on
 * Fee history and `dashboard/{seat}?reader=TEACHER` on Progress — so a
 * notification, Back and every existing link land on the right tab.
 * Families keep their own fee and progress screens.
 *
 * @param seat The seat
 * @param child The student's name, from the row that opened it
 * @param batch The batch's name
 * @param start The tab to open on
 * @param client The authenticated HTTP client
 * @param navController The host's controller
 */
@Composable
internal fun TeacherSeatRoute(
    seat: String,
    child: String,
    batch: String,
    start: SeatTab,
    client: HttpClient,
    navController: NavHostController,
) {
    val fees: FeesViewModel =
        viewModel(key = "$seat:${FeeReader.TEACHER.name}") {
            val repository = HttpFeesRepository(client)
            FeesViewModel(repository, recorder = repository)
        }
    val state by fees.state.collectAsState()
    val sheet by fees.sheet.collectAsState()
    val recorded by fees.recorded.collectAsState()
    val extraFees by fees.extraFees.collectAsState()
    var tab by rememberSaveable { mutableStateOf(start) }
    val snackbar = remember { SnackbarHostState() }

    LaunchedEffect(seat) { fees.load(seat, FeeReader.TEACHER) }

    val done = stringResource(R.string.seat_recorded)
    LaunchedEffect(recorded) { if (recorded) snackbar.showSnackbar(done) }

    SeatScreen(
        fees = state,
        tab = tab,
        name = child,
        batch = batch,
        extraFees = extraFees,
        snackbarHostState = snackbar,
        actions =
            SeatActions(
                onBack = { navController.popBackStack() },
                onTab = { tab = it },
                onRetry = fees::retry,
                onRecordPayment = fees::openRecord.takeIf { fees.canRecord },
                onOpenDues = { navController.openTopLevel(Destination.Dues.route) },
            ),
        progress = { SeatProgress(seat, child, batch, client) { tab = SeatTab.FEES } },
    )
    sheet?.let {
        RecordPaymentSheetView(
            sheet = it,
            months = (state as? FeeUiState.Loaded)?.let(::unpaidMonths),
            actions =
                RecordActions(
                    onType = fees::typeRecordAmount,
                    onChannel = fees::chooseRecordChannel,
                    onReference = fees::typeRecordReference,
                    onNote = fees::typeRecordNote,
                    onDisposition = fees::chooseRecordDisposition,
                    onConfirm = fees::confirmRecord,
                    onDismiss = fees::dismissRecord,
                    onDate = { day -> fees.chooseRecordDate(day) },
                ),
        )
    }
}

/**
 * The Progress tab: the seat's dashboard, read once the tab is opened.
 *
 * @param seat The seat
 * @param child The student's name
 * @param batch The batch's name
 * @param client The authenticated HTTP client
 * @param onFeeHistory Switches back to Fee history
 */
@Composable
private fun SeatProgress(
    seat: String,
    child: String,
    batch: String,
    client: HttpClient,
    onFeeHistory: () -> Unit,
) {
    val model: DashboardViewModel =
        viewModel(key = "dashboard-${DashboardReader.TEACHER.name}-$seat") {
            DashboardViewModel(HttpDashboardRepository(client))
        }
    val state by model.state.collectAsState()
    LaunchedEffect(seat) {
        if (model.state.value is DashboardUiState.Loading) model.load(DashboardReader.TEACHER, seat, child, batch)
    }
    DashboardBody(
        state = state,
        actions =
            DashboardActions(
                onRange = model::selectRange,
                onChild = model::selectChild,
                onBatch = model::selectBatch,
                onFeeHistory = onFeeHistory,
                onSendMoney = {},
                onRetry = model::retry,
                onBack = {},
            ),
    )
}
