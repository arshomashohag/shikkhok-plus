/**
 * The batch's schedule: the weekly class days and times, and the next two
 * weeks of classes, each of which can be moved or cancelled on its own.
 *
 * The weekly part is Android's ScheduleEditor, plus a time per day: the
 * server stores a start and end per slot, so "Same time every day" and a
 * time per day are the same write. Saving replaces the slots; classes
 * already listed stay as they are, which the screen says.
 *
 * In a centre, the teacher and room pickers apply to every day. When the
 * lists they need cannot be read, the screen says so and offers Retry;
 * the assignment the server holds stays as it is.
 */
import { useState, type FormEvent } from 'react'
import { useParams } from 'react-router'
import { listBatches, listMembers, listRooms, type Schemas } from '../../../api/endpoints'
import { ApiError } from '../../../api/errors'
import { formatClock, formatLongDay } from '../../../core/format'
import { useResource } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import { useInCentre } from '../../../session/useInCentre'
import { ErrorCard, Loading, Section, TopBar } from '../../../ui/components'
import { assignable, liveRooms } from '../centre/timetable'
import { paths } from '../paths'
import { readBatchSessions, readSchedule, writeSchedule } from './api'
import { CancelClassSheet, MoveClassSheet } from './ClassChanges'
import { dhakaToday } from './ClassesTab'
import { useLeaveGuard } from './leaveGuard'
import {
  assignmentFromSlots,
  badSlot,
  slotsFromWeek,
  weekFromSlots,
  withAssignment,
  type SlotAssignment,
  type WeekDraft,
} from './mappers'
import { WeekEditor } from './WeekEditor'

type Session = Schemas['SessionResponse']

/** The date `days` after an ISO date, for choosing which classes to list. */
export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days)).toISOString().slice(0, 10)
}

/** The classes from today through the next 13 days, in order. */
export function nextTwoWeeks(sessions: Session[], today: string): Session[] {
  const last = addDays(today, 13)
  return sessions
    .filter((s) => s.date >= today && s.date <= last)
    .sort((a, b) => `${a.date}T${a.start_time}`.localeCompare(`${b.date}T${b.start_time}`))
}

export function ScheduleScreen() {
  const { batchId = '' } = useParams()
  const { t } = useT()
  const [banner, setBanner] = useState<string | null>(null)
  const week = useResource(
    (signal) =>
      readSchedule(batchId, signal).then((slots) => ({ draft: weekFromSlots(slots), slots })),
    [batchId],
  )
  const name = useResource(
    (signal) => listBatches(signal).then((all) => all.find((b) => b.id === batchId)?.name ?? null),
    [batchId],
  )
  const back = paths.batch(batchId, 'classes')
  const subtitle = name.resource.state === 'loaded' ? (name.resource.data ?? undefined) : undefined

  return (
    <>
      <TopBar title={t('screen_title_schedule')} subtitle={subtitle} back={back} />
      {banner ? (
        <div className="banner ok" role="status" style={{ marginBottom: 12 }}>
          {banner}
        </div>
      ) : null}
      {week.resource.state === 'loading' ? <Loading rows={2} /> : null}
      {week.resource.state === 'failed' ? (
        <ErrorCard
          title={t('screen_title_schedule')}
          error={week.resource.error}
          onRetry={week.reload}
        />
      ) : null}
      {week.resource.state === 'loaded' ? (
        <WeekForm
          batchId={batchId}
          initial={week.resource.data.draft}
          assigned={assignmentFromSlots(week.resource.data.slots)}
          fresh={week.resource.error === null}
          back={back}
          onSaved={() => setBanner(t('web_schedule_saved_banner'))}
        />
      ) : null}
      <UpcomingClasses batchId={batchId} onChanged={setBanner} />
    </>
  )
}

/** The teacher and room pickers a centre's schedule shows. */
function AssignmentPickers({
  value,
  onChange,
}: {
  value: SlotAssignment
  onChange: (next: SlotAssignment) => void
}) {
  const { t } = useT()
  const members = useResource((signal) => listMembers(signal), [])
  const rooms = useResource((signal) => listRooms(signal), [])
  if (members.resource.state === 'loading' || rooms.resource.state === 'loading') return null
  if (members.resource.state === 'failed' || rooms.resource.state === 'failed') {
    return (
      <div className="banner error" role="alert" style={{ marginTop: 12 }}>
        <div>
          {t('web_schedule_lists_failed')}{' '}
          <button
            type="button"
            className="btn btn-text btn-small"
            onClick={() => {
              members.reload()
              rooms.reload()
            }}
          >
            {t('auth_retry')}
          </button>
        </div>
      </div>
    )
  }
  return (
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
      <div className="field" style={{ flex: 1, minWidth: 160 }}>
        <label htmlFor="sc-teacher">{t('timetable_teacher_label')}</label>
        <select
          id="sc-teacher"
          value={value.teacher ?? ''}
          onChange={(e) => onChange({ ...value, teacher: e.target.value || null })}
        >
          <option value="">{t('timetable_none_option')}</option>
          {assignable(members.resource.data).map((m) => (
            <option key={m.member_id} value={m.member_id}>
              {m.display_name}
            </option>
          ))}
        </select>
      </div>
      <div className="field" style={{ flex: 1, minWidth: 160 }}>
        <label htmlFor="sc-room">{t('timetable_room_label')}</label>
        <select
          id="sc-room"
          value={value.room ?? ''}
          onChange={(e) => onChange({ ...value, room: e.target.value || null })}
        >
          <option value="">{t('timetable_none_option')}</option>
          {liveRooms(rooms.resource.data).map((r) => (
            <option key={r.room_id} value={r.room_id}>
              {r.name}
            </option>
          ))}
        </select>
      </div>
      <p className="meta" style={{ flexBasis: '100%', margin: 0 }}>
        {t('schedule_teacher_room_help')}
      </p>
    </div>
  )
}

