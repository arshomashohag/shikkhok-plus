/**
 * S1 · My batches [v2]: Pay only for what the server lists as payable,
 * opening that seat's pay flow; and an empty home with a next step.
 */
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearTokens } from '../../api/tokens'
import { json } from '../../test/render'
import { mockSignedIn, renderRoutes } from '../../test/signedIn'
import { MyBatches } from './MyBatches'

afterEach(() => {
  vi.unstubAllGlobals()
  clearTokens()
})

const seat = (id: string, name: string, fee: Record<string, unknown> | null) => ({
  enrollment_id: id,
  batch_name: name,
  teacher_display_name: 'Mahfuz',
  is_next: false,
  subjects: [],
  schedule: [
    { weekday: 6, start_time: '16:00', end_time: '17:30' },
    { weekday: 1, start_time: '16:00', end_time: '17:30' },
  ],
  current_fee: fee,
})

function show(seats: unknown[], payable: unknown[] = []) {
  mockSignedIn(
    (_method, url) => {
      if (url.endsWith('/v1/me/enrollments')) return json(200, seats)
      if (url.endsWith('/v1/me/payables')) return json(200, { payable, waiting: [] })
      return undefined
    },
    'student',
    () => ({ self_name: 'তাসনিম জাহান', phone: '+8801954118230' }),
  )
  renderRoutes([{ path: '/my-batches', element: <MyBatches /> }], '/my-batches')
}

describe('MyBatches', () => {
  it('offers Pay for the payable seat only, opening that seat, with its schedule', async () => {
    show(
      [
        seat('e1', 'Physics A', {
          period: '2026-10',
          status: 'unpaid',
          outstanding: '1200.00',
          due_date: '2026-10-10',
          verifying: false,
        }),
        seat('e2', 'Chemistry C', {
          period: '2026-11',
          status: 'unpaid',
          outstanding: '1500.00',
          due_date: '2026-11-10',
          verifying: true,
        }),
      ],
      [
        {
          enrollment_id: 'e1',
          batch_name: 'Physics A',
          period: '2026-10',
          amount_due: '1200.00',
          total_due: '1200.00',
          later_periods: 0,
          days_late: 20,
          due_date: '2026-10-10',
        },
      ],
    )
    expect(await screen.findByRole('heading', { name: 'Fees due' })).toBeInTheDocument()
    const pays = screen.getAllByRole('link', { name: /^Pay ৳/ })
    expect(pays).toHaveLength(1)
    expect(pays[0]).toHaveAttribute('href', '/my/e1/pay')
    expect(pays[0]).toHaveAccessibleName('Pay ৳1,200')
    expect(screen.getByText(/waiting for your teacher to check/)).toBeInTheDocument()
    expect(screen.getAllByText(/Sun, Tue · 4:00/).length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'See fees' })).toHaveAttribute('href', '/fees')
    expect(screen.queryByRole('link', { name: 'Send money' })).toBeNull()
  })

  it('says nothing is due when the server lists nothing payable', async () => {
    show([seat('e1', 'Physics A', null)])
    expect(await screen.findByRole('heading', { name: 'Nothing due now' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^Pay ৳/ })).toBeNull()
  })

  it('an empty home gives the number to copy and a way to invitations', async () => {
    show([])
    expect(await screen.findByText("You're not in a batch yet")).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Copy number 01954-118230' }))
    // No clipboard here: the failure is said, not swallowed.
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't copy")
    expect(screen.getByRole('link', { name: 'Check invitations' })).toHaveAttribute(
      'href',
      '/invitations',
    )
  })
})
