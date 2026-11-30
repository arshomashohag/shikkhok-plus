package com.shikkhokplus.app.feature.auth.ui

import com.shikkhokplus.app.core.model.PostalAddress
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.activity.compose.BackHandler
import androidx.compose.material3.IconButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.shikkhokplus.app.core.designsystem.BackArrow
import com.shikkhokplus.app.core.ui.identifierIsWellFormed
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.Banner
import com.shikkhokplus.app.core.designsystem.BannerTone
import com.shikkhokplus.app.core.designsystem.BodyCompact
import com.shikkhokplus.app.core.designsystem.BrandMark
import com.shikkhokplus.app.core.designsystem.LogoLoader
import com.shikkhokplus.app.core.designsystem.PrimaryButton
import com.shikkhokplus.app.core.designsystem.PromptLink
import com.shikkhokplus.app.core.designsystem.RoleIcons
import com.shikkhokplus.app.core.designsystem.SecondaryButton
import com.shikkhokplus.app.core.designsystem.ShikkhokTextField
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.model.Identifier
import com.shikkhokplus.app.core.model.IdentifierKind
import com.shikkhokplus.app.core.model.SignupRole
import com.shikkhokplus.app.core.ui.AutofillHint
import com.shikkhokplus.app.core.ui.AvailabilityHint
import com.shikkhokplus.app.core.ui.AvailabilityState
import com.shikkhokplus.app.core.ui.IdentifierField
import com.shikkhokplus.app.core.ui.IdentifierKindToggle
import com.shikkhokplus.app.core.ui.NewPasswordFields
import com.shikkhokplus.app.core.ui.UsernameField
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.auth.PasswordRules
import com.shikkhokplus.app.feature.auth.SignupForm
import com.shikkhokplus.app.feature.auth.SignupStateMapper
import com.shikkhokplus.app.feature.auth.SignupUiState

/** Test tag for the phone field, stable across locales. */
const val TAG_SIGNUP_PHONE: String = "signup_phone"

/** Test tag for the name field. */
const val TAG_SIGNUP_NAME: String = "signup_name"

/** The username field on the sign-up form [W1]. */
const val TAG_SIGNUP_USERNAME: String = "signup_username"

/** Test tag for the password field. */
const val TAG_SIGNUP_PASSWORD: String = "signup_password"

/** Test tag for the password's second copy. */
const val TAG_SIGNUP_CONFIRM: String = "signup_confirm"


/** Test tag for the submit control. */
const val TAG_SIGNUP_SUBMIT: String = "signup_submit"

/** Test tag for the role card group. */
const val TAG_SIGNUP_ROLE_GROUP: String = "signup_role_group"

/** Test tag for the progress shown while the account is created. */
const val TAG_SIGNUP_SUBMITTING: String = "signup_submitting"

/** The coaching centre's name field, shown with the Coaching role. */
const val TAG_SIGNUP_CENTRE_NAME: String = "signup_centre_name"

/** Step 1 and 2's Continue. */
const val TAG_SIGNUP_CONTINUE: String = "signup_continue"

/** The longest centre name the server stores. */
private const val CENTRE_NAME_MAX: Int = 120

/**
 * `O1`, signup.
 *
 * **This composable renders a [SignupUiState] and nothing else.** There
 * is no conditional here that depends on a domain value: whether a
 * failure can be retried is decided by `SignupStateMapper` from what
 * the server said [TC-9, D-31].
 *
 * **The board's layout, top to bottom**: the mark beside "Create
 * account", then the role as three cards, then name, number and
 * address with a help line each, and a bar pinned to the foot holding
 * "Send code" and the way to sign in.
 *
 * **Nothing before the code reveals whether a number has an account, or
 * whether a teacher added it** (Decisions #2, owner decision
 * 2026-11-29). Sign-up asks the server nothing about the number until
 * the code has been typed back; only then does verify say
 * `existing_account`, to the person who holds the number. The role has
 * no default and nothing locks it.
 *
 * The address is optional and asked after the code (step 5).
 *
 * **Phone or email, and a password.** The account is keyed on one of
 * the two, chosen with a toggle. The password is chosen here, checked for length and match only, and
 * sent after the code is verified. Both copies live in `remember`, never
 * in saved state.
 *
 * @param state What to render
 * @param onSubmit Called with the whole form, on the button: the
 *   centre's name is passed with the Coaching role only
 * @param onGoToLogin Called from "Log in"
 * @param onRetry Called when a retryable failure offers a retry
 * @param modifier Layout modifier from the caller
 * @param onNumberEdited Called on each edit of the number, so an answer
 *   given for the previous number stops applying to this one
 * @param onKindChange Called when Phone | Email changes
 */
