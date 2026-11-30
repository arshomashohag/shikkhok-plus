package com.shikkhokplus.app.core.designsystem

import androidx.compose.material3.ColorScheme
import androidx.compose.ui.graphics.Color
import kotlin.math.pow
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Every status colour pair, measured in both themes.
 *
 * **Computed, not asserted.** The rule is WCAG AA, 4.5:1, for text and
 * 3:1 for borders, icons and swatches, and the first dark-theme defects
 * this file exists for were all literals someone believed met theirs:
 * Today's "short" ink was 1.86:1 on the dark card. So the ratio is
 * calculated from the WCAG 2 relative-luminance formula here, against
 * the real token objects, rather than copied from a comment.
 *
 * **v2 ("Calm Ledger") moved the text floor from the palette's own 7:1
 * to AA.** The approved design keeps the reading ink far above it (ink
 * 17.8:1, ink-2 8.0:1) and spends less on meta text and on the status
 * words over their lighter tints; the lowest text pair it draws is ink-3
 * on the sunken container, 5.13:1. Every pair the v2 tokens introduce is
 * listed here, in both themes, so the floor is a test rather than a
 * comment.
 */
class StatusColorsContrastTest {

    private data class Check(val name: String, val ink: Color, val ground: Color, val floor: Double)

    private fun pairs(status: StatusColors, scheme: ColorScheme): List<Check> = listOf(
        // The ledger inks on every surface they sit on.
        Check("onSurface on surface", scheme.onSurface, scheme.surface, TEXT),
        Check("onSurface on background", scheme.onSurface, scheme.background, TEXT),
        Check("onSurfaceVariant on surface", scheme.onSurfaceVariant, scheme.surface, TEXT),
        Check("onSurfaceVariant on background", scheme.onSurfaceVariant, scheme.background, TEXT),
        Check("onSurfaceVariant on surfaceContainer", scheme.onSurfaceVariant, scheme.surfaceContainer, TEXT),
        Check("onSurfaceVariant on surfaceContainerHigh", scheme.onSurfaceVariant, scheme.surfaceContainerHigh, TEXT),
        Check("metaInk on surface", status.metaInk, scheme.surface, TEXT),
        Check("metaInk on background", status.metaInk, scheme.background, TEXT),
        Check("metaInk on surfaceContainer", status.metaInk, scheme.surfaceContainer, TEXT),
        Check("primary on surface", scheme.primary, scheme.surface, TEXT),
        Check("primary on background", scheme.primary, scheme.background, TEXT),
        Check("onPrimary on primary", scheme.onPrimary, scheme.primary, TEXT),
        Check("onPrimaryContainer on primaryContainer", scheme.onPrimaryContainer, scheme.primaryContainer, TEXT),
        Check("primary on primaryContainer", scheme.primary, scheme.primaryContainer, TEXT),
        Check("onTertiaryContainer on tertiaryContainer", scheme.onTertiaryContainer, scheme.tertiaryContainer, TEXT),
        Check("error on surface", scheme.error, scheme.surface, TEXT),
        Check("onErrorContainer on errorContainer", scheme.onErrorContainer, scheme.errorContainer, TEXT),
        // The status words on their tints.
        Check("onPaidContainer on paidContainer", status.onPaidContainer, status.paidContainer, TEXT),
        Check("onSuccessFill on successFill", status.onSuccessFill, status.successFill, TEXT),
        Check("onPartialContainer on partialContainer", status.onPartialContainer, status.partialContainer, TEXT),
        Check("partialInk on surface", status.partialInk, scheme.surface, TEXT),
        Check("onDueContainer on dueContainer", status.onDueContainer, status.dueContainer, TEXT),
        Check("onOverdueContainer on overdueContainer", status.onOverdueContainer, status.overdueContainer, TEXT),
        Check("onUrgentFill on urgentFill", status.onUrgentFill, status.urgentFill, TEXT),
        Check(
            "onVerifyingContainer on verifyingContainer",
            status.onVerifyingContainer,
            status.verifyingContainer,
            TEXT,
        ),
        Check("heroCaption on primary", status.heroCaption, scheme.primary, TEXT),
        Check("onSurface on successTint", scheme.onSurface, status.successTint, TEXT),
        Check("onSurface on errorTint", scheme.onSurface, status.errorTint, TEXT),
        Check("inverseOnSurface on inverseSurface", scheme.inverseOnSurface, scheme.inverseSurface, TEXT),
        // Borders, icons and swatches.
        Check("outline on surface", scheme.outline, scheme.surface, NON_TEXT),
        Check("outline on background", scheme.outline, scheme.background, NON_TEXT),
        Check("successInk on surface", status.successInk, scheme.surface, NON_TEXT),
        Check("lateSwatch on surface", status.lateSwatch, scheme.surface, NON_TEXT),
        Check("dueSwatch on surface", status.dueSwatch, scheme.surface, NON_TEXT),
        Check("urgentFill badge on surface", status.urgentFill, scheme.surface, NON_TEXT),
        Check("inverseSurface notice on background", scheme.inverseSurface, scheme.background, NON_TEXT),
    )

