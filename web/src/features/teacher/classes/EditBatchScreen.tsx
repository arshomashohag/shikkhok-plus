/**
 * Edit batch: subjects, name, monthly fee and due day — the fields
 * Android's EditBatchScreen offers — with the class days and times one tap
 * away on the schedule. Only fields that changed are sent. Whether a
 * subject can be removed is the server's call: one with classes or exams
 * recorded against it is refused with its own message.
 *
 * Below the form, **Share marksheet with the batch** [BR5.4]: its own
 * write, sent the moment it is flipped, not part of Save changes, and
 * headed so.
 *
 * **Ending a batch** is `active: false`, asked about first with what it
 * does: no new fee months and no new classes, while what is already owed
 * stays on record. An ended batch can be reopened from here.
 */
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { listBatches, type Schemas } from '../../../api/endpoints'
import { ApiError } from '../../../api/errors'
import { Money } from '../../../core/money'
import { useResource } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import { ConfirmSheet, ErrorCard, Loading, Section, Snackbar, TopBar } from '../../../ui/components'
import { ChevronIcon } from '../../../ui/icons'
import { useScheduleLine } from '../Batches'
import { mapBatch } from '../mappers'
import { paths } from '../paths'
import { setMarksheetVisibility, updateBatch } from './api'
import { DueDaySelect, FeeInput, SubjectChips, withPending } from './BatchFields'
import { flashState } from './flash'
import { useLeaveGuard } from './leaveGuard'

type Batch = Schemas['BatchResponse']

interface Values {
  name: string
  subjects: string
  fee: string
  dueDay: string
}

export function valuesOf(batch: Batch): Values {
  return {
    name: batch.name,
    subjects: (batch.subjects as string[]).join(', '),
    fee: batch.default_fee ? Money.fromWire(batch.default_fee).formatExact().replace('৳', '') : '',
    dueDay: batch.fee_due_day ? String(batch.fee_due_day) : '',
  }
}

