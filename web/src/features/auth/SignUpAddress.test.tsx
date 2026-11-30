/**
 * Sign-up's optional address step, after the account exists
 * [Auth-SignUp-Address-M] (Decisions #1), and the gate `App` shows it
 * behind.
 */
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { clearTokens, saveTokens } from '../../api/tokens'
import { I18nProvider } from '../../i18n/i18n'
import { PwaProvider } from '../../pwa/pwa'
import { markAddressStepDue } from '../../session/onboarding'
import { SessionProvider } from '../../session/session'
import { json, renderScreen } from '../../test/render'
import { addressUpdate, SignUpAddress } from './SignUpAddress'

const ADDRESS_DUE = 'sp.signup.address'
const fetchMock = vi.fn()
const patches = () =>
  fetchMock.mock.calls
    .filter(([u, init]) => (u as string).endsWith('/v1/me') && init?.method === 'PATCH')
    .map(([, init]) => JSON.parse((init as RequestInit).body as string) as Record<string, unknown>)

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.stubGlobal('fetch', fetchMock)
  saveTokens({ access_token: 'A', refresh_token: 'R', expires_in: 900 })
  markAddressStepDue()
})
afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
  clearTokens()
})

function serve(patch: () => Response | Promise<Response> = () => json(200, {})) {
  fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
    if (url.endsWith('/v1/me') && init.method === 'PATCH') return patch()
    if (url.endsWith('/v1/me'))
      return json(200, {
        self_name: 'Rina Akter',
        has_password: true,
        username: 'rina',
        username_required: false,
        lenses: [],
      })
    return json(200, { items: [], invitations: [], centre_offers: [] })
  })
}

describe('the address step', () => {
  it('marks every part optional, and Skip for now sends nothing', async () => {
    serve()
    renderScreen(<SignUpAddress />)
    expect(screen.getByRole('heading', { name: 'Your address' })).toBeInTheDocument()
    for (const label of ['House or flat', 'Road and area', 'City or district', 'Postcode'])
      expect(screen.getByLabelText(`${label} (optional)`)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('House or flat (optional)'), '12')
    await userEvent.click(screen.getByRole('button', { name: 'Skip for now' }))
    expect(sessionStorage.getItem(ADDRESS_DUE)).toBeNull()
    expect(patches()).toHaveLength(0)
  })

  it('checks a given postcode, ties the message to the field and moves focus there', async () => {
    serve()
    renderScreen(<SignUpAddress />)
    const postcode = screen.getByLabelText('Postcode (optional)')
    await userEvent.type(postcode, '120')
    await userEvent.click(screen.getByRole('button', { name: 'Finish' }))
    expect(postcode).toHaveAttribute('aria-invalid', 'true')
    expect(postcode).toHaveFocus()
    expect(postcode).toHaveAccessibleDescription('Postcodes have 4 digits, for example 1209.')
    expect(patches()).toHaveLength(0)
    expect(sessionStorage.getItem(ADDRESS_DUE)).toBe('1')
  })

  it('sends only the parts given, and the app opens', async () => {
    serve()
    renderScreen(<SignUpAddress />)
    await userEvent.type(screen.getByLabelText('House or flat (optional)'), ' Flat 4B ')
    await userEvent.type(screen.getByLabelText('City or district (optional)'), 'Dhaka')
    await userEvent.type(screen.getByLabelText('Postcode (optional)'), '১২০৯')
    await userEvent.click(screen.getByRole('button', { name: 'Finish' }))
    await waitFor(() => expect(sessionStorage.getItem(ADDRESS_DUE)).toBeNull())
    expect(patches()).toEqual([
      {
        address_house: 'Flat 4B',
        address_road: null,
        address_city: 'Dhaka',
        address_postcode: '1209',
      },
    ])
  })

  it('Finish with nothing typed is the same as skipping', async () => {
    serve()
    renderScreen(<SignUpAddress />)
    await userEvent.click(screen.getByRole('button', { name: 'Finish' }))
    expect(sessionStorage.getItem(ADDRESS_DUE)).toBeNull()
    expect(patches()).toHaveLength(0)
  })

  it('no connection keeps what was typed, with Try again', async () => {
    let first = true
    serve(() => {
      if (first) {
        first = false
        throw new TypeError('Failed to fetch')
      }
      return json(200, {})
    })
    renderScreen(<SignUpAddress />)
    await userEvent.type(screen.getByLabelText('Road and area (optional)'), 'Road 7')
    await userEvent.click(screen.getByRole('button', { name: 'Finish' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByLabelText('Road and area (optional)')).toHaveValue('Road 7')
    expect(sessionStorage.getItem(ADDRESS_DUE)).toBe('1')
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(sessionStorage.getItem(ADDRESS_DUE)).toBeNull())
    expect(patches()).toHaveLength(2)
  })

  it('addressUpdate sends a blank part as nothing', () => {
    expect(addressUpdate({ house: ' ', road: 'Road 7', city: '', postcode: '' })).toEqual({
      address_house: null,
      address_road: 'Road 7',
      address_city: null,
      address_postcode: null,
    })
  })
})

describe('the gate', () => {
  function renderApp(path: string) {
    return render(
      <I18nProvider lang="en">
        <PwaProvider>
          <SessionProvider>
            <MemoryRouter initialEntries={[path]}>
              <App />
            </MemoryRouter>
          </SessionProvider>
        </PwaProvider>
      </I18nProvider>,
    )
  }

  it('stands before the app for a new account, whatever the address, until skipped', async () => {
    serve()
    renderApp('/signup?step=code')
    expect(await screen.findByRole('heading', { name: 'Your address' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Skip for now' }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Your address' })).toBeNull())
  })

  it('is not shown when no sign-up marked it due', async () => {
    sessionStorage.clear()
    serve()
    renderApp('/')
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(screen.queryByRole('heading', { name: 'Your address' })).toBeNull()
  })
})
