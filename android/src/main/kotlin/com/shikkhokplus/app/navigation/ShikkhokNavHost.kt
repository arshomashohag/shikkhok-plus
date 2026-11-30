package com.shikkhokplus.app.navigation

import com.shikkhokplus.app.feature.fees.ui.SeatTab
import com.shikkhokplus.app.core.offline.keptBy
import com.shikkhokplus.app.core.offline.OfflineDuesRepository
import com.shikkhokplus.app.core.offline.LocalOfflineCopies
import androidx.compose.runtime.getValue
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.remember
import com.shikkhokplus.app.feature.profile.ui.DeleteAccountScreen
import androidx.compose.ui.Modifier
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import com.shikkhokplus.app.core.network.HttpPaymentMethodsRepository
import com.shikkhokplus.app.feature.paymentmethods.MethodEditorViewModel
import com.shikkhokplus.app.feature.paymentmethods.MethodKind
import com.shikkhokplus.app.feature.paymentmethods.PaymentMethodsViewModel
import com.shikkhokplus.app.feature.paymentmethods.ui.MethodEditorRoute
import com.shikkhokplus.app.feature.paymentmethods.ui.PaymentMethodsScreen
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.navArgument
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.BottomNav
import com.shikkhokplus.app.core.designsystem.GuardianScale
import com.shikkhokplus.app.core.designsystem.NavDestination
import com.shikkhokplus.app.core.designsystem.ScreenScaffold
import com.shikkhokplus.app.core.network.HttpAnalyticsRepository
import com.shikkhokplus.app.feature.dues.DuesViewModel
import com.shikkhokplus.app.feature.dues.ui.DuesActions
import com.shikkhokplus.app.feature.dues.ui.DuesScreen
import com.shikkhokplus.app.core.network.HttpBatchesRepository
import com.shikkhokplus.app.core.network.HttpSignupRepository
import com.shikkhokplus.app.core.ui.BatchCreateForm
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.core.ui.WriteState
import com.shikkhokplus.app.feature.auth.AuthUiState
import com.shikkhokplus.app.feature.auth.AuthViewModel
import com.shikkhokplus.app.feature.auth.SignupUiState
import com.shikkhokplus.app.feature.auth.SignupViewModel
import com.shikkhokplus.app.core.model.Identifier
import com.shikkhokplus.app.feature.auth.ui.AuthActions
import com.shikkhokplus.app.feature.auth.ui.AuthScreen
import com.shikkhokplus.app.feature.auth.ui.SignupScreen
import com.shikkhokplus.app.feature.batches.BatchesViewModel
import com.shikkhokplus.app.core.queue.QueueStore
import com.shikkhokplus.app.core.session.Lens
import com.shikkhokplus.app.core.network.HttpFeesRepository
import com.shikkhokplus.app.core.network.HttpInvitationsRepository
import com.shikkhokplus.app.core.network.HttpMarksRepository
import com.shikkhokplus.app.core.network.HttpProfileRepository
import com.shikkhokplus.app.feature.fees.FeeReader
import com.shikkhokplus.app.feature.fees.FeesViewModel
import com.shikkhokplus.app.feature.fees.ui.FeeHistoryScreen
import com.shikkhokplus.app.feature.fees.ui.RecordActions
import com.shikkhokplus.app.feature.fees.ui.RecordPaymentSheetView
import com.shikkhokplus.app.core.model.AcceptanceState
import com.shikkhokplus.app.feature.invitations.InvitationsUiState
import com.shikkhokplus.app.feature.invitations.InvitationsViewModel
import com.shikkhokplus.app.feature.invitations.ui.InvitationsScreen
import com.shikkhokplus.app.feature.marks.MarksViewModel
import com.shikkhokplus.app.feature.marks.MarksheetReader
import com.shikkhokplus.app.feature.marks.ui.MarksheetScreen
import com.shikkhokplus.app.feature.dashboard.DashboardReader
import com.shikkhokplus.app.feature.marks.ui.ProgressScreen
import com.shikkhokplus.app.feature.profile.ProfileViewModel
import com.shikkhokplus.app.feature.profile.ui.MoreActions
import io.ktor.client.HttpClient

