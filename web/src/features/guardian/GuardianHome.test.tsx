/**
 * G1 · Children [v2]: the title, the child switcher as a radio group with
 * no whole-page live region, and Pay opening the pay flow for that seat.
 */
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearTokens } from '../../api/tokens'
import { json } from '../../test/render'
import { mockSignedIn, renderRoutes } from '../../test/signedIn'
import { GuardianHome } from './GuardianHome'

afterEach(() => {
  vi.unstubAllGlobals()
  clearTokens()
})

const payable = (seat: string, batch: string, due: string, total: string, late: number | null) => ({
  enrollment_id: seat,
  batch_name: batch,
  period: '2026-10',
  amount_due: due,
  total_due: total,
  later_periods: due === total ? 0 : 1,
  days_late: late,
  due_date: '2026-10-10',
})

const home = {
  children: [
    {
      key: 'k1',
      display_name: 'ফারহান ইসলাম',
      batch_count: 1,
      batches: [
        {
          enrollment_id: 'f1',
          batch_name: 'গণিত B',
          teacher_display_name: 'Mahfuz',
          next_session: { date: '2026-12-02', start_time: '10:00', moved: false },
        },
      ],
      next_payment: payable('f1', 'গণিত B', '600.00', '3000.00', 68),
      waiting: [],
      latest_results: [],
    },
    {
      key: 'k2',
      display_name: 'নাফিসা ইসলাম',
      batch_count: 1,
      batches: [{ enrollment_id: 'n1', batch_name: 'ইংরেজি D', teacher_display_name: 'Mahfuz' }],
      next_payment: null,
      waiting: [{ amount: '1500.00', batch_name: 'ইংরেজি D', channel: 'bKash', period: '2026-11' }],
      latest_results: [],
    },
  ],
}

function show(body: typeof home = home) {
  mockSignedIn(
    (_method, url) => {
      if (url.endsWith('/v1/guardian/home')) return json(200, body)
      if (url.includes('/v1/me/hub/reviews')) return json(200, { batches: [] })
      return undefined
    },
    'guardian',
    () => ({ self_name: 'রেহানা ইসলাম' }),
  )
  renderRoutes([{ path: '/children', element: <GuardianHome /> }], '/children')
}

describe('GuardianHome', () => {
  it('is titled Children, with the bell and a radio group of children', async () => {
    show()
    expect(await screen.findByRole('heading', { level: 1, name: 'Children' })).toBeVisible()
    expect(screen.getByRole('link', { name: /^Notifications/ })).toHaveAttribute('href', '/inbox')
    const group = await screen.findByRole('group', { name: 'Showing' })
    const radios = within(group).getAllByRole('radio')
    expect(radios.map((r) => r.getAttribute('value'))).toEqual(['k1', 'k2'])
    expect(within(group).getByRole('radio', { name: /ফারহান/ })).toBeChecked()
    expect(document.querySelector('[aria-live]')).toBeNull()
  })

  it('opens the pay flow for that seat directly, for the server’s figure', async () => {
    show()
    const pay = await screen.findByRole('link', { name: 'Pay ৳3,000' })
    expect(pay).toHaveAttribute('href', '/child/f1/pay')
    expect(screen.getByText('68 days late')).toBeInTheDocument()
    expect(screen.getByText(/Mahfuz · next: /)).toBeInTheDocument()
  })

  it('says nothing is due only when nothing is payable and nothing is being checked', async () => {
    show({ ...home, children: home.children.map((c) => ({ ...c, waiting: [] })) })
    await userEvent.click(await screen.findByRole('radio', { name: /নাফিসা/ }))
    expect(screen.getByRole('heading', { name: 'Nothing due now' })).toBeInTheDocument()
  })

  it('switching child shows that child’s fees, and a waiting payment opens Fees', async () => {
    show()
    await userEvent.click(await screen.findByRole('radio', { name: /নাফিসা/ }))
    // Her payment is being checked, so there is nothing to pay — and
    // "Nothing due now" would contradict the waiting payment below it.
    expect(
      screen.getByRole('heading', { name: 'Nothing to pay until the teacher checks' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Nothing due now' })).toBeNull()
    expect(screen.queryByRole('link', { name: /^Pay ৳/ })).toBeNull()
    expect(screen.getByText(/ইংরেজি D · /).closest('a')).toHaveAttribute('href', '/fees')
  })
})
