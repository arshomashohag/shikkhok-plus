/**
 * Moving or cancelling one scheduled class, from the class screen and from
 * the schedule's "next two weeks" list.
 *
 * Both are interactive writes with no version: the server applies them or
 * refuses them whole, and tells the batch's families in the same
 * transaction [PO-1]. Each sheet keeps its own error, so a refusal in one
 * never shows up in the other, and each has a plain way out that sends
 * nothing ("Don't move", "Keep class").
 */
import { useState, type FormEvent } from 'react'
import type { Schemas } from '../../../api/endpoints'
import { ApiError } from '../../../api/errors'
import { formatClock, formatLongDay } from '../../../core/format'
import { useT } from '../../../i18n/i18n'
import { Sheet } from '../../../ui/components'
import { cancelSession, rescheduleSession } from './api'

type Session = Pick<Schemas['SessionResponse'], 'session_id' | 'date' | 'start_time'>

function useWrite() {
  const { t, message } = useT()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true)
    setError(null)
    try {
      await action()
      return true
    } catch (e) {
      setError(e instanceof ApiError ? message(e.messageKey, e.details) : t('error_unexpected'))
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

/** "Sun, 29 Nov 2026 · 4:00 pm": which class a sheet is about. */
export function useClassWhen() {
  const { lang } = useT()
  return (s: Pick<Session, 'date' | 'start_time'>) =>
    `${formatLongDay(s.date, lang)} · ${formatClock(s.start_time, lang)}`
}

export function MoveClassSheet({
  session,
  onClose,
  onMoved,
}: {
  session: Session
  onClose: () => void
  onMoved: () => void
}) {
  const { t } = useT()
  const when = useClassWhen()
  const [date, setDate] = useState(session.date)
  const [start, setStart] = useState(session.start_time.slice(0, 5))
  const { busy, error, run } = useWrite()
  const dirty = date !== session.date || start !== session.start_time.slice(0, 5)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!date || !start) return
    if (await run(() => rescheduleSession(session.session_id, { date, start_time: start })))
      onMoved()
  }

  return (
    <Sheet
      title={t('web_class_move_title')}
      subtitle={when(session)}
      onClose={onClose}
      dirty={dirty}
    >
      <form onSubmit={onSubmit} noValidate>
        <div className="field">
          <label htmlFor="mv-date">{t('web_class_move_date')}</label>
          <input id="mv-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="mv-start">{t('web_classes_starts')}</label>
          <input
            id="mv-start"
            type="time"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </div>
        <p className="meta">{t('web_class_move_consequence')}</p>
        {error ? (
          <div className="banner error" role="alert" style={{ marginTop: 16 }}>
            {error}
          </div>
        ) : null}
        <div className="button-row">
          <button
            type="submit"
            className="btn btn-primary btn-money"
            disabled={busy || !date || !start}
          >
            {t('web_classes_move_save')}
          </button>
          <button type="button" className="btn btn-text btn-money" onClick={onClose}>
            {t('web_class_dont_move')}
          </button>
        </div>
      </form>
    </Sheet>
  )
}

export function CancelClassSheet({
  session,
  onClose,
  onCancelled,
}: {
  session: Session
  onClose: () => void
  onCancelled: () => void
}) {
  const { t } = useT()
  const when = useClassWhen()
  const { busy, error, run } = useWrite()
  return (
    <Sheet title={t('web_class_cancel_title', when(session))} onClose={onClose}>
      <p className="meta">{t('web_class_cancel_consequence')}</p>
      {error ? (
        <div className="banner error" role="alert" style={{ marginTop: 16 }}>
          {error}
        </div>
      ) : null}
      <div className="button-row">
        <button
          type="button"
          className="btn btn-destructive btn-money"
          disabled={busy}
          onClick={async () => {
            if (await run(() => cancelSession(session.session_id))) onCancelled()
          }}
        >
          {t('web_classes_cancel_confirm')}
        </button>
        <button type="button" className="btn btn-text btn-money" data-autofocus onClick={onClose}>
          {t('web_class_keep')}
        </button>
      </div>
    </Sheet>
  )
}
