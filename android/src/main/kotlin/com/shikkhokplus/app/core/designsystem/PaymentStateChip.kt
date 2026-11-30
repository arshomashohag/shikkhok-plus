package com.shikkhokplus.app.core.designsystem

import androidx.annotation.StringRes
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.format.Numerals

/** Stable test identifier for the chip. Not user-visible text. */
const val TAG_PAYMENT_CHIP: String = "payment_chip"

/** Stable test identifier for the urgent count badge. Not user-visible text. */
const val TAG_URGENT_COUNT: String = "urgent_count"

/**
 * What a fee looks like right now.
 *
 * The five states a fee can be in, as the design system defines them.
 * v2 separates them by **word and icon shape**: the word is always
 * present (the server's) and each state draws its own icon. The tints
 * carry hue only — measured, the paid and overdue tints are the same
 * grey (relative luminance 0.870 against 0.868), so a greyscale or
 * colour-blind reading relies on the word and the icon, never the tint
 * (PaymentStateTest pins this).
 */
enum class PaymentState {
    /** Settled in full. */
    PAID,

    /** Something paid, a remainder outstanding. */
    PARTIAL,

    /** Nothing paid, not yet late. */
    DUE,

    /** Nothing paid and past the date. */
    OVERDUE,

    /** A claim submitted, not yet confirmed by the teacher. */
    VERIFYING,
}

/**
 * How a state is filled.
 *
 * **v2 has one fill for every badge**: a soft tint. `SOLID` is kept as
 * a named kind because it still exists in the system — it belongs to
 * the [UrgentCountBadge] alone — and a test asserts that no payment
 * badge uses it, which it could not do if the distinction were only
 * two hex values that happen to differ.
 */
internal enum class FillKind {
    /** A tonal wash. Every payment badge. */
    TONAL,

    /** A full-strength fill. The urgent count badge only. */
    SOLID,
}

/**
 * The resolved look of one state.
 *
 * @property container The fill colour
 * @property content Text and icon colour
 * @property fill Which fill cue this state uses
 */
internal data class ChipStyle(
    val container: Color,
    val content: Color,
    val fill: FillKind = FillKind.TONAL,
)

/**
 * A badge showing a payment state: the soft tint, the state's icon and
 * the server's words.
 *
 * **The label is passed in, not derived here.** A chip that built its
 * own text would be deciding what counts as due, and that is a business
 * rule the server owns [TC-9, D-31]. The caller passes the words the
 * server sent — which is also why the remainder and the day count are
 * visible: `Partly paid · ৳400 left` and `Overdue · 23 days` carry the
 * number in the label rather than implying it with a colour.
 *
 * **TalkBack hears the state in the app's language** (audit P7): the
 * spoken prefix is a string resource, so a Bangla reader hears Bangla.
 *
 * @param state Which state to render
 * @param label The words to show, server-provided
 * @param modifier The layout modifier
 * @param compact The 24dp list-row size rather than the 32dp one
 */
@Composable
fun PaymentStateChip(
    state: PaymentState,
    label: String,
    modifier: Modifier = Modifier,
    compact: Boolean = false,
) {
    // The app's theme, not the system's: a screen forced light or dark
    // must get the matching chip, and ShikkhokTheme provides the set
    // that matches its own switch.
    val style = styleFor(state, MaterialTheme.statusColors)
    val shape: Shape = CircleShape
    val base = if (compact) MaterialTheme.typography.labelSmall else MaterialTheme.typography.labelMedium
    val spoken = stringResource(R.string.payment_state_spoken, stringResource(state.spokenRes()), label)

    Row(
        modifier = modifier
            .testTag(TAG_PAYMENT_CHIP)
            // The state is named for a screen reader, which cannot see
            // the icon or the tint that carry it visually.
            .semantics { contentDescription = spoken }
            .defaultMinSize(minHeight = if (compact) LocalTouchScale.current.compactChip else 32.dp)
            .background(style.container, shape)
            .padding(horizontal = if (compact) 9.dp else 12.dp, vertical = 2.dp),
        horizontalArrangement = Arrangement.spacedBy(if (compact) 4.dp else 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        PaymentStateIcon(state, style.content)
        Text(
            text = label,
            style = base.copy(fontWeight = FontWeight.SemiBold),
            color = style.content,
            // A chip is one line; a label that wrapped would read as two.
            maxLines = 1,
            softWrap = false,
        )
    }
}

/**
 * The one solid red on a screen: a count that needs action today, such
 * as the payments waiting to be verified on the Money tab.
 *
 * **Solid only here.** v2 spends loud colour on this badge and nothing
 * else ("Counts: solid red = needs action, grey = informational"). Its
 * number is the server's count; the badge never derives one.
 *
 * @param count How many, from the server; nothing is drawn below 1
 * @param description What TalkBack says instead of the bare number,
 *   such as "4 payments to verify"
 * @param modifier The layout modifier
 */
@Composable
fun UrgentCountBadge(
    count: Int,
    description: String,
    modifier: Modifier = Modifier,
) {
    if (count < 1) return
    val status = MaterialTheme.statusColors
    Box(
        modifier
            .testTag(TAG_URGENT_COUNT)
            .clearAndSetSemantics { contentDescription = description }
            .sizeIn(minWidth = 18.dp, minHeight = 18.dp)
            .background(status.urgentFill, CircleShape)
            .padding(horizontal = 5.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = if (count > URGENT_MAX) "${Numerals.count(URGENT_MAX)}+" else Numerals.count(count),
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
            color = status.onUrgentFill,
        )
    }
}

/** Above this, the badge reads "99+". */
private const val URGENT_MAX = 99

/**
 * Resolve the colours for a state in one theme.
 *
 * @param state The state to resolve
 * @param dark Whether the dark theme is active
 * @return The resolved style
 */
internal fun styleFor(state: PaymentState, dark: Boolean): ChipStyle =
    styleFor(state, if (dark) DarkStatusColors else LightStatusColors)

/**
 * Resolve the colours for a state.
 *
 * The values are the design's literal status colours from
 * [StatusColors], not Material roles: the five states are a closed
 * vocabulary with measured contrast, and `error` in particular is
 * reserved for form errors — an overdue fee is not a form error.
 *
 * @param state The state to resolve
 * @param colors The current theme's status colours
 * @return The resolved style
 */
internal fun styleFor(state: PaymentState, colors: StatusColors): ChipStyle = when (state) {
    PaymentState.PAID -> ChipStyle(colors.paidContainer, colors.onPaidContainer)
    PaymentState.PARTIAL -> ChipStyle(colors.partialContainer, colors.onPartialContainer)
    PaymentState.DUE -> ChipStyle(colors.dueContainer, colors.onDueContainer)
    PaymentState.OVERDUE -> ChipStyle(colors.overdueContainer, colors.onOverdueContainer)
    PaymentState.VERIFYING -> ChipStyle(colors.verifyingContainer, colors.onVerifyingContainer)
}

/**
 * The state as a screen reader should say it, as a string resource so it
 * is spoken in the app's language rather than in hard-coded English.
 *
 * @return The resource id of the state's spoken name
 */
@StringRes
internal fun PaymentState.spokenRes(): Int = when (this) {
    PaymentState.PAID -> R.string.payment_state_paid
    PaymentState.PARTIAL -> R.string.payment_state_partial
    PaymentState.DUE -> R.string.payment_state_due
    PaymentState.OVERDUE -> R.string.payment_state_overdue
    PaymentState.VERIFYING -> R.string.payment_state_verifying
}
