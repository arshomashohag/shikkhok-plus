/**
 * The family Fees tab [v2]: composed per seat from the endpoints that
 * exist, with every figure and status the server's. Test-first for the
 * attachment rules (a payment shown under the wrong seat, or "Pay" for a
 * seat the server did not list, is a money error).
 */
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Schemas } from '../../../api/endpoints'
import { json, renderScreen } from '../../../test/render'
import { FeesScreen } from './FeesScreen'
import { headline, isUnavailable, payablesBySeat, seatDues, waitingCount } from './mappers'

const fetchMock = vi.fn()
beforeEach(() => vi.stubGlobal('fetch', fetchMock))
afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

type Line = Schemas['HistoryLineResponse']
const line = (status: Line['status'], extra: Partial<Line> = {}): Line => ({
  amount: '1200.00',
  channel: 'bKash',
  paid_on: '2026-11-20',
  status,
  covered_names: [],
  decision_note: null,
  ...extra,
})

/** Physics: Oct owed in part, Nov unpaid and being checked. */
const physics: Schemas['FeeHistoryResponse'] = {
  total_outstanding: '1800.00',
  cycles: [
    {
      period: '2026-11',
      charged: '1200.00',
      outstanding: '1200.00',
      due_date: '2026-11-10',
      status: 'unpaid',
    },
    {
      period: '2026-10',
      charged: '1200.00',
      outstanding: '600.00',
      due_date: '2026-10-10',
      status: 'partly_paid',
    },
    {
      period: '2026-09',
      charged: '1200.00',
      outstanding: '0.00',
      due_date: '2026-09-10',
      status: 'paid',
    },
  ],
  month_states: [
    { period: '2026-09', state: 'paid', history_line: line('approved_full') },
    { period: '2026-10', state: 'partly_paid', history_line: line('approved_partial') },
    { period: '2026-11', state: 'checking', history_line: line('pending') },
  ],
}

/** Chemistry: all paid, an old refusal on a month since paid. */
const chemistry: Schemas['FeeHistoryResponse'] = {
  total_outstanding: '0.00',
  cycles: [
    {
      period: '2026-11',
      charged: '1500.00',
      outstanding: '0.00',
      due_date: '2026-11-10',
      status: 'paid',
    },
  ],
  month_states: [
    {
      period: '2026-11',
      state: 'paid',
      history_line: line('rejected', { decision_note: 'Wrong TrxID' }),
    },
  ],
}

/** English: Oct unpaid, and a payment for it was not accepted. */
const english: Schemas['FeeHistoryResponse'] = {
  total_outstanding: '1500.00',
  cycles: [
    {
      period: '2026-10',
      charged: '1500.00',
      outstanding: '1500.00',
      due_date: '2026-10-10',
      status: 'unpaid',
    },
  ],
  month_states: [
    {
      period: '2026-10',
      state: 'unpaid',
      history_line: line('rejected', {
        amount: '1500.00',
        channel: 'Rocket',
        decision_note: 'No payment with this TxnID reached our Rocket.',
      }),
    },
  ],
}

const seat = (id: string, name: string) => ({
  enrollmentId: id,
  batchName: name,
  teacherName: 'Mahfuz',
  childName: null,
})

