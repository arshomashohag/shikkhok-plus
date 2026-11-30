/**
 * Add or edit one staff record, as a screen of its own rather than a
 * sheet: three short sections (who they are, pay, then contact and
 * address, which is optional and starts closed). Back with anything typed
 * asks first, in words that say what would be lost.
 *
 * A record grants nothing. Teachers are invited from Members, the one
 * place app access is given; their record then appears in Staff, where
 * their pay terms are set. Editing names the consequence of each change
 * (a new pay amount applies from the next payroll drawn), and marking
 * someone as left says that their app access ends at once.
 */
import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  addOtherStaff,
  listStaff,
  markStaffLeft,
  updateStaff,
  type Schemas,
} from '../../../api/endpoints'
import { formatPhone } from '../../../core/format'
import { useResource } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import { EmptyState, ErrorCard, Loading } from '../../../ui/components'
import { dhakaToday, formatDayYear } from '../money/format'
import { ConfirmStep, failureText, FailureNote, GuardedTopBar, useLeaveWarning } from './centreUi'
import {
  hasContactDetails,
  otherBody,
  staffDirty,
  staffErrors,
  staffInput,
  updateBody,
  type PayBasis,
  type StaffField,
  type StaffInput,
} from './staffForm'

type Row = Schemas['StaffResponse']
const BASES: readonly PayBasis[] = ['per_class', 'monthly', 'none']
export const STAFF_LIST = '/centre-staff'

/** The new-record form: always "other staff"; teachers come in through Members. */
export function NewStaff() {
  return <StaffFormScreen />
}

/** Edit one record, found in the list the server sends. */
export function EditStaff() {
  const { t } = useT()
  const { staffId = '' } = useParams()
  const { resource, reload } = useResource((signal) => listStaff(signal), [])
  const navigate = useNavigate()
  const bar = <GuardedTopBar title={t('staff_edit')} onBack={() => navigate(STAFF_LIST)} />
  if (resource.state === 'loading')
    return (
      <>
        {bar}
        <Loading rows={4} />
      </>
    )
  if (resource.state === 'failed')
    return (
      <>
        {bar}
        <ErrorCard title={t('staff_edit')} error={resource.error} onRetry={reload} />
      </>
    )
  const row = resource.data.find((r) => r.staff_id === staffId)
  if (!row)
    return (
      <>
        {bar}
        <EmptyState title={t('web_staff_not_found')} />
      </>
    )
  return <StaffFormScreen key={row.staff_id} row={row} />
}