@Composable
fun SignupScreen(
    state: SignupUiState,
    onSubmit: (SignupForm) -> Unit,
    onGoToLogin: () -> Unit,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
    onNumberEdited: () -> Unit = {},
    onKindChange: (IdentifierKind) -> Unit = {},
    availability: AvailabilityState = AvailabilityState.Idle,
    onUsernameEdited: (String) -> Unit = {},
) {
    // Typed fields survive a rotation or a language change [L-20]; the
    // passwords deliberately do not. The username is not a secret, so it
    // survives too [NFR3.4].
    var kind by rememberSaveable { mutableStateOf(IdentifierKind.PHONE) }
    var phone by rememberSaveable { mutableStateOf("") }
    var username by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }
    var name by rememberSaveable { mutableStateOf("") }
    var centreName by rememberSaveable { mutableStateOf("") }

    // **In steps** (v2): 1 who it is for, 2 name and number, 3 username
    // and password; the code (4) and the optional address (5) follow on
    // their own screens. Saved, so a rotation keeps the step.
    var step by rememberSaveable { mutableIntStateOf(STEP_ROLE) }
    var identifierRejected by remember { mutableStateOf(false) }

    // **Nothing chosen at first**, as the board draws it: a preselected
    // role is one the person may submit without having chosen.
    var chosenRole by remember { mutableStateOf<SignupRole?>(null) }

    val role = chosenRole
    val failure = state as? SignupUiState.Failed
    val alreadyRegistered = failure?.messageKey == ALREADY_REGISTERED_KEY

    StepEffects(state, step) { step = it }

    Surface(modifier = modifier.fillMaxSize(), color = MaterialTheme.colorScheme.surface) {
        BoxWithConstraints(Modifier.fillMaxSize()) {
            val minHeight = maxHeight
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
                Column(
                    modifier = Modifier.fillMaxWidth().heightIn(min = minHeight),
                    verticalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column {
                        SignedOutBar(
                            onNoCode = onGoToLogin,
                            onNumberChanged = onGoToLogin,
                            leading = backLeading(step) { step -= 1 },
                        )
                        Header(step)
                        Form(
                            step = step,
                            identifierRejected = identifierRejected,
                            state = state,
                            identifier =
                                IdentifierInput(
                                    kind = kind,
                                    value = phone,
                                    onKindChange = {
                                        kind = it
                                        phone = ""
                                        onKindChange(it)
                                    },
                                    onValueChange = {
                                        phone = it
                                        identifierRejected = false
                                        onNumberEdited()
                                    },
                                ),
                            passwords =
                                PasswordInput(
                                    password = password,
                                    onPasswordChange = { password = it },
                                    confirm = confirm,
                                    onConfirmChange = { confirm = it },
                                ),
                            username =
                                UsernameInput(
                                    value = username,
                                    onValueChange = {
                                        username = it
                                        onUsernameEdited(it)
                                    },
                                    availability = availability,
                                ),
                            name = name,
                            onNameChange = { name = it },
                            role = role,
                            onRoleChange = { chosenRole = it },
                            centreName = centreName,
                            onCentreNameChange = { centreName = it },
                            alreadyRegistered = alreadyRegistered,
                            onGoToLogin = onGoToLogin,
                            onRetry = onRetry,
                        )
                    }
                    Bar(
                        step = step,
                        phone = phone,
                        // **Not gated on the availability hint** [FR3.2,
                        // FR11.3]: the hint can be stale, and the server's
                        // answer to the submission is the one that stands.
                        enabled =
                            stepReady(
                                step,
                                canSend(state, role, name, phone, centreName),
                                StepFields(role, name, phone, centreName, username, password, confirm),
                            ),
                        offerLogin = !alreadyRegistered,
                        onContinue = {
                            // A malformed number is named under the field,
                            // and the step stays.
                            identifierRejected = !canLeave(step, Identifier(kind, phone))
                            if (!identifierRejected) step += 1
                        },
                        onSubmit = {
                            role?.let {
                                onSubmit(
                                    SignupForm(
                                        identifier = Identifier(kind, phone),
                                        selfName = name,
                                        // Asked after the code, and optional (v2).
                                        address = PostalAddress(),
                                        role = it,
                                        password = password,
                                        confirm = confirm,
                                        centreName = centreName.takeIf { _ -> it == SignupRole.COACHING },
                                        username = username,
                                    ),
                                )
                            }
                        },
                        onGoToLogin = onGoToLogin,
                    )
                }
            }
        }

        // **Over the form, centred on the window**, by the app-wide rule
        // for a loader; the board's form stays visible beneath it.
        if (state == SignupUiState.Submitting) {
            LogoLoader(
                modifier = Modifier.testTag(TAG_SIGNUP_SUBMITTING),
                size = 72.dp,
                label = stringResource(R.string.signup_submitting),
            )
        }
    }
}

