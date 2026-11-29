/**
 * Edit profile [v2]: the name (required) and the four-part address,
 * **optional** for every role. Save is never silently disabled: pressing
 * it with something missing lists what stops it at the top, linked to
 * each field, with the error under the field as well. The phone and email
 * are the login; they change in Phone and email, linked from here.
 *
 * The profile is read from the server first, so the form never starts
 * from a stale copy. Leaving with unsaved changes asks first.
 */
import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { ApiError } from '../../../api/errors'
import type { Me } from '../../../api/endpoints'
import { formatPhone } from '../../../core/format'
import { useResource } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import { useReadySession } from '../../../session/session'
import { ConfirmSheet, ErrorCard, Loading, TopBar } from '../../../ui/components'
import { useLeaveGuard } from '../../../ui/leaveGuard'
import { securityPaths } from '../security/paths'
import { readProfile, saveProfile } from './api'
import {
  postalOf,
  profileProblems,
  profileUpdate,
  type PostalAddress,
  type ProfileProblem,
} from './mappers'
import './account.css'

export function EditProfile() {
  const { t } = useT()
  const { resource, reload } = useResource((signal) => readProfile(signal), [])

  if (resource.state === 'loading')
    return (
      <>
        <TopBar title={t('edit_profile_title')} back="/more" />
        <Loading rows={4} />
      </>
    )
  // Never edit over a profile that failed to refresh.
  const failed = resource.state === 'failed' ? resource.error : resource.error
  if (failed)
    return (
      <>
        <TopBar title={t('edit_profile_title')} back="/more" />
        <ErrorCard title={t('edit_profile_title')} error={failed} onRetry={reload} />
      </>
    )
  if (resource.state !== 'loaded') return null
  return <ProfileForm me={resource.data} />
}

type Field = keyof PostalAddress

const PROBLEM_FIELD: Record<ProfileProblem, string> = { name: 'pf-name', postcode: 'pf-postcode' }
const PROBLEM_KEY: Record<ProfileProblem, string> = {
  name: 'web_profile_need_name',
  postcode: 'address_postcode_invalid',
}

