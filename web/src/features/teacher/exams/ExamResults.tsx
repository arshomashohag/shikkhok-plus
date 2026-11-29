/**
 * Results (`/exams/:examId/results`): a marked exam, for review before
 * publishing and for checking after. Each recorded result opens its
 * history, and each row has its own Correct, which opens a sheet for that
 * one student's mark; the whole exam can still be opened on the marks
 * screen.
 *
 * What it shows is the server's: each seat's state and mark, whether the
 * exam is published, and whether it is still writable. No average, high,
 * low or distribution is worked out here: the results response carries
 * none, and the client never computes one.
 */
import { useId, useState } from 'react'
import { Link, useParams } from 'react-router'
import type { Schemas } from '../../../api/endpoints'
import { ApiError } from '../../../api/errors'
import { formatMark, formatShortDate } from '../../../core/format'
import { useResource } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import { useInCentre } from '../../../session/useInCentre'
import { ExaminerControl } from './Examiner'
import { EmptyState, ErrorCard, Loading, Sheet, StaleBanner, TopBar } from '../../../ui/components'
import { paths } from '../paths'
import { publishExam, readResults, writeMark } from './api'
import {
  cleanTyped,
  mapResults,
  progressOf,
  STATE_KEYS,
  typedMark,
  type ResultRow,
} from './mappers'
import { CancelExam, HistorySheet, ownerHistory, PublishStep } from './parts'

