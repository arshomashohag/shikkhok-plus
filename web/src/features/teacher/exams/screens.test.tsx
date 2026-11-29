import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Route, Routes } from 'react-router'
import { json, renderScreen } from '../../../test/render'
import { CreateExam } from './ExamForm'
import { ExamResults } from './ExamResults'
import { ExamsTab } from './ExamsTab'
import { MarkEntry } from './MarkEntry'

const fetchMock = vi.fn()
beforeEach(() => vi.stubGlobal('fetch', fetchMock))
afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

const exam = (patch: Record<string, unknown> = {}) => ({
  exam_id: 'x1',
  title: 'Class test 2',
  subject_name: 'Chemistry',
  date: '2026-10-17',
  total_marks: 25,
  entered_count: 1,
  expected_count: 3,
  state: 'needs_marks',
  published: false,
  topics: [],
  ...patch,
})

const results = (patch: Record<string, unknown> = {}, examPatch: Record<string, unknown> = {}) => ({
  exam: exam(examPatch),
  writable: true,
  results: [
    { enrollment_id: 'e1', display_name: 'Shahriar', result_state: 'marked', marks: 22 },
    { enrollment_id: 'e2', display_name: 'Soumitra', result_state: 'not_entered', marks: null },
    { enrollment_id: 'e3', display_name: 'Nafisa', result_state: 'not_entered', marks: null },
    { enrollment_id: 'e4', display_name: 'Ritu', result_state: 'joined_after', marks: null },
  ],
  ...patch,
})

const calls = (suffix: string) =>
  fetchMock.mock.calls.filter(
    ([u, init]) => (u as string).endsWith(suffix) && init?.method === 'POST',
  )
const body = (call: unknown[]) => JSON.parse((call[1] as RequestInit).body as string) as unknown

const tab = { batchId: 'b1', batch: null, reloadBatch: () => undefined }

describe('ExamsTab', () => {
  it('groups exams and opens marked ones as results, the rest as mark entry', async () => {
    fetchMock.mockResolvedValue(
      json(200, [
        exam({ exam_id: 'n1', title: 'Weekly test 5' }),
        exam({ exam_id: 'u1', title: 'Monthly test', state: 'upcoming' }),
        exam({ exam_id: 'c1', title: 'Weekly test 4', state: 'complete', published: false }),
      ]),
    )
    renderScreen(<ExamsTab {...tab} />)
    expect(await screen.findByText('Needs marks')).toBeInTheDocument()
    expect(screen.getByText('Coming up')).toBeInTheDocument()
    expect(screen.getByText('Draft · not published')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Weekly test 5/ })).toHaveAttribute(
      'href',
      '/exams/n1/marks',
    )
    expect(screen.getByRole('link', { name: /Weekly test 4/ })).toHaveAttribute(
      'href',
      '/exams/c1/results',
    )
    expect(screen.getByRole('link', { name: /New exam/ })).toHaveAttribute(
      'href',
      '/batches/b1/exams/new',
    )
  })

  it('offers the first exam when there is none', async () => {
    fetchMock.mockResolvedValue(json(200, []))
    renderScreen(<ExamsTab {...tab} />)
    expect(await screen.findByText('No exams yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add an exam' })).toBeInTheDocument()
  })

  it('keeps a cancelled exam on the tab, flagged, opening its results', async () => {
    fetchMock.mockResolvedValue(
      json(200, [
        exam({ exam_id: 'n1', title: 'Weekly test 5' }),
        exam({ exam_id: 'k1', title: 'Hartal test', cancelled: true }),
      ]),
    )
    renderScreen(<ExamsTab {...tab} />)
    const link = await screen.findByRole('link', { name: /Hartal test/ })
    expect(link).toHaveAttribute('href', '/exams/k1/results')
    expect(within(link).getByText('Cancelled')).toBeInTheDocument()
    expect(within(link).queryByText('Enter marks')).toBeNull()
    // Its own group, not "Needs marks", whatever its marking state.
    const needs = screen.getByText('Needs marks').closest('section')
    expect(needs && within(needs).queryByText('Hartal test')).toBeNull()
  })
})

