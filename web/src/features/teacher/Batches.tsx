/**
 * T6 · Batch list, and T0's "create a batch" form.
 *
 * Each batch shows the money signals the server gives for it: this month's
 * counts (to verify, owe) from the batch's month, and what the batch's
 * seats owe in all from the collections report. Each is read per batch and
 * is optional — a batch whose figures could not be read shows none rather
 * than a wrong one — and none is added up or compared here [TC-9].
 *
 * A phone shows cards; a wide window shows a table, as the web boards do.
 */
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { createBatch, listBatches, readBatchFees } from '../../api/endpoints'
import { ApiError } from '../../api/errors'
import { formatClock, formatMonthYear } from '../../core/format'
import { Money } from '../../core/money'
import { useResource } from '../../core/useResource'
import { useWide } from '../../core/useWide'
import { useT } from '../../i18n/i18n'
import { useSession } from '../../session/session'
import { EmptyState, ErrorCard, Loading, Snackbar, StaleBanner, TopBar } from '../../ui/components'
import { PlusIcon } from '../../ui/icons'
import { DueDaySelect, FeeInput, SubjectChips, withPending } from './classes/BatchFields'
import { useFlash } from './classes/flash'
import { useLeaveGuard } from './classes/leaveGuard'
import { badSlot, slotsFromWeek, weekFromSlots, type WeekDraft } from './classes/mappers'
import { WeekEditor } from './classes/WeekEditor'
import { mapBatch, sortedDays, type BatchSummary } from './mappers'
import { readCollections } from './money/api'
import { paths } from './paths'
import './teacher.css'

/** Server weekday (0 = Monday) → string key. */
export const WEEKDAY_KEYS = [
  'weekday_mon',
  'weekday_tue',
  'weekday_wed',
  'weekday_thu',
  'weekday_fri',
  'weekday_sat',
  'weekday_sun',
] as const

/**
 * "Sun · Tue · Thu · 4:00–5:30 pm". When the days run at different times
 * it says so rather than showing the first day's time for all of them.
 */
export function useScheduleLine() {
  const { t, lang } = useT()
  return (batch: Pick<BatchSummary, 'schedule'>): string | null => {
    const days = sortedDays(batch.schedule)
    if (days.length === 0) return null
    const names = days.map((d) => t(WEEKDAY_KEYS[d] ?? 'weekday_mon')).join(' · ')
    const first = batch.schedule[0]
    if (!first) return names
    const same = batch.schedule.every(
      (s) => s.startTime === first.startTime && s.endTime === first.endTime,
    )
    if (!same) return `${names} · ${t('web_batch_times_vary')}`
    return `${names} · ${formatClock(first.startTime, lang)}–${formatClock(first.endTime, lang)}`
  }
}

/** The month and in-all money signals of one batch, each the server's, each optional. */
interface BatchMoney {
  period: string | null
  checking: number | null
  owe: number | null
  outstanding: Money | null
  owing: number | null
}

async function readBatchMoney(batchId: string, signal?: AbortSignal): Promise<BatchMoney> {
  const [fees, collections] = await Promise.all([
    readBatchFees(batchId, signal).catch(() => null),
    readCollections([batchId], 1, signal).catch(() => null),
  ])
  return {
    period: fees?.period ?? null,
    checking: fees ? fees.counts.checking : null,
    owe: fees ? fees.counts.owed : null,
    outstanding: collections ? Money.fromWire(collections.outstanding) : null,
    owing: collections ? collections.owing_students : null,
  }
}

function useBatchMoney(batchId: string): BatchMoney | null {
  const { resource } = useResource((signal) => readBatchMoney(batchId, signal), [batchId])
  return resource.state === 'loaded' ? resource.data : null
}

/** "2 to verify" and "3 owe · Nov 2026", only when the server counted any. */
function MonthChips({ money }: { money: BatchMoney | null }) {
  const { t, lang } = useT()
  if (!money) return null
  return (
    <span className="batch-chips">
      {money.checking ? (
        <span className="chip chip-verifying">{t('web_batches_to_verify', money.checking)}</span>
      ) : null}
      {money.owe ? (
        <span className="chip chip-due">
          {money.period
            ? t('web_batches_owe_month', money.owe, formatMonthYear(money.period, lang))
            : t('web_batches_owe', money.owe)}
        </span>
      ) : null}
    </span>
  )
}

