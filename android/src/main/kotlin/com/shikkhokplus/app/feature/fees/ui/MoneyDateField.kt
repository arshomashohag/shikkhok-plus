package com.shikkhokplus.app.feature.fees.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Text
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.SecondaryButton
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.format.dayMonthYear
import com.shikkhokplus.app.core.format.isoDate
import com.shikkhokplus.app.core.format.isoToUtcMillis

/**
 * A money form's date (v2): "Date received" on a recorded payment, the
 * day spent on an expense. The day reads with its year, and a day after
 * [latest] cannot be picked, because the server refuses a future date.
 *
 * **The server checks the day again.** This only keeps an impossible
 * choice off the calendar; whether a day is too early (before the seat
 * began, say) is the server's to refuse.
 *
 * @param label The field's label
 * @param iso The day chosen, `yyyy-MM-dd`
 * @param latest The last day that may be picked: today in Dhaka
 * @param onPick Called with the day picked, `yyyy-MM-dd`
 * @param modifier The layout modifier
 * @param help A line under the field, or null
 * @param buttonModifier Applied to the button, for a test tag
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MoneyDateField(
    label: String,
    iso: String,
    latest: String,
    onPick: (String) -> Unit,
    modifier: Modifier = Modifier,
    help: String? = null,
    buttonModifier: Modifier = Modifier,
) {
    var picking by rememberSaveable { mutableStateOf(false) }
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(Spacing.iconLabel)) {
        Text(label, style = MaterialTheme.typography.labelLarge)
        SecondaryButton(
            text = dayMonthYear(iso),
            onClick = { picking = true },
            modifier = Modifier.fillMaxWidth().then(buttonModifier),
        )
        help?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
    if (!picking) return
    val last = isoToUtcMillis(latest) ?: Long.MAX_VALUE
    val picker =
        rememberDatePickerState(
            initialSelectedDateMillis = isoToUtcMillis(iso),
            selectableDates =
                object : SelectableDates {
                    override fun isSelectableDate(utcTimeMillis: Long): Boolean = utcTimeMillis <= last
                },
        )
    DatePickerDialog(
        onDismissRequest = { picking = false },
        confirmButton = {
            TextAction(
                stringResource(R.string.action_ok),
                {
                    picker.selectedDateMillis?.let { onPick(isoDate(it)) }
                    picking = false
                },
            )
        },
        dismissButton = { TextAction(stringResource(R.string.action_go_back), { picking = false }) },
    ) { DatePicker(state = picker) }
}
