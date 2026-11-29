import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { json, renderScreen } from '../../test/render'
import { Verify } from './Verify'

const review = {
  submission_id: 's1',
  batch_name: 'Physics · Batch A',
  children: [
    {
      claim_id: 'c1',
      enrollment_id: 'e1',
      display_name: 'Rafsan',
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
  transaction_id: 'BJK400Q1IL',
  from_account: null,
}

const fetchMock = vi.fn()
beforeEach(() => vi.stubGlobal('fetch', fetchMock))
afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

const href = (el: HTMLElement) => el.getAttribute('href')

const card = (name: RegExp) => screen.findByRole('article', { name })

it('approves as reported with the server’s own amount string, in one tap, and names the result', async () => {
  fetchMock.mockImplementation(async (url: string) =>
    url.endsWith('/approval')
      ? json(200, { ...review, status: 'approved' })
      : json(200, { pending: [review], decided_recently: [] }),
  )
  renderScreen(<Verify />)
  const c = await card(/^Rafsan/)
  expect(within(c).getByText('Matches Oct 2026 fee')).toBeInTheDocument()
  // The amount is in the button.
  await userEvent.click(within(c).getByRole('button', { name: 'Approve ৳1,200' }))
  await waitFor(() =>
    expect(
      fetchMock.mock.calls.some(([u]) => (u as string).endsWith('/v1/payments/s1/approval')),
    ).toBe(true),
  )
  const call = fetchMock.mock.calls.find(([u]) => (u as string).endsWith('/approval'))!
  expect(JSON.parse(call[1].body as string)).toEqual({
    received_amount: '1200.00',
    note: null,
    correcting: false,
  })
  expect(await screen.findByText('Approved ৳1,200 for Rafsan · Oct 2026')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Change decision…' })).toBeInTheDocument()
})

it('holds the approve button back when a refresh failed, and says why', async () => {
  fetchMock.mockResolvedValueOnce(json(200, { pending: [review], decided_recently: [] }))
  renderScreen(<Verify />)
  const c = await card(/^Rafsan/)
  expect(within(c).getByRole('button', { name: 'Approve ৳1,200' })).toBeEnabled()

  fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
  await act(async () => {
    window.dispatchEvent(new Event('online'))
  })
  await waitFor(() =>
    expect(within(c).getByRole('button', { name: 'Approve ৳1,200' })).toBeDisabled(),
  )
  expect(within(c).getByRole('button', { name: 'Approve ৳1,200' })).toHaveAccessibleDescription(
    'Needs a fresh connection to approve or reject.',
  )
  expect(
    screen.getByText('Approve and Reject come back when the list refreshes.'),
  ).toBeInTheDocument()
  // The card itself stays: the teacher can still read what was loaded.
  expect(within(c).getByText('BJK400Q1IL')).toBeInTheDocument()
})

it('sends Review to the payment', async () => {
  fetchMock.mockResolvedValue(json(200, { pending: [review], decided_recently: [] }))
  renderScreen(<Verify />)
  const c = await card(/^Rafsan/)
  expect(href(within(c).getByRole('link', { name: 'Review' }))).toBe('/verify/s1')
})

it('never one-tap approves a short payment: its primary opens the approve-part sheet', async () => {
  const short = {
    ...review,
    comparison: 'short',
    total_amount: '800.00',
    difference: '400.00',
    owed_together: '1200.00',
  }
  fetchMock.mockResolvedValue(json(200, { pending: [short], decided_recently: [] }))
  renderScreen(<Verify />)
  const c = await card(/^Rafsan, ৳800, ৳400 short of ৳1,200/)
  expect(within(c).queryByRole('button', { name: /Approve/ })).toBeNull()
  expect(href(within(c).getByRole('link', { name: 'Approve part ৳800…' }))).toBe(
    '/verify/s1?act=approve',
  )
})

it('sends an overpayment to the approval sheet', async () => {
  const over = { ...review, comparison: 'over', total_amount: '1500.00', difference: '300.00' }
  fetchMock.mockResolvedValue(json(200, { pending: [over], decided_recently: [] }))
  renderScreen(<Verify />)
  const c = await card(/^Rafsan/)
  expect(within(c).queryByRole('button', { name: /Approve/ })).toBeNull()
  expect(href(within(c).getByRole('link', { name: 'Approve ৳1,500…' }))).toBe(
    '/verify/s1?act=approve',
  )
})

it('turns a reused transaction ID into a review, never a one-tap approval', async () => {
  const dup = {
    ...review,
    duplicate_of: {
      submission_id: 's0',
      display_name: 'Sakib',
      amount: '1500.00',
      status: 'approved',
      decided_at: '2026-10-12T05:00:00Z',
    },
  }
  fetchMock.mockResolvedValue(json(200, { pending: [dup], decided_recently: [] }))
  renderScreen(<Verify />)
  const c = await card(/^Rafsan, ৳1,200, TrxID used before/)
  expect(within(c).getByText('TrxID used before · 12 Oct')).toBeInTheDocument()
  expect(within(c).queryByRole('button', { name: /Approve/ })).toBeNull()
  expect(href(within(c).getByRole('link', { name: 'Review payment' }))).toBe('/verify/s1')
})

it('links a payment decided today back to its detail, and to changing it', async () => {
  fetchMock.mockResolvedValue(
    json(200, {
      pending: [],
      decided_recently: [
        {
          submission_id: 's9',
          display_name: 'Tasnim',
          batch_name: 'Math',
          amount: '800.00',
          status: 'approved',
          decided_at: new Date().toISOString(),
        },
      ],
    }),
  )
  renderScreen(<Verify />)
  expect(href(await screen.findByRole('link', { name: /Tasnim/ }))).toBe('/verify/s9')
  expect(href(screen.getByRole('link', { name: 'Change decision…' }))).toBe('/verify/s9?act=change')
  expect(screen.getByText('All caught up')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Decided today (1)' })).toHaveAttribute(
    'aria-expanded',
    'true',
  )
})
