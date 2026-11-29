/**
 * Sign in with a username, a mobile number or an email address, typed in
 * one field, and a password [FR4.1] [FR4.2] [Auth-SignIn-M/D].
 *
 * The client never classifies what was typed: it checks only that the
 * field is not blank and sends it trimmed, as typed, as `login`; no
 * shape check, no `phone` or `email` key [FR11.3] [NFR1.2]. An
 * `email.invalid` (a login with an `@` that is no address) is shown
 * under the field; every other refusal under the password.
 *
 * Nothing typed is handed to the code flow: its links carry no route
 * state, which the browser would keep in `history.state` [functional-spec
 * § 1 defect 6] [NFR3.3].
 *
 * A wrong password, an unknown account and an account that has no
 * password yet get the same answer from the server
 * (`auth.password.wrong`) [D-33], and the same words here. **One** way
 * to the code flow (`PasswordCode.tsx`) sits under the form at all
 * times, "Get a code instead": it covers a forgotten password and a
 * first sign-in alike.
 *
 * The password has Show | Hide, which matters on a Bangla keyboard. A
 * refusal moves focus to the field it concerns.
 *
 * For an account with two-step verification on, the password yields a
 * challenge instead of tokens, and an authenticator code follows
 * (`MfaStep.tsx`); the session starts only after that.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { signInWithPassword, type Schemas, type VerifyResponse } from '../../api/endpoints'
import { ApiError, UNEXPECTED_KEY } from '../../api/errors'
import { useT } from '../../i18n/i18n'
import { useSession } from '../../session/session'
import { MailIcon } from '../../ui/icons'
import { AuthFrame } from './AuthFrame'
import { MfaStep, type Challenge } from './MfaStep'
import { describedBy, Field, PasswordInput, useFailureText } from './parts'

/** The challenge's lifetime when an older server does not say. */
const CHALLENGE_S = 300

export function SignIn() {
  const { t } = useT()
  const failure = useFailureText()
  const { signIn } = useSession()
  const [challenge, setChallenge] = useState<Challenge | null>(null)
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [shown, setShown] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** Why the form is showing again, when the second step lapsed. */
  const [notice, setNotice] = useState<string | null>(null)
  const loginRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  /** Where focus goes once a refusal is on screen. */
  const [focusAfter, setFocusAfter] = useState<'login' | 'password' | null>(null)

  useEffect(() => {
    document.title = `${t('auth_verify')} · ShikkhokPlus`
  }, [t])

  // A refusal moves focus to the field it concerns, whose description
  // names it, so the keyboard is not left on a disabled button.
  useEffect(() => {
    if (busy || !focusAfter) return
    ;(focusAfter === 'login' ? loginRef : passwordRef).current?.focus()
    setFocusAfter(null)
  }, [busy, focusAfter])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setLoginError(null)
    setError(null)
    setNotice(null)
    const typed = login.trim()
    // Non-blank is the only condition: no shape check, no classification.
    // Sign in stays disabled until then, as on Android.
    if (!typed) return
    if (!password) {
      setError(t('web_auth_password_required'))
      setFocusAfter('password')
      return
    }
    setBusy(true)
    try {
      const answer = await signInWithPassword(typed, password)
      setPassword('')
      if (answer.mfa_required && answer.mfa_challenge) {
        // No token yet: nothing is stored until the second step succeeds.
        const lifetime = answer.mfa_expires_in ?? CHALLENGE_S
        setChallenge({ token: answer.mfa_challenge, expiresAt: Date.now() + lifetime * 1000 })
        setBusy(false)
        return
      }
      signIn(tokensFrom(answer))
    } catch (err) {
      if (err instanceof ApiError && err.messageKey === 'email.invalid') {
        setLoginError(failure(err))
        setFocusAfter('login')
      } else {
        setError(failure(err))
        setFocusAfter('password')
      }
      setPassword('')
      setBusy(false)
    }
  }

  const restart = useCallback(
    (expired: boolean) => {
      setNotice(expired ? t('web_auth_mfa_expired') : null)
      setError(null)
      setChallenge(null)
    },
    [t],
  )

  if (challenge)
    return (
      <AuthFrame back={{ label: t('web_auth_back_to_signin'), onClick: () => restart(false) }}>
        <MfaStep
          key={challenge.token}
          challenge={challenge}
          who={login.trim()}
          onDone={signIn}
          onRestart={restart}
        />
      </AuthFrame>
    )

  return (
    <AuthFrame>
      <form onSubmit={onSubmit} noValidate>
        <h1>{t('web_auth_signin_title')}</h1>
        <p className="auth2-lead">{t('web_auth_signin_body')}</p>
        {notice ? (
          <div className="auth2-note" role="status">
            {notice}
          </div>
        ) : null}
        <Field id="login" label={t('auth_login_label')} error={loginError}>
          <input
            ref={loginRef}
            id="login"
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={login}
            disabled={busy}
            onChange={(e) => setLogin(e.target.value)}
            aria-invalid={loginError ? true : undefined}
            aria-describedby={describedBy('login', false, Boolean(loginError))}
            autoFocus
          />
        </Field>
        <Field id="password" label={t('web_auth_password_label')} help={t('web_auth_show_hint')}>
          <PasswordInput
            id="password"
            inputRef={passwordRef}
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
            invalid={Boolean(error)}
            describedBy={error ? 'password-help signin-error' : 'password-help'}
            disabled={busy}
            shown={shown}
            onToggleShown={() => setShown((s) => !s)}
          />
        </Field>
        {error ? (
          <div id="signin-error" className="auth2-note error" role="alert">
            {error}
          </div>
        ) : null}
        <div className="auth2-actions">
          <button
            type="submit"
            className="btn btn-primary btn-block"
            disabled={busy || !login.trim()}
          >
            {busy ? t('web_auth_signing_in') : t('auth_verify')}
          </button>
        </div>
      </form>

      <div className="auth2-or">{t('web_auth_or')}</div>
      <Link to="/signin/code" className="btn btn-outline btn-block">
        <MailIcon />
        {t('web_auth_code_instead')}
      </Link>
      <p className="auth2-small auth2-center">{t('web_auth_code_instead_hint')}</p>

      <p className="auth2-foot">
        {t('auth_new_here')} <Link to="/signup">{t('auth_create_account')}</Link>
      </p>
    </AuthFrame>
  )
}

/**
 * The token pair from an answer that needs no second step.
 *
 * @throws ApiError `error.unexpected` when a token is missing, rather
 *   than storing a half session
 */
function tokensFrom(answer: VerifyResponse): Schemas['TokenResponse'] {
  const { access_token, refresh_token, expires_in } = answer
  if (!access_token || !refresh_token || typeof expires_in !== 'number')
    throw new ApiError(200, 'UNEXPECTED', UNEXPECTED_KEY, false)
  return { access_token, refresh_token, expires_in }
}
