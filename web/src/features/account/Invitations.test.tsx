/**
 * Invitations [v2]: Decline asks first, with consequence copy (a
 * guardian's decline says the student's dues stay); results stay on
 * screen, errors included; answered invitations sit after waiting ones.
 * Accepting grants a lens, so the decline confirmation is test-first.
 */
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearTokens } from '../../api/tokens'
import { json } from '../../test/render'
import { mockSignedIn, renderRoutes, type Call } from '../../test/signedIn'
import { Invitations } from './Invitations'

afterEach(() => {
  vi.unstubAllGlobals()
  clearTokens()
})

const guardianInvite = {
  enrollment_id: 'g1',
  batch_name: 'গণিত · Batch B',
  role: 'guardian',
  child_name: 'আয়ান হোসেন',
  decision: 'pending',
  subject: ['Maths'],
  fee_amount: '1200.00',
}
const seatInvite = {
  enrollment_id: 's1',
  batch_name: 'Physics A',
  role: 'student',
  child_name: null,
  decision: 'pending',
  subject: ['Physics'],
  fee_amount: '1500.00',
}
const declinedInvite = {
  ...seatInvite,
  enrollment_id: 's2',
  batch_name: 'Chemistry C',
  decision: 'declined',
}

function show(onDecline: () => Response = () => json(200, {})): Call[] {
  const calls = mockSignedIn((method, url) => {
    if (method === 'GET' && url.endsWith('/v1/invitations'))
      return json(200, [declinedInvite, guardianInvite, seatInvite])
    if (method === 'GET' && url.endsWith('/v1/memberships')) return json(200, [])
    if (method === 'POST' && url.endsWith('/decline')) return onDecline()
    return undefined
  }, 'guardian')
  renderRoutes([{ path: '/invitations', element: <Invitations /> }], '/invitations')
  return calls
}

const declines = (calls: Call[]) =>
  calls.filter((c) => c.method === 'POST' && c.url.endsWith('/decline'))

describe('Invitations', () => {
  it('lists waiting invitations first, and answered ones after with Accept now', async () => {
    show()
    const waiting = await screen.findByRole('region', { name: 'Waiting for your answer · 2' })
    const answered = screen.getByRole('region', { name: 'Answered · 1' })
    expect(within(waiting).getByText('Physics A')).toBeInTheDocument()
    expect(within(answered).getByText('Chemistry C')).toBeInTheDocument()
    expect(within(answered).getByText('You declined this')).toBeInTheDocument()
    expect(within(answered).getByRole('button', { name: 'Accept now' })).toBeEnabled()
    expect(within(answered).queryByRole('button', { name: 'Decline' })).toBeNull()
  })

  it('a guardian’s decline asks first and says the student’s dues stay; keeping sends nothing', async () => {
    const calls = show()
    await userEvent.click(await screen.findByRole('button', { name: 'No, not my child' }))
    const sheet = await screen.findByRole('dialog', { name: 'Not your child?' })
    expect(sheet).toHaveTextContent("The student's dues stay as they are.")
    expect(sheet).toHaveTextContent('cancel any fee')
    // Focus starts on the safe choice.
    expect(within(sheet).getByRole('button', { name: 'Keep the invitation' })).toHaveFocus()
    await userEvent.click(within(sheet).getByRole('button', { name: 'Keep the invitation' }))
    expect(declines(calls)).toHaveLength(0)

    await userEvent.click(screen.getByRole('button', { name: 'No, not my child' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Decline, not my child' }))
    expect(declines(calls)).toHaveLength(1)
    expect(declines(calls)[0]!.url).toMatch(/\/v1\/invitations\/g1\/decline$/)
    const result = await screen.findByRole('status', { name: '' })
    expect(result).toHaveTextContent('You declined গণিত · Batch B')
  })

  it('a student’s decline names the batch and what moves', async () => {
    show()
    const card = (await screen.findByText('Physics A')).closest('article')!
    await userEvent.click(within(card).getByRole('button', { name: 'Decline' }))
    const sheet = await screen.findByRole('dialog', { name: 'Decline Physics A?' })
    expect(sheet).toHaveTextContent('It moves to Answered, where you can still accept it later.')
    expect(within(sheet).getByRole('button', { name: 'Decline invitation' })).toBeInTheDocument()
  })

  it('an error stays on screen until dismissed', async () => {
    show(() =>
      json(409, { error: { code: 'X', message_key: 'error.unexpected', retryable: false } }),
    )
    await userEvent.click(await screen.findByRole('button', { name: 'No, not my child' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Decline, not my child' }))
    const alert = await screen.findByRole('alert')
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(alert).toBeInTheDocument()
    await userEvent.click(within(alert).getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
