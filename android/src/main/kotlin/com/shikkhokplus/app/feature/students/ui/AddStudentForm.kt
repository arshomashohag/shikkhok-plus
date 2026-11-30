package com.shikkhokplus.app.feature.students.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.InlineErrorBanner
import com.shikkhokplus.app.core.designsystem.PrimaryButton
import com.shikkhokplus.app.core.designsystem.Reach
import com.shikkhokplus.app.core.designsystem.SecondaryButton
import com.shikkhokplus.app.core.designsystem.ShikkhokTextField
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.model.EMAIL_MAX
import com.shikkhokplus.app.core.model.emailIsWellFormed
import com.shikkhokplus.app.core.network.StudentSeatBody
import com.shikkhokplus.app.core.ui.PhoneNumberField
import com.shikkhokplus.app.core.ui.TAG_FORM_CANCEL
import com.shikkhokplus.app.core.ui.TAG_FORM_ERROR
import com.shikkhokplus.app.core.ui.TAG_FORM_GUARDIAN
import com.shikkhokplus.app.core.ui.TAG_FORM_NAME
import com.shikkhokplus.app.core.ui.TAG_FORM_STUDENT_PHONE
import com.shikkhokplus.app.core.ui.TAG_FORM_SUBMIT
import com.shikkhokplus.app.core.ui.canonicalFee
import com.shikkhokplus.app.core.ui.feeIsValid
import com.shikkhokplus.app.core.ui.phoneError
import com.shikkhokplus.app.core.ui.phoneIsValid
import com.shikkhokplus.app.feature.students.BatchOption

/** The batch multi-select. Not user-visible text. */
const val TAG_FORM_BATCHES: String = "form_batches"

/** The student's email on the add-student form [FR6.1]. */
const val TAG_FORM_STUDENT_EMAIL: String = "form_student_email"

/** The guardian's email on the add-student form. */
const val TAG_FORM_GUARDIAN_EMAIL: String = "form_guardian_email"

/**
 * Whether an optional email field may be sent: blank, or the server's shape.
 *
 * @param typed What the field holds
 * @return True when it may be sent
 */
internal fun optionalEmailOk(typed: String): Boolean = typed.isBlank() || emailIsWellFormed(typed)

/**
 * Whether a form's optional contacts may be sent: each phone blank or a
 * number, each email blank or the server's shape [W7.2]. Format only.
 *
 * @param phones The typed numbers
 * @param emails The typed addresses
 * @return True when every one may be sent
 */
internal fun contactsSendable(phones: List<String>, emails: List<String>): Boolean =
    phones.all { it.isBlank() || phoneIsValid(it) } && emails.all(::optionalEmailOk)

/**
 * An optional email field for someone else's address: the email keyboard,
 * no autocorrect, and **no autofill**, so the device's own accounts are
 * not offered [NFR3.6]. A malformed value is named under it; so is a
 * refusal the server tied to it.
 *
 * @param value What is typed
 * @param onValueChange Called on each edit
 * @param label The field's label
 * @param tag The field's test tag
 * @param refusal A server refusal about this field, resolved, or null
 */
@Composable
internal fun OptionalEmailField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    tag: String,
    refusal: String? = null,
) {
    ShikkhokTextField(
        value = value,
        onValueChange = { onValueChange(it.take(EMAIL_MAX)) },
        label = label,
        error = refusal ?: stringResource(R.string.signup_email_invalid).takeIf { !optionalEmailOk(value) },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, autoCorrectEnabled = false),
        fieldModifier = Modifier.testTag(tag),
        modifier = Modifier.fillMaxWidth(),
    )
}

/** One choice in the batch multi-select. */
const val TAG_FORM_BATCH_OPTION: String = "form_batch_option"

/** One chosen batch's own fee field. */
const val TAG_FORM_SEAT_FEE: String = "form_seat_fee"

/**
 * What the add-student form sends.
 *
 * @property name The typed name
 * @property studentPhone The typed student number, or null
 * @property guardianPhone The typed guardian number, or null
 * @property seats The chosen batches, each with its own fee or null
 * @property studentEmail The typed student address, or null [FR6.1]
 * @property guardianEmail The typed guardian address, or null
 */
data class NewStudent(
    val name: String,
    val studentPhone: String?,
    val guardianPhone: String?,
    val seats: List<StudentSeatBody>,
    val studentEmail: String? = null,
    val guardianEmail: String? = null,
) {
    // Someone else's contacts, typed by a teacher [NFR3.2].
    override fun toString(): String =
        "NewStudent(seats=${seats.size}, studentPhone=***, guardianPhone=***, studentEmail=***, guardianEmail=***)"
}