describe('CreateExam', () => {
  const batch = {
    id: 'b1',
    name: 'Chemistry · Batch C',
    subject_options: [{ id: 's1', name: 'Chemistry' }],
  }

  it('creates with the only subject chosen, then returns to the Exams tab', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'POST' ? json(201, { exam_id: 'x9' }) : json(200, [batch]),
    )
    renderScreen(
      <Routes>
        <Route path="/batches/:batchId/exams/new" element={<CreateExam />} />
        <Route path="/batches/:batchId" element={<p>batch screen</p>} />
      </Routes>,
      '/batches/b1/exams/new',
    )
    await userEvent.type(await screen.findByLabelText('Exam title'), 'Class test 2')
    await userEvent.type(screen.getByLabelText('Total marks'), '25')
    await userEvent.type(screen.getByLabelText('Topics (one per line)'), 'Acids{enter}Bases')
    await userEvent.click(screen.getByRole('button', { name: 'Create exam' }))
    expect(await screen.findByText('batch screen')).toBeInTheDocument()
    const call = calls('/v1/batches/b1/exams')[0]!
    expect(body(call)).toMatchObject({
      title: 'Class test 2',
      total_marks: 25,
      batch_subject_id: 's1',
      topics: ['Acids', 'Bases'],
    })
  })

  it('refuses a missing title and a zero total without calling the server', async () => {
    fetchMock.mockResolvedValue(json(200, [batch]))
    renderScreen(
      <Routes>
        <Route path="/batches/:batchId/exams/new" element={<CreateExam />} />
      </Routes>,
      '/batches/b1/exams/new',
    )
    await userEvent.type(await screen.findByLabelText('Total marks'), '0')
    await userEvent.click(screen.getByRole('button', { name: 'Create exam' }))
    expect(screen.getByText('An exam must be out of at least one mark.')).toBeInTheDocument()
    expect(calls('/exams')).toHaveLength(0)
  })
})

function renderEntry(path = '/exams/x1/marks') {
  return renderScreen(
    <Routes>
      <Route path="/exams/:examId/marks" element={<MarkEntry />} />
    </Routes>,
    path,
  )
}

