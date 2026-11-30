package com.shikkhokplus.app.navigation

import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.shikkhokplus.app.core.designsystem.NavLayout
import com.shikkhokplus.app.core.designsystem.ShikkhokTheme
import com.shikkhokplus.app.core.designsystem.TAG_BOTTOM_NAV
import com.shikkhokplus.app.core.designsystem.TAG_NAV_RAIL
import com.shikkhokplus.app.core.designsystem.TAG_NAV_RAIL_LABELLED
import com.shikkhokplus.app.core.designsystem.TAG_URGENT_COUNT
import com.shikkhokplus.app.core.designsystem.navLayoutFor
import com.shikkhokplus.app.core.network.ApiClient
import com.shikkhokplus.app.core.network.TokenStore
import com.shikkhokplus.app.core.session.Lens
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/**
 * The shell around the graph (v2): who sees which tabs, as a bar or a
 * rail, and where Back from a tab goes.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w1400dp-h900dp")
class AppShellTest {

    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val client =
        ApiClient.build(
            "https://staging.example",
            MockEngine { request ->
                if (request.url.encodedPath == "/v1/claims/queue/count") {
                    respond(
                        """{"pending":4}""",
                        HttpStatusCode.OK,
                        headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()),
                    )
                } else {
                    respond("", HttpStatusCode.ServiceUnavailable)
                }
            },
            TokenStore.InMemory().apply { save("a", "r") },
        )

    private lateinit var nav: NavHostController

    private fun render(width: Dp, lens: Lens? = Lens.TEACHER, start: String = homeFor(lens)) {
        compose.setContent {
            ShikkhokTheme {
                Box(Modifier.size(width, 800.dp)) {
                    nav = rememberNavController()
                    AppShell(client, lens, signedIn = true, navController = nav) {
                        NavHost(nav, startDestination = start) {
                            topLevelRoutesFor(lens).forEach { route -> composable(route) { Text("screen $route") } }
                            composable("pushed") { Text("a pushed screen") }
                        }
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun `the breakpoints are the design's`() {
        // Phone under 600dp, icon rail to 1199dp, labelled rail from 1200dp.
        assertEquals(NavLayout.BOTTOM_BAR, navLayoutFor(DpSize(599.dp, 800.dp)))
        assertEquals(NavLayout.RAIL, navLayoutFor(DpSize(600.dp, 800.dp)))
        assertEquals(NavLayout.RAIL, navLayoutFor(DpSize(1199.dp, 800.dp)))
        assertEquals(NavLayout.LABELLED_RAIL, navLayoutFor(DpSize(1200.dp, 800.dp)))
    }

    @Test
    fun `a phone shows the bottom bar on a tab and hides it on a pushed screen`() {
        render(390.dp)
        compose.onNodeWithTag(TAG_BOTTOM_NAV).assertIsDisplayed()
        compose.onNodeWithTag("nav_tab_today").assertIsSelected()

        compose.runOnIdle { nav.navigate("pushed") }
        compose.waitForIdle()
        compose.onNodeWithText("a pushed screen").assertIsDisplayed()
        assertEquals(0, compose.onAllNodesWithTag(TAG_BOTTOM_NAV).fetchSemanticsNodes().size)
    }

    @Test
    fun `a tablet shows the icon rail instead of the bar`() {
        render(800.dp)
        compose.onNodeWithTag(TAG_NAV_RAIL).assertIsDisplayed()
        assertEquals(0, compose.onAllNodesWithTag(TAG_BOTTOM_NAV).fetchSemanticsNodes().size)
    }

    @Test
    fun `a wide window shows the labelled rail`() {
        render(1300.dp)
        compose.onNodeWithTag(TAG_NAV_RAIL_LABELLED).assertIsDisplayed()
        assertEquals(0, compose.onAllNodesWithTag(TAG_NAV_RAIL).fetchSemanticsNodes().size)
    }

    @Test
    fun `the Money tab carries the server's to-verify count, spoken in words`() {
        render(390.dp)
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithTag(TAG_URGENT_COUNT, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()
        }
        compose
            .onNodeWithTag(TAG_URGENT_COUNT, useUnmergedTree = true)
            .assertContentDescriptionEquals("4 payments to verify")
    }

    @Test
    fun `Money opens on To verify, and Back from any tab returns to Today`() {
        // Audit P12: Back used to pop to Batches, the old start destination.
        render(390.dp)
        compose.onNodeWithTag("nav_tab_money").performClick()
        compose.waitForIdle()
        assertEquals(Destination.Verify.route, nav.currentDestination?.route)

        compose.onNodeWithTag("nav_tab_batches").performClick()
        compose.waitForIdle()
        compose.runOnIdle { nav.popBackStack() }
        compose.waitForIdle()
        assertEquals(Destination.Today.route, nav.currentDestination?.route)
    }

    @Test
    fun `a Money segment keeps the Money tab lit`() {
        render(390.dp)
        compose.runOnIdle { nav.openTopLevel(Destination.Dues.route) }
        compose.waitForIdle()
        compose.onNodeWithTag("nav_tab_money").assertIsSelected()
        compose.onNodeWithTag(TAG_BOTTOM_NAV).assertIsDisplayed()
    }

    @Test
    fun `the Money segments switch between Verify, Dues and This month with the count`() {
        compose.setContent {
            ShikkhokTheme {
                Box(Modifier.size(390.dp, 800.dp)) {
                    nav = rememberNavController()
                    AppShell(client, Lens.TEACHER, signedIn = true, navController = nav) {
                        NavHost(nav, startDestination = Destination.Today.route) {
                            topLevelRoutesFor(Lens.TEACHER).forEach { route ->
                                composable(route) {
                                    androidx.compose.foundation.layout.Column {
                                        if (route in MONEY_ROUTES) MoneySegments(nav, route) else Text("screen $route")
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        compose.onNodeWithTag("nav_tab_money").performClick()
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithText("To verify (4)").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithTag(MONEY_SEGMENT_TAGS[1]).performClick()
        compose.waitForIdle()
        assertEquals(Destination.Dues.route, nav.currentDestination?.route)
        compose.onNodeWithTag(MONEY_SEGMENT_TAGS[2]).performClick()
        compose.waitForIdle()
        assertEquals(Destination.Collections.route, nav.currentDestination?.route)
        compose.runOnIdle { nav.popBackStack() }
        compose.waitForIdle()
        assertEquals(Destination.Today.route, nav.currentDestination?.route)
    }

    @Test
    fun `a person with no role can reach More`() {
        // Audit P2: the lens-free home had no bar and no way to More.
        render(390.dp, lens = null)
        compose.onNodeWithTag("nav_tab_invitations").assertIsSelected()
        compose.onNodeWithTag("nav_tab_more").performClick()
        compose.waitForIdle()
        assertEquals(Destination.Profile.route, nav.currentDestination?.route)
    }

    @Test
    fun `a family lens has a bar with Fees`() {
        render(390.dp, lens = Lens.GUARDIAN)
        compose.onNodeWithTag("nav_tab_children").assertIsSelected()
        compose.onNodeWithTag("nav_tab_fees").performClick()
        compose.waitForIdle()
        assertEquals(Destination.FamilyFees.route, nav.currentDestination?.route)
    }
}
