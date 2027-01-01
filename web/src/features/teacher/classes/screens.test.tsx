/**
 * The classes screens against a scripted API: the calendar tab, recording
 * a class (and both kinds of conflict), planning one that has started,
 * moving and cancelling one, the schedule and the batch edit.
 */
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { json, renderScreen } from '../../../test/render'
import { ClassesTab, dhakaToday } from './ClassesTab'
import { EditBatchScreen } from './EditBatchScreen'
import { useFlash } from './flash'
import { ScheduleScreen } from './ScheduleScreen'
import { SessionScreen } from './SessionScreen'

type Handler = (body: unknown) => Response | Promise<Response>
const fetchMock = vi.fn()
let routes: Record<string, Handler> = {}

function serve(table: Record<string, Handler | unknown>) {
  routes = Object.fromEntries(
    Object.entries(table).map(([k, v]) => [
      k,
      typeof v === 'function' ? (v as Handler) : () => json(200, v),
    ]),
  )
}

function calls(method: string, path: string) {
  return fetchMock.mock.calls
    .filter(
      ([u, init]) =>
        (init?.method ?? 'GET') === method && new URL(u as string, 'http://x').pathname === path,
    )
    .map(([, init]) => JSON.parse((init?.body as string) ?? 'null') as Record<string, unknown>)
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${new URL(url, 'http://x').pathname}`
    const handler = routes[key]
    if (!handler)
      return json(404, {
        error: { code: 'NOT_FOUND', message_key: 'error.unexpected', retryable: false },
      })
    return handler(init?.body ? JSON.parse(init.body as string) : undefined)
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

const BATCH = {
  id: 'b1',
  name: 'Physics · Batch A',
  active: true,
  accepted_count: 2,
  enrollment_count: 2,
  default_fee: '1200.00',
  fee_due_day: 10,
  marksheet_visible: true,
  schedule: [{ weekday: 0, start_time: '16:00', end_time: '17:30' }],
  subject_options: [
    { id: 'sub1', name: '1st paper' },
    { id: 'sub2', name: '2nd paper' },
  ],
  subjects: ['1st paper', '2nd paper'],
  teacher_display_name: null,
}

const calClass = (patch: Record<string, unknown>) => ({
  session_id: 's1',
  date: '2026-11-05',
  start_time: '16:00:00',
  end_time: '17:30:00',
  subject_name: '1st paper',
  state: 'today',
  topic: null,
  notes: null,
  plannable: false,
  recordable: true,
  topic_version: 3,
  attendance_version: 7,
  mark: null,
  ...patch,
})

const month = (classes: Record<string, unknown>[]) => ({
  year: 2026,
  month: 11,
  first_month: '2026-11',
  last_month: '2026-12',
  served_at: '2026-11-05T10:00:00+06:00',
  today: '2026-11-05',
  days: classes.map((c) => ({ date: c.date, state: c.state, classes: [c] })),
})

const session = (patch: Record<string, unknown> = {}) => ({
  session_id: 's1',
  date: '2026-11-05',
  start_time: '16:00:00',
  end_time: '17:30:00',
  status: 'scheduled',
  origin: 'recurrence',
  subject_name: '1st paper',
  topic: null,
  topic_logged: false,
  topic_version: 3,
  attendance_version: 7,
  ...patch,
})

const ROSTER = {
  attendance_version: 7,
  writable: true,
  seats: [
    { enrollment_id: 'e1', display_name: 'Tasnim', present: null },
    { enrollment_id: 'e2', display_name: 'Rafsan', present: null },
  ],
}

function at(path: string, pattern: string, element: ReactElement) {
  return renderScreen(
    <Routes>
      <Route path={pattern} element={element} />
    </Routes>,
    path,
  )
}

describe('Classes tab', () => {
  it('draws the month, opens on today and links each class to its screen', async () => {
    serve({
      'GET /v1/batches/b1/calendar': month([
        calClass({}),
        calClass({ session_id: 's0', date: '2026-11-02', state: 'not_recorded' }),
      ]),
    })
    renderScreen(<ClassesTab batchId="b1" batch={null} reloadBatch={() => {}} />)
    const today = await screen.findByRole('button', { name: '5, today' })
    await waitFor(() => expect(today).toHaveAttribute('aria-pressed', 'true'))
    expect(screen.getByRole('button', { name: '2, not recorded' })).toBeInTheDocument()
    // The first month the server allows: no going back further.
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeDisabled()
    expect(screen.getByRole('link', { name: /4:00 pm/ })).toHaveAttribute(
      'href',
      '/batches/b1/classes/s1',
    )
    await userEvent.click(screen.getByRole('button', { name: '2, not recorded' }))
    expect(screen.getByRole('link', { name: /not recorded/ })).toHaveAttribute(
      'href',
      '/batches/b1/classes/s0',
    )
  })

  it('adds a one-off class: a date and a start, as Android asks', async () => {
    serve({
      'GET /v1/batches/b1/calendar': month([calClass({})]),
      'POST /v1/batches/b1/sessions': () =>
        json(201, session({ session_id: 's9', date: '2026-11-20' })),
    })
    renderScreen(<ClassesTab batchId="b1" batch={null} reloadBatch={() => {}} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Add class' }))
    const dialog = await screen.findByRole('dialog')
    const date = within(dialog).getByLabelText('Date')
    await userEvent.clear(date)
    await userEvent.type(date, '2026-11-20')
    const start = within(dialog).getByLabelText('Starts')
    await userEvent.clear(start)
    await userEvent.type(start, '18:00')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add class' }))
    expect(await screen.findByText('Class added.')).toBeInTheDocument()
    expect(calls('POST', '/v1/batches/b1/sessions')[0]).toEqual({
      date: '2026-11-20',
      start_time: '18:00',
      end_time: null,
      batch_subject_id: null,
    })
  })
})

/** Where a save returns to: shows the confirmation the class screen carried there. */
function FlashProbe({ name }: { name: string }) {
  const [flash] = useFlash()
  return (
    <p>
      {name}: {flash?.text ?? 'no confirmation'}
    </p>
  )
}

function atSession(path: string, state?: unknown) {
  return renderScreen(
    <Routes>
      <Route path="/batches/:batchId/classes/:sessionId" element={<SessionScreen />} />
      <Route path="/batches/:batchId" element={<FlashProbe name="batch" />} />
      <Route path="/today" element={<FlashProbe name="today" />} />
    </Routes>,
    state ? { pathname: path, state } : path,
  )
}

describe('Record a class', () => {
  function base(extra: Record<string, Handler | unknown> = {}, state?: unknown) {
    serve({
      'GET /v1/sessions/s1': session(),
      'GET /v1/batches/b1/calendar': month([calClass({})]),
      'GET /v1/batches': [BATCH],
      'GET /v1/sessions/s1/attendance': ROSTER,
      'GET /v1/batches/b1/sessions': [
        session({
          session_id: 's0',
          date: '2026-11-02',
          topic: 'Newton’s first law',
          topic_logged: true,
        }),
      ],
      'PUT /v1/sessions/s1/subject': session({ subject_name: '2nd paper' }),
      'PUT /v1/sessions/s1/topic': { topic_version: 4 },
      'POST /v1/sessions/s1/attendance': { attendance_version: 8, submission_id: 'x' },
      ...extra,
    })
    return atSession('/batches/b1/classes/s1', state)
  }

  it('saves subject, topic and attendance in one go, then returns with the count', async () => {
    base()
    expect(await screen.findByRole('heading', { name: 'Physics · Batch A' })).toBeInTheDocument()
    expect(screen.getByText(/Record class/)).toBeInTheDocument()
    // The continue suggestion fills the topic.
    await userEvent.click(screen.getByRole('button', { name: 'Continue: Newton’s first law' }))
    expect(screen.getByLabelText('What did you cover?')).toHaveValue('Newton’s first law')
    await userEvent.click(screen.getByRole('button', { name: '2nd paper' }))
    await userEvent.click(screen.getByRole('button', { name: 'Absent, Rafsan' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save class' }))

    expect(
      await screen.findByText('batch: Physics · Batch A attendance saved · 1 present · 1 absent'),
    ).toBeInTheDocument()
    expect(calls('PUT', '/v1/sessions/s1/subject')[0]).toEqual({ batch_subject_id: 'sub2' })
    expect(calls('PUT', '/v1/sessions/s1/topic')[0]).toMatchObject({
      base_topic_version: 3,
      topic: 'Newton’s first law',
      notes: '',
      plan: false,
    })
    expect(calls('POST', '/v1/sessions/s1/attendance')[0]).toMatchObject({
      base_attendance_version: 7,
      seats: [
        { enrollment_id: 'e1', present: true },
        { enrollment_id: 'e2', present: false },
      ],
    })
  })

  it('starts everyone present, with a P and an A per student and a live count', async () => {
    base()
    const group = await screen.findByRole('group', { name: 'Attendance for Tasnim' })
    const present = within(group).getByRole('button', { name: 'Present, Tasnim' })
    const absent = within(group).getByRole('button', { name: 'Absent, Tasnim' })
    // Unmarked seats start present, as on Android.
    expect(present).toHaveAttribute('aria-pressed', 'true')
    expect(absent).toHaveAttribute('aria-pressed', 'false')
    const count = screen.getByRole('status')
    expect(count).toHaveTextContent('2 present')
    expect(count).toHaveTextContent('0 absent')

    await userEvent.click(absent)
    expect(absent).toHaveAttribute('aria-pressed', 'true')
    expect(present).toHaveAttribute('aria-pressed', 'false')
    expect(count).toHaveTextContent('1 present')
    expect(count).toHaveTextContent('1 absent')

    // "All present" puts everyone back.
    await userEvent.click(screen.getByRole('button', { name: 'Absent, Rafsan' }))
    await userEvent.click(screen.getByRole('button', { name: 'All present' }))
    expect(count).toHaveTextContent('2 present')
    expect(screen.getByRole('button', { name: 'Present, Rafsan' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('marks the focused student with P and A, only inside the roster', async () => {
    base()
    const absent = await screen.findByRole('button', { name: 'Absent, Tasnim' })
    // A key pressed outside the roster does nothing.
    await userEvent.click(screen.getByLabelText('What did you cover?'))
    await userEvent.keyboard('a')
    expect(absent).toHaveAttribute('aria-pressed', 'false')
    screen.getByRole('button', { name: 'Present, Tasnim' }).focus()
    await userEvent.keyboard('a')
    expect(absent).toHaveAttribute('aria-pressed', 'true')
    await userEvent.keyboard('p')
    expect(absent).toHaveAttribute('aria-pressed', 'false')
  })

  it('asks before leaving with unsaved marks, and stays when asked to', async () => {
    base()
    await userEvent.click(await screen.findByRole('button', { name: 'Absent, Rafsan' }))
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    const dialog = await screen.findByRole('dialog', { name: 'Discard this class record?' })
    expect(dialog).toHaveTextContent('1 absent')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }))
    expect(screen.getByRole('button', { name: 'Absent, Rafsan' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Discard changes' }),
    )
    expect(await screen.findByText('batch: no confirmation')).toBeInTheDocument()
    expect(calls('POST', '/v1/sessions/s1/attendance')).toHaveLength(0)
  })

  it('asks before leaving while an untouched roster is still being saved', async () => {
    let finish = (_: Response) => {}
    base({
      'POST /v1/sessions/s1/attendance': () =>
        new Promise<Response>((resolve) => {
          finish = resolve
        }),
    })
    await userEvent.click(await screen.findByRole('button', { name: 'Save class' }))
    await waitFor(() => expect(calls('POST', '/v1/sessions/s1/attendance')).toHaveLength(1))
    const closing = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(closing)
    expect(closing.defaultPrevented).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    const dialog = await screen.findByRole('dialog', { name: 'Leave before the class is saved?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Stay here' }))
    finish(json(200, { attendance_version: 8, submission_id: 'x' }))
    expect(await screen.findByText(/^batch: .*attendance saved/)).toBeInTheDocument()
  })

  it('still asks once attendance has failed after the topic was saved', async () => {
    base({
      'POST /v1/sessions/s1/attendance': () =>
        json(503, {
          error: { code: 'UNAVAILABLE', message_key: 'error.unexpected', retryable: true },
        }),
    })
    await userEvent.click(await screen.findByRole('button', { name: 'Save class' }))
    await screen.findByRole('alert')
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    const dialog = await screen.findByRole('dialog', { name: 'Leave before the class is saved?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Leave anyway' }))
    expect(await screen.findByText('batch: no confirmation')).toBeInTheDocument()
  })

  it('leaves at once when nothing changed', async () => {
    base()
    await screen.findByRole('button', { name: 'Absent, Rafsan' })
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByText('batch: no confirmation')).toBeInTheDocument()
  })

  it('reads the class, its batch, the roster and the calendar together when the link gave the date', async () => {
    base({}, { from: 'today', classDate: '2026-11-05' })
    await screen.findByRole('button', { name: 'Absent, Rafsan' })
    const paths = fetchMock.mock.calls.map(([u]) => new URL(u as string, 'http://x').pathname)
    expect(paths.filter((p) => p === '/v1/batches/b1/calendar')).toHaveLength(1)
    // All five reads went out before any answer could have come back.
    expect(paths.slice(0, 5).sort()).toEqual(
      [
        '/v1/batches',
        '/v1/batches/b1/calendar',
        '/v1/batches/b1/sessions',
        '/v1/sessions/s1',
        '/v1/sessions/s1/attendance',
      ].sort(),
    )
    // From Today, Save returns to Today.
    await userEvent.click(screen.getByRole('button', { name: 'Save class' }))
    expect(await screen.findByText(/^today: .*attendance saved/)).toBeInTheDocument()
  })

  it('replays the same write after a dropped connection, keeping the marks', async () => {
    let attempts = 0
    base({
      'PUT /v1/sessions/s1/topic': () => {
        attempts++
        if (attempts === 1) throw new TypeError('Failed to fetch')
        return json(200, { topic_version: 4 })
      },
    })
    await userEvent.type(await screen.findByLabelText('What did you cover?'), 'Vectors')
    await userEvent.click(screen.getByRole('button', { name: 'Absent, Rafsan' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save class' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/connection/)
    expect(alert).toHaveTextContent('Class not saved.')
    expect(calls('POST', '/v1/sessions/s1/attendance')).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Absent, Rafsan' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Save class' }))
    expect(await screen.findByText(/^batch: .*attendance saved/)).toBeInTheDocument()
    const [first, second] = calls('PUT', '/v1/sessions/s1/topic')
    expect(second?.client_mutation_id).toBe(first?.client_mutation_id)
  })

  it('says what did save when the topic saved and attendance did not', async () => {
    base({
      'POST /v1/sessions/s1/attendance': () =>
        json(503, {
          error: { code: 'UNAVAILABLE', message_key: 'error.unexpected', retryable: true },
        }),
    })
    await userEvent.click(await screen.findByRole('button', { name: 'Save class' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The topic was saved; attendance was not.',
    )
  })

  it('shows a topic conflict and saves mine on the current version only when asked', async () => {
    let topicWrites = 0
    base({
      'PUT /v1/sessions/s1/topic': () =>
        ++topicWrites === 1
          ? json(409, {
              error: {
                code: 'TOPIC_VERSION_CONFLICT',
                message_key: 'error.topic_version_conflict',
                retryable: false,
                details: { expected_version: '3', current_version: '5' },
              },
            })
          : json(200, { topic_version: 6 }),
    })
    await userEvent.type(await screen.findByLabelText('What did you cover?'), 'Vectors')
    serve({ ...routes, 'GET /v1/sessions/s1': session({ topic: 'Scalars', topic_version: 5 }) })
    await userEvent.click(screen.getByRole('button', { name: 'Save class' }))
    const panel = await screen.findByRole('alert')
    expect(panel).toHaveTextContent('Scalars')
    expect(panel).toHaveTextContent('Vectors')
    expect(calls('POST', '/v1/sessions/s1/attendance')).toHaveLength(0)
    await userEvent.click(within(panel).getByRole('button', { name: 'Use what I recorded' }))
    expect(await screen.findByText(/^batch: .*attendance saved/)).toBeInTheDocument()
    expect(calls('PUT', '/v1/sessions/s1/topic')[1]).toMatchObject({
      base_topic_version: 5,
      topic: 'Vectors',
    })
  })

  it('shows an attendance conflict seat by seat and can keep the current record', async () => {
    base({
      'POST /v1/sessions/s1/attendance': () =>
        json(409, {
          error: {
            code: 'ATTENDANCE_VERSION_CONFLICT',
            message_key: 'error.attendance_version_conflict',
            retryable: false,
            details: {
              expected_version: '7',
              current_version: '9',
              current_state: 'e1:absent,e2:present',
            },
          },
        }),
    })
    await screen.findByRole('heading', { name: 'Physics · Batch A' })
    await userEvent.click(screen.getByRole('button', { name: 'Save class' }))
    const panel = await screen.findByRole('alert')
    const tasnim = within(panel).getByRole('row', { name: /Tasnim/ })
    expect(
      within(tasnim)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['Present', 'Absent'])
    await userEvent.click(within(panel).getByRole('button', { name: 'Keep the current record' }))
    expect(await screen.findByText('Nothing changed.')).toBeInTheDocument()
    expect(calls('POST', '/v1/sessions/s1/attendance')).toHaveLength(1)
  })

  it('opens a recorded class read-only, with Edit record where it can still be recorded', async () => {
    serve({
      'GET /v1/sessions/s1': session({ status: 'held', topic: 'Vectors', topic_logged: true }),
      'GET /v1/batches/b1/calendar': month([calClass({ state: 'taken', topic: 'Vectors' })]),
      'GET /v1/batches': [BATCH],
      'GET /v1/sessions/s1/attendance': {
        ...ROSTER,
        seats: [
          { enrollment_id: 'e1', display_name: 'Tasnim', present: true },
          { enrollment_id: 'e2', display_name: 'Rafsan', present: false },
        ],
      },
      'GET /v1/batches/b1/sessions': [],
    })
    atSession('/batches/b1/classes/s1')
    expect(await screen.findByText('Saved record · read-only')).toBeInTheDocument()
    expect(screen.getByText('Vectors')).toBeInTheDocument()
    expect(screen.getByText('1 of 2')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save class' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Edit record' }))
    expect(screen.getByRole('button', { name: 'Absent, Rafsan' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })
})

describe('Plan a class', () => {
  it('offers "Save as covered" when the class has started, and sends it as a record', async () => {
    let writes = 0
    serve({
      'GET /v1/sessions/s1': session(),
      'GET /v1/batches/b1/calendar': month([
        calClass({ recordable: false, plannable: true, state: 'upcoming' }),
      ]),
      'GET /v1/batches': [{ ...BATCH, subject_options: [{ id: 'sub1', name: '1st paper' }] }],
      'PUT /v1/sessions/s1/topic': () =>
        ++writes === 1
          ? json(409, {
              error: {
                code: 'CLASS_STARTED',
                message_key: 'teaching.topic.class_started',
                retryable: false,
              },
            })
          : json(200, { topic_version: 4 }),
    })
    atSession('/batches/b1/classes/s1')
    await userEvent.type(await screen.findByLabelText('Planned topics'), 'Chapter 4')
    // A single subject is stated, not offered.
    expect(screen.getByText('Subject: 1st paper')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save plan' }))
    expect(await screen.findByText('This class has started')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save as covered' }))
    expect(await screen.findByText('batch: Class saved.')).toBeInTheDocument()
    const [plan, covered] = calls('PUT', '/v1/sessions/s1/topic')
    expect(plan).toMatchObject({ plan: true, topic: 'Chapter 4' })
    expect(covered).toMatchObject({ plan: false, topic: 'Chapter 4', base_topic_version: 3 })
    expect(covered?.client_mutation_id).not.toBe(plan?.client_mutation_id)
  })

  function scheduled() {
    serve({
      'GET /v1/sessions/s1': session(),
      'GET /v1/batches/b1/calendar': month([
        calClass({ recordable: false, plannable: true, state: 'upcoming' }),
      ]),
      'GET /v1/batches': [BATCH],
      'POST /v1/sessions/s1/cancellation': session({ status: 'cancelled' }),
    })
    atSession('/batches/b1/classes/s1')
  }

  it('cancels from the overflow menu, in red, with what it does', async () => {
    scheduled()
    await userEvent.click(await screen.findByRole('button', { name: 'Move or cancel this class' }))
    const menu = await screen.findByRole('dialog', { name: 'This class only' })
    await userEvent.click(within(menu).getByRole('button', { name: 'Cancel this class' }))
    const dialog = await screen.findByRole('dialog', { name: /^Cancel the class on/ })
    expect(dialog).toHaveTextContent("Fees don't change.")
    const confirm = within(dialog).getByRole('button', { name: 'Cancel class' })
    expect(confirm).toHaveClass('btn-destructive')
    serve({ ...routes, 'GET /v1/sessions/s1': session({ status: 'cancelled' }) })
    await userEvent.click(confirm)
    expect(await screen.findByText('Class cancelled.')).toBeInTheDocument()
    expect(calls('POST', '/v1/sessions/s1/cancellation')).toHaveLength(1)
  })

  it('lets the move be abandoned with "Don\'t move", sending nothing', async () => {
    scheduled()
    await userEvent.click(await screen.findByRole('button', { name: 'Move or cancel this class' }))
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Move this class' }),
    )
    const dialog = await screen.findByRole('dialog', { name: 'Move this class' })
    await userEvent.click(within(dialog).getByRole('button', { name: "Don't move" }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(fetchMock.mock.calls.some(([u]) => (u as string).includes('/schedule'))).toBe(false)
  })
})

describe('Schedule and batch edit', () => {
  it('saves the days with one time range', async () => {
    serve({
      'GET /v1/batches/b1/schedule': [{ weekday: 0, start_time: '16:00', end_time: '17:30' }],
      'PUT /v1/batches/b1/schedule': (body: unknown) =>
        json(200, (body as { slots: unknown }).slots),
    })
    at('/batches/b1/schedule', '/batches/:batchId/schedule', <ScheduleScreen />)
    await userEvent.click(await screen.findByRole('button', { name: 'Sat' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save schedule' }))
    await waitFor(() => expect(calls('PUT', '/v1/batches/b1/schedule')).toHaveLength(1))
    expect(calls('PUT', '/v1/batches/b1/schedule')[0]).toEqual({
      slots: [
        { weekday: 0, start_time: '16:00', end_time: '17:30' },
        { weekday: 5, start_time: '16:00', end_time: '17:30' },
      ],
    })
    expect(await screen.findByText(/Schedule saved/)).toBeInTheDocument()
  })

  it('saves a different time on each day when "Same time every day" is off', async () => {
    serve({
      'GET /v1/batches/b1/schedule': [
        { weekday: 0, start_time: '16:00', end_time: '17:30' },
        { weekday: 2, start_time: '16:00', end_time: '17:30' },
      ],
      'PUT /v1/batches/b1/schedule': (body: unknown) =>
        json(200, (body as { slots: unknown }).slots),
    })
    at('/batches/b1/schedule', '/batches/:batchId/schedule', <ScheduleScreen />)
    await userEvent.click(await screen.findByRole('switch', { name: 'Same time every day' }))
    const start = screen.getByLabelText('Start time, Wed')
    await userEvent.clear(start)
    await userEvent.type(start, '18:00')
    const end = screen.getByLabelText('End time, Wed')
    await userEvent.clear(end)
    await userEvent.type(end, '19:30')
    await userEvent.click(screen.getByRole('button', { name: 'Save schedule' }))
    await waitFor(() => expect(calls('PUT', '/v1/batches/b1/schedule')).toHaveLength(1))
    expect(calls('PUT', '/v1/batches/b1/schedule')[0]).toEqual({
      slots: [
        { weekday: 0, start_time: '16:00', end_time: '17:30' },
        { weekday: 2, start_time: '18:00', end_time: '19:30' },
      ],
    })
  })

  it('opens per-day times when the stored days already differ', async () => {
    serve({
      'GET /v1/batches/b1/schedule': [
        { weekday: 0, start_time: '16:00', end_time: '17:30' },
        { weekday: 2, start_time: '18:00', end_time: '19:00' },
      ],
    })
    at('/batches/b1/schedule', '/batches/:batchId/schedule', <ScheduleScreen />)
    expect(await screen.findByRole('switch', { name: 'Same time every day' })).not.toBeChecked()
    expect(screen.getByLabelText('Start time, Wed')).toHaveValue('18:00')
  })

  it('refuses an end before the start without calling the server, on that field', async () => {
    serve({
      'GET /v1/batches/b1/schedule': [{ weekday: 0, start_time: '16:00', end_time: '17:30' }],
    })
    at('/batches/b1/schedule', '/batches/:batchId/schedule', <ScheduleScreen />)
    const end = await screen.findByLabelText('Ends')
    await userEvent.clear(end)
    await userEvent.type(end, '15:00')
    await userEvent.click(screen.getByRole('button', { name: 'Save schedule' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('A class must end after it starts.')
    expect(end).toHaveAttribute('aria-invalid', 'true')
    expect(end).toHaveAccessibleDescription('A class must end after it starts.')
    expect(calls('PUT', '/v1/batches/b1/schedule')).toHaveLength(0)
  })

  it('lists the next two weeks, each class movable or cancellable on its own', async () => {
    serve({
      'GET /v1/batches/b1/schedule': [{ weekday: 0, start_time: '16:00', end_time: '17:30' }],
      'GET /v1/batches/b1/sessions': [
        session({ session_id: 's7', date: dhakaToday() }),
        session({ session_id: 's8', date: '2000-01-01' }),
      ],
      'POST /v1/sessions/s7/cancellation': session({ session_id: 's7', status: 'cancelled' }),
    })
    at('/batches/b1/schedule', '/batches/:batchId/schedule', <ScheduleScreen />)
    const cancel = await screen.findByRole('button', { name: /^Cancel the class on/ })
    // Only the class in the window is listed.
    expect(screen.getAllByRole('button', { name: /^Cancel the class on/ })).toHaveLength(1)
    await userEvent.click(cancel)
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel class' }))
    expect(await screen.findByRole('status')).toHaveTextContent(/was cancelled/)
    expect(calls('POST', '/v1/sessions/s7/cancellation')).toHaveLength(1)
  })

  it('sends only the fields that changed, and shows the server’s refusal', async () => {
    serve({
      'GET /v1/batches': [BATCH],
      'PATCH /v1/batches/b1': () =>
        json(409, {
          error: { code: 'CONFLICT', message_key: 'batch.subject_in_use', retryable: false },
        }),
    })
    at('/batches/b1/edit', '/batches/:batchId/edit', <EditBatchScreen />)
    const fee = await screen.findByLabelText('Monthly fee (optional)')
    expect(fee).toHaveValue('1,200')
    await userEvent.click(screen.getByRole('button', { name: 'Remove subject 2nd paper' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(calls('PATCH', '/v1/batches/b1')[0]).toEqual({ subjects: ['1st paper'] })
  })

  it('chooses the due day from a list, and links to the schedule', async () => {
    serve({ 'GET /v1/batches': [BATCH], 'PATCH /v1/batches/b1': { ...BATCH, fee_due_day: 22 } })
    at('/batches/b1/edit', '/batches/:batchId/edit', <EditBatchScreen />)
    const due = await screen.findByLabelText('Due day')
    expect(due).toHaveValue('10')
    expect(screen.getByRole('link', { name: /Mon · 4:00 pm–5:30 pm/ })).toHaveAttribute(
      'href',
      '/batches/b1/schedule',
    )
    await userEvent.selectOptions(due, '22')
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(calls('PATCH', '/v1/batches/b1')).toEqual([{ fee_due_day: 22 }]))
  })

  it('ends a batch only after saying what ending does', async () => {
    serve({ 'GET /v1/batches': [BATCH], 'PATCH /v1/batches/b1': { ...BATCH, active: false } })
    at('/batches/b1/edit', '/batches/:batchId/edit', <EditBatchScreen />)
    await userEvent.click(await screen.findByRole('button', { name: 'End batch…' }))
    const dialog = await screen.findByRole('dialog', { name: 'End Physics · Batch A?' })
    expect(dialog).toHaveTextContent('Dues already owed stay on record.')
    // Cancel is the safe default and sends nothing.
    expect(within(dialog).getByRole('button', { name: 'Keep batch' })).toHaveFocus()
    await userEvent.click(within(dialog).getByRole('button', { name: 'End batch' }))
    await waitFor(() => expect(calls('PATCH', '/v1/batches/b1')).toEqual([{ active: false }]))
  })
})

describe('Share marksheet with the batch', () => {
  const toggle = () => screen.findByRole('switch', { name: 'Share marksheet with the batch' })

  it('sends the write and shows the value the server returned', async () => {
    // The server answers with the value now in force, which here is not
    // what was asked for: the switch shows the server's, not the click's.
    serve({
      'GET /v1/batches': [{ ...BATCH, marksheet_visible: false }],
      'PUT /v1/batches/b1/marksheet-visibility': () => json(200, { visible: false }),
    })
    at('/batches/b1/edit', '/batches/:batchId/edit', <EditBatchScreen />)
    const sw = await toggle()
    expect(sw).not.toBeChecked()
    expect(sw).toHaveAccessibleDescription(/see their marksheets only while this is on/)
    await userEvent.click(sw)
    await waitFor(() =>
      expect(calls('PUT', '/v1/batches/b1/marksheet-visibility')).toEqual([{ visible: true }]),
    )
    await waitFor(() => expect(sw).not.toHaveAttribute('aria-busy'))
    expect(sw).not.toBeChecked()
  })

  it('turns on when the server confirms it', async () => {
    serve({
      'GET /v1/batches': [{ ...BATCH, marksheet_visible: false }],
      'PUT /v1/batches/b1/marksheet-visibility': (body: unknown) => json(200, body),
    })
    at('/batches/b1/edit', '/batches/:batchId/edit', <EditBatchScreen />)
    const sw = await toggle()
    await userEvent.click(sw)
    await waitFor(() => expect(sw).toBeChecked())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('keeps the confirmed value on failure and retries the same write on request', async () => {
    let attempts = 0
    serve({
      'GET /v1/batches': [BATCH],
      'PUT /v1/batches/b1/marksheet-visibility': (body: unknown) => {
        attempts += 1
        return attempts === 1
          ? json(503, {
              error: { code: 'UNAVAILABLE', message_key: 'error.unexpected', retryable: true },
            })
          : json(200, body)
      },
    })
    at('/batches/b1/edit', '/batches/:batchId/edit', <EditBatchScreen />)
    const sw = await toggle()
    expect(sw).toBeChecked()
    await userEvent.click(sw)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Couldn't save marksheet sharing.")
    // No optimistic state: still the value the server last confirmed.
    expect(sw).toBeChecked()

    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(sw).not.toBeChecked())
    expect(calls('PUT', '/v1/batches/b1/marksheet-visibility')).toEqual([
      { visible: false },
      { visible: false },
    ])
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('offers no retry when the server says trying again cannot help', async () => {
    serve({
      'GET /v1/batches': [BATCH],
      'PUT /v1/batches/b1/marksheet-visibility': () =>
        json(409, {
          error: {
            code: 'BATCH_INACTIVE',
            message_key: 'teaching.batch.inactive',
            retryable: false,
          },
        }),
    })
    at('/batches/b1/edit', '/batches/:batchId/edit', <EditBatchScreen />)
    const sw = await toggle()
    await userEvent.click(sw)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('This batch has been closed')
    expect(within(alert).queryByRole('button')).not.toBeInTheDocument()
    expect(sw).toBeChecked()
  })

  it('keeps focus on the switch while the write is on its way, and ignores presses', async () => {
    let answer: (r: Response) => void = () => {}
    serve({
      'GET /v1/batches': [{ ...BATCH, marksheet_visible: false }],
      'PUT /v1/batches/b1/marksheet-visibility': () =>
        new Promise<Response>((resolve) => {
          answer = resolve
        }),
    })
    at('/batches/b1/edit', '/batches/:batchId/edit', <EditBatchScreen />)
    const sw = await toggle()
    await userEvent.click(sw)
    await waitFor(() => expect(sw).toHaveAttribute('aria-busy', 'true'))
    expect(sw).toHaveAttribute('aria-disabled', 'true')
    expect(sw).toHaveFocus()
    // A second press while saving sends nothing and does not move the switch.
    await userEvent.click(sw)
    await userEvent.keyboard(' ')
    expect(calls('PUT', '/v1/batches/b1/marksheet-visibility')).toHaveLength(1)
    expect(sw).not.toBeChecked()

    answer(json(200, { visible: true }))
    await waitFor(() => expect(sw).toBeChecked())
    expect(sw).not.toHaveAttribute('aria-disabled')
    expect(sw).toHaveFocus()
  })

  it('follows the server when the batch is read again', async () => {
    serve({ 'GET /v1/batches': [{ ...BATCH, marksheet_visible: false }] })
    at('/batches/b1/edit', '/batches/:batchId/edit', <EditBatchScreen />)
    const sw = await toggle()
    expect(sw).not.toBeChecked()
    // Turned on elsewhere (another device); coming back online re-reads.
    serve({ 'GET /v1/batches': [{ ...BATCH, marksheet_visible: true }] })
    window.dispatchEvent(new Event('online'))
    await waitFor(() => expect(sw).toBeChecked())
  })

  it('is read-only on an inactive batch, as the server decides, and sends nothing', async () => {
    serve({ 'GET /v1/batches': [{ ...BATCH, active: false }] })
    at('/batches/b1/edit', '/batches/:batchId/edit', <EditBatchScreen />)
    const sw = await toggle()
    expect(sw).toBeDisabled()
    expect(sw).toBeChecked()
    expect(sw).toHaveAccessibleDescription(/This batch has been closed/)
    await userEvent.click(sw)
    expect(calls('PUT', '/v1/batches/b1/marksheet-visibility')).toHaveLength(0)
  })
})
