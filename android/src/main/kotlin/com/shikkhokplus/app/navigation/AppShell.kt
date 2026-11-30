package com.shikkhokplus.app.navigation

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.DpSize
import androidx.navigation.NavHostController
import androidx.navigation.compose.currentBackStackEntryAsState
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.BottomNav
import com.shikkhokplus.app.core.designsystem.LocalNavLayout
import com.shikkhokplus.app.core.designsystem.LocalTopBarActions
import com.shikkhokplus.app.core.designsystem.NavDestination
import com.shikkhokplus.app.core.designsystem.NavLayout
import com.shikkhokplus.app.core.designsystem.SegmentedTabs
import com.shikkhokplus.app.core.designsystem.ShikkhokLabelledRail
import com.shikkhokplus.app.core.designsystem.ShikkhokNavRail
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.navLayoutFor
import com.shikkhokplus.app.core.network.HttpVerifyCountRepository
import com.shikkhokplus.app.core.session.Lens
import io.ktor.client.HttpClient

/**
 * The app's frame around the navigation graph: the lens's tabs, drawn as
 * a bottom bar on a phone and a rail on a tablet (v2, matching the web's
 * `shell/nav.ts`).
 *
 * **One place draws the tabs.** Each screen used to draw its own bar, so
 * a tab whose screen had no `bottomBar` slot (Verify, the family Fees) had
 * none, and a wide window could not swap the bar for a rail. The shell
 * now draws it once:
 *
 * - **Phone** (under 600dp): the bottom bar, on a top-level screen only —
 *   a pushed screen shows no tabs, because tapping one would leave a
 *   half-finished task behind the bar.
 * - **Tablet** (600–1199dp): an 88dp icon rail at the start, on every
 *   signed-in screen, as the web's rail is: the content beside it moves
 *   less than a rail that came and went.
 * - **1200dp and wider**: the labelled rail.
 *
 * Signed out (sign-in, sign-up) there are no tabs at all.
 *
 * @param client The authenticated HTTP client, for the to-verify count
 * @param lens The lens in use, or null when none is held
 * @param signedIn Whether a session exists
 * @param navController The app's controller
 * @param content The navigation graph
 */
@Composable
internal fun AppShell(
    client: HttpClient,
    lens: Lens?,
    signedIn: Boolean,
    navController: NavHostController,
    content: @Composable () -> Unit,
) {
    val entry by navController.currentBackStackEntryAsState()
    val route = entry?.destination?.route
    val counter = remember(client) { VerifyCountModel(HttpVerifyCountRepository(client)) }
    val countState by counter.state.collectAsState()
    val verifyCount = (countState as? VerifyCountState.Known)?.count?.takeIf { lens == Lens.TEACHER }

    // Re-asked on every move between top-level screens, as the web
    // re-asks on every route change: approving a payment on Verify drops
    // it from the badge when the teacher moves on.
    LaunchedEffect(route, lens, signedIn) {
        if (signedIn && countsFor(lens, route)) counter.refresh()
    }

    val chrome = signedIn && route != null && route !in signedOutRoutes
    val tabs = navDestinationsFor(lens, verifyCount)
    val selected = route?.let { tabIndexOf(lens, it) } ?: -1
    val onSelect: (Int) -> Unit = { navController.switchTab(it, lens) }

    BoxWithConstraints(Modifier.fillMaxSize()) {
        val layout = navLayoutFor(DpSize(maxWidth, maxHeight))
        CompositionLocalProvider(LocalNavLayout provides layout, LocalVerifyCount provides verifyCount) {
            val barShown = chrome && route in topLevelRoutesFor(lens)
            ShellFrame(
                layout = layout,
                chrome = chrome,
                bar = { if (barShown) BottomNav(destinations = tabs, selectedIndex = selected, onSelect = onSelect) },
                rail = {
                    if (layout == NavLayout.LABELLED_RAIL) {
                        ShikkhokLabelledRail(tabs, selected, onSelect)
                    } else {
                        ShikkhokNavRail(tabs, selected, onSelect)
                    }
                },
                content = content,
            )
        }
    }
}

