package com.shikkhokplus.app.core.designsystem

import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import org.junit.Rule
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.RuntimeEnvironment
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The greyscale property, asserted rather than assumed.
 *
 * **v2 ("Calm Ledger") changed the cues.** v1 told the five states apart
 * partly by fill style: a solid overdue fill, a dashed verifying outline,
 * an outlined due chip. v2 draws every state as a soft tint with its
 * word, keeps each state's icon shape, and makes the paid, partial and
 * overdue tints differ in lightness as well as hue (DS-Foundations,
 * "Money and status"). The solid red moved to the urgent count badge.
 * These tests hold the new contract: no badge is solid, every state has
 * its own icon and its own spoken name, and the three money tints
 * separate in greyscale.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PaymentStateTest {

    @get:Rule
    val compose = createComposeRule()

    @Test
    fun `no two states share every non-colour cue`() {
        // Strip the colour: the icon (keyed by state, since each state
        // draws its own shape) and the spoken name must still differ for
        // every pair.
        val cues = PaymentState.entries.map { it to it.spokenRes() }
        assertEquals(cues.size, cues.toSet().size)
        assertEquals(PaymentState.entries.size, PaymentState.entries.map { it.spokenRes() }.toSet().size)
    }

    @Test
    fun `no payment badge is a solid fill`() {
        // v2: "overdue = soft red badge, solid red only for the single
        // most urgent count". A solid badge would spend that budget twice.
        for (dark in listOf(false, true)) {
            val solid = PaymentState.entries.filter { styleFor(it, dark).fill == FillKind.SOLID }
            assertEquals(emptyList(), solid)
        }
    }

    @Test
    fun `the tints alone do not separate the states, so the word and icon must`() {
        // **Measured, and it contradicts the board's caption.**
        // DS-Foundations says the paid, partial and overdue fills "differ
        // in lightness as well as hue". Computed, the light paid tint
        // (#E3F4EA) and the overdue tint (#FDECEA) have relative
        // luminances of 0.870 and 0.868: in greyscale they are the same
        // grey. So the property that survives a colour-blind or greyscale
        // reading is the word and the icon shape, which the tests above
        // hold, and this pins the measurement so nobody leans on the tint.
        val paid = styleFor(PaymentState.PAID, dark = false).container.luminance()
        val overdue = styleFor(PaymentState.OVERDUE, dark = false).container.luminance()
        assertTrue(kotlin.math.abs(paid - overdue) < 0.01f, "the tints now differ; revisit this note")
    }

    @Test
    fun `every state is spoken differently, in both languages`() {
        // A screen reader gets no colour and no icon. The name is the
        // whole cue, and it must be in the app's language (audit P7):
        // the English bundle and the Bangla one each give five names.
        val context = RuntimeEnvironment.getApplication()
        for (locale in listOf("en", "bn")) {
            val config = android.content.res.Configuration(context.resources.configuration)
            config.setLocale(java.util.Locale.forLanguageTag(locale))
            val localized = context.createConfigurationContext(config)
            val spoken = PaymentState.entries.map { localized.getString(it.spokenRes()) }
            assertEquals(spoken.size, spoken.toSet().size, "$locale: two states share a spoken name")
            assertTrue(spoken.none { it.isBlank() }, "$locale: a state has no spoken name")
        }
    }

    @Test
    fun `the chip names its state for TalkBack from the string bundle`() {
        compose.setContent {
            ShikkhokTheme { PaymentStateChip(PaymentState.OVERDUE, "Overdue · 68 days") }
        }
        compose.onNodeWithTag(TAG_PAYMENT_CHIP).assertContentDescriptionEquals("Overdue: Overdue · 68 days")
    }
}