/**
 * The navigation graph.
 *
 * **Replaces the nullable-id routing `MainActivity` carried**, which
 * said of itself: "It is replaced the moment a third screen needs a
 * real back stack." That moment had passed unnoticed — 23 screens were
 * built against 3 that could be reached.
 *
 * Every built screen is now reachable. The earlier version of this
 * file left the fee, attendance, marks, guardian, invitations and
 * profile screens out because each was missing its HTTP repository,
 * its ViewModel, or both — routing to one would have opened a screen
 * that could not load. Those layers have since landed, so the reason
 * for their absence is gone and the routes are here.
 *
 * **Two screens are still deliberately not destinations**:
 * `ClaimStatusScreen` and `PaymentFormScreen` take
 * rows and callbacks rather than a UI state, which makes them content
 * components for a host screen rather than screens in their own right.
 * Giving one a route would mean inventing the state it does not hold.
 *
 * **Two routes are registered and not yet navigated to**, and saying
 * so here is the point — an unreachable screen is exactly the gap
 * this file was written to close, and leaving it unrecorded is how
 * the last one survived 23 screens:
 *
 * - [Destination.Marksheet] needs an exam to open, and `ProgressRow`
 *   carries no `examId`. Adding the entry point means adding that
 *   field through the mapper and the DTO, which is a change to the
 *   marks feature rather than to navigation.
 * - [Destination.FeeHistory] needs a seat, which a student or
 *   guardian reaches from their own home. The guardian path has one
 *   and the student path has no home screen yet.
 *
 * Both are reachable by deep link today and by a tap once those land.
 *
 * @param client The authenticated HTTP client for signed-in routes
 * @param queue The app's single pending-write queue [BR3.5]
 * @param session Who is signed in and what they may switch to
 * @param signedIn Whether a session was restored before first render
 * @param navController The host's controller
 * @param modifier The layout modifier
 */
@Composable
fun ShikkhokNavHost(
    client: HttpClient,
    queue: QueueStore,
    session: SessionBinding,
    signedIn: Boolean,
    navController: NavHostController,
    authModel: AuthViewModel,
    modifier: Modifier = Modifier,
) {
    // **The guardian's larger type and reach, for every screen a
    // guardian can reach** (G1–G4), set once here rather than per screen.
    GuardianScale(enabled = session.lens == Lens.GUARDIAN) {
        // **The shell draws the tabs** (bottom bar or rail), around the
        // graph rather than inside each screen.
        AppShell(client, session.lens, signedIn, navController) {
            ShikkhokGraph(client, queue, session, signedIn, navController, authModel, modifier)
        }
    }
}

/**
 * The navigation graph itself, inside the lens's scale.
 *
 * @param client The authenticated HTTP client
 * @param queue The offline write queue
 * @param session The signed-in session
 * @param signedIn Whether a session exists
 * @param navController The app's controller
 * @param authModel The sign-in ViewModel
 * @param modifier Layout modifier
 */