describe('MarkEntry', () => {
  it('starts at the first student without a result, saves on Enter and moves on', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'POST' ? new Response(null, { status: 204 }) : json(200, results()),
    )
    renderEntry()
    const soumitra = await screen.findByLabelText('Soumitra')
    await waitFor(() => expect(soumitra).toHaveFocus())
    // The student who joined after the exam has no box.
    expect(screen.queryByLabelText('Ritu')).toBeNull()
    expect(screen.getByText('This student joined after the exam.')).toBeInTheDocument()

    await userEvent.type(soumitra, '১৯.৫{Enter}')
    await waitFor(() => expect(calls('/v1/exams/x1/marks')).toHaveLength(1))
    expect(body(calls('/v1/exams/x1/marks')[0]!)).toEqual({
      enrollment_id: 'e2',
      result_state: 'marked',
      marks: 19.5,
    })
    await waitFor(() => expect(screen.getByLabelText('Nafisa')).toHaveFocus())
  })

  it('keeps a refused mark in its box with the server’s message', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'POST'
        ? json(422, {
            error: { code: 'VALIDATION', message_key: 'marks.out_of_range', retryable: false },
          })
        : json(200, results()),
    )
    renderEntry()
    const box = await screen.findByLabelText('Soumitra')
    await userEvent.type(box, '27{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('outside the exam')
    expect(box).toHaveValue('27')
    expect(box).toHaveAttribute('aria-invalid', 'true')
  })

  it('marks Absent from the row without also saving what was typed', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'POST' ? new Response(null, { status: 204 }) : json(200, results()),
    )
    renderEntry()
    const box = await screen.findByLabelText('Soumitra')
    await userEvent.type(box, '5')
    await userEvent.click(screen.getByRole('button', { name: 'Absent: Soumitra' }))
    await waitFor(() => expect(calls('/marks').length).toBeGreaterThan(0))
    const sent = calls('/marks').map(body)
    expect(sent).toEqual([{ enrollment_id: 'e2', result_state: 'absent', marks: null }])
  })

  it('offers Publish only when the server counts nobody left, and publishes', async () => {
    let published = false
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST' && url.endsWith('/publish')) {
        published = true
        return new Response(null, { status: 204 })
      }
      return json(200, results({}, { entered_count: 3, expected_count: 3, published }))
    })
    renderEntry()
    await userEvent.click(await screen.findByRole('button', { name: 'Publish marks' }))
    // Publishing notifies every family, so it asks first and says who.
    const dialog = screen.getByRole('dialog', {
      name: 'Publish marks to 3 students and their guardians?',
    })
    expect(calls('/v1/exams/x1/publish')).toHaveLength(0)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Publish marks' }))
    expect(await screen.findByText(/Published to students and guardians/)).toBeInTheDocument()
    expect(calls('/v1/exams/x1/publish')).toHaveLength(1)
  })

  it('says how many are left instead of offering Publish', async () => {
    fetchMock.mockResolvedValue(json(200, results()))
    renderEntry()
    const why = await screen.findByText('2 still to enter before publishing')
    // Disabled, saying why.
    const publish = screen.getByRole('button', { name: 'Publish marks' })
    expect(publish).toBeDisabled()
    expect(publish).toHaveAttribute('aria-describedby', why.id)
  })

  it('shows a read-only exam without boxes when the server says so', async () => {
    fetchMock.mockResolvedValue(json(200, results({ writable: false })))
    renderEntry()
    expect(await screen.findByText('Marks cannot be changed for this exam.')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Absent' })).toBeNull()
  })
})

describe('ExamResults', () => {
  it('shows each result and its history, and links each correction', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith('/history')
        ? json(200, [
            {
              mark_id: 'm1',
              result_state: 'marked',
              marks: 20,
              recorded_at: new Date().toISOString(),
              superseded: true,
            },
            {
              mark_id: 'm2',
              result_state: 'marked',
              marks: 22,
              recorded_at: new Date().toISOString(),
              superseded: false,
            },
          ])
        : json(
            200,
            results(
              {},
              { state: 'complete', published: true, entered_count: 3, expected_count: 3 },
            ),
          ),
    )
    renderScreen(
      <Routes>
        <Route path="/exams/:examId/results" element={<ExamResults />} />
      </Routes>,
      '/exams/x1/results',
    )
    expect(await screen.findByText(/Published to students and guardians/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Correct · Soumitra' })).toHaveAttribute(
      'aria-haspopup',
      'dialog',
    )
    await userEvent.click(screen.getByRole('button', { name: 'History · Shahriar' }))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText(/Replaced/)).toBeInTheDocument()
    expect(within(dialog).getByText(/Current/)).toBeInTheDocument()
  })
})

