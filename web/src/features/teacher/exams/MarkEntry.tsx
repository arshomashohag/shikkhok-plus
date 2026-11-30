/**
 * T3 · Marks entry (`/exams/:examId/marks`), the web MarkEntryScreen.kt.
 *
 * The rows, keys and autosave are the shared {@link MarkSheet}, which a
 * centre examiner's screen uses too. This screen adds the batch owner's
 * own parts: the publish step with its confirmation, Edit exam, Cancel
 * exam, the examiner at a centre, and each mark's history.
 *
 * Corrections after publishing go through the same boxes; the server
 * appends and supersedes, and the history sheet shows both. A refused
 * publish outlines the rows still missing a result, as the design's review
 * board does. On a phone, Edit and Cancel sit behind one "Exam actions"
 * button, so the destructive one is never beside the counter.
 */
import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { ApiError } from '../../../api/errors'
import { formatShortDate } from '../../../core/format'
import { useResource } from '../../../core/useResource'
import { useWide } from '../../../core/useWide'
import { useT } from '../../../i18n/i18n'
import { useInCentre } from '../../../session/useInCentre'
import { ErrorCard, Loading, Sheet, StaleBanner, TopBar } from '../../../ui/components'
import { MoreIcon } from '../../../ui/icons'
import { publishExam, readResults, updateExam, writeMark } from './api'
import { ExamFields, type ExamValues } from './ExamForm'
import { ExaminerControl } from './Examiner'
import { canCancel, mapResults, type ExamResults, type ResultRow } from './mappers'
import { MarkSheet } from './MarkSheet'
import {
  CancelExamSheet,
  HistorySheet,
  ownerHistory,
  PUBLISH_INCOMPLETE_KEY,
  PublishStep,
} from './parts'

export function MarkEntry() {
  const { examId = '' } = useParams()
  const { t } = useT()
  const { resource, reload } = useResource(
    (signal) => readResults(examId, signal).then(mapResults),
    [examId],
  )

  if (resource.state === 'loading') {
    return (
      <>
        <TopBar title={t('screen_title_mark_entry')} back />
        <Loading rows={6} />
      </>
    )
  }
  if (resource.state === 'failed') {
    return (
      <>
        <TopBar title={t('screen_title_mark_entry')} back />
        <ErrorCard title={t('screen_title_mark_entry')} error={resource.error} onRetry={reload} />
      </>
    )
  }
  return (
    <>
      {resource.error ? <StaleBanner error={resource.error} loadedAt={resource.loadedAt} /> : null}
      <Entry results={resource.data} reload={reload} stale={resource.error !== null} />
    </>
  )
}

type Open = 'menu' | 'edit' | 'cancel' | null

