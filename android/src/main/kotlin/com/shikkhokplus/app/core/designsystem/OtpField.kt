package com.shikkhokplus.app.core.designsystem

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.res.stringResource
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.ui.AutofillHint
import com.shikkhokplus.app.core.ui.autofill

/** How many digits an OTP carries. */
const val OTP_LENGTH: Int = 6

/**
 * Which way the six boxes should read right now.
 */
enum class OtpFieldState {
    /** Being typed, or waiting for the first digit. */
    EDITING,

    /** All six present and being checked. */
    CHECKING,

    /** The server refused the code. */
    WRONG,
}

/**
 * Six boxes for a six-digit code.
 *
 * **It verifies itself on the sixth digit; there is no button.** That
 * is the design's call and it is the right one here: the code is
 * exactly six digits, so the moment the sixth arrives there is nothing
 * left to decide, and a button would be one more tap between a teacher
 * and their classes. It also makes the SMS Retriever path seamless —
 * Android fills all six at once and the check starts without anyone
 * touching the screen.
 *
 * **One real text field underneath, six boxes drawn over it.** Six
 * separate fields would each need focus management, backspace handling
 * and their own autofill behaviour, and SMS autofill would fill only
 * the first. A single field keeps the platform's keyboard, selection
 * and autofill intact, and the boxes are presentation.
 *
 * @param code The digits entered so far
 * @param onCodeChange Called with the new value, already filtered to
 *   digits and capped at [OTP_LENGTH]
 * @param onComplete Called once when the sixth digit arrives
 * @param state How the boxes should read
 * @param modifier The layout modifier
 * @param enabled Whether typing is accepted; false while checking, so
 *   a seventh keystroke cannot race the request
 * @param error Why the last code was refused, tied to the field so
 *   TalkBack reads it with the field (v2); null when nothing is wrong
 */