/**
 * The step bar and its words, "Step 2 of 5 · Create account", over the
 * step's question (v2).
 *
 * @param step The step shown, from 1
 */
@Composable
private fun Header(step: Int) {
    Column(
        modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 4.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(Modifier.fillMaxWidth().clearAndSetSemantics {}, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            for (n in 1..SIGNUP_STEPS) {
                Box(
                    Modifier
                        .weight(1f)
                        .height(4.dp)
                        .background(
                            if (n <= step) {
                                MaterialTheme.colorScheme.primary
                            } else {
                                MaterialTheme.colorScheme.surfaceContainerHigh
                            },
                            RoundedCornerShape(2.dp),
                        ),
                )
            }
        }
        Text(
            text = stringResource(R.string.fam_auth_signup_step, step, SIGNUP_STEPS),
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (step == STEP_ROLE) BrandMark(size = 40.dp)
            Text(
                text =
                    stringResource(
                        when (step) {
                            STEP_ROLE -> R.string.fam_auth_signup_role_title
                            STEP_DETAILS -> R.string.fam_auth_signup_details_title
                            else -> R.string.fam_auth_signup_account_title
                        },
                    ),
                style = MaterialTheme.typography.headlineMedium,
                modifier = Modifier.semantics { heading() },
            )
        }
    }
}

/** The back arrow in the signed-out bar, from step 2 on. */
@Composable
private fun BackArrowButton(onBack: () -> Unit) {
    IconButton(onClick = onBack) {
        BackArrow(contentDescription = stringResource(R.string.action_back))
    }
}

/**
 * The form: any notice, the role cards, and the three fields.
 *
 * @param state What to render
 * @param identifier The phone or email, and its kind
 * @param passwords The password and its second copy
 * @param username The username, its hint, and its edits
 * @param name The name field's value
 * @param onNameChange Called on each edit of the name
 * @param address The address, in its four parts
 * @param onAddressChange Called with the address after each edit
 * @param role The selected role, or null before one is chosen
 * @param onRoleChange Called when a role card is chosen
 * @param alreadyRegistered Whether the server refused the number as taken
 * @param onGoToLogin Called from the taken number's "Log in"
 * @param onRetry Called when a retryable failure offers a retry
 */
