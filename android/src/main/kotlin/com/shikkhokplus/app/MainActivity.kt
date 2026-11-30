package com.shikkhokplus.app

import kotlinx.coroutines.launch
import androidx.compose.runtime.rememberCoroutineScope
import com.shikkhokplus.app.core.session.offlineScope
import com.shikkhokplus.app.core.session.WorkspaceHolder
import com.shikkhokplus.app.core.session.PreferencesWorkspaceStore
import com.shikkhokplus.app.core.session.LocalWorkspaces
import android.content.Context
import androidx.compose.runtime.CompositionLocalProvider
import com.shikkhokplus.app.core.offline.LocalOfflineCopies
import com.shikkhokplus.app.core.offline.EncryptedOfflineStore
import com.shikkhokplus.app.core.offline.OfflineCopies
import androidx.compose.foundation.isSystemInDarkTheme
import com.shikkhokplus.app.core.designsystem.TextScale
import com.shikkhokplus.app.core.settings.SettingsHolder
import com.shikkhokplus.app.core.settings.AppLanguage
import com.shikkhokplus.app.core.settings.PreferencesSettingsStore
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.compose.rememberNavController
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.FullScreenLoader
import com.shikkhokplus.app.core.designsystem.ShikkhokTheme
import com.shikkhokplus.app.core.network.ApiClient
import com.shikkhokplus.app.core.queue.QueueStore
import com.shikkhokplus.app.core.queue.QueueKeys
import com.shikkhokplus.app.core.queue.ui.UnreadableWritesNotice
import com.shikkhokplus.app.core.network.HttpAttendanceRepository
import com.shikkhokplus.app.core.queue.keepDraining
import com.shikkhokplus.app.core.queue.QueueSync
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.Lifecycle
import androidx.compose.ui.platform.LocalLifecycleOwner
import com.shikkhokplus.app.core.session.Lens
import com.shikkhokplus.app.core.session.SessionViewModel
import com.shikkhokplus.app.core.session.ui.LensPickerScreen
import com.shikkhokplus.app.core.network.HttpProfileRepository
import com.shikkhokplus.app.feature.auth.SignupAddressViewModel
import com.shikkhokplus.app.feature.auth.ui.SignupAddressScreen
import com.shikkhokplus.app.core.network.EncryptedTokenStore
import com.shikkhokplus.app.core.network.HttpAuthRepository
import com.shikkhokplus.app.core.network.HttpSignupRepository
import com.shikkhokplus.app.core.network.TokenStore
import com.shikkhokplus.app.feature.mfa.MfaStatusHolder
import com.shikkhokplus.app.feature.mfa.PreferencesMfaPromptStore
import com.shikkhokplus.app.navigation.MfaOffer
import com.shikkhokplus.app.navigation.PasswordPromptFrame
import com.shikkhokplus.app.feature.auth.AuthUiState
import com.shikkhokplus.app.feature.auth.AuthViewModel
import com.shikkhokplus.app.core.notify.ui.OpenInboxEffect
import com.shikkhokplus.app.core.notify.ui.UnreadCheckEffects
import com.shikkhokplus.app.core.notify.AppForeground
import com.shikkhokplus.app.core.notify.UnreadNotifier
import com.shikkhokplus.app.core.notify.UnreadSchedule
import com.shikkhokplus.app.navigation.SessionBinding
import android.content.Intent
import com.shikkhokplus.app.navigation.ShikkhokNavHost
import com.shikkhokplus.app.navigation.FailedRecheckEffect
import com.shikkhokplus.app.navigation.RootRoute
import com.shikkhokplus.app.navigation.rootRouteFor
import com.shikkhokplus.app.navigation.HubReportLinkEffect
import com.shikkhokplus.app.feature.hublisting.report.ReportLink
import com.shikkhokplus.app.navigation.HubEnquiryLinkEffect
import com.shikkhokplus.app.feature.hubenquiry.EnquiryLink
import com.shikkhokplus.app.feature.account.ui.ChooseUsernameGate
import com.shikkhokplus.app.feature.account.ChooseUsernameViewModel
import com.shikkhokplus.app.core.network.HttpAccountRepository

