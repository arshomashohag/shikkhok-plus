/**
 * One class: T2 "Record class" (subject, what was covered, notes and
 * attendance), the plan before it starts, or a read-only view — whichever
 * the server's `recordable` / `plannable` flags call for, as Android's
 * ClassTapRouter decides. A class already recorded opens read-only first,
 * with "Edit record" where the server still lets it be recorded. Moving
 * and cancelling a scheduled class live in the overflow menu.
 *
 * **Attendance starts everyone Present** (a seat nobody marked yet), and
 * the teacher taps the exceptions. The live counter and Save stay docked
 * at the bottom while the roster scrolls.
 *
 * **A write needs a connection** (D-9 for the web): there is no queue. A
 * failed save shows the server's message, keeps every mark, and Save again
 * resends the same write with the same `client_mutation_id`, so the server
 * replays it rather than applying it twice.
 *
 * **Conflicts are the teacher's call, never silently resolved.** If the
 * topic or the attendance changed elsewhere since this screen loaded, the
 * server refuses with a version conflict and nothing is written; this
 * screen shows what the record says now beside what the teacher entered,
 * and offers "Use what I recorded" or "Keep the current record".
 *
 * **Loading is two round trips at most, one when the link said the date.**
 * The class, the batch, the attendance and the batch's other classes are
 * read together; only the month calendar (which carries the record/plan
 * flags) needs the class's date, and a link from Today or the Classes tab
 * passes it so that read joins the first wave.
 */
import { useCallback, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { listBatches, type Schemas } from '../../../api/endpoints'
import { ApiError } from '../../../api/errors'
import { formatClock, formatLongDay, initial } from '../../../core/format'
import { useResource } from '../../../core/useResource'
import { useWide } from '../../../core/useWide'
import { useT, type Translator } from '../../../i18n/i18n'
import {
  ErrorCard,
  Loading,
  Section,
  Sheet,
  Snackbar,
  StaleBanner,
  TopBar,
} from '../../../ui/components'
import { MoreIcon } from '../../../ui/icons'
import { paths } from '../paths'
import {
  mutationId,
  readAttendance,
  readBatchSessions,
  readCalendar,
  readSession,
  setSessionSubject,
  submitAttendance,
  writeTopic,
} from './api'
import { CancelClassSheet, MoveClassSheet } from './ClassChanges'
import { flashState } from './flash'
import type { ClassLinkState } from './link'
import { useLeaveGuard } from './leaveGuard'
import {
  classTarget,
  lastTopic,
  mapMonth,
  mapSeats,
  monthOf,
  parseConflictState,
  tally,
  type ClassItem,
  type ClassState,
  type Seat,
} from './mappers'

export const TOPIC_CONFLICT = 'TOPIC_VERSION_CONFLICT'
export const ATTENDANCE_CONFLICT = 'ATTENDANCE_VERSION_CONFLICT'
export const CLASS_STARTED = 'CLASS_STARTED'
const TEXT_MAX = 2000

type Subject = Schemas['SubjectOption']

interface Loaded {
  session: Schemas['SessionResponse']
  item: ClassItem
  batchName: string | null
  subjects: Subject[]
  roster: Schemas['SessionRosterResponse'] | null
  suggestion: string | null
}

function readLinkState(state: unknown): ClassLinkState {
  const s = (state ?? {}) as Record<string, unknown>
  return {
    from: s.from === 'today' ? 'today' : undefined,
    classDate:
      typeof s.classDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.classDate)
        ? s.classDate
        : undefined,
  }
}

function stateFromStatus(s: Schemas['SessionResponse']): ClassState {
  if (s.status === 'cancelled') return 'cancelled'
  if (s.status === 'held') return 'taken'
  return 'upcoming'
}

function settle<T>(p: Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> {
  return p.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  )
}

