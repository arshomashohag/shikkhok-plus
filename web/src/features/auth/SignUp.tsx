/**
 * Create an account, in steps [Auth-SignUp-Role-M, -Details-M, -Code-M,
 * Auth-Username-M, -Address-M, Auth-SignUp-D]:
 *
 * 1. **Who it's for** — Teacher, Coaching centre, Student or Guardian,
 *    with **no default**: a student who does not notice the choice must
 *    not get a teacher account [audit A4].
 * 2. **Name and number** — the name, and a mobile number or an email.
 * 3. **Username and password.**
 * 4. **The code** sent to the number or address.
 * 5. **Address, optional**, with "Skip for now" (`SignUpAddress.tsx`,
 *    shown by `App` once the account exists and is signed in).
 *
 * The board draws the username after the code. The sign-up route takes
 * the username with the form, before any code is sent (`SignupRequest`
 * requires it), so here it is asked for just before the code. Everything
 * else is in the board's order.
 *
 * Each step is in the address (`?step=details`, …; `stepUrl.ts`), so the
 * browser's Back goes back one step. Only the step's name is: nothing
 * typed ever enters the URL or route state.
 *
 * **Already in use, after the code only** (owner decision 2026-11-29).
 * The sign-up route answers every number alike [C-07]; only once the
 * person has typed back the code sent to it does verify say
 * `existing_account: true`. Then the form was discarded, the code signed
 * in to that account, and this screen says so calmly and carries on to
 * the code flow's password step for it. The new-account steps (the held
 * password, the address) do not run. Nothing before the code reveals
 * whether a number has an account, so the earlier "already added"
 * lookup, which told anyone typing a number whether a teacher recorded
 * it, is gone (Decisions #2).
 *
 * **The username** [FR2.1] [W1] is sent trimmed; blank is the only rule
 * the client holds. Its hint asks the server, after a pause, whether the
 * name could be had; it is guidance only and never stands between the
 * person and Send code [FR3.2].
 *
 * **Replace** [FR2.2] [W2]. If the name is taken while the code is being
 * confirmed, verify answers `409 account.username.unavailable`. This
 * screen keeps the code in a ref (memory only), swaps the code step for
 * the Replace step, and retries the verify with the same code and the
 * new name. A spent or expired code brings the code step back with its
 * message and the original send's Resend pacing.
 *
 * **The password is held in memory only**, in a ref, between its step and
 * the setup call: never in storage, never in the URL or route state, and
 * dropped as soon as it has been sent (or the person goes back). If the
 * server refuses it then — too common, say — the person chooses another
 * on the code flow's password step with the same token.
 *
 * Validation here is **format only** — a name present, a number's or an
 * address's shape, a password's length and that the two copies match.
 * Whether the account may sign up is the server's decision, shown
 * through its `message_key`. A failed check moves focus to the first
 * field it names.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import {
  checkUsername,
  issueCode,
  setUpPassword,
  signUp,
  verifyCode,
  type Identifier,
  type VerifyResponse,
} from '../../api/endpoints'
import { ApiError } from '../../api/errors'
import { useT } from '../../i18n/i18n'
import { markAddressStepDue } from '../../session/onboarding'
import { useSession } from '../../session/session'
import { BuildingIcon, GraduationIcon, TeacherIcon, UsersIcon } from '../../ui/icons'
import { AuthFrame, StepHead } from './AuthFrame'
import { ChoosePassword, setupFrom, setupLapsed, type PasswordSetup } from './ChoosePassword'
import {
  invalidKey,
  newPasswordProblem,
  readIdentifier,
  shownIdentifier,
  type IdentifierKind,
} from './identifier'
import {
  CodeEntry,
  describedBy,
  Field,
  identifierInputProps,
  KindToggle,
  PasswordInput,
  RESEND_AFTER_S,
  useFailureText,
} from './parts'
import { isCodeSpent, isNameTakenMeanwhile, ReplaceUsernameStep } from './ReplaceUsernameStep'
import { useStepInUrl } from './stepUrl'
import { UsernameField } from './username/UsernameField'
import { useUsernameAvailability } from './username/useUsernameAvailability'

export type Role = 'teacher' | 'coaching' | 'student' | 'guardian'
type FieldName = 'centre' | 'name' | 'identifier' | 'username'

/** The steps, as the address names them. Replace belongs to the code step. */
type UrlStep = 'role' | 'details' | 'account' | 'code' | 'password'
const ORDER: readonly UrlStep[] = ['role', 'details', 'account', 'code', 'password']

