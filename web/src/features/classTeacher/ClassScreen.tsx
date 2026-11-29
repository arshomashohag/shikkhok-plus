/**
 * One assigned class (CT-Class-M): what was covered and the attendance,
 * saved together with one Save, exactly as the batch owner records a
 * class. The attendance list is the owner's own component; this lens
 * hides only what the owner alone may do (the subject, moving and
 * cancelling). The app bar names the class from what the class list
 * passed, since the roster response carries no batch, date or time.
 *
 * Names and marks only: no phone, guardian or fee ever reaches this
 * screen, because the server's schema carries none.
 *
 * **Every write is retry-safe.** The topic and the attendance each keep
 * their `client_mutation_id` across failed attempts and drop it only when
 * the input changes, so Save after a lost response replays the same write
 * rather than applying it twice. A topic may be cleared. There is no
 * queue: a failed save keeps everything on screen and says what did and
 * did not land. A version conflict, or a class a manager has moved to
 * another teacher (CLASS_REASSIGNED), is shown in the server's own words
 * and nothing more is sent. Leaving with unsaved marks asks first.
 */
import { useRef, useState, type FormEvent } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { readClassRoster, submitClassRoster, writeClassTopic } from '../../api/endpoints'
import { ApiError } from '../../api/errors'
import { formatClock, formatLongDay } from '../../core/format'
import { useResource } from '../../core/useResource'
import { useT } from '../../i18n/i18n'
import { ErrorCard, Loading, StaleBanner, TopBar } from '../../ui/components'
import { mutationId } from '../teacher/classes/api'
import { AttendanceRoster, TallyText } from '../teacher/classes/AttendanceRoster'
import { flashState } from '../teacher/classes/flash'
import { useLeaveGuard } from '../teacher/classes/leaveGuard'
import { tally, type Seat } from '../teacher/classes/mappers'
import { marksFrom, readClassNames, seatsFrom, type ClassNames, type Roster } from './model'
import './classTeacher.css'

const BACK = '/my-classes'
const TEXT_MAX = 2000
const CONFLICTS = new Set(['TOPIC_VERSION_CONFLICT', 'ATTENDANCE_VERSION_CONFLICT'])

export function ClassScreen() {
  const { sessionId = '' } = useParams()
  const { t, lang } = useT()
  const location = useLocation()
  const names = readClassNames(location.state)
  const { resource, reload } = useResource(
    (signal) => readClassRoster(sessionId, signal),
    [sessionId],
  )
  const [generation, setGeneration] = useState(0)

  const title = names
    ? [names.batch, names.subject].filter(Boolean).join(' · ')
    : t('my_class_attendance')
  const subtitle = names ? classWhen(names, lang) : undefined

  return (
    <>
      <TopBar title={title} subtitle={subtitle} back={BACK} />
      {resource.state === 'loading' ? <Loading rows={3} /> : null}
      {resource.state === 'failed' ? (
        <ErrorCard title={t('my_class_attendance')} error={resource.error} onRetry={reload} />
      ) : null}
      {resource.state === 'loaded' ? (
        <>
          {resource.error ? (
            <StaleBanner error={resource.error} loadedAt={resource.loadedAt} />
          ) : null}
          <ClassForm
            key={`${generation}:${resource.data.attendance_version}:${resource.data.topic_version}`}
            sessionId={sessionId}
            roster={resource.data}
            fresh={resource.error === null}
            names={names}
            onReload={() => {
              setGeneration((g) => g + 1)
              reload()
            }}
          />
        </>
      ) : null}
    </>
  )
}

/** "Today · 7:30 pm–9:00 pm · Room 2", from the class list's own fields. */
function classWhen(names: ClassNames, lang: 'bn' | 'en'): string {
  const range = names.end
    ? `${formatClock(names.start, lang)}–${formatClock(names.end, lang)}`
    : formatClock(names.start, lang)
  return [formatLongDay(names.date, lang), range, names.room].filter(Boolean).join(' · ')
}