export function splitSubjects(raw: string): string[] {
  return raw
    .split(/[,،]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/**
 * The PATCH body: only what changed, so an untouched field is never
 * re-sent. `null` when nothing changed.
 */
export function changes(
  batch: Batch,
  next: { name: string; subjects: string[]; fee: Money | null; dueDay: number | null },
): Schemas['BatchUpdateRequest'] | null {
  const body: Schemas['BatchUpdateRequest'] = {}
  if (next.name !== batch.name) body.name = next.name
  const before = (batch.subjects as string[]).join('\u0000')
  if (next.subjects.join('\u0000') !== before) body.subjects = next.subjects
  if ((next.fee?.wire ?? null) !== (batch.default_fee ?? null))
    body.default_fee = next.fee?.wire ?? null
  if (next.dueDay !== (batch.fee_due_day ?? null)) body.fee_due_day = next.dueDay
  return Object.keys(body).length > 0 ? body : null
}

export function EditBatchScreen() {
  const { batchId = '' } = useParams()
  const { t } = useT()
  const [snack, setSnack] = useState<string | null>(null)
  const { resource, reload } = useResource(
    (signal) => listBatches(signal).then((all) => all.find((b) => b.id === batchId) ?? null),
    [batchId],
  )
  const back = paths.batch(batchId)
  const subtitle = resource.state === 'loaded' && resource.data ? resource.data.name : undefined

  return (
    <>
      <TopBar title={t('batch_edit_title')} subtitle={subtitle} back={back} />
      {resource.state === 'loading' ? <Loading rows={3} /> : null}
      {resource.state === 'failed' ? (
        <ErrorCard title={t('batch_edit_title')} error={resource.error} onRetry={reload} />
      ) : null}
      {resource.state === 'loaded' && resource.data === null ? (
        <div className="card meta">{t('batch_not_found')}</div>
      ) : null}
      {resource.state === 'loaded' && resource.data ? (
        <>
          <EditForm batch={resource.data} fresh={resource.error === null} />
          <Section title={t('web_batch_saves_at_once')}>
            <MarksheetToggle batch={resource.data} fresh={resource.error === null} />
          </Section>
          <EndBatch
            batch={resource.data}
            fresh={resource.error === null}
            onReopened={() => {
              setSnack(t('web_batch_reopened'))
              reload()
            }}
          />
        </>
      ) : null}
      {snack ? <Snackbar text={snack} onDismiss={() => setSnack(null)} /> : null}
    </>
  )
}

interface Errors {
  name?: string
  subjects?: string
  fee?: string
}

function EditForm({ batch, fresh }: { batch: Batch; fresh: boolean }) {
  const { t, message } = useT()
  const navigate = useNavigate()
  const scheduleLine = useScheduleLine()
  const start = valuesOf(batch)
  const [name, setName] = useState(start.name)
  const [subjects, setSubjects] = useState<string[]>(() => [...(batch.subjects as string[])])
  const [pending, setPending] = useState('')
  const [fee, setFee] = useState(start.fee)
  const [dueDay, setDueDay] = useState(start.dueDay)
  const [errors, setErrors] = useState<Errors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const back = paths.batch(batch.id)
  const dirty =
    name !== start.name ||
    subjects.join('\u0000') !== (batch.subjects as string[]).join('\u0000') ||
    pending.trim() !== '' ||
    fee !== start.fee ||
    dueDay !== start.dueDay
  const guard = useLeaveGuard(dirty, { back })
  const schedule = scheduleLine(mapBatch(batch))

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const next: Errors = {}
    const trimmed = name.trim()
    const list = withPending(subjects, pending)
    if (!trimmed) next.name = t('web_batch_name_required')
    if (list.length === 0) next.subjects = t('batch_create_subject_required')
    const money = fee.trim() ? Money.fromTyped(fee) : null
    if (fee.trim() && !money) next.fee = t('fee_invalid')
    setErrors(next)
    if (Object.keys(next).length) return
    setSubjects(list)
    setPending('')
    const body = changes(batch, {
      name: trimmed,
      subjects: list,
      fee: money,
      dueDay: dueDay ? Number(dueDay) : null,
    })
    if (!body) {
      guard.release()
      navigate(back, { replace: true })
      return
    }
    setBusy(true)
    setFormError(null)
    try {
      await updateBatch(batch.id, body)
      guard.release()
      navigate(back, {
        replace: true,
        state: flashState({
          text:
            body.default_fee !== undefined
              ? t('web_batch_saved_fee')
              : t('web_classes_batch_saved'),
        }),
      })
    } catch (err) {
      setFormError(
        err instanceof ApiError ? message(err.messageKey, err.details) : t('error_unexpected'),
      )
      setBusy(false)
    }
  }

  return (
    <form className="card" onSubmit={onSubmit} noValidate>
      <SubjectChips
        id="eb-subjects"
        subjects={subjects}
        pending={pending}
        onSubjects={setSubjects}
        onPending={setPending}
        error={errors.subjects}
      />
      <div className="field">
        <label htmlFor="eb-name">{t('batch_create_name')}</label>
        <input
          id="eb-name"
          value={name}
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? 'eb-name-error' : undefined}
        />
        {errors.name ? (
          <span id="eb-name-error" className="field-error">
            {errors.name}
          </span>
        ) : null}
      </div>
      <div className="field">
        <span className="field-label" id="eb-schedule-label">
          {t('web_batch_days_times')}
        </span>
        <Link
          className="link-row"
          to={paths.batchSchedule(batch.id)}
          aria-describedby="eb-schedule-label"
        >
          <span className="grow">{schedule ?? t('schedule_none')}</span>
          <ChevronIcon />
        </Link>
      </div>
      <FeeInput
        id="eb-fee"
        label={t('batch_create_fee')}
        value={fee}
        onChange={setFee}
        help={t('web_batch_fee_forward')}
        error={errors.fee}
      />
      <DueDaySelect id="eb-due" value={dueDay} onChange={setDueDay} />
      {formError ? (
        <div className="banner error" role="alert" style={{ marginTop: 16 }}>
          {formError}
        </div>
      ) : null}
      {fresh ? (
        <div className="button-row">
          <button type="submit" className="btn btn-primary btn-money" disabled={busy}>
            {t('batch_edit_save')}
          </button>
        </div>
      ) : null}
      {guard.prompt}
    </form>
  )
}