describe('Cancel exam', () => {
  function renderResults() {
    renderScreen(
      <Routes>
        <Route path="/exams/:examId/results" element={<ExamResults />} />
      </Routes>,
      '/exams/x1/results',
    )
  }

  it('asks first, then cancels with the reason and shows the exam as cancelled', async () => {
    let cancelled = false
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST' && url.endsWith('/cancel')) {
        cancelled = true
        return json(200, { ...exam(), cancelled: true })
      }
      return json(200, results(cancelled ? { writable: false } : {}, { cancelled }))
    })
    renderResults()
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel exam' }))

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Cancel Class test 2?')).toBeInTheDocument()
    expect(
      within(dialog).getByText(/Every student and guardian in the batch will be told/),
    ).toBeInTheDocument()
    expect(calls('/v1/exams/x1/cancel')).toHaveLength(0)

    await userEvent.type(within(dialog).getByLabelText('Reason (optional)'), ' Hartal ')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel exam' }))

    expect(
      await screen.findByText('This exam was cancelled. Nothing more can be entered for it.'),
    ).toBeInTheDocument()
    expect(body(calls('/v1/exams/x1/cancel')[0]!)).toEqual({ reason: 'Hartal' })
    expect(screen.queryByRole('button', { name: 'Cancel exam' })).toBeNull()
  })

  it('keeping the exam sends nothing', async () => {
    fetchMock.mockResolvedValue(json(200, results()))
    renderResults()
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel exam' }))
    await userEvent.click(screen.getByRole('button', { name: 'Keep exam' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(calls('/v1/exams/x1/cancel')).toHaveLength(0)
  })

  it('is not offered once results are published', async () => {
    fetchMock.mockResolvedValue(json(200, results({}, { state: 'complete', published: true })))
    renderResults()
    expect(await screen.findByText(/Published to students and guardians/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel exam' })).toBeNull()
  })

  it('shows the server’s refusal in words', async () => {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
      init?.method === 'POST' && url.endsWith('/cancel')
        ? json(409, {
            error: {
              code: 'EXAM_PUBLISHED',
              message_key: 'marks.exam.published',
              retryable: false,
            },
          })
        : json(200, results()),
    )
    renderResults()
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel exam' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel exam' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Its results are already published, so this exam cannot be cancelled.',
    )
  })

  it('names the verb in red and keeps typed reason from a stray Escape', async () => {
    fetchMock.mockResolvedValue(json(200, results()))
    renderResults()
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel exam' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Cancel exam' })).toHaveClass(
      'btn-destructive',
    )
    await userEvent.type(within(dialog).getByLabelText('Reason (optional)'), 'Hartal')
    await userEvent.keyboard('{Escape}')
    // A dirty sheet asks before throwing the reason away.
    expect(
      await screen.findByRole('dialog', { name: 'Discard what you typed?' }),
    ).toBeInTheDocument()
    expect(calls('/v1/exams/x1/cancel')).toHaveLength(0)
  })
})

// ------------------------------------------------- redesign v2 [marks]

