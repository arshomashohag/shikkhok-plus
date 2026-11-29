/**
 * Today, the batch list and the batch screen's tabs (redesign v2), on a
 * phone-width window, against a scripted API. Every figure asserted is
 * one the server sent; the screens only place it.
 */
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { json, renderScreen } from '../../test/render'
import { BatchDetail } from './BatchDetail'
import { Batches, CreateBatch } from './Batches'
import { Today } from './Today'

const fetchMock = vi.fn()

function api(routes: Record<string, unknown>) {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const u = new URL(url, 'http://x')
    const key = `${init?.method ?? 'GET'} ${u.pathname}`
    if (key in routes) {
      const v = routes[key]
      return typeof v === 'function' ? (v as (u: URL) => Response)(u) : json(200, v)
    }
    return json(404, {
      error: { code: 'NOT_FOUND', message_key: 'error.unexpected', retryable: false },
    })
  })
}

beforeEach(() => vi.stubGlobal('fetch', fetchMock))
afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

const cls = (patch: Record<string, unknown>) => ({
  session_id: 'c1',
  batch_id: 'b1',
  batch_name: 'Batch A',
  subject_name: 'Physics',
  start_time: '16:00',
  end_time: '17:30',
  status: 'scheduled',
  is_next: false,
  starts_in_minutes: null,
  topic: null,
  topic_logged: false,
  topic_version: 0,
  attendance_version: 0,
  exam_id: null,
  exam_title: null,
  ...patch,
})

const review = {
  submission_id: 'p1',
  batch_name: 'Batch A',
  children: [
    {
      claim_id: 'cl1',
      enrollment_id: 'e1',
      display_name: 'Tasnim',
      owed: '1200.00',
      period: '2026-10',
      approved_amount: null,
    },
  ],
  comparison: 'matches',
  difference: '0.00',
  owed_together: '1200.00',
  total_amount: '1200.00',
  method: { kind: 'mobile', provider: 'bKash' },
  paid_on: '2026-10-16',
  status: 'pending',
  submitted_at: new Date().toISOString(),
  transaction_id: 'TX1',
  from_account: null,
}

const today = (patch: Record<string, unknown> = {}) => ({
  date: '2026-11-29',
  has_batches: true,
  outstanding: { total: '48600.00', overdue: '31200.00', overdue_students: 18, batch_count: 4 },
  classes: [
    cls({
      session_id: 'c0',
      subject_name: 'Maths',
      batch_name: 'Batch B',
      start_time: '10:00',
      end_time: '11:30',
      status: 'held',
      topic: 'Quadratics',
      topic_logged: true,
    }),
    cls({ session_id: 'c1', is_next: true, starts_in_minutes: 35 }),
    cls({ session_id: 'c2', batch_name: 'Batch C', start_time: '18:00', status: 'cancelled' }),
  ],
  to_verify: [review],
  to_verify_count: 4,
  ...patch,
})

const dues = {
  summary: {
    total: '48600.00',
    late_total: '31200.00',
    count: 31,
    remindable: 0,
    groups: [
      { bucket: 'over_30', count: 7, share: 37, total: '18000.00' },
      { bucket: 'late', count: 11, share: 27, total: '13200.00' },
      { bucket: 'not_late', count: 13, share: 36, total: '17400.00' },
    ],
  },
  rows: [],
}