function StaffFormScreen({ row }: { row?: Row }) {
  const { t, message, lang } = useT()
  const navigate = useNavigate()
  const editing = row !== undefined
  const kind = row?.kind ?? 'other'
  const [start] = useState<StaffInput>(() => staffInput(kind, row))
  const [input, setInput] = useState<StaffInput>(start)
  const [moreOpen, setMoreOpen] = useState(() => hasContactDetails(start))
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [asking, setAsking] = useState<'discard' | 'leave' | null>(null)
  const form = useRef<HTMLFormElement>(null)
  const set = (patch: Partial<StaffInput>) => setInput((i) => ({ ...i, ...patch }))
  const dirty = staffDirty(input, start)
  useLeaveWarning(dirty && !busy)

  const errors = staffErrors(input, editing)
  const shown = tried ? errors : {}
  const correction = editing ? updateBody(input) : null
  const created = editing ? null : otherBody(input)
  const body = correction ?? created
  const name = row?.display_name ?? input.name.trim()

  function back() {
    if (dirty) setAsking('discard')
    else navigate(STAFF_LIST)
  }

  async function save() {
    setTried(true)
    if (Object.keys(errors).length > 0 || !body) {
      // Move to the first field that needs fixing, so its message is read.
      requestAnimationFrame(() =>
        form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      )
      return
    }
    setBusy(true)
    setFailure(null)
    try {
      if (row && correction) await updateStaff(row.staff_id, correction)
      else if (created) await addOtherStaff(created)
      const who = input.name.trim()
      navigate(STAFF_LIST, {
        state: { snack: t(editing ? 'web_staff_saved_named' : 'web_staff_added_named', who) },
      })
    } catch (e) {
      setFailure(failureText(e, t, message))
      setBusy(false)
    }
  }

  const fieldError = (id: StaffField) =>
    shown[id] ? (
      <span id={`st-${id}-error`} className="field-error">
        {t(shown[id] as string)}
      </span>
    ) : null

  const text = (
    id: keyof StaffInput,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
    error?: StaffField,
  ) => (
    <div className="field">
      <label htmlFor={`st-${id}`}>{label}</label>
      <input
        id={`st-${id}`}
        value={input[id] as string}
        aria-invalid={error && shown[error] ? true : undefined}
        aria-describedby={error && shown[error] ? `st-${error}-error` : undefined}
        onChange={(e) => set({ [id]: e.target.value } as Partial<StaffInput>)}
        {...props}
      />
      {error ? fieldError(error) : null}
    </div>
  )

  const rateLabel =
    input.basis === 'per_class' ? t('web_staff_rate_per_class') : t('web_staff_rate_monthly')
  const payHelp = editing
    ? t('web_staff_pay_applies_next')
    : input.basis === 'per_class'
      ? t('web_staff_pay_help_per_class')
      : input.basis === 'monthly'
        ? t('web_staff_pay_help_monthly')
        : t('web_staff_pay_help_none')

  return (
    <>
      <GuardedTopBar
        title={editing ? t('web_staff_edit_named', name) : t('web_staff_add_title')}
        subtitle={
          row
            ? [
                t(row.kind === 'teacher' ? 'staff_kind_teacher' : 'staff_kind_other'),
                t(`staff_access_${row.access}`),
              ].join(' · ')
            : undefined
        }
        onBack={back}
      />
      {editing ? null : (
        <p className="banner centre-note">
          <span className="grow">
            {t('web_staff_teacher_from_members')}{' '}
            <Link to="/centre-members">{t('web_staff_go_members')}</Link>
          </span>
        </p>
      )}
      <form
        ref={form}
        className="centre-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <section className="card centre-form-section" aria-labelledby="st-who">
          <h2 id="st-who">
            <span className="centre-step" aria-hidden="true">
              1
            </span>
            {t('web_staff_section_who')}
          </h2>
          {text('name', t('staff_name_label'), { maxLength: 120 }, 'name')}
          {editing ? (
            <div className="field">
              <span className="label">{t('staff_phone_label')}</span>
              <span>{row?.phone ? formatPhone(row.phone) : t('web_staff_no_phone')}</span>
              <span className="help">{t('web_staff_phone_fixed')}</span>
            </div>
          ) : (
            text(
              'phone',
              t('web_staff_phone_optional'),
              { type: 'tel', inputMode: 'tel', placeholder: t('auth_phone_hint') },
              'phone',
            )
          )}
          {kind === 'other'
            ? text('roleLabel', t('staff_role_label'), {
                maxLength: 60,
                placeholder: t('web_staff_role_hint'),
              })
            : null}
        </section>

        <section className="card centre-form-section" aria-labelledby="st-pay">
          <h2 id="st-pay">
            <span className="centre-step" aria-hidden="true">
              2
            </span>
            {t('web_staff_section_pay')}
          </h2>
          <fieldset className="field centre-fieldset">
            <legend>{t('staff_pay_basis_label')}</legend>
            {BASES.map((b) => (
              <label key={b} className="choice">
                <input
                  type="radio"
                  name="st-basis"
                  value={b}
                  checked={input.basis === b}
                  onChange={() => set({ basis: b })}
                />
                <span>{t(`staff_pay_basis_${b}`)}</span>
              </label>
            ))}
          </fieldset>
          {input.basis === 'none' ? null : (
            <div className="field">
              <label htmlFor="st-rate">{rateLabel}</label>
              <div className="centre-money-input">
                <span aria-hidden="true">৳</span>
                <input
                  id="st-rate"
                  inputMode="decimal"
                  value={input.rate}
                  aria-invalid={shown.rate ? true : undefined}
                  aria-describedby={shown.rate ? 'st-rate-error st-pay-help' : 'st-pay-help'}
                  onChange={(e) => set({ rate: e.target.value })}
                />
              </div>
              {fieldError('rate')}
            </div>
          )}
          <p id="st-pay-help" className="help">
            {payHelp}
          </p>
          {text('joinedOn', t('staff_joined_label'), { type: 'date' })}
        </section>

        <section className="card centre-form-section" aria-labelledby="st-more">
          <h2 id="st-more">
            <span className="centre-step" aria-hidden="true">
              3
            </span>
            {t('web_staff_section_contact')} <span className="meta">{t('web_staff_optional')}</span>
          </h2>
          <button
            type="button"
            className="btn btn-text"
            aria-expanded={moreOpen}
            aria-controls="st-more-fields"
            onClick={() => setMoreOpen((o) => !o)}
          >
            {moreOpen ? t('web_staff_hide_contact') : t('web_staff_add_contact')}
          </button>
          {moreOpen ? (
            <div id="st-more-fields">
              {text('email', t('staff_email_label'), { type: 'email', inputMode: 'email' })}
              {text('house', t('address_house_label'))}
              {text('road', t('address_road_label'))}
              {text('city', t('address_city_label'))}
              {text(
                'postcode',
                t('address_postcode_label'),
                { inputMode: 'numeric', maxLength: 4 },
                'postcode',
              )}
            </div>
          ) : (
            <p className="help" id="st-more-fields">
              {t('web_staff_contact_hint')}
            </p>
          )}
        </section>

        {row && row.status === 'active' ? (
          <section className="card centre-form-section" aria-labelledby="st-leaving">
            <h2 id="st-leaving">{t('web_staff_section_leaving')}</h2>
            <p className="meta">{t('web_staff_leaving_body')}</p>
            <button type="button" className="btn btn-outline" onClick={() => setAsking('leave')}>
              {t('web_staff_mark_left_open')}
            </button>
          </section>
        ) : null}
        {row && row.status === 'left' && row.left_on ? (
          <p className="meta">{t('staff_status_left', formatDayYear(row.left_on, lang))}</p>
        ) : null}

        {failure ? <FailureNote text={failure} onRetry={() => void save()} /> : null}
        <div className="action-bar">
          <button type="submit" className="btn btn-primary btn-money" disabled={busy}>
            {editing ? t('web_staff_save_changes') : t('web_staff_save_record')}
          </button>
        </div>
      </form>

      {asking === 'discard' ? (
        <ConfirmStep
          title={editing ? t('web_staff_discard_edit_title') : t('web_staff_discard_new_title')}
          confirmLabel={editing ? t('web_staff_discard_edit') : t('web_staff_discard_new')}
          cancelLabel={t('web_sheet_keep_editing')}
          tone="danger"
          onConfirm={() => navigate(STAFF_LIST)}
          onCancel={() => setAsking(null)}
        >
          <p className="meta">
            {editing ? t('web_staff_discard_edit_body') : t('web_staff_discard_new_body')}
          </p>
        </ConfirmStep>
      ) : null}
      {asking === 'leave' && row ? (
        <LeaveSheet
          row={row}
          onClose={() => setAsking(null)}
          onLeft={() =>
            navigate(STAFF_LIST, { state: { snack: t('staff_marked_left', row.display_name) } })
          }
        />
      ) : null}
    </>
  )
}