/**
 * The single Activity, hosting the navigation graph.
 *
 * **The routing moved out.** This file previously carried navigation as
 * a nullable batch id and two booleans, with a note saying that shape
 * "is replaced the moment a third screen needs a real back stack". That
 * moment had already passed without anyone noticing: 23 screens were
 * built and three were reachable, so self-registration existed in the
 * binary and nothing could open it.
 *
 * The base URL comes from `BuildConfig`, set per build type:
 *
 * - **debug** defaults to `http://10.0.2.2:8000`, the emulator's route
 *   to the host machine. Override with `-PapiBaseUrl=...` for a
 *   physical phone on the same wifi, or for staging.
 * - **release** has **no default**, because every possible default is
 *   wrong: a developer's machine shipped to a phone, or a production
 *   host reached from a test build. An unconfigured release build says
 *   so on screen instead of failing with a network error.
 */
class MainActivity : ComponentActivity() {
    private var openInbox by mutableStateOf(false)

    /**
     * A hub page's "Report this page" App Link waiting to be opened, or
     * null. **Kept in the saved state**, unlike the inbox flag: a
     * signed-out reader signs in first, typing a code, and a rotation in
     * the middle of that must not lose where they were going.
     */
    private var pendingReport by mutableStateOf<ReportLink?>(null)

    /**
     * A public page's "Ask to join" App Link waiting to be opened, or null
     * [H5]. Held and saved exactly as [pendingReport] is, for the same
     * reason: a signed-out guardian signs in first.
     */
    private var pendingEnquiry by mutableStateOf<EnquiryLink?>(null)

    override fun onStart() {
        super.onStart()
        AppForeground.visible = true
    }

    override fun onStop() {
        AppForeground.visible = false
        super.onStop()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (UnreadNotifier.wantsInbox(intent)) openInbox = true
        ReportLink.from(intent.data, BuildConfig.APP_LINK_HOST)?.let { pendingReport = it }
        EnquiryLink.from(intent.data, BuildConfig.APP_LINK_HOST)?.let { pendingEnquiry = it }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        pendingReport?.let {
            outState.putString(STATE_REPORT_KIND, it.kind)
            outState.putString(STATE_REPORT_ID, it.id)
            outState.putBoolean(STATE_REPORT, true)
        }
        pendingEnquiry?.let {
            outState.putString(STATE_ENQUIRY_OWNER, it.owner)
            outState.putString(STATE_ENQUIRY_BATCH, it.batch)
            outState.putBoolean(STATE_ENQUIRY, true)
        }
    }