@Composable
private fun ShikkhokGraph(
    client: HttpClient,
    queue: QueueStore,
    session: SessionBinding,
    signedIn: Boolean,
    navController: NavHostController,
    authModel: AuthViewModel,
    modifier: Modifier = Modifier,
) {
    NavHost(
        navController = navController,
        // **The start destination is the lens's own home.** Sending
        // everyone to Batches meant a student or guardian landed on a
        // teacher screen whose endpoint requires a TeacherLens and
        // refuses them — the app opened on an error for two of its
        // three audiences.
        startDestination = if (signedIn) homeFor(session.lens) else Destination.Auth.route,
        modifier = modifier,
    ) {
        composable(Destination.Auth.route) {
            val state by authModel.state.collectAsState()

            // **The jump to Batches happens here, not inside the
            // screen.** A screen that navigates is a screen that cannot
            // be tested without a NavController, and this one is
            // already covered by Robolectric tests that pass a state
            // and assert what renders.
            LaunchedEffect(state) {
                if (state is AuthUiState.SignedIn) {
                    // **The lens's own home, not Batches.** Hardcoding
                    // the teacher home here sent a student who had just
                    // entered their code straight to an endpoint that
                    // refuses them -- the same defect as the old start
                    // destination, on the path that does not go through
                    // it.
                    //
                    // No race with the lens read: when sign-in flips
                    // the session to `Resolving`, `AppRoot` returns
                    // the loader and this graph is not composed at
                    // all, so by the time this effect can run the
                    // lens is settled. A null here means the person
                    // genuinely holds no seat.
                    navController.navigate(homeFor(session.lens)) {
                        // The auth screen leaves the back stack: a
                        // signed-in person pressing Back should leave
                        // the app, not return to an OTP field that
                        // would re-issue a code.
                        popUpTo(Destination.Auth.route) { inclusive = true }
                    }
                }
            }

            val codeDestination by authModel.codeDestination.collectAsState()
            val replacementAvailability by authModel.replacementAvailability.state.collectAsState()
            AuthScreen(
                state = state,
                codeDestination = codeDestination,
                replacementAvailability = replacementAvailability,
                actions =
                    AuthActions(
                        onSignIn = authModel::signIn,
                        onStartCodeFlow = authModel::startCodeFlow,
                        onBackToSignIn = authModel::backToSignIn,
                        onRequestCode = authModel::requestCode,
                        onSubmitCode = authModel::submitCode,
                        onResendCode = authModel::resendCode,
                        onChangeNumber = authModel::changeNumber,
                        onChoosePassword = authModel::choosePassword,
                        onToggleSetupRecovery = authModel::toggleSetupRecoveryCode,
                        onSubmitSecondStep = authModel::submitSecondStep,
                        onToggleRecoveryCode = authModel::toggleRecoveryCode,
                        onRetry = authModel::retry,
                        onGoToSignup = { navController.navigate(Destination.Signup.route) },
                        onReplacementEdited = authModel::replacementEdited,
                        onSubmitReplacement = authModel::submitReplacement,
                    ),
            )
        }

        composable(Destination.Signup.route) {
            // The signup client is UNAUTHENTICATED by necessity: the
            // person has no account yet, so there is no token to send.
            val model: SignupViewModel =
                viewModel { SignupViewModel(HttpSignupRepository(client)) }
            val state by model.state.collectAsState()

            // **On success, go to the code screen.** Signup issues an
            // OTP and does not authenticate, so the person's next step
            // is entering that code. Leaving them on a "we sent a
            // code" message with no field to type it into is a second
            // dead end one screen further along.
            //
            // `popBackStack` rather than `navigate`: auth is already
            // on the stack beneath this, so returning to it keeps one
            // auth screen rather than stacking a second.
            LaunchedEffect(state) {
                val sent = state
                if (sent is SignupUiState.CodeSent) {
                    // The auth ViewModel is shared with the screen we
                    // are returning to, and it has issued nothing
                    // itself — so it is told a code is outstanding and
                    // which number it went to. Without this it would
                    // show the number field and invite a second code,
                    // invalidating the one the person is holding.
                    //
                    // The password chosen on the form goes with it, handed
                    // over once: the code step sends it as soon as the
                    // code is verified, and neither ViewModel keeps it.
                    // The username goes too, so a replacement after the
                    // name was taken meanwhile can say which [FR2.2].
                    authModel.adoptPendingCode(
                        Identifier(sent.kind, sent.codeSentTo),
                        model.takePassword(),
                        model.lastUsername,
                    )
                    navController.popBackStack()
                }
            }

            val availability by model.availability.state.collectAsState()
            SignupScreen(
                state = state,
                availability = availability,
                onUsernameEdited = model::usernameEdited,
                onEmailLeft = model::emailLeft,
                onSubmit = model::submit,
                // **Back to sign-in, not forward to it.** Signup issues
                // an OTP and does not authenticate, so the person
                // finishes on the screen they started from — which is
                // already on the stack.
                onGoToLogin = { navController.popBackStack() },
                onRetry = model::retry,
                onLookup = model::lookup,
                onNumberEdited = model::numberEdited,
                onKindChange = model::kindChanged,
            )
        }

        batchesRoute(client, navController)

        teacherStudentsRoutes(client, navController)

        todayRoute(
            client = client,
            queue = queue,
            navController = navController,
            // Dues is the Money tab's second segment: a tab switch, so
            // Back returns to Today rather than through Dues.
            onOpenDues = { navController.openTopLevel(Destination.Dues.route) },
        )

        composable(Destination.Dues.route) {
            val copies = LocalOfflineCopies.current
            val model: DuesViewModel =
                viewModel {
                    val network = HttpAnalyticsRepository(client)
                    DuesViewModel(network.keptBy(copies, ::OfflineDuesRepository))
                }
            val state by model.state.collectAsState()
            val refreshing by model.refreshing.collectAsState()

            LaunchedEffect(Unit) { model.load() }

            TopLevel(client, navController) {
                DuesScreen(
                    state = state,
                    actions =
                        DuesActions(
                            onRetry = model::retry,
                            onFilter = model::filter,
                            onNarrow = model::narrow,
                            onAskRemind = model::askToRemind,
                            onRemind = model::remind,
                            onDismissRemind = model::dismissRemind,
                            onRefresh = model::refresh,
                            onOpenSeat = { row ->
                                navController.navigate(
                                    Destination.FeeHistory.of(
                                        row.enrollmentId,
                                        "TEACHER",
                                        row.displayName,
                                        row.batchName,
                                    ),
                                )
                            },
                        ),
                    refreshing = refreshing,
                    header = {
                        MoneySegments(navController, Destination.Dues.route)
                        MoneyTools(navController)
                    },
                )
            }
        }

        composable(Destination.CreateBatch.route) { entry ->
            // The ViewModel is scoped to the LIST entry, not to this
            // form, so a created class appears in the list the form
            // returns to rather than needing a reload.
            //
            // **The list may not be on the stack.** Batches was the
            // teacher's start destination and so always beneath this
            // form; Today is now (v2), and Today's first-run card opens
            // the form directly. Then the form owns its ViewModel, and
            // Today re-reads when it returns.
            val parent =
                remember(entry) {
                    runCatching { navController.getBackStackEntry(Destination.Batches.route) }.getOrDefault(entry)
                }
            val model: BatchesViewModel =
                viewModel(parent) { BatchesViewModel(HttpBatchesRepository(client)) }

            // **Wrapped in the scaffold the form no longer carries.**
            // The form is pure content now, so the app bar, the margin
            // and the back affordance come from here. Rendering it bare
            // gave a screen with no title at all once its own heading
            // was removed.
            val write by model.writeState.collectAsState()

            // **Close on the server's answer, not on the tap.** This
            // used to navigate back in the same tap that started the
            // write, and the list it returned to reloaded concurrently:
            // a refused create was overwritten by the old list, so the
            // class silently never existed. The form now stays open
            // until `Saved`, and on a refusal it stays open with the
            // error beside what was typed.
            LaunchedEffect(write) {
                if (write == WriteState.Saved) {
                    model.acknowledgeWrite()
                    navController.popBackStack()
                }
            }
            val leave = {
                model.acknowledgeWrite()
                navController.popBackStack()
            }

            ScreenScaffold(
                title = stringResource(R.string.screen_title_create_batch),
                onBack = { leave() },
            ) {
                BatchCreateForm(
                    onCreate = { name, subjects, fee, dueDay, schedule ->
                        model.create(name, subjects, fee, dueDay, schedule)
                    },
                    onCancel = { leave() },
                    saving = write == WriteState.Saving,
                    error = writeError(write),
                )
            }
        }

        batchDetailRoute(client, queue, navController)

        collectionsRoutes(client, navController)
        expensesRoutes(client, navController)
        extraFeesRoutes(client, navController)
        centresRoutes(client, navController, session.onLensesChanged)
        staffRoutes(client, navController)
        timetableRoutes(client, navController)
        myClassesRoutes(client, navController)
        myExamsRoutes(client, navController)
        payrollRoutes(client, navController)

        addStudentRoute(client, navController)

        teachingRoutes(client, queue, navController)

        studentRoutes(client, navController)
        familyFeesRoute(client, navController, session.lens)

        composable(
            route = Destination.Marksheet.route,
            arguments =
                listOf(
                    navArgument(Destination.Marksheet.ARG_EXAM) {
                        type = NavType.StringType
                    },
                    navArgument(Destination.Marksheet.ARG_SEAT) {
                        type = NavType.StringType
                    },
                    navArgument(Destination.Marksheet.ARG_READER) {
                        type = NavType.StringType
                        defaultValue = MarksheetReader.SELF.name
                    },
                ),
        ) { entry ->
            val examId =
                entry.arguments?.getString(Destination.Marksheet.ARG_EXAM).orEmpty()
            val seat =
                entry.arguments?.getString(Destination.Marksheet.ARG_SEAT).orEmpty()
            val reader =
                readerOrSelf(
                    entry.arguments?.getString(Destination.Marksheet.ARG_READER),
                )

            val model: MarksViewModel =
                viewModel(key = "$examId/$seat") {
                    MarksViewModel(HttpMarksRepository(client))
                }
            val state by model.state.collectAsState()

            LaunchedEffect(examId, seat) { model.loadMarksheet(examId, seat, reader) }

            MarksheetScreen(
                state = state,
                onRetry = model::retry,
                onBack = { navController.popBackStack() },
            )
        }

        composable(
            route = Destination.Progress.route,
            arguments =
                listOf(
                    navArgument(Destination.Progress.ARG_SEAT) {
                        type = NavType.StringType
                    },
                    navArgument(Destination.Progress.ARG_READER) {
                        type = NavType.StringType
                        defaultValue = MarksheetReader.CHILD.name
                    },
                    navArgument(Destination.Progress.ARG_CHILD) {
                        type = NavType.StringType
                        defaultValue = ""
                    },
                    navArgument(Destination.Progress.ARG_BATCH) {
                        type = NavType.StringType
                        defaultValue = ""
                    },
                ),
        ) { entry ->
            val args = entry.arguments
            val seat = args?.getString(Destination.Progress.ARG_SEAT).orEmpty()
            val reader = readerOrSelf(args?.getString(Destination.Progress.ARG_READER))
            val child = args?.getString(Destination.Progress.ARG_CHILD).orEmpty()
            val batch = args?.getString(Destination.Progress.ARG_BATCH).orEmpty()

            val model: MarksViewModel =
                viewModel(key = seat) { MarksViewModel(HttpMarksRepository(client)) }
            val state by model.state.collectAsState()

            LaunchedEffect(seat) { model.loadProgress(seat, reader, child, batch) }

            ProgressScreen(
                state = state,
                onRetry = model::retry,
                onBack = { navController.popBackStack() },
                onOpenExam = { examId ->
                    navController.navigate(
                        Destination.Marksheet.of(examId, seat, reader.name),
                    )
                },
            )
        }

        composable(
            route = Destination.FeeHistory.route,
            arguments =
                listOf(
                    navArgument(Destination.FeeHistory.ARG_SEAT) {
                        type = NavType.StringType
                    },
                    navArgument(Destination.FeeHistory.ARG_READER) {
                        type = NavType.StringType
                        defaultValue = FeeReader.STUDENT.name
                    },
                    navArgument(Destination.FeeHistory.ARG_CHILD) {
                        type = NavType.StringType
                        defaultValue = ""
                    },
                    navArgument(Destination.FeeHistory.ARG_BATCH) {
                        type = NavType.StringType
                        defaultValue = ""
                    },
                ),
        ) { entry ->
            val seat = entry.arguments?.getString(Destination.FeeHistory.ARG_SEAT).orEmpty()
            val child = entry.arguments?.getString(Destination.FeeHistory.ARG_CHILD).orEmpty()
            val batch = entry.arguments?.getString(Destination.FeeHistory.ARG_BATCH).orEmpty()
            val reader =
                feeReaderOrStudent(
                    entry.arguments?.getString(Destination.FeeHistory.ARG_READER),
                )

            // A teacher reads one seat screen with Fee history and
            // Progress (v2); this route opens it on Fee history.
            if (reader == FeeReader.TEACHER) {
                TeacherSeatRoute(seat, child, batch, SeatTab.FEES, client, navController)
                return@composable
            }

            // Only the teacher's reader gets the write: a family screen is
            // built without one and so cannot offer "Record payment".
            val model: FeesViewModel =
                viewModel(key = "$seat:${reader.name}") {
                    val repository = HttpFeesRepository(client)
                    FeesViewModel(repository, recorder = repository.takeIf { reader == FeeReader.TEACHER })
                }
            val state by model.state.collectAsState()
            val sheet by model.sheet.collectAsState()
            val recorded by model.recorded.collectAsState()
            val extraFees by model.extraFees.collectAsState()

            LaunchedEffect(seat, reader) { model.load(seat, reader) }

            FeeHistoryScreen(
                state = state,
                onRetry = model::retry,
                onBack = { navController.popBackStack() },
                onOpenProgress =
                    if (reader == FeeReader.TEACHER) {
                        { navController.navigate(
                            Destination.Dashboard.of(seat, DashboardReader.TEACHER.name, child, batch),
                        ) }
                    } else {
                        null
                    },
                onRecordPayment = if (model.canRecord) model::openRecord else null,
                recorded = recorded,
                extraFees = extraFees,
            )
            sheet?.let {
                RecordPaymentSheetView(
                    sheet = it,
                    actions =
                        RecordActions(
                            onType = model::typeRecordAmount,
                            onChannel = model::chooseRecordChannel,
                            onReference = model::typeRecordReference,
                            onNote = model::typeRecordNote,
                            onDisposition = model::chooseRecordDisposition,
                            onConfirm = model::confirmRecord,
                            onDismiss = model::dismissRecord,
                        ),
                )
            }
        }

        guardianHomeRoute(client, navController)
        guardianRoutes(client, navController)
        dashboardRoutes(client, navController)

        composable(Destination.Invitations.route) {
            val model: InvitationsViewModel =
                viewModel { InvitationsViewModel(HttpInvitationsRepository(client)) }
            val state by model.state.collectAsState()

            LaunchedEffect(Unit) { model.load() }

            // **Accepting a seat grants a lens the app does not yet
            // know about.** The server decides lenses from accepted
            // seats, so a student who accepts their first one stays
            // lens-free -- bar and all -- until the next launch.
            //
            // Re-resolving rather than navigating is what AC9.4.2
            // requires: Back from here must return to this list, not
            // into the newly available lens's stack. The bar gains
            // its tabs; nothing jumps.
            val decided = state
            LaunchedEffect(decided) {
                if (decided is InvitationsUiState.Decided &&
                    decided.state == AcceptanceState.ACCEPTED
                ) {
                    session.onLensesChanged()
                }
            }

            // Pushed from More for a student or guardian (S4, G4), so it
            // has a way back. For a person with no role it is the home tab
            // (v2: "Invitations · More"), with the shell's bar under it
            // and the bell above, so More — log out, settings, help and
            // account deletion — is one tap away (audit P2).
            val pushed = remember { navController.previousBackStackEntry != null }
            val home = session.lens == null || !pushed
            val back: (() -> Unit)? = { navController.popBackStack(); Unit }.takeIf { pushed }

            // A coaching centre's offers sit above the seats.
            val offers = centreOffersSlot(client, session.onLensesChanged)

            val screen: @Composable () -> Unit = {
                InvitationsScreen(
                    state = state,
                    offers = offers,
                    onBack = back,
                    onOpen = model::open,
                    onAccept = model::accept,
                    onDeclineRequested = model::confirmDecline,
                    onDeclineConfirmed = model::decline,
                    onBackToList = model::load,
                    onDismissSheet = model::dismissSheet,
                    onRetry = model::retry,
                )
            }
            if (home) TopLevel(client, navController, screen) else screen()
        }

        moreRoute(client, navController, session)

        profileRoutes(client, navController, session.lens, session.settings)
        accountRoutes(client, navController, session)
        helpRoutes(client, navController)
        hubRoutes(client, navController)
        mfaRoutes(client, navController, session.mfaStatus)

        composable(Destination.PaymentMethods.route) {
            val model: PaymentMethodsViewModel =
                viewModel { PaymentMethodsViewModel(HttpPaymentMethodsRepository(client)) }
            val state by model.state.collectAsState()
            LaunchedEffect(Unit) { model.load() }
            PaymentMethodsScreen(
                state = state,
                onAddMobile = { navController.navigate(Destination.AddPaymentMethod.of("mobile")) },
                onAddBank = { navController.navigate(Destination.AddPaymentMethod.of("bank")) },
                onEdit = { navController.navigate(Destination.EditPaymentMethod.of(it)) },
                onRemove = model::retire,
                onRetry = model::retry,
                onBack = { navController.popBackStack() },
            )
        }

        composable(
            Destination.AddPaymentMethod.route,
            arguments = listOf(navArgument(Destination.AddPaymentMethod.ARG_KIND) { defaultValue = "mobile" }),
        ) { entry ->
            val kind =
                MethodKind.fromWire(entry.arguments?.getString(Destination.AddPaymentMethod.ARG_KIND).orEmpty())
            val model: MethodEditorViewModel =
                viewModel { MethodEditorViewModel(HttpPaymentMethodsRepository(client)) }
            LaunchedEffect(kind) { model.selectKind(kind) }
            MethodEditorRoute(model = model, onDone = { navController.popBackStack() })
        }

        composable(Destination.EditPaymentMethod.route) { entry ->
            val parent =
                remember(entry) { navController.getBackStackEntry(Destination.PaymentMethods.route) }
            val list: PaymentMethodsViewModel =
                viewModel(parent) { PaymentMethodsViewModel(HttpPaymentMethodsRepository(client)) }
            val id = entry.arguments?.getString(Destination.EditPaymentMethod.ARG_METHOD).orEmpty()
            val model: MethodEditorViewModel =
                viewModel {
                    MethodEditorViewModel(HttpPaymentMethodsRepository(client), existing = list.methodFor(id))
                }
            MethodEditorRoute(
                model = model,
                onDone = { navController.popBackStack() },
            )
        }

        composable(Destination.DeleteAccount.route) { entry ->
            // The PROFILE's ViewModel: it holds the number the person
            // must type back, read when the profile loaded.
            val parent =
                remember(entry) { navController.getBackStackEntry(Destination.Profile.route) }
            val model: ProfileViewModel =
                viewModel(parent) { ProfileViewModel(HttpProfileRepository(client)) }
            val deletion by model.deletion.collectAsState()

            val footprint by model.footprint.collectAsState()
            DeleteAccountScreen(
                state = deletion,
                footprint = footprint,
                onDelete = model::deleteAccount,
                onKeep = {
                    model.cancelDeletion()
                    navController.popBackStack()
                },
                // **The account is gone, so the session ends here** --
                // tokens, queue and every screen holding its data. Back
                // from the done screen never returns to a deleted
                // account's profile (AC9.4.2, last row).
                onDone = session.onEndSession,
            )
        }
    }
}


