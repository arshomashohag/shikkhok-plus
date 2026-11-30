/**
 * Add a student to the teacher's list, and seat them in batches [D3]. As
 * `AddStudentForm.kt`. The one add-student form: a roster's "New student"
 * opens it with that batch ticked, and the old per-batch quick-add route
 * (T8) redirects here.
 *
 * - Batches are a plain checkbox list and may be left empty: the student
 *   is saved with no batch.
 * - Each ticked batch charges its own fee unless a different one is typed
 *   beside it; blank means INHERIT, never zero, because zero is a waiver.
 * - A name already on the list gets a hint, not a block; a number already
 *   on the list is refused by the server and shown in its own words [D2].
 * - A student email and a guardian email may be recorded too [FR6.1],
 *   checked with the shared email check, omitted when blank, and never
 *   autofilled: they are someone else's addresses [NFR3.8]. An email
 *   already on the list (`student.email.taken`) is shown under it.
 * - **"Save & add next"** (T8's flow, kept) saves, says so, and opens a
 *   fresh form with the same batches ticked, for entering a roster.
 * - Save returns to where the teacher came from by name — the batch's
 *   roster, the join request, or Students — never `history.back()`, which
 *   would leave the app from a bookmark or land on an empty Pick screen.
 * - Leaving with something typed asks first.
 *
 * **From a join request** (`?enquiry=<id>`, the owner's "Add as student"
 * [H5]) the form reads that request from the server and fills the name,
 * the guardian's phone or email when the guardian shared one, and the
 * batch asked about; the teacher checks and saves as usual, and the seat
 * starts pending like any other. Once the student is saved, the request is
 * answered `added` when the server still offers that answer. If only the
 * answer fails, the student stays saved and is never saved twice: the form
 * offers Retry for the answer alone.
 */
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { listBatches } from '../../../api/endpoints'
import { ApiError } from '../../../api/errors'
import { formatPhone, normalisePhone } from '../../../core/format'
import { Money } from '../../../core/money'
import { useResource } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import { ErrorCard, Loading, TopBar } from '../../../ui/components'
import { mapBatch, type BatchSummary } from '../mappers'
import { phoneProblem, sameNameMatch, type Phrase } from '../students/mappers'
import { mutationId } from '../classes/api'
import { flashState } from '../classes/flash'
import { useLeaveGuard } from '../classes/leaveGuard'
import { closeEnquiry, readOwnerEnquiry, type OwnerEnquiry } from '../hub/enquiries.api'
import { failureText } from '../hub/hubUi'
import { paths } from '../paths'
import { createStudent, listStudents } from './api'
import { typedEmail } from './mappers'

interface Context {
  batches: BatchSummary[]
  names: string[]
  /** The join request the form was opened from, as the server holds it. */
  enquiry: OwnerEnquiry | null
}

async function loadContext(enquiryId: string | null, signal?: AbortSignal): Promise<Context> {
  const [batches, students, enquiry] = await Promise.all([
    listBatches(signal),
    listStudents({ kind: 'all' }, '', signal),
    enquiryId ? readOwnerEnquiry(enquiryId, signal) : null,
  ])
  return { batches: batches.map(mapBatch), names: students.map((s) => s.display_name), enquiry }
}

export function NewStudent() {
  const { t } = useT()
  const [params] = useSearchParams()
  const enquiryId = params.get('enquiry')
  const batchParam = params.get('batch')
  const { resource, reload } = useResource((signal) => loadContext(enquiryId, signal), [enquiryId])
  // Students saved with "Save & add next" on this visit, newest last.
  const [added, setAdded] = useState<string[]>([])
  // The batches ticked for the next form, carried across "add next".
  const [carried, setCarried] = useState<string[] | null>(null)
  const preselected =
    batchParam ?? (resource.state === 'loaded' ? (resource.data.enquiry?.batch_id ?? null) : null)
  const back = enquiryId
    ? paths.hubEnquiry(enquiryId)
    : batchParam
      ? paths.batch(batchParam, 'students')
      : paths.students()

  return (
    <>
      <TopBar title={t('screen_title_add_student')} back={back} />
      {resource.state === 'loading' ? <Loading rows={4} /> : null}
      {resource.state === 'failed' ? (
        <ErrorCard title={t('students_error_title')} error={resource.error} onRetry={reload} />
      ) : null}
      {resource.state === 'loaded' ? (
        // A fresh form after each "Save & add next", as Android's key(added).
        <StudentForm
          key={added.length}
          batches={resource.data.batches}
          names={[...resource.data.names, ...added]}
          preselected={carried ?? (preselected ? [preselected] : [])}
          enquiry={resource.data.enquiry}
          back={back}
          added={added}
          onAddedNext={(name, batchIds) => {
            setCarried(batchIds)
            setAdded((a) => [...a, name])
          }}
        />
      ) : null}
    </>
  )
}

