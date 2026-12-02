package com.shikkhokplus.app.core.screenshot

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.text.TextLayoutResult
import com.shikkhokplus.app.core.designsystem.ShikkhokTheme
import com.shikkhokplus.app.core.designsystem.TextScale
import com.shikkhokplus.app.core.settings.TextSizeChoice
import java.io.File
import kotlin.math.roundToInt
import kotlin.test.fail
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/*
 * A 360 x 800dp phone: the narrowest width in common use, so a layout that
 * holds here holds on the low-end phones the pilot teachers carry. xhdpi
 * keeps the images legible without making them large.
 */
private const val PHONE_EN = "en-w360dp-h800dp-port-notnight-xhdpi"
private const val PHONE_BN = "bn-w360dp-h800dp-port-notnight-xhdpi"
private const val PHONE_BN_NIGHT = "bn-w360dp-h800dp-port-night-xhdpi"

/**
 * One way a screen is drawn.
 *
 * @property tag The image's file name
 * @property dark Whether the dark scheme is drawn
 * @property textScale The Settings text size on top of the phone's own
 */
enum class Variant(val tag: String, val dark: Boolean, val textScale: Float) {
    /** English, light, default text size. */
    EN("en", dark = false, textScale = TextSizeChoice.SYSTEM.scale),

    /** Bangla, light, default text size. */
    BN("bn", dark = false, textScale = TextSizeChoice.SYSTEM.scale),

    /** Bangla, dark. */
    BN_DARK("bn-dark", dark = true, textScale = TextSizeChoice.SYSTEM.scale),

    /** Bangla at the largest text size Settings offers: where layouts break first. */
    BN_LARGEST("bn-largest", dark = false, textScale = TextSizeChoice.LARGEST.scale),
}

/**
 * A piece of text as it was laid out.
 *
 * @property text What it says
 * @property fontSizeSp Its size before the text scale, in sp
 * @property top Its top edge in the window, in px
 * @property clipped Whether it overflowed its space without an ellipsis
 * @property shortened Whether it was cut short with an ellipsis
 */
data class LaidOutText(
    val text: String,
    val fontSizeSp: Float,
    val top: Float,
    val clipped: Boolean,
    val shortened: Boolean,
)

