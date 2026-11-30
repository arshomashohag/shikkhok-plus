package com.shikkhokplus.app.core.designsystem

import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.ui.graphics.Color

/**
 * The palette, as the v2 design system ("Calm Ledger") fixes it.
 *
 * **One blue for actions. Everything else is ink, until money is
 * involved.** Status is a soft tint with its word; solid red is kept for
 * the one count that needs action today (the urgent badge). Anything
 * else that wants attention gets weight or position instead.
 *
 * **The values mirror `web/src/styles/tokens.css`**, so a screenshot of
 * either client matches. Every text pair is computed with the WCAG 2.x
 * luminance formula, not estimated, and `StatusColorsContrastTest` holds
 * each to WCAG AA (4.5:1). The lowest text pair in either theme is ink-3
 * on the sunken container at 5.13:1; the ratios beside each token are
 * what that test measures.
 *
 * **Why v2 drops the old 7:1 text floor.** v1 held every text token to
 * 7:1 for direct sun on a budget LCD. The approved v2 design keeps that
 * margin for the ink that carries reading (ink 17.8:1, ink-2 8.0:1) and
 * spends less on meta text (ink-3 5.8:1) and on the status words, whose
 * tints are lighter so the screen reads calm. Each still clears AA with
 * room.
 *
 * `outline` (4.59:1 on surface) is for borders and icons only. It never
 * carries text.
 *
 * **Dark surfaces are near-black (#0F1215), not pure black.** Black
 * smears while scrolling on cheap OLED panels, and many budget phones
 * are LCD anyway, where it saves nothing.
 */

// Light ---------------------------------------------------------------

/** Action blue. 8.14:1 on surface, 7.52:1 on the page. */
internal val BluePrimaryLight = Color(0xFF1D4F91)

/** "Primary soft": selected chips, the active nav pill, tonal buttons. */
internal val BlueContainerLight = Color(0xFFE6EEFA)

/** Text on [BlueContainerLight]. 8.97:1 (primary itself is 6.97:1). */
internal val OnBlueContainerLight = Color(0xFF173F75)

/** Neutral slate. Never decorative. */
internal val SlateSecondaryLight = Color(0xFF4A5668)

/** Form errors only, never a payment state. 7.56:1 on surface. */
internal val ErrorLight = Color(0xFFA3201A)

/** The page behind every surface. */
internal val BackgroundLight = Color(0xFFF4F6F9)

/** Cards, sheets and bars. */
internal val SurfaceLight = Color(0xFFFFFFFF)

/** "Sunken": one step from surface, for grouped rows and segmented tracks. */
internal val SurfaceContainerLight = Color(0xFFEEF1F5)

/** Two steps: table headers, pressed rows. */
internal val SurfaceContainerHighLight = Color(0xFFE4E8EE)

/** Ink: headings, body, money. 17.79:1 on surface, 16.44:1 on the page. */
internal val OnSurfaceLight = Color(0xFF14181F)

/** Ink 2: secondary text and labels. 8.02:1 on surface, 7.08:1 sunken. */
internal val OnSurfaceVariantLight = Color(0xFF475161)

/**
 * Ink 3: meta lines and captions, the lightest grey text may use.
 * 5.81:1 on surface, 5.37:1 on the page, 5.13:1 on the sunken container.
 */
internal val InkTertiaryLight = Color(0xFF5C6675)

/** Borders and icons. 4.59:1 on surface — **not for text**. */
internal val OutlineLight = Color(0xFF6E7682)

/** Dividers and resting field borders only. */
internal val OutlineVariantLight = Color(0xFFD3D9E1)

/** Hairlines between rows and around cards. Not for text. */
internal val HairlineLight = Color(0xFFE3E7ED)

/** Error banners (O1, O2, O3, T8): a refusal the person must read. */
internal val ErrorContainerLight = Color(0xFFFCE3E1)

/** Text on [ErrorContainerLight]. 10.14:1. */
internal val OnErrorContainerLight = Color(0xFF6A110C)

/** Snackbars and the "now showing" notice (G1). */
internal val InverseSurfaceLight = Color(0xFF2A2F36)

/** Text on [InverseSurfaceLight]. 11.89:1. */
internal val InverseOnSurfaceLight = Color(0xFFEEF1F5)

/** Information banners (O1 "added already", T7 acceptance count). */
val InfoContainerLight = Color(0xFFEEF3FC)

// Dark ----------------------------------------------------------------

/** Action blue, dark. 10.34:1 on surface. */
internal val BluePrimaryDark = Color(0xFFA9C7FF)

/** Text on [BluePrimaryDark]. 9.06:1. */
internal val OnBluePrimaryDark = Color(0xFF0B2447)

/** Tonal companion, dark. */
internal val BlueContainerDark = Color(0xFF1E3F6E)

/** Text on [BlueContainerDark]. 8.16:1. */
internal val OnBlueContainerDark = Color(0xFFD8E3F7)

/** Neutral slate, dark. */
internal val SlateSecondaryDark = Color(0xFFB9C4D6)

/** Form errors only, dark. 10.40:1. */
internal val ErrorDark = Color(0xFFFFB4AB)

/** Near-black, deliberately not #000. */
internal val BackgroundDark = Color(0xFF0F1215)

/** Cards and sheets, dark. */
internal val SurfaceDark = Color(0xFF15191E)

