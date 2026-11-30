package com.shikkhokplus.app.feature.auth.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.Reach
import com.shikkhokplus.app.core.designsystem.SecondaryButton
import com.shikkhokplus.app.core.designsystem.ShikkhokBottomSheet
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.designsystem.asHeading
import com.shikkhokplus.app.core.settings.AppLanguage
import com.shikkhokplus.app.core.settings.LanguageChoice

/** The EN | বাংলা switch. Not user-visible text. */
const val TAG_LANGUAGE_SWITCH: String = "signed_out_language"

/** The signed-out Help button. Not user-visible text. */
const val TAG_SIGNED_OUT_HELP: String = "signed_out_help"

/** Help's "Call for help". Not user-visible text. */
const val TAG_HELP_CALL: String = "signed_out_help_call"

/**
 * The ShikkhokPlus help line (Decisions #16): what the dialler is handed,
 * and how the number reads on screen, Latin digits as everywhere.
 */
const val HELP_LINE_TEL: String = "+8801995835189"

/** The help line as it reads on screen. */
const val HELP_LINE_DISPLAY: String = "+880 1995-835189"

/** Help's "I didn't get a code". Not user-visible text. */
const val TAG_HELP_NO_CODE: String = "signed_out_help_no_code"

/** Help's "My number changed". Not user-visible text. */
const val TAG_HELP_NUMBER_CHANGED: String = "signed_out_help_number_changed"

/**
 * The bar on every signed-out screen [v2, Auth-SignIn-M]: the **EN |
 * বাংলা switch and Help**.
 *
 * The switch sets the app's language through [AppLanguage], the same
 * preference Settings sets, so the choice outlives sign-in. Help opens a
 * sheet of ways out for someone who cannot get in; it needs no session.
 * A help line is drawn on the board, but its number is not settled, so
 * it is not offered: a placeholder number would ring nobody.
 *
 * @param onNoCode Help's "I didn't get a code": ask for one again
 * @param onNumberChanged Help's "My number changed": sign in another way
 * @param modifier The layout modifier
 * @param leading Anything at the bar's start, such as a back arrow
 * @param onLanguage Called with the language chosen; the app's own
 *   preference by default
 */
@Composable
fun SignedOutBar(
    onNoCode: () -> Unit,
    onNumberChanged: () -> Unit,
    modifier: Modifier = Modifier,
    leading: (@Composable () -> Unit)? = null,
    onLanguage: ((LanguageChoice) -> Unit)? = null,
) {
    val context = LocalContext.current
    val shown = LocalConfiguration.current.locales[0]?.language
    var helping by remember { mutableStateOf(false) }
    Row(
        modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = Spacing.tight),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(Spacing.tight),
    ) {
        leading?.invoke()
        Spacer(Modifier.weight(1f))
        LanguageSwitch(
            bangla = shown == LanguageChoice.BANGLA.tag,
            onChoose = onLanguage ?: { choice -> AppLanguage.choose(context, choice) },
        )
        TextAction(
            stringResource(R.string.fam_auth_help),
            { helping = true },
            Modifier.testTag(TAG_SIGNED_OUT_HELP),
        )
    }
    // Read here, not inside the sheet: the sheet is its own window, which
    // supplies its own platform handler and would hide this one. A tel:
    // link opens the dialler with the number filled in -- no call
    // permission, and nothing is dialled until the person presses call. A
    // tablet with no dialler has nothing to open; the number stays on
    // screen to read.
    val uriHandler = LocalUriHandler.current
    if (helping) {
        HelpSheet(
            onCall = { runCatching { uriHandler.openUri("tel:$HELP_LINE_TEL") } },
            onNoCode = {
                helping = false
                onNoCode()
            },
            onNumberChanged = {
                helping = false
                onNumberChanged()
            },
            onClose = { helping = false },
        )
    }
}

/**
 * EN | বাংলা: two segments, the current one selected. Each names its
 * language in that language, so TalkBack reads বাংলা as Bangla.
 */
@Composable
private fun LanguageSwitch(bangla: Boolean, onChoose: (LanguageChoice) -> Unit) {
    val colors = MaterialTheme.colorScheme
    val label = stringResource(R.string.fam_auth_language)
    Row(
        Modifier
            .testTag(TAG_LANGUAGE_SWITCH)
            .selectableGroup()
            .semantics { contentDescription = label }
            .background(colors.surfaceContainer, RoundedCornerShape(8.dp))
            .padding(2.dp),
    ) {
        listOf(LanguageChoice.ENGLISH to "EN", LanguageChoice.BANGLA to "বাংলা").forEach { (choice, name) ->
            val selected = (choice == LanguageChoice.BANGLA) == bangla
            Text(
                name,
                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                color = if (selected) colors.onSurface else colors.onSurfaceVariant,
                modifier =
                    Modifier
                        .heightIn(min = Reach.touch)
                        .widthIn(min = Reach.touch)
                        .selectable(selected = selected, role = Role.RadioButton) { if (!selected) onChoose(choice) }
                        .background(if (selected) colors.surface else colors.surfaceContainer, RoundedCornerShape(6.dp))
                        .padding(horizontal = 10.dp, vertical = 12.dp),
            )
        }
    }
}

@Composable
private fun HelpSheet(onCall: () -> Unit, onNoCode: () -> Unit, onNumberChanged: () -> Unit, onClose: () -> Unit) {
    ShikkhokBottomSheet(onDismissRequest = onClose) {
        Column(
            Modifier.fillMaxWidth().padding(horizontal = Spacing.screen).padding(bottom = Spacing.section),
            verticalArrangement = Arrangement.spacedBy(Spacing.tight),
        ) {
            Text(
                stringResource(R.string.fam_auth_help_title),
                style = MaterialTheme.typography.titleLarge,
                modifier = Modifier.asHeading(),
            )
            // A person to call first. The hours are not settled, so the row
            // shows the number.
            HelpRow(stringResource(R.string.fam_auth_help_call), HELP_LINE_DISPLAY, onCall, TAG_HELP_CALL)
            HelpRow(
                stringResource(R.string.fam_auth_help_no_code),
                stringResource(R.string.fam_auth_help_no_code_sub),
                onNoCode,
                TAG_HELP_NO_CODE,
            )
            HelpRow(
                stringResource(R.string.fam_auth_help_number_changed),
                stringResource(R.string.fam_auth_help_number_changed_sub),
                onNumberChanged,
                TAG_HELP_NUMBER_CHANGED,
            )
            SecondaryButton(stringResource(R.string.fam_auth_close), onClose, Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun HelpRow(title: String, sub: String, onClick: () -> Unit, tag: String) {
    Column(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 64.dp)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(vertical = Spacing.tight)
            .testTag(tag),
    ) {
        Text(title, style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold))
        Text(sub, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