describe('Mark entry (v2)', () => {
  it('labels every box with its student, and counts entered against markable', async () => {
    fetchMock.mockResolvedValue(json(200, results()))
    renderEntry()
    const names = ['Shahriar', 'Soumitra', 'Nafisa']
    for (const name of names) {
      expect(
        await screen.findByRole('textbox', { name: `Mark for ${name}, out of 25` }),
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: `Absent: ${name}` })).toHaveAttribute(
        'aria-pressed',
        'false',
      )
    }
    // Ritu joined after the exam: she is not markable and not counted.
    expect(screen.getByText('1 of 3 entered')).toBeInTheDocument()
  })

  it('says all marks are saved once a write lands, with no Save draft button', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'POST' ? new Response(null, { status: 204 }) : json(200, results()),
    )
    renderEntry()
    const box = await screen.findByRole('textbox', { name: 'Mark for Soumitra, out of 25' })
    await userEvent.type(box, '19{Enter}')
    expect(await screen.findByText(/All marks saved/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Save/ })).toBeNull()
  })

  it('a mark lost to the network keeps its value and offers Retry on that row', async () => {
    let fail = true
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        if (fail) {
          fail = false
          throw new TypeError('Failed to fetch')
        }
        return new Response(null, { status: 204 })
      }
      return json(200, results())
    })
    renderEntry()
    const box = await screen.findByRole('textbox', { name: 'Mark for Soumitra, out of 25' })
    await userEvent.type(box, '15{Enter}')
    const error = await screen.findByRole('alert')
    expect(error).toHaveTextContent('Not saved: no connection.')
    expect(box).toHaveValue('15')
    expect(box).toHaveAttribute('aria-describedby', error.id)
    expect(screen.getByText('1 not saved · retry before publishing')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Retry: Soumitra' }))
    await waitFor(() => expect(calls('/v1/exams/x1/marks')).toHaveLength(2))
    expect(body(calls('/v1/exams/x1/marks')[1]!)).toEqual(body(calls('/v1/exams/x1/marks')[0]!))
  })

  it('Keep editing in the publish confirmation sends nothing', async () => {
    fetchMock.mockResolvedValue(json(200, results({}, { entered_count: 3, expected_count: 3 })))
    renderEntry()
    await userEvent.click(await screen.findByRole('button', { name: 'Publish marks' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Marked')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(calls('/publish')).toHaveLength(0)
  })

  it('puts Edit and Cancel behind one Exam actions button on a phone', async () => {
    fetchMock.mockResolvedValue(json(200, results()))
    renderEntry()
    await userEvent.click(await screen.findByRole('button', { name: 'Exam actions' }))
    const menu = screen.getByRole('dialog', { name: 'Exam actions' })
    expect(within(menu).getByRole('button', { name: 'Cancel exam' })).toBeInTheDocument()
    await userEvent.click(within(menu).getByRole('button', { name: 'Edit exam' }))
    const edit = screen.getByRole('dialog', { name: 'Edit exam' })
    await userEvent.type(within(edit).getByLabelText('Exam title'), ' (rescheduled)')
    await userEvent.keyboard('{Escape}')
    expect(
      await screen.findByRole('dialog', { name: 'Discard what you typed?' }),
    ).toBeInTheDocument()
  })
})

describe('Results — correcting one mark (v2)', () => {
  it('opens a sheet for that student and sends only on Save correction', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'POST'
        ? new Response(null, { status: 204 })
        : json(200, results({}, { state: 'complete', published: true })),
    )
    renderScreen(
      <Routes>
        <Route path="/exams/:examId/results" element={<ExamResults />} />
      </Routes>,
      '/exams/x1/results',
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Correct · Shahriar' }))
    const dialog = screen.getByRole('dialog', { name: "Correct Shahriar's mark" })
    expect(dialog).toHaveTextContent('Recorded now: 22 /25')
    const save = within(dialog).getByRole('button', { name: 'Save correction' })
    expect(save).toBeDisabled()
    await userEvent.type(within(dialog).getByLabelText('New mark'), '23')
    expect(calls('/marks')).toHaveLength(0)
    await userEvent.click(save)
    await waitFor(() => expect(calls('/v1/exams/x1/marks')).toHaveLength(1))
    expect(body(calls('/v1/exams/x1/marks')[0]!)).toEqual({
      enrollment_id: 'e1',
      result_state: 'marked',
      marks: 23,
    })
  })
})

describe('New exam — leaving (v2)', () => {
  it('asks before throwing away a typed exam', async () => {
    fetchMock.mockResolvedValue(
      json(200, [{ id: 'b1', name: 'Chemistry · Batch C', subject_options: [] }]),
    )
    renderScreen(
      <Routes>
        <Route path="/batches/:batchId/exams/new" element={<CreateExam />} />
        <Route path="/batches/:batchId" element={<p>batch screen</p>} />
      </Routes>,
      '/batches/b1/exams/new',
    )
    await userEvent.type(await screen.findByLabelText('Exam title'), 'Class test 3')
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(await screen.findByRole('dialog', { name: 'Discard this exam?' })).toBeInTheDocument()
    expect(screen.queryByText('batch screen')).toBeNull()
    // The topic limits are said before they are broken.
    expect(screen.getByLabelText('Topics (one per line)')).toHaveAccessibleDescription(
      'Up to 20 topics, each up to 120 characters.',
    )
  })
})
