/** Dues, redesign v2: every row opens its seat, and reminders say where they arrive. */
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { json, renderScreen } from '../../test/render'
import { Dues, monthRange } from './Dues'
import { readSeatNames } from './paths'

const fetchMock = vi.fn()
beforeEach(() => vi.stubGlobal('fetch', fetchMock))
afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

function wideWindow(wide: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: wide,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
}

const row = (id: string, name: string, patch: Record<string, unknown> = {}) => ({
  enrollment_id: id,
  display_name: name,
  batch_id: 'b1',
  batch_name: 'Math B',
  bucket: 'over_30',
  days_late: 68,
  outstanding: '3000.00',
  oldest_unpaid_period: '2026-09',
  latest_unpaid_period: '2026-11',
  remindable: true,
  last_reminded_at: null,
  ...patch,
})

const dues = {
  summary: {
    count: 3,
    remindable: 2,
    total: '5400.00',
    late_total: '4200.00',
    groups: [
      { bucket: 'over_30', count: 2, share: 78, total: '4200.00' },
      { bucket: 'not_late', count: 1, share: 22, total: '1200.00' },
    ],
  },
  rows: [
    row('e1', 'Farhan'),
    row('e2', 'Nafisa', {
      batch_id: 'b2',
      batch_name: 'English D',
      outstanding: '1200.00',
      oldest_unpaid_period: '2025-12',
      latest_unpaid_period: '2026-01',
    }),
    row('e3', 'Imran', {
      bucket: 'not_late',
      days_late: null,
      outstanding: '1200.00',
      oldest_unpaid_period: '2026-11',
      latest_unpaid_period: '2026-11',
      remindable: false,
    }),
  ],
}

/** Stands in for the seat screen: shows only the names it was handed. */
function Seat() {
  const { name, batch } = readSeatNames(useLocation().state)
  return <p>{`seat of ${name} · ${batch}`}</p>
}

function show() {
  renderScreen(
    <Routes>
      <Route path="/dues" element={<Dues />} />
      <Route path="/seats/:enrollmentId/fees" element={<Seat />} />
    </Routes>,
    '/dues',
  )
}

it('opens the seat from every row, each row naming its batch in one meta line', async () => {
  wideWindow(false)
  fetchMock.mockResolvedValue(json(200, dues))
  show()
  const farhan = await screen.findByRole('link', { name: /Farhan/ })
  expect(farhan).toHaveAttribute('href', '/seats/e1/fees')
  expect(farhan).toHaveTextContent('Math B')
  // The months owed are on the seat and in the wide table, not the phone row (declutter).
  expect(farhan).not.toHaveTextContent(/Nov 2026/)
  expect(screen.getByRole('link', { name: /Imran/ })).toHaveAttribute('href', '/seats/e3/fees')
  await userEvent.click(farhan)
  expect(await screen.findByText('seat of Farhan · Math B')).toBeInTheDocument()
})

it('labels a group with the server’s count and total, and says so once filtered', async () => {
  wideWindow(false)
  fetchMock.mockResolvedValue(json(200, dues))
  show()
  expect(await screen.findByText('2 students · ৳4,200 in total')).toBeInTheDocument()
  expect(screen.queryByText(/Group totals are for everyone/)).toBeNull()
  await userEvent.selectOptions(screen.getByLabelText('Batch'), 'b1')
  expect(screen.queryByRole('link', { name: /Nafisa/ })).toBeNull()
  // The total stays the server's for the whole group.
  expect(screen.getByText('2 students · ৳4,200 in total')).toBeInTheDocument()
  expect(screen.getByText(/Group totals are for everyone in the group/)).toBeInTheDocument()
})

it('says a reminder arrives in the app and never by SMS, before and after asking', async () => {
  wideWindow(false)
  fetchMock.mockResolvedValue(json(200, dues))
  show()
  // Before asking, it is one tap away behind the info icon (declutter).
  const info = await screen.findByRole('button', { name: 'About reminders' })
  expect(screen.queryByText(/Never by SMS/)).toBeNull()
  await userEvent.click(info)
  expect(
    screen.getByText('Reminders appear in the app, with what they owe. Never by SMS.'),
  ).toBeInTheDocument()
  // Reminders stay bulk: no row carries one.
  expect(screen.getAllByRole('button', { name: /Remind/ })).toHaveLength(1)
  await userEvent.click(screen.getByRole('button', { name: 'Remind 2 late students' }))
  const dialog = await screen.findByRole('dialog', { name: 'Remind 2 students?' })
  expect(within(dialog).getByText(/Never an SMS/)).toBeInTheDocument()
  expect(within(dialog).getByText('30+ days late · 2')).toBeInTheDocument()
  await userEvent.click(within(dialog).getByRole('button', { name: 'Not now' }))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('records a payment from a row on a wide window, starting at the server’s figure', async () => {
  wideWindow(true)
  fetchMock.mockResolvedValue(json(200, dues))
  show()
  expect(await screen.findByRole('link', { name: 'Farhan' })).toHaveAttribute(
    'href',
    '/seats/e1/fees',
  )
  await userEvent.click(screen.getByRole('button', { name: 'Record payment for Farhan' }))
  const sheet = await screen.findByRole('dialog')
  expect(within(sheet).getByLabelText('Amount you received')).toHaveValue('3000')
})

it('points to this month when nobody owes', async () => {
  wideWindow(false)
  fetchMock.mockResolvedValue(
    json(200, {
      summary: { count: 0, remindable: 0, total: '0.00', late_total: '0.00', groups: [] },
      rows: [],
    }),
  )
  show()
  expect(await screen.findByRole('heading', { name: 'Everyone is paid up' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: "See this month's collections" })).toHaveAttribute(
    'href',
    '/collections',
  )
})

it('names the months owed with their year, across a year boundary too', () => {
  const row = (oldestPeriod: string | null, latestPeriod: string | null) =>
    ({ oldestPeriod, latestPeriod }) as Parameters<typeof monthRange>[0]
  expect(monthRange(row('2026-09', '2026-11'), 'en')).toMatch(/^Sept?–Nov 2026$/)
  expect(monthRange(row('2025-12', '2026-01'), 'en')).toBe('Dec 2025–Jan 2026')
  expect(monthRange(row('2026-11', '2026-11'), 'en')).toBe('Nov 2026')
  expect(monthRange(row(null, null), 'en')).toBeNull()
})
