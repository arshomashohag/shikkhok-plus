/**
 * "Continue as" [Auth-LensPicker-M/D]: one card per lens, the choice
 * remembered and where to switch it, and a way out.
 */
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearTokens, readTokens, saveTokens } from '../../api/tokens'
import { json, renderScreen } from '../../test/render'
import { LensPicker } from './LensPicker'

beforeEach(() => {
  localStorage.clear()
  saveTokens({ access_token: 'A', refresh_token: 'R', expires_in: 900 })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url.endsWith('/v1/me')
        ? json(200, {
            self_name: 'Mahfuz Rahman',
            username: 'mahfuz',
            username_required: false,
            has_password: true,
            lenses: [
              { kind: 'teacher', count: 4 },
              { kind: 'guardian', count: 1 },
            ],
          })
        : new Response(null, { status: 204 }),
    ),
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  clearTokens()
})

const OPTIONS = [
  { lens: 'teacher' as const, count: 4 },
  { lens: 'guardian' as const, count: 1 },
]

describe('LensPicker', () => {
  it('offers each lens as a button in a named list, with its count', () => {
    renderScreen(<LensPicker options={OPTIONS} />)
    expect(screen.getByRole('heading', { name: 'Continue as' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Choose a role' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Teacher\s*4 batches/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Guardian/ })).toBeInTheDocument()
  })

  it('says the choice is remembered, and where to switch it', () => {
    renderScreen(<LensPicker options={OPTIONS} />)
    expect(
      screen.getByText(/open your last choice next time\. Switch any time from More/),
    ).toBeVisible()
  })

  it('remembers the lens chosen', async () => {
    renderScreen(<LensPicker options={OPTIONS} />)
    await userEvent.click(screen.getByRole('button', { name: /Guardian/ }))
    expect(localStorage.getItem('sp.lens')).toBe('guardian')
  })

  it('names who is signed in once the account is read', async () => {
    renderScreen(<LensPicker options={OPTIONS} />)
    expect(await screen.findByText('Mahfuz Rahman')).toBeInTheDocument()
  })

  it('always has a way out: Sign out ends the session', async () => {
    renderScreen(<LensPicker options={OPTIONS} />)
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(readTokens()).toBeNull())
  })
})