describe('Today', () => {
  it('lists the day in time order with one Take attendance, on the next class only', async () => {
    api({ 'GET /v1/me/today': today(), 'GET /v1/me/dues': dues })
    renderScreen(<Today />)
    const take = await screen.findAllByRole('link', { name: 'Take attendance' })
    expect(take).toHaveLength(1)
    expect(take[0]).toHaveAttribute('href', '/batches/b1/classes/c1')
    expect(screen.getByText('Next · in 35 min')).toBeInTheDocument()
    // The next class is not also a second link to the same place.
    expect(
      screen
        .getAllByRole('link')
        .filter((a) => a.getAttribute('href') === '/batches/b1/classes/c1'),
    ).toHaveLength(1)
    // A recorded class is its own link, and says it is recorded.
    expect(screen.getByRole('link', { name: /Maths · Batch B/ })).toHaveAttribute(
      'href',
      '/batches/b1/classes/c0',
    )
    expect(screen.getByText('Recorded')).toBeInTheDocument()
    // A cancelled class is not a link, and is said once as a banner.
    expect(screen.queryByRole('link', { name: /Physics · Batch C/ })).toBeNull()
    expect(screen.getByText('Physics · Batch C at 6:00 pm is cancelled today.')).toBeInTheDocument()
  })

  it('links each payment to verify, and always offers Review all', async () => {
    api({ 'GET /v1/me/today': today(), 'GET /v1/me/dues': dues })
    renderScreen(<Today />)
    expect(await screen.findByRole('link', { name: /Tasnim/ })).toHaveAttribute(
      'href',
      '/verify/p1',
    )
    expect(screen.getByRole('link', { name: 'Review all' })).toHaveAttribute('href', '/verify')
  })

  it('keeps Review all when nothing is waiting', async () => {
    api({ 'GET /v1/me/today': today({ to_verify: [], to_verify_count: 0 }) })
    renderScreen(<Today />)
    expect(await screen.findByRole('link', { name: 'Review all' })).toHaveAttribute(
      'href',
      '/verify',
    )
  })

  it('draws what is owed with a visible "not late yet" part, from the server’s shares', async () => {
    api({ 'GET /v1/me/today': today(), 'GET /v1/me/dues': dues })
    renderScreen(<Today />)
    const bar = await screen.findByRole('img', {
      name: '7 more than 30 days late, 11 up to 30 days late, 13 not yet late',
    })
    const parts = Array.from(bar.querySelectorAll('span'))
    expect(parts.map((p) => p.style.width)).toEqual(['37%', '27%', '36%'])
    expect(parts[2]?.style.background).toBe('var(--due-swatch)')
    expect(parts[1]?.style.background).toBe('var(--late-swatch)')
    expect(screen.getByText('Not late yet · 13 students')).toBeInTheDocument()
    expect(screen.getByText('৳17,400')).toBeInTheDocument()
    expect(screen.getByText('৳48,600')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See who owes' })).toHaveAttribute('href', '/dues')
  })

  it('still shows the total when the dues summary cannot be read', async () => {
    api({ 'GET /v1/me/today': today() })
    renderScreen(<Today />)
    expect(await screen.findByText('৳48,600')).toBeInTheDocument()
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('opens with a first-run checklist when there is no batch yet', async () => {
    api({
      'GET /v1/me/today': today({
        has_batches: false,
        classes: [],
        to_verify: [],
        to_verify_count: 0,
      }),
    })
    renderScreen(<Today />)
    const setup = await screen.findByRole('region', { name: 'Set up your teaching' })
    expect(within(setup).getByRole('link', { name: 'Create batch' })).toHaveAttribute(
      'href',
      '/batches/new',
    )
    expect(within(setup).getByRole('link', { name: 'Add payment methods' })).toHaveAttribute(
      'href',
      '/payment-methods',
    )
    expect(within(setup).getByText('Opens after you create a batch.')).toBeInTheDocument()
  })

  it('says what was saved when a class screen returns here', async () => {
    api({ 'GET /v1/me/today': today() })
    renderScreen(<Today />, {
      pathname: '/today',
      state: { flash: { text: 'Batch A attendance saved · 16 present · 2 absent', to: '/x' } },
    })
    expect(
      await screen.findByText('Batch A attendance saved · 16 present · 2 absent'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
  })
})

const batch = (id: string, name: string, patch: Record<string, unknown> = {}) => ({
  id,
  name,
  active: true,
  enrollment_count: 4,
  accepted_count: 3,
  default_fee: '1200.00',
  fee_due_day: 22,
  marksheet_visible: false,
  schedule: [
    { weekday: 6, start_time: '16:00', end_time: '17:30' },
    { weekday: 1, start_time: '16:00', end_time: '17:30' },
  ],
  subject_options: [],
  subjects: ['Physics'],
  teacher_display_name: null,
  ...patch,
})

describe('Batches', () => {
  it('shows each batch’s money signals as the server counts them', async () => {
    api({
      'GET /v1/batches': [batch('b1', 'Batch A'), batch('b2', 'Batch B')],
      'GET /v1/batches/b1/fees': {
        charged: '4800.00',
        collected: '2400.00',
        counts: { checking: 2, owed: 3, paid: 1 },
        period: '2026-11',
        seats: [],
      },
      'GET /v1/analytics/collections': (u: URL) =>
        json(200, {
          months: [],
          outstanding: u.searchParams.get('batch_id') === 'b1' ? '16800.00' : '48600.00',
          owing_students: u.searchParams.get('batch_id') === 'b2' ? 0 : 5,
        }),
    })
    renderScreen(<Batches />)
    const card = (await screen.findByText('Batch A')).closest('a') as HTMLElement
    expect(card).toHaveAttribute('href', '/batches/b1')
    expect(await within(card).findByText('2 to verify')).toBeInTheDocument()
    expect(within(card).getByText('3 owe · Nov 2026')).toBeInTheDocument()
    expect(within(card).getByText('৳16,800 owed')).toBeInTheDocument()
    expect(within(card).getByText(/Sun · Tue · 4:00 pm–5:30 pm/)).toBeInTheDocument()
    // A batch whose month could not be read shows no figure rather than a wrong one.
    const other = screen.getByText('Batch B').closest('a') as HTMLElement
    await waitFor(() => expect(within(other).queryByText(/owed/)).toBeNull())
    expect(await screen.findByText(/৳48,600 owed/)).toBeInTheDocument()
  })

  it('keeps ended batches apart', async () => {
    api({
      'GET /v1/batches': [batch('b1', 'Batch A'), batch('b2', 'Old batch', { active: false })],
    })
    renderScreen(<Batches />)
    expect(await screen.findByText('Batch A')).toBeInTheDocument()
    expect(screen.queryByText('Old batch')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Ended · 1' }))
    expect(screen.getByText('Old batch')).toBeInTheDocument()
  })
})

describe('Create batch', () => {
  function open() {
    renderScreen(
      <Routes>
        <Route path="/batches/new" element={<CreateBatch />} />
        <Route path="/batches" element={<p>batch list</p>} />
        <Route path="/batches/:batchId" element={<p>batch screen</p>} />
      </Routes>,
      '/batches/new',
    )
  }

  it('sends subject chips, the days with their times, the fee and the due day', async () => {
    api({ 'POST /v1/batches': batch('b9', 'Batch A') })
    open()
    await userEvent.type(screen.getByLabelText('Type a subject'), 'Physics,')
    expect(screen.getByRole('button', { name: 'Remove subject Physics' })).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Batch name (required)'), 'Batch A')
    expect(screen.getByText('Families will see: Physics · Batch A')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Sun' }))
    await userEvent.type(screen.getByLabelText('Monthly fee (optional)'), '1200')
    await userEvent.selectOptions(screen.getByLabelText('Due day'), '22')
    await userEvent.click(screen.getByRole('button', { name: 'Create batch' }))
    expect(await screen.findByText('batch screen')).toBeInTheDocument()
    const body = JSON.parse(
      fetchMock.mock.calls.find(([, i]) => (i as RequestInit)?.method === 'POST')?.[1]
        .body as string,
    ) as unknown
    expect(body).toEqual({
      name: 'Batch A',
      subjects: ['Physics'],
      schedule: [{ weekday: 6, start_time: '16:00', end_time: '17:30' }],
      default_fee: '1200.00',
      fee_due_day: 22,
    })
  })

  it('links each error to its field, and sends nothing', async () => {
    api({})
    open()
    await userEvent.type(screen.getByLabelText('Monthly fee (optional)'), 'abc')
    await userEvent.click(screen.getByRole('button', { name: 'Create batch' }))
    const name = screen.getByLabelText('Batch name (required)')
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(name).toHaveAccessibleDescription(/Give the batch a name/)
    expect(screen.getByLabelText('Monthly fee (optional)')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('(3)')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('asks before throwing away a half-filled batch', async () => {
    api({})
    open()
    await userEvent.type(screen.getByLabelText('Batch name (required)'), 'Batch A')
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    const dialog = await screen.findByRole('dialog', { name: 'Discard this batch?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Discard changes' }))
    expect(await screen.findByText('batch list')).toBeInTheDocument()
  })
})

describe('Batch screen tabs', () => {
  it('are a tablist of five, moved with the arrow keys, with Fees among them', async () => {
    api({ 'GET /v1/batches': [batch('b1', 'Batch A')] })
    renderScreen(
      <Routes>
        <Route path="/batches/:batchId" element={<BatchDetail />} />
      </Routes>,
      '/batches/b1',
    )
    const list = await screen.findByRole('tablist', { name: 'Batch sections' })
    const tabs = within(list).getAllByRole('tab')
    expect(tabs.map((t) => t.textContent)).toEqual([
      'Students',
      'Classes',
      'Fees',
      'Exams',
      'Notices',
    ])
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(tabs[0]).toHaveAttribute('tabindex', '0')
    expect(tabs[1]).toHaveAttribute('tabindex', '-1')
    const panel = screen.getByRole('tabpanel')
    expect(panel).toHaveAccessibleName('Students')
    tabs[0]?.focus()
    await userEvent.keyboard('{ArrowRight}{ArrowRight}')
    const fees = within(list).getByRole('tab', { name: 'Fees' })
    expect(fees).toHaveAttribute('aria-selected', 'true')
    expect(fees).toHaveFocus()
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName('Fees')
    expect(screen.getByRole('heading', { name: 'Batch A' })).toBeInTheDocument()
    expect(screen.getByText(/Sun · Tue · 4:00 pm–5:30 pm/)).toBeInTheDocument()
  })
})
