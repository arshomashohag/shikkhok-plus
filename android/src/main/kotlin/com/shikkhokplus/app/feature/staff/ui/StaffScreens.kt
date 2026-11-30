package com.shikkhokplus.app.feature.staff.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.runtime.saveable.rememberSaveable
import com.shikkhokplus.app.core.designsystem.ConfirmationSheet
import com.shikkhokplus.app.core.designsystem.DockedActionBar
import com.shikkhokplus.app.core.designsystem.InlineErrorBanner
import com.shikkhokplus.app.core.designsystem.ShikkhokFilterChip
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.asHeading
import com.shikkhokplus.app.core.designsystem.TAG_CONFIRM
import com.shikkhokplus.app.core.format.dayMonthYear
import com.shikkhokplus.app.core.format.dhakaTodayIso
import com.shikkhokplus.app.feature.fees.ui.MoneyDateField
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.Banner
import com.shikkhokplus.app.core.designsystem.BannerTone
import com.shikkhokplus.app.core.designsystem.EmptyState
import com.shikkhokplus.app.core.designsystem.ErrorCard
import com.shikkhokplus.app.core.designsystem.PrimaryButton
import com.shikkhokplus.app.core.designsystem.ScreenScaffold
import com.shikkhokplus.app.core.designsystem.ShikkhokCard
import com.shikkhokplus.app.core.designsystem.ShikkhokTextField
import com.shikkhokplus.app.core.designsystem.SkeletonList
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.network.StaffDto
import com.shikkhokplus.app.core.ui.AddressFields
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.staff.PayBasis
import com.shikkhokplus.app.feature.staff.StaffFormMode
import com.shikkhokplus.app.feature.staff.StaffFormUiState
import com.shikkhokplus.app.feature.staff.StaffListUiState

/** The invite-a-teacher action. */
const val TAG_STAFF_INVITE: String = "staff_invite"

/** The add-other-staff action. */
const val TAG_STAFF_ADD_OTHER: String = "staff_add_other"

/** The empty console. */
const val TAG_STAFF_EMPTY: String = "staff_empty"

/** The confirm button of the mark-as-left confirmation: the shared verb. */
const val TAG_STAFF_LEAVE_CONFIRM: String = TAG_CONFIRM

/** "Go to Members", where teachers are invited. Not user-visible text. */
const val TAG_STAFF_GO_MEMBERS: String = "staff_go_members"

/** The staff form's name field. */
const val TAG_STAFF_NAME: String = "staff_name"

/** The staff form's phone field. */
const val TAG_STAFF_PHONE: String = "staff_phone"

/** The staff form's amount field. */
const val TAG_STAFF_RATE: String = "staff_rate"

/** The staff form's save button. */
const val TAG_STAFF_SAVE: String = "staff_save"

/**
 * Tag for one record.
 *
 * @param staffId The record
 * @return The tag
 */
fun staffRowTag(staffId: String): String = "staff_row_$staffId"

/**
 * Tag for one record's mark-as-left action.
 *
 * @param staffId The record
 * @return The tag
 */
fun staffLeaveTag(staffId: String): String = "staff_leave_$staffId"

/**
 * Tag for one pay-basis chip.
 *
 * @param basis The basis
 * @return The tag
 */
fun payBasisTag(basis: PayBasis): String = "staff_basis_${basis.wire}"

/**
 * The line saying how someone is paid, from the server's basis and rate.
 *
 * @param row The record
 * @return The line
 */
@Composable
fun payLine(row: StaffDto): String {
    val rate = row.payRate
    return when (PayBasis.fromWire(row.payBasis)) {
        PayBasis.MONTHLY -> rate?.let { stringResource(R.string.staff_pay_monthly, Numerals.money(it)) }
        PayBasis.PER_CLASS -> rate?.let { stringResource(R.string.staff_pay_per_class, Numerals.money(it)) }
        PayBasis.NONE -> null
    } ?: stringResource(R.string.staff_pay_none)
}

private fun kindLabel(row: StaffDto): Int =
    if (row.isTeacher) R.string.staff_kind_teacher else R.string.staff_kind_other

private fun accessLabel(access: String): Int =
    when (access) {
        "invited" -> R.string.staff_access_invited
        "declined" -> R.string.staff_access_declined
        "active" -> R.string.staff_access_active
        "revoked" -> R.string.staff_access_revoked
        else -> R.string.staff_access_none
    }