/**
 * What a join request fills the form with [H5]: the name the guardian
 * typed, and their contact only when they chose to share it. The teacher
 * checks it and saves as usual.
 *
 * @property name The student's name as the guardian typed it
 * @property guardianPhone The guardian's shared phone, or null
 * @property guardianEmail The guardian's shared email, or null
 */
data class StudentPrefill(
    val name: String,
    val guardianPhone: String? = null,
    val guardianEmail: String? = null,
) {
    // A child's name and a family's contact [NFR3.2].
    override fun toString(): String = "StudentPrefill(name=***, guardianPhone=***, guardianEmail=***)"
}

/**
 * Add a student to the teacher's list, and suggest batches [D3].
 *
 * **Batches are suggested, never required**: the multi-select may be
 * left empty and the student is saved with no batch. Each chosen batch
 * charges its own fee unless a different one is typed beside it; blank
 * means INHERIT, never zero, because zero is a waiver [AC2.2.5].
 *
 * Client checks are FORMAT only. A number already on the teacher's list
 * is refused by the server and shown here beside what was typed [D2].
 *
 * @param batches The teacher's batches, to choose from
 * @param onSave Called with what to send
 * @param onCancel Called when the teacher backs out
 * @param modifier The layout modifier
 * @param saving True while the write is in flight
 * @param error Why the last write failed, already resolved, or null
 * @param preselected A batch to start chosen, when opened from a roster
 * @param existingNames The teacher's students, for the same-name hint
 * @param studentEmailError A refusal about the student's email, resolved,
 *   shown under that field (`student.email.taken`), or null
 * @param prefill What a join request fills the fields with, or null; read
 *   once, when the form is first drawn
 * @param onSaveAndNext Saves and keeps the form open for the next student
 *   (T-StudentNew-M), or null where the form closes on save
 */
