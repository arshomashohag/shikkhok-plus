package com.shikkhokplus.app.core.designsystem

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.runtime.Composable
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.unit.sp
import com.shikkhokplus.app.R

/**
 * The type scale, set for Bangla rather than for Latin.
 *
 * **Line height is at least 1.6x the size on every step** (v2, "Calm
 * Ledger": "line-height ≥1.6"). That is the whole reason this file
 * exists instead of M3's default `Typography`.
 * M3's 1.25-1.4x ratios were built for Latin and clip Bangla
 * conjuncts: a stack like `র্ধ্ব` or `স্ত্রী` carries a reph above the
 * line and a `ু`/`ূ`/`ৃ` below it, and at 1.2x the tops and tails are
 * cut off. The interface is English, but names, topics and notices are
 * usually Bangla [TC-15, D-43], so the worst Bangla case sets the
 * metric for every step — including the ones that only ever hold
 * English.
 *
 * **Three settings make that hold at runtime**, and all three are
 * needed:
 *
 * 1. an explicit `lineHeight` on every style, which is below;
 * 2. [LineHeightStyle] with `Trim.None`, so the first and last lines
 *    keep their leading instead of being trimmed flush — trimming is
 *    exactly what reintroduces the clipping;
 * 3. `includeFontPadding = false`, so the padding is not applied twice
 *    on top of our own.
 *
 * A fixed-height text box defeats all three, so screens must not set
 * one.
 *
 * Sizes are in sp and follow the system font scale to 200%. Layouts
 * are checked at 130%.
 *
 * **Guardian screens shift one step up the same scale**, so no
 * large-text mode is needed.
 *
 * **Five steps, each about 1.25x the one below** (declutter, 2026-12).
 * The v2 scale had seven (32, 24, 20, 16, 15, 13, 12), and the four
 * between 12 and 16 sat a point apart: a screen measured six or seven
 * sizes in one view, steps too close to read as hierarchy, so everything
 * read as one block of text. 15 folds up into 16 and 12 up into 13, so
 * nothing gets smaller, and the screen title grows to 26 so it leads.
 * Android has one bundled Noto font for both scripts and one line height
 * per style, and Bangla names sit inside English screens, so every step
 * keeps the leading Bangla needs: at least 1.6x.
 *
 * The steps map onto M3 slots as:
 *
 * | Step    | M3 slot        | sp / line | Use                              |
 * |---------|----------------|-----------|----------------------------------|
 * | money   | displaySmall   | 32 / 52   | The one money total a screen shows|
 * | title   | headlineMedium | 26 / 42   | Screen titles, money leads       |
 * | section | titleLarge     | 20 / 32   | Section and card titles          |
 * | body    | bodyMedium     | 16 / 26   | Rows and body. Mobile never below.|
 * | meta    | bodySmall      | 13 / 21   | Meta lines, hints, captions. The floor. |
 *
 * `titleMedium` (row titles) and `labelLarge` (buttons) are the body
 * step at SemiBold; `labelSmall` and `labelMedium` are the meta step at
 * Medium. The web client and the hub use the same five sizes.
 */

/**
 * The scale's five steps, size to line height in sp.
 *
 * The one table both typography tests hold every slot to.
 */
internal val TypeSteps: Map<Float, Float> =
    mapOf(32f to 52f, 26f to 42f, 20f to 32f, 16f to 26f, 13f to 21f)

/**
 * Keeps the leading on the first and last line.
 *
 * `Trim.None` is the load-bearing value. The default trims the first
 * ascent and last descent flush to the box, which removes the space
 * the Bangla reph and vowel marks occupy.
 */
private val BanglaSafeLineHeight = LineHeightStyle(
    alignment = LineHeightStyle.Alignment.Center,
    trim = LineHeightStyle.Trim.None,
)

/** Suppresses Android's own font padding so ours is not doubled. */
@Suppress("DEPRECATION")
private val NoExtraPadding = PlatformTextStyle(includeFontPadding = false)

/**
 * Noto Sans with Noto Sans Bengali, the design's typeface on every board.
 *
 * **One font file per weight holds both scripts** (built by
 * `android/fonts/build_fonts.py`). Compose picks one font per weight and
 * leaves any glyph it lacks to the system, so a Latin-only Noto would
 * still have rendered Bangla in whatever the phone's maker ships, and
 * the app rendered everything in Roboto before this was bundled — with
 * SemiBold synthesised, since Roboto has no 600.
 */