    // **The chosen language, before Android 13** [C-39]. From 13 on the
    // platform applies the per-app language itself and this is a no-op.
    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(AppLanguage.wrap(newBase))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // A fresh install opens in Bangla, once; see LanguageChoice.
        AppLanguage.applyFirstLaunchDefault(this)
        openInbox = UnreadNotifier.opensInboxOnCreate(intent, savedInstanceState)
        // A fresh launch reads the link; a recreated activity restores the
        // one still waiting, or none if it was already opened.
        pendingReport =
            if (savedInstanceState == null) {
                ReportLink.from(intent?.data, BuildConfig.APP_LINK_HOST)
            } else if (savedInstanceState.getBoolean(STATE_REPORT)) {
                ReportLink(
                    savedInstanceState.getString(STATE_REPORT_KIND),
                    savedInstanceState.getString(STATE_REPORT_ID),
                )
            } else {
                null
            }
        pendingEnquiry =
            if (savedInstanceState == null) {
                EnquiryLink.from(intent?.data, BuildConfig.APP_LINK_HOST)
            } else if (savedInstanceState.getBoolean(STATE_ENQUIRY)) {
                EnquiryLink(
                    savedInstanceState.getString(STATE_ENQUIRY_OWNER),
                    savedInstanceState.getString(STATE_ENQUIRY_BATCH),
                )
            } else {
                null
            }
        // This phone's own preferences (Settings): theme, text size and
        // the tray notifications. Read before the first frame so the app
        // opens in the theme the person chose rather than flashing to it.
        val settings = SettingsHolder(PreferencesSettingsStore(getSharedPreferences(SETTINGS_FILE, MODE_PRIVATE)))
        setContent {
            val chosen by settings.state.collectAsState()
            ShikkhokTheme(darkTheme = chosen.theme.isDark(isSystemInDarkTheme())) {
                TextScale(chosen.textSize.scale) {
                    Surface(
                        // **safeDrawing, not statusBars.** It covers the
                        // status bar, the navigation bar AND the display
                        // cutout, which is what a phone with a notch
                        // actually needs. Without this the first field
                        // rendered UNDER the status bar and was half
                        // hidden -- found on a real device, not in any
                        // test, because a test renders with no insets at
                        // all and passes either way.
                        modifier = Modifier.windowInsetsPadding(
                            WindowInsets.safeDrawing,
                        ),
                        color = MaterialTheme.colorScheme.background,
                    ) {
                        if (BuildConfig.API_BASE_URL.isBlank()) {
                            UnconfiguredNotice()
                        } else {
                            AppRoot(
                                openInbox = openInbox,
                                onInboxOpened = {
                                    UnreadNotifier.consume(intent)
                                    openInbox = false
                                },
                                pendingReport = pendingReport,
                                onReportOpened = { pendingReport = null },
                                pendingEnquiry = pendingEnquiry,
                                onEnquiryOpened = { pendingEnquiry = null },
                                settings = settings,
                            )
                        }
                    }
                }
            }
        }
    }

    private companion object {
        /** The preferences file Settings are kept in. */
        const val SETTINGS_FILE = "settings"

        /** Saved-state keys for a report link still waiting. */
        const val STATE_REPORT = "hub_report_pending"
        const val STATE_REPORT_KIND = "hub_report_kind"
        const val STATE_REPORT_ID = "hub_report_id"

        /** Saved-state keys for an enquiry link still waiting. */
        const val STATE_ENQUIRY = "hub_enquiry_pending"
        const val STATE_ENQUIRY_OWNER = "hub_enquiry_owner"
        const val STATE_ENQUIRY_BATCH = "hub_enquiry_batch"
    }
}

/**
 * What an unconfigured build shows.
 *
 * **Not a crash and not a network error.** A build with no backend
 * configured is a build mistake, and saying so is more useful than
 * letting it surface as "could not reach the server" — which sends
 * whoever sees it to look at the network.
 */
@Composable
private fun UnconfiguredNotice() {
    Column(Modifier.fillMaxWidth().padding(24.dp)) {
        Text("No backend configured", style = MaterialTheme.typography.titleMedium)
        Text(
            "This build was assembled without an API base URL. Rebuild " +
                "with -PapiBaseUrl=https://your-staging-host",
            Modifier.padding(top = 8.dp),
        )
    }
}

/** Where the chosen workspace is kept. */
private const val WORKSPACE_FILE = "workspace"

/** Where the answers to the two-step offer are kept. */
private const val MFA_OFFER_FILE = "mfa_offer"

/**
 * Builds the session-scoped dependencies and starts the graph.
 *
 * The token store and client are **remembered**, not rebuilt per
 * frame: recreating them on recomposition would discard the session on
 * every state change. The store instance must be the same one
 * throughout, which is why it is created here rather than inside the
 * graph.
 */