async function load(
  batchId: string,
  sessionId: string,
  guessDate: string | undefined,
  signal?: AbortSignal,
): Promise<Loaded> {
  const guess = guessDate ? monthOf(guessDate) : null
  const [session, batches, attendance, sessions, guessed] = await Promise.all([
    readSession(sessionId, signal),
    listBatches(signal),
    settle(readAttendance(sessionId, signal)),
    settle(readBatchSessions(batchId, signal)),
    guess ? settle(readCalendar(batchId, guess.year, guess.month, signal)) : null,
  ])
  const ym = monthOf(session.date)
  // The link's date was a guess; a class moved to another month since is
  // read from its own month.
  const calendar =
    guess && guessed?.ok && guess.year === ym.year && guess.month === ym.month
      ? guessed.value
      : await readCalendar(batchId, ym.year, ym.month, signal)
  const batch = batches.find((b) => b.id === batchId)
  // The calendar carries the flags (recordable, plannable) and the notes
  // the class endpoint does not. A class missing from it opens read-only.
  const item: ClassItem = mapMonth(calendar)
    .days.get(session.date)
    ?.classes.find((c) => c.sessionId === sessionId) ?? {
    sessionId,
    date: session.date,
    startTime: session.start_time,
    endTime: session.end_time ?? null,
    subjectName: session.subject_name ?? null,
    state: stateFromStatus(session),
    topic: session.topic ?? null,
    notes: null,
    plannable: false,
    recordable: false,
    topicVersion: session.topic_version,
    attendanceVersion: session.attendance_version,
  }
  const target = classTarget(item)
  // Recording needs the roster; anywhere else it is only shown when it reads.
  if (target === 'record' && !attendance.ok) throw attendance.error
  return {
    session,
    item,
    batchName: batch?.name ?? null,
    subjects: batch?.subject_options ?? [],
    roster: attendance.ok ? attendance.value : null,
    suggestion: target === 'record' && sessions.ok ? lastTopic(sessions.value, sessionId) : null,
  }
}

