/**
 * Signing in, second step: a code from the authenticator app, or a
 * recovery code instead, for an account with two-step verification on
 * [Auth-TwoStep-M].
 *
 * The password has already been checked; what it bought is a five-minute
 * challenge that grants nothing by itself. **No token exists until this
 * step succeeds**, so nothing is stored before then, and a 401 here means
 * only that the challenge lapsed: the person starts again from the
 * sign-in form, the login they typed kept. The call is anonymous
 * (`finishSignIn`), so that 401 never reaches token renewal or sign-out.
 * (The code flow's own authenticator field is on its password step,
 * `ChoosePassword.tsx`.)
 *
 * The time left is shown and counted down, with a warning in the last
 * minute. It is the challenge's own lifetime as the server stated it; the
 * server still decides when it has lapsed.
 */
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { finishSignIn, type Schemas } from '../../api/endpoints'
import { ApiError } from '../../api/errors'
import { useT } from '../../i18n/i18n'
import { sixDigits } from '../../core/codes'
import { clock, secondsUntil } from './parts'

export interface Challenge {
  token: string
  /** Epoch milliseconds. */
  expiresAt: number
}

/** The seconds left at which the step warns that time is short. */
const WARN_AT_S = 60

export function MfaStep({
  challenge,
  who,
  onDone,
  onRestart,
}: {
  challenge: Challenge
  /** The login as typed on the form, shown as "Signing in as". */
  who?: string
  onDone: (tokens: Schemas['TokenResponse']) => void
  /** Back to the sign-in form; `expired` says why, for the notice there. */
  onRestart: (expired: boolean) => void
}) {
  const { t, message } = useT()
  const [recoveryMode, setRecoveryMode] = useState(false)
  const [code, setCode] = useState('')
  const [recovery, setRecovery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [locked, setLocked] = useState<string | null>(null)
  const [left, setLeft] = useState(() => secondsUntil(challenge.expiresAt))
  const codeRef = useRef<HTMLInputElement>(null)
  const recoveryRef = useRef<HTMLInputElement>(null)

  // The challenge lasts five minutes; when it lapses on screen, start again.
  useEffect(() => {
    const timer = window.setTimeout(
      () => onRestart(true),
      Math.max(0, challenge.expiresAt - Date.now()),
    )
    return () => window.clearTimeout(timer)
  }, [challenge, onRestart])

  useEffect(() => {
    const tick = window.setInterval(() => setLeft(secondsUntil(challenge.expiresAt)), 1000)
    return () => window.clearInterval(tick)
  }, [challenge])

  // Keep the cursor in the field being typed into, including after a
  // wrong code re-enables it.
  useEffect(() => {
    if (busy || locked) return
    if (recoveryMode) recoveryRef.current?.focus()
    else codeRef.current?.focus()
  }, [busy, locked, recoveryMode])

  async function submit(proof: { code: string } | { recovery_code: string }) {
    setBusy(true)
    setError(null)
    try {
      onDone(await finishSignIn(challenge.token, proof))
    } catch (e) {
      setBusy(false)
      if (!(e instanceof ApiError)) {
        setError(t('error_unexpected'))
        return
      }
      if (e.status === 401 || e.messageKey === 'mfa.challenge_expired') {
        onRestart(true)
        return
      }
      if (e.messageKey === 'mfa.locked') {
        setLocked(message(e.messageKey, e.details))
        return
      }
      if (e.messageKey === 'mfa.code_wrong' && 'recovery_code' in proof) {
        setError(t('web_mfa_recovery_wrong'))
        return
      }
      if ('code' in proof) setCode('')
      setError(message(e.messageKey, e.details))
    }
  }

  function onCode(value: string) {
    const digits = sixDigits(value)
    setCode(digits)
    // It checks by itself after the sixth digit, as the code steps do.
    if (digits.length === 6 && !busy) void submit({ code: digits })
  }

  function onRecovery(e: FormEvent) {
    e.preventDefault()
    const typed = recovery.trim().toUpperCase()
    if (typed) void submit({ recovery_code: typed })
  }

  const whoCard = who ? (
    <div className="auth2-who">
      <div className="grow">
        <span className="lbl">{t('web_auth_signing_in_as')}</span>
        <strong>{who}</strong>
      </div>
      <span className="auth2-timer" role="timer" aria-label={t('web_auth_time_left', clock(left))}>
        {t('web_auth_time_left', clock(left))}
      </span>
    </div>
  ) : null

  if (locked)
    return (
      <div>
        <p className="auth2-over">{t('web_mfa_title')}</p>
        <h1>{t('web_mfa_locked_title')}</h1>
        {whoCard}
        <div className="auth2-note warn" role="alert">
          {locked}
        </div>
        <p className="auth2-small">{t('web_mfa_locked_hint')}</p>
        <div className="auth2-actions">
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => onRestart(false)}
          >
            {t('web_mfa_start_again')}
          </button>
        </div>
      </div>
    )

  const errorLine = (id: string) =>
    error ? (
      <span id={id} className="field-error" role="alert">
        {error}
      </span>
    ) : null

  return (
    <div>
      <p className="auth2-over">{t('web_mfa_title')}</p>
      <h1>{recoveryMode ? t('web_mfa_recovery_title') : t('web_mfa_signin_title')}</h1>
      <p className="auth2-lead">
        {recoveryMode ? t('web_mfa_recovery_body') : t('web_mfa_signin_body')}
      </p>
      {whoCard}
      {left <= WARN_AT_S ? (
        <div className="auth2-note warn" role="status">
          {t('web_auth_time_short')}
        </div>
      ) : null}
      {recoveryMode ? (
        <form onSubmit={onRecovery} noValidate>
          <div className="field">
            <label htmlFor="mfa-recovery">{t('web_mfa_recovery_label')}</label>
            <input
              ref={recoveryRef}
              id="mfa-recovery"
              name="recovery_code"
              className="mono recovery-input"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="ABCDE-FGHJK"
              maxLength={24}
              value={recovery}
              disabled={busy}
              onChange={(e) => setRecovery(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={
                error ? 'mfa-recovery-help mfa-recovery-error' : 'mfa-recovery-help'
              }
            />
            <span id="mfa-recovery-help" className="help">
              {t('web_mfa_recovery_help')}
            </span>
            {errorLine('mfa-recovery-error')}
          </div>
          <div className="auth2-actions">
            <button
              type="submit"
              className="btn btn-primary btn-block"
              disabled={busy || !recovery.trim()}
            >
              {busy ? t('auth_checking_code') : t('auth_verify')}
            </button>
          </div>
        </form>
      ) : (
        <div className="field">
          <label htmlFor="mfa-code">{t('web_mfa_code_label')}</label>
          <div className={error ? 'auth2-otp bad' : busy ? 'auth2-otp off' : 'auth2-otp'}>
            <div className="auth2-otp-cells" aria-hidden="true">
              {Array.from({ length: 6 }, (_, i) => (
                <span key={i} className={i === code.length && !busy ? 'on' : undefined}>
                  {code[i] ?? ''}
                </span>
              ))}
            </div>
            <input
              ref={codeRef}
              id="mfa-code"
              name="totp"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              disabled={busy}
              onChange={(e) => onCode(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'mfa-code-help mfa-code-error' : 'mfa-code-help'}
            />
          </div>
          <span id="mfa-code-help" className="help">
            {busy ? t('auth_checking_code') : t('web_mfa_code_help')}
          </span>
          {errorLine('mfa-code-error')}
        </div>
      )}
      <div className="auth2-actions">
        <button
          type="button"
          className="btn btn-text btn-block"
          disabled={busy}
          onClick={() => {
            setRecoveryMode((r) => !r)
            setError(null)
          }}
        >
          {recoveryMode ? t('web_mfa_use_app') : t('web_mfa_use_recovery')}
        </button>
      </div>
      <p className="auth2-small auth2-center">{t('web_mfa_challenge_time')}</p>
      <div className="auth2-actions">
        <button
          type="button"
          className="btn btn-outline btn-block"
          onClick={() => onRestart(false)}
        >
          {t('web_mfa_start_again')}
        </button>
      </div>
    </div>
  )
}