/**
 * Read a marksheet reader from a route argument.
 *
 * **Falls back to the student's own, which is the narrowest.** A
 * malformed argument must not widen what is read: `SELF` asks the
 * student lens about the student's own seat, so a bad value is
 * refused by the server rather than silently served as a guardian's
 * view [BR7.2].
 *
 * @param raw The argument as the route carried it
 * @return The reader, or `SELF` when it is absent or unrecognised
 */
private fun readerOrSelf(raw: String?): MarksheetReader =
    MarksheetReader.entries.firstOrNull { it.name == raw } ?: MarksheetReader.SELF

/**
 * Read a fee reader from a route argument.
 *
 * Narrowest-wins for the same reason [readerOrSelf] gives: `STUDENT`
 * reads only the signed-in person's own seat.
 *
 * @param raw The argument as the route carried it
 * @return The reader, or `STUDENT` when it is absent or unrecognised
 */
private fun feeReaderOrStudent(raw: String?): FeeReader =
    FeeReader.entries.firstOrNull { it.name == raw } ?: FeeReader.STUDENT

/**
 * Resolve a failed write to the text its form shows, or null.
 *
 * @param write Where the form's write stands
 * @return The message, or null when there is nothing to report
 */
@Composable
internal fun writeError(write: WriteState): String? =
    (write as? WriteState.Failed)?.let { stringResource(MessageKeys.resolve(it.messageKey)) }

