/**
 * One student: what is owed, their batches, the contacts the teacher
 * recorded, and the actions on them [0018]. As `StudentDetailScreen.kt`.
 *
 * Fees, attendance and marks stay per batch [D5]: every seat opens that
 * seat's screen, which is where a payment is recorded or a reminder sent.
 * Edit opens the name, phones and emails in a sheet [FR6.2]. Which seat
 * may be deleted, and whether the student may be removed, are the
 * server's answers; a refusal is shown in the server's own words [D4].
 *
 * **Nothing is written by choosing.** "Add to another batch" enrols only
 * when Add is pressed; leaving a batch and removing the student each ask
 * first, in a sheet that says what follows and names the verb in red.
 *
 * **A teacher never sees a student's own profile** [TC-13]: only what the
 * teacher recorded, which is all `StudentResponse` carries.
 */
import { useCallback, useId, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { listBatches } from '../../../api/endpoints'
import { ApiError } from '../../../api/errors'
import { initial } from '../../../core/format'
import { useResource } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import {
  Avatar,
  ConfirmSheet,
  ErrorCard,
  Loading,
  Section,
  Sheet,
  Snackbar,
  StaleBanner,
  TopBar,
} from '../../../ui/components'
import { flashState } from '../classes/flash'
import { mapBatch } from '../mappers'
import { paths, seatState } from '../paths'
import { removeEnrollment, setInactiveFrom } from '../students/api'
import { bangladeshToday } from '../students/mappers'
import { enrollStudent, readStudent, removeStudent } from './api'
import { EditStudentSheet } from './EditStudentSheet'
import {
  guardianContactLine,
  linkKey,
  mapStudent,
  otherBatches,
  studentContactLine,
  type SeatLine,
  type Student,
} from './mappers'

type Dialog =
  | { kind: 'leave'; seat: SeatLine }
  | { kind: 'remove' }
  | { kind: 'remove-seat'; seat: SeatLine }
  | { kind: 'edit' }
  | null

export function StudentDetail() {
  const { studentId = '' } = useParams()
  const { t, message } = useT()
  const navigate = useNavigate()
  const ids = useId()
  const { resource, reload } = useResource(
    (signal) =>
      Promise.all([readStudent(studentId, signal), listBatches(signal)]).then(([s, b]) => ({
        student: mapStudent(s),
        batches: b.map(mapBatch),
      })),
    [studentId],
  )
  const [dialog, setDialog] = useState<Dialog>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [snack, setSnack] = useState<string | null>(null)
  const [addTo, setAddTo] = useState('')
  const [addError, setAddError] = useState<string | null>(null)
  const dismiss = useCallback(() => setSnack(null), [])
  const close = useCallback(() => {
    setDialog(null)
    setFailure(null)
  }, [])

  const errorText = (e: unknown) =>
    message(e instanceof ApiError ? e.messageKey : 'error.unexpected')

  /** A write from a sheet: a refusal stays in the sheet, so the choice can be retried. */
  async function act(write: () => Promise<unknown>, done: string, after: () => void = reload) {
    setBusy(true)
    setFailure(null)
    try {
      await write()
      setDialog(null)
      setSnack(done)
      after()
    } catch (e) {
      setFailure(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  async function enrol(student: Student, batchId: string, batchName: string) {
    setBusy(true)
    setAddError(null)
    try {
      await enrollStudent(student.id, batchId)
      setAddTo('')
      setSnack(t('web_people_added_to', batchName))
      reload()
    } catch (e) {
      setAddError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  if (resource.state === 'loading') {
    return (
      <>
        <TopBar title={t('students_title')} back={paths.students()} />
        <Loading rows={4} />
      </>
    )
  }
  if (resource.state === 'failed') {
    return (
      <>
        <TopBar title={t('students_title')} back={paths.students()} />
        <ErrorCard
          title={t('student_detail_error_title')}
          error={resource.error}
          onRetry={reload}
        />
      </>
    )
  }

  const { student, batches } = resource.data
  // Never decide on stale data: a failed refresh hides the writes.
  const fresh = resource.error === null
  const others = otherBatches(student, batches)
  const chosen = others.find((b) => b.id === addTo) ?? null
  const studentContact = studentContactLine(student)
  const guardianContact = guardianContactLine(student)
  const guardianLabel = guardianContact
    ? `${t('student_detail_guardian_link')} · ${guardianContact}`
    : t('student_detail_guardian_link')
  const failureBanner = failure ? (
    <div className="banner error" role="alert" style={{ marginBottom: 12 }}>
      {failure}
    </div>
  ) : null

  return (
    <>
      <TopBar title={student.name} back={paths.students()} />
      {resource.error ? <StaleBanner error={resource.error} loadedAt={resource.loadedAt} /> : null}
      <div className="student-detail">
        <section className="card people-summary" style={{ marginTop: 8 }}>
          <Avatar letter={initial(student.name)} primary />
          <div className="grow">
            <div className="label">{t('student_detail_total_due')}</div>
            <div className="amount people-total">{student.totalOutstanding.format()}</div>
            <div className="meta">{t('web_people_batch_count', student.seats.length)}</div>
          </div>
        </section>

        <Section title={t('student_detail_batches')}>
          {student.seats.length === 0 ? (
            <p className="meta">{t('student_detail_no_batches')}</p>
          ) : (
            <>
              <ul className="list card people-seats" style={{ padding: 0 }}>
                {student.seats.map((seat) => (
                  <li key={seat.enrollmentId}>
                    <Link
                      className="row"
                      to={paths.seatFees(seat.enrollmentId)}
                      state={seatState(student.name, seat.batchName)}
                    >
                      <span className="grow">
                        <span className="title" style={{ display: 'block' }}>
                          {seat.batchName}
                        </span>
                        <span className="meta">
                          {[
                            seat.fee ? t('student_detail_seat_fee', seat.fee.format()) : null,
                            seat.active ? null : t('student_detail_left'),
                          ]
                            .filter(Boolean)
                            .join(' · ') || null}
                        </span>
                      </span>
                      <span className="end">
                        <span className="amount">{seat.outstanding.format()}</span>
                        <span className="meta">{t('web_people_owed_label')}</span>
                      </span>
                    </Link>
                    {fresh && seat.removable ? (
                      <button
                        type="button"
                        className="btn btn-text seat-action"
                        disabled={busy}
                        // The screen lists several batches: the name says which.
                        aria-label={t('web_students_remove_seat_named', seat.batchName)}
                        onClick={() => setDialog({ kind: 'remove-seat', seat })}
                      >
                        {t('student_detail_remove_seat')}
                      </button>
                    ) : fresh && seat.active ? (
                      <button
                        type="button"
                        className="btn btn-text seat-action"
                        disabled={busy}
                        aria-label={t('web_people_leave_named', seat.batchName)}
                        onClick={() => setDialog({ kind: 'leave', seat })}
                      >
                        {t('student_detail_leave')}
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
              <p className="meta">{t('web_people_seat_hint')}</p>
            </>
          )}
        </Section>

        {others.length > 0 && fresh ? (
          <section className="card people-add-batch">
            <h2 className="people-card-title">{t('student_detail_add_batch')}</h2>
            <div className="people-add-row">
              <div className="field grow" style={{ margin: 0 }}>
                <label htmlFor={`${ids}-add`}>{t('web_people_batch_label')}</label>
                <select
                  id={`${ids}-add`}
                  value={addTo}
                  disabled={busy}
                  aria-describedby={`${ids}-add-help${addError ? ` ${ids}-add-error` : ''}`}
                  onChange={(e) => {
                    setAddTo(e.target.value)
                    setAddError(null)
                  }}
                >
                  <option value="">{t('web_people_choose_batch')}</option>
                  {others.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.defaultFee ? `${b.name} · ${b.defaultFee.format()}` : b.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="btn btn-tonal"
                disabled={busy || chosen === null}
                onClick={() => chosen && void enrol(student, chosen.id, chosen.name)}
              >
                {t('web_people_add')}
              </button>
            </div>
            {addError ? (
              <span id={`${ids}-add-error`} className="field-error" role="alert">
                {addError}
              </span>
            ) : null}
            <p id={`${ids}-add-help`} className="meta" style={{ marginBottom: 0 }}>
              {t('web_people_add_hint')}
            </p>
          </section>
        ) : null}

        <Section
          title={t('web_people_contact_title')}
          aside={
            <button
              type="button"
              className="btn btn-text btn-small"
              disabled={busy}
              onClick={() => setDialog({ kind: 'edit' })}
            >
              {t('web_student_edit_title')}
            </button>
          }
        >
          <div className="card">
            <div className="kv-row">
              <span className="grow">
                <span className="meta" style={{ display: 'block' }}>
                  {t('student_detail_student_link')}
                </span>
                {studentContact ? <span>{studentContact}</span> : null}
              </span>
              <span className="title">{t(linkKey(student.studentState))}</span>
            </div>
            <div className="kv-row">
              <span className="meta grow">{guardianLabel}</span>
              <span className="title">{t(linkKey(student.guardianState))}</span>
            </div>
          </div>
          <p className="meta">{t('web_people_private_note')}</p>
        </Section>

        <section className="card people-remove">
          <h2 className="people-card-title">{t('student_detail_remove')}</h2>
          <p className="meta">{t('student_detail_remove_body')}</p>
          <button
            type="button"
            className="btn btn-danger"
            disabled={!student.removable || !fresh || busy}
            aria-describedby={student.removable ? undefined : `${ids}-remove-why`}
            onClick={() => setDialog({ kind: 'remove' })}
          >
            {t('student_detail_remove')}
          </button>
          {student.removable ? null : (
            <p id={`${ids}-remove-why`} className="meta" style={{ marginBottom: 0 }}>
              {t('student_detail_remove_blocked')}
            </p>
          )}
        </section>
      </div>

      {dialog?.kind === 'leave' ? (
        <Sheet
          title={t('student_detail_leave_title', student.name, dialog.seat.batchName)}
          onClose={close}
        >
          {failureBanner}
          <ul className="people-consequences">
            <li>{t('web_people_leave_no_new_fees')}</li>
            <li>{t('web_people_leave_owed', dialog.seat.outstanding.format())}</li>
            <li>{t('web_people_leave_records')}</li>
          </ul>
          <div className="button-row">
            <button
              type="button"
              className="btn btn-destructive btn-money"
              disabled={busy}
              onClick={() =>
                void act(
                  () => setInactiveFrom(dialog.seat.enrollmentId, bangladeshToday()),
                  t('web_people_left_done', dialog.seat.batchName),
                )
              }
            >
              {t('student_detail_leave')}
            </button>
            <button type="button" className="btn btn-text btn-money" data-autofocus onClick={close}>
              {t('web_people_keep_in_batch')}
            </button>
          </div>
        </Sheet>
      ) : null}
      {dialog?.kind === 'remove' ? (
        <Sheet title={t('student_detail_remove_title', student.name)} onClose={close}>
          {failureBanner}
          <ul className="people-consequences">
            <li>{t('web_people_remove_list')}</li>
            <li>{t('web_people_remove_records')}</li>
          </ul>
          <div className="button-row">
            <button
              type="button"
              className="btn btn-destructive btn-money"
              disabled={busy}
              onClick={() =>
                void act(
                  () => removeStudent(student.id),
                  t('web_people_removed_done', student.name),
                  () =>
                    navigate(paths.students(), {
                      replace: true,
                      state: flashState({ text: t('web_people_removed_done', student.name) }),
                    }),
                )
              }
            >
              {t('student_detail_remove')}
            </button>
            <button type="button" className="btn btn-text btn-money" data-autofocus onClick={close}>
              {t('web_people_keep_student')}
            </button>
          </div>
        </Sheet>
      ) : null}
      {dialog?.kind === 'remove-seat' ? (
        // The same confirmation the Students tab asks for the same write
        // [UX-8], naming the batch, since this screen lists several.
        <ConfirmSheet
          title={t('roster_remove_confirm_title')}
          body={failure ?? t('web_students_remove_seat_body', student.name, dialog.seat.batchName)}
          confirmLabel={t('roster_remove_confirm')}
          busy={busy}
          onConfirm={() =>
            void act(
              () => removeEnrollment(dialog.seat.enrollmentId),
              t('web_people_seat_removed_done', dialog.seat.batchName),
            )
          }
          onCancel={close}
        />
      ) : null}
      {dialog?.kind === 'edit' ? (
        <EditStudentSheet
          student={student}
          onClose={close}
          onSaved={() => {
            setDialog(null)
            setSnack(t('web_student_edit_saved'))
            reload()
          }}
        />
      ) : null}
      {snack ? <Snackbar text={snack} onDismiss={dismiss} /> : null}
    </>
  )
}
