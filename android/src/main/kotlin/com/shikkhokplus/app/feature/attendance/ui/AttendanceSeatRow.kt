package com.shikkhokplus.app.feature.attendance.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.Reach
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.statusColors
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.feature.attendance.AttendanceSeat

/** One seat's Present control. Not user-visible text. */
const val TAG_ATTENDANCE_PRESENT: String = "attendance_present"

/**
 * One seat on the roster: the student's name, then **P** and **A**.
 *
 * **Everyone starts Present; the teacher taps the exceptions** (T-Class-M).
 * Two buttons rather than a switch, so the state is a letter a sighted
 * teacher reads at a glance mid-class, and each is a 48dp target.
 *
 * **A real control for TalkBack, named per student.** The pair is a
 * selectable group; each button is a radio button that says whether it
 * is the chosen one, and is named "Present, তাসনিম জাহান" or "Absent,
 * তাসনিম জাহান", so a list of forty rows never reads forty identical
 * "P" buttons. The drawn letter is not read a second time.
 *
 * There is no Late: the attendance API records present or absent only.
 *
 * [TAG_ATTENDANCE_SEAT] marks the seat, [TAG_ATTENDANCE_PRESENT] its
 * Present button and [TAG_ATTENDANCE_TOGGLE] its Absent button, the
 * exception a teacher taps.
 *
 * @param seat The seat
 * @param enabled Whether the mark may change; false when the server refuses
 * @param showWord Whether to say "Absent" under the name of an absent seat
 * @param onToggle Called with the seat and its new mark
 */
@Composable
internal fun AttendanceSeatRow(
    seat: AttendanceSeat,
    enabled: Boolean,
    showWord: Boolean,
    onToggle: (AttendanceSeat, Boolean) -> Unit,
) {
    val name = Numerals.freeText(seat.displayName)
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = Reach.rowSingle)
            .padding(vertical = Spacing.iconLabel)
            .testTag(TAG_ATTENDANCE_SEAT),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(Spacing.listItem),
    ) {
        Initial(name)
        Column(Modifier.weight(1f)) {
            Text(
                name,
                style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.Medium),
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (showWord && !seat.present) {
                // Said by the Absent button's selected state already.
                Text(
                    stringResource(R.string.attendance_absent),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.statusColors.onOverdueContainer,
                    modifier = Modifier.clearAndSetSemantics {},
                )
            }
        }
        Row(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            MarkButton(
                letter = stringResource(R.string.class_present_short),
                label = stringResource(R.string.class_mark_present, name),
                selected = seat.present,
                enabled = enabled,
                on = MaterialTheme.statusColors.paidContainer to MaterialTheme.statusColors.onPaidContainer,
                tag = TAG_ATTENDANCE_PRESENT,
            ) { if (!seat.present) onToggle(seat, true) }
            MarkButton(
                letter = stringResource(R.string.class_absent_short),
                label = stringResource(R.string.class_mark_absent, name),
                selected = !seat.present,
                enabled = enabled,
                on = MaterialTheme.statusColors.overdueContainer to MaterialTheme.statusColors.onOverdueContainer,
                tag = TAG_ATTENDANCE_TOGGLE,
            ) { if (seat.present) onToggle(seat, false) }
        }
    }
}

/**
 * The name's first letter in a circle, as the roster boards draw it.
 *
 * @param name The student's name
 */
@Composable
private fun Initial(name: String) {
    Box(
        Modifier
            .size(36.dp)
            .background(MaterialTheme.colorScheme.surfaceContainerHigh, CircleShape)
            .clearAndSetSemantics {},
        contentAlignment = Alignment.Center,
    ) {
        Text(
            name.trim().take(1),
            style = MaterialTheme.typography.titleSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

/**
 * One of the seat's two marks: a 48dp square holding its letter.
 *
 * @param letter What it draws, "P" or "A"
 * @param label What TalkBack reads: the mark and the student's name
 * @param selected Whether this is the seat's mark now
 * @param enabled Whether it may be chosen
 * @param on Its fill and ink when chosen
 * @param tag Its test tag
 * @param onClick Called when chosen
 */
@Composable
private fun MarkButton(
    letter: String,
    label: String,
    selected: Boolean,
    enabled: Boolean,
    on: Pair<Color, Color>,
    tag: String,
    onClick: () -> Unit,
) {
    val colors = MaterialTheme.colorScheme
    val shape = MaterialTheme.shapes.small
    val (fill, ink) = if (selected) on else colors.surface to colors.onSurfaceVariant
    Box(
        Modifier
            .size(Reach.touch)
            .semantics(mergeDescendants = true) { contentDescription = label }
            .selectable(selected = selected, enabled = enabled, role = Role.RadioButton, onClick = onClick)
            .background(fill, shape)
            .border(1.dp, if (selected) ink.copy(alpha = BORDER_ALPHA) else colors.outlineVariant, shape)
            .testTag(tag),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            letter,
            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
            color = if (enabled) ink else ink.copy(alpha = DISABLED_ALPHA),
            modifier = Modifier.clearAndSetSemantics {},
        )
    }
}

/** How strongly a chosen mark's border shows its ink. */
private const val BORDER_ALPHA = 0.35f

/** How faint a mark's letter is when it cannot change. */
private const val DISABLED_ALPHA = 0.6f