export function SessionScreen() {
  const { batchId = '', sessionId = '' } = useParams()
  const { t, lang } = useT()
  const location = useLocation()
  const navigate = useNavigate()
  const wide = useWide()
  const link = readLinkState(location.state)
  const [generation, setGeneration] = useState(0)
  const [snack, setSnack] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [sheet, setSheet] = useState<'menu' | 'move' | 'cancel' | null>(null)
  const { resource, reload } = useResource(
    (signal) => load(batchId, sessionId, link.classDate, signal),
    [batchId, sessionId],
  )
  const back = link.from === 'today' ? paths.today() : paths.batch(batchId, 'classes')
  const self = paths.session(batchId, sessionId)

  /** A save is done: back where the teacher came from, with the result said there. */
  const saved = useCallback(
    (text: string) => {
      navigate(back, { replace: true, state: flashState({ text, to: self }) })
    },
    [navigate, back, self],
  )
  /** A change that keeps the teacher here: say so and read the class again. */
  const changed = useCallback(
    (text: string) => {
      setSheet(null)
      setEditing(false)
      setSnack(text)
      setGeneration((g) => g + 1)
      reload()
    },
    [reload],
  )

  if (resource.state === 'loading') {
    return (
      <>
        <TopBar title={t('classread_title')} back={back} />
        <Loading rows={4} />
      </>
    )
  }
  if (resource.state === 'failed') {
    return (
      <>
        <TopBar title={t('classread_title')} back={back} />
        <ErrorCard title={t('web_classes_not_found')} error={resource.error} onRetry={reload} />
      </>
    )
  }

  const data = resource.data
  const { item, session } = data
  const target = classTarget(item)
  // A class already recorded opens as its record; editing it is a choice.
  const mode: 'record' | 'plan' | 'read' =
    target === 'record' && item.state === 'taken' && !editing ? 'read' : target
  const range = item.endTime
    ? `${formatClock(item.startTime, lang)}–${formatClock(item.endTime, lang)}`
    : formatClock(item.startTime, lang)
  const day = item.state === 'today' ? t('web_class_today') : formatLongDay(item.date, lang)
  const kind =
    mode === 'record'
      ? t('record_title')
      : mode === 'plan'
        ? t('web_class_planned')
        : t('classread_title')
  const title = data.batchName ?? kind
  const subtitle = [data.batchName ? kind : null, item.subjectName, `${day} · ${range}`]
    .filter(Boolean)
    .join(' · ')
  // Never decide on stale data: a failed refresh hides the forms' buttons.
  const fresh = resource.error === null
  const key = `${sessionId}:${generation}:${mode}`
  const manageable = session.status === 'scheduled' && fresh
  const actions = manageable ? (
    wide ? (
      <>
        <button type="button" className="btn btn-outline" onClick={() => setSheet('move')}>
          {t('web_class_move_this')}
        </button>
        <button type="button" className="btn btn-danger" onClick={() => setSheet('cancel')}>
          {t('web_classes_cancel')}
        </button>
      </>
    ) : (
      <button
        type="button"
        className="icon-btn"
        aria-label={t('web_class_menu')}
        aria-haspopup="dialog"
        onClick={() => setSheet('menu')}
      >
        <MoreIcon size={22} />
      </button>
    )
  ) : null

  return (
    <>
      <TopBar title={title} subtitle={subtitle} back={back} actions={actions} />
      {resource.error ? <StaleBanner error={resource.error} loadedAt={resource.loadedAt} /> : null}
      {mode === 'record' && data.roster ? (
        <RecordForm
          key={key}
          data={data}
          roster={data.roster}
          fresh={fresh}
          back={back}
          onSaved={saved}
          onKept={changed}
        />
      ) : null}
      {mode === 'plan' ? (
        <PlanForm key={key} data={data} fresh={fresh} back={back} onSaved={saved} />
      ) : null}
      {mode === 'read' ? (
        <ReadView
          item={item}
          roster={data.roster}
          cancelled={session.status === 'cancelled'}
          onEdit={target === 'record' && fresh ? () => setEditing(true) : null}
        />
      ) : null}
      {sheet === 'menu' ? (
        <Sheet
          title={t('web_class_menu_title')}
          subtitle={`${day} · ${range}`}
          onClose={() => setSheet(null)}
        >
          <div className="menu-list">
            <button type="button" className="menu-item" onClick={() => setSheet('move')}>
              {t('web_class_move_this')}
            </button>
            <button type="button" className="menu-item danger" onClick={() => setSheet('cancel')}>
              {t('web_classes_cancel')}
            </button>
            <button type="button" className="menu-item" onClick={() => setSheet(null)}>
              {t('action_close')}
            </button>
          </div>
        </Sheet>
      ) : null}
      {sheet === 'move' ? (
        <MoveClassSheet
          session={session}
          onClose={() => setSheet(null)}
          onMoved={() => changed(t('web_classes_moved'))}
        />
      ) : null}
      {sheet === 'cancel' ? (
        <CancelClassSheet
          session={session}
          onClose={() => setSheet(null)}
          onCancelled={() => changed(t('web_classes_cancelled_done'))}
        />
      ) : null}
      {snack ? <Snackbar text={snack} onDismiss={() => setSnack(null)} /> : null}
    </>
  )
}

// --------------------------------------------------------------- record

type Conflict =
  | { kind: 'topic'; theirs: string; mineTopic: string; mineNotes: string; currentVersion: number }
  | { kind: 'attendance'; theirs: Map<string, boolean>; mine: Seat[]; currentVersion: number }