@Composable
private fun AppRoot(
    openInbox: Boolean,
    onInboxOpened: () -> Unit,
    pendingReport: ReportLink?,
    onReportOpened: () -> Unit,
    pendingEnquiry: EnquiryLink?,
    onEnquiryOpened: () -> Unit,
    settings: SettingsHolder,
) {
    val context = LocalContext.current
    val tokens = remember { EncryptedTokenStore.create(context) }
    // **Which workspace the teacher screens act on**, kept between
    // launches and checked by the server on every request. Read first,
    // because the queue, the offline copies and the client all ask it.
    val workspaces =
        remember {
            WorkspaceHolder(
                PreferencesWorkspaceStore(context.getSharedPreferences(WORKSPACE_FILE, Context.MODE_PRIVATE)),
            )
        }
    // **One queue for the whole app, not one per screen.** The pending
    // attendance writes are a single ordered list [BR3.5]; a store
    // built per route would split that list by screen, and a write
    // queued on one would be invisible to the retry on another.
    //
    // **Scoped to the signed-in account**, read from the token store on
    // every call: each screen and the drain see only that account's
    // writes, and nothing written under one account is ever sent under
    // another's token.
    val queue =
        remember {
            QueueStore(
                java.io.File(context.filesDir, "attendance-queue.json"),
                // Sealed with a Keystore key, as the tokens and offline
                // copies are [RC-8]; a failed Keystore falls back to a
                // key for this run only, never to plain text.
                QueueKeys.cipher(),
                currentAccount = tokens::accountId,
                // The workspace in effect when a write is made, never null
                // once the server has offered one, so a later switch does
                // not move a queued write.
                currentWorkspace = { workspaces.current() ?: workspaces.effective()?.ownerId },
            )
        }
    // **What the server said last, kept on the phone** for a screen opened
    // without a connection, and overwritten by every successful read.
    // Encrypted, scoped to the signed-in account, cleared at sign-out.
    val copies =
        remember {
            OfflineCopies(EncryptedOfflineStore.create(context), {
                offlineScope(tokens.accountId(), workspaces.current())
            })
        }
    // Queued writes that could not be read are said out loud, before
    // anything else, rather than vanishing with the file they were in.
    UnreadableWritesNotice(queue)
    // Raised from the network layer, off the main thread, when an
    // expired session could not be renewed; handled below by
    // `endLapsedSession`. A snapshot state is safe to write from any
    // thread, which is why it is the bridge.
    var sessionLapsed by remember { mutableStateOf(false) }
    val client =
        remember {
            ApiClient.build(
                BuildConfig.API_BASE_URL,
                tokenStore = tokens,
                onSessionEnded = { sessionLapsed = true },
                workspace = workspaces::current,
            )
        }
    val repository = remember { HttpAuthRepository(client = client, tokens = tokens) }
    val signOutScope = rememberCoroutineScope()
    // Which accounts on this phone answered the two-step offer, kept in
    // a plain preferences file of its own, as Settings keeps its own.
    val mfaOffers =
        remember {
            PreferencesMfaPromptStore(context.getSharedPreferences(MFA_OFFER_FILE, Context.MODE_PRIVATE))
        }

    // The replacement step checks names on the PUBLIC lookup: nobody is
    // signed in while a sign-up's code is being verified [W2 step 3].
    val authModel: AuthViewModel =
        viewModel { AuthViewModel(repository, HttpSignupRepository(client)::checkUsername) }
    val authState by authModel.state.collectAsState()

    // Try the stored token BEFORE anyone is asked for anything. Keyed
    // on Unit so it runs once per composition rather than on every
    // state change -- a refresh per recomposition would rotate the
    // token repeatedly and trip the server's reuse detection. An
    // offline start keeps the session (see `SessionResume`).
    LaunchedEffect(Unit) { authModel.resumeSession(repository::resume) }

    // **The session is checked BEFORE anything is routed.** Previously
    // `signedIn` was read before `resumeSession` had finished, so it was
    // always false: the graph started at the sign-in screen and jumped
    // to the home screen a second or two later once the refresh landed.
    // A returning teacher saw a login screen they never had to use.
    //
    // Now the ViewModel starts at `Restoring`, the app shows the brand
    // loader, and the graph is not built until the answer is known — so
    // the start destination is correct on the first frame and there is
    // nothing to jump away from.
    if (authState is AuthUiState.Restoring) {
        FullScreenLoader(label = stringResource(R.string.auth_restoring))
        return
    }

    // **Live, not remembered.** An earlier draft of this line read
    // `remember { ... }`, which pins the value to the FIRST
    // composition -- so a person who signs in during this session
    // stayed `false` here, the lens was never resolved, and a teacher
    // who had just entered their code got the lens-free bar.
    //
    // The NavHost below still takes a remembered value for its start
    // destination, and must: a live value THERE rebuilds the graph and
    // discards the back stack. The two uses genuinely differ.
    val signedIn = authState is AuthUiState.SignedIn

    // **The lens is resolved BEFORE the graph is built**, behind the
    // loader already showing. Routing everyone to the teacher home
    // and correcting a second later would be the same flash this file
    // already fixed once for the sign-in screen -- except worse,
    // because the wrong screen here is one the server refuses.
    val sessionModel: SessionViewModel =
        viewModel { SessionViewModel(HttpProfileRepository(client), workspaces) }
    val sessionState by sessionModel.state.collectAsState()

    // Only for someone who IS signed in: a signed-out person has no
    // token, so asking would be a guaranteed 401 before the OTP
    // screen. Keyed on `signedIn` so it fires again the moment someone
    // signs in mid-session, which is the whole reason that value is
    // live rather than remembered.
    LaunchedEffect(signedIn) { if (signedIn) sessionModel.resolve() }

    // **A failed account read is re-read quietly while the app is in
    // front** [NFR3.13]: the username flag is unknown until it succeeds,
    // and a read saying `true` replaces the lens-free graph with the gate.
    if (signedIn) FailedRecheckEffect(sessionState, sessionModel::recheck)

    // **One way to end a session by choice, used by sign-out, deletion
    // and the choose-username gate.** It discards this account's unsent
    // writes -- which the sign-out dialog has already counted out loud --
    // wipes the stored tokens and returns to sign-in. Declared before the
    // routing below because the gate, which returns early, needs it.
    //
    // **The queue is cleared FIRST, and the order is load-bearing.**
    // `clear` discards the signed-in account's items, and the store
    // learns who that is from the tokens; cleared second, it would find
    // nobody signed in and discard nothing.
    val endSession = {
        // Read before clearing, then revoked on the server without waiting:
        // sign-out never depends on the network [audit C-21].
        revokeOnServer(signOutScope, repository, tokens)
        UnreadSchedule.stop(context)
        copies.clear()
        queue.clear()
        workspaces.clear()
        tokens.clear()
        authModel.signOut()
    }

    // **One value routes, so one frame cannot disagree with itself**
    // [FR5.2, NFR3.12]: the gate, the picker and the graph are all chosen
    // from the session state by `rootRouteFor`. Signed out is the
    // lens-free graph, which starts at sign-in.
    // **Sign-up step 5, the optional address** (v2): once, for a
    // brand-new account, before anything else opens; never for a number
    // that already had an account.
    val addressDue by authModel.addressStepDue.collectAsState()
    if (signedIn && addressDue) {
        SignupAddressRoot(client, onDone = authModel::addressStepDone)
        return
    }

    val route = if (signedIn) rootRouteFor(sessionState) else RootRoute.Graph(lens = null, multiLens = false)
    if (route !is RootRoute.Graph) {
        OutsideGraphRoot(route, client, tokens, sessionModel, endSession)
        return
    }
    // **No lens is not a failure.** A fresh signup holds no seat until a
    // teacher adds them, and the graph sends a null lens to invitations --
    // which is lens-exempt on the server for exactly this case [BR1.3]. A
    // failure also routes to the lens-free home rather than stranding the
    // person on an error page.
    val lens: Lens? = route.lens
    // Whether there is anything to switch TO: only the picker's own list
    // knew, so a person with one lens is offered nothing.
    val multiLens = route.multiLens

    // **The queue drains while the app is open and someone is signed
    // in.** It was built and never started, so attendance saved offline
    // or after a failed send never left the phone [BR3.1]. Keyed on
    // `signedIn` so it starts at sign-in and stops at sign-out; scoped
    // to STARTED so it never runs in the background.
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(signedIn) {
        if (signedIn) {
            val sync = QueueSync(queue, HttpAttendanceRepository(client)::submit)
            lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
                keepDraining(sync, queue)
            }
        }
    }

    // **The 15-minute unread check runs only while signed in**, and the
    // notification permission is asked once, after sign-in; a refusal is
    // remembered and not asked again. The tray entry is cleared whenever
    // the app comes to the front.
    // Off in Settings, the tray stays quiet; the inbox still fills.
    val notificationsOn = settings.state.collectAsState().value.notifications
    UnreadCheckEffects(signedIn, notificationsOn)

    // **A session the server ended keeps its unsent writes.** Nobody
    // chose this and nothing told them, so discarding their attendance
    // here was a silent loss; the items stay bound to their account and
    // drain when it signs back in, and no other account can see or send
    // them. The renewal has already cleared the tokens.
    val endLapsedSession = {
        UnreadSchedule.stop(context)
        tokens.clear()
        authModel.signOut()
    }

    // **A session the server will not renew ends here, cleanly.** Left
    // signed in with a dead credential, every screen fails and nothing
    // says why; ending it routes to sign-in, as sign-out does.
    LaunchedEffect(sessionLapsed) {
        if (sessionLapsed) {
            endLapsedSession()
            sessionLapsed = false
        }
    }

    // **Keyed on `signedIn`, so a session change rebuilds the graph.**
    // Only then: within a session the start destination is still read
    // once, for the reason below. When a session ends, every screen and
    // ViewModel holding the old account's data is discarded with the
    // back stack, rather than left one Back press away.
    key(signedIn) {
        CompositionLocalProvider(LocalOfflineCopies provides copies, LocalWorkspaces provides workspaces) {
            val navController = rememberNavController()
            // **One two-step status per session**, inside the session key:
            // a new sign-in starts knowing nothing, so one account's
            // "Recommended" mark never shows on another's More.
            val mfaStatus = remember { MfaStatusHolder() }

            // **The prompt to set a password, for an account from before
            // passwords**, on the home screen and on More until the server
            // says it has one.
            val passwordMissing by sessionModel.passwordMissing.collectAsState()
            PasswordPromptFrame(signedIn, passwordMissing, lens, navController) {
                ShikkhokNavHost(
                    client = client,
                    queue = queue,
                    session =
                        SessionBinding(
                            lens = lens,
                            onSwitch = if (multiLens) sessionModel::switchLens else null,
                            onLensesChanged = sessionModel::refreshLenses,
                            onEndSession = endSession,
                            unsentWrites = { queue.read().size },
                            settings = settings,
                            mfaStatus = mfaStatus,
                            tokens = tokens,
                            onPasswordSet = sessionModel::passwordSet,
                        ),
                    // Read ONCE per session. A live value here would rebuild the
                    // whole NavHost on every change, discarding the back stack.
                    signedIn = remember { signedIn },
                    navController = navController,
                    authModel = authModel,
                )
            }

            OpenInboxEffect(navController, openInbox && signedIn, onInboxOpened)

            // A hub page's report link, once someone is signed in to report as.
            HubReportLinkEffect(navController, signedIn, pendingReport, onReportOpened)
            // A public page's "Ask to join" link, likewise [H5].
            HubEnquiryLinkEffect(navController, signedIn, pendingEnquiry, onEnquiryOpened)

            // The one-time two-step offer [0028], for a signed-in account
            // the server recommends it for. Asked once per account here.
            MfaOffer(signedIn, client, navController, mfaStatus, mfaOffers, tokens::accountId)
        }
    }
}