function ClassForm({
  sessionId,
  roster,
  fresh,
  names,
  onReload,
}: {
  sessionId: string
  roster: Roster
  fresh: boolean
  names: ClassNames | null
  onReload: () => void
}) {
  const { t, message } = useT()
  const navigate = useNavigate()
  const [topic, setTopic] = useState(roster.topic ?? '')
  const [initialSeats] = useState<Seat[]>(() => seatsFrom(roster))
  const [seats, setSeats] = useState<Seat[]>(initialSeats)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [conflict, setConflict] = useState<string | null>(null)
  // Versions and ids that survive a failed attempt, so a retry replays.
  const topicVersion = useRef(roster.topic_version)
  const topicMid = useRef<string | null>(null)
  const attendanceMid = useRef<string | null>(null)
  const topicDone = useRef(false)

  const topicChanged = topic.trim() !== (roster.topic ?? '').trim()
  const dirty = topicChanged || seats.some((s, i) => s.present !== initialSeats[i]?.present)
  const guard = useLeaveGuard(dirty, {
    back: BACK,
    title: t('web_class_discard_title'),
    body: t('web_class_discard_body', tally(seats).absent),
  })

  const editTopic = (v: string) => {
    setTopic(v.slice(0, TEXT_MAX))
    topicMid.current = null
    topicDone.current = false
  }
  const editSeats = (next: Seat[]) => {
    setSeats(next)
    attendanceMid.current = null
  }

  /** The failure in words: a conflict stops the save; anything else can be retried. */
  function failed(e: unknown, partial: boolean) {
    const text = e instanceof ApiError ? message(e.messageKey, e.details) : t('error_unexpected')
    if (e instanceof ApiError && CONFLICTS.has(e.code)) setConflict(text)
    else setError(partial ? `${t('web_class_partial_saved')} ${text}` : text)
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    setConflict(null)
    // 1. The topic, when it changed: cleared is sent as null.
    if (topicChanged && !topicDone.current) {
      topicMid.current ??= mutationId()
      try {
        const written = await writeClassTopic(sessionId, {
          base_topic_version: topicVersion.current,
          client_mutation_id: topicMid.current,
          topic: topic.trim() || null,
          plan: false,
        })
        topicVersion.current = written.topic_version
        topicMid.current = null
        topicDone.current = true
      } catch (err) {
        failed(err, false)
        setBusy(false)
        return
      }
    }
    // 2. The attendance, where the class takes it.
    if (roster.writable) {
      attendanceMid.current ??= mutationId()
      try {
        await submitClassRoster(sessionId, {
          base_attendance_version: roster.attendance_version,
          client_mutation_id: attendanceMid.current,
          seats: marksFrom(seats),
        })
        attendanceMid.current = null
      } catch (err) {
        failed(err, topicDone.current && topicChanged)
        setBusy(false)
        return
      }
    }
    setBusy(false)
    guard.release()
    const { present, absent } = tally(seats)
    navigate(BACK, {
      replace: true,
      state: flashState({
        text: roster.writable
          ? t('web_class_saved_tally', names?.batch ?? t('my_class_attendance'), present, absent)
          : t('my_class_saved'),
      }),
    })
  }

  const canSave = fresh && !conflict && (roster.writable || topicChanged)
  return (
    <form className="record-form" onSubmit={(e) => void save(e)} noValidate>
      <div className="card">
        <div className="field" style={{ marginTop: 0 }}>
          <label htmlFor="ct-topic">{t('record_question')}</label>
          <textarea
            id="ct-topic"
            rows={2}
            maxLength={TEXT_MAX}
            value={topic}
            disabled={!fresh}
            aria-describedby="ct-topic-help"
            onChange={(e) => editTopic(e.target.value)}
          />
          <span className="help" id="ct-topic-help">
            {t('class_text_counter', topic.length, TEXT_MAX)}
          </span>
        </div>
      </div>

      <AttendanceRoster
        seats={seats}
        writable={roster.writable}
        disabled={!fresh || busy}
        onChange={editSeats}
      />
      {roster.writable ? null : <p className="meta">{t('my_class_not_writable')}</p>}

      {conflict ? (
        <div className="card error" role="alert" style={{ marginTop: 16 }}>
          <div className="title">{conflict}</div>
          <p className="meta">{t('web_ct_conflict_body')}</p>
          <button type="button" className="btn btn-outline" onClick={onReload}>
            {t('web_ct_conflict_reload')}
          </button>
        </div>
      ) : null}
      {error ? (
        <div className="banner error" role="alert" style={{ marginTop: 16 }}>
          <div>
            <strong>{t('web_class_not_saved')}</strong> {error}
            <div>{t('web_class_not_saved_body')}</div>
          </div>
        </div>
      ) : null}
      {canSave ? (
        <div className="action-bar save-dock">
          {roster.writable && seats.length > 0 ? (
            <div className="tally" role="status" aria-live="polite">
              <TallyText seats={seats} />
            </div>
          ) : null}
          <button type="submit" className="btn btn-primary btn-money" disabled={busy}>
            {busy ? t('web_class_saving') : t('classday_save')}
          </button>
        </div>
      ) : null}
      {guard.prompt}
    </form>
  )
}
