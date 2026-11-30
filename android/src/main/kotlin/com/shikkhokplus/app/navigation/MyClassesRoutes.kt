package com.shikkhokplus.app.navigation

import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.composable
import androidx.navigation.navArgument
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.network.HttpMyClassesRepository
import com.shikkhokplus.app.feature.myclasses.MyClassBody
import com.shikkhokplus.app.feature.myclasses.MyClassViewModel
import com.shikkhokplus.app.feature.myclasses.MyClassesBody
import com.shikkhokplus.app.feature.myclasses.MyClassesViewModel
import com.shikkhokplus.app.feature.myclasses.ui.MyClassActions
import com.shikkhokplus.app.feature.myclasses.ui.MyClassScreen
import com.shikkhokplus.app.feature.myclasses.ui.MyClassesActions
import com.shikkhokplus.app.feature.myclasses.ui.MyClassesScreen
import io.ktor.client.HttpClient

/**
 * A centre teacher's screens: their classes, and one class on the same
 * class screen the teacher uses (CT-Class-M).
 *
 * @param client The authenticated HTTP client
 * @param navController The controller to navigate with
 * @param bottomBar A screen-level bar on My classes; none by default, because
 *   the shell draws the tabs (AppShell)
 */
internal fun NavGraphBuilder.myClassesRoutes(
    client: HttpClient,
    navController: NavHostController,
    bottomBar: @Composable () -> Unit = {},
) {
    composable(Destination.MyClasses.route) { entry ->
        val model: MyClassesViewModel = viewModel { MyClassesViewModel(HttpMyClassesRepository(client)) }
        val state by model.state.collectAsState()
        val snackbar = remember { SnackbarHostState() }
        val result by entry.savedStateHandle.getStateFlow<String?>(CLASS_RESULT_KEY, null).collectAsState()
        // Re-read on every return, so a topic just written shows as written.
        LaunchedEffect(Unit) { model.load() }
        LaunchedEffect(result) {
            val said = result ?: return@LaunchedEffect
            entry.savedStateHandle[CLASS_RESULT_KEY] = null
            snackbar.showSnackbar(said)
        }
        TopLevel(client, navController) {
            MyClassesScreen(
                state = state,
                actions =
                    MyClassesActions(
                        onShift = model::shift,
                        onOpen = { sessionId ->
                            val item =
                                (state.body as? MyClassesBody.Loaded)?.days?.flatMap { it.second }
                                    ?.firstOrNull { it.sessionId == sessionId }
                            val name = item?.let { listOfNotNull(it.subject, it.batchName).joinToString(" · ") }
                            navController.navigate(Destination.MyClass.of(sessionId, name.orEmpty()))
                        },
                        onRetry = model::retry,
                    ),
                bottomBar = bottomBar,
                snackbarHostState = snackbar,
            )
        }
    }

    composable(
        route = Destination.MyClass.route,
        arguments =
            listOf(
                navArgument(Destination.MyClass.ARG_SESSION) { type = NavType.StringType },
                navArgument(Destination.MyClass.ARG_NAME) {
                    type = NavType.StringType
                    defaultValue = ""
                },
            ),
    ) { entry ->
        val sessionId = entry.arguments?.getString(Destination.MyClass.ARG_SESSION).orEmpty()
        val name = entry.arguments?.getString(Destination.MyClass.ARG_NAME).orEmpty()
        val model: MyClassViewModel = viewModel { MyClassViewModel(HttpMyClassesRepository(client), sessionId) }
        val state by model.state.collectAsState()
        LaunchedEffect(sessionId) { model.load() }
        // Saved: back to My classes, with the result said there.
        val seats = (state.body as? MyClassBody.Loaded)?.roster?.seats.orEmpty()
        val absent = seats.count { it.enrollmentId in state.absent }
        val savedLine =
            stringResource(
                R.string.class_saved_tally,
                name.ifBlank { stringResource(R.string.my_class_attendance) }.let(Numerals::freeText),
                Numerals.count(seats.size - absent),
                Numerals.count(absent),
            )
        LaunchedEffect(state.saved) {
            if (state.saved) {
                navController.previousBackStackEntry?.savedStateHandle?.set(CLASS_RESULT_KEY, savedLine)
                navController.popBackStack()
            }
        }
        MyClassScreen(
            state = state,
            title = name,
            actions =
                MyClassActions(
                    onToggle = model::toggle,
                    onTopic = model::topic,
                    onSaveAttendance = model::saveAttendance,
                    onSaveTopic = model::saveTopic,
                    onRetry = model::retry,
                    onBack = { navController.popBackStack() },
                    onSave = model::save,
                    onAllPresent = model::markAllPresent,
                ),
        )
    }
}
