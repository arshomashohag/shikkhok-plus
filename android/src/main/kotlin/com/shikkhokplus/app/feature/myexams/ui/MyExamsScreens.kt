package com.shikkhokplus.app.feature.myexams.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.shikkhokplus.app.R
import com.shikkhokplus.app.core.designsystem.Banner
import com.shikkhokplus.app.core.designsystem.EmptyState
import com.shikkhokplus.app.core.designsystem.ErrorCard
import com.shikkhokplus.app.core.designsystem.ScreenScaffold
import com.shikkhokplus.app.core.designsystem.ShikkhokCard
import com.shikkhokplus.app.core.designsystem.SkeletonList
import com.shikkhokplus.app.core.format.Numerals
import com.shikkhokplus.app.core.format.dayHeading
import com.shikkhokplus.app.core.network.MyExamDto
import com.shikkhokplus.app.feature.auth.MessageKeys
import com.shikkhokplus.app.feature.marks.MarksStateMapper
import com.shikkhokplus.app.feature.marks.MarksUiState
import com.shikkhokplus.app.feature.marks.ui.MarkEntryScreen
import com.shikkhokplus.app.feature.myexams.ExaminerUiState
import com.shikkhokplus.app.feature.myexams.Loadable
import com.shikkhokplus.app.feature.myexams.MarksNotice
import com.shikkhokplus.app.feature.myexams.MyExamMarksUiState

/** The publish button. */
const val TAG_MY_EXAM_PUBLISH: String = "my_exam_publish"

/** The marks screen's refusal. */
const val TAG_MY_EXAM_FAILURE: String = "my_exam_failure"

/** The examiner control. */
const val TAG_EXAMINER: String = "examiner_control"

/**
 * Tag for one exam on My exams.
 *
 * @param examId The exam
 * @return The tag
 */
fun myExamTag(examId: String): String = "my_exam_$examId"

/**
 * Tag for one seat's save action.
 *
 * @param enrollmentId The seat
 * @return The tag
 */
fun myExamSaveTag(enrollmentId: String): String = "my_exam_save_$enrollmentId"

/**
 * Tag for one seat's absent action.
 *
 * @param enrollmentId The seat
 * @return The tag
 */
fun myExamAbsentTag(enrollmentId: String): String = "my_exam_absent_$enrollmentId"

/**
 * Tag for one examiner choice.
 *
 * @param memberId The member, or `none`
 * @return The tag
 */
fun examinerChoiceTag(memberId: String): String = "examiner_$memberId"

/**
 * The exams a centre asked me to mark, across every centre.
 *
 * @param state What to render
 * @param onOpen Opens one exam's marks
 * @param onRetry Reads again
 * @param modifier Layout modifier from the caller
 * @param bottomBar The lens's tab bar
 */
@Composable
fun MyExamsScreen(
    state: Loadable<List<MyExamDto>>,
    onOpen: (String) -> Unit,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
    bottomBar: @Composable () -> Unit = {},
) {
    ScreenScaffold(title = stringResource(R.string.my_exams_title), modifier = modifier, bottomBar = bottomBar) {
        when (state) {
            Loadable.Loading -> SkeletonList(rows = 4)
            is Loadable.Failed -> Failure(state, onRetry)
            is Loadable.Loaded ->
                if (state.value.isEmpty()) {
                    EmptyState(
                        title = stringResource(R.string.my_exams_title),
                        body = stringResource(R.string.my_exams_empty),
                    )
                } else {
                    state.value.forEach { ExamCard(it, onOpen) }
                }
        }
    }
}

