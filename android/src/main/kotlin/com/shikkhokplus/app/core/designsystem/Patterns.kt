package com.shikkhokplus.app.core.designsystem

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.foundation.layout.Box
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R

/**
 * The v2 shared patterns (DS-Patterns): the pieces every module builds
 * its screens from, so a write, a confirmation or a filter behaves the
 * same on every screen.
 */

/** The docked action bar. Not user-visible text. */
const val TAG_DOCKED_ACTIONS: String = "docked_actions"

/** The confirmation's confirm button. Not user-visible text. */
const val TAG_CONFIRM: String = "confirm_action"

/** The confirmation's "Go back". Not user-visible text. */
const val TAG_CONFIRM_DISMISS: String = "confirm_dismiss"

/** The inline error banner. Not user-visible text. */
const val TAG_INLINE_ERROR: String = "inline_error"

/** The inline error banner's Retry. Not user-visible text. */
const val TAG_INLINE_ERROR_RETRY: String = "inline_error_retry"

/**
 * The primary action docked at the bottom of a screen, in thumb reach
 * (DS-Patterns, "Form": "sticky CTA names the result").
 *
 * Pass it as a scaffold's `bottomBar`, so it stays put while the content
 * scrolls and the list above it keeps its full height. A white bar with
 * a hairline above, 16dp side margins and 12dp above and below; the
 * content is a row, so a primary action can sit beside a secondary one.
 *
 * @param modifier The layout modifier
 * @param above A line over the actions, such as "28 present · 2 absent"
 *   or why the action is disabled; null for none
 * @param content The actions, usually one full-width [PrimaryButton]
 */
@Composable
fun DockedActionBar(
    modifier: Modifier = Modifier,
    above: (@Composable ColumnScope.() -> Unit)? = null,
    content: @Composable RowScope.() -> Unit,
) {
    Surface(
        modifier = modifier.fillMaxWidth().testTag(TAG_DOCKED_ACTIONS),
        color = MaterialTheme.colorScheme.surface,
    ) {
        Column {
            HorizontalDivider(color = MaterialTheme.statusColors.hairline)
            Column(
                Modifier
                    .fillMaxWidth()
                    .padding(horizontal = Spacing.screen, vertical = Spacing.listItem),
                verticalArrangement = Arrangement.spacedBy(Spacing.tight),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                above?.invoke(this)
                Row(
                    // A readable measure on a tablet: a button stretched
                    // across a 900dp window is hard to read as one target.
                    Modifier.fillMaxWidth().widthIn(max = ContentWidth.Readable.max),
                    horizontalArrangement = Arrangement.spacedBy(Spacing.tight),
                    verticalAlignment = Alignment.CenterVertically,
                    content = content,
                )
            }
        }
    }
}

/**
 * A bottom sheet in the v2 shape: 24dp top corners on the surface tone.
 *
 * M3's `ModalBottomSheet`, the conventional component, with the design's
 * radius set explicitly (the theme's extraLarge slot is the dialogs').
 *
 * @param onDismissRequest Called when the person drags it away or taps
 *   the scrim
 * @param modifier The layout modifier
 * @param content The sheet's contents
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ShikkhokBottomSheet(
    onDismissRequest: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    ModalBottomSheet(
        onDismissRequest = onDismissRequest,
        modifier = modifier,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        shape = Radii.sheet,
        containerColor = MaterialTheme.colorScheme.surface,
        content = content,
    )
}

/**
 * The confirmation pattern (DS-Patterns, "Confirmation sheet"): the
 * question as the title, one consequence line saying what changes and
 * what stays, a button that names the verb, and "Go back" underneath.
 *
 * **A sheet on a phone, a centred dialog on a tablet or wider**, as the
 * design specifies.
 *
 * **The verb is the caller's, never "Confirm".** Red only for a
 * destructive verb ("Remove student", "Reject payment"); a broadcast such
 * as "Publish marks" is primary blue. The dismissal reads "Go back"
 * ("ফিরে যান"), which never shares a word with a Bangla action that
 * contains "বাতিল".
 *
 * **Online-only and honest about failure.** While [confirming] the
 * buttons are locked; on failure the caller passes [error], which shows
 * inside the confirmation with the input kept, and the confirm button
 * becomes the retry.
 *
 * @param title The question, such as "Remove from Batch A?"
 * @param consequence What changes and what stays, such as "Future fees
 *   stop. Dues already owed (৳1,500) stay on record."
 * @param confirmLabel The verb, such as "Remove student"
 * @param onConfirm Called when the verb is chosen
 * @param onDismiss Called by "Go back", the scrim or Back
 * @param destructive Whether the verb destroys or refuses something
 * @param confirming Whether the write is in flight
 * @param error Why the last attempt failed, or null
 * @param dismissLabel The dismissal; "Go back" unless the caller has a
 *   better word such as "Keep editing"
 * @param extra Anything the decision needs between the consequence and
 *   the buttons, such as a required reason field
 */
