package com.shikkhokplus.app.feature.auth.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.DockedActionBar
import com.shikkhokplus.app.core.designsystem.InlineErrorBanner
import com.shikkhokplus.app.core.designsystem.PrimaryButton
import com.shikkhokplus.app.core.designsystem.ScreenScaffold
import com.shikkhokplus.app.core.designsystem.ShikkhokCard
import com.shikkhokplus.app.core.designsystem.Spacing
import com.shikkhokplus.app.core.designsystem.TextAction
import com.shikkhokplus.app.core.designsystem.asHeading
import com.shikkhokplus.app.core.model.PostalAddress
import com.shikkhokplus.app.core.ui.AddressFields
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.auth.SignupAddressUiState

/** "Finish" on the address step. Not user-visible text. */
const val TAG_ADDRESS_FINISH: String = "signup_address_finish"

/** "Skip for now" on the address step. Not user-visible text. */
const val TAG_ADDRESS_SKIP: String = "signup_address_skip"

/**
 * Sign-up step 5 of 5: the address, optional [v2]. Every part may be
 * left empty, and "Skip for now" sends nothing. The board also draws an
 * "Area" field; the profile has no such part, so it is not drawn.
 *
 * @param state What to render
 * @param onEdit The address changed
 * @param onFinish Save what was given
 * @param onSkip Go on without an address
 */
@Composable
fun SignupAddressScreen(
    state: SignupAddressUiState,
    onEdit: (PostalAddress) -> Unit,
    onFinish: () -> Unit,
    onSkip: () -> Unit,
) {
    ScreenScaffold(
        title = stringResource(R.string.fam_auth_address_title),
        subtitle = stringResource(R.string.fam_auth_address_step),
        bottomBar = {
            DockedActionBar(
                above = {
                    Text(
                        stringResource(R.string.fam_auth_address_skip_note),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                },
            ) {
                Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(Spacing.tight)) {
                    PrimaryButton(
                        text = stringResource(R.string.fam_auth_address_finish),
                        onClick = onFinish,
                        enabled = !state.saving,
                        modifier = Modifier.fillMaxWidth().testTag(TAG_ADDRESS_FINISH),
                    )
                    TextAction(
                        stringResource(R.string.fam_auth_address_skip),
                        onSkip,
                        Modifier.fillMaxWidth().testTag(TAG_ADDRESS_SKIP),
                        enabled = !state.saving,
                    )
                }
            }
        },
    ) {
        Text(
            stringResource(R.string.fam_auth_address_body),
            style = MaterialTheme.typography.bodyMedium,
        )
        state.failedKey?.let { key ->
            InlineErrorBanner(
                title = stringResource(R.string.fam_auth_address_failed),
                body =
                    stringResource(MessageKeys.resolve(key)) + " " +
                        stringResource(R.string.fam_auth_address_failed_body),
                onRetry = onFinish,
            )
        }
        AddressFields(address = state.address, onChange = onEdit)
        if (state.postcodeInvalid) {
            Text(
                stringResource(R.string.fam_auth_postcode_invalid),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.error,
            )
        }
        ShikkhokCard {
            Text(
                stringResource(R.string.fam_auth_address_why),
                style = MaterialTheme.typography.titleSmall,
                modifier = Modifier.asHeading(),
            )
            Text(
                stringResource(R.string.fam_auth_address_why_body),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
