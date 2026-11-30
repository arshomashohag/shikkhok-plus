package com.shikkhokplus.app.feature.batchdetail.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.Reach
import com.shikkhokplus.app.core.designsystem.SecondaryButton
import com.shikkhokplus.app.core.designsystem.ShikkhokCard
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.asHeading

/** The Fees tab's "this month" row. Not user-visible text. */
const val TAG_FEES_TAB_MONTH: String = "fees_tab_month"

/** The Fees tab's extra-fees row. */
const val TAG_FEES_TAB_EXTRA: String = "fees_tab_extra"

/** The Fees tab's "Raise fee". */
const val TAG_FEES_TAB_RAISE: String = "fees_tab_raise"

/**
 * The Fees tab (T-Batch-Fees-M): the way into this batch's money.
 *
 * **The money screens are the Money area's**, so this tab opens them
 * rather than drawing a second copy: the month's collection for this
 * batch (who paid, who is late, what is waiting to be verified, as the
 * ledger says), and the exam and other fees, which moved here from the
 * 28dp chip under the title (audit P8, P11). Every figure stays on those
 * screens, read from the server.
 *
 * @param onMonth Opens this month's fees for the batch
 * @param onExtraFees Opens the batch's exam and other fees
 * @param onRaiseFee Starts a new extra fee
 */
@Composable
fun FeesTab(onMonth: () -> Unit, onExtraFees: () -> Unit, onRaiseFee: () -> Unit) {
    Column(
        Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(top = Spacing.tight),
        verticalArrangement = Arrangement.spacedBy(Spacing.screen),
    ) {
        ShikkhokCard {
            LinkRow(
                title = stringResource(R.string.batch_fees_month),
                body = stringResource(R.string.batch_fees_month_body),
                tag = TAG_FEES_TAB_MONTH,
                onClick = onMonth,
            )
        }
        Text(
            stringResource(R.string.extra_fees_open),
            style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
            modifier = Modifier.asHeading(),
        )
        ShikkhokCard {
            LinkRow(
                title = stringResource(R.string.batch_fees_extra),
                body = stringResource(R.string.batch_fees_extra_body),
                tag = TAG_FEES_TAB_EXTRA,
                onClick = onExtraFees,
            )
            HorizontalDivider(color = MaterialTheme.colorScheme.surfaceContainerHigh)
            SecondaryButton(
                stringResource(R.string.batch_fees_raise),
                onRaiseFee,
                Modifier.fillMaxWidth().padding(top = Spacing.tight).testTag(TAG_FEES_TAB_RAISE),
            )
        }
    }
}

/**
 * A row that opens another screen: its title, what is there, a chevron.
 *
 * @param title What it opens
 * @param body What is there
 * @param tag Its test tag
 * @param onClick Opens it
 */
@Composable
private fun LinkRow(title: String, body: String, tag: String, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = Reach.rowTwoLine)
            .clickable(role = Role.Button, onClick = onClick)
            .testTag(tag),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(Spacing.listItem),
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(body, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Text(
            "›",
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.clearAndSetSemantics {},
        )
    }
}