@Composable
private fun Form(
    step: Int,
    identifierRejected: Boolean,
    state: SignupUiState,
    identifier: IdentifierInput,
    passwords: PasswordInput,
    username: UsernameInput,
    name: String,
    onNameChange: (String) -> Unit,
    role: SignupRole?,
    onRoleChange: (SignupRole) -> Unit,
    centreName: String,
    onCentreNameChange: (String) -> Unit,
    alreadyRegistered: Boolean,
    onGoToLogin: () -> Unit,
    onRetry: () -> Unit,
) {
    // Every message about a field is shown under that field; only a
    // failure that is about no field is a banner above the form.
    val invalidKeys = (state as? SignupUiState.Invalid)?.fieldKeys.orEmpty()
    val failure = state as? SignupUiState.Failed
    val phoneError =
        (identifierErrorOf(identifier.kind, invalidKeys, failure) ?: rejectedError(identifier.kind, identifierRejected))
            ?.let { stringResource(it) }
    val nameError =
        invalidKeys.firstOrNull { it == SignupStateMapper.NAME_KEY }?.let { stringResource(MessageKeys.resolve(it)) }
    // A username refusal is shown under the Username field, not as a banner.
    val generalFailure = generalFailureOf(state, failure, phoneError, alreadyRegistered)

    Column(
        modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 12.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Notices(
            codeSent = state is SignupUiState.CodeSent,
            failure = generalFailure,
            onRetry = onRetry,
        )

        when (step) {
            STEP_ROLE -> {
                RoleStep(role = role, onRoleChange = onRoleChange)
                return@Column
            }
            STEP_ACCOUNT -> {
                AccountStep(state, username, passwords, invalidKeys)
                return@Column
            }
        }
        if (role == SignupRole.COACHING) {
            ShikkhokTextField(
                value = centreName,
                onValueChange = { onCentreNameChange(it.take(CENTRE_NAME_MAX)) },
                label = stringResource(R.string.signup_centre_name_label),
                fieldModifier = Modifier.testTag(TAG_SIGNUP_CENTRE_NAME),
            )
        }

        val nameField: @Composable () -> Unit = {
            ShikkhokTextField(
                value = name,
                onValueChange = onNameChange,
                label = stringResource(R.string.signup_name_label),
                help =
                    stringResource(R.string.signup_name_help).takeIf { name.isEmpty() },
                error = nameError,
                fieldModifier = Modifier.testTag(TAG_SIGNUP_NAME),
            )
        }
        val phoneField: @Composable () -> Unit = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                IdentifierKindToggle(kind = identifier.kind, onKindChange = identifier.onKindChange)
                IdentifierField(
                    kind = identifier.kind,
                    value = identifier.value,
                    onValueChange = identifier.onValueChange,
                    phoneLabel = stringResource(R.string.signup_phone_label),
                    help =
                        stringResource(
                            if (identifier.kind == IdentifierKind.PHONE) {
                                R.string.signup_phone_help
                            } else {
                                R.string.signup_email_help
                            },
                        ).takeIf { identifier.value.isEmpty() },
                    error = phoneError,
                    fieldModifier = Modifier.testTag(TAG_SIGNUP_PHONE),
                )
                // The taken number is named under the number, with the
                // way to log in beside it (O1's error board).
                if (alreadyRegistered) {
                    Banner(
                        title =
                            stringResource(
                                if (identifier.kind == IdentifierKind.EMAIL) {
                                    R.string.signup_email_already_registered
                                } else {
                                    R.string.signup_number_already_registered
                                },
                            ),
                        tone = BannerTone.ERROR,
                        action = {
                            TextAction(text = stringResource(R.string.signup_log_in), onClick = onGoToLogin)
                        },
                    )
                }
            }
        }
        // One order whatever the lookup says: the answer arrives as the
        // person leaves the number field, and moving the fields under
        // them then would take their place away.
        nameField()
        phoneField()
        Text(
            stringResource(R.string.fam_auth_signup_next),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

/**
 * The Username field with its availability hint [W1].
 *
 * A refusal from the submission (the mapper's key) replaces the hint;
 * otherwise the hint, or the help line while nothing has been checked.
 *
 * @param state What the form shows, for a username refusal
 * @param username The username, its hint, and its edits
 */
@Composable
private fun UsernameBlock(state: SignupUiState, username: UsernameInput) {
    val usernameKey = SignupStateMapper.usernameKeyOf(state)
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        UsernameField(
            value = username.value,
            onValueChange = username.onValueChange,
            label = stringResource(R.string.signup_username_label),
            autofill = AutofillHint.NEW_USERNAME,
            error = usernameKey?.let { stringResource(MessageKeys.resolve(it)) },
            fieldModifier = Modifier.testTag(TAG_SIGNUP_USERNAME),
        )
        if (usernameKey == null) {
            AvailabilityHint(
                state = username.availability,
                help = stringResource(R.string.signup_username_help).takeIf { username.value.isEmpty() },
            )
        }
    }
}

