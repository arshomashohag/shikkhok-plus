/**
 * The centre's timetable: a week of classes across every batch, each with
 * its teacher and room. A manager changes one class's teacher or room, or
 * swaps two classes' teachers; the server refuses a double-booking and
 * names the class it clashes with. Rooms are managed from here too.
 *
 * The week reads Saturday to Friday and is always labelled with its dates
 * and year, with a jump back to this week. A phone shows one day at a
 * time under a strip of the week's days; a wide window shows the week as
 * a grid of days by start time, beside what needs attention. Every flag
 * is the server's own field: a class with no teacher is one the server
 * sent with none, a cancelled class carries a "Cancelled" badge at full
 * contrast, and a change for one class is the server's `overridden`.
 */
import { useState } from 'react'
import {
  addRoom,
  assignClass,
  listMembers,
  listRooms,
  readTimetable,
  swapClasses,
  updateRoom,
} from '../../../api/endpoints'
import { ApiError } from '../../../api/errors'
import { formatClock, formatLongDay, formatShortDate, parseDate } from '../../../core/format'
import { useResource } from '../../../core/useResource'
import { useWide } from '../../../core/useWide'
import { useT } from '../../../i18n/i18n'
import {
  ConfirmSheet,
  ErrorCard,
  Loading,
  Section,
  Sheet,
  Snackbar,
  StaleBanner,
  TopBar,
} from '../../../ui/components'
import { dhakaToday, formatDayYear } from '../money/format'
import { Badge, countText, FailureNote } from './centreUi'
import {
  assignable,
  byDay,
  clashOf,
  groupBy,
  liveRooms,
  shiftWeek,
  startTimes,
  swapCandidates,
  unassigned,
  weekFrom,
  weekStartOf,
  type TimetableClass,
} from './timetable'

type Translate = (k: string, ...a: (string | number)[]) => string
type Lang = 'bn' | 'en'

function failureText(e: unknown, t: Translate, message: (k: string) => string): string {
  const clash = clashOf(e)
  if (clash)
    return `${message('schedule.clash')} ${t('timetable_clash_detail', clash.batch, clash.time)}`
  const error = e instanceof ApiError ? e : null
  return error?.offline
    ? t('web_money_offline_nothing_changed')
    : message(error?.messageKey ?? 'error.unexpected')
}

/** "28 Nov – 4 Dec 2026": a week by its first and last day, with the year. */
export function weekLabel(start: string, lang: Lang): string {
  const end = weekFrom(start)[6] ?? start
  const first =
    start.slice(0, 4) === end.slice(0, 4)
      ? formatShortDate(start, lang)
      : formatDayYear(start, lang)
  return `${first} – ${formatDayYear(end, lang)}`
}

const weekday = (iso: string, lang: Lang, form: 'short' | 'long') =>
  new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD-u-nu-latn' : 'en-GB', {
    weekday: form,
    timeZone: 'UTC',
  }).format(parseDate(iso))

const dayNumber = (iso: string) => String(Number.parseInt(iso.slice(8, 10), 10))

/** The badges a class carries, each from a field the server sent. */
function ClassBadges({ c }: { c: TimetableClass }) {
  const { t } = useT()
  const cancelled = c.status === 'cancelled'
  return (
    <>
      {cancelled ? <Badge tone="chip-overdue">{t('timetable_cancelled')}</Badge> : null}
      {c.status === 'held' ? <Badge tone="chip-paid">{t('web_tt_held')}</Badge> : null}
      {c.overridden ? <Badge tone="chip-partial">{t('timetable_overridden')}</Badge> : null}
      {!cancelled && !c.teacher_member_id ? (
        <Badge tone="chip-due">{t('timetable_unassigned')}</Badge>
      ) : null}
    </>
  )
}