/**
 * The More rows one lens is offered, on top of the account rows every
 * lens has.
 *
 * **Decided here, by lens, and nowhere in the screen.** A teacher gets
 * where students pay and the money reports (T9); a student gets their
 * invitations (S4); a guardian gets invitations and their children
 * (G4). A lens-free person has invitations as their home tab already,
 * so More offers them nothing extra. **Every lens, a lens-free person
 * included, gets the Help centre and two-step verification**: asking
 * for help and protecting one's own sign-in need no role.
 *
 * Internal rather than private so a test can hold each lens to its rows.
 *
 * @param lens The lens in use, or null
 * @param base The rows every lens has
 * @param navigate Opens a route
 * @return The rows for this lens
 */
internal fun moreActionsFor(
    lens: Lens?,
    base: MoreActions,
    navigate: (String) -> Unit,
): MoreActions {
    val rows =
        base.copy(
            onHelp = { navigate(Destination.HelpCentre.route) },
            onTwoStep = { navigate(Destination.TwoStep.route) },
        )
    return when (lens) {
        Lens.TEACHER ->
            rows.copy(
                onPaymentMethods = { navigate(Destination.PaymentMethods.route) },
                onPublicListing = { navigate(Destination.HubListing.route) },
                onNameConsent = { navigate(Destination.NameConsent.route) },
                onCollections = { navigate(Destination.Collections.route) },
                onExpenses = { navigate(Destination.Expenses.route) },
                onMoneySummary = { navigate(Destination.MoneySummary.route) },
                onOpenCentre = { navigate(Destination.OpenCentre.route) },
                onCentreOffers = { navigate(Destination.CentreOffers.route) },
                onCentreMembers = centreOpener(base, Destination.CentreMembers.route, navigate),
                onCentreStaff = centreOpener(base, Destination.CentreStaff.route, navigate),
                onCentreTimetable = centreOpener(base, Destination.CentreTimetable.route, navigate),
                onCentrePayroll = centreOpener(base, Destination.CentrePayroll.route, navigate),
            )
        // A centre teacher can still accept another centre's offer.
        Lens.CLASS_TEACHER ->
            rows.copy(
                onCentreOffers = { navigate(Destination.CentreOffers.route) },
                onNameConsent = { navigate(Destination.NameConsent.route) },
            )
        Lens.STUDENT -> rows.copy(onInvitations = { navigate(Destination.Invitations.route) })
        Lens.GUARDIAN ->
            rows.copy(
                onInvitations = { navigate(Destination.Invitations.route) },
                onMyChildren = { navigate(Destination.MyChildren.route) },
            )
        null -> rows
    }
}