function ProfileForm({ me }: { me: Me }) {
  const { t, message } = useT()
  const navigate = useNavigate()
  const { refresh } = useReadySession()
  const initialName = me.self_name ?? ''
  const initialAddress = postalOf(me)
  const [name, setName] = useState(initialName)
  const [address, setAddress] = useState<PostalAddress>(initialAddress)
  const [shown, setShown] = useState<ProfileProblem[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const summary = useRef<HTMLDivElement>(null)

  const dirty =
    !busy &&
    (name !== initialName ||
      (Object.keys(address) as Field[]).some((f) => address[f] !== initialAddress[f]))
  const guard = useLeaveGuard(dirty)
  // Live once shown: fixing a field clears its error as it is typed.
  const problems = profileProblems(name, address)
  const visible = shown.length > 0 ? problems : []

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (problems.length > 0) {
      setShown(problems)
      requestAnimationFrame(() => summary.current?.focus())
      return
    }
    setBusy(true)
    setError(null)
    try {
      await saveProfile(profileUpdate(name, address))
      refresh()
      navigate('/more', { state: { saved: true } })
    } catch (err) {
      setError(
        err instanceof ApiError ? message(err.messageKey, err.details) : t('error_unexpected'),
      )
      setBusy(false)
    }
  }

  const input = (
    f: Field,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement>,
    help?: string,
  ) => {
    const err = f === 'postcode' && visible.includes('postcode') ? t(PROBLEM_KEY.postcode) : null
    // A saved part can be corrected but not removed: the server refuses a blank part.
    const kept = initialAddress[f].trim() !== '' && address[f].trim() === ''
    const describedBy =
      [err ? `pf-${f}-error` : null, help || kept ? `pf-${f}-help` : null]
        .filter(Boolean)
        .join(' ') || undefined
    return (
      <div className="field">
        <label htmlFor={`pf-${f}`}>{label}</label>
        <input
          id={`pf-${f}`}
          value={address[f]}
          onChange={(e) => setAddress((a) => ({ ...a, [f]: e.target.value }))}
          aria-invalid={err ? true : undefined}
          aria-describedby={describedBy}
          {...props}
        />
        {err ? (
          <span id={`pf-${f}-error`} className="field-error" role="alert">
            {err}
          </span>
        ) : null}
        {help || kept ? (
          <span id={`pf-${f}-help`} className="help">
            {kept ? t('web_profile_part_kept') : help}
          </span>
        ) : null}
      </div>
    )
  }

  const nameError = visible.includes('name') ? t(PROBLEM_KEY.name) : null
  return (
    <>
      <TopBar
        title={t('edit_profile_title')}
        back="/more"
        onBack={() => guard.ask(() => navigate('/more'))}
      />
      <form className="card" onSubmit={onSubmit} noValidate>
        {visible.length > 0 ? (
          <div
            className="banner error"
            role="alert"
            tabIndex={-1}
            ref={summary}
            style={{ marginTop: 0, marginBottom: 12 }}
          >
            <div>
              <strong>{t('web_profile_problems')}</strong>
              <ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>
                {visible.map((p) => (
                  <li key={p}>
                    <a href={`#${PROBLEM_FIELD[p]}`}>{t(PROBLEM_KEY[p])}</a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}
        <p className="meta" style={{ marginTop: 0 }}>
          {t('web_profile_only_name')}
        </p>
        <div className="field" style={{ marginTop: 0 }}>
          <label htmlFor="pf-name">{t('web_profile_name_required')}</label>
          <input
            id="pf-name"
            value={name}
            maxLength={120}
            autoComplete="name"
            onChange={(e) => setName(e.target.value)}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? 'pf-name-error pf-name-help' : 'pf-name-help'}
          />
          {nameError ? (
            <span id="pf-name-error" className="field-error" role="alert">
              {nameError}
            </span>
          ) : null}
          <span id="pf-name-help" className="help">
            {t('profile_teacher_name_note')}
          </span>
        </div>

        <fieldset className="field" aria-describedby="pf-address-help">
          <legend>{t('web_profile_address_optional')}</legend>
          <p id="pf-address-help" className="help" style={{ marginTop: 0 }}>
            {t('web_profile_address_why')}
          </p>
          {input('house', t('address_house_label'), { autoComplete: 'address-line1' })}
          {input('road', t('address_road_label'), { autoComplete: 'address-line2' })}
          {input('city', t('address_city_label'), { autoComplete: 'address-level2' })}
          {input(
            'postcode',
            t('address_postcode_label'),
            { autoComplete: 'postal-code', inputMode: 'numeric', maxLength: 4 },
            t('web_profile_postcode_help'),
          )}
        </fieldset>

        <section className="field" aria-labelledby="pf-signin">
          <h2 id="pf-signin" className="label" style={{ margin: 0 }}>
            {t('web_profile_signin_details')}
          </h2>
          <span className="label">{t('profile_phone_label')}</span>
          <span className="account-phone">{me.phone ? formatPhone(me.phone) : '—'}</span>
          <span className="help">
            {me.phone ? t('web_profile_phone_note') : t('web_contact_add_phone_why')}{' '}
            <Link to={me.phone ? securityPaths.contacts() : securityPaths.addContact('phone')}>
              {me.phone ? t('web_profile_change') : t('web_contact_add_phone')}
            </Link>
          </span>
          <span className="label" style={{ marginTop: 12 }}>
            {t('web_auth_email_label')}
          </span>
          <span className="account-phone">{me.email ?? t('contacts_no_email')}</span>
          <span className="help">
            <Link to={me.email ? securityPaths.contacts() : securityPaths.addContact('email')}>
              {me.email ? t('web_profile_change') : t('web_contact_add_email')}
            </Link>
          </span>
        </section>

        {error ? (
          <div className="banner error" role="alert" style={{ marginTop: 16 }}>
            {error}
          </div>
        ) : null}

        <div className="button-row">
          <button type="submit" className="btn btn-primary btn-money" disabled={busy}>
            {busy ? t('profile_saving') : t('web_profile_save')}
          </button>
        </div>
      </form>
      {guard.asking ? (
        <ConfirmSheet
          title={t('web_profile_discard_title')}
          body={t('web_profile_discard_body')}
          confirmLabel={t('web_sheet_discard')}
          cancelLabel={t('web_sheet_keep_editing')}
          onConfirm={guard.confirm}
          onCancel={guard.cancel}
        />
      ) : null}
    </>
  )
}