/**
 * What the root composes for a signed-in session outside the graph
 * [FR5.2]: the loader, the gate or the picker.
 *
 * @param route Where `rootRouteFor` sent the session; a graph route
 *   composes nothing here, because the caller builds the graph itself
 * @param client The authenticated HTTP client
 * @param tokens The token store
 * @param sessionModel The session, for the picker's choice and the gate
 * @param endSession The app's one way to end a session by choice
 */
/**
 * Sign-up step 5 as the root composes it: the optional address, saved
 * through the profile route, and then the home.
 *
 * @param client The authenticated HTTP client
 * @param onDone Called once it is finished or skipped
 */
@Composable
private fun SignupAddressRoot(client: io.ktor.client.HttpClient, onDone: () -> Unit) {
    val model: SignupAddressViewModel =
        viewModel(key = "signup-address") {
            val profile = HttpProfileRepository(client)
            SignupAddressViewModel { address -> profile.save(selfName = null, address = address) }
        }
    val state by model.state.collectAsState()
    LaunchedEffect(state.done) { if (state.done) onDone() }
    SignupAddressScreen(state = state, onEdit = model::edit, onFinish = model::finish, onSkip = model::skip)
}

@Composable
private fun OutsideGraphRoot(
    route: RootRoute,
    client: io.ktor.client.HttpClient,
    tokens: TokenStore,
    sessionModel: SessionViewModel,
    endSession: () -> Unit,
) {
    when (route) {
        RootRoute.Loader -> FullScreenLoader(label = stringResource(R.string.auth_restoring))

        // **Before the picker and before everything else** [FR5.2].
        // Nothing of the graph is composed: no home, no More, no
        // prompts. Like the picker it is not a back-stack entry, so
        // Back leaves the app and reopening it resolves the account
        // and shows the gate again.
        RootRoute.Gate -> UsernameGateRoot(client, tokens, sessionModel, endSession)

        // **The person chooses, because the server sends no default**
        // [TC-11, D-2]. Not a back-stack entry: Back from the home
        // screen leaves the app rather than returning to a choice
        // already made.
        is RootRoute.Picker ->
            LensPickerScreen(options = route.options, onChoose = sessionModel::choose, onSignOut = endSession)

        is RootRoute.Graph -> Unit
    }
}