function SubjectPicker({
  subjects,
  value,
  onChange,
}: {
  subjects: Subject[]
  value: string | null
  onChange: (id: string) => void
}) {
  const { t } = useT()
  if (subjects.length === 0) return null
  if (subjects.length === 1) {
    return <p className="meta">{t('record_only_subject', subjects[0]?.name ?? '')}</p>
  }
  return (
    <fieldset className="field">
      <legend>{t('class_subject_label')}</legend>
      <div className="choice-pills" role="group">
        {subjects.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={value === s.id}
            onClick={() => onChange(s.id)}
          >
            {s.name}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

function TextArea({
  id,
  label,
  value,
  onChange,
  help,
  rows,
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  help?: string
  rows?: number
}) {
  const { t } = useT()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        value={value}
        rows={rows}
        maxLength={TEXT_MAX}
        aria-describedby={`${id}-help`}
        onChange={(e) => onChange(e.target.value.slice(0, TEXT_MAX))}
      />
      <span className="help" id={`${id}-help`}>
        {help ? `${help} · ` : ''}
        {t('class_text_counter', value.length, TEXT_MAX)}
      </span>
    </div>
  )
}

function errorText(e: unknown, message: Translator['message'], t: (k: string) => string): string {
  return e instanceof ApiError ? message(e.messageKey, e.details) : t('error_unexpected')
}

/** "16 present · 2 absent": counted from the marks on screen, nothing else. */
function TallyText({ seats }: { seats: Seat[] }) {
  const { t } = useT()
  const { present, absent } = tally(seats)
  return (
    <>
      <span className="tally-item present">
        <span className="dot" aria-hidden="true" />
        {t('web_class_tally_present', present)}
      </span>
      <span className="tally-item absent">
        <span className="dot" aria-hidden="true" />
        {t('web_class_tally_absent', absent)}
      </span>
    </>
  )
}

function RecordForm({
  data,
  roster,
  fresh,
  back,
  onSaved,
  onKept,
}: {
  data: Loaded
  roster: Schemas['SessionRosterResponse']
  fresh: boolean
  back: string
  onSaved: (text: string) => void
  onKept: (text: string) => void
}) {
  const { t, message } = useT()
  const { item, subjects } = data
  const initialSubject = subjects.find((s) => s.name === item.subjectName)?.id ?? null
  const [subjectId, setSubjectId] = useState<string | null>(initialSubject)
  const [topic, setTopic] = useState(item.topic ?? '')
  const [notes, setNotes] = useState(item.notes ?? '')
  const [noteOpen, setNoteOpen] = useState(() => Boolean(item.notes?.trim()))
  const [initialSeats] = useState<Seat[]>(() => mapSeats(roster))
  const [seats, setSeats] = useState<Seat[]>(initialSeats)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [conflict, setConflict] = useState<Conflict | null>(null)
  // Versions and ids that survive a failed attempt, so a retry replays.
  const topicVersion = useRef(item.topicVersion)
  const attendanceVersion = useRef(roster.attendance_version)
  const subjectName = useRef(item.subjectName)
  const topicMid = useRef<string | null>(null)
  const attendanceMid = useRef<string | null>(null)
  const topicDone = useRef(false)

  const dirty =
    subjectId !== initialSubject ||
    topic !== (item.topic ?? '') ||
    notes !== (item.notes ?? '') ||
    seats.some((s, i) => s.present !== initialSeats[i]?.present)
  const guard = useLeaveGuard(dirty, {
    back,
    title: t('web_class_discard_title'),
    body: t('web_class_discard_body', tally(seats).absent),
  })

  const editTopic = (v: string) => {
    setTopic(v)
    topicMid.current = null
    topicDone.current = false
  }
  const editNotes = (v: string) => {
    setNotes(v)
    topicMid.current = null
    topicDone.current = false
  }
  const editSeats = (next: Seat[]) => {
    setSeats(next)
    attendanceMid.current = null
  }
  const mark = (enrollmentId: string, present: boolean) =>
    editSeats(seats.map((x) => (x.enrollmentId === enrollmentId ? { ...x, present } : x)))

  function done(marks: Seat[]) {
    guard.release()
    const { present, absent } = tally(marks)
    onSaved(
      roster.writable
        ? t('web_class_saved_tally', data.batchName ?? t('record_title'), present, absent)
        : t('web_classes_saved'),
    )
  }

  async function sendTopic(base: number, text: string, note: string): Promise<boolean> {
    topicMid.current ??= mutationId()
    try {
      const r = await writeTopic(item.sessionId, {
        base_topic_version: base,
        client_mutation_id: topicMid.current,
        topic: text,
        notes: note,
        plan: false,
      })
      topicVersion.current = r.topic_version
      topicMid.current = null
      topicDone.current = true
      return true
    } catch (e) {
      if (e instanceof ApiError && e.code === TOPIC_CONFLICT) {
        topicMid.current = null
        const now = await readSession(item.sessionId).catch(() => null)
        setConflict({
          kind: 'topic',
          theirs: now?.topic ?? '',
          mineTopic: text,
          mineNotes: note,
          currentVersion: now?.topic_version ?? Number(e.details?.current_version ?? base),
        })
      } else {
        setError(errorText(e, message, t))
      }
      return false
    }
  }

  async function sendAttendance(base: number, marks: Seat[]): Promise<boolean> {
    attendanceMid.current ??= mutationId()
    try {
      const r = await submitAttendance(item.sessionId, {
        base_attendance_version: base,
        client_mutation_id: attendanceMid.current,
        composed_at: new Date().toISOString(),
        seats: marks.map((s) => ({ enrollment_id: s.enrollmentId, present: s.present })),
      })
      attendanceVersion.current = r.attendance_version
      attendanceMid.current = null
      return true
    } catch (e) {
      if (e instanceof ApiError && e.code === ATTENDANCE_CONFLICT) {
        attendanceMid.current = null
        setConflict({
          kind: 'attendance',
          theirs: parseConflictState(e.details?.current_state),
          mine: marks,
          currentVersion: Number(e.details?.current_version ?? base),
        })
      } else {
        // The topic may already be saved: say what did, so a retry is not a guess.
        const text = errorText(e, message, t)
        setError(topicDone.current ? `${t('web_class_partial_saved')} ${text}` : text)
      }
      return false
    }
  }

  async function save(e?: FormEvent) {
    e?.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    let ok = true
    // 1. The subject, if a different one was chosen (as ClassSubjects.saveIfChanged).
    const chosen = subjects.find((s) => s.id === subjectId)
    if (chosen && chosen.name !== subjectName.current) {
      try {
        await setSessionSubject(item.sessionId, chosen.id)
        subjectName.current = chosen.name
      } catch (err) {
        setError(errorText(err, message, t))
        ok = false
      }
    }
    // 2. The topic, which also marks the class held.
    if (ok && !topicDone.current)
      ok = await sendTopic(topicVersion.current, topic.trim(), notes.trim())
    // 3. Attendance, where the class takes it.
    if (ok && roster.writable) ok = await sendAttendance(attendanceVersion.current, seats)
    setBusy(false)
    if (ok) done(seats)
  }

  async function resolve(useMine: boolean) {
    if (!conflict) return
    setBusy(true)
    setError(null)
    const c = conflict
    setConflict(null)
    if (c.kind === 'topic') {
      if (useMine) {
        if (!(await sendTopic(c.currentVersion, c.mineTopic, c.mineNotes))) return setBusy(false)
      } else {
        topicVersion.current = c.currentVersion
        topicDone.current = true
        setTopic(c.theirs)
      }
      // The topic is settled either way; finish with attendance.
      const ok = roster.writable ? await sendAttendance(attendanceVersion.current, seats) : true
      setBusy(false)
      if (ok) done(seats)
    } else {
      attendanceVersion.current = c.currentVersion
      if (useMine) {
        const ok = await sendAttendance(c.currentVersion, c.mine)
        setBusy(false)
        if (ok) done(c.mine)
      } else {
        guard.release()
        setBusy(false)
        onKept(t('web_classes_nothing_changed'))
      }
    }
  }

  /** P or A marks the focused student, only while focus is inside the roster. */
  function onRosterKey(e: KeyboardEvent<HTMLUListElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const key = e.key.toLowerCase()
    if (key !== 'p' && key !== 'a') return
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-seat]')
    const id = row?.dataset.seat
    if (!id) return
    e.preventDefault()
    mark(id, key === 'p')
  }

  const writable = roster.writable && fresh
  return (
    <form className="split record-form" onSubmit={save} noValidate>
      <div className="card">
        <SubjectPicker subjects={subjects} value={subjectId} onChange={setSubjectId} />
        <TextArea
          id="rc-topic"
          label={t('record_question')}
          value={topic}
          rows={2}
          onChange={editTopic}
          help={data.suggestion ? undefined : t('record_help')}
        />
        {data.suggestion && !topic.trim() ? (
          <button
            type="button"
            className="suggestion"
            onClick={() => editTopic(data.suggestion ?? '')}
          >
            {t('record_continue', data.suggestion)}
          </button>
        ) : null}
        <button
          type="button"
          className="btn btn-text btn-small note-toggle"
          aria-expanded={noteOpen}
          aria-controls="rc-notes-wrap"
          onClick={() => setNoteOpen((v) => !v)}
        >
          {t('web_class_note_toggle')}
        </button>
        <div id="rc-notes-wrap" hidden={!noteOpen}>
          <TextArea id="rc-notes" label={t('classday_notes')} value={notes} onChange={editNotes} />
        </div>
      </div>

      <Section
        title={t('classday_attendance', seats.length)}
        aside={
          roster.writable && seats.length > 0 ? (
            <button
              type="button"
              className="btn btn-tonal btn-small"
              disabled={!writable}
              onClick={() => editSeats(seats.map((s) => ({ ...s, present: true })))}
            >
              {t('web_class_all_present')}
            </button>
          ) : null
        }
      >
        {!roster.writable ? (
          <div className="card meta">{t('attendance_read_only')}</div>
        ) : seats.length === 0 ? (
          <div className="card meta">{t('roster_empty')}</div>
        ) : (
          <>
            <p className="meta" style={{ marginTop: 0 }}>
              {t('web_class_starts_present')}
            </p>
            <ul className="card flush list attendance-list" onKeyDown={onRosterKey}>
              {seats.map((s, i) => (
                <li key={s.enrollmentId} className="att-row" data-seat={s.enrollmentId}>
                  <span className="seat-no meta" aria-hidden="true">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="avatar att-avatar" aria-hidden="true">
                    {initial(s.displayName)}
                  </span>
                  <span className="grow">
                    <span className="title seat-name">{s.displayName}</span>
                    {s.present ? null : (
                      <span className="meta att-word absent">{t('attendance_absent')}</span>
                    )}
                  </span>
                  <span
                    className="att"
                    role="group"
                    aria-label={t('web_class_attendance_for', s.displayName)}
                  >
                    <button
                      type="button"
                      className="att-p"
                      aria-pressed={s.present}
                      aria-label={t('web_class_mark_present', s.displayName)}
                      disabled={!writable}
                      onClick={() => mark(s.enrollmentId, true)}
                    >
                      P
                    </button>
                    <button
                      type="button"
                      className="att-a"
                      aria-pressed={!s.present}
                      aria-label={t('web_class_mark_absent', s.displayName)}
                      disabled={!writable}
                      onClick={() => mark(s.enrollmentId, false)}
                    >
                      A
                    </button>
                  </span>
                </li>
              ))}
            </ul>
            <p className="meta keys-hint">{t('web_class_keys_hint')}</p>
          </>
        )}
      </Section>

      {conflict ? (
        <ConflictPanel conflict={conflict} seats={seats} busy={busy} onResolve={resolve} />
      ) : null}
      {error ? (
        <div className="banner error" role="alert" style={{ marginTop: 16 }}>
          <div>
            <strong>{t('web_class_not_saved')}</strong> {error}
            <div>{t('web_class_not_saved_body')}</div>
          </div>
        </div>
      ) : null}
      {fresh && !conflict ? (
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

function ConflictPanel({
  conflict,
  seats,
  busy,
  onResolve,
}: {
  conflict: Conflict
  seats: Seat[]
  busy: boolean
  onResolve: (useMine: boolean) => void
}) {
  const { t } = useT()
  const mark = (present: boolean | undefined) =>
    present === undefined
      ? t('conflict_seat_absent')
      : t(present ? 'attendance_present' : 'attendance_absent')
  return (
    <div className="card error" role="alert" style={{ marginTop: 16 }}>
      <div className="title">
        {conflict.kind === 'topic' ? t('topic_version_conflict') : t('attendance_version_conflict')}
      </div>
      {conflict.kind === 'topic' ? (
        <div className="conflict-cols">
          <div className="card">
            <div className="label">{t('web_classes_conflict_topic_mine')}</div>
            <p>{conflict.mineTopic || '—'}</p>
          </div>
          <div className="card">
            <div className="label">{t('web_classes_conflict_topic_theirs')}</div>
            <p>{conflict.theirs || '—'}</p>
          </div>
        </div>
      ) : (
        <table className="conflict-table" style={{ width: '100%', marginTop: 12 }}>
          <thead>
            <tr>
              <th scope="col" />
              <th scope="col" className="label">
                {t('conflict_mine_heading')}
              </th>
              <th scope="col" className="label">
                {t('conflict_theirs_heading')}
              </th>
            </tr>
          </thead>
          <tbody>
            {conflict.mine.map((s) => (
              <tr key={s.enrollmentId}>
                <th scope="row" style={{ textAlign: 'left' }}>
                  {seats.find((x) => x.enrollmentId === s.enrollmentId)?.displayName ??
                    s.displayName}
                </th>
                <td>{mark(s.present)}</td>
                <td>{mark(conflict.theirs.get(s.enrollmentId))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="button-row">
        <button
          type="button"
          className="btn btn-outline"
          disabled={busy}
          onClick={() => onResolve(false)}
        >
          {t('conflict_discard')}
        </button>
        <button
          type="button"
          className="btn btn-primary grow"
          disabled={busy}
          onClick={() => onResolve(true)}
        >
          {t('conflict_reapply')}
        </button>
      </div>
    </div>
  )
}

// ----------------------------------------------------------------- plan

function PlanForm({
  data,
  fresh,
  back,
  onSaved,
}: {
  data: Loaded
  fresh: boolean
  back: string
  onSaved: (text: string) => void
}) {
  const { t, message } = useT()
  const { item, subjects } = data
  const initialSubject = subjects.find((s) => s.name === item.subjectName)?.id ?? null
  const [subjectId, setSubjectId] = useState<string | null>(initialSubject)
  const [topic, setTopic] = useState(item.topic ?? '')
  const [notes, setNotes] = useState(item.notes ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [started, setStarted] = useState(false)
  const mid = useRef<string | null>(null)
  const dirty =
    subjectId !== initialSubject || topic !== (item.topic ?? '') || notes !== (item.notes ?? '')
  const guard = useLeaveGuard(dirty, { back })

  async function send(plan: boolean) {
    setBusy(true)
    setError(null)
    const chosen = subjects.find((s) => s.id === subjectId)
    try {
      if (chosen && chosen.name !== item.subjectName)
        await setSessionSubject(item.sessionId, chosen.id)
      mid.current ??= mutationId()
      await writeTopic(item.sessionId, {
        base_topic_version: item.topicVersion,
        client_mutation_id: mid.current,
        topic: topic.trim(),
        notes: notes.trim(),
        plan,
      })
      mid.current = null
      setBusy(false)
      guard.release()
      onSaved(t(plan ? 'web_classes_plan_saved' : 'web_classes_saved'))
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && e.code === CLASS_STARTED) {
        // Refused before anything was written; a covered save is a new write.
        mid.current = null
        setStarted(true)
      } else {
        setError(errorText(e, message, t))
      }
    }
  }

  return (
    <form
      className="split"
      onSubmit={(e) => {
        e.preventDefault()
        void send(true)
      }}
      noValidate
    >
      <div className="card">
        <SubjectPicker subjects={subjects} value={subjectId} onChange={setSubjectId} />
        <TextArea
          id="pc-topic"
          label={t('classplan_topics')}
          value={topic}
          onChange={(v) => {
            setTopic(v)
            mid.current = null
          }}
          help={t('classplan_hint')}
        />
        <TextArea
          id="pc-notes"
          label={t('classday_notes')}
          value={notes}
          onChange={(v) => {
            setNotes(v)
            mid.current = null
          }}
        />
      </div>
      <Section title={t('classplan_attendance_heading')}>
        <div className="card meta">
          {item.state === 'today'
            ? t('classplan_attendance_at_start')
            : t('classplan_attendance_later')}
        </div>
      </Section>
      {started ? (
        <div className="card error" role="alert" style={{ marginTop: 16 }}>
          <div className="title">{t('classplan_started_title')}</div>
          <div className="button-row">
            <button
              type="button"
              className="btn btn-outline"
              disabled={busy}
              onClick={() => {
                guard.release()
                onSaved(t('web_classes_nothing_changed'))
              }}
            >
              {t('classplan_discard')}
            </button>
            <button
              type="button"
              className="btn btn-primary grow"
              disabled={busy}
              onClick={() => void send(false)}
            >
              {t('classplan_save_covered')}
            </button>
          </div>
        </div>
      ) : null}
      {error ? (
        <div className="banner error" role="alert" style={{ marginTop: 16 }}>
          {error}
        </div>
      ) : null}
      {fresh && !started ? (
        <div className="action-bar">
          <button type="submit" className="btn btn-primary btn-money" disabled={busy}>
            {t('classplan_save')}
          </button>
        </div>
      ) : null}
      {guard.prompt}
    </form>
  )
}

// ------------------------------------------------------------ read only

function ReadView({
  item,
  roster,
  cancelled,
  onEdit,
}: {
  item: ClassItem
  roster: Schemas['SessionRosterResponse'] | null
  cancelled: boolean
  onEdit: (() => void) | null
}) {
  const { t } = useT()
  const taken = item.state === 'taken'
  const seats = taken && roster ? roster.seats : []
  const absent = seats.filter((s) => s.present === false).map((s) => s.display_name)
  const present = seats.filter((s) => s.present === true).length
  return (
    <>
      {cancelled ? (
        <div className="banner" role="status" style={{ marginBottom: 12 }}>
          {t('teaching_session_cancelled')}
        </div>
      ) : null}
      {taken ? (
        <p className="read-status">
          <span className="chip chip-paid">{t('web_class_recorded')}</span>
          <span className="meta">{t('web_class_read_only')}</span>
        </p>
      ) : null}
      <Section title={taken ? t('classday_topics_covered') : t('family_planned_topics')}>
        <div className="card">
          {item.topic?.trim() ? (
            <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{item.topic}</p>
          ) : (
            <p className="meta" style={{ margin: 0 }}>
              {taken ? t('session_topic_unlogged') : t('class_no_topics_planned')}
            </p>
          )}
          {item.notes?.trim() ? (
            <p className="meta" style={{ whiteSpace: 'pre-wrap' }}>
              {item.notes}
            </p>
          ) : null}
          {seats.length > 0 ? (
            <dl className="kv">
              <dt>{t('attendance_present')}</dt>
              <dd>{t('web_class_present_of', present, seats.length)}</dd>
              <dt>{t('attendance_absent')}</dt>
              <dd>{absent.length > 0 ? absent.join(', ') : t('web_class_none')}</dd>
            </dl>
          ) : null}
        </div>
      </Section>
      {seats.length > 0 ? (
        <Section title={t('classday_attendance', seats.length)}>
          <ul className="card flush list">
            {seats.map((s) => (
              <li key={s.enrollment_id} className="row att-read">
                <span className="grow title">{s.display_name}</span>
                {s.present === null || s.present === undefined ? (
                  <span className="meta">{t('web_class_unmarked')}</span>
                ) : (
                  <span className={s.present ? 'seat-pill present' : 'seat-pill absent'}>
                    <b aria-hidden="true">{s.present ? 'P' : 'A'}</b>
                    {t(s.present ? 'attendance_present' : 'attendance_absent')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {onEdit ? (
        <div className="action-bar">
          <button type="button" className="btn btn-outline btn-money" onClick={onEdit}>
            {t('web_class_edit_record')}
          </button>
        </div>
      ) : null}
    </>
  )
}
