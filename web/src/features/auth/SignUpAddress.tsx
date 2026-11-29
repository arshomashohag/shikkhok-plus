/**
 * Sign-up, step 5 of 5: the address, optional for every role
 * [Auth-SignUp-Address-M] (owner decision 2026-11-29, Decisions #1).
 *
 * Shown by `App` once a brand-new account is created and signed in
 * (`session/onboarding.ts`), before anything else opens; never for a
 * number that already had an account. Every part may be left empty, and
 * "Skip for now" sends nothing. A part that is given is still checked
 * for its format — a postcode is four digits — and the server checks the
 * rest; its refusal is shown with the input kept.
 *
 * The board also draws an "Area" field; the profile has no such part
 * (house, road and area, city, postcode), so it is not drawn here.
 *
 * A part left empty is sent as nothing at all, which the profile route
 * reads as "leave it" — on a new account, still empty.
 */
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError } from '../../api/errors'
import { toLatinDigits } from '../../core/money'
import { useT } from '../../i18n/i18n'
import { clearAddressStep } from '../../session/onboarding'
import { saveProfile } from '../account/area/api'
import { AuthFrame, StepHead } from './AuthFrame'
import { describedBy, Field, useFailureText } from './parts'
import { SIGNUP_STEPS } from './SignUp'

type Part = 'house' | 'road' | 'city' | 'postcode'
const PARTS: readonly Part[] = ['house', 'road', 'city', 'postcode']

/** The PATCH body for what was typed: only the parts given. */
export function addressUpdate(values: Record<Part, string>) {
  const part = (v: string) => v.trim() || null
  const postcode = values.postcode.trim() ? toLatinDigits(values.postcode.trim()) : null
  return {
    address_house: part(values.house),
    address_road: part(values.road),
    address_city: part(values.city),
    address_postcode: postcode,
  }
}

export function SignUpAddress() {
  const { t } = useT()
  const failure = useFailureText()
  const [values, setValues] = useState<Record<Part, string>>({
    house: '',
    road: '',
    city: '',
    postcode: '',
  })
  const [postcodeError, setPostcodeError] = useState<string | null>(null)
  const [error, setError] = useState<{ text: string; retry: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const postcodeRef = useRef<HTMLInputElement>(null)
  const houseRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    document.title = `${t('web_auth_address_title')} · ShikkhokPlus`
    houseRef.current?.focus()
  }, [t])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const postcode = toLatinDigits(values.postcode.trim())
    if (postcode && !/^[0-9]{4}$/.test(postcode)) {
      setPostcodeError(t('web_auth_postcode_invalid'))
      postcodeRef.current?.focus()
      return
    }
    setPostcodeError(null)
    const body = addressUpdate(values)
    // Nothing typed is the same as skipping.
    if (Object.values(body).every((v) => v === null)) {
      clearAddressStep()
      return
    }
    setBusy(true)
    try {
      await saveProfile(body)
      clearAddressStep()
    } catch (err) {
      setBusy(false)
      setError({
        text: failure(err),
        retry: err instanceof ApiError && (err.offline || err.retryable),
      })
    }
  }

  const label = (part: Part) => {
    const key = {
      house: 'address_house_label',
      road: 'address_road_label',
      city: 'address_city_label',
      postcode: 'address_postcode_label',
    }[part]
    return `${t(key)} ${t('web_auth_optional')}`
  }
  const auto: Record<Part, string> = {
    house: 'address-line1',
    road: 'address-line2',
    city: 'address-level2',
    postcode: 'postal-code',
  }
  const help: Partial<Record<Part, string>> = { road: t('web_auth_address_private') }

  return (
    <AuthFrame help={false}>
      <form onSubmit={onSubmit} noValidate>
        <StepHead step={SIGNUP_STEPS} of={SIGNUP_STEPS} label={t('web_auth_address_step')} />
        <h1>{t('web_auth_address_title')}</h1>
        <p className="auth2-lead">{t('web_auth_address_body')}</p>
        <details className="auth2-why">
          <summary>{t('web_auth_address_why')}</summary>
          <p>{t('web_auth_address_why_body')}</p>
        </details>
        {PARTS.map((part) => {
          const id = `addr-${part}`
          const err = part === 'postcode' ? postcodeError : null
          return (
            <Field key={part} id={id} label={label(part)} help={help[part]} error={err}>
              <input
                ref={part === 'postcode' ? postcodeRef : part === 'house' ? houseRef : undefined}
                id={id}
                value={values[part]}
                disabled={busy}
                autoComplete={auto[part]}
                inputMode={part === 'postcode' ? 'numeric' : undefined}
                maxLength={part === 'postcode' ? 4 : undefined}
                onChange={(e) => {
                  const value = e.target.value
                  setValues((v) => ({ ...v, [part]: value }))
                  if (part === 'postcode') setPostcodeError(null)
                }}
                aria-invalid={err ? true : undefined}
                aria-describedby={describedBy(id, Boolean(help[part]), Boolean(err))}
              />
            </Field>
          )
        })}
        {error ? (
          <div className="auth2-note error" role="alert">
            <span>{error.text}</span>
          </div>
        ) : null}
        <div className="auth2-actions split">
          <button
            type="button"
            className="btn btn-outline"
            disabled={busy}
            onClick={clearAddressStep}
          >
            {t('web_auth_address_skip')}
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy
              ? t('web_auth_saving_password')
              : error?.retry
                ? t('auth_retry')
                : t('web_auth_address_finish')}
          </button>
        </div>
        <p className="auth2-small auth2-center">{t('web_auth_address_skip_note')}</p>
      </form>
    </AuthFrame>
  )
}