export function ExamResults() {
  const { examId = '' } = useParams()
  const inCentre = useInCentre()
  const { t, lang } = useT()
  const { resource, reload } = useResource(
    (signal) => readResults(examId, signal).then(mapResults),
    [examId],
  )
  const [historyFor, setHistoryFor] = useState<ResultRow | null>(null)
  const [correcting, setCorrecting] = useState<ResultRow | null>(null)

  if (resource.state === 'loading') {
    return (
      <>
        <TopBar title={t('student_results')} back />
        <Loading rows={6} />
      </>
    )
  }
  if (resource.state === 'failed') {
    return (
      <>
        <TopBar title={t('student_results')} back />
        <ErrorCard title={t('student_results')} error={resource.error} onRetry={reload} />
      </>
    )
  }

  const results = resource.data
  const { done, of } = progressOf(results.rows)
  const fresh = resource.error === null
  return (
    <>
      <TopBar
        title={t('web_exams_results_title', results.exam.title)}
        subtitle={[
          results.exam.subjectName,
          formatShortDate(results.exam.date, lang),
          t('batch_exam_out_of', results.exam.totalMarks),
          of > 0 ? t('exam_entered_count', done, of) : null,
        ]
          .filter(Boolean)
          .join(' · ')}
        back
        actions={fresh ? <CancelExam exam={results.exam} onCancelled={reload} /> : undefined}
      />
      {resource.error ? <StaleBanner error={resource.error} loadedAt={resource.loadedAt} /> : null}
      {!results.exam.published && results.writable ? (
        <p className="meta accent">{t('batch_exam_draft')}</p>
      ) : null}
      {results.exam.cancelled ? (
        <p className="banner">{t('marks_exam_cancelled')}</p>
      ) : !results.writable ? (
        <p className="banner">{t('mark_entry_read_only')}</p>
      ) : null}

      {inCentre ? (
        <div className="card">
          <ExaminerControl examId={examId} />
        </div>
      ) : null}

      {results.rows.length === 0 ? (
        <EmptyState title={t('mark_entry_empty_title')} body={t('mark_entry_empty_body')} />
      ) : (
        <>
          {fresh && results.writable ? (
            <PublishStep
              rows={results.rows}
              published={results.exam.published}
              toEnter={results.toEnter}
              publish={() => publishExam(examId)}
              onPublished={reload}
            />
          ) : results.exam.published ? (
            <p className="banner">{t('mark_entry_published')}</p>
          ) : null}
          <ul className="card flush list mark-list" aria-label={t('web_marks_list_label')}>
            {results.rows.map((row) => (
              <li key={row.enrollmentId} className="mark-row">
                <span className="mark-name">{row.displayName}</span>
                <span className="mark-value">
                  {row.marks !== null ? (
                    <>
                      <strong>{formatMark(row.marks)}</strong>
                      <span className="meta">
                        {t('mark_entry_out_of', results.exam.totalMarks)}
                      </span>
                    </>
                  ) : (
                    <span className={row.state === 'not_entered' ? 'meta danger' : 'meta'}>
                      {t(STATE_KEYS[row.state])}
                    </span>
                  )}
                </span>
                <span className="mark-actions">
                  {row.hasHistory ? (
                    <button
                      type="button"
                      className="btn btn-text btn-small"
                      onClick={() => setHistoryFor(row)}
                      aria-label={`${t('mark_history_open')} · ${row.displayName}`}
                    >
                      {t('mark_history_open')}
                    </button>
                  ) : null}
                  {row.editable && fresh ? (
                    <button
                      type="button"
                      className="btn btn-text btn-small"
                      aria-haspopup="dialog"
                      onClick={() => setCorrecting(row)}
                      aria-label={`${t('web_exams_correct_one')} · ${row.displayName}`}
                    >
                      {t('web_exams_correct_one')}
                    </button>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
          {results.exam.published ? <p className="meta">{t('web_exams_correct_note')}</p> : null}
          {results.writable && fresh ? (
            <div className="button-row">
              <Link className="btn btn-tonal grow" to={paths.examMarks(examId)}>
                {t('web_exams_correct')}
              </Link>
            </div>
          ) : null}
        </>
      )}
      {historyFor ? (
        <HistorySheet
          row={historyFor}
          load={ownerHistory(examId, historyFor.enrollmentId)}
          onClose={() => setHistoryFor(null)}
        />
      ) : null}
      {correcting ? (
        <CorrectSheet
          row={correcting}
          total={results.exam.totalMarks}
          published={results.exam.published}
          write={(body) => writeMark(examId, body)}
          onClose={() => setCorrecting(null)}
          onSaved={() => {
            setCorrecting(null)
            reload()
          }}
        />
      ) : null}
    </>
  )
}

/**
 * Correct one student's mark: a new number, or Absent. Nothing is sent
 * until Save correction; the old mark stays in the history, which the
 * server keeps. The marks API takes no reason, so none is asked for.
 */
function CorrectSheet({
  row,
  total,
  published,
  write,
  onClose,
  onSaved,
}: {
  row: ResultRow
  total: number
  published: boolean
  write: (body: Schemas['MarkWriteRequest']) => Promise<unknown>
  onClose: () => void
  onSaved: () => void
}) {
  const { t, message } = useT()
  const id = useId()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const mark = typedMark(typed)
  const now =
    row.marks !== null
      ? `${formatMark(row.marks)} ${t('mark_entry_out_of', total)}`
      : t(STATE_KEYS[row.state])

  async function save(body: Pick<Schemas['MarkWriteRequest'], 'result_state' | 'marks'>) {
    setBusy(true)
    setError(null)
    try {
      await write({ enrollment_id: row.enrollmentId, ...body })
      onSaved()
    } catch (e) {
      setError(
        e instanceof ApiError && !e.offline
          ? message(e.messageKey, e.details)
          : t('web_marks_not_saved_offline'),
      )
      setBusy(false)
    }
  }

  return (
    <Sheet
      title={t('web_exams_correct_title', row.displayName)}
      subtitle={t('web_exams_correct_now', now)}
      onClose={onClose}
      dirty={typed !== ''}
    >
      <div className="field">
        <label htmlFor={`${id}-mark`}>{t('web_exams_correct_new')}</label>
        <input
          id={`${id}-mark`}
          inputMode="decimal"
          autoComplete="off"
          value={typed}
          onChange={(e) => setTyped(cleanTyped(e.target.value))}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-help${error ? ` ${id}-error` : ''}`}
        />
        <span className="help" id={`${id}-help`}>
          {t('web_exams_correct_out_of', total)}
        </span>
        {error ? (
          <span className="field-error" id={`${id}-error`} role="alert">
            {error}
          </span>
        ) : null}
      </div>
      {published ? <p className="banner">{t('web_exams_correct_note')}</p> : null}
      <div className="button-row">
        <button
          type="button"
          className="btn btn-primary btn-money"
          disabled={busy || mark === null}
          onClick={() => mark !== null && void save({ result_state: 'marked', marks: mark })}
        >
          {t('web_exams_correct_save')}
        </button>
        {row.state !== 'absent' ? (
          <button
            type="button"
            className="btn btn-outline btn-money"
            disabled={busy}
            onClick={() => void save({ result_state: 'absent', marks: null })}
          >
            {t('web_exams_correct_absent')}
          </button>
        ) : null}
        <button type="button" className="btn btn-text btn-money" onClick={onClose}>
          {t('web_exams_correct_keep', now)}
        </button>
      </div>
    </Sheet>
  )
}
