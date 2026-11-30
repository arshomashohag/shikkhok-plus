/**
 * Creating an account against a mocked API, in steps: who it's for, name
 * and number, username and password, the code, then the password set
 * with the token the code bought [Auth-SignUp-*].
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearTokens, readTokens } from '../../api/tokens'
import { I18nProvider, translate, translateMessage } from '../../i18n/i18n'
import { SessionProvider } from '../../session/session'
import { json, renderScreen } from '../../test/render'
import { isUsernameKey, SignUp } from './SignUp'

const en = (key: string, ...args: string[]) => translate('en', key, ...args)

const fetchMock = vi.fn()
beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
  clearTokens()
})

const called = (path: string) => fetchMock.mock.calls.filter(([u]) => (u as string).endsWith(path))
const bodyOf = (path: string, i = 0) =>
  JSON.parse(called(path)[i]![1].body as string) as Record<string, unknown>

const refusal = (status: number, key: string, code = 'REFUSED') =>
  json(status, { error: { code, message_key: key, retryable: false } })

const SETUP = {
  access_token: null,
  refresh_token: null,
  expires_in: null,
  mfa_required: false,
  password_setup_token: 'SETUP-1',
  password_setup_expires_in: 600,
  existing_account: false,
}
const TOKENS = { access_token: 'A', refresh_token: 'R', expires_in: 900 }
const PASSWORD = 'my first password'

function serve(
  setup: (body: Record<string, unknown>) => Response = () => json(200, TOKENS),
  verify: () => Response = () => json(200, SETUP),
) {
  fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
    const body = init.body ? JSON.parse(init.body as string) : {}
    if (url.endsWith('/v1/accounts'))
      return json(201, { account_id: 'acc-1', code_sent_to: body.phone ?? body.email })
    if (url.endsWith('/v1/auth/otp')) return json(200, { status: 'requested' })
    if (url.endsWith('/v1/auth/verify')) return verify()
    if (url.endsWith('/v1/auth/password/setup')) return setup(body)
    return json(200, { lenses: [] })
  })
}

const USERNAME = 'Rahim.Uddin'
const ADDRESS_DUE = 'sp.signup.address'

const continueButton = () => screen.getByRole('button', { name: 'Continue' })
const sendCode = () => screen.getByRole('button', { name: /^Send code/ })

/** Step 1: who the account is for. */
async function pickRole(name = 'Teacher') {
  await userEvent.click(screen.getByRole('radio', { name: new RegExp(`^${name}`) }))
  await userEvent.click(continueButton())
}

/** Step 2: name and number. */
async function fillDetails({ email }: { email?: string } = {}) {
  await userEvent.type(await screen.findByLabelText('Full name'), 'Rina Akter')
  if (email) {
    await userEvent.click(screen.getByRole('button', { name: 'Email' }))
    await userEvent.type(screen.getByLabelText('Email address'), email)
  } else {
    await userEvent.type(screen.getByLabelText('Mobile number'), '01711234567')
  }
  await userEvent.click(continueButton())
}

/** Step 3: username and password, then Send code. */
async function fillAccount({
  username = USERNAME,
  password = PASSWORD,
  confirm = password,
}: { username?: string; password?: string; confirm?: string } = {}) {
  const field = await screen.findByLabelText(en('signup_username_label'))
  if (username) await userEvent.type(field, username)
  if (password) await userEvent.type(screen.getByLabelText('Password'), password)
  if (confirm) await userEvent.type(screen.getByLabelText('Type the password again'), confirm)
  await userEvent.click(sendCode())
}

async function fillForm(
  options: {
    email?: string
    username?: string
    password?: string
    confirm?: string
    role?: string
  } = {},
) {
  await pickRole(options.role)
  await fillDetails(options)
  await fillAccount(options)
}

