package com.shikkhokplus.app.feature.auth

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import com.shikkhokplus.app.feature.auth.ui.HELP_LINE_DISPLAY
import com.shikkhokplus.app.feature.auth.ui.SignedOutBar
import com.shikkhokplus.app.feature.auth.ui.TAG_HELP_CALL
import com.shikkhokplus.app.feature.auth.ui.TAG_SIGNED_OUT_HELP
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/**
 * The signed-out Help sheet offers a person to call (Decisions #16): the
 * row shows the help line and hands the dialler exactly that number.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w400dp-h1600dp")
class HelpLineTest {
    @get:Rule
    val compose = createComposeRule()

    private fun showHelp(handler: UriHandler) {
        compose.setContent {
            CompositionLocalProvider(LocalUriHandler provides handler) {
                SignedOutBar(onNoCode = {}, onNumberChanged = {}, onLanguage = {})
            }
        }
        compose.onNodeWithTag(TAG_SIGNED_OUT_HELP).performClick()
    }

    @Test
    fun `Help shows the help line and opens the dialler with it`() {
        val opened = mutableListOf<String>()
        showHelp(
            object : UriHandler {
                override fun openUri(uri: String) {
                    opened += uri
                }
            },
        )

        compose.onNodeWithText("Call for help").assertIsDisplayed()
        compose.onNodeWithText(HELP_LINE_DISPLAY).assertIsDisplayed()
        assertEquals("+880 1995-835189", HELP_LINE_DISPLAY)

        // The row's own click action, as TalkBack invokes it: under
        // Robolectric the sheet's full-screen scrim takes injected touches.
        compose.onNodeWithTag(TAG_HELP_CALL).performSemanticsAction(SemanticsActions.OnClick)
        assertEquals(listOf("tel:+8801995835189"), opened)
    }

    @Test
    fun `a device with no dialler keeps the sheet and the number on screen`() {
        showHelp(
            object : UriHandler {
                override fun openUri(uri: String): Unit = throw IllegalArgumentException("no dialler")
            },
        )

        compose.onNodeWithTag(TAG_HELP_CALL).performSemanticsAction(SemanticsActions.OnClick)
        compose.onNodeWithText(HELP_LINE_DISPLAY).assertIsDisplayed()
    }
}