/**
 * Whether this lens is a student's or a guardian's.
 *
 * v2 gives both a bar of their own (My batches or Children · Fees ·
 * More), so this no longer decides whether a bar is drawn; it remains
 * the one test of "a family lens" for the rows and screens that differ.
 *
 * @param lens The lens in use, or null
 * @return True for a student or a guardian
 */
internal fun isFamily(lens: Lens?): Boolean = lens == Lens.STUDENT || lens == Lens.GUARDIAN

/**
 * Which tab in this lens's bar the given route belongs to.
 *
 * **Looked up rather than hardcoded.** The position of a route differs
 * per lens, so a fixed constant would highlight the wrong tab for most
 * bars. The Money tab owns its three segments (Verify, Dues and
 * Collections), so it stays lit on each, as the web's does.
 *
 * A route not in this lens's bar highlights nothing, which is correct
 * for a pushed screen beside the rail.
 *
 * Internal rather than private so a test can hold the bar and its routes
 * to their positional pairing, which is the contract that breaks
 * silently.
 *
 * @param lens The lens whose bar is shown
 * @param route The route currently rendered
 * @return Its tab's index, or -1 when the bar does not hold it
 */
internal fun tabIndexOf(lens: Lens?, route: String): Int {
    val owner = if (lens == Lens.TEACHER && route in MONEY_ROUTES) Destination.Verify.route else route
    return routesFor(lens).indexOf(owner)
}

