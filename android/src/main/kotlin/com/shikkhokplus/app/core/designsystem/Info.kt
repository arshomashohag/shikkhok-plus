package com.shikkhokplus.app.core.designsystem

import androidx.compose.foundation.layout.size
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R

/** An InfoButton's icon. Not user-visible text. */
const val TAG_INFO_BUTTON: String = "info_button"

/** The explanation an InfoButton opens. Not user-visible text. */
const val TAG_INFO_TEXT: String = "info_text"

/**
 * An explanation one tap away (declutter): a small "i" that opens [text]
 * in a dialog, so a sentence about how the app works stops sitting on
 * the screen for every visit after the first.
 *
 * **What may go behind it.** Only text that explains, never text that
 * prevents a costly mistake: "don't pay this again" stays on the screen
 * where the second payment would be made. Works offline; it holds the
 * text it was given and fetches nothing.
 *
 * @param text The explanation
 * @param label What the button is about, read by a screen reader, such as
 *   "About payments being checked"
 * @param modifier The layout modifier
 */
@Composable
fun InfoButton(text: String, label: String, modifier: Modifier = Modifier) {
    var open by rememberSaveable { mutableStateOf(false) }
    IconButton(onClick = { open = true }, modifier = modifier.testTag(TAG_INFO_BUTTON)) {
        Icon(
            painterResource(R.drawable.ic_info),
            contentDescription = label,
            tint = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.size(20.dp),
        )
    }
    if (open) {
        AlertDialog(
            onDismissRequest = { open = false },
            text = { Text(text, modifier = Modifier.testTag(TAG_INFO_TEXT)) },
            confirmButton = { TextAction(stringResource(R.string.action_ok), { open = false }) },
        )
    }
}
