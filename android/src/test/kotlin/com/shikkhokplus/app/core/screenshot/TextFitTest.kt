package com.shikkhokplus.app.core.screenshot

import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.core.designsystem.ShikkhokTheme
import com.shikkhokplus.app.core.designsystem.TextScale
import kotlin.test.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * [TextFit] fails what is cut and passes what only looks cut on paper,
 * so the screenshot tests' failures mean something.
 *
 * Each case is one the screenshot tests met on a real screen.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "bn-w360dp-h800dp-xhdpi")
class TextFitTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private fun fitOf(
        text: String,
        width: Dp? = null,
        height: Dp? = null,
        maxLines: Int = Int.MAX_VALUE,
        overflow: TextOverflow = TextOverflow.Clip,
        scale: Float = 1f,
        style: @Composable () -> TextStyle = { MaterialTheme.typography.titleMedium },
    ): Fit {
        var layout: TextLayoutResult? = null
        compose.setContent {
            ShikkhokTheme(darkTheme = false) {
                TextScale(scale) {
                    var box: Modifier = Modifier
                    if (width != null) box = box.width(width)
                    if (height != null) box = box.height(height)
                    Box(box) {
                        Text(
                            text,
                            style = style(),
                            maxLines = maxLines,
                            overflow = overflow,
                            onTextLayout = { layout = it },
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
        return TextFit(compose.activity.resources).of(requireNotNull(layout))
    }

    @Test
    fun `a name with room fits`() {
        assertEquals(Fit.FITS, fitOf("Rifat Saha"))
    }

    @Test
    fun `a one-line name too wide for its row loses a word and is clipped`() {
        // Today's payer name at the largest text size: "Rifat Saha" drew as "Rifat".
        assertEquals(Fit.CLIPPED, fitOf("Rifat Saha", width = 60.dp, maxLines = 1))
    }

    @Test
    fun `the same name with an ellipsis is shortened, not clipped`() {
        assertEquals(Fit.SHORTENED, fitOf("Rifat Saha", width = 60.dp, maxLines = 1, overflow = TextOverflow.Ellipsis))
    }

    @Test
    fun `a Bangla label whose line box is taller than its bar but whose letters fit is not failed`() {
        // The Dues bar's subtitle at the largest text size: a 52px box, a
        // 56px line box, every glyph inside. Failing it would fail the
        // Bangla-safe line height rather than the layout.
        val fit = fitOf("৳83,200 বাকি", height = 26.dp, scale = 1.3f, style = { MaterialTheme.typography.bodySmall })
        assertEquals(Fit.FITS, fit)
    }

    @Test
    fun `a Bangla label in a box too short for its letters is clipped`() {
        val fit = fitOf("বুধবার, ২ ডিসেম্বর", height = 10.dp, style = { MaterialTheme.typography.bodySmall })
        assertEquals(Fit.CLIPPED, fit)
    }
}
