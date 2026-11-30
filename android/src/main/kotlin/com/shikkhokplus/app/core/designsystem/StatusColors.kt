package com.shikkhokplus.app.core.designsystem

import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

/**
 * The status colours: every colour that means something about money,
 * attendance or a code, in one place, with a light and a dark value —
 * plus the two ledger inks Material has no role for (ink-3 and the
 * hairline).
 *
 * **Why not Material roles.** The payment states are a closed
 * vocabulary with measured contrast, and mapping them onto `tertiary`
 * or `error` would let a theme change move them — `error` in
 * particular is reserved for form errors, and an overdue fee is not a
 * form error. So these stay literal design values, declared ONCE, with
 * the dark value chosen by [ShikkhokTheme].
 *
 * **v2 ("Calm Ledger").** Every status is a soft tint with its word —
 * overdue included. The solid red ([urgentFill]) is reserved for the one
 * count that needs action today, such as the Money tab's to-verify
 * badge. Values mirror `web/src/styles/tokens.css`.
 *
 * **Contrast is a test, not a comment.** `StatusColorsContrastTest`
 * computes every pair below in both themes and holds text to WCAG AA
 * (4.5:1) and borders and swatches to 3:1. The ratios in these comments
 * are what that test measures.
 */
@Immutable
data class StatusColors(
    /** Paid badge and recorded calendar day: the tonal wash. */
    val paidContainer: Color,
    /** Text and icon on [paidContainer]. Light 5.78:1, dark 8.65:1. */
    val onPaidContainer: Color,
    /** Today's calendar day: the one solid green. */
    val successFill: Color,
    /** Text on [successFill]. Light 6.59:1, dark 9.46:1. */
    val onSuccessFill: Color,
    /** Confirming green on a plain surface: a border, never body text. */
    val successInk: Color,
    /** The OTP boxes' fill while a correct code is being checked. */
    val successTint: Color,
    /** Partly-paid badge: the amber wash. */
    val partialContainer: Color,
    /** Text and icon on [partialContainer]. Light 6.63:1, dark 8.45:1. */
    val onPartialContainer: Color,
    /** "Short of the fee" as text on a plain card. Light 7.48:1, dark 10.77:1. */
    val partialInk: Color,
    /** Due badge: the sunken grey. */
    val dueContainer: Color,
    /** Text on [dueContainer]. Light 9.14:1, dark 9.40:1. */
    val onDueContainer: Color,
    /** Overdue badge: a soft red wash, not a solid fill (v2). */
    val overdueContainer: Color,
    /** Text and icon on [overdueContainer]. Light 5.75:1, dark 7.87:1. */
    val onOverdueContainer: Color,
    /**
     * The urgent count: the app's only solid status fill, kept for the
     * single most urgent number on a screen (the to-verify badge).
     */
    val urgentFill: Color,
    /** Text on [urgentFill]. Light 6.57:1, dark 7.81:1. */
    val onUrgentFill: Color,
    /** To-verify badge: a faint violet wash. */
    val verifyingContainer: Color,
    /** Text on [verifyingContainer]. Light 7.69:1, dark 8.96:1. */
    val onVerifyingContainer: Color,
    /**
     * The 1–30-days-late swatch on Dues. Not text, so 3:1 against the
     * card: light 3.87:1, dark 4.11:1.
     */
    val lateSwatch: Color,
    /** The not-late-yet swatch on Dues. Light 3.79:1, dark 5.62:1. */
    val dueSwatch: Color,
    /** The OTP boxes' fill when the code was wrong. */
    val errorTint: Color,
    /** The caption line on a primary-filled hero. Light 7.31:1, dark 9.06:1. */
    val heroCaption: Color,
    /**
     * Ink 3: meta lines and captions, the lightest grey text allowed.
     * Light 5.81:1 on surface (5.13:1 sunken), dark 6.93:1 (6.36:1).
     */
    val metaInk: Color,
    /** Hairlines between rows and around cards. Never text. */
    val hairline: Color,
)

/** The status colours on a light surface. */
internal val LightStatusColors =
    StatusColors(
        paidContainer = Color(0xFFE3F4EA),
        onPaidContainer = Color(0xFF0F6B3A),
        successFill = Color(0xFF0F6B3A),
        onSuccessFill = Color(0xFFFFFFFF),
        successInk = Color(0xFF0F6B3A),
        successTint = Color(0xFFF2FAF4),
        partialContainer = Color(0xFFFDF0D5),
        onPartialContainer = Color(0xFF7A4A00),
        partialInk = Color(0xFF7A4A00),
        dueContainer = Color(0xFFEEF1F5),
        onDueContainer = Color(0xFF334155),
        overdueContainer = Color(0xFFFDECEA),
        onOverdueContainer = Color(0xFFB42318),
        urgentFill = Color(0xFFB42318),
        onUrgentFill = Color(0xFFFFFFFF),
        verifyingContainer = Color(0xFFF1EAFC),
        onVerifyingContainer = Color(0xFF5B2E9E),
        lateSwatch = Color(0xFFD65A4E),
        dueSwatch = Color(0xFF7A8492),
        errorTint = Color(0xFFFFF6F5),
        heroCaption = Color(0xFFEEF3FC),
        metaInk = InkTertiaryLight,
        hairline = HairlineLight,
    )

/**
 * The status colours on a dark surface.
 *
 * `successTint` is the dark surface itself and `errorTint` the dark
 * error container: the light theme's pale fills would glare on a dark
 * page, which is why the OTP field keeps its own containers in dark.
 */
internal val DarkStatusColors =
    StatusColors(
        paidContainer = Color(0xFF10301C),
        onPaidContainer = Color(0xFF8FD9A6),
        successFill = Color(0xFF7FD39A),
        onSuccessFill = Color(0xFF08210F),
        successInk = Color(0xFF8FD9A6),
        successTint = SurfaceDark,
        partialContainer = Color(0xFF3A2A0C),
        onPartialContainer = Color(0xFFF5C26B),
        partialInk = Color(0xFFF5C26B),
        dueContainer = Color(0xFF232A33),
        onDueContainer = Color(0xFFC9D1DC),
        overdueContainer = Color(0xFF3D1513),
        onOverdueContainer = Color(0xFFFF9B91),
        urgentFill = Color(0xFFFF7A6E),
        onUrgentFill = Color(0xFF1F0000),
        verifyingContainer = Color(0xFF2A1B45),
        onVerifyingContainer = Color(0xFFD1B8FF),
        lateSwatch = Color(0xFFC9554D),
        dueSwatch = OutlineDark,
        errorTint = ErrorContainerDark,
        heroCaption = OnBluePrimaryDark,
        metaInk = InkTertiaryDark,
        hairline = HairlineDark,
    )

/**
 * The status colours for the current theme. Provided by
 * [ShikkhokTheme]; the light set is only the default for a preview or
 * test that renders without the theme.
 */
val LocalStatusColors = staticCompositionLocalOf { LightStatusColors }

/** The current theme's status colours, read like `MaterialTheme.colorScheme`. */
val MaterialTheme.statusColors: StatusColors
    @Composable
    @ReadOnlyComposable
    get() = LocalStatusColors.current
