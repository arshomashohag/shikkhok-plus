/**
 * Pieces both exam screens use — and, for publishing and the mark
 * history, the centre examiner's screen too: the publish step and its
 * confirmation, the mark history sheet, and "Cancel exam" with its
 * confirmation.
 */
import { useId, useState } from 'react'
import { ApiError } from '../../../api/errors'
import { ago, formatMark } from '../../../core/format'
import { useResource } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import { Loading, Sheet } from '../../../ui/components'
import { cancelExam, readMarkHistory } from './api'
import {
  canCancel,
  mapHistory,
  STATE_KEYS,
  stateCounts,
  type CorrectionEntry,
  type ExamItem,
  type ResultRow,
} from './mappers'

/** The longest reason the server stores. */
export const CANCEL_REASON_MAX = 200

/**
 * The "Cancel exam" confirmation. Nothing is sent until the teacher
 * confirms; it says that every student and guardian will be told, and
 * that the exam can take no marks afterwards. Typed reason is not lost to
 * a stray tap. A refusal is shown in the server's own words.
 */
export function CancelExamSheet({
  exam,
  onClose,
  onCancelled,
}: {
  exam: ExamItem
  onClose: () => void
  onCancelled: () => void
}) {
  const { t, message } = useT()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const id = useId()

  async function confirm() {
    setBusy(true)
    setError(null)
    try {
      const trimmed = reason.trim().slice(0, CANCEL_REASON_MAX)
      await cancelExam(exam.examId, { reason: trimmed === '' ? null : trimmed })
      onClose()
      onCancelled()
    } catch (e) {
      setError(message(e instanceof ApiError ? e.messageKey : 'error.unexpected'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      title={t('exam_cancel_confirm_title', exam.title)}
      onClose={onClose}
      dirty={reason.trim() !== ''}
    >
      {error ? (
        <div className="banner error" role="alert">
          {error}
        </div>
      ) : null}
      <ul className="exam-consequences">
        <li>{t('exam_cancel_confirm_body')}</li>
        {exam.enteredCount > 0 ? <li>{t('web_exams_cancel_kept', exam.enteredCount)}</li> : null}
      </ul>
      <div className="field">
        <label htmlFor={`${id}-reason`}>{t('exam_cancel_reason')}</label>
        <textarea
          id={`${id}-reason`}
          maxLength={CANCEL_REASON_MAX}
          value={reason}
          aria-describedby={`${id}-reason-help`}
          onChange={(e) => setReason(e.target.value)}
        />
        <span className="help" id={`${id}-reason-help`}>
          {t('web_exams_cancel_reason_help')}
        </span>
      </div>
      <div className="button-row">
        <button
          type="button"
          className="btn btn-destructive btn-money"
          disabled={busy}
          onClick={() => void confirm()}
        >
          {t('exam_cancel_action')}
        </button>
        <button type="button" className="btn btn-text btn-money" onClick={onClose}>
          {t('exam_cancel_keep')}
        </button>
      </div>
    </Sheet>
  )
}

/**
 * "Cancel exam" as a button with its sheet, offered only for an exam still
 * on whose results are not published.
 */
export function CancelExam({ exam, onCancelled }: { exam: ExamItem; onCancelled: () => void }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  if (!canCancel(exam)) return null
  return (
    <>
      <button type="button" className="btn btn-danger btn-small" onClick={() => setOpen(true)}>
        {t('exam_cancel_action')}
      </button>
      {open ? (
        <CancelExamSheet exam={exam} onClose={() => setOpen(false)} onCancelled={onCancelled} />
      ) : null}
    </>
  )
}

/** The server's code when a seat that could have sat the exam has no result. */
export const PUBLISH_INCOMPLETE_KEY = 'marks.publish.incomplete'

/**
 * Draft → review → publish. Families read none of an exam's marks until
 * it is published, and publishing notifies every one of them, so it asks
 * first, saying who is told. What the step says comes from the server:
 * published or not, and how many seats still lack a result (its own
 * counts, where the lens has them — `toEnter` null means the server did
 * not say, and the tap is left for it to refuse). A refusal is shown as
 * the server names it.
 */
export function PublishStep({
  rows,
  published,
  toEnter,
  publish,
  onPublished,
  onRefused,
}: {
  rows: ResultRow[]
  published: boolean
  toEnter: number | null
  publish: () => Promise<unknown>
  onPublished: () => void
  /** Called with the refusal's message key, e.g. to outline missing rows. */
  onRefused?: (messageKey: string) => void
}) {
  const { t, message, plural } = useT()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const why = useId()
  if (rows.length === 0) return null
  if (published) return <p className="banner">{t('mark_entry_published')}</p>

  async function confirm() {
    setBusy(true)
    setError(null)
    try {
      await publish()
      setAsking(false)
      onPublished()
    } catch (e) {
      const key = e instanceof ApiError ? e.messageKey : 'error.unexpected'
      setError(message(key))
      onRefused?.(key)
    } finally {
      setBusy(false)
    }
  }

  const blocked = toEnter !== null && toEnter > 0
  const students = rows.filter((r) => r.state !== 'joined_after').length
  const { marked, absent } = stateCounts(rows)
  return (
    <div className="publish-step" data-testid="publish-bar">
      <p className="meta" id={why}>
        {blocked ? t('mark_entry_to_enter', toEnter) : t('mark_entry_publish_help')}
      </p>
      <button
        type="button"
        className="btn btn-primary btn-money"
        disabled={blocked || busy}
        aria-describedby={why}
        onClick={() => {
          setError(null)
          setAsking(true)
        }}
      >
        {t('web_marks_publish')}
      </button>
      {error && !asking ? (
        <div className="banner error" role="alert">
          {error}
        </div>
      ) : null}
      {asking ? (
        <Sheet title={plural('marks_publish_title', students)} onClose={() => setAsking(false)}>
          <p className="meta">{t('web_marks_publish_body')}</p>
          <dl className="kv publish-summary">
            <dt>{t('web_marks_publish_marked')}</dt>
            <dd>{marked}</dd>
            <dt>{t('web_marks_publish_absent')}</dt>
            <dd>{absent}</dd>
          </dl>
          <p className="banner">{t('web_marks_publish_after')}</p>
          {error ? (
            <div className="banner error" role="alert">
              {error}
            </div>
          ) : null}
          <div className="button-row">
            <button
              type="button"
              className="btn btn-primary btn-money"
              disabled={busy}
              onClick={() => void confirm()}
            >
              {t('web_marks_publish')}
            </button>
            <button
              type="button"
              className="btn btn-text btn-money"
              data-autofocus
              onClick={() => setAsking(false)}
            >
              {t('web_leave_keep')}
            </button>
          </div>
        </Sheet>
      ) : null}
    </div>
  )
}

/** "Marks recorded for <name>": every row ever written, the replaced ones struck through. */
export function HistorySheet({
  row,
  load,
  onClose,
}: {
  row: ResultRow
  /** The owner's history read; another lens without one shows none. */
  load: (signal?: AbortSignal) => Promise<CorrectionEntry[]>
  onClose: () => void
}) {
  const { t } = useT()
  const { resource } = useResource((signal) => load(signal).then(mapHistory), [row.enrollmentId])
  return (
    <Sheet title={t('mark_history_title', row.displayName)} onClose={onClose}>
      {resource.state === 'loading' ? <Loading rows={2} /> : null}
      {resource.state === 'failed' ? (
        <p className="banner error" role="alert">
          {t('error_network_unreachable')}
        </p>
      ) : null}
      {resource.state === 'loaded' ? (
        <ol className="list">
          {resource.data.map((entry, i) => (
            <li key={i} className="row history-row">
              <span
                className={entry.superseded ? 'amount history-superseded' : 'amount'}
                style={{ minWidth: 64 }}
              >
                {entry.marks !== null ? formatMark(entry.marks) : t(STATE_KEYS[entry.state])}
              </span>
              <span className="meta grow">
                {entry.superseded
                  ? t('mark_history_replaced', ago(entry.recordedAt, new Date(), t))
                  : t('mark_history_current', ago(entry.recordedAt, new Date(), t))}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      <div className="button-row">
        <button type="button" className="btn btn-text btn-money" onClick={onClose}>
          {t('action_close')}
        </button>
      </div>
    </Sheet>
  )
}

/** The owner lens's history read for one seat. */
export const ownerHistory = (examId: string, enrollmentId: string) => (signal?: AbortSignal) =>
  readMarkHistory(examId, enrollmentId, signal)