/**
 * The choose-username gate as the root composes it [FR5.2, W4].
 *
 * Its ViewModel is keyed on the account, so a later account's gate never
 * inherits this one's finished state; a 200 lifts the gate through the
 * session, and so does a re-read after another device chose first.
 *
 * @param client The authenticated HTTP client
 * @param tokens The token store, for the account calls and the key
 * @param sessionModel The session the gate is lifted through
 * @param endSession The app's one way to end a session by choice
 */
@Composable
private fun UsernameGateRoot(
    client: io.ktor.client.HttpClient,
    tokens: TokenStore,
    sessionModel: SessionViewModel,
    endSession: () -> Unit,
) {
    val gate: ChooseUsernameViewModel =
        viewModel(key = "choose-username-${tokens.accountId()}") {
            ChooseUsernameViewModel(
                repository = HttpAccountRepository(client, tokens),
                onChosen = sessionModel::usernameChosen,
                reread = sessionModel::recheckNow,
            )
        }
    val gateState by gate.state.collectAsState()
    val gateHint by gate.availability.state.collectAsState()
    ChooseUsernameGate(
        state = gateState,
        availability = gateHint,
        onEdited = gate::edited,
        onSubmit = gate::submit,
        onRetry = gate::retry,
        onSignOut = endSession,
    )
}

/**
 * Revoke the session on the server without waiting for it [audit C-21].
 *
 * The refresh token is read here, before the caller clears the store,
 * and the request runs on its own: sign-out never depends on the network.
 *
 * @param scope Where the request runs
 * @param repository The auth repository that sends it
 * @param tokens The store still holding the session
 */
private fun revokeOnServer(
    scope: kotlinx.coroutines.CoroutineScope,
    repository: HttpAuthRepository,
    tokens: TokenStore,
) {
    val held = tokens.refreshToken() ?: return
    scope.launch { repository.logout(held) }
}
