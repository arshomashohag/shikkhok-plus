package com.shikkhokplus.app.core.screenshot

import android.content.res.Resources
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Typeface
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import com.shikkhokplus.app.R

/** How a piece of laid-out text fits its box. */
enum class Fit {
    /** Every glyph is inside. */
    FITS,

    /** Cut short with an ellipsis, as it was told to be. */
    SHORTENED,

    /** Cut without an ellipsis: part of the text is simply gone. */
    CLIPPED,
}

/**
 * Judges whether laid-out text fits the box it was given, by what was
 * drawn rather than by what was offered.
 *
 * **Not [TextLayoutResult.hasVisualOverflow].** That compares the box with
 * the width the paragraph was *offered*, and a label narrower than its row
 * is offered the whole row, so under Robolectric's renderer it reports
 * nearly every label as overflowing.
 *
 * **Not the line box's height either.** The Bangla-safe line heights
 * (Type.kt) add generous leading above and below every line, so a label in
 * a fixed-height bar or avatar routinely has a line box a few pixels taller
 * than its container while every glyph sits well inside. Measuring the
 * line box would fail those; measuring the ink does not, and still catches
 * a reph or a vowel sign that is cut.
 *
 * What counts as not fitting: a line wider than the box, lines dropped
 * past the line limit, or the glyphs of the first or last line reaching
 * outside the box, measured with the app's own font at the size drawn.
 *
 * @param resources Where the app's font files are read from
 */
class TextFit(private val resources: Resources) {
    private val typefaces = mutableMapOf<Int, Typeface>()

    /**
     * How [layout] fits.
     *
     * @param layout The text as Compose laid it out
     * @return Whether it fits, was shortened, or was clipped
     */
    fun of(layout: TextLayoutResult): Fit {
        if (!overflows(layout)) return Fit.FITS
        return if (layout.layoutInput.overflow == TextOverflow.Ellipsis) Fit.SHORTENED else Fit.CLIPPED
    }

    private fun overflows(layout: TextLayoutResult): Boolean {
        val box = layout.size
        val tooWide = (0 until layout.lineCount).any { line ->
            layout.getLineRight(line) - layout.getLineLeft(line) > box.width + SLACK_PX
        }
        if (tooWide || layout.multiParagraph.didExceedMaxLines) return true
        val last = layout.lineCount - 1
        val inkTop = layout.getLineBaseline(0) + inkBounds(layout, 0).top
        val inkBottom = layout.getLineBaseline(last) + inkBounds(layout, last).bottom
        return inkTop < -SLACK_PX || inkBottom > box.height + SLACK_PX
    }

    /** The ink of one line of [layout], relative to its baseline, in px. */
    private fun inkBounds(layout: TextLayoutResult, line: Int): Rect {
        val text = layout.layoutInput.text.text
        val shown = text.substring(layout.getLineStart(line), layout.getLineEnd(line, visibleEnd = true))
        val style = layout.layoutInput.style
        val paint =
            Paint().apply {
                typeface = typeface(style.fontWeight ?: FontWeight.Normal)
                textSize = with(layout.layoutInput.density) { style.fontSize.toPx() }
            }
        return Rect().also { paint.getTextBounds(shown, 0, shown.length, it) }
    }

    /** The app's font file for [weight]: one file per weight holds both scripts. */
    private fun typeface(weight: FontWeight): Typeface =
        typefaces.getOrPut(weight.weight) {
            val font =
                when {
                    weight.weight >= FontWeight.ExtraBold.weight -> R.font.noto_extrabold
                    weight.weight >= FontWeight.Bold.weight -> R.font.noto_bold
                    weight.weight >= FontWeight.SemiBold.weight -> R.font.noto_semibold
                    weight.weight >= FontWeight.Medium.weight -> R.font.noto_medium
                    else -> R.font.noto_regular
                }
            resources.getFont(font)
        }

    private companion object {
        /** Rounding between a float line width and an integer box. */
        const val SLACK_PX = 1f
    }
}