@Composable
fun ConfirmationSheet(
    title: String,
    consequence: String,
    confirmLabel: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
    destructive: Boolean = false,
    confirming: Boolean = false,
    error: String? = null,
    dismissLabel: String = stringResource(R.string.action_go_back),
    extra: (@Composable ColumnScope.() -> Unit)? = null,
) {
    val body: @Composable ColumnScope.() -> Unit = {
        Text(
            consequence,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        extra?.invoke(this)
        error?.let { InlineErrorBanner(title = it) }
    }
    val confirm: @Composable (Modifier) -> Unit = { modifier ->
        if (destructive) {
            DestructiveButton(
                text = confirmLabel,
                onClick = onConfirm,
                enabled = !confirming,
                filled = true,
                modifier = modifier.testTag(TAG_CONFIRM),
            )
        } else {
            PrimaryButton(
                text = confirmLabel,
                onClick = onConfirm,
                enabled = !confirming,
                modifier = modifier.testTag(TAG_CONFIRM),
            )
        }
    }
    val dismiss: @Composable (Modifier) -> Unit = { modifier ->
        TextAction(
            text = dismissLabel,
            onClick = onDismiss,
            enabled = !confirming,
            modifier = modifier.testTag(TAG_CONFIRM_DISMISS),
        )
    }

    if (LocalNavLayout.current == NavLayout.BOTTOM_BAR) {
        ShikkhokBottomSheet(onDismissRequest = { if (!confirming) onDismiss() }) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .semantics { paneTitle = title }
                    .padding(horizontal = Spacing.screen)
                    .padding(bottom = Spacing.section),
                verticalArrangement = Arrangement.spacedBy(Spacing.listItem),
            ) {
                Text(title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.asHeading())
                body()
                confirm(Modifier.fillMaxWidth().padding(top = Spacing.tight))
                dismiss(Modifier.fillMaxWidth())
            }
        }
    } else {
        AlertDialog(
            onDismissRequest = { if (!confirming) onDismiss() },
            title = { Text(title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.asHeading()) },
            text = { Column(verticalArrangement = Arrangement.spacedBy(Spacing.listItem), content = body) },
            confirmButton = { confirm(Modifier) },
            dismissButton = { dismiss(Modifier) },
            containerColor = MaterialTheme.colorScheme.surface,
        )
    }
}

/**
 * A failed write or read, said where it happened (DS-Patterns, "Writes":
 * "an inline error banner at the top of the form, input preserved, a
 * Retry button. Never a disappearing snackbar for an error").
 *
 * Announced by TalkBack as it appears (a polite live region), so a
 * person who cannot see the banner still hears that the write failed.
 *
 * @param title What failed, such as that the attendance was not saved
 * @param modifier The layout modifier
 * @param body What it means and what was kept, such as that nothing was
 *   queued and the marks are still on screen; null for none
 * @param onRetry Called by Retry; null when a retry cannot help (the
 *   server said so)
 * @param retryLabel The retry's text
 */