/** Sunken, dark. */
internal val SurfaceContainerDark = Color(0xFF1C2128)

/** Two steps up, dark. */
internal val SurfaceContainerHighDark = Color(0xFF252B33)

/** Ink, dark. 14.50:1 on surface. */
internal val OnSurfaceDark = Color(0xFFE6E9EE)

/** Ink 2, dark. 9.83:1 on surface. */
internal val OnSurfaceVariantDark = Color(0xFFBAC2CE)

/** Ink 3, dark. 6.93:1 on surface, 6.36:1 on the sunken container. */
internal val InkTertiaryDark = Color(0xFF9AA3B1)

/** Borders and icons, dark. 5.62:1 — **not for text**. */
internal val OutlineDark = Color(0xFF8A929E)

/** Dividers only, dark. */
internal val OutlineVariantDark = Color(0xFF343B45)

/** Hairlines, dark. */
internal val HairlineDark = Color(0xFF2A3039)

/** Error banners, dark. */
internal val ErrorContainerDark = Color(0xFF5C1712)

/** Text on [ErrorContainerDark]. 10.24:1. */
internal val OnErrorContainerDark = Color(0xFFFFDAD6)

/** Information banners, dark. */
val InfoContainerDark = Color(0xFF1A2A44)

/**
 * The light scheme.
 *
 * `surfaceVariant` is mapped to the container tone rather than left at
 * M3's default, because the design tells layers apart by surface tone
 * instead of by shadow — there are no elevations to read.
 */
internal val ShikkhokLightColors = lightColorScheme(
    primary = BluePrimaryLight,
    onPrimary = SurfaceLight,
    primaryContainer = BlueContainerLight,
    onPrimaryContainer = OnBlueContainerLight,
    secondary = SlateSecondaryLight,
    onSecondary = SurfaceLight,
    error = ErrorLight,
    onError = SurfaceLight,
    background = BackgroundLight,
    onBackground = OnSurfaceLight,
    surface = SurfaceLight,
    onSurface = OnSurfaceLight,
    surfaceVariant = SurfaceContainerLight,
    onSurfaceVariant = OnSurfaceVariantLight,
    surfaceContainer = SurfaceContainerLight,
    surfaceContainerHigh = SurfaceContainerHighLight,
    outline = OutlineLight,
    outlineVariant = OutlineVariantLight,
    // **Every remaining role set**, rather than left at M3's purple
    // defaults: a stock Card read surfaceContainerHighest, a selected
    // chip secondaryContainer, and both came out lavender.
    secondaryContainer = BlueContainerLight,
    onSecondaryContainer = OnBlueContainerLight,
    tertiary = BluePrimaryLight,
    onTertiary = SurfaceLight,
    tertiaryContainer = InfoContainerLight,
    onTertiaryContainer = OnBlueContainerLight,
    errorContainer = ErrorContainerLight,
    onErrorContainer = OnErrorContainerLight,
    surfaceContainerLowest = SurfaceLight,
    surfaceContainerLow = SurfaceLight,
    surfaceContainerHighest = SurfaceContainerHighLight,
    surfaceDim = BackgroundLight,
    surfaceBright = SurfaceLight,
    inverseSurface = InverseSurfaceLight,
    inverseOnSurface = InverseOnSurfaceLight,
    inversePrimary = BluePrimaryDark,
    // tokens.css --scrim: rgb(21 25 31 / 45%).
    scrim = Color(0x7315191F),
)

/** The dark scheme. Same roles, same contrast policy. */
internal val ShikkhokDarkColors = darkColorScheme(
    primary = BluePrimaryDark,
    onPrimary = OnBluePrimaryDark,
    primaryContainer = BlueContainerDark,
    onPrimaryContainer = OnBlueContainerDark,
    secondary = SlateSecondaryDark,
    onSecondary = Color(0xFF15191E),
    error = ErrorDark,
    onError = Color(0xFF1F0000),
    background = BackgroundDark,
    onBackground = OnSurfaceDark,
    surface = SurfaceDark,
    onSurface = OnSurfaceDark,
    surfaceVariant = SurfaceContainerDark,
    onSurfaceVariant = OnSurfaceVariantDark,
    surfaceContainer = SurfaceContainerDark,
    surfaceContainerHigh = SurfaceContainerHighDark,
    outline = OutlineDark,
    outlineVariant = OutlineVariantDark,
    secondaryContainer = BlueContainerDark,
    onSecondaryContainer = OnBlueContainerDark,
    tertiary = BluePrimaryDark,
    onTertiary = OnBluePrimaryDark,
    tertiaryContainer = InfoContainerDark,
    onTertiaryContainer = OnBlueContainerDark,
    errorContainer = ErrorContainerDark,
    onErrorContainer = OnErrorContainerDark,
    surfaceContainerLowest = SurfaceDark,
    surfaceContainerLow = SurfaceDark,
    surfaceContainerHighest = SurfaceContainerHighDark,
    surfaceDim = BackgroundDark,
    surfaceBright = SurfaceContainerHighDark,
    inverseSurface = OnSurfaceDark,
    inverseOnSurface = SurfaceDark,
    inversePrimary = BluePrimaryLight,
    // tokens.css --scrim, dark: rgb(0 0 0 / 60%).
    scrim = Color(0x99000000),
)
