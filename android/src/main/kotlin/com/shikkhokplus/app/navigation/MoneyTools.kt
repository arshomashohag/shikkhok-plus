package com.shikkhokplus.app.navigation

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.rememberScrollState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.navigation.NavHostController
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.TextAction

/** The Money tab's tool links, in order. Not user-visible text. */
internal val MONEY_TOOL_TAGS: List<String> = listOf("money_tool_expenses", "money_tool_summary", "money_tool_methods")

/**
 * The Money tab's tools (v2, audit P11): Expenses, Summary and Payment
 * methods one tap from every Money segment, rather than only from a long
 * More list. Each opens as a push, so Back returns to the segment.
 *
 * Extra fees belong to a batch and stay on its screen: there is no
 * all-batches extra-fee list to link to.
 *
 * @param navController The app's controller
 */
@Composable
internal fun MoneyTools(navController: NavHostController) {
    Row(
        Modifier.horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(Spacing.tight),
    ) {
        listOf(
            R.string.expenses_title to Destination.Expenses.route,
            R.string.summary_title to Destination.MoneySummary.route,
            R.string.payment_methods_title to Destination.PaymentMethods.route,
        ).forEachIndexed { index, (label, route) ->
            TextAction(
                stringResource(label),
                { navController.navigate(route) },
                Modifier.testTag(MONEY_TOOL_TAGS[index]),
            )
        }
    }
}