@Composable
fun InlineErrorBanner(
    title: String,
    modifier: Modifier = Modifier,
    body: String? = null,
    onRetry: (() -> Unit)? = null,
    retryLabel: String = stringResource(R.string.action_retry),
) {
    val colors = MaterialTheme.colorScheme
    Row(
        modifier
            .fillMaxWidth()
            .testTag(TAG_INLINE_ERROR)
            .semantics(mergeDescendants = onRetry == null) { liveRegion = LiveRegionMode.Polite }
            .background(colors.errorContainer, MaterialTheme.shapes.medium)
            .padding(start = 14.dp, end = Spacing.tight, top = Spacing.tight, bottom = Spacing.tight),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(Spacing.tight),
    ) {
        Column(Modifier.weight(1f).padding(vertical = Spacing.iconLabel)) {
            Text(title, style = BodyCompact.copy(fontWeight = FontWeight.Bold), color = colors.onErrorContainer)
            body?.let { Text(it, style = BodyCompact, color = colors.onErrorContainer) }
        }
        if (onRetry != null) {
            TextAction(
                text = retryLabel,
                onClick = onRetry,
                modifier = Modifier.testTag(TAG_INLINE_ERROR_RETRY),
            )
        }
    }
}

/**
 * Where a screen's results appear: "Payment approved · ৳1,200 added to
 * Oct 2026" (DS-Patterns, "Writes": "Done — a toast states the result").
 *
 * M3's `SnackbarHost` on the inverse surface, announced politely by
 * TalkBack. **Results only**: an error stays on screen as an
 * [InlineErrorBanner], never in a message that disappears. Pass the
 * state to a scaffold's `snackbarHostState`.
 *
 * @param state The host's state
 * @param modifier The layout modifier
 */
@Composable
fun ShikkhokSnackbarHost(state: SnackbarHostState, modifier: Modifier = Modifier) {
    SnackbarHost(state, modifier.semantics { liveRegion = LiveRegionMode.Polite }) { data ->
        Snackbar(
            snackbarData = data,
            shape = MaterialTheme.shapes.small,
            containerColor = MaterialTheme.colorScheme.inverseSurface,
            contentColor = MaterialTheme.colorScheme.inverseOnSurface,
            actionColor = MaterialTheme.colorScheme.inversePrimary,
        )
    }
}

/**
 * A filter chip (DS-Components, "Selection chips"): a 36dp pill inside a
 * 48dp-tall control, which fixes the 32dp filter pills of audit P8.
 *
 * **A real control for TalkBack**: a checkbox that states whether it is
 * on, or — inside a [FilterChipRow] with `singleChoice` — a radio button
 * that states whether it is the selected one.
 *
 * @param label The words
 * @param selected Whether this filter is on
 * @param onClick Called when tapped
 * @param modifier The layout modifier
 * @param singleChoice Whether the chips in this row are one choice
 *   (radio semantics) rather than independent toggles (checkbox)
 */
@Composable
fun ShikkhokFilterChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    singleChoice: Boolean = false,
) {
    val colors = MaterialTheme.colorScheme
    val shape = CircleShape
    val interaction =
        if (singleChoice) {
            Modifier.selectable(selected = selected, role = Role.RadioButton, onClick = onClick)
        } else {
            Modifier.toggleable(value = selected, role = Role.Checkbox, onValueChange = { onClick() })
        }
    // The control itself is 48dp tall (the tappable, announced node); the
    // pill drawn inside it is the design's 36dp.
    Box(
        modifier
            .then(interaction)
            .heightIn(min = Reach.touch),
        contentAlignment = Alignment.Center,
    ) {
        Row(
            Modifier
                .heightIn(min = 36.dp)
                .background(if (selected) colors.primaryContainer else colors.surface, shape)
                .border(1.dp, if (selected) colors.primaryContainer else colors.outlineVariant, shape)
                .padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                label,
                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
                color = if (selected) colors.onPrimaryContainer else colors.onSurfaceVariant,
                maxLines = 1,
            )
        }
    }
}

