package com.shikkhokplus.app.navigation

import androidx.compose.foundation.layout.Column
import androidx.compose.material3.Text
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.shikkhokplus.app.core.designsystem.ShikkhokTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/** The Money tab's tools (audit P11): each opens its screen as a push. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class MoneyToolsTest {

    @get:Rule
    val compose = createComposeRule()

    @Test
    fun `each tool opens its screen over the money segment`() {
        lateinit var nav: NavHostController
        compose.setContent {
            ShikkhokTheme {
                nav = rememberNavController()
                NavHost(nav, startDestination = Destination.Verify.route) {
                    composable(Destination.Verify.route) { Column { MoneyTools(nav) } }
                    composable(Destination.Expenses.route) { Text("expenses screen") }
                    composable(Destination.MoneySummary.route) { Text("summary screen") }
                    composable(Destination.PaymentMethods.route) { Text("methods screen") }
                }
            }
        }

        listOf("expenses screen", "summary screen", "methods screen").forEachIndexed { index, screen ->
            compose.onNodeWithTag(MONEY_TOOL_TAGS[index]).performClick()
            compose.onNodeWithText(screen).assertExists()
            compose.runOnIdle { nav.popBackStack() }
            compose.waitForIdle()
            assertEquals(Destination.Verify.route, nav.currentDestination?.route)
        }
    }
}