/** Every sign-up step, the address step included. */
export const SIGNUP_STEPS = 5

const ROLES: readonly Role[] = ['teacher', 'coaching', 'student', 'guardian']

/**
 * Whether a server refusal of the account belongs under Username: every
 * `account.username.*` key, the 409 `unavailable` included [FR2.1].
 */
export function isUsernameKey(messageKey: string): boolean {
  return messageKey.startsWith('account.username.')
}

type Step =
  | { step: 'role' }
  | { step: 'details' }
  | { step: 'account' }
  | {
      step: 'code'
      identifier: Identifier
      sentTo: string
      notice: string | null
      /** Bumped each time the step is shown again, so its field starts fresh. */
      round: number
      /** When the current code was sent (epoch ms), for Resend's pacing. */
      sentAt: number
      /** Why the step is showing again, after a Replace retry spent the code. */
      error: string | null
    }
  | {
      step: 'replace'
      identifier: Identifier
      sentTo: string
      sentAt: number
      /** The username typed on its step, which the body names. */
      name: string
    }
  | {
      step: 'choose'
      identifier: Identifier
      sentTo: string
      sentAt: number
      setup: PasswordSetup
      error: string | null
      /** The number already had an account: no address step follows. */
      existing: boolean
    }

function urlStepOf(step: Step): UrlStep {
  if (step.step === 'replace') return 'code'
  if (step.step === 'choose') return 'password'
  return step.step
}

const ROLE_ICONS = {
  teacher: TeacherIcon,
  coaching: BuildingIcon,
  student: GraduationIcon,
  guardian: UsersIcon,
} as const

/** A role's name, as the cards and the badge show it. */
function roleNameKey(role: Role): string {
  return role === 'coaching' ? 'web_auth_role_coaching' : `signup_role_${role}`
}

/** The first field, in screen order, that a check refused. */
const FIELD_ORDER: readonly FieldName[] = ['centre', 'name', 'identifier', 'username']

function focusFirst(errors: Partial<Record<string, string>>, ids: Record<string, string>) {
  const first = [...FIELD_ORDER, 'password', 'confirm'].find((f) => errors[f])
  if (first) document.getElementById(ids[first] ?? '')?.focus()
}

const FIELD_IDS: Record<string, string> = {
  centre: 'su-centre',
  name: 'su-name',
  identifier: 'su-identifier',
  username: 'su-username',
  password: 'su-password',
  confirm: 'su-confirm',
}

