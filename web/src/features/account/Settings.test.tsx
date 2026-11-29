/**
 * Settings [v2]: preferences as real radio groups, and one Sign-in &
 * security section holding the profile, username, password, contacts and
 * two-step verification.
 */
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearTokens } from '../../api/tokens'
import { PrefsProvider } from '../../core/prefs'
import { json } from '../../test/render'
import { mockSignedIn, renderRoutes } from '../../test/signedIn'
import { Settings } from './Settings'

beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.unstubAllGlobals()
  clearTokens()
})

function show() {
  mockSignedIn(
    (_method, url) =>
      url.endsWith('/v1/me/mfa')
        ? json(200, {
            enabled: false,
            enabled_at: null,
            recovery_codes_left: 0,
            recommended: false,
            required: false,
          })
        : undefined,
    'guardian',
    () => ({ username: 'rehana', has_password: true, phone: '+8801633907214' }),
  )
  renderRoutes(
    [
      {
        path: '/settings',
        element: (
          <PrefsProvider>
            <Settings />
          </PrefsProvider>
        ),
      },
    ],
    '/settings',
  )
}

describe('Settings', () => {
  it('makes each preference a radio group, moved with the arrow keys', async () => {
    show()
    const theme = await screen.findByRole('radiogroup', { name: 'THEME' })
    const radios = within(theme).getAllByRole('radio')
    expect(radios.map((r) => r.textContent)).toEqual(['Same as this device', 'Light', 'Dark'])
    expect(radios[0]).toHaveAttribute('aria-checked', 'true')
    expect(radios[1]).toHaveAttribute('tabindex', '-1')
    radios[0]!.focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(within(theme).getByRole('radio', { name: 'Light' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    expect(within(theme).getByRole('radio', { name: 'Light' })).toHaveFocus()
  })

  it('gathers sign-in and security in one section', async () => {
    show()
    const section = (await screen.findByRole('heading', { name: 'SIGN-IN & SECURITY' })).closest(
      'section',
    )!
    expect(within(section).getByRole('link', { name: /Edit profile/ })).toHaveAttribute(
      'href',
      '/profile/edit',
    )
    expect(within(section).getByRole('link', { name: /Username/ })).toBeInTheDocument()
    expect(within(section).getByRole('link', { name: /Phone and email/ })).toBeInTheDocument()
    expect(
      await within(section).findByRole('link', { name: /Two-step verification/ }),
    ).toHaveAttribute('href', '/settings/security')
  })
})
