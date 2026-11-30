/** A centre teacher's roster marks: unmarked means present, recorded absences carry. */
import { describe, expect, it } from 'vitest'
import { classState, marksFrom, readClassNames, seatsFrom, type Roster } from './model'

const roster: Roster = {
  seats: [
    { enrollment_id: 'a', display_name: 'Rahim', present: null },
    { enrollment_id: 'b', display_name: 'Karim', present: false },
    { enrollment_id: 'c', display_name: 'Sumi', present: true },
  ],
  attendance_version: 2,
  writable: true,
  topic: null,
  topic_version: 0,
}

describe('roster marks', () => {
  it('starts unmarked seats present and keeps the recorded absences', () => {
    expect(seatsFrom(roster).map((s) => s.present)).toEqual([true, false, true])
  })

  it('sends every seat, present unless marked absent', () => {
    const seats = seatsFrom(roster).map((s) =>
      s.enrollmentId === 'c' ? { ...s, present: false } : s,
    )
    expect(marksFrom(seats)).toEqual([
      { enrollment_id: 'a', present: true },
      { enrollment_id: 'b', present: false },
      { enrollment_id: 'c', present: false },
    ])
  })
})

describe('the class names passed to the class screen', () => {
  const mine = {
    session_id: 's1',
    batch_name: 'Chemistry · Batch C',
    centre_name: 'Rahman Physics Care',
    date: '2026-11-29',
    start_time: '19:30',
    end_time: '21:00',
    room_name: 'Room 2',
    status: 'scheduled' as const,
    subject: 'Chemistry',
    topic_logged: false,
  }

  it('round-trips through navigation state', () => {
    expect(readClassNames(classState(mine))).toEqual({
      batch: 'Chemistry · Batch C',
      subject: 'Chemistry',
      date: '2026-11-29',
      start: '19:30',
      end: '21:00',
      room: 'Room 2',
    })
  })

  it('reads nothing from a state it does not recognise', () => {
    expect(readClassNames(null)).toBeNull()
    expect(readClassNames({ classNames: { batch: 'B', date: 'tomorrow', start: '1' } })).toBeNull()
    expect(readClassNames({ classNames: 'Batch C' })).toBeNull()
  })
})