function same(a: WeekDraft, b: WeekDraft): boolean {
  return JSON.stringify(slotsFromWeek(a)) === JSON.stringify(slotsFromWeek(b))
}

function WeekForm({
  batchId,
  initial,
  assigned,
  fresh,
  back,
  onSaved,
}: {
  batchId: string
  initial: WeekDraft
  assigned: SlotAssignment
  fresh: boolean
  back: string
  onSaved: () => void
}) {
  const { t, message } = useT()
  const inCentre = useInCentre()
  const [assignment, setAssignment] = useState(assigned)
  const [draft, setDraft] = useState(initial)
  // What the server holds now: the loaded schedule, then each saved one.
  const [saved, setSaved] = useState({ draft: initial, assignment: assigned })
  const [tried, setTried] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const bad = badSlot(draft)
  const dirty =
    !same(draft, saved.draft) ||
    assignment.teacher !== saved.assignment.teacher ||
    assignment.room !== saved.assignment.room
  const guard = useLeaveGuard(dirty, { back })

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setTried(true)
    if (bad !== null) return
    setBusy(true)
    setError(null)
    try {
      const slots = slotsFromWeek(draft)
      await writeSchedule(batchId, inCentre ? withAssignment(slots, assignment) : slots)
      setSaved({ draft, assignment })
      setTried(false)
      setBusy(false)
      onSaved()
    } catch (err) {
      setError(
        err instanceof ApiError ? message(err.messageKey, err.details) : t('error_unexpected'),
      )
      setBusy(false)
    }
  }

  return (
    <Section title={t('web_schedule_every_week')}>
      <form className="card" onSubmit={onSubmit} noValidate>
        <WeekEditor
          draft={draft}
          onChange={setDraft}
          bad={tried ? bad : null}
          error={tried && bad !== null ? t('schedule_end_before_start') : null}
          idPrefix="sc"
        />
        {inCentre && draft.slots.length > 0 ? (
          <AssignmentPickers value={assignment} onChange={setAssignment} />
        ) : null}
        <p className="meta">{t('schedule_keeps_sessions')}</p>
        {error ? (
          <div className="banner error" role="alert" style={{ marginTop: 16 }}>
            {error}
          </div>
        ) : null}
        {fresh ? (
          <div className="button-row">
            <button type="submit" className="btn btn-primary btn-money" disabled={busy}>
              {t('schedule_save')}
            </button>
          </div>
        ) : null}
        {guard.prompt}
      </form>
    </Section>
  )
}

/** The next two weeks of classes, each movable or cancellable on its own. */
function UpcomingClasses({
  batchId,
  onChanged,
}: {
  batchId: string
  onChanged: (text: string) => void
}) {
  const { t, lang } = useT()
  const { resource, reload } = useResource(
    (signal) => readBatchSessions(batchId, signal),
    [batchId],
  )
  const [open, setOpen] = useState<{ kind: 'move' | 'cancel'; session: Session } | null>(null)
  if (resource.state !== 'loaded') return null
  const list = nextTwoWeeks(resource.data, dhakaToday())
  const fresh = resource.error === null
  const when = (s: Session) => `${formatLongDay(s.date, lang)} · ${formatClock(s.start_time, lang)}`

  return (
    <Section
      title={t('web_schedule_next_two_weeks')}
      aside={<span className="meta">{t('web_schedule_one_class')}</span>}
    >
      {list.length === 0 ? (
        <div className="card meta">{t('web_schedule_none_soon')}</div>
      ) : (
        <ul className="card flush list">
          {list.map((s) => (
            <li key={s.session_id} className="row upcoming-row">
              <div className="grow">
                <div className="title">{formatLongDay(s.date, lang)}</div>
                <div className="meta">
                  {[
                    s.end_time
                      ? `${formatClock(s.start_time, lang)}–${formatClock(s.end_time, lang)}`
                      : formatClock(s.start_time, lang),
                    s.subject_name,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
              {s.status === 'scheduled' && fresh ? (
                <span className="row-actions">
                  <button
                    type="button"
                    className="btn btn-tonal btn-small"
                    aria-label={t('web_schedule_move_label', when(s))}
                    onClick={() => setOpen({ kind: 'move', session: s })}
                  >
                    {t('web_schedule_move')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-small"
                    aria-label={t('web_schedule_cancel_label', when(s))}
                    onClick={() => setOpen({ kind: 'cancel', session: s })}
                  >
                    {t('web_classes_cancel_confirm')}
                  </button>
                </span>
              ) : (
                <span className={s.status === 'held' ? 'chip chip-paid' : 'chip chip-neutral'}>
                  {s.status === 'held' ? t('web_class_recorded') : t('today_cancelled')}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {open?.kind === 'move' ? (
        <MoveClassSheet
          session={open.session}
          onClose={() => setOpen(null)}
          onMoved={() => {
            setOpen(null)
            onChanged(t('web_schedule_moved_banner', when(open.session)))
            reload()
          }}
        />
      ) : null}
      {open?.kind === 'cancel' ? (
        <CancelClassSheet
          session={open.session}
          onClose={() => setOpen(null)}
          onCancelled={() => {
            setOpen(null)
            onChanged(t('web_schedule_cancelled_banner', when(open.session)))
            reload()
          }}
        />
      ) : null}
    </Section>
  )
}