/** A field's label, help and error, with the input described by both. */
function Field({
  id,
  label,
  help,
  error,
  errorRole,
  children,
}: {
  id: string
  label: ReactNode
  help?: ReactNode
  error?: ReactNode
  /** `alert` for a message that arrives after typing stops, such as a refusal. */
  errorRole?: 'alert'
  children: (describedBy: string | undefined) => ReactNode
}) {
  const describedBy =
    [error ? `${id}-error` : null, help ? `${id}-help` : null].filter(Boolean).join(' ') ||
    undefined
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(describedBy)}
      {error ? (
        <span id={`${id}-error`} className="field-error" role={errorRole}>
          {error}
        </span>
      ) : null}
      {help ? (
        <span id={`${id}-help`} className="help">
          {help}
        </span>
      ) : null}
    </div>
  )
}

function StudentForm({
  batches,
  names,
  preselected,
  enquiry,
  back,
  added,
  onAddedNext,
}: {
  batches: BatchSummary[]
  names: string[]
  preselected: string[]
  enquiry: OwnerEnquiry | null
  back: string
  added: string[]
  onAddedNext: (name: string, batchIds: string[]) => void
}) {
  const { t, message } = useT()
  const navigate = useNavigate()
  const ids = useId()
  // From a join request: what the guardian sent, and their contact only if
  // shared. A second form on the same visit starts blank.
  const fromEnquiry = added.length === 0 ? enquiry : null
  const [name, setName] = useState(fromEnquiry?.student_name ?? '')
  const [phone, setPhone] = useState('')
  const [guardian, setGuardian] = useState(
    fromEnquiry?.guardian_phone ? formatPhone(fromEnquiry.guardian_phone) : '',
  )
  const [studentEmailTyped, setStudentEmail] = useState('')
  const [guardianEmailTyped, setGuardianEmail] = useState(fromEnquiry?.guardian_email ?? '')
  /** `student.email.taken`, shown under the student email until it is edited. */
  const [emailTaken, setEmailTaken] = useState<string | null>(null)
  // Batch id → the fee typed for it; blank inherits the batch's fee.
  const [chosen, setChosen] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      preselected.filter((id) => batches.some((b) => b.id === id)).map((id) => [id, '']),
    ),
  )
  const [startChosen] = useState(() => Object.keys(chosen).sort().join(','))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The student is saved; only the join request's answer is outstanding.
  const [saved, setSaved] = useState(false)
  const [closeFailure, setCloseFailure] = useState<{ text: string; retryable: boolean } | null>(
    null,
  )

  const studentPhone = normalisePhone(phone)
  const guardianPhone = normalisePhone(guardian)
  // The shared email check; blank means absent [W7 steps 2–3].
  const studentEmail = typedEmail(studentEmailTyped)
  const guardianEmail = typedEmail(guardianEmailTyped)
  const picked = batches.filter((b) => b.id in chosen)
  const fees = picked.map((b) => {
    const typed = chosen[b.id] ?? ''
    return { batch: b, typed, money: typed.trim() ? Money.fromTyped(typed) : null }
  })
  const feesOk = fees.every((f) => f.typed.trim() === '' || f.money !== null)
  const ready =
    !busy &&
    !saved &&
    name.trim() !== '' &&
    (phone.trim() === '' || studentPhone !== null) &&
    (guardian.trim() === '' || guardianPhone !== null) &&
    studentEmail !== null &&
    guardianEmail !== null &&
    feesOk
  const sameName = sameNameMatch(name, names)
  const phrase = (p: Phrase | null) => (p ? t(...p) : null)

  // Only what the teacher typed counts: a form filled from a join request
  // and left alone has nothing of theirs to lose.
  const dirty =
    !saved &&
    (name !== (fromEnquiry?.student_name ?? '') ||
      phone !== '' ||
      studentEmailTyped !== '' ||
      guardianEmailTyped !== (fromEnquiry?.guardian_email ?? '') ||
      guardian !== (fromEnquiry?.guardian_phone ? formatPhone(fromEnquiry.guardian_phone) : '') ||
      Object.keys(chosen).sort().join(',') !== startChosen ||
      Object.values(chosen).some((fee) => fee.trim() !== ''))
  const guard = useLeaveGuard(dirty, {
    back,
    title: t('web_people_discard_title'),
    body: t('web_people_discard_body'),
  })

  function toggle(batchId: string) {
    setChosen((c) =>
      batchId in c
        ? Object.fromEntries(Object.entries(c).filter(([id]) => id !== batchId))
        : { ...c, [batchId]: '' },
    )
  }

  // One key per form, kept across retries: a resend after a lost
  // response returns the student the first one made [audit C-25].
  const [retryKey] = useState(mutationId)

  /** Back where the teacher came from, saying who was added. */
  function finish(savedName: string) {
    guard.release()
    navigate(back, { replace: true, state: flashState({ text: t('web_people_added', savedName) }) })
  }

  /** Answer the join request `added`, once the student is saved; then leave. */
  async function answerEnquiry(id: string, savedName: string) {
    setBusy(true)
    setCloseFailure(null)
    try {
      await closeEnquiry(id, 'added')
      finish(savedName)
    } catch (err) {
      setCloseFailure({
        text: `${t('hub_enquiry_saved_not_closed')} ${failureText(err, t, message)}`,
        retryable: !(err instanceof ApiError) || err.offline || err.retryable,
      })
      setBusy(false)
    }
  }

  async function save(next: boolean) {
    if (!ready) return
    setBusy(true)
    setError(null)
    const savedName = name.trim()
    try {
      await createStudent({
        client_mutation_id: retryKey,
        display_name: savedName,
        student_phone: studentPhone,
        guardian_phone: guardianPhone,
        // Omitted when blank, trimmed when sent.
        ...(studentEmail ? { student_email: studentEmail } : {}),
        ...(guardianEmail ? { guardian_email: guardianEmail } : {}),
        enrollments: fees.map((f) => ({ batch_id: f.batch.id, fee_amount: f.money?.wire ?? null })),
      })
    } catch (err) {
      const key = err instanceof ApiError ? err.messageKey : 'error.unexpected'
      if (key === 'student.email.taken') setEmailTaken(message(key))
      else setError(message(key))
      setBusy(false)
      return
    }
    // Answer only what the server still offers; a request already answered is left as it is.
    if (fromEnquiry && fromEnquiry.outcomes_allowed.includes('added')) {
      setSaved(true)
      await answerEnquiry(fromEnquiry.id, savedName)
    } else if (next) {
      guard.release()
      onAddedNext(savedName, Object.keys(chosen))
    } else finish(savedName)
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    void save(false)
  }

  const emailField = (
    which: 'student' | 'guardian',
    value: string,
    onChange: (v: string) => void,
    malformed: boolean,
    refused: string | null,
    help?: string,
  ) => {
    const id = `${ids}-${which}-email`
    return (
      <Field
        id={id}
        label={t(which === 'student' ? 'student_add_student_email' : 'student_add_guardian_email')}
        help={help}
        error={malformed ? t('web_auth_email_invalid') : refused}
        errorRole="alert"
      >
        {(describedBy) => (
          <input
            id={id}
            type="email"
            inputMode="email"
            // Someone else's address: never offer the teacher's own [NFR3.8].
            autoComplete="off"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={malformed || refused ? true : undefined}
            aria-describedby={describedBy}
          />
        )}
      </Field>
    )
  }

  const phoneField = (
    id: string,
    label: string,
    value: string,
    onChange: (v: string) => void,
    valid: boolean,
    help: string,
  ) => {
    const problem = phrase(phoneProblem(value, valid))
    return (
      <Field id={id} label={label} help={help} error={problem}>
        {(describedBy) => (
          <div className="people-phone">
            <span className="prefix" aria-hidden="true">
              {t('web_students_phone_prefix')}
            </span>
            <input
              id={id}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder={t('auth_phone_hint')}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              aria-invalid={problem ? true : undefined}
              aria-describedby={describedBy}
            />
          </div>
        )}
      </Field>
    )
  }

  const lastAdded = added[added.length - 1]
  return (
    <form className="card people-form" onSubmit={onSubmit} noValidate>
      {lastAdded ? (
        <div className="banner people-ok" role="status" style={{ marginBottom: 16 }}>
          {t('web_people_added_next', lastAdded, added.length)}
        </div>
      ) : null}
      {fromEnquiry ? (
        <div className="banner info" role="status" style={{ marginBottom: 16 }}>
          {t('hub_enquiry_prefilled')}
        </div>
      ) : null}
      <Field
        id={`${ids}-name`}
        label={t('student_add_name')}
        help={sameName ? t('student_add_same_name_any', sameName) : null}
      >
        {(describedBy) => (
          <input
            id={`${ids}-name`}
            value={name}
            maxLength={120}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
            aria-describedby={describedBy}
          />
        )}
      </Field>
      {phoneField(
        `${ids}-phone`,
        t('student_add_student_phone'),
        phone,
        setPhone,
        studentPhone !== null,
        t('student_add_student_phone_help'),
      )}
      {emailField(
        'student',
        studentEmailTyped,
        (v) => {
          setStudentEmail(v)
          setEmailTaken(null)
        },
        studentEmail === null,
        emailTaken,
      )}
      {phoneField(
        `${ids}-guardian`,
        t('student_add_guardian'),
        guardian,
        setGuardian,
        guardianPhone !== null,
        t('student_add_guardian_hint'),
      )}
      {emailField('guardian', guardianEmailTyped, setGuardianEmail, guardianEmail === null, null)}

      <fieldset className="field people-batches" aria-describedby={`${ids}-batches-help`}>
        <legend>{t('student_add_batches')}</legend>
        {batches.length === 0 ? (
          <span className="help">{t('student_add_batches_none')}</span>
        ) : (
          <ul className="list card">
            {batches.map((b) => {
              const fee = fees.find((f) => f.batch.id === b.id)
              const feeId = `${ids}-fee-${b.id}`
              const bad = fee !== undefined && fee.typed.trim() !== '' && fee.money === null
              return (
                <li key={b.id} className="people-batch">
                  <label className="people-check">
                    <input type="checkbox" checked={b.id in chosen} onChange={() => toggle(b.id)} />
                    <span className="grow">
                      <span className="title" style={{ display: 'block' }}>
                        {b.name}
                      </span>
                      {b.defaultFee ? (
                        <span className="meta">
                          {t('student_add_batch_fee', b.defaultFee.format())}
                        </span>
                      ) : null}
                    </span>
                  </label>
                  {fee ? (
                    <div className="field people-fee">
                      <label htmlFor={feeId}>{t('student_add_seat_fee', b.name)}</label>
                      <input
                        id={feeId}
                        inputMode="decimal"
                        placeholder={b.defaultFee ? b.defaultFee.format() : ''}
                        value={fee.typed}
                        onChange={(e) => setChosen((c) => ({ ...c, [b.id]: e.target.value }))}
                        aria-invalid={bad ? true : undefined}
                        aria-describedby={`${feeId}-help`}
                      />
                      <span id={`${feeId}-help`} className={bad ? 'field-error' : 'help'}>
                        {bad ? t('fee_invalid') : t('fee_inherits')}
                      </span>
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
        <span id={`${ids}-batches-help`} className="help">
          {picked.length === 0 ? t('student_add_no_batch') : t('web_people_fees_start')}
        </span>
      </fieldset>

      {error ? (
        <div className="banner error" role="alert" style={{ marginTop: 16 }}>
          {error}
        </div>
      ) : null}
      {closeFailure && fromEnquiry ? (
        <div className="banner error" role="alert" style={{ marginTop: 16 }}>
          <span className="grow">{closeFailure.text}</span>
          {closeFailure.retryable ? (
            <button
              type="button"
              className="btn btn-text btn-small"
              disabled={busy}
              onClick={() => void answerEnquiry(fromEnquiry.id, name.trim())}
            >
              {t('auth_retry')}
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="action-bar people-actions">
        {fromEnquiry ? null : (
          <button
            type="button"
            className="btn btn-outline"
            disabled={!ready}
            onClick={() => void save(true)}
          >
            {t('student_add_submit_next')}
          </button>
        )}
        <button type="submit" className="btn btn-primary grow" disabled={!ready}>
          {busy ? t('student_add_submitting') : t('student_add_submit')}
        </button>
      </div>
      {guard.prompt}
    </form>
  )
}

/**
 * The retired per-batch quick-add (T8, `/batches/:batchId/students/new`):
 * a bookmark or an old link opens the one add form with that batch ticked.
 */
export function StudentAddRedirect() {
  const { batchId = '' } = useParams()
  return <Navigate replace to={paths.studentNew(batchId)} />
}