/**
 * The refusal shown under the identifier, if any: a malformed email, or
 * a malformed number from either the form's own check or the server.
 *
 * @param kind Phone or email
 * @param invalidKeys The form check's keys
 * @param failure The server's refusal, or null
 * @return The string resource, or null when nothing is wrong with it
 */
private fun identifierErrorOf(
    kind: IdentifierKind,
    invalidKeys: List<String>,
    failure: SignupUiState.Failed?,
): Int? =
    when {
        kind == IdentifierKind.EMAIL && SignupStateMapper.EMAIL_KEY in invalidKeys -> R.string.signup_email_invalid
        failure?.messageKey in EMAIL_MESSAGE_KEYS -> R.string.signup_email_invalid
        SignupStateMapper.PHONE_KEY in invalidKeys -> R.string.phone_invalid
        failure?.messageKey in PHONE_MESSAGE_KEYS -> R.string.phone_invalid
        else -> null
    }

/**
 * The identifier half of the sign-up form.
 *
 * @property kind Phone or email
 * @property value What is typed
 * @property onKindChange Called when the toggle changes
 * @property onValueChange Called on each edit
 */
private class IdentifierInput(
    val kind: IdentifierKind,
    val value: String,
    val onKindChange: (IdentifierKind) -> Unit,
    val onValueChange: (String) -> Unit,
)

/**
 * The username half of the sign-up form.
 *
 * @property value What is typed
 * @property onValueChange Called on each accepted edit
 * @property availability What the live check says
 */
private class UsernameInput(
    val value: String,
    val onValueChange: (String) -> Unit,
    val availability: AvailabilityState,
)

/**
 * The password half of the sign-up form. Never saved across recreation.
 *
 * @property password The first copy
 * @property onPasswordChange Called on each edit of it
 * @property confirm The second copy
 * @property onConfirmChange Called on each edit of it
 */
private class PasswordInput(
    val password: String,
    val onPasswordChange: (String) -> Unit,
    val confirm: String,
    val onConfirmChange: (String) -> Unit,
)

/**
 * The client's own password refusals, shown under the password. The
 * server's (a too-common password) arrives later, on the step that sets
 * it, because the password is not sent with the account.
 */
private val PASSWORD_KEYS: Set<String> =
    setOf(PasswordRules.TOO_SHORT_KEY, PasswordRules.TOO_LONG_KEY, PasswordRules.MISMATCH_KEY)

/**
 * The banners above the form: code sent, or a failure that is about no
 * one field.
 *
 * @param codeSent Whether the code is on its way
 * @param failure A failure to show, or null
 * @param onRetry Called when the failure offers a retry
 */
