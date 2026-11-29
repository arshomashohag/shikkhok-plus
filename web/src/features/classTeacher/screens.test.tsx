/**
 * The centre teacher's lens against a fetch that answers like the API:
 * the class screen records exactly as the owner's does (one Save, the
 * same attendance list, retry-safe writes), marks are entered on the
 * owner's marks sheet, and pay prints the server's own words.
 */
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { json, renderScreen } from '../../test/render'
import { ClassScreen } from './ClassScreen'
import { classState } from './model'
import { MyClasses } from './MyClasses'
import { MyExamMarks, MyExams } from './MyExams'
import { MyPay } from './MyPay'

const fetchMock = vi.fn()
beforeEach(() => vi.stubGlobal('fetch', fetchMock))
afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

const sent = (method: string, part: string) =>
  fetchMock.mock.calls.filter(
    ([u, i]) => (i as RequestInit | undefined)?.method === method && (u as string).includes(part),
  )
const bodyOf = (call: unknown[]) =>
  JSON.parse((call[1] as RequestInit).body as string) as Record<string, unknown>

const mine = {
  session_id: 's1',
  batch_name: 'Chemistry · Batch C',
  centre_name: 'Rahman Physics Care',
  date: '2026-11-29',
  start_time: '19:30',
  end_time: '21:00',
  room_name: 'Room 2',
  status: 'scheduled' as const,
  subject: null,
  topic_logged: false,
}

const roster = (patch: Record<string, unknown> = {}) => ({
  seats: [
    { enrollment_id: 'a', display_name: 'Mehjabin', present: null },
    { enrollment_id: 'b', display_name: 'Adnan', present: null },
  ],
  attendance_version: 3,
  writable: true,
  topic: 'Naming organic compounds',
  topic_version: 1,
  ...patch,
})

function renderClass() {
  renderScreen(
    <Routes>
      <Route path="/my-classes/:sessionId" element={<ClassScreen />} />
      <Route path="/my-classes" element={<p>my classes</p>} />
    </Routes>,
    { pathname: '/my-classes/s1', state: classState(mine) },
  )
}

describe('Class (class-teacher lens)', () => {
  it('names the class in the app bar and records with the owner’s attendance list', async () => {
    fetchMock.mockResolvedValue(json(200, roster()))
    renderClass()
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Chemistry · Batch C' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Room 2/)).toBeInTheDocument()
    // The same labelled P and A per student as the owner's Record class.
    expect(screen.getByRole('button', { name: 'Absent, Mehjabin' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(screen.getByRole('button', { name: 'All present' })).toBeInTheDocument()
    // One Save for the topic and the attendance together.
    expect(screen.getAllByRole('button', { name: /^Save/ })).toHaveLength(1)
  })

  it('one Save sends the topic, then the attendance, and returns to the list', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') return json(200, { topic_version: 2 })
      if (init?.method === 'POST') return json(200, { attendance_version: 4 })
      return json(200, roster())
    })
    renderClass()
    await userEvent.click(await screen.findByRole('button', { name: 'Absent, Adnan' }))
    const topic = screen.getByLabelText('What did you cover?')
    await userEvent.clear(topic)
    await userEvent.type(topic, 'Hydrocarbons')
    await userEvent.click(screen.getByRole('button', { name: 'Save class' }))
    expect(await screen.findByText('my classes')).toBeInTheDocument()
    expect(bodyOf(sent('PUT', '/v1/me/classes/s1/topic')[0]!)).toMatchObject({
      base_topic_version: 1,
      topic: 'Hydrocarbons',
      plan: false,
    })
    expect(bodyOf(sent('POST', '/v1/me/classes/s1/attendance')[0]!)).toMatchObject({
      base_attendance_version: 3,
      seats: [
        { enrollment_id: 'a', present: true },
        { enrollment_id: 'b', present: false },
      ],
    })
  })

  it('a retry after a lost response resends the same writes, never new ones', async () => {
    let failTopic = true
    let failAttendance = true
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        if (failTopic) {
          failTopic = false
          throw new TypeError('Failed to fetch')
        }
        return json(200, { topic_version: 2 })
      }
      if (init?.method === 'POST') {
        if (failAttendance) {
          failAttendance = false
          throw new TypeError('Failed to fetch')
        }
        return json(200, { attendance_version: 4 })
      }
      return json(200, roster())
    })
    renderClass()
    const topic = await screen.findByLabelText('What did you cover?')
    // A topic may be cleared: it is sent as null.
    await userEvent.clear(topic)
    const save = screen.getByRole('button', { name: 'Save class' })
    await userEvent.click(save)
    expect(await screen.findByRole('alert')).toHaveTextContent('Class not saved.')
    await userEvent.click(save)
    expect(await screen.findByRole('alert')).toHaveTextContent('The topic was saved')
    await userEvent.click(save)
    expect(await screen.findByText('my classes')).toBeInTheDocument()

    const topics = sent('PUT', '/topic').map(bodyOf)
    expect(topics).toHaveLength(2)
    expect(topics[0]!.topic).toBeNull()
    expect(topics[1]!.client_mutation_id).toBe(topics[0]!.client_mutation_id)
    const marks = sent('POST', '/attendance').map(bodyOf)
    expect(marks).toHaveLength(2)
    expect(marks[1]!.client_mutation_id).toBe(marks[0]!.client_mutation_id)
  })

  it('asks before leaving with unsaved marks', async () => {
    fetchMock.mockResolvedValue(json(200, roster()))
    renderClass()
    await userEvent.click(await screen.findByRole('button', { name: 'Absent, Adnan' }))
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(
      await screen.findByRole('dialog', { name: 'Discard this class record?' }),
    ).toBeInTheDocument()
    expect(screen.queryByText('my classes')).toBeNull()
  })
})