function Entry({
  results,
  reload,
  stale,
}: {
  results: ExamResults
  reload: () => void
  stale: boolean
}) {
  const { t, lang } = useT()
  const wide = useWide()
  const inCentre = useInCentre()
  const [search] = useSearchParams()
  const examId = results.exam.examId
  const [outlineMissing, setOutlineMissing] = useState(false)
  const [historyFor, setHistoryFor] = useState<ResultRow | null>(null)
  const [open, setOpen] = useState<Open>(null)
  const cancellable = !stale && canCancel(results.exam)
  const editable = results.writable && !stale

  const actions =
    editable || cancellable ? (
      wide ? (
        <>
          {editable ? (
            <button
              type="button"
              className="btn btn-outline btn-small"
              onClick={() => setOpen('edit')}
            >
              {t('exam_edit_title')}
            </button>
          ) : null}
          {cancellable ? (
            <button
              type="button"
              className="btn btn-danger btn-small"
              onClick={() => setOpen('cancel')}
            >
              {t('exam_cancel_action')}
            </button>
          ) : null}
        </>
      ) : (
        <button
          type="button"
          className="icon-btn"
          aria-label={t('web_exams_actions')}
          aria-haspopup="dialog"
          onClick={() => setOpen('menu')}
        >
          <MoreIcon size={22} />
        </button>
      )
    ) : null

  return (
    <>
      <TopBar
        title={`${results.exam.title} · ${t('batch_exam_out_of', results.exam.totalMarks)}`}
        subtitle={[results.exam.subjectName, formatShortDate(results.exam.date, lang)].join(' · ')}
        back
        actions={actions}
      />
      {results.exam.cancelled ? (
        <p className="banner">{t('marks_exam_cancelled')}</p>
      ) : !results.writable ? (
        <p className="banner">{t('mark_entry_read_only')}</p>
      ) : null}
      {inCentre && !stale ? (
        <div className="card" style={{ marginBottom: 12 }}>
          <ExaminerControl examId={examId} />
        </div>
      ) : null}

      <MarkSheet
        rows={results.rows}
        total={results.exam.totalMarks}
        writable={results.writable}
        stale={stale}
        initialSeat={search.get('seat')}
        outlineMissing={outlineMissing}
        write={(body) => writeMark(examId, body)}
        onWritten={reload}
        onHistory={setHistoryFor}
        footer={
          results.writable && !stale ? (
            <PublishStep
              rows={results.rows}
              published={results.exam.published}
              toEnter={results.toEnter}
              publish={() => publishExam(examId)}
              onPublished={reload}
              onRefused={(key) => setOutlineMissing(key === PUBLISH_INCOMPLETE_KEY)}
            />
          ) : null
        }
      />

      {open === 'menu' ? (
        <Sheet title={t('web_exams_actions')} onClose={() => setOpen(null)}>
          <div className="menu-list">
            {editable ? (
              <button type="button" className="menu-item" onClick={() => setOpen('edit')}>
                {t('exam_edit_title')}
              </button>
            ) : null}
            {cancellable ? (
              <button type="button" className="menu-item danger" onClick={() => setOpen('cancel')}>
                {t('exam_cancel_action')}
              </button>
            ) : null}
            <button type="button" className="menu-item" onClick={() => setOpen(null)}>
              {t('action_close')}
            </button>
          </div>
        </Sheet>
      ) : null}
      {open === 'cancel' ? (
        <CancelExamSheet exam={results.exam} onClose={() => setOpen(null)} onCancelled={reload} />
      ) : null}
      {historyFor ? (
        <HistorySheet
          row={historyFor}
          load={ownerHistory(examId, historyFor.enrollmentId)}
          onClose={() => setHistoryFor(null)}
        />
      ) : null}
      {open === 'edit' ? (
        <EditExamSheet results={results} onClose={() => setOpen(null)} onSaved={reload} />
      ) : null}
    </>
  )
}

/** Edit exam, as EditExamScreen: title, date, total and topics; the subject stays. */
function EditExamSheet({
  results,
  onClose,
  onSaved,
}: {
  results: ExamResults
  onClose: () => void
  onSaved: () => void
}) {
  const { t, message } = useT()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)

  async function save(values: ExamValues) {
    setSaving(true)
    setError(null)
    try {
      await updateExam(results.exam.examId, {
        title: values.title,
        date: values.date,
        total_marks: values.totalMarks,
        topics: values.topics,
      })
      onSaved()
      onClose()
    } catch (e) {
      setError(e instanceof ApiError ? message(e.messageKey, e.details) : t('error_unexpected'))
      setSaving(false)
    }
  }

  return (
    <Sheet title={t('exam_edit_title')} onClose={onClose} dirty={dirty}>
      <ExamFields
        initial={{
          title: results.exam.title,
          date: results.exam.date,
          totalMarks: results.exam.totalMarks,
          topics: results.exam.topics,
        }}
        saving={saving}
        error={error}
        submitLabel={t('exam_edit_save')}
        onSubmit={(v) => void save(v)}
        onCancel={onClose}
        onDirty={setDirty}
        note={t('web_exams_total_note')}
      />
    </Sheet>
  )
}