@Composable
private fun Notices(
    codeSent: Boolean,
    failure: SignupUiState.Failed?,
    onRetry: () -> Unit,
) {
    if (codeSent) {
        Banner(title = stringResource(R.string.signup_code_sent))
    }
    if (failure != null) {
        Banner(
            title = stringResource(MessageKeys.resolve(failure.messageKey)),
            tone = BannerTone.ERROR,
        )
        if (failure.retryable) {
            SecondaryButton(
                text = stringResource(R.string.auth_retry),
                onClick = onRetry,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

/**
 * "I am a", three role cards, and a line about the chosen role.
 *
 * @param role The selected role, or null
 * @param onRoleChange Called when a card is chosen
 */
@Composable
private fun RolePicker(
    role: SignupRole?,
    onRoleChange: (SignupRole) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
            text = stringResource(R.string.signup_role_label),
            style = MaterialTheme.typography.labelLarge,
        )
        Row(
            modifier = Modifier.fillMaxWidth().selectableGroup().testTag(TAG_SIGNUP_ROLE_GROUP),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            SignupRole.entries.forEach { option ->
                RoleCard(
                    role = option,
                    selected = option == role,
                    onClick = { onRoleChange(option) },
                    modifier = Modifier.weight(1f),
                )
            }
        }
        if (role != null) {
            Text(
                text = stringResource(helpOf(role)),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

/**
 * One 84dp role card: an icon above the role's name.
 *
 * @param role The role this card offers
 * @param selected Whether it is the chosen role
 * @param onClick Called when chosen
 * @param modifier The layout modifier
 */
@Composable
private fun RoleCard(
    role: SignupRole,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = MaterialTheme.colorScheme
    val shape = RoundedCornerShape(12.dp)
    Box(
        modifier =
            modifier
                .height(84.dp)
                .background(if (selected) colors.primaryContainer else colors.surface, shape)
                .border(
                    width = if (selected) 2.dp else 1.5.dp,
                    color = if (selected) colors.primary else colors.outlineVariant,
                    shape = shape,
                ).selectable(
                    selected = selected,
                    role = Role.RadioButton,
                    onClick = onClick,
                ),
        contentAlignment = Alignment.Center,
    ) {
        val content = if (selected) colors.onPrimaryContainer else colors.onSurface
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Icon(
                imageVector = iconOf(role),
                contentDescription = null,
                tint = content,
                modifier = Modifier.size(26.dp),
            )
            Text(
                text = stringResource(labelOf(role)),
                style = BodyCompact,
                fontWeight = FontWeight.SemiBold,
                color = content,
            )
        }
    }
}

/**
 * The bar pinned to the foot, under a hairline.
 *
 * @param phone The number, named on the button once typed
 * @param enabled Whether the form can be sent
 * @param offerLogin Whether to show "Already have an account? Log in"
 * @param onSubmit Called from the button
 * @param onGoToLogin Called from "Log in"
 */
@Composable
private fun Bar(
    step: Int,
    phone: String,
    enabled: Boolean,
    offerLogin: Boolean,
    onContinue: () -> Unit,
    onSubmit: () -> Unit,
    onGoToLogin: () -> Unit,
) {
    Column {
        HorizontalDivider(color = MaterialTheme.colorScheme.surfaceContainerHigh)
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 10.dp, bottom = 14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            if (step < STEP_ACCOUNT) {
                if (step == STEP_ROLE && !enabled) {
                    Text(
                        stringResource(R.string.fam_auth_signup_role_why),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                PrimaryButton(
                    text = stringResource(R.string.fam_auth_continue),
                    onClick = onContinue,
                    enabled = enabled,
                    modifier = Modifier.fillMaxWidth().testTag(TAG_SIGNUP_CONTINUE),
                )
            } else {
                PrimaryButton(
                // **`signup_submit` takes the number as an argument.**
                // Fetched without one, Android renders the placeholder
                // itself, so the button read "Send code to %1$s" on a
                // device. Before a number is typed there is nothing to
                // name, so the generic label is used until then.
                text =
                    if (phone.isBlank()) {
                        stringResource(R.string.signup_submit_generic)
                    } else {
                        stringResource(R.string.signup_submit, phone)
                    },
                onClick = onSubmit,
                enabled = enabled,
                modifier = Modifier.fillMaxWidth().testTag(TAG_SIGNUP_SUBMIT),
            )
            }
            if (offerLogin) {
                PromptLink(
                    prompt = stringResource(R.string.signup_have_account),
                    link = stringResource(R.string.signup_log_in),
                    onClick = onGoToLogin,
                )
            }
        }
    }
}

/**
 * The string resource naming a role.
 *
 * A `when` rather than a map so a fourth role fails to compile here
 * instead of rendering nothing.
 *
 * @param role The role to label
 * @return Its string resource id
 */
private fun labelOf(role: SignupRole): Int = when (role) {
    SignupRole.TEACHER -> R.string.signup_role_teacher
    SignupRole.COACHING -> R.string.signup_role_coaching
    SignupRole.STUDENT -> R.string.signup_role_student
    SignupRole.GUARDIAN -> R.string.signup_role_guardian
}

/**
 * The line describing what a role does, under the cards.
 *
 * @param role The chosen role
 * @return Its string resource id
 */
private fun helpOf(role: SignupRole): Int = when (role) {
    SignupRole.TEACHER -> R.string.signup_role_help_teacher
    SignupRole.COACHING -> R.string.signup_role_help_coaching
    SignupRole.STUDENT -> R.string.signup_role_help_student
    SignupRole.GUARDIAN -> R.string.signup_role_help_guardian
}

/**
 * The icon on a role's card.
 *
 * @param role The role
 * @return Its icon
 */
private fun iconOf(role: SignupRole): ImageVector = when (role) {
    SignupRole.TEACHER -> RoleIcons.Teacher
    SignupRole.COACHING -> RoleIcons.Teacher
    SignupRole.STUDENT -> RoleIcons.Student
    SignupRole.GUARDIAN -> RoleIcons.Guardian
}


/** The refusal of a number that already has an account. */
private const val ALREADY_REGISTERED_KEY = "signup.number.already_registered"

/**
 * Whether the form has the shape of a sign-up: format only, the server
 * decides the rest.
 *
 * @param state The screen's state
 * @param role The role chosen, or null
 * @param name The name typed
 * @param phone The number typed
 * @param address The address typed
 * @param centreName The centre's name, needed with Coaching only
 * @return True when Send code can be pressed
 */
private fun canSend(
    state: SignupUiState,
    role: SignupRole?,
    name: String,
    phone: String,
    centreName: String,
): Boolean = detailsReady(role, name, phone, centreName) && state != SignupUiState.Submitting

/**
 * Whether step 2 has something in each field it asks for. Format is
 * checked on Continue; the server decides the rest.
 */
private fun detailsReady(role: SignupRole?, name: String, phone: String, centreName: String): Boolean =
    role != null && name.isNotBlank() && phone.isNotBlank() &&
        // A coaching account opens a centre, so it needs its name.
        (role != SignupRole.COACHING || centreName.isNotBlank())

/**
 * The step a refusal belongs to: the name and the number are step 2's,
 * the username and passwords step 3's.
 *
 * @param state What the form shows
 * @return The step, or null for a refusal about no field
 */
private fun stepOfProblem(state: SignupUiState): Int? {
    val keys =
        (state as? SignupUiState.Invalid)?.fieldKeys.orEmpty() +
            listOfNotNull((state as? SignupUiState.Failed)?.messageKey)
    return when {
        keys.any { it in DETAILS_KEYS } -> STEP_DETAILS
        keys.any { it in PASSWORD_KEYS || it in SignupStateMapper.USERNAME_MESSAGE_KEYS } -> STEP_ACCOUNT
        else -> null
    }
}

/** The refusals about step 2's fields. */
private val DETAILS_KEYS: Set<String> =
    setOf(SignupStateMapper.NAME_KEY) + PHONE_MESSAGE_KEYS + EMAIL_MESSAGE_KEYS +
        setOf("signup.phone.invalid", "signup.email.invalid", "phone.invalid", "email.invalid")

/** Step 1: who the account is for. */
private const val STEP_ROLE: Int = 1

/** Step 2: the name and the number or email. */
private const val STEP_DETAILS: Int = 2

/** Step 3: the username and the password. */
private const val STEP_ACCOUNT: Int = 3

/** Every sign-up step, the code and the optional address included. */
private const val SIGNUP_STEPS: Int = 5

/**
 * What a step's buttons read: the fields the steps check, together.
 *
 * @property role The role chosen, or null
 * @property name The name typed
 * @property phone The number or email typed
 * @property centreName The centre's name, with Coaching only
 * @property username The username typed
 * @property password The password typed
 * @property confirm Its second copy
 */
private data class StepFields(
    val role: SignupRole?,
    val name: String,
    val phone: String,
    val centreName: String,
    val username: String,
    val password: String,
    val confirm: String,
)

/**
 * Whether the docked button can be pressed on a step: a role on step 1,
 * the details on step 2, everything with the passwords on step 3.
 *
 * @param step The step shown
 * @param sendable Whether the form could be sent at all
 * @param fields What was typed
 * @return True when the button is enabled
 */
private fun stepReady(step: Int, sendable: Boolean, fields: StepFields): Boolean =
    when (step) {
        STEP_ROLE -> fields.role != null
        STEP_DETAILS -> detailsReady(fields.role, fields.name, fields.phone, fields.centreName)
        else ->
            sendable && fields.username.isNotBlank() && fields.password.isNotEmpty() && fields.confirm.isNotEmpty()
    }

/**
 * Whether Continue may leave a step: step 2 only with a well-formed
 * number or email. Format only; the server decides the rest.
 *
 * @param step The step shown
 * @param identifier What was typed, and which kind
 * @return True when the next step may open
 */
private fun canLeave(step: Int, identifier: Identifier): Boolean =
    step != STEP_DETAILS || identifierIsWellFormed(identifier)

/**
 * The back arrow in the signed-out bar, from step 2 on.
 *
 * @param step The step shown
 * @param onBack Back one step
 * @return The arrow, or null on step 1
 */
private fun backLeading(step: Int, onBack: () -> Unit): (@Composable () -> Unit)? =
    if (step > STEP_ROLE) { { BackArrowButton(onBack) } } else null

/**
 * A refusal goes back to the step whose field it is about, so it shows
 * under that field; system Back goes back one step.
 *
 * @param state What the form shows
 * @param step The step shown
 * @param onStep Moves to a step
 */
@Composable
private fun StepEffects(state: SignupUiState, step: Int, onStep: (Int) -> Unit) {
    LaunchedEffect(state) {
        val alreadyRegistered = (state as? SignupUiState.Failed)?.messageKey == ALREADY_REGISTERED_KEY
        (if (alreadyRegistered) STEP_DETAILS else stepOfProblem(state))?.let(onStep)
    }
    BackHandler(enabled = step > STEP_ROLE && state != SignupUiState.Submitting) { onStep(step - 1) }
}

/**
 * The words for a number or email Continue refused, before any server.
 *
 * @param kind Phone or email
 * @param rejected Whether Continue refused it
 * @return The string resource, or null
 */
private fun rejectedError(kind: IdentifierKind, rejected: Boolean): Int? =
    when {
        !rejected -> null
        kind == IdentifierKind.PHONE -> R.string.phone_invalid
        else -> R.string.signup_email_invalid
    }

/**
 * Step 1: who the account is for, with no default.
 *
 * @param role The role chosen, or null
 * @param onRoleChange Called when a role is chosen
 */
@Composable
private fun RoleStep(role: SignupRole?, onRoleChange: (SignupRole) -> Unit) {
    Text(
        stringResource(R.string.fam_auth_signup_role_body),
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
    RolePicker(role = role, onRoleChange = onRoleChange)
    Text(
        stringResource(R.string.fam_auth_signup_role_added),
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

/**
 * Step 3: **the sign-in credentials together** (W1 step 1), the username
 * directly above the two passwords.
 *
 * @param state What the form shows, for a username refusal
 * @param username The username, its hint, and its edits
 * @param passwords The password and its second copy
 * @param invalidKeys The form's format refusals
 */
@Composable
private fun AccountStep(
    state: SignupUiState,
    username: UsernameInput,
    passwords: PasswordInput,
    invalidKeys: List<String>,
) {
    UsernameBlock(state, username)
    NewPasswordFields(
        password = passwords.password,
        onPasswordChange = passwords.onPasswordChange,
        confirm = passwords.confirm,
        onConfirmChange = passwords.onConfirmChange,
        passwordLabel = stringResource(R.string.password_choose_label),
        error = invalidKeys.firstOrNull { it in PASSWORD_KEYS }?.let { stringResource(MessageKeys.resolve(it)) },
        passwordTag = TAG_SIGNUP_PASSWORD,
        confirmTag = TAG_SIGNUP_CONFIRM,
    )
}

/**
 * A failure about no field, shown as a banner above the form; one about
 * the number or the username is shown under that field instead.
 *
 * @param state What the form shows
 * @param failure The failure, or null
 * @param phoneError The words under the number, or null
 * @param alreadyRegistered Whether the number already has an account
 * @return The failure to show as a banner, or null
 */
private fun generalFailureOf(
    state: SignupUiState,
    failure: SignupUiState.Failed?,
    phoneError: String?,
    alreadyRegistered: Boolean,
): SignupUiState.Failed? =
    failure?.takeIf { phoneError == null && !alreadyRegistered && SignupStateMapper.usernameKeyOf(state) == null }