/** The screen in a router whose history Back can be pressed on. */
function renderWithHistory() {
  function Probe() {
    const navigate = useNavigate()
    const { search } = useLocation()
    return (
      <>
        <span data-testid="search">{search}</span>
        <button type="button" onClick={() => void navigate(-1)}>
          browser-back
        </button>
      </>
    )
  }
  return render(
    <I18nProvider lang="en">
      <SessionProvider>
        <MemoryRouter initialEntries={['/signup']}>
          <SignUp />
          <Probe />
        </MemoryRouter>
      </SessionProvider>
    </I18nProvider>,
  )
}

// ------------------------------------------------------------ the steps

describe('the steps', () => {
  it('starts with no role chosen, and Continue says why it waits', async () => {
    renderScreen(<SignUp />)
    const group = screen.getByRole('radiogroup', { name: 'Who is this account for?' })
    const roles = within(group).getAllByRole('radio')
    expect(roles).toHaveLength(4)
    for (const r of roles) expect(r).toHaveAttribute('aria-checked', 'false')
    expect(continueButton()).toBeDisabled()
    expect(continueButton()).toHaveAccessibleDescription(
      'Choose who the account is for to continue.',
    )
    await userEvent.click(within(group).getByRole('radio', { name: /^Coaching centre/ }))
    expect(within(group).getByRole('radio', { name: /^Coaching centre/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    expect(continueButton()).toBeEnabled()
  })

  it('moves the role with the arrow keys, as a radio group does', async () => {
    renderScreen(<SignUp />)
    await userEvent.click(screen.getByRole('radio', { name: /^Teacher/ }))
    await userEvent.keyboard('{ArrowDown}')
    const centre = screen.getByRole('radio', { name: /^Coaching centre/ })
    expect(centre).toHaveAttribute('aria-checked', 'true')
    expect(centre).toHaveFocus()
  })

  it('names the chosen role on the next step, with a way to change it', async () => {
    renderScreen(<SignUp />)
    await pickRole('Guardian')
    expect(await screen.findByText('Guardian account')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Change' }))
    expect(screen.getByRole('radio', { name: /^Guardian/ })).toHaveAttribute('aria-checked', 'true')
  })

  it('moves focus to the first field a check refused', async () => {
    renderScreen(<SignUp />)
    await pickRole('Coaching centre')
    await userEvent.click(continueButton())
    const centre = screen.getByLabelText('Coaching centre name')
    expect(centre).toHaveFocus()
    expect(centre).toHaveAttribute('aria-invalid', 'true')
    expect(centre).toHaveAccessibleDescription(en('signup_centre_name_required'))
    expect(screen.getByLabelText('Full name')).toHaveAttribute('aria-invalid', 'true')
  })

  it('keeps each step in the address, so Back goes back one step and keeps what was typed', async () => {
    serve()
    renderWithHistory()
    const search = () => screen.getByTestId('search').textContent
    expect(search()).toBe('')
    await pickRole('Student')
    expect(search()).toBe('?step=details')
    await fillDetails()
    expect(search()).toBe('?step=account')
    // Only the step's name is in the address, never what was typed.
    expect(search()).not.toContain('0171')
    await userEvent.click(screen.getByRole('button', { name: 'browser-back' }))
    expect(await screen.findByLabelText('Full name')).toHaveValue('Rina Akter')
    expect(screen.getByLabelText('Mobile number')).toHaveValue('01711234567')
    await userEvent.click(screen.getByRole('button', { name: 'browser-back' }))
    expect(screen.getByRole('radio', { name: /^Student/ })).toHaveAttribute('aria-checked', 'true')
  })

  it('a step named in the address that cannot be shown yet falls back to the first', () => {
    render(
      <I18nProvider lang="en">
        <SessionProvider>
          <MemoryRouter initialEntries={['/signup?step=code']}>
            <SignUp />
          </MemoryRouter>
        </SessionProvider>
      </I18nProvider>,
    )
    expect(screen.getByRole('radiogroup')).toBeInTheDocument()
    expect(screen.queryByLabelText('6-digit code')).toBeNull()
  })

  // Owner decision: sign-up never says, before the code is verified,
  // whether a teacher already added a number. The server's already-added
  // lookup is gone too; this keeps the client from growing anything like it.
  it.each([
    ['a number', {}],
    ['an address', { email: 'rina@example.com' }],
  ])('never asks, before the code, whether %s already has an account', async (_, options) => {
    serve()
    renderScreen(<SignUp />)
    await fillForm(options)
    await screen.findByLabelText('6-digit code')
    const urls = fetchMock.mock.calls.map(([u]) => new URL(u as string, 'http://x'))
    expect(urls.filter((u) => u.pathname.includes('already-added'))).toHaveLength(0)
    // Nothing lookup-shaped under another name either: no request before
    // the code carries the typed contact in its URL.
    for (const url of urls) expect(url.search).not.toMatch(/phone|email|0171|rina/i)
    expect(document.body).not.toHaveTextContent(/already/i)
  })
})

// --------------------------------------------------------- the account

it('creates the account, spends the code and sets the password in one go', async () => {
  serve()
  renderScreen(<SignUp />)
  await pickRole()
  await fillDetails()
  const password = screen.getByLabelText('Password')
  expect(password).toHaveAttribute('type', 'password')
  expect(password).toHaveAttribute('autocomplete', 'new-password')
  expect(sendCode()).toHaveTextContent('Send code to 01711-234567')

  await fillAccount()
  const sent = await screen.findByText(/We sent a 6-digit code by SMS to/)
  expect(sent).toHaveTextContent('01711-234567')
  // The password is not sent with the account, nor the address, which
  // is its own step once the account exists.
  expect(bodyOf('/v1/accounts')).toEqual({
    role: 'teacher',
    self_name: 'Rina Akter',
    username: USERNAME,
    phone: '01711234567',
  })
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(PASSWORD)

  const code = screen.getByLabelText('6-digit code')
  expect(code).toHaveAttribute('autocomplete', 'one-time-code')
  expect(code).toHaveAttribute('inputmode', 'numeric')
  await userEvent.type(code, '123456')
  await waitFor(() => expect(readTokens()?.access).toBe('A'))
  expect(bodyOf('/v1/auth/verify')).toEqual({ phone: '01711234567', code: '123456' })
  expect(bodyOf('/v1/auth/password/setup')).toEqual({ token: 'SETUP-1', password: PASSWORD })
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(PASSWORD)
  // A new account: its optional address step is due next.
  expect(sessionStorage.getItem(ADDRESS_DUE)).toBe('1')
})

it('sends a coaching centre’s name with the account', async () => {
  serve()
  renderScreen(<SignUp />)
  await pickRole('Coaching centre')
  await userEvent.type(screen.getByLabelText('Coaching centre name'), 'Udoy Coaching')
  await fillDetails()
  await fillAccount()
  await screen.findByLabelText('6-digit code')
  expect(bodyOf('/v1/accounts')).toMatchObject({ role: 'coaching', centre_name: 'Udoy Coaching' })
})

it('signs up with an email address instead of a phone', async () => {
  serve()
  renderScreen(<SignUp />)
  await fillForm({ email: 'Rina@Example.com' })
  expect(await screen.findByText(/We sent a 6-digit code by email to/)).toHaveTextContent(
    'rina@example.com',
  )
  expect(screen.getByRole('heading', { name: 'Confirm your email' })).toBeInTheDocument()
  const created = bodyOf('/v1/accounts')
  expect(created.email).toBe('rina@example.com')
  expect(created).not.toHaveProperty('phone')
  await userEvent.type(screen.getByLabelText('6-digit code'), '123456')
  await waitFor(() => expect(readTokens()?.access).toBe('A'))
  expect(bodyOf('/v1/auth/verify')).toEqual({ email: 'rina@example.com', code: '123456' })
})

it('refuses a short or mismatched password before creating anything', async () => {
  serve()
  renderScreen(<SignUp />)
  await fillForm({ password: 'short' })
  expect(screen.getByText('Use at least 8 characters.')).toBeInTheDocument()
  expect(screen.getByLabelText('Password')).toHaveFocus()
  await userEvent.clear(screen.getByLabelText('Password'))
  await userEvent.clear(screen.getByLabelText('Type the password again'))
  await userEvent.type(screen.getByLabelText('Password'), PASSWORD)
  await userEvent.type(screen.getByLabelText('Type the password again'), 'something else')
  await userEvent.click(sendCode())
  // The mismatch is shown where it is: under the copy.
  const confirm = screen.getByLabelText('Type the password again')
  expect(confirm).toHaveAttribute('aria-invalid', 'true')
  expect(confirm).toHaveFocus()
  expect(screen.getByText(/The two passwords are not the same/)).toHaveAttribute(
    'id',
    'su-confirm-error',
  )
  expect(called('/v1/accounts')).toHaveLength(0)
})

it('one Show reveals the password and its copy together', async () => {
  renderScreen(<SignUp />)
  await pickRole()
  await fillDetails()
  await userEvent.click(screen.getByRole('button', { name: 'Show password' }))
  expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text')
  expect(screen.getByLabelText('Type the password again')).toHaveAttribute('type', 'text')
  expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute(
    'aria-controls',
    'su-password su-confirm',
  )
})

it('a password the server refuses is chosen again on the password step', async () => {
  serve((body) =>
    body.password === PASSWORD
      ? refusal(400, 'auth.password.too_common', 'VALIDATION')
      : json(200, TOKENS),
  )
  renderScreen(<SignUp />)
  await fillForm()
  await userEvent.type(await screen.findByLabelText('6-digit code'), '123456')
  expect(await screen.findByRole('alert')).toHaveTextContent('That password is too common')
  expect(readTokens()).toBeNull()

  await userEvent.type(screen.getByLabelText('New password'), 'a better passphrase')
  await userEvent.type(screen.getByLabelText('Type the password again'), 'a better passphrase')
  await userEvent.click(screen.getByRole('button', { name: 'Save password and sign in' }))
  await waitFor(() => expect(readTokens()?.access).toBe('A'))
  expect(bodyOf('/v1/auth/password/setup', 1)).toEqual({
    token: 'SETUP-1',
    password: 'a better passphrase',
  })
  expect(sessionStorage.getItem(ADDRESS_DUE)).toBe('1')
})

it('files the password under the chosen username on the password step [W9, § 7]', async () => {
  serve(() => refusal(400, 'auth.password.too_common', 'VALIDATION'))
  renderScreen(<SignUp />)
  await fillForm()
  await userEvent.type(await screen.findByLabelText('6-digit code'), '123456')
  await screen.findByLabelText('New password')
  const hidden = document.querySelector<HTMLInputElement>('input[name="username"][hidden]')
  expect(hidden?.value).toBe(USERNAME)
  expect(hidden).toHaveAttribute('autocomplete', 'username')
})

it('an expired setup token asks for a new code, and stores nothing', async () => {
  serve(() => refusal(401, 'auth.password.setup_expired', 'UNAUTHENTICATED'))
  renderScreen(<SignUp />)
  await fillForm()
  await userEvent.type(await screen.findByLabelText('6-digit code'), '123456')
  expect(
    await screen.findByText('That took too long. Send a new code to finish creating your account.'),
  ).toHaveAttribute('role', 'status')
  expect(screen.getByLabelText('6-digit code')).toHaveValue('')
  expect(called('/v1/auth/refresh')).toHaveLength(0)
  expect(readTokens()).toBeNull()
})

it('shows the server’s refusal of the account itself', async () => {
  fetchMock.mockImplementation(async () =>
    refusal(409, 'auth.otp.temporarily_unavailable', 'CONFLICT'),
  )
  renderScreen(<SignUp />)
  await fillForm()
  expect(await screen.findByRole('alert')).toHaveTextContent('temporarily unavailable')
  expect(screen.queryByLabelText('6-digit code')).toBeNull()
})

it('a wrong code is tied to the field, cleared, and the step stays', async () => {
  serve(undefined, () => refusal(400, 'auth.otp.not_valid', 'OTP_NOT_VALID'))
  renderScreen(<SignUp />)
  await fillForm()
  const code = await screen.findByLabelText('6-digit code')
  await userEvent.type(code, '111111')
  const error = await screen.findByText(translateMessage('en', 'auth.otp.not_valid'))
  expect(error).toHaveAttribute('id', 'code-error')
  expect(code).toHaveAttribute('aria-describedby', 'code-help code-error')
  expect(code).toHaveValue('')
  expect(readTokens()).toBeNull()
})

it('no connection keeps the code, with Try again', async () => {
  let first = true
  serve(undefined, () => {
    if (first) {
      first = false
      throw new TypeError('Failed to fetch')
    }
    return json(200, SETUP)
  })
  renderScreen(<SignUp />)
  await fillForm()
  const code = await screen.findByLabelText('6-digit code')
  await userEvent.type(code, '123456')
  await userEvent.click(await screen.findByRole('button', { name: en('auth_retry') }))
  await waitFor(() => expect(readTokens()?.access).toBe('A'))
  expect(called('/v1/auth/verify').map((c) => JSON.parse(c[1].body as string))).toEqual([
    { phone: '01711234567', code: '123456' },
    { phone: '01711234567', code: '123456' },
  ])
})

// ------------------------------------- already in use, after the code

describe('a number that already has an account', () => {
  it('says so only after the code, and goes on to that account’s password', async () => {
    serve(undefined, () =>
      json(200, { ...SETUP, password_setup_token: 'SETUP-OLD', existing_account: true }),
    )
    renderScreen(<SignUp />)
    await fillForm()
    const code = await screen.findByLabelText('6-digit code')
    expect(document.body).not.toHaveTextContent('already has an account')
    await userEvent.type(code, '123456')

    expect(
      await screen.findByText(/This number already has an account. You've confirmed it's yours/),
    ).toHaveAttribute('role', 'status')
    // The password chosen for the new account is not set on this one.
    expect(called('/v1/auth/password/setup')).toHaveLength(0)
    const hidden = document.querySelector<HTMLInputElement>('input[name="username"][hidden]')
    expect(hidden?.value).toBe('01711234567')

    await userEvent.type(screen.getByLabelText('New password'), 'the old account pass')
    await userEvent.type(screen.getByLabelText('Type the password again'), 'the old account pass')
    await userEvent.click(screen.getByRole('button', { name: 'Save password and sign in' }))
    await waitFor(() => expect(readTokens()?.access).toBe('A'))
    expect(bodyOf('/v1/auth/password/setup')).toEqual({
      token: 'SETUP-OLD',
      password: 'the old account pass',
    })
    // No new-account steps: the address step is not due.
    expect(sessionStorage.getItem(ADDRESS_DUE)).toBeNull()
  })

  it('says it of an email address too', async () => {
    serve(undefined, () => json(200, { ...SETUP, existing_account: true }))
    renderScreen(<SignUp />)
    await fillForm({ email: 'rina@example.com' })
    await userEvent.type(await screen.findByLabelText('6-digit code'), '123456')
    expect(await screen.findByText(/This email already has an account/)).toBeInTheDocument()
  })
})

// ------------------------------------------------ username [FR2.1] W1

describe('the username field', () => {
  it('sends the username trimmed, as typed, casing kept', async () => {
    serve()
    renderScreen(<SignUp />)
    await fillForm({ username: '  Rahim.Uddin  ' })
    await waitFor(() => expect(called('/v1/accounts')).toHaveLength(1))
    expect(bodyOf('/v1/accounts').username).toBe('Rahim.Uddin')
  })

  it('a blank username blocks the submit with its own message under the field', async () => {
    serve()
    renderScreen(<SignUp />)
    await fillForm({ username: '' })
    const field = screen.getByLabelText(en('signup_username_label'))
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(field).toHaveFocus()
    expect(screen.getByText(en('signup_username_required'))).toHaveAttribute('role', 'alert')
    expect(called('/v1/accounts')).toHaveLength(0)
  })

  it('whitespace alone is blank', async () => {
    serve()
    renderScreen(<SignUp />)
    await fillForm({ username: '   ' })
    expect(screen.getByText(en('signup_username_required'))).toBeInTheDocument()
    expect(called('/v1/accounts')).toHaveLength(0)
  })

  it('keeps its rule in sight while the hint speaks', async () => {
    renderScreen(<SignUp />)
    await pickRole()
    await fillDetails()
    const field = screen.getByLabelText(en('signup_username_label'))
    expect(field).toHaveAccessibleDescription(
      /English letters, numbers, _ and \. · starts with a letter/,
    )
  })

  it.each([
    [400, 'account.username.too_short'],
    [400, 'account.username.must_start_with_letter'],
    [400, 'account.username.reserved'],
    [409, 'account.username.unavailable'],
  ])('a %i %s lands under Username, and the rest of the form is kept', async (status, key) => {
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith('/v1/accounts') ? refusal(status, key, 'VALIDATION') : json(200, {}),
    )
    renderScreen(<SignUp />)
    await fillForm()
    const field = screen.getByLabelText(en('signup_username_label'))
    await waitFor(() => expect(field).toHaveAttribute('aria-invalid', 'true'))
    const alert = document.getElementById('su-username-error')
    expect(alert).toHaveAttribute('role', 'alert')
    expect(alert?.textContent).toBe(translateMessage('en', key))
    // Not in the banner, and every other field keeps its value.
    expect(document.querySelector('.auth2-note.error')).toBeNull()
    expect(field).toHaveValue(USERNAME)
    expect(screen.getByLabelText('Password')).toHaveValue(PASSWORD)
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByLabelText('Full name')).toHaveValue('Rina Akter')
    expect(screen.getByLabelText('Mobile number')).toHaveValue('01711234567')
  })

  it('any other refusal stays in the banner', async () => {
    fetchMock.mockImplementation(async () =>
      refusal(409, 'auth.otp.temporarily_unavailable', 'CONFLICT'),
    )
    renderScreen(<SignUp />)
    await fillForm()
    expect(await screen.findByRole('alert')).toHaveTextContent('temporarily unavailable')
    expect(screen.getByLabelText(en('signup_username_label'))).not.toHaveAttribute('aria-invalid')
  })

  it('puts the password manager on the username field, not on the contact', async () => {
    renderScreen(<SignUp />)
    await pickRole()
    const phone = await screen.findByLabelText('Mobile number')
    expect(phone).toHaveAttribute('autocomplete', 'tel-national')
    expect(phone).not.toHaveAttribute('name', 'username')
    await userEvent.click(screen.getByRole('button', { name: 'Email' }))
    const email = screen.getByLabelText('Email address')
    expect(email).toHaveAttribute('autocomplete', 'email')
    expect(email).not.toHaveAttribute('name', 'username')
    await userEvent.click(screen.getByRole('button', { name: 'Mobile number' }))
    await fillDetails()
    const username = screen.getByLabelText(en('signup_username_label'))
    expect(username).toHaveAttribute('autocomplete', 'username')
    expect(username).toHaveAttribute('name', 'username')
    expect(username).toHaveAttribute('autocapitalize', 'none')
    expect(username).toHaveAttribute('spellcheck', 'false')
  })

  it.each([
    ['unavailable', () => json(200, { status: 'unavailable' }), 'account_username_unavailable'],
    ['could not check', () => Promise.reject(new TypeError('offline')), 'username_could_not_check'],
  ])(
    'submission is never gated on the hint: it goes through while the hint says %s [FR3.2]',
    async (_name, lookup, hintKey) => {
      serve()
      const rest = fetchMock.getMockImplementation()!
      fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
        url.endsWith('/v1/accounts/username-availability') ? lookup() : rest(url, init),
      )
      renderScreen(<SignUp />)
      await pickRole()
      await fillDetails()
      await userEvent.type(screen.getByLabelText(en('signup_username_label')), USERNAME)
      expect(await screen.findByText(en(hintKey), {}, { timeout: 2000 })).toHaveAttribute(
        'role',
        'status',
      )
      await fillAccount({ username: '' })
      await waitFor(() => expect(called('/v1/accounts')).toHaveLength(1))
      expect(bodyOf('/v1/accounts').username).toBe(USERNAME)
      // The name goes in the lookup's body, never its URL [NFR3.1].
      const [url, init] = called('/v1/accounts/username-availability')[0]!
      expect(new URL(url as string, 'http://x').search).toBe('')
      expect(JSON.parse((init as RequestInit).body as string)).toEqual({ username: USERNAME })
    },
  )

  it('isUsernameKey takes every account.username key and nothing else', () => {
    expect(isUsernameKey('account.username.unavailable')).toBe(true)
    expect(isUsernameKey('account.username.bad_dot')).toBe(true)
    expect(isUsernameKey('account.contact.taken')).toBe(false)
    expect(isUsernameKey('auth.lookup.too_many')).toBe(false)
  })
})

// ------------------------------------------- Replace [FR2.2] W2, § 3.2

describe('the Replace step', () => {
  type VerifyAnswer = (body: Record<string, unknown>) => Response
  let verifies: VerifyAnswer[] = []
  const verifyBodies = () => called('/v1/auth/verify').map((c) => JSON.parse(c[1].body as string))

  /** `/v1/auth/verify` answers in order; the last one repeats. */
  function serveVerify(...answers: VerifyAnswer[]) {
    verifies = answers
    serve()
    const rest = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
      if (url.endsWith('/v1/auth/verify')) {
        const body = JSON.parse(init.body as string) as Record<string, unknown>
        const answer = verifies.length > 1 ? verifies.shift()! : verifies[0]!
        return answer(body)
      }
      return rest(url, init)
    })
  }

  const taken: VerifyAnswer = () =>
    json(409, {
      error: {
        code: 'CONFLICT',
        message_key: 'account.username.unavailable',
        retryable: false,
        // Nothing from the response beyond its key is ever shown [NFR1.4].
        details: { holder: 'someone_else_entirely' },
      },
    })
  const setup: VerifyAnswer = () => json(200, SETUP)
  const otp =
    (key: string): VerifyAnswer =>
    () =>
      refusal(400, key, 'OTP_NOT_VALID')

  async function toReplace(code = '123456') {
    renderScreen(<SignUp />)
    await fillForm()
    await userEvent.type(await screen.findByLabelText('6-digit code'), code)
    return screen.findByTestId('replace-username')
  }

  const replaceField = () => screen.getByLabelText(en('signup_username_label'))
  const continueReplace = () =>
    screen.getByRole('button', { name: en('auth_replace_username_continue') })

  async function replaceWith(name: string) {
    await userEvent.type(replaceField(), name)
    await userEvent.click(continueReplace())
  }

  afterEach(() => {
    vi.useRealTimers()
  })

  it('a 409 opens Replace, and the code step never shows it', async () => {
    serveVerify(taken, setup)
    const step = await toReplace()
    expect(step).toBeInTheDocument()
    expect(screen.queryByLabelText('6-digit code')).toBeNull()
    expect(screen.queryByText(translateMessage('en', 'account.username.unavailable'))).toBeNull()
    expect(document.activeElement).toBe(replaceField())
  })

  it('the body names the W1 username and nothing from the response', async () => {
    serveVerify(taken, setup)
    await toReplace()
    const body = screen.getByTestId('replace-username-body')
    expect(body).toHaveTextContent(en('auth_replace_username_body', USERNAME))
    expect(document.body.textContent).not.toContain('someone_else_entirely')
  })

  it('the retry sends the same code with the replacement, and signs in', async () => {
    serveVerify(taken, setup)
    await toReplace('123456')
    await replaceWith('  rahim_math ')
    await waitFor(() => expect(readTokens()?.access).toBe('A'))
    expect(verifyBodies()).toEqual([
      { phone: '01711234567', code: '123456' },
      { phone: '01711234567', code: '123456', username: 'rahim_math' },
    ])
    expect(bodyOf('/v1/auth/password/setup')).toEqual({ token: 'SETUP-1', password: PASSWORD })
  })

  it('a refused replacement stays on Replace, under the field', async () => {
    serveVerify(taken, () => refusal(400, 'account.username.too_short', 'VALIDATION'))
    await toReplace()
    await replaceWith('ab')
    const error = await screen.findByText(translateMessage('en', 'account.username.too_short'))
    expect(error).toHaveAttribute('id', 'replace-username-error')
    expect(screen.getByTestId('replace-username')).toBeInTheDocument()
  })

  it('a 429 stays on Replace, in the banner, with Continue still offered', async () => {
    serveVerify(taken, () => refusal(429, 'auth.lookup.too_many', 'CEILING'))
    await toReplace()
    await replaceWith('rahim_math')
    expect(await screen.findByText(translateMessage('en', 'auth.lookup.too_many'))).toBeVisible()
    expect(continueReplace()).toBeEnabled()
    expect(screen.queryByRole('button', { name: en('auth_retry') })).toBeNull()
  })

  it('no connection stays on Replace, and Retry resends the same request', async () => {
    let first = true
    serveVerify(taken, (body) => {
      if (first) {
        first = false
        throw new TypeError('Failed to fetch')
      }
      return json(200, { ...SETUP, echoed: body.username })
    })
    await toReplace()
    await replaceWith('rahim_math')
    await userEvent.click(await screen.findByRole('button', { name: en('auth_retry') }))
    await waitFor(() => expect(readTokens()?.access).toBe('A'))
    const bodies = verifyBodies()
    expect(bodies).toHaveLength(3)
    expect(bodies[2]).toEqual(bodies[1])
  })

  it.each([
    [90, true, ''],
    [20, false, '0:40'],
  ])(
    'an expired code on the retry, sent %i s earlier, shows why with the field empty (Resend open: %s)',
    async (secondsAgo, open, countdown) => {
      vi.useFakeTimers({ toFake: ['Date'] })
      const sentAt = new Date('2026-11-15T10:00:00Z').getTime()
      vi.setSystemTime(sentAt)
      serveVerify(taken, otp('auth.otp.expired'))
      await toReplace()
      vi.setSystemTime(sentAt + secondsAgo * 1000)
      await replaceWith('rahim_math')
      const code = await screen.findByLabelText('6-digit code')
      expect(screen.getByRole('alert')).toHaveTextContent(
        translateMessage('en', 'auth.otp.expired'),
      )
      expect(code).toHaveValue('')
      expect(screen.queryByTestId('replace-username')).toBeNull()
      const resend = screen.getByRole('button', { name: en('auth_resend') })
      if (open) {
        expect(resend).toBeEnabled()
      } else {
        expect(resend).toBeDisabled()
        expect(screen.getByText(en('auth_resend_in', countdown))).toBeInTheDocument()
      }
    },
  )

  it.each(['auth.otp.no_tries_left', 'auth.otp.not_valid'])(
    'after %s on the retry, the next verify sends only newly typed digits',
    async (key) => {
      serveVerify(taken, otp(key), setup)
      await toReplace('123456')
      await replaceWith('rahim_math')
      await userEvent.type(await screen.findByLabelText('6-digit code'), '654321')
      await waitFor(() => expect(readTokens()?.access).toBe('A'))
      const bodies = verifyBodies()
      expect(bodies[2]).toEqual({ phone: '01711234567', code: '654321' })
      expect(bodies[2]).not.toHaveProperty('username')
    },
  )

  it('after Back and a fresh 409, the retry sends the new digits, never the old ones', async () => {
    serveVerify(taken, taken, setup)
    await toReplace('111111')
    await userEvent.click(screen.getByRole('button', { name: en('web_auth_signup_back') }))
    // Back to the form: the held code and the held password are forgotten.
    expect(screen.getByLabelText('Password')).toHaveValue('')
    await userEvent.type(screen.getByLabelText('Password'), PASSWORD)
    await userEvent.type(screen.getByLabelText('Type the password again'), PASSWORD)
    await userEvent.click(sendCode())
    await userEvent.type(await screen.findByLabelText('6-digit code'), '222222')
    await screen.findByTestId('replace-username')
    await replaceWith('rahim_math')
    await waitFor(() => expect(verifyBodies()).toHaveLength(3))
    expect(verifyBodies()[2]).toEqual({
      phone: '01711234567',
      code: '222222',
      username: 'rahim_math',
    })
  })
})