/**
 * Draws one screen as the app draws it, in [Variant]'s four ways, to PNG,
 * and fails when any text is clipped.
 *
 * **Why this exists.** The team practice requires a verifier for the
 * obligation that longer Bangla text does not break the layout
 * [TC-15, D-43], and until now it had none. Each subclass renders one
 * screen from sample state built the way the app builds it (through the
 * feature's own mapper wherever one exists), on the JVM through
 * Robolectric's native graphics, so no emulator is needed and it runs in
 * `make check`.
 *
 * **What fails, and what is only recorded.** Text that does not fit its
 * space and has no ellipsis fails the test ([TextFit] says how that is
 * measured): a word is dropped or a glyph is cut, with nothing on screen
 * to say so, and in Bangla a cut vowel sign changes the word. The first
 * run found exactly this: a payer's surname dropped whole on Today at the
 * largest text size. Text cut short with an ellipsis was designed to be,
 * so it is listed in the report beside the image for a reviewer to judge,
 * not failed. A container that crops its child is not detected; the
 * images are the check for that.
 *
 * **What is written.** `<dir>/<screen>/<variant>.png`, the first screen as
 * the window shows it, and `<variant>.txt`: the words and font sizes on
 * that first screen and any shortened text. The folder comes from the
 * `shikkhok.screenshots.dir` property the Gradle test task sets.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
abstract class ScreenshotTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    /** The screen's folder name, such as `teacher-today`. */
    protected abstract val name: String

    /** The screen with its sample state and its tab bar, as the app shows it. */
    @Composable
    protected abstract fun Screen()

    /** English, light. */
    @Test
    @Config(sdk = [34], qualifiers = PHONE_EN)
    fun english() = capture(Variant.EN)

    /** Bangla, light. */
    @Test
    @Config(sdk = [34], qualifiers = PHONE_BN)
    fun bangla() = capture(Variant.BN)

    /** Bangla, dark. */
    @Test
    @Config(sdk = [34], qualifiers = PHONE_BN_NIGHT)
    fun banglaDark() = capture(Variant.BN_DARK)

    /** Bangla at the largest text size. */
    @Test
    @Config(sdk = [34], qualifiers = PHONE_BN)
    fun banglaLargestText() = capture(Variant.BN_LARGEST)

    private fun capture(variant: Variant) {
        compose.setContent {
            ShikkhokTheme(darkTheme = variant.dark) {
                TextScale(variant.textScale) { Screen() }
            }
        }
        compose.waitForIdle()

        val root = compose.activity.window.decorView
        val image = Bitmap.createBitmap(root.width, root.height, Bitmap.Config.ARGB_8888)
        compose.runOnIdle { root.draw(Canvas(image)) }
        val texts = laidOutTexts()

        val dir = File(System.getProperty(DIR_PROPERTY) ?: DEFAULT_DIR, name).apply { mkdirs() }
        File(dir, "${variant.tag}.png").outputStream().use { image.compress(Bitmap.CompressFormat.PNG, 100, it) }
        File(dir, "${variant.tag}.txt").writeText(report(variant, texts, root.height))

        val clipped = texts.filter { it.clipped }
        if (clipped.isNotEmpty()) {
            fail(
                "$name (${variant.tag}): ${clipped.size} piece(s) of text clipped without an ellipsis: " +
                    clipped.joinToString { "\"${it.text}\"" },
            )
        }
    }

    private val textFit by lazy { TextFit(compose.activity.resources) }

    /** Every laid-out text on the screen, including any below the first screen. */
    private fun laidOutTexts(): List<LaidOutText> =
        compose
            .onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsActions.GetTextLayoutResult), useUnmergedTree = true)
            .fetchSemanticsNodes()
            .mapNotNull { node ->
                val results = mutableListOf<TextLayoutResult>()
                node.config[SemanticsActions.GetTextLayoutResult].action?.invoke(results)
                val layout = results.firstOrNull() ?: return@mapNotNull null
                val fit = textFit.of(layout)
                LaidOutText(
                    text = layout.layoutInput.text.text,
                    fontSizeSp = layout.layoutInput.style.fontSize.value,
                    top = node.boundsInWindow.top,
                    clipped = fit == Fit.CLIPPED,
                    shortened = fit == Fit.SHORTENED,
                )
            }

    private fun report(variant: Variant, texts: List<LaidOutText>, windowHeight: Int): String {
        val firstScreen = texts.filter { it.top < windowHeight && it.text.isNotBlank() }
        val words = firstScreen.sumOf { t -> t.text.split(Regex("\\s+")).count { w -> w.any(Char::isLetterOrDigit) } }
        val sizes = firstScreen.map { it.fontSizeSp.roundToInt() }.distinct().sorted()
        return buildString {
            appendLine("screen: $name")
            appendLine("variant: ${variant.tag} (text scale ${variant.textScale})")
            appendLine("first screen: $words words in ${firstScreen.size} pieces of text")
            appendLine("font sizes on the first screen (sp): ${sizes.joinToString()}")
            appendLine("clipped: ${texts.count { it.clipped }}")
            texts.filter { it.clipped }.forEach { appendLine("  - ${it.text}") }
            appendLine("shortened with an ellipsis: ${texts.count { it.shortened }}")
            texts.filter { it.shortened }.forEach { appendLine("  - ${it.text}") }
        }
    }

    private companion object {
        const val DIR_PROPERTY = "shikkhok.screenshots.dir"
        const val DEFAULT_DIR = "build/screenshots"
    }
}
