/**
 * Pieces the sign-in, sign-up and password screens share: the Phone |
 * Email choice, a password field, the one-time code step, and the hidden
 * username a password manager files a new password under.
 *
 * Nothing here decides anything. A wrong code, a refused password or an
 * unknown account is the server's answer, shown through its `message_key`.
 */
import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { ApiError } from '../../api/errors'
import { sixDigits } from '../../core/codes'
import { useT } from '../../i18n/i18n'
import type { IdentifierKind } from './identifier'

/** The seconds before "Send a new code" is offered again. */
export const RESEND_AFTER_S = 60

/** The text for any failure: the server's string, or the generic one. */
export function useFailureText(): (e: unknown) => string {
  const { t, message } = useT()
  return (e: unknown) =>
    e instanceof ApiError ? message(e.messageKey, e.details) : t('error_unexpected')
}

/** Phone | Email, as a two-button segmented control under a visible "Sign in with". */
export function KindToggle({
  kind,
  onKind,
  disabled,
}: {
  kind: IdentifierKind
  onKind: (kind: IdentifierKind) => void
  disabled?: boolean
}) {
  const { t } = useT()
  return (
    <div className="field">
      <span id="kind-label" className="label">
        {t('web_auth_kind_label')}
      </span>
      <div className="segmented" role="group" aria-labelledby="kind-label">
        {(['phone', 'email'] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            disabled={disabled}
            onClick={() => onKind(k)}
          >
            {t(k === 'phone' ? 'web_auth_kind_phone' : 'web_auth_kind_email')}
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * The input attributes for a phone number or an email address.
 *
 * @param purpose `username` where it names the account being signed into
 *   or created; `contact` where it is a number or address being added
 */
export function identifierInputProps(kind: IdentifierKind, purpose: 'username' | 'contact') {
  if (kind === 'phone')
    return {
      type: 'tel',
      inputMode: 'tel' as const,
      autoComplete: purpose === 'username' ? 'username' : 'tel-national',
    }
  return {
    type: 'email',
    inputMode: 'email' as const,
    autoComplete: purpose === 'username' ? 'username' : 'email',
    autoCapitalize: 'none',
    spellCheck: false,
  }
}

/** One labelled field with its help and error lines tied to the input. */
export function Field({
  id,
  label,
  help,
  error,
  children,
}: {
  id: string
  label: string
  help?: ReactNode
  error?: string | null
  /** The input; it receives the ids from {@link describedBy}. */
  children: ReactNode
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {help ? (
        <span id={`${id}-help`} className="help">
          {help}
        </span>
      ) : null}
      {error ? (
        <span id={`${id}-error`} className="field-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  )
}

/** `aria-describedby` for an input inside {@link Field}. */
export function describedBy(id: string, help: boolean, error: boolean): string | undefined {
  return (
    [help ? `${id}-help` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') ||
    undefined
  )
}

/** An open eye, for Show password. */
function EyeIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

/**
 * Show | Hide for one password, or for a new password and its copy
 * together (`controls` names both). Its name carries the visible word, so
 * a voice user who says "Show" reaches it [Auth-SignIn-M].
 */
export function RevealButton({
  shown,
  onToggle,
  controls,
  disabled,
}: {
  shown: boolean
  onToggle: () => void
  /** The id (or space-separated ids) of the field(s) it reveals. */
  controls: string
  disabled?: boolean
}) {
  const { t } = useT()
  return (
    <button
      type="button"
      className="auth2-ghost"
      aria-controls={controls}
      aria-label={t(shown ? 'web_auth_hide_password' : 'web_auth_show_password')}
      disabled={disabled}
      onClick={onToggle}
    >
      <EyeIcon />
      {t(shown ? 'web_auth_hide' : 'web_auth_show')}
    </button>
  )
}

/**
 * A password input. Its value is never logged and never stored.
 *
 * With `onToggleShown` it carries its own Show | Hide button (see
 * {@link RevealButton}); `shown` then decides whether the characters are
 * visible. Without it, it is the plain field it always was.
 */
export function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  invalid,
  describedBy: described,
  disabled,
  autoFocus,
  autofocusInSheet,
  inputRef,
  shown = false,
  onToggleShown,
  controls,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  autoComplete: 'current-password' | 'new-password'
  invalid?: boolean
  describedBy?: string
  disabled?: boolean
  autoFocus?: boolean
  /** Where a `Sheet` puts focus when it opens (`data-autofocus`). */
  autofocusInSheet?: boolean
  inputRef?: Ref<HTMLInputElement>
  /** Whether the characters show; only with a Show | Hide button or a shared one. */
  shown?: boolean
  /** Gives this field its own Show | Hide button. */
  onToggleShown?: () => void
  /** What that button reveals, when it is more than this field. */
  controls?: string
}) {
  const input = (
    <input
      ref={inputRef}
      id={id}
      name={id}
      type={shown ? 'text' : 'password'}
      autoComplete={autoComplete}
      autoCapitalize="none"
      spellCheck={false}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      aria-invalid={invalid ? true : undefined}
      aria-describedby={described}
      autoFocus={autoFocus}
      data-autofocus={autofocusInSheet ? true : undefined}
    />
  )
  if (!onToggleShown) return input
  return (
    <div className="auth2-reveal">
      {input}
      <RevealButton
        shown={shown}
        onToggle={onToggleShown}
        controls={controls ?? id}
        disabled={disabled}
      />
    </div>
  )
}

/**
 * The account a new password belongs to, for the browser's password
 * manager: a form that sets a password without a username field is
 * saved under nothing. Hidden from sight and from assistive technology.
 */
export function HiddenUsername({ value }: { value: string }) {
  return (
    <input
      type="text"
      name="username"
      autoComplete="username"
      value={value}
      readOnly
      hidden
      aria-hidden="true"
      tabIndex={-1}
    />
  )
}

/** Whole seconds until `at` (epoch ms), never below zero. */
export function secondsUntil(at: number, now = Date.now()): number {
  return Math.max(0, Math.ceil((at - now) / 1000))
}

/** Seconds as a clock, `m:ss`: 60 is `1:00`, 42 is `0:42`, 872 is `14:32`. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * The six-digit code field, which checks by itself after the sixth digit,
 * with "Send a new code" after a minute.
 *
 * It is one real input, labelled and marked `autocomplete="one-time-code"`
 * so the browser can offer the code from the SMS, laid over six boxes
 * that only draw what it holds. The boxes are hidden from assistive
 * technology; the input is what is read and typed into. Its help line
 * and any error are tied to it by `aria-describedby`.
 *
 * A refused code is cleared, so the next digit starts afresh. **No
 * connection is not a refusal**: the code is kept, with Try again, since
 * it was never checked (`Auth-States-M` state 4).
 *
 * The words never say whether an account exists; the owning screen's
 * heading carries "if this number has an account" where it applies.
 *
 * @param verify Spends the code; a rejection is shown and the field cleared.
 *   On success the parent moves on, so this step stays busy.
 * @param resend Asks for a new code
 * @param initialError Why the step is showing again, shown on mount
 *   [frontend-components § 2.2a]
 * @param resendAvailableAt When Resend opens (epoch ms), so a step shown
 *   again keeps the original send's pacing; by default a minute from now
 */
export function CodeEntry({
  verify,
  resend,
  initialError = null,
  resendAvailableAt,
  label,
  channel = 'phone',
  children,
}: {
  verify: (code: string) => Promise<void>
  resend: () => Promise<void>
  initialError?: string | null
  resendAvailableAt?: number
  /** The field's visible label; "Enter the code" unless the screen's heading says that. */
  label?: string
  /** How the code travelled, for the help line. */
  channel?: 'phone' | 'email'
  /** Extra buttons for the row under the field, such as "Change". */
  children?: ReactNode
}) {
  const { t } = useT()
  const failure = useFailureText()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(initialError)
  /** The code that met no connection, kept for Try again. */
  const [unsent, setUnsent] = useState<string | null>(null)
  const [resendIn, setResendIn] = useState(() =>
    resendAvailableAt === undefined ? RESEND_AFTER_S : secondsUntil(resendAvailableAt),
  )
  const codeRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (resendIn <= 0) return
    const timer = window.setTimeout(() => setResendIn((s) => s - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [resendIn])

  useEffect(() => {
    if (!busy) codeRef.current?.focus()
  }, [busy])

  async function submit(value: string) {
    setBusy(true)
    setError(null)
    setUnsent(null)
    try {
      await verify(value)
    } catch (e) {
      setError(failure(e))
      if (e instanceof ApiError && e.offline) setUnsent(value)
      else setCode('')
      setBusy(false)
    }
  }

  async function again() {
    setBusy(true)
    setError(null)
    setUnsent(null)
    try {
      await resend()
      setCode('')
      setResendIn(RESEND_AFTER_S)
    } catch (e) {
      setError(failure(e))
    } finally {
      setBusy(false)
    }
  }

  function onCode(value: string) {
    const digits = sixDigits(value)
    setCode(digits)
    setUnsent(null)
    // It checks by itself after the sixth digit, as on Android.
    if (digits.length === 6 && !busy) void submit(digits)
  }

  const cells = Array.from({ length: 6 }, (_, i) => (
    <span key={i} className={i === code.length && !busy ? 'on' : undefined}>
      {code[i] ?? ''}
    </span>
  ))
  const otpClass = ['auth2-otp', error && !unsent ? 'bad' : '', busy ? 'off' : '']
    .filter(Boolean)
    .join(' ')

  return (
    <>
      <div className="field">
        <label htmlFor="code">{label ?? t('auth_code_label')}</label>
        <div className={otpClass}>
          <div className="auth2-otp-cells" aria-hidden="true">
            {cells}
          </div>
          <input
            ref={codeRef}
            id="code"
            name="code"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            disabled={busy}
            onChange={(e) => onCode(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'code-help code-error' : 'code-help'}
          />
        </div>
        <span id="code-help" className="help">
          {t(channel === 'email' ? 'web_auth_code_help_email' : 'web_auth_code_help_phone')}
        </span>
        {error ? (
          <span id="code-error" className="field-error" role="alert">
            {error}
          </span>
        ) : null}
      </div>
      {busy ? (
        <div className="auth2-note ok" role="status">
          {t('auth_checking_code')}
        </div>
      ) : null}
      {unsent ? (
        <div className="auth2-actions">
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => void submit(unsent)}
          >
            {t('auth_retry')}
          </button>
        </div>
      ) : null}
      <div className="auth2-resend">
        <span>{resendIn > 0 ? t('auth_resend_in', clock(resendIn)) : null}</span>
        <button
          type="button"
          className="auth2-ghost"
          disabled={busy || resendIn > 0}
          onClick={() => void again()}
        >
          {t('auth_resend')}
        </button>
      </div>
      {children ? <div className="button-row">{children}</div> : null}
    </>
  )
}
