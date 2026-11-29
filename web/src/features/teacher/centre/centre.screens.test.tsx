/**
 * Members and the timetable as screens: rows a re-read could not confirm
 * are shown under a banner and cannot be acted on, and a week switch
 * never shows the old week's classes.
 */
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { translate, translateMessage } from '../../../i18n/i18n'
import { json, renderScreen } from '../../../test/render'
import { dhakaToday } from '../money/format'
import { Members } from './Members'
import { Timetable, weekLabel } from './Timetable'
import { weekStartOf } from './timetable'

const fetchMock = vi.fn()
beforeEach(() => vi.stubGlobal('fetch', fetchMock))
afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

const member = (id: string, name: string) => ({
  member_id: id,
  display_name: name,
  phone: '+8801711111111',
  role: 'teacher',
  decision: 'accepted',
  invited_at: '2026-11-06T00:00:00Z',
  revoked: false,
  is_you: false,
})

describe('Members', () => {
  it('shows a failed re-read and allows no removal until a read succeeds', async () => {
    fetchMock.mockResolvedValueOnce(json(200, [member('m0', 'You'), member('m1', 'Sumi')]))
    renderScreen(<Members />)
    const manage = await screen.findAllByRole('button', { name: /^Manage / })
    expect(manage[0]).toBeEnabled()
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(await screen.findByText('Offline.')).toBeInTheDocument()
    for (const b of screen.getAllByRole('button', { name: /^Manage / })) expect(b).toBeDisabled()
  })

  it('offers no Manage on your own row', async () => {
    fetchMock.mockResolvedValueOnce(
      json(200, [{ ...member('m0', 'Mahfuz'), is_you: true }, member('m1', 'Sumi')]),
    )
    renderScreen(<Members />)
    expect(await screen.findByRole('button', { name: 'Manage Sumi' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Manage Mahfuz' })).toBeNull()
  })

  it('removes a member only through a red confirmation that names them', async () => {
    fetchMock.mockImplementation(async (_url: string, init: RequestInit = {}) =>
      init.method === 'POST'
        ? new Response(null, { status: 204 })
        : json(200, [{ ...member('m0', 'Mahfuz'), is_you: true }, member('m1', 'Sumi')]),
    )
    renderScreen(<Members />)
    await userEvent.click(await screen.findByRole('button', { name: 'Manage Sumi' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove from centre…' }))
    const dialog = screen.getByRole('dialog', { name: 'Remove Sumi from the centre?' })
    const confirm = within(dialog).getByRole('button', { name: 'Remove member' })
    expect(confirm).toHaveClass('btn-destructive')
    const revokes = () =>
      fetchMock.mock.calls.filter(([u]) => (u as string).endsWith('/members/m1/revoke'))
    expect(revokes()).toHaveLength(0)
    await userEvent.click(confirm)
    await waitFor(() => expect(revokes()).toHaveLength(1))
    expect(await screen.findByText('Sumi was removed.')).toBeInTheDocument()
  })

  // Regression, written first [functional-spec § 1 defect 2]: one
  // email-only invitation used to throw in render and blank the page for
  // every manager, so no one could reach the screen that revokes access.
  it('renders a member invited by email only, with no phone, and does not throw', async () => {
    fetchMock.mockResolvedValueOnce(
      json(200, [
        member('m0', 'You'),
        { ...member('m1', 'Rina'), phone: null, invited_email: 'rina@example.com' },
      ]),
    )
    renderScreen(<Members />)
    expect(await screen.findByText(/rina@example\.com/)).toBeInTheDocument()
    expect(screen.getByText('Rina')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Manage / })).toHaveLength(2)
  })
})

describe('Members — invite by phone or email [FR6.4] [W8]', () => {
  const invites = () =>
    fetchMock.mock.calls.filter(
      ([u, i]) =>
        (u as string).endsWith('/v1/centre/members') && (i as RequestInit).method === 'POST',
    )

  async function openInvite(post: () => Response) {
    fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) =>
      url.endsWith('/v1/centre/members') && init.method === 'POST'
        ? post()
        : json(200, [member('m0', 'You'), member('m1', 'Sumi')]),
    )
    renderScreen(<Members />)
    await screen.findByText('Sumi')
    await userEvent.click(screen.getByRole('button', { name: /Invite/ }))
  }

  it('an email-only invite posts the email and no phone', async () => {
    await openInvite(() =>
      json(201, { ...member('m2', 'Rina'), phone: null, invited_email: 'rina@example.com' }),
    )
    await userEvent.type(screen.getByLabelText(/Name/), 'Rina')
    const email = screen.getByLabelText(translate('en', 'centre_invite_email_label'))
    expect(email).toHaveAttribute('autocomplete', 'off')
    expect(screen.getByText(translate('en', 'centre_invite_by_help'))).toBeInTheDocument()
    await userEvent.type(email, 'Rina@Example.com')
    await userEvent.click(
      screen.getByRole('button', { name: translate('en', 'centre_invite_submit') }),
    )
    await waitFor(() => expect(invites()).toHaveLength(1))
    const body = JSON.parse((invites()[0]![1] as RequestInit).body as string) as Record<
      string,
      unknown
    >
    expect(body).toEqual({ display_name: 'Rina', email: 'rina@example.com', role: 'teacher' })
    expect(body).not.toHaveProperty('phone')
  })

  it('Invite stays disabled with a name and neither contact', async () => {
    await openInvite(() => json(201, member('m2', 'Rina')))
    await userEvent.type(screen.getByLabelText(/Name/), 'Rina')
    expect(
      screen.getByRole('button', { name: translate('en', 'centre_invite_submit') }),
    ).toBeDisabled()
  })

  it('centre.member.already_invited shows in the banner, in its reworded string', async () => {
    await openInvite(() =>
      json(409, {
        error: { code: 'CONFLICT', message_key: 'centre.member.already_invited', retryable: false },
      }),
    )
    await userEvent.type(screen.getByLabelText(/Name/), 'Rina')
    await userEvent.type(
      screen.getByLabelText(translate('en', 'centre_invite_email_label')),
      'rina@example.com',
    )
    await userEvent.click(
      screen.getByRole('button', { name: translate('en', 'centre_invite_submit') }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      translateMessage('en', 'centre.member.already_invited'),
    )
    expect(translateMessage('en', 'centre.member.already_invited')).toContain('contact')
  })

  it('a teacher invited by phone is recorded as staff and invited in one step', async () => {
    const staffPosts = () =>
      fetchMock.mock.calls.filter(
        ([u, i]) =>
          (u as string).endsWith('/v1/centre/staff/teachers') &&
          (i as RequestInit).method === 'POST',
      )
    await openInvite(() => json(201, member('m2', 'Rina')))
    fetchMock.mockImplementation(async (_url: string, init: RequestInit = {}) =>
      init.method === 'POST'
        ? json(201, { staff_id: 's2' })
        : json(200, [member('m0', 'You'), member('m1', 'Sumi')]),
    )
    await userEvent.type(screen.getByLabelText(/Name/), 'Rina')
    await userEvent.type(
      screen.getByLabelText(translate('en', 'centre_invite_phone_label')),
      '01711-234567',
    )
    await userEvent.click(
      screen.getByRole('button', { name: translate('en', 'centre_invite_submit') }),
    )
    await waitFor(() => expect(staffPosts()).toHaveLength(1))
    expect(JSON.parse((staffPosts()[0]![1] as RequestInit).body as string)).toEqual({
      display_name: 'Rina',
      phone: '01711234567',
      email: null,
      pay_basis: 'none',
      pay_rate: null,
    })
    expect(invites()).toHaveLength(0)
  })
})

const cls = (over: Record<string, unknown> = {}) => ({
  session_id: 'c1',
  batch_id: 'b1',
  batch_name: 'Physics A',
  subject: null,
  date: dhakaToday(),
  start_time: '16:00:00',
  duration_minutes: 60,
  status: 'scheduled',
  teacher_member_id: 'm1',
  teacher_name: 'Sumi',
  room_id: null,
  room_name: null,
  overridden: false,
  ...over,
})

describe('Timetable', () => {
  it('labels the week with its dates and year, and jumps back to this week', async () => {
    fetchMock.mockResolvedValue(json(200, []))
    renderScreen(<Timetable />)
    const thisWeek = weekLabel(weekStartOf(dhakaToday()), 'en')
    expect(await screen.findByRole('heading', { name: thisWeek })).toBeInTheDocument()
    expect(thisWeek).toMatch(/ – .* \d{4}$/)
    expect(screen.queryByRole('button', { name: 'This week' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Next week' }))
    expect(screen.queryByRole('heading', { name: thisWeek })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'This week' }))
    expect(screen.getByRole('heading', { name: thisWeek })).toBeInTheDocument()
  })

  it('marks a cancelled class with a badge, and a class with no teacher', async () => {
    fetchMock.mockImplementation((url: string) =>
      Promise.resolve(
        json(
          200,
          url.includes('/v1/centre/timetable')
            ? [
                cls({ session_id: 'c1', status: 'cancelled' }),
                cls({
                  session_id: 'c2',
                  batch_name: 'Maths B',
                  start_time: '18:00:00',
                  teacher_member_id: null,
                  teacher_name: null,
                }),
              ]
            : [],
        ),
      ),
    )
    renderScreen(<Timetable />)
    const cancelled = (await screen.findByText('Physics A')).closest('button')!
    expect(within(cancelled).getByText('Cancelled')).toHaveClass('chip')
    expect(cancelled).not.toHaveStyle({ opacity: '0.55' })
    const open = screen.getByText('Maths B').closest('button')!
    expect(within(open).getByText('No teacher yet')).toBeInTheDocument()
  })

  it('drops this week’s classes while the next week loads', async () => {
    let calls = 0
    fetchMock.mockImplementation((url: string) => {
      if (!url.includes('/v1/centre/timetable')) return Promise.resolve(json(200, []))
      calls += 1
      return calls === 1 ? Promise.resolve(json(200, [cls()])) : new Promise<Response>(() => {})
    })
    renderScreen(<Timetable />)
    expect(await screen.findByText('Physics A')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Next week/ }))
    expect(screen.queryByText('Physics A')).toBeNull()
  })
})