/**
 * What the console's controls call.
 *
 * @property onInviteTeacher Opens the invite-a-teacher form
 * @property onAddOther Opens the add-other-staff form
 * @property onEdit Opens one record's editor
 * @property onLeave Marks one record as left, once confirmed
 * @property onRetry Reads the list again
 * @property onBack Leaves the screen
 * @property onOpenMembers Opens Members, the one place to invite someone;
 *   null where it cannot be opened
 */
data class StaffListActions(
    val onInviteTeacher: () -> Unit = {},
    val onAddOther: () -> Unit = {},
    val onEdit: (String) -> Unit = {},
    val onLeave: (String) -> Unit = {},
    val onRetry: () -> Unit = {},
    val onBack: () -> Unit = {},
    val onOpenMembers: (() -> Unit)? = null,
)

/**
 * Teachers & staff: who works at the centre, their pay terms and whether
 * they use the app, with inviting a teacher, adding other staff,
 * correcting a record and marking someone as left.
 *
 * @param state What to render
 * @param actions What the controls call
 * @param modifier Layout modifier from the caller
 */
@Composable
fun StaffListScreen(
    state: StaffListUiState,
    actions: StaffListActions,
    modifier: Modifier = Modifier,
) {
    var leaving by remember { mutableStateOf<StaffDto?>(null) }
    ScreenScaffold(
        title = stringResource(R.string.staff_title),
        subtitle = stringResource(R.string.staff_sub),
        modifier = modifier,
        onBack = actions.onBack,
        bottomBar = {
            if (state !is StaffListUiState.Loading) {
                DockedActionBar {
                    PrimaryButton(
                        text = stringResource(R.string.staff_add),
                        onClick = actions.onAddOther,
                        modifier = Modifier.weight(1f).testTag(TAG_STAFF_ADD_OTHER),
                    )
                }
            }
        },
    ) {
        when (state) {
            StaffListUiState.Loading -> SkeletonList(rows = 4)
            is StaffListUiState.Loaded -> {
                state.notice?.let {
                    Banner(
                        title = stringResource(R.string.staff_marked_left, Numerals.freeText(it)),
                        tone = BannerTone.INFO,
                    )
                }
                state.failureKey?.let {
                    Banner(title = stringResource(MessageKeys.resolve(it)), tone = BannerTone.ERROR)
                }
                if (state.staff.isEmpty()) {
                    EmptyState(
                        title = stringResource(R.string.staff_title),
                        body = stringResource(R.string.staff_empty),
                        modifier = Modifier.testTag(TAG_STAFF_EMPTY),
                    )
                }
                state.staff.forEach { row ->
                    StaffCard(row, onEdit = { actions.onEdit(row.staffId) }, onLeave = { leaving = row })
                }
            }
            is StaffListUiState.Failed ->
                ErrorCard(
                    title = stringResource(MessageKeys.resolve(state.messageKey)),
                    body = null,
                    retryLabel = if (state.retryable) stringResource(R.string.auth_retry) else null,
                    onRetry = if (state.retryable) actions.onRetry else null,
                )
        }
        // **Invite only from Members** (v2): a teacher who uses the app is
        // invited there, and their record then appears here for pay terms.
        if (state !is StaffListUiState.Loading) {
            ShikkhokCard {
                Text(
                    stringResource(R.string.staff_teacher_from_members),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                actions.onOpenMembers?.let { open ->
                    TextAction(
                        stringResource(R.string.staff_go_members),
                        open,
                        Modifier.testTag(TAG_STAFF_GO_MEMBERS),
                    )
                }
            }
        }
    }
    leaving?.let { row ->
        val name = Numerals.freeText(row.displayName)
        ConfirmationSheet(
            title = stringResource(R.string.staff_leave_title, name),
            consequence =
                listOf(
                    stringResource(R.string.staff_leave_access_ends),
                    stringResource(R.string.staff_leave_salaries_kept),
                    stringResource(R.string.staff_leave_classes),
                ).joinToString(" "),
            confirmLabel = stringResource(R.string.staff_leave),
            onConfirm = {
                leaving = null
                actions.onLeave(row.staffId)
            },
            onDismiss = { leaving = null },
            destructive = true,
        )
    }
}

@Composable
private fun StaffCard(row: StaffDto, onEdit: () -> Unit, onLeave: () -> Unit) {
    ShikkhokCard(modifier = Modifier.testTag(staffRowTag(row.staffId)), onClick = onEdit) {
        Text(Numerals.freeText(row.displayName), style = MaterialTheme.typography.titleMedium)
        Text(
            text =
                listOfNotNull(
                    row.roleLabel?.let(Numerals::freeText) ?: stringResource(kindLabel(row)),
                    payLine(row),
                ).joinToString(" · "),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Text(
            text =
                row.leftOn?.let { stringResource(R.string.staff_status_left, dayMonthYear(it)) }
                    ?: stringResource(accessLabel(row.access)),
            style = MaterialTheme.typography.labelLarge,
        )
        if (!row.hasLeft) {
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.End,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                TextAction(text = stringResource(R.string.staff_edit), onClick = onEdit)
                TextAction(
                    text = stringResource(R.string.staff_leave_open),
                    onClick = onLeave,
                    modifier = Modifier.testTag(staffLeaveTag(row.staffId)),
                )
            }
        }
    }
}

/**
 * What the staff form's controls call.
 *
 * @property onName Edits the name
 * @property onPhone Edits the phone
 * @property onEmail Edits the email
 * @property onRoleLabel Edits what they do
 * @property onAddress Edits the address
 * @property onBasis Chooses how they are paid
 * @property onRate Edits the amount
 * @property onJoinedOn Picks the joining date
 * @property onSave Sends the form
 * @property onCancel Leaves without saving
 */
data class StaffFormActions(
    val onName: (String) -> Unit = {},
    val onPhone: (String) -> Unit = {},
    val onEmail: (String) -> Unit = {},
    val onRoleLabel: (String) -> Unit = {},
    val onAddress: (com.shikkhokplus.app.core.model.PostalAddress) -> Unit = {},
    val onBasis: (PayBasis) -> Unit = {},
    val onRate: (String) -> Unit = {},
    val onJoinedOn: (String) -> Unit = {},
    val onSave: () -> Unit = {},
    val onCancel: () -> Unit = {},
)

/**
 * Invite a teacher, add other staff, or correct a record (v2): a
 * full-screen form in sections — who they are, pay, contact and address —
 * with the save docked in thumb reach and a guard against losing what was
 * typed. A teacher's number is fixed once invited, because the
 * invitation went to it.
 *
 * **The discard guard** asks before Back or the back arrow throws away a
 * form that differs from how it opened: "Discard this new staff record?"
 * for a new one, “Discard your changes?” for an edit.
 *
 * @param state What to render
 * @param actions What the controls call
 * @param modifier Layout modifier from the caller
 */
@Composable
fun StaffFormScreen(
    state: StaffFormUiState,
    actions: StaffFormActions,
    modifier: Modifier = Modifier,
) {
    val opened = remember(state.mode) { state }
    val dirty = state.differsFrom(opened)
    var discarding by rememberSaveable { mutableStateOf(false) }
    val leave = { if (dirty && state.saved == null) discarding = true else actions.onCancel() }
    BackHandler(enabled = dirty && state.saved == null) { discarding = true }
    val title =
        when (state.mode) {
            StaffFormMode.InviteTeacher -> stringResource(R.string.staff_invite_teacher)
            StaffFormMode.AddOther -> stringResource(R.string.staff_add_title)
            is StaffFormMode.Edit -> stringResource(R.string.staff_edit_named, Numerals.freeText(opened.name))
        }
    ScreenScaffold(
        title = title,
        modifier = modifier,
        onBack = leave,
        bottomBar = {
            DockedActionBar {
                PrimaryButton(
                    text = stringResource(saveLabel(state.mode)),
                    onClick = actions.onSave,
                    enabled = state.canSave,
                    modifier = Modifier.weight(1f).testTag(TAG_STAFF_SAVE),
                )
            }
        },
    ) {
        state.failureKey?.let {
            InlineErrorBanner(
                title = stringResource(MessageKeys.resolve(it)),
                onRetry = actions.onSave.takeIf { state.canSave },
            )
        }
        if (state.mode == StaffFormMode.InviteTeacher) {
            Text(
                stringResource(R.string.staff_invite_help),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        FormSection(stringResource(R.string.staff_section_who)) {
            ShikkhokTextField(
                value = state.name,
                onValueChange = actions.onName,
                label = stringResource(R.string.staff_name_label),
                fieldModifier = Modifier.testTag(TAG_STAFF_NAME),
            )
            if (state.isOther) {
                ShikkhokTextField(
                    value = state.roleLabel,
                    onValueChange = actions.onRoleLabel,
                    label = stringResource(R.string.staff_role_label),
                    placeholder = stringResource(R.string.staff_role_hint),
                )
            }
            MoneyDateField(
                label = stringResource(R.string.staff_joined_label),
                iso = state.joinedOn.ifBlank { dhakaTodayIso() },
                latest = dhakaTodayIso(),
                onPick = actions.onJoinedOn,
            )
        }
        FormSection(stringResource(R.string.staff_section_pay)) { PaySection(state, actions) }
        FormSection(stringResource(R.string.staff_section_contact)) {
            ShikkhokTextField(
                value = state.phone,
                onValueChange = actions.onPhone,
                label = stringResource(R.string.staff_phone_label),
                enabled = state.mode !is StaffFormMode.Edit,
                help = stringResource(R.string.staff_phone_fixed).takeIf { state.mode is StaffFormMode.Edit },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                fieldModifier = Modifier.testTag(TAG_STAFF_PHONE),
            )
            ShikkhokTextField(
                value = state.email,
                onValueChange = actions.onEmail,
                label = stringResource(R.string.staff_email_label),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
            )
            Text(stringResource(R.string.staff_address_heading), style = MaterialTheme.typography.labelLarge)
            AddressFields(address = state.address, onChange = actions.onAddress)
        }
    }
    if (discarding) {
        val isNew = state.mode !is StaffFormMode.Edit
        ConfirmationSheet(
            title = stringResource(if (isNew) R.string.staff_discard_new_title else R.string.staff_discard_edit_title),
            consequence =
                stringResource(if (isNew) R.string.staff_discard_new_body else R.string.staff_discard_edit_body),
            confirmLabel = stringResource(if (isNew) R.string.staff_discard_new else R.string.staff_discard_edit),
            onConfirm = {
                discarding = false
                actions.onCancel()
            },
            onDismiss = { discarding = false },
            destructive = true,
            dismissLabel = stringResource(R.string.staff_keep_editing),
        )
    }
}

/**
 * Whether the form differs from how it opened, field by field.
 *
 * @param opened The form as it opened
 * @return True when something typed would be lost
 */
private fun StaffFormUiState.differsFrom(opened: StaffFormUiState): Boolean =
    name != opened.name || phone != opened.phone || email != opened.email ||
        roleLabel != opened.roleLabel || address != opened.address || basis != opened.basis ||
        typedRate != opened.typedRate || joinedOn != opened.joinedOn

/**
 * One section of the form, under its heading.
 *
 * @param title The heading
 * @param content The fields
 */
@Composable
private fun FormSection(title: String, content: @Composable ColumnScope.() -> Unit) {
    Text(
        title,
        style = MaterialTheme.typography.titleMedium,
        modifier = Modifier.padding(top = Spacing.tight).asHeading(),
    )
    ShikkhokCard(content = content)
}

private fun saveLabel(mode: StaffFormMode): Int =
    if (mode == StaffFormMode.InviteTeacher) R.string.staff_invite_teacher else R.string.staff_save

/**
 * How they are paid, and the amount with a paid basis.
 *
 * @param state The form
 * @param actions What the controls call
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PaySection(state: StaffFormUiState, actions: StaffFormActions) {
    Text(stringResource(R.string.staff_pay_basis_label), style = MaterialTheme.typography.labelLarge)
    FlowRow(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        PayBasis.entries.forEach { basis ->
            ShikkhokFilterChip(
                label = stringResource(basisLabel(basis)),
                selected = state.basis == basis,
                onClick = { actions.onBasis(basis) },
                singleChoice = true,
                modifier = Modifier.testTag(payBasisTag(basis)),
            )
        }
    }
    if (state.basis != PayBasis.NONE) {
        ShikkhokTextField(
            value = state.typedRate,
            onValueChange = actions.onRate,
            label = stringResource(R.string.staff_pay_rate_label),
            prefix = "৳",
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            help = stringResource(R.string.staff_pay_applies_next).takeIf { state.mode is StaffFormMode.Edit },
            fieldModifier = Modifier.testTag(TAG_STAFF_RATE),
        )
    }
}

private fun basisLabel(basis: PayBasis): Int =
    when (basis) {
        PayBasis.MONTHLY -> R.string.staff_pay_basis_monthly
        PayBasis.PER_CLASS -> R.string.staff_pay_basis_per_class
        PayBasis.NONE -> R.string.staff_pay_basis_none
    }