/** End this batch, or reopen one that was ended. Both ask the server; neither guesses. */
function EndBatch({
  batch,
  fresh,
  onReopened,
}: {
  batch: Batch
  fresh: boolean
  onReopened: () => void
}) {
  const { t, message } = useT()
  const navigate = useNavigate()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function write(active: boolean) {
    setBusy(true)
    setError(null)
    try {
      await updateBatch(batch.id, { active })
      setAsking(false)
      if (active) onReopened()
      else
        navigate(paths.batches(), {
          replace: true,
          state: flashState({ text: t('web_batch_ended_done', batch.name) }),
        })
    } catch (err) {
      setAsking(false)
      setError(
        err instanceof ApiError ? message(err.messageKey, err.details) : t('error_unexpected'),
      )
    } finally {
      setBusy(false)
    }
  }

  if (!fresh) return null
  return (
    <Section title={batch.active ? t('web_batch_end_heading') : t('web_batch_reopen_heading')}>
      <div className="card">
        <p className="meta" style={{ marginTop: 0 }}>
          {batch.active ? t('web_batch_end_summary') : t('web_batch_reopen_summary')}
        </p>
        {error ? (
          <div className="banner error" role="alert" style={{ marginBottom: 12 }}>
            {error}
          </div>
        ) : null}
        {batch.active ? (
          <button type="button" className="btn btn-danger" onClick={() => setAsking(true)}>
            {t('web_batch_end_open')}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-outline"
            disabled={busy}
            onClick={() => void write(true)}
          >
            {t('web_batch_reopen')}
          </button>
        )}
      </div>
      {asking ? (
        <ConfirmSheet
          title={t('web_batch_end_title', batch.name)}
          body={t('web_batch_end_body')}
          confirmLabel={t('web_batch_end_confirm')}
          cancelLabel={t('web_batch_end_keep')}
          busy={busy}
          onConfirm={() => void write(false)}
          onCancel={() => setAsking(false)}
        />
      ) : null}
    </Section>
  )
}

/**
 * The marksheet toggle [BR5.4].
 *
 * **It shows what the server last confirmed, never what was asked for**
 * [TC-8, D-9]. The switch does not move when clicked; it moves when the
 * server answers with the value now in force. A failed write leaves it
 * where it was, says so, and offers Try again — which repeats that same
 * write, and only when the teacher asks.
 *
 * **Read-only when the batch is inactive, as the server decides**: the
 * batch's `active` flag is the server's statement that it is read-only
 * history, and the write would be refused with `teaching.batch.inactive`.
 * Read-only too while the batch shown could not be refreshed, as Save
 * changes is.
 */
function MarksheetToggle({ batch, fresh }: { batch: Batch; fresh: boolean }) {
  const { t, message } = useT()
  const [visible, setVisible] = useState(batch.marksheet_visible)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<{ error: ApiError; wanted: boolean } | null>(null)
  const readOnly = !batch.active || !fresh
  // The batch is re-read (coming back online, back to a stale tab): a new
  // server value replaces the shown one, unless a write is on its way —
  // then that write's own answer is the newer statement and wins.
  const [read, setRead] = useState(batch.marksheet_visible)
  if (batch.marksheet_visible !== read) {
    setRead(batch.marksheet_visible)
    if (!busy) setVisible(batch.marksheet_visible)
  }

  async function write(wanted: boolean) {
    // Kept focusable while saving (aria-disabled, not disabled), so focus
    // stays on the switch; a press meanwhile is ignored here instead.
    if (busy || readOnly) return
    setBusy(true)
    setFailure(null)
    try {
      const answer = await setMarksheetVisibility(batch.id, wanted)
      setVisible(answer.visible)
    } catch (err) {
      const error =
        err instanceof ApiError ? err : new ApiError(0, 'UNEXPECTED', 'error.unexpected', false)
      setFailure({ error, wanted })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card">
      <label className="choice" htmlFor="eb-marksheet">
        <input
          id="eb-marksheet"
          type="checkbox"
          role="switch"
          checked={visible}
          disabled={readOnly}
          aria-disabled={busy || undefined}
          aria-busy={busy || undefined}
          aria-labelledby="eb-marksheet-label"
          aria-describedby="eb-marksheet-help"
          onChange={() => void write(!visible)}
        />
        <span>
          <strong id="eb-marksheet-label">{t('batch_marksheet_share')}</strong>
          <span id="eb-marksheet-help" className="help">
            {batch.active ? t('batch_marksheet_share_help') : t('teaching_batch_inactive')}
          </span>
        </span>
      </label>
      {failure ? (
        <div className="banner error" role="alert" style={{ marginTop: 16 }}>
          <div>
            <strong>{t('batch_marksheet_share_failed')}</strong>
            <div>{message(failure.error.messageKey, failure.error.details)}</div>
            {failure.error.retryable ? (
              <button
                type="button"
                className="btn btn-outline"
                style={{ marginTop: 8 }}
                disabled={busy}
                onClick={() => void write(failure.wanted)}
              >
                {t('auth_retry')}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  )
}