/** Mark someone as left, saying what that ends and what it keeps. */
function LeaveSheet({
  row,
  onClose,
  onLeft,
}: {
  row: Row
  onClose: () => void
  onLeft: () => void
}) {
  const { t, message, lang } = useT()
  const [day, setDay] = useState(dhakaToday)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  async function confirm() {
    setBusy(true)
    setFailure(null)
    try {
      await markStaffLeft(row.staff_id, day || null)
      onLeft()
    } catch (e) {
      setFailure(failureText(e, t, message))
      setBusy(false)
    }
  }

  return (
    <ConfirmStep
      title={t('web_staff_leave_title', row.display_name)}
      confirmLabel={t('staff_leave')}
      cancelLabel={t('web_centre_keep')}
      tone="danger"
      busy={busy}
      failure={failure}
      onConfirm={() => void confirm()}
      onCancel={onClose}
    >
      <div className="field">
        <label htmlFor="st-left">{t('staff_left_label')}</label>
        <input
          id="st-left"
          type="date"
          value={day}
          min={row.joined_on}
          aria-describedby="st-left-help"
          onChange={(e) => setDay(e.target.value)}
        />
        <span id="st-left-help" className="help">
          {t('web_staff_left_not_before', formatDayYear(row.joined_on, lang))}
        </span>
      </div>
      <ul className="meta centre-consequences">
        {row.access === 'active' || row.access === 'invited' ? (
          <li>{t('web_staff_leave_access_ends')}</li>
        ) : null}
        <li>{t('web_staff_leave_salaries_kept')}</li>
        {row.kind === 'teacher' ? <li>{t('web_staff_leave_classes')}</li> : null}
      </ul>
    </ConfirmStep>
  )
}