describe('seatDues', () => {
  it('lists the months the server still owes, oldest first, with its figures', () => {
    const d = seatDues(seat('e1', 'Physics'), physics, null, null)
    expect(d.owed.map((m) => [m.period, m.status, m.outstanding.wire])).toEqual([
      ['2026-10', 'partly_paid', '600.00'],
      ['2026-11', 'unpaid', '1200.00'],
    ])
    expect(d.outstanding?.wire).toBe('1800.00')
  })

  it('attaches the payment being checked to the seat whose history it came from', () => {
    const d = seatDues(seat('e1', 'Physics'), physics, null, null)
    expect(d.waiting.map((w) => w.period)).toEqual(['2026-11'])
    expect(d.rejected).toEqual([])
    expect(waitingCount([d])).toBe(1)
  })

  it('shows a refusal only on a month still owed', () => {
    expect(seatDues(seat('e2', 'Chemistry'), chemistry, null, null).rejected).toEqual([])
    const e = seatDues(seat('e3', 'English'), english, null, null)
    expect(e.rejected).toHaveLength(1)
    expect(e.rejected[0]!.line.decisionNote).toBe('No payment with this TxnID reached our Rocket.')
  })

  it('offers payment only where the server listed the seat as payable', () => {
    const payables = payablesBySeat({
      payable: [
        {
          enrollment_id: 'e1',
          batch_name: 'Physics',
          period: '2026-10',
          amount_due: '600.00',
          total_due: '1800.00',
          later_periods: 1,
          days_late: 50,
          due_date: '2026-10-10',
        },
      ],
    })
    expect(payables.get('e1')?.totalDue.wire).toBe('1800.00')
    expect(payables.get('e2')).toBeUndefined()
  })

  it('keeps only exam and other fees still owed', () => {
    const d = seatDues(seat('e1', 'Physics'), physics, null, {
      fees: [
        {
          extra_fee_id: 'x1',
          label: 'Model test',
          due_on: '2026-12-01',
          charged: '300.00',
          owed: '300.00',
          paid: '0.00',
          purpose: 'exam',
          status: 'unpaid',
        },
        {
          extra_fee_id: 'x2',
          label: 'Lab',
          due_on: '2026-11-01',
          charged: '200.00',
          owed: '0.00',
          paid: '200.00',
          purpose: 'other',
          status: 'paid',
        },
      ],
    })
    expect(d.extra.map((x) => x.id)).toEqual(['x1'])
  })
})

function show(reader: 'me' | 'child') {
  return renderScreen(
    <Routes>
      <Route path="/fees" element={<FeesScreen reader={reader} />} />
    </Routes>,
    '/fees',
  )
}