/**
 * The home screen for one lens.
 *
 * **Every lens has a real home**, and none of them is another lens's. A
 * guardian sent to Batches is sent to an endpoint that requires a
 * `TeacherLens`; a person with no lens yet is sent to invitations, which
 * is lens-exempt on the server precisely so a fresh signup has somewhere
 * to land [BR1.3].
 *
 * **A teacher lands on Today** (v2, as the web does): the next class,
 * the payments to verify and what is owed are one glance. It is also the
 * first tab, so the start destination and tab 1 agree and Back from any
 * tab returns to Today rather than to Batches (audit P12).
 *
 * @param lens The chosen lens, or null when none is held
 * @return The route to start at
 */
internal fun homeFor(lens: Lens?): String =
    when (lens) {
        Lens.TEACHER -> Destination.Today.route
        Lens.CLASS_TEACHER -> Destination.MyClasses.route
        Lens.GUARDIAN -> Destination.GuardianHome.route
        // A student's own seats are what they came for (S1).
        Lens.STUDENT -> Destination.MyBatches.route
        null -> Destination.Invitations.route
    }

/**
 * Switch to a tab, as a tab rather than a push ([openTopLevel]).
 *
 * The destination comes from the same per-lens list the bar renders, so
 * a tab cannot navigate somewhere the bar does not show.
 *
 * @param index Which tab was chosen
 * @param lens The lens whose bar was tapped
 */