function OwedText({ money }: { money: BatchMoney | null }) {
  const { t } = useT()
  if (!money?.outstanding || !money.owing) return null
  return <span className="amount">{t('web_batches_owed', money.outstanding.format())}</span>
}

function BatchCard({ batch }: { batch: BatchSummary }) {
  const { t, plural } = useT()
  const scheduleLine = useScheduleLine()
  const money = useBatchMoney(batch.id)
  const schedule = scheduleLine(batch)
  const fee = batch.defaultFee
    ? batch.feeDueDay
      ? t('batch_fee_due', batch.defaultFee.format(), batch.feeDueDay)
      : t('batch_fee_monthly', batch.defaultFee.format())
    : null
  return (
    <Link to={paths.batch(batch.id)} className="card tile batch-card">
      <div>
        <div className="tile-title">{batch.name}</div>
        <div className="meta">{[batch.subjects.join(' · '), fee].filter(Boolean).join(' · ')}</div>
        {schedule ? <div className="meta">{schedule}</div> : null}
      </div>
      <div className="tile-foot">
        <span>
          {plural('batches_student_count', batch.enrollmentCount)}
          {batch.enrollmentCount > 0 && batch.acceptedCount < batch.enrollmentCount
            ? ` · ${t('web_batches_joined', batch.acceptedCount, batch.enrollmentCount)}`
            : ''}
          {batch.enrollmentCount === 0 ? (
            <span className="meta accent"> · {t('batch_add_first_student')}</span>
          ) : null}
        </span>
        <span className="batch-money">
          <MonthChips money={money} />
          <OwedText money={money} />
        </span>
      </div>
    </Link>
  )
}