@Composable
private fun ExamCard(exam: MyExamDto, onOpen: (String) -> Unit) {
    ShikkhokCard(modifier = Modifier.testTag(myExamTag(exam.examId)), onClick = { onOpen(exam.examId) }) {
        Text(
            "${Numerals.freeText(exam.title)} · ${Numerals.freeText(exam.subjectName)}",
            style = MaterialTheme.typography.titleMedium,
        )
        Text(
            listOf(
                Numerals.freeText(exam.batchName),
                Numerals.freeText(exam.centreName),
                dayHeading(exam.date),
                stringResource(
                    when {
                        exam.cancelled -> R.string.timetable_cancelled
                        exam.published -> R.string.my_exam_published
                        else -> R.string.my_exam_draft
                    },
                ),
            ).joinToString(" · "),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun Failure(state: Loadable.Failed, onRetry: () -> Unit) {
    ErrorCard(
        title = stringResource(MessageKeys.resolve(state.messageKey)),
        body = null,
        retryLabel = if (state.retryable) stringResource(R.string.auth_retry) else null,
        onRetry = if (state.retryable) onRetry else null,
    )
}

/**
 * What one exam's marks screen calls.
 *
 * @property onType Types one seat's mark
 * @property onSave Sends one seat's typed mark
 * @property onAbsent Records one seat absent
 * @property onPublish Publishes the results
 * @property onRetry Reads again
 * @property onBack Leaves the screen
 * @property onMark Sends one seat's mark as entered on the keypad
 */
data class MyExamMarksActions(
    val onType: (String, String) -> Unit = { _, _ -> },
    val onSave: (String) -> Unit = {},
    val onAbsent: (String) -> Unit = {},
    val onPublish: () -> Unit = {},
    val onRetry: () -> Unit = {},
    val onBack: () -> Unit = {},
    val onMark: (String, Double) -> Unit = { _, _ -> },
)

/**
 * An examiner's marks for one exam (CT-Marks-M), on **the same mark-entry
 * screen as the teacher's** (audit P4): the app's own keypad, one student
 * at a time, Absent as its own action, a progress count, and Publish
 * behind a confirmation that names who is told. Published, the sheet is
 * Results, and a mark is corrected in a sheet.
 *
 * The rows, their states and whether the exam takes writes are the
 * server's, mapped by the same [MarksStateMapper] the teacher's sheet
 * uses. Whether the sheet is complete enough to publish stays the
 * server's answer: a refusal is shown under Publish.
 *
 * @param state What to render
 * @param actions What the controls call
 * @param modifier Layout modifier from the caller
 */
@Composable
fun MyExamMarksScreen(
    state: MyExamMarksUiState,
    actions: MyExamMarksActions,
    modifier: Modifier = Modifier,
) {
    MarkEntryScreen(
        state = entryOf(state),
        onMark = { row, marks -> actions.onMark(row.enrollmentId, marks) },
        onAbsent = { row -> actions.onAbsent(row.enrollmentId) },
        onRetry = actions.onRetry,
        modifier = modifier,
        onPublish = actions.onPublish,
        onBack = actions.onBack,
        notice = {
            state.notice?.let {
                val text = if (it == MarksNotice.PUBLISHED) R.string.my_exam_published_done else R.string.marks_saved
                Banner(
                    title = stringResource(text),
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }.testTag(TAG_MY_EXAM_NOTICE),
                )
            }
        },
    )
}

/** The last write's result on an examiner's sheet. Not user-visible text. */
const val TAG_MY_EXAM_NOTICE: String = "my_exam_notice"

/**
 * An examiner's sheet as the mark-entry screen renders it.
 *
 * @param state The examiner's state
 * @return The mark-entry state
 */
internal fun entryOf(state: MyExamMarksUiState): MarksUiState =
    when (val sheet = state.sheet) {
        Loadable.Loading -> MarksUiState.Loading
        is Loadable.Failed -> MarksUiState.Failed(sheet.messageKey, sheet.retryable)
        is Loadable.Loaded -> {
            val exam = sheet.value.exam
            when (
                val mapped =
                    MarksStateMapper.afterResults(
                        examId = exam.examId,
                        examTitle = exam.title,
                        totalMarks = exam.totalMarks,
                        results = sheet.value.results,
                        writable = sheet.value.writable,
                        examDate = exam.date,
                        published = exam.published,
                        cancelled = exam.cancelled,
                    )
            ) {
                is MarksUiState.EntryLoaded -> mapped.copy(publishError = state.failureKey)
                else -> mapped
            }
        }
    }

/**
 * Who marks a centre's exam, and changing it: nobody, or a live member.
 * Drawn on the exam's marks screen for a manager in a centre.
 *
 * @param state What to render
 * @param onChoose Names a member, or null for nobody
 * @param modifier Layout modifier from the caller
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ExaminerControl(
    state: ExaminerUiState,
    onChoose: (String?) -> Unit,
    modifier: Modifier = Modifier,
) {
    val exam = state.exam ?: return
    val enabled = !state.saving && !exam.cancelled
    Column(modifier.testTag(TAG_EXAMINER), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(stringResource(R.string.examiner_label), style = MaterialTheme.typography.labelLarge)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(
                selected = exam.examinerMemberId == null,
                onClick = { onChoose(null) },
                enabled = enabled,
                label = { Text(stringResource(R.string.examiner_none)) },
                modifier = Modifier.testTag(examinerChoiceTag("none")),
            )
            state.members.forEach { member ->
                FilterChip(
                    selected = exam.examinerMemberId == member.memberId,
                    onClick = { onChoose(member.memberId) },
                    enabled = enabled,
                    label = { Text(Numerals.freeText(member.displayName)) },
                    modifier = Modifier.testTag(examinerChoiceTag(member.memberId)),
                )
            }
        }
        val fallback = if (state.changed) R.string.examiner_changed else R.string.examiner_help
        val note = state.failureKey?.let { stringResource(MessageKeys.resolve(it)) } ?: stringResource(fallback)
        Text(note, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