/**
 * A row of [ShikkhokFilterChip]s, grouped for TalkBack.
 *
 * @param modifier The layout modifier
 * @param content The chips
 */
@Composable
fun FilterChipRow(modifier: Modifier = Modifier, content: @Composable RowScope.() -> Unit) {
    Row(
        modifier.selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(Spacing.tight),
        verticalAlignment = Alignment.CenterVertically,
        content = content,
    )
}

/**
 * The segmented control (DS-Components: "segmented 44"): the Money tab's
 * To verify · Dues · This month, or any small set of sibling views.
 *
 * A sunken track holding one white segment. Each segment is a tab with
 * its selection announced, 48dp tall to meet the touch floor, and a
 * label that may wrap in Bangla rather than being cut off.
 *
 * @param options Each segment's label, already carrying any count, such
 *   as "To verify (4)"
 * @param selectedIndex Which segment is current
 * @param onSelect Called with the index chosen
 * @param modifier The layout modifier
 * @param tags A stable test identifier per segment, or empty
 */
@Composable
fun SegmentedTabs(
    options: List<String>,
    selectedIndex: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
    tags: List<String> = emptyList(),
) {
    val colors = MaterialTheme.colorScheme
    val track = RoundedCornerShape(Radii.field)
    val segment = RoundedCornerShape(6.dp)
    Row(
        modifier
            .fillMaxWidth()
            .selectableGroup()
            .background(colors.surfaceContainer, track)
            .padding(3.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        options.forEachIndexed { index, label ->
            val selected = index == selectedIndex
            Row(
                Modifier
                    .weight(1f)
                    .heightIn(min = Reach.touch - 6.dp)
                    .selectable(selected = selected, role = Role.Tab, onClick = { onSelect(index) })
                    .then(tags.getOrNull(index)?.let { Modifier.testTag(it) } ?: Modifier)
                    .background(if (selected) colors.surface else colors.surfaceContainer, segment)
                    .padding(horizontal = Spacing.tight, vertical = Spacing.iconLabel),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    label,
                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = if (selected) colors.onSurface else colors.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}

/** What a non-payment status badge means: its tint. */
enum class BadgeTone {
    /** Information: a pale blue. "Listed on hub", "Pending acceptance". */
    INFO,

    /** A neutral fact: the sunken grey. "Waived", "In review". */
    NEUTRAL,

    /** Done and good: the paid green. "Accepted". */
    SUCCESS,

    /** Needs a look: the partial amber. */
    WARNING,

    /** Refused or late: the soft overdue red. "Rejected · ID used before". */
    DANGER,
}

/**
 * A status badge for anything that is not a payment state (DS-Components
 * "Status badges": "24 tall · word always present"): the word on a soft
 * tint. Payment states use [PaymentStateChip], which adds their icon.
 *
 * The word is the server's or the screen's own label; the badge never
 * decides a status.
 *
 * @param label The words
 * @param tone The tint
 * @param modifier The layout modifier
 */
@Composable
fun StatusBadge(label: String, tone: BadgeTone, modifier: Modifier = Modifier) {
    val status = MaterialTheme.statusColors
    val colors = MaterialTheme.colorScheme
    val (container, content) =
        when (tone) {
            BadgeTone.INFO -> colors.tertiaryContainer to colors.onTertiaryContainer
            BadgeTone.NEUTRAL -> status.dueContainer to status.onDueContainer
            BadgeTone.SUCCESS -> status.paidContainer to status.onPaidContainer
            BadgeTone.WARNING -> status.partialContainer to status.onPartialContainer
            BadgeTone.DANGER -> status.overdueContainer to status.onOverdueContainer
        }
    Row(
        modifier
            .heightIn(min = LocalTouchScale.current.compactChip)
            .background(container, CircleShape)
            .padding(horizontal = 9.dp, vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            label,
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
            color = content,
            maxLines = 1,
        )
    }
}
