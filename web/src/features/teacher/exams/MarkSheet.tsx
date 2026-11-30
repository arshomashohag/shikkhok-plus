/**
 * The marks sheet both lenses enter marks on: the batch owner's Mark entry
 * (`/exams/:id/marks`) and a centre examiner's My exam marks
 * (`/my-exams/:id`). One component, so one interaction: the same rows,
 * labels, keys and autosave wherever a mark is typed.
 *
 * **Continuous entry, keyboard first.** Every markable student has a box
 * labelled with their name; type a mark and press Enter to save it and go
 * to the next student (Shift+Enter goes up), or Tab away, which also
 * saves. Each row has its own Absent toggle and, once something is
 * recorded, its History.
 *
 * **Each mark is saved on its own** — the API takes one mark per write —
 * so there is no "Save draft": the dock says "All marks saved" once the
 * last write is in, and how many did not save otherwise. After each write
 * the list is re-read, so a row shows what the server recorded, never what
 * was typed. A refused or failed mark keeps the typed value in its box
 * with the server's message under it and a Retry on that row; the other
 * rows keep saving. There is no queue: nothing is sent later on its own.
 *
 * Whether a row may be written, and what its state is, are the server's.
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { Schemas } from '../../../api/endpoints'
import { ApiError } from '../../../api/errors'
import { ago, formatMark } from '../../../core/format'
import { useT } from '../../../i18n/i18n'
import { EmptyState } from '../../../ui/components'
import { cleanTyped, progressOf, STATE_KEYS, typedMark, type ResultRow } from './mappers'
// Its own styles, for the lens whose screens load without the exams area.
import './exams.css'

type MarkBody = Pick<Schemas['MarkWriteRequest'], 'result_state' | 'marks'>

export function MarkSheet({
  rows,
  total,
  writable,
  stale,
  initialSeat,
  outlineMissing = false,
  write,
  onWritten,
  onHistory,
  footer,
}: {
  rows: ResultRow[]
  total: number
  /** The server's `writable`: false shows the marks read-only. */
  writable: boolean
  /** The last refresh failed: never write over rows not confirmed fresh. */
  stale: boolean
  /** The seat to start on (a "correct this one" link), else the first unentered. */
  initialSeat?: string | null
  /** Outline the rows still without a result (after a refused publish). */
  outlineMissing?: boolean
  write: (body: Schemas['MarkWriteRequest']) => Promise<unknown>
  /** A write landed: read the list again. */
  onWritten: () => void
  onHistory?: (row: ResultRow) => void
  /** The publish step, docked under the save status. */
  footer?: ReactNode
}) {
  const { t, message } = useT()
  const editable = rows.filter((r) => r.editable)
  const [current, setCurrent] = useState<string | null>(
    () =>
      editable.find((r) => r.enrollmentId === initialSeat)?.enrollmentId ??
      editable.find((r) => r.state === 'not_entered')?.enrollmentId ??
      editable[0]?.enrollmentId ??
      null,
  )
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(0)
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const inputs = useRef(new Map<string, HTMLInputElement>())
  const inFlight = useRef(new Map<string, string>())
  /** The last write tried per row, so Retry resends exactly that. */
  const lastTried = useRef(new Map<string, MarkBody>())
  /** Rows just marked Absent: their box's blur must not also save the typed number. */
  const skipCommit = useRef(new Set<string>())

  useEffect(() => {
    if (current) inputs.current.get(current)?.focus()
  }, [current])

  const shown = (row: ResultRow) =>
    drafts[row.enrollmentId] ?? (row.marks !== null ? formatMark(row.marks) : '')

  const send = useCallback(
    async (row: ResultRow, body: MarkBody) => {
      const key = `${body.result_state}:${body.marks ?? ''}`
      if (inFlight.current.get(row.enrollmentId) === key) return
      inFlight.current.set(row.enrollmentId, key)
      lastTried.current.set(row.enrollmentId, body)
      setSaving((n) => n + 1)
      setRowErrors(({ [row.enrollmentId]: _, ...rest }) => rest)
      try {
        await write({ enrollment_id: row.enrollmentId, ...body })
        setDrafts(({ [row.enrollmentId]: _, ...rest }) => rest)
        lastTried.current.delete(row.enrollmentId)
        setSavedAt(new Date())
        onWritten()
      } catch (e) {
        setRowErrors((all) => ({
          ...all,
          [row.enrollmentId]:
            e instanceof ApiError && !e.offline
              ? message(e.messageKey, e.details)
              : t('web_marks_not_saved_offline'),
        }))
      } finally {
        inFlight.current.delete(row.enrollmentId)
        setSaving((n) => n - 1)
      }
    },
    [write, onWritten, message, t],
  )

  /** Save what is typed in a row, if it differs from what the server holds. */
  const commit = (row: ResultRow) => {
    if (skipCommit.current.delete(row.enrollmentId)) return
    const typed = drafts[row.enrollmentId]
    if (typed === undefined) return
    const mark = typedMark(typed)
    if (mark === null) {
      // There is no "un-enter": an emptied box goes back to what is recorded.
      setDrafts(({ [row.enrollmentId]: _, ...rest }) => rest)
      setRowErrors(({ [row.enrollmentId]: _, ...rest }) => rest)
      return
    }
    if (row.state === 'marked' && row.marks === mark && !rowErrors[row.enrollmentId]) {
      setDrafts(({ [row.enrollmentId]: _, ...rest }) => rest)
      return
    }
    void send(row, { result_state: 'marked', marks: mark })
  }

  const move = (row: ResultRow, step: 1 | -1) => {
    const at = editable.findIndex((r) => r.enrollmentId === row.enrollmentId)
    const next = editable[at + step]
    if (next) setCurrent(next.enrollmentId)
  }

  const onKey = (row: ResultRow) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      commit(row)
      move(row, e.shiftKey ? -1 : 1)
    }
  }

  function absent(row: ResultRow) {
    if (row.state === 'absent') {
      // Already absent: there is no "un-absent", so type a mark over it.
      inputs.current.get(row.enrollmentId)?.focus()
      return
    }
    skipCommit.current.add(row.enrollmentId)
    setDrafts(({ [row.enrollmentId]: _, ...rest }) => rest)
    void send(row, { result_state: 'absent', marks: null })
    move(row, 1)
  }

  const { done, of } = progressOf(rows)
  const failed = Object.keys(rowErrors).length
  const open = writable && !stale
  const status =
    saving > 0 ? (
      <span className="meta">{t('web_marks_saving')}</span>
    ) : failed > 0 ? (
      <span className="mark-status-bad">{t('web_marks_not_saved_count', failed)}</span>
    ) : savedAt ? (
      <span className="mark-status-ok">
        {t('web_marks_all_saved', ago(savedAt.toISOString(), new Date(), t))}
      </span>
    ) : (
      <span className="meta">{t('web_marks_autosave')}</span>
    )

  if (rows.length === 0) {
    return <EmptyState title={t('mark_entry_empty_title')} body={t('mark_entry_empty_body')} />
  }

  return (
    <div className="mark-sheet">
      {of > 0 ? (
        <div className="mark-head">
          <p className="mark-count" aria-live="polite">
            {t('web_marks_entered', done, of)}
          </p>
          <div className="mark-progress" aria-hidden="true">
            <span style={{ width: `${(done / of) * 100}%` }} />
          </div>
        </div>
      ) : null}
      <ul className="card flush list mark-list" aria-label={t('web_marks_list_label')}>
        {rows.map((row) => {
          const isCurrent = row.enrollmentId === current
          const error = rowErrors[row.enrollmentId]
          const flag = outlineMissing && row.editable && row.state === 'not_entered'
          const inputId = `mark-${row.enrollmentId}`
          return (
            <li
              key={row.enrollmentId}
              className={`mark-row${isCurrent ? ' current' : ''}${flag || error ? ' flagged' : ''}`}
            >
              <label className="mark-name" htmlFor={inputId}>
                {row.displayName}
              </label>
              {row.editable && !stale ? (
                <span className="mark-cell">
                  <input
                    id={inputId}
                    ref={(el) => {
                      if (el) inputs.current.set(row.enrollmentId, el)
                      else inputs.current.delete(row.enrollmentId)
                    }}
                    className={`mark-input${flag ? ' missing' : ''}`}
                    inputMode="decimal"
                    autoComplete="off"
                    enterKeyHint="next"
                    // Every box names its student: a screen reader tells them apart.
                    aria-label={t('web_marks_input_label', row.displayName, total)}
                    placeholder={row.state === 'absent' ? t('mark_entry_absent') : ''}
                    value={shown(row)}
                    onFocus={() => setCurrent(row.enrollmentId)}
                    onChange={(e) =>
                      setDrafts((d) => ({ ...d, [row.enrollmentId]: cleanTyped(e.target.value) }))
                    }
                    onBlur={() => commit(row)}
                    onKeyDown={onKey(row)}
                    aria-invalid={error || flag ? true : undefined}
                    aria-describedby={error ? `${inputId}-error` : undefined}
                  />
                  <span className="mark-out-of" aria-hidden="true">
                    {t('mark_entry_out_of', total)}
                  </span>
                </span>
              ) : (
                <span className="mark-value">
                  {row.state === 'joined_after'
                    ? t('mark_entry_locked')
                    : row.marks !== null
                      ? `${formatMark(row.marks)} ${t('mark_entry_out_of', total)}`
                      : t(STATE_KEYS[row.state])}
                </span>
              )}
              <span className="mark-actions">
                {row.editable && open ? (
                  <button
                    type="button"
                    className="mark-absent"
                    aria-pressed={row.state === 'absent'}
                    aria-label={t('web_marks_absent_for', row.displayName)}
                    // Keep focus in the list: pressing must not blur-save first.
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => absent(row)}
                  >
                    {t('mark_entry_absent')}
                  </button>
                ) : null}
                {row.hasHistory && onHistory ? (
                  <button
                    type="button"
                    className="btn btn-text btn-small"
                    aria-label={`${t('mark_history_open')} · ${row.displayName}`}
                    onClick={() => onHistory(row)}
                  >
                    {t('mark_history_open')}
                  </button>
                ) : null}
              </span>
              {error ? (
                <span className="mark-error-row">
                  <span className="field-error" id={`${inputId}-error`} role="alert">
                    {error}
                  </span>
                  {lastTried.current.has(row.enrollmentId) ? (
                    <button
                      type="button"
                      className="btn btn-outline btn-small"
                      aria-label={t('web_marks_retry_for', row.displayName)}
                      onClick={() => {
                        const body = lastTried.current.get(row.enrollmentId)
                        if (body) void send(row, body)
                      }}
                    >
                      {t('auth_retry')}
                    </button>
                  ) : null}
                </span>
              ) : null}
            </li>
          )
        })}
      </ul>
      {open ? <p className="meta mark-hint">{t('web_exams_keyboard_hint')}</p> : null}
      {open || footer ? (
        <div className="action-bar mark-dock-bar">
          {open ? (
            <p className="mark-status" role="status">
              {status}
            </p>
          ) : null}
          {footer}
        </div>
      ) : null}
    </div>
  )
}
