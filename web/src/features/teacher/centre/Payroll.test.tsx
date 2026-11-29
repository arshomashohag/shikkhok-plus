/**
 * The payroll screen against a fetch that answers like the API: a month
 * switch never shows the old month's lines with live buttons, a failed
 * re-read says so and stops decisions, one confirmed click sends one POST,
 * every irreversible step asks first and names its result, and approving
 * every draft reports a partial failure with Retry for the rest.
 */
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatMonthYear } from '../../../core/format'
import { json, renderScreen } from '../../../test/render'
import { currentMonth, shiftMonth } from '../money/spending'
import { Payroll } from './Payroll'

const fetchMock = vi.fn()
beforeEach(() => vi.stubGlobal('fetch', fetchMock))
afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

const line = (id: string, name: string, period: string) => ({
  line_id: id,
  staff_id: `s-${id}`,
  staff_name: name,
  centre_name: 'Udoy',
  period,
  basis: 'monthly',
  rate: '8000.00',
  classes_held: 0,
  base: '8000.00',
  owed: '8000.00',
  paid: '0.00',
  remaining: '8000.00',
  status: 'draft',
  adjustments: [],
  payments: [],
})

const now = currentMonth()
const before = shiftMonth(now, -1)
const nowName = formatMonthYear(now, 'en')
const posts = (suffix: string) =>
  fetchMock.mock.calls.filter(
    ([u, i]) => (i as RequestInit).method === 'POST' && (u as string).endsWith(suffix),
  )
const offline = () => Promise.reject(new TypeError('Failed to fetch'))

describe('Payroll', () => {
  it('labels the month with its year, and names the month on its arrows', async () => {
    fetchMock.mockResolvedValue(json(200, [line('l1', 'Sumi', now)]))
    renderScreen(<Payroll />)
    expect(await screen.findByRole('heading', { name: nowName })).toBeInTheDocument()
    expect(
      screen.getByRole('button', {
        name: `Previous month, ${formatMonthYear(before, 'en')}`,
      }),
    ).toBeInTheDocument()
  })

  it('drops this month’s lines while the previous month loads', async () => {
    let answerBefore: (r: Response) => void = () => {}
    fetchMock.mockImplementation((url: string) => {
      if (url.endsWith(`/payroll/${now}`))
        return Promise.resolve(json(200, [line('l1', 'Sumi', now)]))
      return new Promise<Response>((r) => {
        answerBefore = r
      })
    })
    renderScreen(<Payroll />)
    expect(await screen.findByText(/Sumi/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Previous month/ }))
    // Not Sumi's line for the month just left, under the new heading.
    expect(screen.queryByText(/Sumi/)).toBeNull()
    expect(screen.queryByRole('button', { name: /^Approve/ })).toBeNull()
    await act(async () => answerBefore(json(200, [line('l0', 'Rina', before)])))
    expect(await screen.findByText(/Rina/)).toBeInTheDocument()
  })

  it('says a re-read failed and allows no decision on the unconfirmed lines', async () => {
    fetchMock.mockResolvedValueOnce(json(200, [line('l1', 'Sumi', now)]))
    renderScreen(<Payroll />)
    const approve = await screen.findByRole('button', { name: 'Approve ৳8,000' })
    expect(approve).toBeEnabled()
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(await screen.findByText('Offline.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve ৳8,000' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Bonus or deduction' })).toBeDisabled()
  })

  it('asks before approving, names the amount, and sends one POST for a double click', async () => {
    let answer: (r: Response) => void = () => {}
    fetchMock.mockImplementation((_url: string, init: RequestInit) => {
      if (init.method === 'POST')
        return new Promise<Response>((r) => {
          answer = r
        })
      return Promise.resolve(json(200, [line('l1', 'Sumi', now)]))
    })
    renderScreen(<Payroll />)
    await userEvent.click(await screen.findByRole('button', { name: 'Approve ৳8,000' }))
    expect(posts('/approve')).toHaveLength(0)
    const dialog = screen.getByRole('dialog', { name: `Approve Sumi’s ${nowName} salary?` })
    expect(dialog).toHaveTextContent('can no longer be changed')
    await userEvent.dblClick(within(dialog).getByRole('button', { name: 'Approve ৳8,000' }))
    expect(posts('/payroll/lines/l1/approve')).toHaveLength(1)
    await act(async () => answer(json(200, { ...line('l1', 'Sumi', now), status: 'approved' })))
    expect(
      await screen.findByText(
        `Sumi’s ${nowName} salary approved: ৳8,000. Record the payment with Pay.`,
      ),
    ).toBeInTheDocument()
  })

  it('sends nothing when the approval is not confirmed', async () => {
    fetchMock.mockResolvedValue(json(200, [line('l1', 'Sumi', now)]))
    renderScreen(<Payroll />)
    await userEvent.click(await screen.findByRole('button', { name: 'Approve ৳8,000' }))
    await userEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(posts('/approve')).toHaveLength(0)
  })

  it('offers to draw an undrawn month, asks first, and says what was drawn', async () => {
    fetchMock.mockImplementation((url: string, init: RequestInit) =>
      Promise.resolve(
        init.method === 'POST' && url.endsWith(`/payroll/${now}/lines`)
          ? json(200, [line('l1', 'Sumi', now), line('l2', 'Rina', now)])
          : json(200, []),
      ),
    )
    renderScreen(<Payroll />)
    expect(await screen.findByText(`${nowName} salaries are not drawn yet`)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: `Draw ${nowName} payroll` }))
    expect(posts('/lines')).toHaveLength(0)
    const dialog = screen.getByRole('dialog', { name: `Draw ${nowName} payroll?` })
    await userEvent.click(within(dialog).getByRole('button', { name: `Draw ${nowName} payroll` }))
    await waitFor(() => expect(posts(`/payroll/${now}/lines`)).toHaveLength(1))
    expect(
      await screen.findByText(`${nowName} payroll drawn: 2 salaries this month.`),
    ).toBeInTheDocument()
  })

  it('approves every draft one by one, and reports a partial failure with Retry for the rest', async () => {
    let rinaFails = true
    fetchMock.mockImplementation((url: string, init: RequestInit) => {
      if (init.method === 'POST' && url.endsWith('/lines/l2/approve') && rinaFails) return offline()
      if (init.method === 'POST') return Promise.resolve(json(200, line('lx', 'x', now)))
      return Promise.resolve(json(200, [line('l1', 'Sumi', now), line('l2', 'Rina', now)]))
    })
    renderScreen(<Payroll />)
    await userEvent.click(await screen.findByRole('button', { name: 'Approve all drafts (2)' }))
    const dialog = screen.getByRole('dialog', { name: `Approve 2 ${nowName} salaries?` })
    expect(within(dialog).getByText('Sumi')).toBeInTheDocument()
    expect(within(dialog).getByText('Rina')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve 2 salaries' }))
    const alert = await screen.findByText(/1 approved, 1 failed\./)
    expect(alert).toHaveTextContent('Rina’s salary was not approved')
    expect(posts('/lines/l1/approve')).toHaveLength(1)
    rinaFails = false
    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(posts('/lines/l2/approve')).toHaveLength(2))
    // Retry repeats only the line that failed.
    expect(posts('/lines/l1/approve')).toHaveLength(1)
    expect(
      await screen.findByText(`1 salary for ${nowName} approved. Record each payment with Pay.`),
    ).toBeInTheDocument()
  })
})