internal fun NavHostController.switchTab(index: Int, lens: Lens?) {
    val route = routesFor(lens).getOrNull(index) ?: return
    openTopLevel(route)
}

/**
 * The routes behind one lens's bar, positionally (v2, as the web's
 * `shell/nav.ts`):
 *
 * - teacher: Today · Batches · Students · **Money** · More — Money
 *   replaces Dues and opens on To verify;
 * - class teacher: My classes · My exams · My pay · More;
 * - student: My batches · Fees · More; guardian: Children · Fees · More;
 * - no role yet: Invitations · More (audit P2: More was unreachable).
 *
 * **Paired with [navDestinationsFor] by position, and that pairing is the
 * whole contract**: index 2 in the bar must be index 2 here, or a tap
 * opens the wrong screen. Asserted by a test that walks both.
 *
 * @param lens The lens whose bar is shown
 * @return One route per tab, in bar order
 */
internal fun routesFor(lens: Lens?): List<String> =
    when (lens) {
        Lens.TEACHER ->
            listOf(
                Destination.Today.route,
                Destination.Batches.route,
                Destination.Students.route,
                Destination.Verify.route,
                Destination.Profile.route,
            )
        Lens.CLASS_TEACHER ->
            listOf(
                Destination.MyClasses.route,
                Destination.MyExams.route,
                Destination.MyPay.route,
                Destination.Profile.route,
            )
        // **Invitations is a row in More, not a tab** (S4, G4): a thing
        // that happens a few times, not a place a person returns to.
        Lens.GUARDIAN ->
            listOf(
                Destination.GuardianHome.route,
                Destination.FamilyFees.route,
                Destination.Profile.route,
            )
        Lens.STUDENT ->
            listOf(
                Destination.MyBatches.route,
                Destination.FamilyFees.route,
                Destination.Profile.route,
            )
        null ->
            listOf(
                Destination.Invitations.route,
                Destination.Profile.route,
            )
    }

/**
 * What the Settings row does, or null where the session keeps no
 * settings and so draws no row.
 *
 * @param session The session's bindings
 * @param navController The app's controller
 * @return The opener, or null
 */
internal fun settingsOpener(session: SessionBinding, navController: NavHostController): (() -> Unit)? =
    if (session.settings == null) null else ({ navController.navigate(Destination.Settings.route) })