@Composable
fun OtpField(
    code: String,
    onCodeChange: (String) -> Unit,
    onComplete: () -> Unit,
    state: OtpFieldState,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    error: String? = null,
) {
    // The field's own name, in the app's language (v2, audit P6/P7): the
    // real input is a 1dp field under painted boxes, and unnamed it read
    // as an anonymous edit box.
    val label = stringResource(R.string.fam_auth_code_field)
    val focus = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current

    // **Focus AND an explicit show.** Reported from a device: once the
    // keyboard was dismissed it never came back. Dismissing it leaves
    // the hidden field focused, and asking an already-focused field for
    // focus changes nothing, so the keypad stayed down and no code
    // could be typed. Showing the keyboard outright does not depend on
    // focus having moved.
    val summonKeyboard = {
        runCatching { focus.requestFocus() }
        keyboard?.show()
    }

    val accept: (String) -> Unit = { raw ->
        if (enabled) {
            val digits = otpDigits(raw)
            if (digits != code) {
                onCodeChange(digits)
                if (digits.length == OTP_LENGTH) onComplete()
            }
        }
    }

    Box(modifier) {
        BasicTextField(
            value = code,
            onValueChange = accept,
            keyboardOptions = KeyboardOptions(
                keyboardType = KeyboardType.NumberPassword,
            ),
            enabled = enabled,
            singleLine = true,
            modifier = Modifier
                // The field carries the test tag and the accessibility
                // label: it is the thing that actually holds the value,
                // so `performTextInput` and a screen reader both reach
                // the real input rather than a decoration.
                .testTag(TAG_OTP_FIELD)
                .focusRequester(focus)
                // **The one-time-code autofill hint** (audit P6): the
                // autofill service and the keyboard may offer the code
                // from the SMS the person received, and a pick fills all
                // six boxes at once. No SMS permission and no Play
                // Services SDK: the app reads nothing [TC-5].
                .autofill(AutofillHint.ONE_TIME_CODE, accept)
                .semantics {
                    contentDescription = label
                    error?.let { error(it) }
                }
                .size(1.dp),
            decorationBox = { _ ->
                // Drawn by the boxes below, not by the field itself.
            },
        )

        // **Tapping any box clears all six after a wrong code** (O3), so
        // the person types the new attempt into empty boxes rather than
        // deleting six digits one by one. Otherwise a tap only brings
        // the keyboard back, which a dismissed keyboard otherwise hides.
        Row(
            Modifier
                .fillMaxWidth()
                .clickable(enabled = enabled, onClickLabel = null) {
                    if (state == OtpFieldState.WRONG) onCodeChange("")
                    summonKeyboard()
                },
            horizontalArrangement = Arrangement.spacedBy(Spacing.tight),
        ) {
            repeat(OTP_LENGTH) { index ->
                OtpBox(
                    position = index + 1,
                    digit = code.getOrNull(index)?.toString() ?: "",
                    focused = state == OtpFieldState.EDITING && index == code.length,
                    state = state,
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }

    // Keyed on `enabled`, not Unit: the field is disabled while a code
    // is checked, which drops its focus, so a refused code would
    // otherwise leave the person with no keyboard to type the next one.
    LaunchedEffect(enabled) { if (enabled) summonKeyboard() }
}

/**
 * One box.
 *
 * @param position Which box, from 1
 * @param digit The digit shown, or empty
 * @param focused Whether the caret is conceptually here
 * @param state How the field as a whole reads
 * @param modifier The layout modifier
 */
@Composable
private fun OtpBox(
    position: Int,
    digit: String,
    focused: Boolean,
    state: OtpFieldState,
    modifier: Modifier = Modifier,
) {
    val scheme = MaterialTheme.colorScheme
    val status = MaterialTheme.statusColors
    val shape = RoundedCornerShape(10.dp)

    // Two cues, not one: the border colour AND the fill change, so the
    // wrong-code state is not carried by hue alone.
    val border = when {
        state == OtpFieldState.WRONG -> scheme.error
        state == OtpFieldState.CHECKING -> status.successInk
        focused -> scheme.primary
        else -> scheme.outlineVariant
    }
    // The board's pale fills are drawn on a white page; on a dark one
    // they would glare, so the dark status set carries its own
    // containers for these two tints.
    val fill = when (state) {
        OtpFieldState.WRONG -> status.errorTint
        OtpFieldState.CHECKING -> status.successTint
        OtpFieldState.EDITING -> scheme.surface
    }
    val width = if (state == OtpFieldState.EDITING && !focused) 1.5.dp else 2.dp
    // In the app's language (audit P7): this said "empty" in English.
    val spoken =
        if (digit.isEmpty()) {
            stringResource(R.string.otp_box_empty, position, OTP_LENGTH)
        } else {
            stringResource(R.string.otp_box_filled, position, OTP_LENGTH, digit)
        }

    Box(
        modifier
            .height(60.dp)
            .background(fill, shape)
            .border(width, border, shape)
            .semantics { contentDescription = spoken },
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = digit,
            style = MaterialTheme.typography.headlineMedium,
            fontWeight = FontWeight.Bold,
            color = scheme.onSurface,
            textAlign = TextAlign.Center,
        )
    }
}

/**
 * The code as typed, pasted or autofilled, reduced to at most six ASCII
 * digits.
 *
 * Accepts Bengali digits, because a teacher reading the code off an SMS
 * may be on a Bangla keyboard; an autofilled message body keeps only its
 * digits.
 *
 * @param raw What arrived
 * @return Up to [OTP_LENGTH] digits
 */
internal fun otpDigits(raw: String): String =
    raw
        .mapNotNull { c ->
            when {
                c in '0'..'9' -> c
                c in '০'..'৯' -> '0' + (c - '০')
                else -> null
            }
        }
        .take(OTP_LENGTH)
        .joinToString("")

/** Stable test identifier for the code input. Not user-visible text. */
const val TAG_OTP_FIELD: String = "auth_code_field"
