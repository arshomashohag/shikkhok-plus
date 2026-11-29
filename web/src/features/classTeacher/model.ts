/**
 * The centre teacher's lens, as the screens draw it. Whether a class may
 * still be written, and whether it is still theirs, is the server's; the
 * client decides only which marks to send and how a class is named.
 */
import type { Schemas } from '../../api/endpoints'
import type { Seat } from '../teacher/classes/mappers'

export type Roster = Schemas['ClassRosterResponse']

/**
 * The roster as the shared attendance list holds it. A seat nobody marked
 * yet starts present, as on the owner's Record class.
 */
export function seatsFrom(roster: Roster): Seat[] {
  return roster.seats.map((s) => ({
    enrollmentId: s.enrollment_id,
    displayName: s.display_name,
    present: s.present ?? true,
  }))
}

/** Every seat's mark to send. */
export function marksFrom(seats: Seat[]): Schemas['AttendanceSubmitRequest']['seats'] {
  return seats.map((s) => ({ enrollment_id: s.enrollmentId, present: s.present }))
}

/**
 * What the class list hands the class screen, so its app bar can name the
 * class: the roster response carries no batch, date or time. It travels in
 * navigation state, never in the URL, and holds no student data.
 */
export interface ClassNames {
  batch: string
  subject: string | null
  date: string
  start: string
  end: string | null
  room: string | null
}

export function classState(c: Schemas['MyClassResponse']): { classNames: ClassNames } {
  return {
    classNames: {
      batch: c.batch_name,
      subject: c.subject ?? null,
      date: c.date,
      start: c.start_time,
      end: c.end_time ?? null,
      room: c.room_name ?? null,
    },
  }
}

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

/** The names from navigation state, or null when opened any other way. */
export function readClassNames(state: unknown): ClassNames | null {
  const n = (state as { classNames?: unknown } | null)?.classNames
  if (typeof n !== 'object' || n === null) return null
  const r = n as Record<string, unknown>
  const batch = str(r.batch)
  const date = str(r.date)
  const start = str(r.start)
  if (!batch || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !start) return null
  return { batch, subject: str(r.subject), date, start, end: str(r.end), room: str(r.room) }
}