val NotoSans: FontFamily =
    FontFamily(
        Font(R.font.noto_regular, FontWeight.Normal),
        Font(R.font.noto_medium, FontWeight.Medium),
        Font(R.font.noto_semibold, FontWeight.SemiBold),
        Font(R.font.noto_bold, FontWeight.Bold),
        Font(R.font.noto_extrabold, FontWeight.ExtraBold),
    )

private fun banglaSafe(
    sizeSp: Int,
    lineHeightSp: Int,
    weight: FontWeight,
): TextStyle = TextStyle(
    fontFamily = NotoSans,
    fontSize = sizeSp.sp,
    lineHeight = lineHeightSp.sp,
    fontWeight = weight,
    lineHeightStyle = BanglaSafeLineHeight,
    platformStyle = NoExtraPadding,
)

/**
 * The scale.
 *
 * **Every one of M3's fifteen slots is mapped onto the scale's five
 * steps** ([TypeSteps]). None keeps a Material default.
 *
 * This used to override only the seven, leaving the rest at M3's
 * defaults on the reasoning that an unused slot would make its use
 * obvious in review. They were not unused: `titleMedium`, `bodySmall`,
 * `titleSmall` and `labelMedium` were used throughout the screens, so
 * much of the app's text was off the scale, below the design's floor,
 * and under the line-height ratio that keeps Bangla conjuncts from
 * clipping. Review did not catch it,
 * which is the case for making the rule mechanical rather than visible:
 * every slot is now a design step, and TypographyScaleTest fails if one
 * drops below the floor or the ratio.
 */
internal val ShikkhokTypography: Typography = Typography().let { base ->
    base.copy(
        displaySmall = banglaSafe(32, 52, FontWeight.Bold),
        headlineMedium = banglaSafe(26, 42, FontWeight.Bold),
        titleLarge = banglaSafe(20, 32, FontWeight.SemiBold),
        titleMedium = banglaSafe(16, 26, FontWeight.SemiBold),
        bodyMedium = banglaSafe(16, 26, FontWeight.Normal),
        bodySmall = banglaSafe(13, 21, FontWeight.Normal),
        labelSmall = banglaSafe(13, 21, FontWeight.Medium),
        // The slots the design does not name, each onto the step its
        // role matches. Same sizes as a design step, never between.
        displayLarge = banglaSafe(32, 52, FontWeight.Bold),
        displayMedium = banglaSafe(32, 52, FontWeight.Bold),
        headlineLarge = banglaSafe(26, 42, FontWeight.Bold),
        headlineSmall = banglaSafe(26, 42, FontWeight.Bold),
        titleSmall = banglaSafe(16, 26, FontWeight.SemiBold),
        bodyLarge = banglaSafe(16, 26, FontWeight.Normal),
        // Buttons: the body step at 600, as the web's `.btn` draws it.
        labelLarge = banglaSafe(16, 26, FontWeight.SemiBold),
        labelMedium = banglaSafe(13, 21, FontWeight.Medium),
    )
}

/**
 * A screen's money total: the one amount the screen exists to show.
 *
 * The design's display step, 32/52 Bold — the step its type table
 * reserves for big money.
 */
val MoneyTotal: TextStyle
    @Composable get() = MaterialTheme.typography.displaySmall

/**
 * An amount that leads a card: Today's outstanding summary, a payment
 * under review, a month's collections.
 *
 * The title step, 26/42 Bold. A name, not a new size, so call sites
 * cannot drift between three headline slots.
 */
val MoneyLead: TextStyle
    @Composable get() = MaterialTheme.typography.headlineMedium

/**
 * The guardian's scale (G1–G4): every slot the same or one design step
 * larger, never a size between steps.
 *
 * The guardian boards draw row titles and body at 16, grey lines one
 * step up from the standard meta, and card titles at 20 Bold. Those are
 * steps of the same five-step scale, so the larger text keeps the floor
 * and the Bangla line-height ratio by construction, and GuardianScaleTest
 * holds it to both, as TypographyScaleTest holds the standard scale.
 */
internal val GuardianTypography: Typography =
    ShikkhokTypography.copy(
        titleLarge = banglaSafe(20, 32, FontWeight.Bold),
        bodySmall = banglaSafe(16, 26, FontWeight.Normal),
        labelMedium = banglaSafe(16, 26, FontWeight.Medium),
    )