/**
 * Whether the to-verify count is worth asking for on this route: a
 * teacher, on one of their top-level screens.
 *
 * @param lens The lens in use
 * @param route The current route
 * @return Whether to ask
 */
private fun countsFor(lens: Lens?, route: String?): Boolean =
    lens == Lens.TEACHER && route != null && route in topLevelRoutesFor(lens)

/**
 * The frame itself: the content with the bar under it, or the rail
 * beside it.
 *
 * @param layout Which navigation the width calls for
 * @param chrome Whether tabs belong here at all (signed in)
 * @param bar The phone's bar, drawn under the content
 * @param rail The tablet's rail, drawn before the content
 * @param content The graph
 */
@Composable
private fun ShellFrame(
    layout: NavLayout,
    chrome: Boolean,
    bar: @Composable () -> Unit,
    rail: @Composable () -> Unit,
    content: @Composable () -> Unit,
) {
    when {
        layout == NavLayout.BOTTOM_BAR ->
            Column(Modifier.fillMaxSize()) {
                Box(Modifier.weight(1f)) { content() }
                bar()
            }
        !chrome -> Box(Modifier.fillMaxSize()) { content() }
        else ->
            Row(Modifier.fillMaxSize()) {
                rail()
                Box(Modifier.weight(1f)) { content() }
            }
    }
}

/** Routes with no tabs: a signed-out person has no lens to navigate. */
private val signedOutRoutes = setOf(Destination.Auth.route, Destination.Signup.route)

/**
 * A top-level screen's chrome: the notifications bell at the end of its
 * app bar (v2: "consistent in the top app bar on every top-level screen").
 *
 * Wrapped around each top-level route's content by the route itself, so a
 * pushed screen — outside the wrapper — never shows it, and a test that
 * renders one route alone sees exactly what the app shows.
 *
 * @param client The authenticated HTTP client, for the unread count
 * @param navController The app's controller
 * @param content The route's screen
 */
@Composable
internal fun TopLevel(
    client: HttpClient,
    navController: NavHostController,
    content: @Composable () -> Unit,
) {
    CompositionLocalProvider(
        LocalTopBarActions provides { InboxBellFor(client) { navController.navigate(Destination.Inbox.route) } },
        content = content,
    )
}

/** The Money segments' test tags, in order. Not user-visible text. */
internal val MONEY_SEGMENT_TAGS: List<String> = listOf("money_seg_verify", "money_seg_dues", "money_seg_month")

/**
 * The Money tab's segments (v2): **To verify (n) · Dues · This month**.
 *
 * Each segment is its own route — Verify, Dues and Collections, the
 * existing screens — so Back and a notification both land on the right
 * one, as on the web. Switching is a tab switch, not a push: Back from
 * any segment goes to Today.
 *
 * @param navController The app's controller
 * @param current Which segment's route is showing
 */
@Composable
internal fun ColumnScope.MoneySegments(navController: NavHostController, current: String) {
    val count = LocalVerifyCount.current
    SegmentedTabs(
        options =
            listOf(
                count?.let { stringResource(R.string.money_tab_verify_count, it.toString()) }
                    ?: stringResource(R.string.money_tab_verify),
                stringResource(R.string.money_tab_dues),
                stringResource(R.string.money_tab_month),
            ),
        selectedIndex = MONEY_ROUTES.indexOf(current),
        onSelect = { index -> MONEY_ROUTES.getOrNull(index)?.let { navController.openTopLevel(it) } },
        tags = MONEY_SEGMENT_TAGS,
        modifier = Modifier.padding(bottom = Spacing.tight),
    )
}

/**
 * The routes the teacher's Money tab owns, in segment order. The tab
 * opens on the first.
 */
internal val MONEY_ROUTES: List<String> =
    listOf(Destination.Verify.route, Destination.Dues.route, Destination.Collections.route)