@Composable
fun AddStudentForm(
    batches: List<BatchOption>,
    onSave: (NewStudent) -> Unit,
    onCancel: () -> Unit,
    modifier: Modifier = Modifier,
    saving: Boolean = false,
    error: String? = null,
    preselected: String? = null,
    existingNames: List<String> = emptyList(),
    studentEmailError: String? = null,
    prefill: StudentPrefill? = null,
    onSaveAndNext: ((NewStudent) -> Unit)? = null,
) {
    var name by remember { mutableStateOf(prefill?.name.orEmpty()) }
    var phone by remember { mutableStateOf("") }
    var guardian by remember { mutableStateOf(prefill?.guardianPhone?.let(Numerals::phone).orEmpty()) }
    var studentEmail by remember { mutableStateOf("") }
    var guardianEmail by remember { mutableStateOf(prefill?.guardianEmail.orEmpty()) }
    // Batch id to the fee typed for it; blank inherits the batch's fee.
    val chosen = remember { mutableStateMapOf<String, String>().apply { preselected?.let { put(it, "") } } }

    val contactsOk = contactsSendable(listOf(phone, guardian), listOf(studentEmail, guardianEmail))
    val feesOk = chosen.values.all(::feeIsValid)
    val ready = !saving && name.isNotBlank() && contactsOk && feesOk

    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        OutlinedTextField(
            value = name,
            onValueChange = { name = it },
            label = { Text(stringResource(R.string.student_add_name)) },
            singleLine = true,
            modifier = Modifier.fillMaxWidth().testTag(TAG_FORM_NAME),
        )
        SameNameHint(name, existingNames)
        PhoneNumberField(
            value = phone,
            onValueChange = { phone = it },
            label = stringResource(R.string.student_add_student_phone),
            help = stringResource(R.string.student_add_student_phone_help),
            error = phoneError(phone),
            fieldModifier = Modifier.testTag(TAG_FORM_STUDENT_PHONE),
            modifier = Modifier.fillMaxWidth(),
        )
        OptionalEmailField(
            value = studentEmail,
            onValueChange = { studentEmail = it },
            label = stringResource(R.string.student_add_student_email),
            refusal = studentEmailError,
            tag = TAG_FORM_STUDENT_EMAIL,
        )
        PhoneNumberField(
            value = guardian,
            onValueChange = { guardian = it },
            label = stringResource(R.string.student_add_guardian),
            error = phoneError(guardian),
            fieldModifier = Modifier.testTag(TAG_FORM_GUARDIAN),
            modifier = Modifier.fillMaxWidth(),
        )
        OptionalEmailField(
            value = guardianEmail,
            onValueChange = { guardianEmail = it },
            label = stringResource(R.string.student_add_guardian_email),
            tag = TAG_FORM_GUARDIAN_EMAIL,
        )
        BatchMultiSelect(
            batches = batches,
            chosen = chosen.keys,
            onToggle = { id -> if (id in chosen) chosen.remove(id) else chosen[id] = "" },
        )
        batches.filter { it.id in chosen }.forEach { batch ->
            SeatFeeField(batch, chosen[batch.id].orEmpty()) { chosen[batch.id] = it }
        }
        if (chosen.isEmpty()) {
            Text(
                text = stringResource(R.string.student_add_no_batch),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        // **Online only, input kept**: a refusal is said above the buttons
        // and everything typed stays for Save again.
        error?.let { InlineErrorBanner(title = it, modifier = Modifier.testTag(TAG_FORM_ERROR)) }

        val student = {
            NewStudent(
                name = name.trim(),
                studentPhone = phone.trim().ifBlank { null },
                guardianPhone = guardian.trim().ifBlank { null },
                studentEmail = studentEmail.trim().ifBlank { null },
                guardianEmail = guardianEmail.trim().ifBlank { null },
                seats =
                    batches
                        .filter { it.id in chosen }
                        .map { StudentSeatBody(it.id, canonicalFee(chosen[it.id].orEmpty())) },
            )
        }
        PrimaryButton(
            stringResource(R.string.student_add_submit),
            { onSave(student()) },
            Modifier.fillMaxWidth().testTag(TAG_FORM_SUBMIT),
            enabled = ready,
        )
        onSaveAndNext?.let { next ->
            SecondaryButton(
                stringResource(R.string.student_add_submit_next),
                { next(student()) },
                Modifier.fillMaxWidth().testTag(TAG_FORM_SAVE_NEXT),
                enabled = ready,
            )
        }
        TextAction(
            stringResource(R.string.action_cancel),
            onCancel,
            Modifier.fillMaxWidth().testTag(TAG_FORM_CANCEL),
        )
    }
}

/** "Save & add next". Not user-visible text. */
const val TAG_FORM_SAVE_NEXT: String = "form_save_next"

/**
 * "Add to batches (optional)": a checklist of the teacher's batches, each
 * a 48dp row with a real checkbox and the batch's fee (T-StudentNew-M),
 * rather than a menu that hides the choice behind a tap.
 *
 * @param batches The teacher's batches
 * @param chosen The ids chosen so far
 * @param onToggle Called with a batch id to choose or unchoose it
 */
@Composable
internal fun BatchMultiSelect(batches: List<BatchOption>, chosen: Set<String>, onToggle: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
            text = stringResource(R.string.student_add_batches),
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (batches.isEmpty()) {
            Text(
                text = stringResource(R.string.student_add_batches_none),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            return@Column
        }
        Column(Modifier.fillMaxWidth().testTag(TAG_FORM_BATCHES)) {
            batches.forEach { batch ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = Reach.touch)
                        .toggleable(
                            value = batch.id in chosen,
                            role = Role.Checkbox,
                            onValueChange = { onToggle(batch.id) },
                        )
                        .testTag(TAG_FORM_BATCH_OPTION),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Checkbox(checked = batch.id in chosen, onCheckedChange = null)
                    Text(
                        Numerals.freeText(batch.name),
                        style = MaterialTheme.typography.bodyLarge,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    batch.defaultFee?.let {
                        Text(
                            Numerals.money(it),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
        Text(
            text = stringResource(R.string.student_add_batches_help),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

/**
 * One chosen batch's fee: its own by default, or a different one typed.
 *
 * @param batch The chosen batch
 * @param fee What was typed; blank inherits the batch's fee
 * @param onChange Called with the new text
 */
@Composable
private fun SeatFeeField(batch: BatchOption, fee: String, onChange: (String) -> Unit) {
    OutlinedTextField(
        value = fee,
        onValueChange = onChange,
        label = { Text(stringResource(R.string.student_add_seat_fee, Numerals.freeText(batch.name))) },
        placeholder = {
            batch.defaultFee?.let { Text(stringResource(R.string.student_add_batch_fee, Numerals.money(it))) }
        },
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
        isError = !feeIsValid(fee),
        supportingText = {
            Text(stringResource(if (feeIsValid(fee)) R.string.fee_inherits else R.string.fee_invalid))
        },
        modifier = Modifier.fillMaxWidth().testTag(TAG_FORM_SEAT_FEE),
    )
}

/**
 * "Rahim is already on your list", when the typed name matches one. A
 * hint, never a block: two students can share a name [D2].
 *
 * @param name What was typed
 * @param existingNames The teacher's students
 */
@Composable
private fun SameNameHint(name: String, existingNames: List<String>) {
    if (name.isBlank()) return
    val match = existingNames.firstOrNull { it.trim().equals(name.trim(), ignoreCase = true) } ?: return
    Text(
        stringResource(R.string.student_add_same_name_any, match),
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}
