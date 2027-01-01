package com.shikkhokplus.app.feature.marks.ui

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.ConfirmationSheet
import com.shikkhokplus.app.core.designsystem.SecondaryButton
import com.shikkhokplus.app.core.designsystem.ShikkhokTextField
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.marks.MarkRow

/** The correction sheet's mark field. Not user-visible text. */
const val TAG_MARK_CORRECT_FIELD: String = "mark_correct_field"

/** The correction sheet's "Mark absent". */
const val TAG_MARK_CORRECT_ABSENT: String = "mark_correct_absent"

/**
 * "Publish marks to 18 students and their guardians?" (T-Marks-Publish-M).
 *
 * **A broadcast, so the button is blue and names the verb**, and the
 * sheet says who is told and how: each student and each guardian who has
 * accepted gets a notification and sees the result on Progress. The count
 * is the seats on this sheet that can be marked.
 *
 * @param students How many students the results go to
 * @param onPublish Publishes
 * @param onDismiss Backs out
 */
@Composable
internal fun PublishSheet(students: Int, onPublish: () -> Unit, onDismiss: () -> Unit) {
    ConfirmationSheet(
        title = pluralStringResource(R.plurals.marks_publish_title, students, Numerals.count(students)),
        consequence = stringResource(R.string.marks_publish_body),
        confirmLabel = stringResource(R.string.marks_publish),
        onConfirm = onPublish,
        onDismiss = onDismiss,
        extra = {
            Text(
                stringResource(R.string.marks_publish_after),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        },
    )
}

/**
 * "Correct তাসনিম's mark" (T-Results-M): what is recorded now, a new
 * mark, or absent; the family sees a correction at once and is told
 * again, and the history keeps every change.
 *
 * **Format only**: the field takes a number; whether it is within the
 * total is the server's check, and a refusal comes back on the screen.
 * An empty field saves nothing, because empty is not zero.
 *
 * @param row The seat
 * @param totalMarks What the exam is out of
 * @param onSave Called with the new mark
 * @param onAbsent Records the seat absent
 * @param onDismiss Backs out
 */
@Composable
internal fun CorrectMarkSheet(
    row: MarkRow,
    totalMarks: Int,
    onSave: (Double) -> Unit,
    onAbsent: () -> Unit,
    onDismiss: () -> Unit,
) {
    var typed by rememberSaveable(row.enrollmentId) { mutableStateOf(row.marks?.let(Numerals::mark).orEmpty()) }
    val name = Numerals.freeText(row.displayName)
    val now = row.marks?.let(Numerals::mark) ?: stringResource(MessageKeys.resolve(row.stateLabel))
    val mark = typedMark(typed)
    ConfirmationSheet(
        title = stringResource(R.string.marks_correct_title, name),
        consequence =
            stringResource(R.string.marks_correct_now, now) + "\n" + stringResource(R.string.marks_correct_note),
        confirmLabel = stringResource(R.string.marks_correct_save),
        onConfirm = { mark?.let(onSave) },
        onDismiss = onDismiss,
        extra = {
            ShikkhokTextField(
                value = typed,
                onValueChange = { typed = markText(it) },
                label = stringResource(R.string.marks_correct_new),
                help = stringResource(R.string.marks_correct_out_of, Numerals.count(totalMarks)),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                fieldModifier = Modifier.testTag(TAG_MARK_CORRECT_FIELD),
            )
            SecondaryButton(
                stringResource(R.string.marks_correct_absent),
                onAbsent,
                Modifier.fillMaxWidth().testTag(TAG_MARK_CORRECT_ABSENT),
            )
        },
    )
}

/**
 * What a typed correction keeps: Latin digits and one point, within the
 * keypad's own limits. Format only.
 *
 * @param text What the keyboard produced
 * @return The mark as typed
 */
internal fun markText(text: String): String =
    text.filter { it in '0'..'9' || it == '.' }.fold("") { acc, key -> typedNext(acc, key) }