describe('FeesScreen', () => {
  it('a student sees each seat, with Pay only for the payable one, opening THAT seat', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/v1/me/enrollments'))
        return json(200, [
          { enrollment_id: 'e1', batch_name: 'Physics A', teacher_display_name: 'Mahfuz' },
          { enrollment_id: 'e2', batch_name: 'Chemistry C', teacher_display_name: 'Rina' },
        ])
      if (url.endsWith('/v1/me/payables'))
        return json(200, {
          payable: [
            {
              enrollment_id: 'e1',
              batch_name: 'Physics A',
              period: '2026-10',
              amount_due: '600.00',
              total_due: '1800.00',
              later_periods: 1,
              days_late: 50,
              due_date: '2026-10-10',
            },
          ],
          waiting: [],
        })
      if (url.includes('/v1/me/fees?enrollment_id=e1')) return json(200, physics)
      if (url.includes('/v1/me/fees?enrollment_id=e2')) return json(200, chemistry)
      if (url.includes('/extra-fees')) return json(200, { fees: [] })
      if (url.includes('/v1/me/notifications')) return json(200, { items: [], unread: 2 })
      return json(404, {})
    })
    show('me')
    const physicsCard = (await screen.findByRole('heading', { name: 'Physics A' })).closest(
      'section',
    )!
    const chemistryCard = screen.getByRole('heading', { name: 'Chemistry C' }).closest('section')!

    expect(screen.getByRole('heading', { name: 'Fees due' })).toBeInTheDocument()
    // How checking works is behind the info icon, not on the screen (declutter).
    expect(screen.getByRole('button', { name: 'About payments being checked' })).toBeInTheDocument()
    expect(within(physicsCard).getByRole('link', { name: 'Pay ৳1,800' })).toHaveAttribute(
      'href',
      '/my/e1/pay',
    )
    expect(within(physicsCard).getByText('50 days late')).toBeInTheDocument()
    expect(within(physicsCard).getByText("Please don't pay this again.")).toBeInTheDocument()
    expect(within(physicsCard).getByText('৳600 left')).toBeInTheDocument()
    expect(within(chemistryCard).queryByRole('link', { name: /^Pay/ })).toBeNull()
    expect(within(chemistryCard).queryByText(/Wrong TrxID/)).toBeNull()
    expect(within(chemistryCard).getByRole('link', { name: 'Fee history' })).toHaveAttribute(
      'href',
      '/my/e2/fees',
    )
  })

  it('a guardian sees each child’s seats, with a refusal and its reason on the right seat', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/v1/guardian/home'))
        return json(200, {
          children: [
            {
              key: 'k1',
              display_name: 'ফারহান ইসলাম',
              batch_count: 1,
              batches: [
                { enrollment_id: 'f1', batch_name: 'গণিত B', teacher_display_name: 'Mahfuz' },
              ],
            },
            {
              key: 'k2',
              display_name: 'নাফিসা ইসলাম',
              batch_count: 1,
              batches: [
                { enrollment_id: 'n1', batch_name: 'ইংরেজি D', teacher_display_name: 'Mahfuz' },
              ],
            },
          ],
        })
      if (url.endsWith('/v1/children/f1/payables')) return json(200, { payable: [] })
      if (url.endsWith('/v1/children/n1/payables'))
        return json(200, {
          payable: [
            {
              enrollment_id: 'n1',
              batch_name: 'ইংরেজি D',
              period: '2026-10',
              amount_due: '1500.00',
              total_due: '1500.00',
              later_periods: 0,
              days_late: null,
              due_date: '2026-10-10',
            },
          ],
        })
      if (url.endsWith('/v1/children/f1/fees')) return json(200, chemistry)
      if (url.endsWith('/v1/children/n1/fees')) return json(200, english)
      if (url.includes('/extra-fees')) return json(200, { fees: [] })
      return json(404, {})
    })
    show('child')
    expect(await screen.findByRole('heading', { level: 2, name: 'নাফিসা ইসলাম' })).toBeVisible()
    const nafisa = screen.getByRole('heading', { level: 3, name: 'ইংরেজি D' }).closest('section')!
    const farhan = screen.getByRole('heading', { level: 3, name: 'গণিত B' }).closest('section')!
    expect(within(nafisa).getByText('Not accepted')).toBeInTheDocument()
    expect(
      within(nafisa).getByText(/No payment with this TxnID reached our Rocket/),
    ).toBeInTheDocument()
    expect(within(nafisa).getByRole('link', { name: 'Pay ৳1,500' })).toHaveAttribute(
      'href',
      '/child/n1/pay',
    )
    expect(within(farhan).queryByText('Not accepted')).toBeNull()
    expect(within(farhan).queryByRole('link', { name: /^Pay/ })).toBeNull()
  })

  it('a seat whose history fails is named, with no Pay, and the others still show', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/v1/me/enrollments'))
        return json(200, [
          { enrollment_id: 'e1', batch_name: 'Physics A', teacher_display_name: 'Mahfuz' },
          { enrollment_id: 'e2', batch_name: 'Chemistry C', teacher_display_name: 'Rina' },
        ])
      if (url.endsWith('/v1/me/payables'))
        return json(200, {
          payable: [
            {
              enrollment_id: 'e2',
              batch_name: 'Chemistry C',
              period: '2026-10',
              amount_due: '1500.00',
              total_due: '1500.00',
              later_periods: 0,
              days_late: null,
              due_date: '2026-10-10',
            },
          ],
        })
      if (url.includes('enrollment_id=e1')) return json(200, physics)
      if (url.includes('enrollment_id=e2'))
        return json(503, {
          error: { code: 'X', message_key: 'error.unexpected', retryable: true },
        })
      if (url.includes('/extra-fees')) return json(200, { fees: [] })
      return json(404, {})
    })
    show('me')
    const failed = (await screen.findByRole('heading', { name: 'Chemistry C' })).closest('section')!
    expect(within(failed).getByText(/couldn't load/)).toBeInTheDocument()
    expect(within(failed).queryByRole('link', { name: /^Pay/ })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Physics A' })).toBeInTheDocument()
  })

  it('asks not to pay again while the tab cannot load', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    show('me')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Please don't pay again until this loads",
    )
  })

  it('heads a seat whose payment is being checked with nothing to pay, not nothing due', async () => {
    // Physics still owes November while its payment waits: the server
    // lists the seat as waiting, not payable.
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/v1/me/enrollments'))
        return json(200, [
          { enrollment_id: 'e1', batch_name: 'Physics A', teacher_display_name: 'Mahfuz' },
        ])
      if (url.endsWith('/v1/me/payables')) return json(200, { payable: [] })
      if (url.includes('enrollment_id=e1')) return json(200, physics)
      if (url.includes('/extra-fees')) return json(200, { fees: [] })
      return json(404, {})
    })
    show('me')
    expect(
      await screen.findByRole('heading', { name: 'Nothing to pay until the teacher checks' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Nothing due now' })).toBeNull()
    const info = screen.getByRole('button', { name: 'About payments being checked' })
    expect(screen.queryByText(/A payment you send shows/)).toBeNull()
    await userEvent.click(info)
    expect(info).toHaveAttribute('aria-expanded', 'true')
    expect(
      screen.getByText(
        'A payment you send shows under its batch as Verifying until the teacher checks it.',
      ),
    ).toBeInTheDocument()
  })

  it('keeps only "don\'t pay this again" on a payment being checked', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/v1/me/enrollments'))
        return json(200, [
          { enrollment_id: 'e1', batch_name: 'Physics A', teacher_display_name: null },
        ])
      if (url.endsWith('/v1/me/payables')) return json(200, { payable: [] })
      if (url.includes('enrollment_id=e1')) return json(200, physics)
      if (url.includes('/extra-fees')) return json(200, { fees: [] })
      return json(404, {})
    })
    show('me')
    expect(await screen.findByText("Please don't pay this again.")).toBeInTheDocument()
    // The chip says it is being checked; the sentence no longer repeats it.
    expect(screen.queryByText(/Waiting for/)).toBeNull()
  })

  it('says nothing is due when the server lists nothing payable', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/v1/me/enrollments'))
        return json(200, [
          { enrollment_id: 'e2', batch_name: 'Chemistry C', teacher_display_name: null },
        ])
      if (url.endsWith('/v1/me/payables')) return json(200, { payable: [] })
      if (url.includes('enrollment_id=e2')) return json(200, chemistry)
      if (url.includes('/extra-fees')) return json(200, { fees: [] })
      return json(404, {})
    })
    show('me')
    expect(await screen.findByRole('heading', { name: 'Nothing due now' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Notifications/ })).toHaveAttribute('href', '/inbox')
  })
})