describe('My classes', () => {
  it('says which dates it shows, and each class opens with its name passed along', async () => {
    fetchMock.mockImplementation(async () =>
      json(200, [{ ...mine, date: new Date().toISOString().slice(0, 10) }]),
    )
    renderScreen(<MyClasses />)
    const link = await screen.findByRole('link', { name: /Chemistry · Batch C/ })
    expect(link).toHaveAttribute('href', '/my-classes/s1')
    expect(screen.getByText('This week')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous week' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Next week' }))
    expect(await screen.findByRole('button', { name: 'This week' })).toBeInTheDocument()
  })
})

const examinerResults = (patch: Record<string, unknown> = {}) => ({
  exam: {
    exam_id: 'x1',
    title: 'Class test 3',
    subject_name: 'Chemistry',
    batch_name: 'Batch C',
    centre_name: 'Rahman Physics Care',
    date: '2026-11-24',
    total_marks: 20,
    published: false,
    cancelled: false,
  },
  writable: true,
  results: [
    { enrollment_id: 'a', display_name: 'Mehjabin', result_state: 'marked', marks: 17 },
    { enrollment_id: 'b', display_name: 'Adnan', result_state: 'not_entered', marks: null },
    { enrollment_id: 'c', display_name: 'Oishi', result_state: 'not_entered', marks: null },
  ],
  ...patch,
})

function renderMarks() {
  renderScreen(
    <Routes>
      <Route path="/my-exams/:examId" element={<MyExamMarks />} />
    </Routes>,
    '/my-exams/x1',
  )
}

describe('My exam marks (class-teacher lens)', () => {
  it('labels each box with its student, with no Save per row', async () => {
    fetchMock.mockResolvedValue(json(200, examinerResults()))
    renderMarks()
    for (const name of ['Mehjabin', 'Adnan', 'Oishi']) {
      expect(
        await screen.findByRole('textbox', { name: `Mark for ${name}, out of 20` }),
      ).toBeInTheDocument()
    }
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull()
    expect(screen.getByText('1 of 3 entered')).toBeInTheDocument()
  })

  it('Enter saves the mark to the examiner endpoint and moves to the next student', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'POST' ? new Response(null, { status: 204 }) : json(200, examinerResults()),
    )
    renderMarks()
    const adnan = await screen.findByRole('textbox', { name: 'Mark for Adnan, out of 20' })
    await waitFor(() => expect(adnan).toHaveFocus())
    await userEvent.type(adnan, '14{Enter}')
    await waitFor(() => expect(sent('POST', '/v1/me/exams/x1/marks')).toHaveLength(1))
    expect(bodyOf(sent('POST', '/v1/me/exams/x1/marks')[0]!)).toEqual({
      enrollment_id: 'b',
      result_state: 'marked',
      marks: 14,
    })
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Mark for Oishi, out of 20' })).toHaveFocus(),
    )
  })

  it('publishing asks first, naming who is told', async () => {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
      init?.method === 'POST' && url.endsWith('/publish')
        ? new Response(null, { status: 204 })
        : json(200, examinerResults()),
    )
    renderMarks()
    await userEvent.click(await screen.findByRole('button', { name: 'Publish marks' }))
    const dialog = screen.getByRole('dialog', {
      name: 'Publish marks to 3 students and their guardians?',
    })
    expect(sent('POST', '/publish')).toHaveLength(0)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Publish marks' }))
    await waitFor(() => expect(sent('POST', '/v1/me/exams/x1/publish')).toHaveLength(1))
  })
})

describe('My exams', () => {
  it('groups by the server’s own flags and each exam is a link', async () => {
    fetchMock.mockResolvedValue(
      json(200, [
        { ...examinerResults().exam, exam_id: 'x1' },
        { ...examinerResults().exam, exam_id: 'x2', title: 'Class test 2', published: true },
      ]),
    )
    renderScreen(<MyExams />)
    expect(await screen.findByRole('link', { name: /Class test 3/ })).toHaveAttribute(
      'href',
      '/my-exams/x1',
    )
    expect(screen.getByText('Marks to enter')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Published' })).toBeInTheDocument()
  })
})

describe('My pay', () => {
  it('shows each month with its year and the server’s own status word', async () => {
    fetchMock.mockResolvedValue(
      json(200, [
        {
          line_id: 'l1',
          staff_id: 'st1',
          staff_name: 'Nusrat',
          centre_name: 'Rahman Physics Care',
          period: '2026-10',
          basis: 'per_class',
          rate: '600.00',
          classes_held: 8,
          base: '4800.00',
          owed: '5300.00',
          paid: '0.00',
          remaining: '5300.00',
          status: 'approved',
          adjustments: [
            { adjustment_id: 'a1', kind: 'addition', amount: '500.00', label: 'Invigilation' },
          ],
          payments: [],
        },
      ]),
    )
    renderScreen(<MyPay />)
    expect(await screen.findByRole('heading', { name: 'Oct 2026' })).toBeInTheDocument()
    expect(screen.getByText('Approved')).toBeInTheDocument()
    expect(screen.getByText('8 classes × ৳600')).toBeInTheDocument()
    expect(screen.getByText('Invigilation')).toBeInTheDocument()
    // The staff name is not repeated on the teacher's own pay.
    expect(screen.queryByText(/Nusrat/)).toBeNull()
  })
})
