package com.shikkhokplus.app.core.designsystem

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Every text style the app can reach sits on the design's scale.
 *
 * **The mechanism that replaces "obvious in review".** Four Material
 * slots were left at their defaults on the reasoning that using one
 * would be noticed. They were used throughout the screens and nobody
 * noticed, so text fell below the 13sp floor and under the line-height
 * ratio Bangla needs. This test fails instead.
 *
 * The rules are the v2 design's own (DS-Foundations): "Caption 12/16 --
 * the floor; never smaller" for the size, and "line-height ≥1.6" for
 * Bangla, because tighter ratios clip Bangla conjuncts. Android sets the
 * Bangla leading on every step, since one font and one line height serve
 * both scripts (Type.kt).
 */
class TypographyScaleTest {

    /**
     * Every slot of M3's Typography, by name.
     *
     * Read by reflection over the getters so a slot added to Material in
     * a future release is checked too, rather than silently defaulting.
     */
    private fun allSlots(): Map<String, TextStyle> =
        Typography::class.java.methods
            .filter { it.parameterCount == 0 && it.returnType == TextStyle::class.java }
            .associate { it.name.removePrefix("get") to it.invoke(ShikkhokTypography) as TextStyle }

    private companion object {
        /** The design's Bangla leading: "line-height ≥1.6". */
        const val MIN_RATIO: Float = 1.6f

        /** The caption floor, in sp. */
        const val FLOOR_SP: Float = 12f
    }

    /**
     * The design's seven sizes with their Bangla-safe line heights, in sp:
     * display 32, heading 1 24, heading 2 20, heading 3 16, body 15,
     * small 13 and caption 12. Written out here rather than read from
     * [TypeSteps], so the test is a second statement of the table and not
     * the table checking itself.
     */
    private val designSteps =
        mapOf(32f to 52f, 24f to 40f, 20f to 32f, 16f to 26f, 15f to 24f, 13f to 21f, 12f to 20f)

    @Test
    fun `the scale's own table is the design's`() {
        assertEquals(designSteps, TypeSteps)
    }

    @Test
    fun `the reflection actually finds the slots`() {
        // Fifteen in Material 3 today. A reflection returning nothing
        // would make every test below pass vacuously.
        assertTrue(allSlots().size >= 15, "found only ${allSlots().keys}")
    }

    @Test
    fun `no style is smaller than the caption floor`() {
        val below = allSlots().filter { it.value.fontSize.value < FLOOR_SP }
        assertEquals(emptyMap(), below.mapValues { it.value.fontSize }, "below 12sp")
    }

    @Test
    fun `every style keeps the Bangla line-height ratio`() {
        // The exact-step test below pins every value precisely; this one
        // catches a slot that drifts off the scale in a direction that
        // clips.
        val tight =
            allSlots().filter { (_, style) ->
                style.lineHeight.value / style.fontSize.value < MIN_RATIO
            }
        assertEquals(
            emptyMap(),
            tight.mapValues { "${it.value.fontSize}/${it.value.lineHeight}" },
            "under 1.6x clips Bangla conjuncts",
        )
    }

    @Test
    fun `every style is one of the design's seven steps`() {
        // Not merely above the floor: ON the scale. A 14sp slot would
        // pass both tests above and still be a size the design never
        // drew or checked against Bangla.
        val off =
            allSlots().filter { (_, style) ->
                designSteps[style.fontSize.value] != style.lineHeight.value
            }
        assertEquals(
            emptyMap(),
            off.mapValues { "${it.value.fontSize}/${it.value.lineHeight}" },
            "not a step of the v2 scale",
        )
    }
}