/** One class as a button that opens its teacher and room. */
function ClassButton({
  c,
  disabled,
  onOpen,
  compact = false,
}: {
  c: TimetableClass
  disabled: boolean
  onOpen: (c: TimetableClass) => void
  compact?: boolean
}) {
  const { lang } = useT()
  const cancelled = c.status === 'cancelled'
  return (
    <button
      type="button"
      className={compact ? 'centre-class compact' : 'row centre-class'}
      disabled={cancelled || disabled}
      onClick={() => onOpen(c)}
    >
      {compact ? null : <span className="centre-time">{formatClock(c.start_time, lang)}</span>}
      <span className="grow">
        <span className="title">
          {c.batch_name}
          {c.subject ? ` · ${c.subject}` : ''}
        </span>
        <span className="meta centre-block">
          {[c.room_name, c.teacher_name ?? null].filter(Boolean).join(' · ')}
        </span>
        <span className="centre-block centre-badges">
          <ClassBadges c={c} />
        </span>
      </span>
    </button>
  )
}

function ClassSheet({
  target,
  all,
  onClose,
  onSaved,
}: {
  target: TimetableClass
  all: TimetableClass[]
  onClose: () => void
  onSaved: (text: string) => void
}) {
  const { t, message, lang } = useT()
  const members = useResource((signal) => listMembers(signal), [])
  const rooms = useResource((signal) => listRooms(signal), [])
  const [teacher, setTeacher] = useState(target.teacher_member_id ?? '')
  const [room, setRoom] = useState(target.room_id ?? '')
  const [swapWith, setSwapWith] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const candidates = swapCandidates(target, all)
  const when = `${formatDayYear(target.date, lang)}, ${formatClock(target.start_time, lang)}`

  async function save() {
    setBusy(true)
    setFailure(null)
    try {
      if (swapWith) {
        await swapClasses(target.session_id, swapWith)
        const other = candidates.find((c) => c.session_id === swapWith)
        onSaved(t('web_tt_swapped', target.batch_name, other?.batch_name ?? ''))
      } else {
        await assignClass(target.session_id, {
          teacher_member_id: teacher || null,
          room_id: room || null,
        })
        onSaved(t('web_tt_saved', target.batch_name, when))
      }
    } catch (e) {
      setFailure(failureText(e, t, message))
    } finally {
      setBusy(false)
    }
  }

  const loaded = members.resource.state === 'loaded' && rooms.resource.state === 'loaded'
  const dirty =
    swapWith !== '' ||
    teacher !== (target.teacher_member_id ?? '') ||
    room !== (target.room_id ?? '')
  return (
    <Sheet
      title={t('timetable_change')}
      subtitle={`${target.batch_name}${target.subject ? ` · ${target.subject}` : ''} · ${when}`}
      onClose={onClose}
      dirty={dirty}
    >
      {!loaded ? <Loading rows={2} /> : null}
      {members.resource.state === 'loaded' && rooms.resource.state === 'loaded' ? (
        <>
          <div className="field">
            <label htmlFor="tt-teacher">{t('timetable_teacher_label')}</label>
            <select
              id="tt-teacher"
              value={teacher}
              disabled={swapWith !== ''}
              onChange={(e) => setTeacher(e.target.value)}
            >
              <option value="">{t('timetable_none_option')}</option>
              {assignable(members.resource.data).map((m) => (
                <option key={m.member_id} value={m.member_id}>
                  {m.display_name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="tt-room">{t('timetable_room_label')}</label>
            <select
              id="tt-room"
              value={room}
              disabled={swapWith !== ''}
              onChange={(e) => setRoom(e.target.value)}
            >
              <option value="">{t('timetable_none_option')}</option>
              {liveRooms(rooms.resource.data).map((r) => (
                <option key={r.room_id} value={r.room_id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
          {candidates.length > 0 ? (
            <div className="field">
              <label htmlFor="tt-swap">{t('timetable_swap_label')}</label>
              <select id="tt-swap" value={swapWith} onChange={(e) => setSwapWith(e.target.value)}>
                <option value="">{t('timetable_swap_none')}</option>
                {candidates.map((c) => (
                  <option key={c.session_id} value={c.session_id}>
                    {formatClock(c.start_time, lang)} · {c.batch_name} ·{' '}
                    {c.teacher_name ?? t('timetable_unassigned')}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <p className="help">{t('web_tt_change_help')}</p>
        </>
      ) : null}
      {failure ? <FailureNote text={failure} /> : null}
      <div className="button-row">
        <button type="button" className="btn btn-outline" onClick={onClose}>
          {t('action_cancel')}
        </button>
        <button
          type="button"
          className="btn btn-primary grow"
          disabled={!loaded || busy}
          onClick={() => void save()}
        >
          {swapWith ? t('timetable_swap_submit') : t('web_tt_save_change')}
        </button>
      </div>
    </Sheet>
  )
}

function RoomsSheet({ onClose, week }: { onClose: () => void; week: TimetableClass[] }) {
  const { t, message } = useT()
  const { resource, reload } = useResource((signal) => listRooms(signal), [])
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [archiving, setArchiving] = useState<{ id: string; name: string } | null>(null)
  const [snack, setSnack] = useState<string | null>(null)

  async function act(work: () => Promise<unknown>, done: string) {
    setBusy(true)
    setFailure(null)
    try {
      await work()
      setArchiving(null)
      setSnack(done)
      reload()
    } catch (e) {
      setArchiving(null)
      setFailure(failureText(e, t, message))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title={t('rooms_title')} onClose={onClose} dirty={name.trim() !== ''}>
      {resource.state === 'loading' ? <Loading rows={2} /> : null}
      {resource.state === 'failed' ? (
        <ErrorCard title={t('rooms_title')} error={resource.error} onRetry={reload} />
      ) : null}
      {resource.state === 'loaded' ? (
        resource.data.length === 0 ? (
          <p className="meta">{t('rooms_empty')}</p>
        ) : (
          <ul className="card flush list">
            {resource.data.map((r) => {
              const count = week.filter((c) => c.room_id === r.room_id).length
              return (
                <li key={r.room_id}>
                  <div className="row">
                    <span className="grow">
                      <span className="title">{r.name}</span>
                      <span className="centre-block">
                        {r.archived ? (
                          <Badge tone="chip-neutral">{t('rooms_archived')}</Badge>
                        ) : (
                          <span className="meta">{countText(t, 'web_tt_room_classes', count)}</span>
                        )}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="btn btn-text btn-small"
                      disabled={busy}
                      onClick={() =>
                        // Stopping a room asks first [UX-9]; using it again does not.
                        r.archived
                          ? void act(
                              () => updateRoom(r.room_id, { archived: false }),
                              t('web_tt_room_restored', r.name),
                            )
                          : setArchiving({ id: r.room_id, name: r.name })
                      }
                    >
                      {r.archived ? t('rooms_restore') : t('rooms_archive')}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )
      ) : null}
      <p className="help">{t('web_rooms_archive_body')}</p>
      <div className="field">
        <label htmlFor="rm-name">{t('rooms_name_label')}</label>
        <input id="rm-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      {failure ? <FailureNote text={failure} /> : null}
      {snack ? (
        <p className="meta" role="status">
          {snack}
        </p>
      ) : null}
      <div className="button-row">
        <button type="button" className="btn btn-outline" onClick={onClose}>
          {t('web_centre_done')}
        </button>
        <button
          type="button"
          className="btn btn-primary grow"
          disabled={!name.trim() || busy}
          onClick={() => {
            const added = name.trim()
            void act(
              async () => {
                await addRoom(added)
                setName('')
              },
              t('web_tt_room_added', added),
            )
          }}
        >
          {t('rooms_add')}
        </button>
      </div>
      {archiving ? (
        <ConfirmSheet
          title={t('web_rooms_archive_title', archiving.name)}
          body={t('web_rooms_archive_body')}
          confirmLabel={t('rooms_archive')}
          busy={busy}
          onConfirm={() => {
            const { id, name: was } = archiving
            void act(() => updateRoom(id, { archived: true }), t('web_tt_room_stopped', was))
          }}
          onCancel={() => setArchiving(null)}
        />
      ) : null}
    </Sheet>
  )
}

/** The phone's view: the week's days as a strip, one day's classes below. */
function DayView({
  days,
  classes,
  today,
  fresh,
  onOpen,
}: {
  days: string[]
  classes: TimetableClass[]
  today: string
  fresh: boolean
  onOpen: (c: TimetableClass) => void
}) {
  const { t, lang } = useT()
  const perDay = byDay(days, classes)
  const firstBusy = perDay.find(([, list]) => list.length > 0)?.[0]
  const [picked, setPicked] = useState<string | null>(null)
  const day = picked ?? (days.includes(today) ? today : (firstBusy ?? days[0] ?? today))
  const [grouping, setGrouping] = useState<'time' | 'room' | 'teacher'>('time')
  const list = perDay.find(([d]) => d === day)?.[1] ?? []

  const groups: [string, TimetableClass[]][] =
    grouping === 'time'
      ? [[formatLongDay(day, lang), list]]
      : grouping === 'room'
        ? groupBy(list, (c) => c.room_name, t('web_tt_no_room'))
        : groupBy(list, (c) => c.teacher_name, t('timetable_unassigned'))

  return (
    <>
      <div className="centre-days" role="group" aria-label={t('web_tt_day')}>
        {perDay.map(([d, items]) => (
          <button
            key={d}
            type="button"
            aria-pressed={d === day}
            aria-label={[
              formatLongDay(d, lang),
              d === today ? t('web_tt_today') : null,
              items.length === 0
                ? t('web_tt_no_classes')
                : countText(t, 'web_tt_classes', items.length),
            ]
              .filter(Boolean)
              .join(', ')}
            onClick={() => setPicked(d)}
          >
            <span>{weekday(d, lang, 'short')}</span>
            <strong>{dayNumber(d)}</strong>
            <span className="meta">{items.length === 0 ? '—' : items.length}</span>
          </button>
        ))}
      </div>
      <div className="segmented centre-grouping" role="group" aria-label={t('web_tt_group_by')}>
        {(['time', 'room', 'teacher'] as const).map((g) => (
          <button
            key={g}
            type="button"
            aria-pressed={grouping === g}
            onClick={() => setGrouping(g)}
          >
            {t(`web_tt_by_${g}`)}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <p className="meta">{t('web_tt_day_empty', formatLongDay(day, lang))}</p>
      ) : (
        groups.map(([label, items]) => (
          <Section
            key={label}
            title={label}
            aside={<span className="meta">{countText(t, 'web_tt_classes', items.length)}</span>}
          >
            <ul className="card flush list">
              {items.map((c) => (
                <li key={c.session_id}>
                  <ClassButton c={c} disabled={!fresh} onOpen={onOpen} />
                </li>
              ))}
            </ul>
          </Section>
        ))
      )}
    </>
  )
}

/** The wide view: days across, start times down, and what needs attention. */
function WeekGrid({
  days,
  classes,
  today,
  fresh,
  onOpen,
}: {
  days: string[]
  classes: TimetableClass[]
  today: string
  fresh: boolean
  onOpen: (c: TimetableClass) => void
}) {
  const { t, lang } = useT()
  const times = startTimes(classes)
  const missing = unassigned(classes)
  return (
    <div className="centre-week">
      <div className="table-wrap card flush">
        <table className="data-table centre-grid">
          <caption className="visually-hidden">
            {t('web_tt_grid_caption', weekLabel(days[0] ?? today, lang))}
          </caption>
          <thead>
            <tr>
              <th scope="col">{t('web_tt_time')}</th>
              {days.map((d) => (
                <th key={d} scope="col" aria-current={d === today ? 'date' : undefined}>
                  {weekday(d, lang, 'short')} {dayNumber(d)}
                  {d === today ? (
                    <span className="centre-block meta">{t('web_tt_today')}</span>
                  ) : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {times.map((time) => (
              <tr key={time}>
                <th scope="row">{formatClock(time, lang)}</th>
                {days.map((d) => (
                  <td key={d}>
                    {classes
                      .filter((c) => c.date === d && c.start_time === time)
                      .map((c) => (
                        <ClassButton
                          key={c.session_id}
                          c={c}
                          disabled={!fresh}
                          onOpen={onOpen}
                          compact
                        />
                      ))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <aside className="card centre-attention" aria-labelledby="tt-attention">
        <h2 id="tt-attention" className="title">
          {t('web_tt_attention')}
        </h2>
        {missing.length === 0 ? (
          <p className="meta">{t('web_tt_attention_none')}</p>
        ) : (
          <ul className="list">
            {missing.map((c) => (
              <li key={c.session_id}>
                <button
                  type="button"
                  className="row centre-class"
                  disabled={!fresh}
                  onClick={() => onOpen(c)}
                >
                  <span className="grow">
                    <span className="title">{c.batch_name}</span>
                    <span className="meta centre-block">
                      {formatLongDay(c.date, lang)} · {formatClock(c.start_time, lang)}
                    </span>
                    <Badge tone="chip-due">{t('timetable_unassigned')}</Badge>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  )
}

export function Timetable() {
  const { t, lang } = useT()
  const wide = useWide()
  const today = dhakaToday()
  const thisWeek = weekStartOf(today)
  const [start, setStart] = useState(thisWeek)
  const days = weekFrom(start)
  const { resource, reload } = useResource(
    (signal) => readTimetable(start, weekFrom(start)[6] ?? start, signal),
    [start],
  )
  const [editing, setEditing] = useState<TimetableClass | null>(null)
  const [rooms, setRooms] = useState(false)
  const [snack, setSnack] = useState<string | null>(null)
  // Open a class only from a read the server just confirmed.
  const fresh = resource.state === 'loaded' && !resource.refreshing && resource.error === null
  const week =
    resource.state === 'loading' || resource.state === 'failed'
      ? []
      : resource.data.filter((c) => days.includes(c.date))

  let body: React.ReactNode
  if (resource.state === 'loading') body = <Loading rows={4} />
  else if (resource.state === 'failed')
    body = <ErrorCard title={t('timetable_title')} error={resource.error} onRetry={reload} />
  else
    body = (
      <>
        {resource.error ? (
          <StaleBanner error={resource.error} loadedAt={resource.loadedAt} />
        ) : null}
        {week.length === 0 ? (
          <p className="meta">{t('timetable_empty')}</p>
        ) : wide ? (
          <WeekGrid days={days} classes={week} today={today} fresh={fresh} onOpen={setEditing} />
        ) : (
          <DayView
            key={start}
            days={days}
            classes={week}
            today={today}
            fresh={fresh}
            onOpen={setEditing}
          />
        )}
      </>
    )

  return (
    <>
      <TopBar
        title={t('timetable_title')}
        subtitle={t('timetable_sub')}
        back={wide ? undefined : '/more'}
        actions={
          <button type="button" className="btn btn-tonal btn-small" onClick={() => setRooms(true)}>
            {t('rooms_title')}
          </button>
        }
      />
      <div className="centre-month">
        <button
          type="button"
          className="icon-btn"
          aria-label={t('timetable_prev_week')}
          onClick={() => setStart(shiftWeek(start, -1))}
        >
          ‹
        </button>
        <div className="grow centre-week-label">
          <h2 aria-live="polite">{weekLabel(start, lang)}</h2>
          {resource.state === 'loaded' ? (
            <span className="meta">
              {start === thisWeek
                ? t('web_tt_this_week_count', countText(t, 'web_tt_classes', week.length))
                : countText(t, 'web_tt_classes', week.length)}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('timetable_next_week')}
          onClick={() => setStart(shiftWeek(start, 1))}
        >
          ›
        </button>
        {start === thisWeek ? null : (
          <button
            type="button"
            className="btn btn-outline btn-small"
            onClick={() => setStart(thisWeek)}
          >
            {t('web_tt_this_week')}
          </button>
        )}
      </div>
      {body}
      {editing && resource.state === 'loaded' ? (
        <ClassSheet
          target={editing}
          all={resource.data}
          onClose={() => setEditing(null)}
          onSaved={(text) => {
            setEditing(null)
            setSnack(text)
            reload()
          }}
        />
      ) : null}
      {rooms ? (
        <RoomsSheet
          week={week}
          onClose={() => {
            setRooms(false)
            reload()
          }}
        />
      ) : null}
      {snack ? <Snackbar text={snack} onDismiss={() => setSnack(null)} /> : null}
    </>
  )
}