function BatchRow({ batch }: { batch: BatchSummary }) {
  const { t, plural } = useT()
  const scheduleLine = useScheduleLine()
  const money = useBatchMoney(batch.id)
  return (
    <tr>
      <td>
        <Link className="title" to={paths.batch(batch.id)}>
          {batch.name}
        </Link>
        <div className="meta">
          {[
            batch.subjects.join(' · '),
            batch.feeDueDay ? t('web_batches_due_day', batch.feeDueDay) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </div>
      </td>
      <td>{scheduleLine(batch) ?? <span className="meta">{t('schedule_none')}</span>}</td>
      <td className="num">
        {plural('batches_student_count', batch.enrollmentCount)}
        {batch.enrollmentCount > 0 ? (
          <div className="meta">
            {t('web_batches_joined', batch.acceptedCount, batch.enrollmentCount)}
          </div>
        ) : null}
      </td>
      <td className="num">{batch.defaultFee ? batch.defaultFee.format() : '—'}</td>
      <td>
        <MonthChips money={money} />
      </td>
      <td className="num">
        <OwedText money={money} />
      </td>
    </tr>
  )
}

export function Batches() {
  const { t, plural } = useT()
  const wide = useWide()
  const [flash, dismissFlash] = useFlash()
  const [show, setShow] = useState<'running' | 'ended'>('running')
  const [query, setQuery] = useState('')
  const { resource, reload } = useResource(
    (signal) => listBatches(signal).then((b) => b.map(mapBatch)),
    [],
  )
  const owed = useResource(
    (signal) =>
      readCollections([], 1, signal).then((c) =>
        c.owing_students > 0 ? Money.fromWire(c.outstanding) : null,
      ),
    [],
  )
  const toast = flash ? <Snackbar text={flash.text} onDismiss={dismissFlash} /> : null

  // A phone reaches "New batch" from the floating button; a wide window
  // from the page header, as the web boards put it.
  const fab = wide ? null : (
    <Link to="/batches/new" className="btn btn-primary fab">
      <PlusIcon />
      {t('batch_create_title')}
    </Link>
  )
  const headerAction = wide ? (
    <Link to="/batches/new" className="btn btn-primary">
      <PlusIcon />
      {t('batch_create_title')}
    </Link>
  ) : null

  if (resource.state === 'loading') {
    return (
      <>
        <TopBar title={t('batches_title')} subtitle={t('batches_loading_label')} />
        <Loading rows={4} />
      </>
    )
  }
  if (resource.state === 'failed') {
    return (
      <>
        <TopBar title={t('batches_title')} />
        <ErrorCard title={t('batches_error_title')} error={resource.error} onRetry={reload} />
      </>
    )
  }

  const all = resource.data
  if (all.length === 0) {
    return (
      <>
        <TopBar title={t('batches_title')} subtitle={t('batches_subtitle_none')} />
        <EmptyState
          title={t('batches_empty_title')}
          body={t('batches_empty_body')}
          action={
            <Link to="/batches/new" className="btn btn-primary btn-money">
              {t('batches_create_first')}
            </Link>
          }
        />
        {toast}
      </>
    )
  }

  const running = all.filter((b) => b.active)
  const ended = all.filter((b) => !b.active)
  const shown = (show === 'ended' && ended.length > 0 ? ended : running).filter((b) => {
    const q = query.trim().toLowerCase()
    return !q || [b.name, ...b.subjects].some((s) => s.toLowerCase().includes(q))
  })
  const students = all.reduce((n, b) => n + b.enrollmentCount, 0)
  const owedTotal = owed.resource.state === 'loaded' ? owed.resource.data : null
  const subtitle = [
    plural('batches_count', all.length, plural('batches_student_count', students)),
    owedTotal ? t('web_batches_owed', owedTotal.format()) : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <>
      <TopBar title={t('batches_title')} subtitle={subtitle} actions={headerAction} />
      {resource.error ? <StaleBanner error={resource.error} loadedAt={resource.loadedAt} /> : null}
      <div className="batches-tools">
        {ended.length > 0 ? (
          <div className="segmented" role="group" aria-label={t('web_batches_show')}>
            <button
              type="button"
              aria-pressed={show === 'running'}
              onClick={() => setShow('running')}
            >
              {t('web_batches_running', running.length)}
            </button>
            <button type="button" aria-pressed={show === 'ended'} onClick={() => setShow('ended')}>
              {t('web_batches_ended', ended.length)}
            </button>
          </div>
        ) : null}
        {wide ? (
          <div className="field batches-search">
            <label htmlFor="batches-q" className="visually-hidden">
              {t('web_batches_search')}
            </label>
            <input
              id="batches-q"
              type="search"
              value={query}
              placeholder={t('web_batches_search_hint')}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        ) : null}
      </div>
      {wide ? (
        <section className="card flush" aria-label={t('batches_title')}>
          <div className="table-wrap">
            <table className="data-table batches-table">
              <thead>
                <tr>
                  <th scope="col">{t('web_batches_col_batch')}</th>
                  <th scope="col">{t('web_batches_col_schedule')}</th>
                  <th scope="col" className="num">
                    {t('web_batches_col_students')}
                  </th>
                  <th scope="col" className="num">
                    {t('web_batches_col_fee')}
                  </th>
                  <th scope="col">{t('web_batches_col_month')}</th>
                  <th scope="col" className="num">
                    {t('web_batches_col_owed')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((b) => (
                  <BatchRow key={b.id} batch={b} />
                ))}
              </tbody>
            </table>
          </div>
          {shown.length === 0 ? (
            <p className="meta" style={{ padding: '16px 20px', margin: 0 }}>
              {t('web_batches_no_match')}
            </p>
          ) : null}
        </section>
      ) : (
        <div className="card-grid has-fab">
          {shown.map((b) => (
            <BatchCard key={b.id} batch={b} />
          ))}
        </div>
      )}
      <p className="meta">{t('web_batches_owed_note')}</p>
      {fab}
      {toast}
    </>
  )
}

// ----------------------------------------------------------------- create

interface CreateErrors {
  name?: string
  subjects?: string
  fee?: string
  time?: string
}

export function CreateBatch() {
  const { t, message } = useT()
  const navigate = useNavigate()
  const { refresh } = useSession()
  const [name, setName] = useState('')
  const [subjects, setSubjects] = useState<string[]>([])
  const [pending, setPending] = useState('')
  const [week, setWeek] = useState<WeekDraft>(() => weekFromSlots([]))
  const [fee, setFee] = useState('')
  const [dueDay, setDueDay] = useState('')
  const [errors, setErrors] = useState<CreateErrors>({})
  const [tried, setTried] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const dirty =
    name !== '' ||
    subjects.length > 0 ||
    pending !== '' ||
    week.slots.length > 0 ||
    fee !== '' ||
    dueDay !== ''
  const guard = useLeaveGuard(dirty, {
    back: '/batches',
    title: t('web_batch_new_discard_title'),
    body: t('web_batch_new_discard_body'),
  })
  const bad = badSlot(week)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setTried(true)
    const subjectList = withPending(subjects, pending)
    const next: CreateErrors = {}
    if (!name.trim()) next.name = t('web_batch_name_required')
    if (subjectList.length === 0) next.subjects = t('batch_create_subject_required')
    const money = fee.trim() ? Money.fromTyped(fee) : null
    if (fee.trim() && !money) next.fee = t('fee_invalid')
    if (bad !== null) next.time = t('schedule_end_before_start')
    setErrors(next)
    if (Object.keys(next).length) {
      // Take the person to the first field to fix.
      const first = (['subjects', 'name', 'time', 'fee'] as const).find((k) => next[k])
      const id = { subjects: 'cb-subjects-add', name: 'cb-name', time: 'cb-end', fee: 'cb-fee' }
      document.getElementById(first ? id[first] : '')?.focus()
      return
    }
    setSubjects(subjectList)
    setPending('')
    setBusy(true)
    setFormError(null)
    try {
      const created = await createBatch({
        name: name.trim(),
        subjects: subjectList,
        schedule: slotsFromWeek(week),
        default_fee: money?.wire ?? null,
        fee_due_day: dueDay ? Number(dueDay) : null,
      })
      refresh()
      guard.release()
      navigate(paths.batch(created.id), { replace: true })
    } catch (err) {
      setFormError(
        err instanceof ApiError ? message(err.messageKey, err.details) : t('error_unexpected'),
      )
      setBusy(false)
    }
  }

  const count = Object.keys(errors).length
  const preview = [subjects[0] ?? pending.trim(), name.trim()].filter(Boolean).join(' · ')

  return (
    <>
      <TopBar title={t('batch_create_title')} back="/batches" />
      <form className="card" onSubmit={onSubmit} noValidate>
        {count > 0 ? (
          <div className="banner error" role="alert" style={{ marginBottom: 16 }}>
            <span>
              <strong>{t('web_batch_fix_count', count)}</strong>
            </span>
          </div>
        ) : null}
        <SubjectChips
          id="cb-subjects"
          subjects={subjects}
          pending={pending}
          onSubjects={setSubjects}
          onPending={setPending}
          error={errors.subjects}
        />
        <div className="field">
          <label htmlFor="cb-name">{t('batch_create_name')}</label>
          <input
            id="cb-name"
            value={name}
            maxLength={120}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={['cb-name-help', errors.name ? 'cb-name-error' : null]
              .filter(Boolean)
              .join(' ')}
          />
          <span className="help" id="cb-name-help">
            {preview ? t('web_batch_families_see', preview) : t('web_batch_name_help')}
          </span>
          {errors.name ? (
            <span className="field-error" id="cb-name-error">
              {errors.name}
            </span>
          ) : null}
        </div>
        <WeekEditor
          draft={week}
          onChange={setWeek}
          bad={tried ? bad : null}
          error={tried && bad !== null ? t('schedule_end_before_start') : null}
          idPrefix="cb"
        />
        <FeeInput
          id="cb-fee"
          label={t('batch_create_fee')}
          value={fee}
          onChange={setFee}
          help={t('web_batch_fee_help')}
          error={errors.fee}
        />
        <DueDaySelect id="cb-due" value={dueDay} onChange={setDueDay} />
        {formError ? (
          <div className="banner error" role="alert" style={{ marginTop: 16 }}>
            {formError}
          </div>
        ) : null}
        <div className="action-bar">
          <button type="submit" className="btn btn-primary btn-money" disabled={busy}>
            {busy ? t('batch_create_submitting') : t('batch_create_submit')}
          </button>
        </div>
        {guard.prompt}
      </form>
    </>
  )
}