export function SignUp() {
  const { t } = useT()
  const failure = useFailureText()
  const { signIn } = useSession()
  const navigate = useNavigate()
  const [step, setStep] = useState<Step>({ step: 'role' })
  const [role, setRole] = useState<Role | null>(null)
  const [kind, setKind] = useState<IdentifierKind>('phone')
  const [values, setValues] = useState<Record<FieldName, string>>({
    centre: '',
    name: '',
    identifier: '',
    username: '',
  })
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [shown, setShown] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /** The chosen password, from its step until it is sent. Memory only. */
  const held = useRef<string | null>(null)
  /**
   * The code verify accepted before saying the name was taken, held for
   * the Replace retry. Memory only: never state, route state or storage.
   */
  const heldCode = useRef<string | null>(null)
  /** The username the account is being created with, for the password manager. */
  const chosenName = useRef<string>('')
  const availability = useUsernameAvailability(checkUsername)
  const roleRefs = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    document.title = `${t('signup_title')} · ShikkhokPlus`
  }, [t])

  // Leaving the screen drops it too.
  useEffect(
    () => () => {
      held.current = null
      heldCode.current = null
    },
    [],
  )

  const set = (name: FieldName) => (e: { target: { value: string } }) => {
    setValues((v) => ({ ...v, [name]: e.target.value }))
    setErrors((x) => ({ ...x, [name]: undefined }))
  }

  /** A username edit: the old refusal stops applying, and the hint re-checks. */
  function onUsernameChange(value: string) {
    setValues((v) => ({ ...v, username: value }))
    setErrors((e) => ({ ...e, username: undefined }))
    availability.edited(value)
  }

  /** Back to a step before the code: forget the held password and code [W2 step 7]. */
  const backTo = useCallback((to: 'role' | 'details' | 'account') => {
    held.current = null
    heldCode.current = null
    setFormError(null)
    setStep({ step: to })
  }, [])

  // The browser's Back: one step back. From the password step, back to a
  // fresh code field (the code is spent; Resend is there).
  useStepInUrl(urlStepOf(step), ORDER, (to) => {
    if (to === 'role' || to === 'details' || to === 'account') backTo(to)
    else if (to === 'code' && step.step === 'choose')
      setStep({
        step: 'code',
        identifier: step.identifier,
        sentTo: step.sentTo,
        notice: null,
        round: Date.now(),
        sentAt: step.sentAt,
        error: null,
      })
  })

  // A step that needs what an earlier one holds is never shown without it.
  useEffect(() => {
    if (step.step !== 'role' && role === null) setStep({ step: 'role' })
  }, [step.step, role])

  function onRoleKey(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const delta =
      e.key === 'ArrowDown' || e.key === 'ArrowRight'
        ? 1
        : e.key === 'ArrowUp' || e.key === 'ArrowLeft'
          ? -1
          : 0
    if (!delta) return
    e.preventDefault()
    const next = (index + delta + ROLES.length) % ROLES.length
    setRole(ROLES[next] ?? null)
    roleRefs.current[next]?.focus()
  }

  function onDetails(e: FormEvent) {
    e.preventDefault()
    const next: Partial<Record<FieldName, string>> = {}
    if (role === 'coaching' && !values.centre.trim()) next.centre = t('signup_centre_name_required')
    if (!values.name.trim()) next.name = t('signup_name_required')
    if (!readIdentifier(kind, values.identifier)) next.identifier = t(invalidKey(kind))
    setErrors(next)
    if (Object.keys(next).length) {
      focusFirst(next, FIELD_IDS)
      return
    }
    setStep({ step: 'account' })
  }

  async function onAccount(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    const identifier = readIdentifier(kind, values.identifier)
    if (!identifier || role === null) {
      setStep({ step: role === null ? 'role' : 'details' })
      return
    }
    const next: Partial<Record<string, string>> = {}
    // Non-blank is the only username rule the client holds [FR11.3].
    if (!values.username.trim()) next.username = t('signup_username_required')
    const problem = newPasswordProblem(password, confirm)
    if (problem === 'web_auth_password_mismatch')
      next.confirm = t('web_auth_password_mismatch_show')
    else if (problem) next.password = t(problem)
    setErrors({ username: next.username })
    setPasswordError(next.password ?? null)
    setConfirmError(next.confirm ?? null)
    if (Object.keys(next).length) {
      focusFirst(next, FIELD_IDS)
      return
    }
    setBusy(true)
    try {
      // The address is asked for once the account exists (step 5).
      const created = await signUp({
        role,
        self_name: values.name.trim(),
        username: values.username.trim(),
        ...identifier,
        ...(role === 'coaching' ? { centre_name: values.centre.trim() } : {}),
      })
      // From here the password lives only in the ref, until it is sent.
      held.current = password
      chosenName.current = values.username.trim()
      setPassword('')
      setConfirm('')
      setStep({
        step: 'code',
        identifier,
        sentTo: created.code_sent_to || shownIdentifier(identifier),
        notice: null,
        round: 0,
        sentAt: Date.now(),
        error: null,
      })
    } catch (err) {
      // A username refusal lands under the field; everything typed stays.
      if (err instanceof ApiError && isUsernameKey(err.messageKey)) {
        setErrors((x) => ({ ...x, username: failure(err) }))
        document.getElementById(FIELD_IDS.username ?? '')?.focus()
      } else setFormError(failure(err))
    } finally {
      setBusy(false)
    }
  }

  /**
   * Spend the code from the code step. A name taken meanwhile is not a
   * failure of the code: the code is held, Replace opens, and this
   * resolves, so the code step never shows the 409 [W2 step 4].
   */
  async function verify(identifier: Identifier, sentTo: string, sentAt: number, code: string) {
    let answer: VerifyResponse
    try {
      answer = await verifyCode(identifier, code)
    } catch (err) {
      if (!isNameTakenMeanwhile(err)) throw err
      heldCode.current = code
      setStep({ step: 'replace', identifier, sentTo, sentAt, name: values.username.trim() })
      return
    }
    await finish(identifier, sentTo, sentAt, answer)
  }

  /**
   * Retry the verify with the held code and the replacement name. A spent
   * or expired code forgets the held one and shows the code step again,
   * with why and the original Resend pacing; every other refusal is the
   * Replace step's to show [W2 step 6].
   */
  async function verifyWithReplacement(
    identifier: Identifier,
    sentTo: string,
    sentAt: number,
    username: string,
  ) {
    const code = heldCode.current ?? ''
    let answer: VerifyResponse
    try {
      answer = await verifyCode(identifier, code, username)
    } catch (err) {
      if (!isCodeSpent(err)) throw err
      heldCode.current = null
      setStep({
        step: 'code',
        identifier,
        sentTo,
        notice: null,
        round: Date.now(),
        sentAt,
        error: failure(err),
      })
      return
    }
    heldCode.current = null
    chosenName.current = username
    await finish(identifier, sentTo, sentAt, answer)
  }

  /** A brand-new account is signed in; its address step comes next. */
  const signInNew = useCallback(
    (tokens: Parameters<typeof signIn>[0]) => {
      markAddressStepDue()
      signIn(tokens)
    },
    [signIn],
  )

  /**
   * After the code: an account that already existed goes to its password
   * step, with the calm notice; a new one has the held password set with
   * the token the code bought.
   */
  async function finish(
    identifier: Identifier,
    sentTo: string,
    sentAt: number,
    answer: VerifyResponse,
  ) {
    if (answer.existing_account) {
      // The form was discarded; the password chosen for it is not this
      // account's to set without the person choosing it for this account.
      held.current = null
      setStep({
        step: 'choose',
        identifier,
        sentTo,
        sentAt,
        setup: setupFrom(answer, identifier),
        error: null,
        existing: true,
      })
      return
    }
    const setup = setupFrom(answer, identifier, chosenName.current || undefined)
    const chosen = held.current
    if (setup.mfaRequired || chosen === null) {
      held.current = null
      setStep({ step: 'choose', identifier, sentTo, sentAt, setup, error: null, existing: false })
      return
    }
    try {
      const tokens = await setUpPassword({ token: setup.token, password: chosen })
      held.current = null
      signInNew(tokens)
    } catch (err) {
      held.current = null
      if (setupLapsed(err)) {
        setStep({
          step: 'code',
          identifier,
          sentTo,
          notice: t('web_auth_setup_expired_resend'),
          round: Date.now(),
          // As before this unit: the step shown again paces a fresh minute.
          sentAt: Date.now(),
          error: null,
        })
        return
      }
      // Refused on policy (too common, say): choose another with the same token.
      setStep({
        step: 'choose',
        identifier,
        sentTo,
        sentAt,
        setup,
        error: failure(err),
        existing: false,
      })
    }
  }

  // The setup token lapsed on the password step: a new code buys a new one.
  const restart = useCallback(
    (expired: boolean) =>
      setStep((current) =>
        current.step === 'choose'
          ? {
              step: 'code',
              identifier: current.identifier,
              sentTo: current.sentTo,
              notice: expired ? t('web_auth_setup_expired_resend') : null,
              round: Date.now(),
              // As before this unit: the step shown again paces a fresh minute.
              sentAt: Date.now(),
              error: null,
            }
          : current,
      ),
    [t],
  )

  const head = (n: number) => (
    <StepHead step={n} of={SIGNUP_STEPS} label={t('web_auth_signup_step', n, SIGNUP_STEPS)} />
  )
  const roleBadge = role ? (
    <div className="auth2-chip">
      <span className="auth2-badge">{t('web_auth_role_badge', t(roleNameKey(role)))}</span>
      <button type="button" className="btn btn-text btn-small" onClick={() => backTo('role')}>
        {t('auth_change')}
      </button>
    </div>
  ) : null
  const footer = (
    <p className="auth2-foot">
      {t('signup_have_account')} <Link to="/signin">{t('web_auth_sign_in_link')}</Link>
    </p>
  )

  if (step.step === 'choose') {
    const { setup, error, existing, identifier, sentTo } = step
    const phone = 'phone' in identifier
    return (
      <AuthFrame>
        <ChoosePassword
          key={setup.token}
          setup={setup}
          who={phone ? shownIdentifier(identifier) : sentTo}
          initialError={error}
          notice={
            existing
              ? t(phone ? 'web_auth_signup_existing_phone' : 'web_auth_signup_existing_email')
              : null
          }
          onDone={existing ? signIn : signInNew}
          onRestart={restart}
        />
      </AuthFrame>
    )
  }

  if (step.step === 'replace') {
    const { identifier, sentTo, sentAt, name } = step
    return (
      <AuthFrame back={{ label: t('web_auth_back'), onClick: () => backTo('account') }}>
        {head(4)}
        <ReplaceUsernameStep
          name={name}
          submit={(username) => verifyWithReplacement(identifier, sentTo, sentAt, username)}
          onBack={() => backTo('account')}
        />
      </AuthFrame>
    )
  }

  if (step.step === 'code') {
    const { identifier, sentTo, notice, round, sentAt, error } = step
    const phone = 'phone' in identifier
    return (
      <AuthFrame back={{ label: t('web_auth_back'), onClick: () => backTo('account') }}>
        {head(4)}
        <h1>{t(phone ? 'web_auth_signup_confirm_phone' : 'web_auth_signup_confirm_email')}</h1>
        <p className="auth2-lead">
          {t(phone ? 'web_auth_signup_sent_phone' : 'web_auth_signup_sent_email')}{' '}
          <strong>{phone ? shownIdentifier(identifier) : sentTo}</strong>.{' '}
          <button
            type="button"
            className="btn btn-text btn-small"
            onClick={() => backTo('details')}
          >
            {t(phone ? 'web_auth_change_number' : 'web_auth_change_email')}
          </button>
        </p>
        {notice ? (
          <div className="auth2-note" role="status">
            {notice}
          </div>
        ) : null}
        <CodeEntry
          key={round}
          label={t('web_auth_code_field')}
          channel={phone ? 'phone' : 'email'}
          initialError={error}
          resendAvailableAt={sentAt + RESEND_AFTER_S * 1000}
          verify={(code) => verify(identifier, sentTo, sentAt, code)}
          resend={async () => {
            await issueCode(identifier)
            // A new code: Replace, if it comes, paces from this one.
            setStep((s) => (s.step === 'code' ? { ...s, sentAt: Date.now() } : s))
          }}
        />
      </AuthFrame>
    )
  }

  const input = (
    name: FieldName,
    label: string,
    props: Record<string, unknown> = {},
    help?: string,
  ) => (
    <Field id={FIELD_IDS[name] ?? name} label={label} help={help} error={errors[name]}>
      <input
        id={FIELD_IDS[name]}
        value={values[name]}
        onChange={set(name)}
        disabled={busy}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={describedBy(
          FIELD_IDS[name] ?? name,
          Boolean(help),
          Boolean(errors[name]),
        )}
        {...props}
      />
    </Field>
  )

  if (step.step === 'account' && role) {
    const identifier = readIdentifier(kind, values.identifier)
    const shownId = identifier ? shownIdentifier(identifier) : values.identifier.trim()
    return (
      <AuthFrame back={{ label: t('web_auth_back'), onClick: () => backTo('details') }}>
        <form onSubmit={onAccount} noValidate>
          {head(3)}
          <h1>{t('web_auth_signup_account_title')}</h1>
          <p className="auth2-lead">{t('web_auth_signup_account_body', shownId)}</p>
          {/* The hint is guidance; Send code is never gated on it [FR3.2]. */}
          <UsernameField
            id="su-username"
            label={t('signup_username_label')}
            help={t('web_auth_username_rule')}
            value={values.username}
            onChange={onUsernameChange}
            availability={availability.state}
            error={errors.username}
            disabled={busy}
          />
          <Field
            id="su-password"
            label={t('web_auth_password_label')}
            help={t('web_auth_password_rule')}
            error={passwordError}
          >
            <PasswordInput
              id="su-password"
              value={password}
              onChange={(v) => {
                setPassword(v)
                setPasswordError(null)
              }}
              autoComplete="new-password"
              invalid={Boolean(passwordError)}
              describedBy={describedBy('su-password', true, Boolean(passwordError))}
              disabled={busy}
              shown={shown}
              onToggleShown={() => setShown((s) => !s)}
              controls="su-password su-confirm"
            />
          </Field>
          <Field
            id="su-confirm"
            label={t('web_auth_confirm_password')}
            help={t('web_auth_confirm_help')}
            error={confirmError}
          >
            <PasswordInput
              id="su-confirm"
              value={confirm}
              onChange={(v) => {
                setConfirm(v)
                setConfirmError(null)
              }}
              autoComplete="new-password"
              invalid={Boolean(confirmError)}
              describedBy={describedBy('su-confirm', true, Boolean(confirmError))}
              disabled={busy}
              shown={shown}
            />
          </Field>
          {formError ? (
            <div className="auth2-note error" role="alert">
              {formError}
            </div>
          ) : null}
          <div className="auth2-actions">
            <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
              {busy
                ? t('signup_submitting')
                : identifier && 'phone' in identifier
                  ? t('web_auth_send_code_to', shownIdentifier(identifier))
                  : t('web_auth_send_code_email')}
            </button>
          </div>
          {footer}
        </form>
      </AuthFrame>
    )
  }

  if (step.step === 'details' && role) {
    const family = role === 'student' || role === 'guardian'
    return (
      <AuthFrame wide back={{ label: t('web_auth_back'), onClick: () => backTo('role') }}>
        <form onSubmit={onDetails} noValidate>
          {head(2)}
          <h1>
            {t(
              role === 'coaching'
                ? 'web_auth_signup_details_title_centre'
                : 'web_auth_signup_details_title',
            )}
          </h1>
          {roleBadge}
          {role === 'coaching'
            ? input('centre', t('signup_centre_name_label'), { autoComplete: 'organization' })
            : null}
          {input(
            'name',
            t('signup_name_label'),
            { autoComplete: 'name' },
            t(family ? 'signup_name_help' : 'web_auth_name_help_teacher'),
          )}
          <KindToggle
            kind={kind}
            disabled={busy}
            onKind={(k) => {
              setKind(k)
              setValues((v) => ({ ...v, identifier: '' }))
              setErrors((e) => ({ ...e, identifier: undefined }))
            }}
          />
          {input(
            'identifier',
            t(kind === 'phone' ? 'signup_phone_label' : 'web_auth_email_label'),
            {
              // The username, on the next step, is what a password manager
              // files the account under; this is a contact being confirmed.
              ...identifierInputProps(kind, 'contact'),
              ...(kind === 'phone' ? { placeholder: t('auth_phone_hint') } : {}),
            },
            t(kind === 'phone' ? 'web_auth_signup_login_phone' : 'web_auth_signup_login_email'),
          )}
          {family ? <div className="auth2-note">{t('web_auth_signup_family_note')}</div> : null}
          <div className="auth2-actions">
            <button type="submit" className="btn btn-primary btn-block">
              {t('web_auth_continue')}
            </button>
          </div>
          <p className="auth2-small auth2-center">{t('web_auth_signup_next')}</p>
          {footer}
        </form>
      </AuthFrame>
    )
  }

  return (
    <AuthFrame
      wide
      back={{ label: t('web_auth_back_to_signin'), onClick: () => void navigate('/signin') }}
    >
      {head(1)}
      <h1 id="role-h">{t('web_auth_signup_role_title')}</h1>
      <p className="auth2-lead">{t('web_auth_signup_role_body')}</p>
      <div className="auth2-roles" role="radiogroup" aria-labelledby="role-h">
        {ROLES.map((r, i) => {
          const Icon = ROLE_ICONS[r]
          const checked = role === r
          return (
            <button
              key={r}
              ref={(el) => {
                roleRefs.current[i] = el
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked || (role === null && i === 0) ? 0 : -1}
              className="auth2-role"
              onClick={() => setRole(r)}
              onKeyDown={(e) => onRoleKey(e, i)}
            >
              <span className="ic">
                <Icon size={24} />
              </span>
              <span className="txt">
                <span className="name">{t(roleNameKey(r))}</span>
                <span className="sub">{t(`signup_role_help_${r}`)}</span>
              </span>
              <span className="auth2-radio" aria-hidden="true" />
            </button>
          )
        })}
      </div>
      <p className="auth2-small">{t('web_auth_signup_role_added')}</p>
      <div className="auth2-actions">
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={role === null}
          aria-describedby={role === null ? 'role-why' : undefined}
          onClick={() => setStep({ step: 'details' })}
        >
          {t('web_auth_continue')}
        </button>
        {role === null ? (
          <p id="role-why" className="auth2-small auth2-center">
            {t('web_auth_signup_role_why')}
          </p>
        ) : null}
      </div>
      {footer}
    </AuthFrame>
  )
}
