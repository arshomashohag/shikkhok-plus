package com.shikkhokplus.app.core.ui

import androidx.activity.compose.BackHandler
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.stringResource
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.ConfirmationSheet

/**
 * Warn before typed input is thrown away (DS-Patterns, "Forms with typed
 * input warn before discard").
 *
 * While [dirty], system Back and the returned function both ask first,
 * in the confirmation pattern: the question, what is lost, a red
 * "Discard changes" and "Keep editing" under it. With nothing typed they
 * leave at once.
 *
 * @param dirty Whether leaving now would lose something typed
 * @param title The question, such as "Discard this class record?"
 * @param body What is lost, such as the marks and topic on screen
 * @param onLeave Leaves the screen
 * @return Call to leave, asking first when something would be lost
 */
@Composable
fun rememberLeaveGuard(dirty: Boolean, title: String, body: String, onLeave: () -> Unit): () -> Unit {
    var asking by rememberSaveable { mutableStateOf(false) }
    BackHandler(enabled = dirty) { asking = true }
    if (asking && dirty) {
        ConfirmationSheet(
            title = title,
            consequence = body,
            confirmLabel = stringResource(R.string.class_discard_confirm),
            onConfirm = {
                asking = false
                onLeave()
            },
            onDismiss = { asking = false },
            destructive = true,
            dismissLabel = stringResource(R.string.class_keep_editing),
        )
    }
    return { if (dirty) asking = true else onLeave() }
}