/**
 * Every route that is a top-level screen for this lens: its tabs, plus,
 * for a teacher, the Money tab's other two segments.
 *
 * @param lens The lens in use, or null
 * @return The routes
 */
internal fun topLevelRoutesFor(lens: Lens?): Set<String> =
    routesFor(lens).toSet() + if (lens == Lens.TEACHER) MONEY_ROUTES else emptyList()

/**
 * Open a top-level screen as a tab rather than a push.
 *
 * **`popUpTo` the start destination, `saveState`, `launchSingleTop`,
 * `restoreState`**, as a tab switch: Back from any tab goes to the lens's
 * home (Today for a teacher, audit P12), and tapping between tabs does
 * not grow the back stack.
 *
 * @param route The top-level route
 */
internal fun NavHostController.openTopLevel(route: String) {
    if (currentDestination?.route == route) return
    navigate(route) {
        popUpTo(graph.startDestinationId) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }
}

/**
 * Open a route from somewhere that is not a tab — a notification, a card
 * on Today — as a tab when it is one, and as a push otherwise.
 *
 * @param route The route
 * @param lens The lens in use, or null
 */
internal fun NavHostController.openRoute(route: String, lens: Lens?) {
    if (route in topLevelRoutesFor(lens)) openTopLevel(route) else navigate(route)
}

/**
 * The lens's tabs for the bar and the rail, paired by position with
 * [routesFor].
 *
 * Icons follow the web's (`nav.ts`): home, layers, users, wallet, more,
 * and for the other lenses check, people and mail, so no two tabs of one
 * bar share an icon.
 *
 * @param lens The lens whose tabs to build
 * @param verifyCount The server's to-verify count, for the Money badge
 * @return The tabs
 */
@Composable
internal fun navDestinationsFor(lens: Lens?, verifyCount: Int?): List<NavDestination> {
    val more = tab(R.string.nav_more, R.drawable.ic_nav_more, "nav_tab_more")
    return when (lens) {
        Lens.TEACHER ->
            listOf(
                tab(R.string.nav_today, R.drawable.ic_nav_today, "nav_tab_today"),
                tab(R.string.nav_batches, R.drawable.ic_nav_batches, "nav_tab_batches"),
                tab(R.string.nav_students, R.drawable.ic_person, "nav_tab_students"),
                tab(R.string.nav_money, R.drawable.ic_nav_dues, "nav_tab_money").copy(
                    badge = verifyCount,
                    badgeDescription =
                        verifyCount?.let { pluralStringResource(R.plurals.nav_verify_count, it, it) },
                ),
                more,
            )
        Lens.CLASS_TEACHER ->
            listOf(
                tab(R.string.nav_my_classes, R.drawable.ic_nav_batches, "nav_tab_my_classes"),
                tab(R.string.nav_my_exams, R.drawable.ic_nav_check, "nav_tab_my_exams"),
                tab(R.string.nav_my_pay, R.drawable.ic_nav_dues, "nav_tab_my_pay"),
                more,
            )
        Lens.STUDENT ->
            listOf(
                tab(R.string.nav_my_batches, R.drawable.ic_nav_batches, "nav_tab_my_batches"),
                tab(R.string.nav_fees, R.drawable.ic_nav_dues, "nav_tab_fees"),
                more,
            )
        Lens.GUARDIAN ->
            listOf(
                tab(R.string.nav_children, R.drawable.ic_nav_people, "nav_tab_children"),
                tab(R.string.nav_fees, R.drawable.ic_nav_dues, "nav_tab_fees"),
                more,
            )
        null ->
            listOf(
                tab(R.string.nav_invitations, R.drawable.ic_nav_mail, "nav_tab_invitations"),
                more,
            )
    }
}

/**
 * One tab.
 *
 * @param label The label's string resource
 * @param icon The icon's drawable resource
 * @param tag The test tag
 * @return The destination
 */
@Composable
private fun tab(label: Int, icon: Int, tag: String): NavDestination =
    NavDestination(
        label = stringResource(label),
        icon = androidx.compose.ui.res.painterResource(icon),
        tag = tag,
    )
