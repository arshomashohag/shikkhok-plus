package com.shikkhokplus.app.feature.classcalendar.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.BadgeTone
import com.shikkhokplus.app.core.designsystem.DockedActionBar
import com.shikkhokplus.app.core.designsystem.Reach
import com.shikkhokplus.app.core.designsystem.ScreenScaffold
import com.shikkhokplus.app.core.designsystem.SecondaryButton
import com.shikkhokplus.app.core.designsystem.ShikkhokCard
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.StatusBadge
import com.shikkhokplus.app.core.designsystem.asHeading
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.ui.CalendarClassUi
import com.shikkhokplus.app.core.ui.CalendarState
import com.shikkhokplus.app.core.ui.classTopicsEmpty
import com.shikkhokplus.app.core.ui.classTopicsHeading
import com.shikkhokplus.app.feature.attendance.AttendanceSeat

/** The read-only class's topics. */
const val TAG_CLASS_READ_TOPIC: String = "class_read_topic"

/** The read-only class's notes. */
const val TAG_CLASS_READ_NOTES: String = "class_read_notes"

/** Shown in place of the topics when a read-only class has none. */
const val TAG_CLASS_READ_EMPTY: String = "class_read_empty"

/** "Edit record", on a recorded class the server still lets be recorded. */
const val TAG_CLASS_EDIT_RECORD: String = "class_edit_record"

/** One seat of a recorded roster. */
const val TAG_CLASS_READ_SEAT: String = "class_read_seat"

/**
 * A class shown as it stands (T-ClassRead-M): a recorded class opens here
 * first, "Recorded · Saved record · read-only", its topic and who was
 * present; a class the server allows neither recording nor planning
 * shows only what is known about it.
 *
 * **"Edit record" only where the server still lets it be recorded**
 * ([onEdit] is null otherwise), and editing opens the same class screen.
 *
 * @param clazz The class
 * @param onBack Called by the back arrow
 * @param title The class as the app bar names it; null for "Class"
 * @param seats The roster as recorded, or empty when it was not read
 * @param onEdit Opens the record for correction, or null
 */
@Composable
fun ClassReadOnlyScreen(
    clazz: CalendarClassUi,
    onBack: () -> Unit,
    title: String? = null,
    seats: List<AttendanceSeat> = emptyList(),
    onEdit: (() -> Unit)? = null,
) {
    ScreenScaffold(
        title = title ?: stringResource(R.string.classread_title),
        subtitle = classHeading(clazz),
        onBack = onBack,
        bottomBar = {
            onEdit?.let { edit ->
                DockedActionBar {
                    SecondaryButton(
                        stringResource(R.string.class_edit_record),
                        edit,
                        Modifier.fillMaxWidth().testTag(TAG_CLASS_EDIT_RECORD),
                    )
                }
            }
        },
    ) {
        val taken = clazz.state == CalendarState.TAKEN
        if (taken) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(Spacing.tight),
            ) {
                StatusBadge(stringResource(R.string.class_recorded), BadgeTone.SUCCESS)
                Text(
                    stringResource(R.string.class_read_only),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        TopicCard(clazz, if (taken) seats else emptyList())
        if (taken && seats.isNotEmpty()) RecordedRoster(seats)
    }
}

/**
 * The topic, the note and, for a recorded class, who was present.
 *
 * @param clazz The class
 * @param seats The recorded roster, or empty
 */
@Composable
private fun TopicCard(clazz: CalendarClassUi, seats: List<AttendanceSeat>) {
    ShikkhokCard {
        val topic = clazz.topic?.takeIf { it.isNotBlank() }
        val notes = clazz.notes?.takeIf { it.isNotBlank() }
        Text(stringResource(classTopicsHeading(clazz.state)), style = MaterialTheme.typography.labelLarge)
        if (topic != null) {
            Text(Numerals.freeText(topic), Modifier.padding(bottom = Spacing.tight).testTag(TAG_CLASS_READ_TOPIC))
        } else {
            Text(
                stringResource(classTopicsEmpty(clazz.state)),
                Modifier.padding(bottom = Spacing.tight).testTag(TAG_CLASS_READ_EMPTY),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        notes?.let {
            Text(stringResource(R.string.classday_notes), style = MaterialTheme.typography.labelLarge)
            Text(Numerals.freeText(it), Modifier.testTag(TAG_CLASS_READ_NOTES))
        }
        if (seats.isNotEmpty()) {
            val absent = seats.filter { !it.present }.map { Numerals.freeText(it.displayName) }
            Fact(
                stringResource(R.string.attendance_present),
                stringResource(
                    R.string.class_present_of,
                    Numerals.count(seats.count { it.present }),
                    Numerals.count(seats.size),
                ),
            )
            Fact(
                stringResource(R.string.attendance_absent),
                absent.joinToString(", ").ifEmpty { stringResource(R.string.class_none) },
            )
        }
    }
}

/**
 * One label and its value.
 *
 * @param label The label
 * @param value The value
 */
@Composable
private fun Fact(label: String, value: String) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(Spacing.listItem)) {
        Text(
            label,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.weight(1f),
        )
        Text(
            value,
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
            modifier = Modifier.weight(2f),
        )
    }
}

/**
 * The recorded roster, one row per seat with its mark in words.
 *
 * @param seats The roster
 */
@Composable
private fun RecordedRoster(seats: List<AttendanceSeat>) {
    Text(
        pluralStringResource(R.plurals.class_attendance_count, seats.size, Numerals.count(seats.size)),
        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
        modifier = Modifier.asHeading(),
    )
    ShikkhokCard {
        seats.forEachIndexed { index, seat ->
            if (index > 0) HorizontalDivider(color = MaterialTheme.colorScheme.surfaceContainerHigh)
            Row(
                Modifier.fillMaxWidth().heightIn(min = Reach.touch).testTag(TAG_CLASS_READ_SEAT),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(Numerals.freeText(seat.displayName), Modifier.weight(1f))
                StatusBadge(
                    stringResource(if (seat.present) R.string.attendance_present else R.string.attendance_absent),
                    if (seat.present) BadgeTone.SUCCESS else BadgeTone.DANGER,
                )
            }
        }
    }
}

/** The class's date, time and subject on one line. */
internal fun classHeading(clazz: CalendarClassUi): String =
    listOfNotNull(clazz.date, classLine(clazz)).joinToString(" · ")