describe('headline', () => {
  const payable = payablesBySeat({
    payable: [
      {
        enrollment_id: 'e1',
        batch_name: 'Physics',
        period: '2026-11',
        amount_due: '1200.00',
        total_due: '1800.00',
        later_periods: 0,
        days_late: null,
        due_date: '2026-11-10',
      },
    ],
  }).get('e1')!
  const waiting = seatDues(seat('e1', 'Physics'), physics, null, null)
  const settled = seatDues(seat('e2', 'Chemistry'), { ...chemistry, month_states: [] }, null, null)
  const failed = {
    enrollmentId: 'e9',
    batchName: 'Biology',
    childName: null,
    failed: true as const,
  }

  it('is fees due when anything is payable, even beside a payment being checked', () => {
    expect(headline([seatDues(seat('e1', 'Physics'), physics, payable, null), waiting])).toBe('due')
  })

  it('is checking, never nothing due, when the only owed seat waits on a payment', () => {
    expect(headline([waiting])).toBe('checking')
  })

  it('is nothing due only when nothing is payable and nothing is being checked', () => {
    expect(headline([settled])).toBe('nothing_due')
  })

  it('draws none when a seat failed to load and nothing else is known', () => {
    expect(headline([settled, failed])).toBeNull()
    expect(headline([waiting, failed])).toBe('checking')
  })
})

describe('isUnavailable', () => {
  it('tells a failed seat from a loaded one', () => {
    expect(
      isUnavailable({ enrollmentId: 'e', batchName: 'b', childName: null, failed: true }),
    ).toBe(true)
    expect(isUnavailable(seatDues(seat('e1', 'Physics'), physics, null, null))).toBe(false)
  })
})