    @Test
    fun `every light status pair meets its floor`() = assertFloors("light", LightStatusColors, ShikkhokLightColors)

    @Test
    fun `every dark status pair meets its floor`() = assertFloors("dark", DarkStatusColors, ShikkhokDarkColors)

    @Test
    fun `the formula reproduces the published black on white ratio`() {
        // A check on the checker: 21:1 is the WCAG maximum, by definition.
        assertEquals(21.0, contrast(Color.Black, Color.White), 0.01)
    }

    @Test
    fun `the v2 tokens measure what the design states`() {
        // DS-Foundations prints these ratios beside the swatches; a test
        // that recomputes them catches a token copied wrongly from the
        // board, which a floor alone would let through.
        assertEquals(17.79, contrast(ShikkhokLightColors.onSurface, ShikkhokLightColors.surface), 0.01)
        assertEquals(8.02, contrast(ShikkhokLightColors.onSurfaceVariant, ShikkhokLightColors.surface), 0.01)
        assertEquals(5.81, contrast(LightStatusColors.metaInk, ShikkhokLightColors.surface), 0.01)
        assertEquals(5.78, contrast(LightStatusColors.onPaidContainer, LightStatusColors.paidContainer), 0.01)
        assertEquals(5.75, contrast(LightStatusColors.onOverdueContainer, LightStatusColors.overdueContainer), 0.01)
        assertEquals(7.69, contrast(LightStatusColors.onVerifyingContainer, LightStatusColors.verifyingContainer), 0.01)
    }

    @Test
    fun `the formula catches the defect this file was written for`() {
        // #663C00 on the dark card: the old light-only "short" ink.
        assertTrue(contrast(Color(0xFF663C00), ShikkhokDarkColors.surface) < 2.0)
    }

    private fun assertFloors(theme: String, status: StatusColors, scheme: ColorScheme) {
        val failures =
            pairs(status, scheme).mapNotNull { pair ->
                val ratio = contrast(pair.ink, pair.ground)
                if (ratio < pair.floor) "${pair.name}: %.2f:1, needs %.1f:1".format(ratio, pair.floor) else null
            }
        assertTrue(failures.isEmpty(), "$theme theme pairs below their floor:\n" + failures.joinToString("\n"))
    }

    private fun contrast(a: Color, b: Color): Double {
        val la = relativeLuminance(a)
        val lb = relativeLuminance(b)
        return (maxOf(la, lb) + OFFSET) / (minOf(la, lb) + OFFSET)
    }

    private fun relativeLuminance(c: Color): Double =
        R_WEIGHT * linear(c.red) + G_WEIGHT * linear(c.green) + B_WEIGHT * linear(c.blue)

    private fun linear(channel: Float): Double {
        val v = channel.toDouble()
        return if (v <= KNEE) v / LINEAR_DIVISOR else ((v + GAMMA_OFFSET) / GAMMA_DIVISOR).pow(GAMMA)
    }

    private companion object {
        /** WCAG 1.4.3 (AA): text, the v2 floor (see Color.kt). */
        const val TEXT = 4.5

        /** WCAG 1.4.11: borders, swatches and other meaningful graphics. */
        const val NON_TEXT = 3.0

        const val OFFSET = 0.05
        const val R_WEIGHT = 0.2126
        const val G_WEIGHT = 0.7152
        const val B_WEIGHT = 0.0722
        const val KNEE = 0.04045
        const val LINEAR_DIVISOR = 12.92
        const val GAMMA_OFFSET = 0.055
        const val GAMMA_DIVISOR = 1.055
        const val GAMMA = 2.4
    }
}
