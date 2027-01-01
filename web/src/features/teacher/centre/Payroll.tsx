/**
 * A centre's payroll, a month at a time, in the order the API runs it:
 * draw the lines from the staff records, add bonuses and deductions to
 * drafts, approve each line (or every draft at once), then record each
 * payment. Every figure is the server's — the base from the classes held,
 * what is owed, paid and left — and every refusal is its message.
 *
 * **Nothing irreversible happens on one tap.** Drawing, approving a line
 * and approving every draft each ask first, and the confirm button names
 * the step and the month or amount ("Draw Nov 2026 payroll", "Approve
 * ৳8,000"). Approving every draft sends one approval per line, so one
 * failure leaves the others standing: the result says how many went
 * through and offers Retry for the rest. Every success names its result.
 */
import { useRef, useState } from 'react'
import {
  addSalaryAdjustment,
  approveSalary,
  drawPayroll,
  paySalary,
  readPayroll,
  removeSalaryAdjustment,
} from '../../../api/endpoints'
import { formatMonthYear } from '../../../core/format'
import { Money } from '../../../core/money'
import { useResource } from '../../../core/useResource'
import { useWide } from '../../../core/useWide'
import { useT } from '../../../i18n/i18n'
import {
  ErrorCard,
  Loading,
  Section,
  Sheet,
  Snackbar,
  StaleBanner,
  TopBar,
} from '../../../ui/components'
import { mutationId } from '../classes/api'
import { dhakaToday } from '../money/format'
import { currentMonth, shiftMonth } from '../money/spending'
import {
  Badge,
  ConfirmStep,
  countText,
  failureText,
  FailureNote,
  StaffPayrollTabs,
} from './centreUi'
import { adjustmentBody, basisLine, paymentBody, type SalaryLine } from './payroll'

const money = (wire: string) => Money.fromWire(wire).format()

function AdjustSheet({
  line,
  month,
  onClose,
  onDone,
}: {
  line: SalaryLine
  month: string
  onClose: () => void
  onDone: (text: string) => void
}) {
  const { t, message } = useT()
  const [kind, setKind] = useState<'addition' | 'deduction'>('addition')
  const [label, setLabel] = useState('')
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const body = adjustmentBody(kind, label, typed)

  async function save() {
    if (!body) return
    setBusy(true)
    setFailure(null)
    try {
      await addSalaryAdjustment(line.line_id, body)
      onDone(
        t(
          kind === 'addition' ? 'web_payroll_bonus_added' : 'web_payroll_deduction_added',
          body.label,
          Money.fromWire(body.amount).format(),
          line.staff_name,
        ),
      )
    } catch (e) {
      setFailure(failureText(e, t, message))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      title={t('payroll_adjust')}
      subtitle={`${line.staff_name} · ${month}`}
      onClose={onClose}
      dirty={label.trim() !== '' || typed.trim() !== ''}
    >
      <div className="segmented" role="group" aria-label={t('web_payroll_adjust_kind')}>
        {(['addition', 'deduction'] as const).map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
            {t(k === 'addition' ? 'payroll_addition' : 'payroll_deduction')}
          </button>
        ))}
      </div>
      <div className="field">
        <label htmlFor="pa-label">{t('payroll_label')}</label>
        <input
          id="pa-label"
          maxLength={80}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="pa-amount">{t('payroll_amount')}</label>
        <div className="centre-money-input">
          <span aria-hidden="true">৳</span>
          <input
            id="pa-amount"
            inputMode="decimal"
            value={typed}
            aria-describedby="pa-amount-help"
            onChange={(e) => setTyped(e.target.value)}
          />
        </div>
        <span id="pa-amount-help" className="help">
          {t('web_payroll_adjust_help')}
        </span>
      </div>
      {failure ? <FailureNote text={failure} onRetry={() => void save()} /> : null}
      <div className="button-row">
        <button type="button" className="btn btn-outline" onClick={onClose}>
          {t('action_cancel')}
        </button>
        <button
          type="button"
          className="btn btn-primary grow"
          disabled={!body || busy}
          onClick={() => void save()}
        >
          {t(kind === 'addition' ? 'web_payroll_add_bonus' : 'web_payroll_add_deduction')}
        </button>
      </div>
    </Sheet>
  )
}

function PaySheet({
  line,
  month,
  onClose,
  onDone,
}: {
  line: SalaryLine
  month: string
  onClose: () => void
  onDone: (text: string) => void
}) {
  const { t, message } = useT()
  const [prefilled] = useState(() => Money.fromWire(line.remaining).wire)
  const [typed, setTyped] = useState(prefilled)
  const [paidOn, setPaidOn] = useState(dhakaToday)
  const [startDay] = useState(paidOn)
  const [note, setNote] = useState('')
  const [key] = useState(mutationId)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const body = paymentBody(typed, paidOn, note, key)

  async function save() {
    if (!body) return
    setBusy(true)
    setFailure(null)
    try {
      await paySalary(line.line_id, body)
      onDone(
        t('web_payroll_paid_snack', Money.fromWire(body.amount).format(), line.staff_name, month),
      )
    } catch (e) {
      setFailure(failureText(e, t, message))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      title={t('payroll_pay_title')}
      subtitle={`${line.staff_name} · ${month} · ${t('payroll_owed', money(line.remaining))}`}
      onClose={onClose}
      dirty={typed !== prefilled || paidOn !== startDay || note.trim() !== ''}
    >
      <p className="meta" style={{ marginTop: 0 }}>
        {t('payroll_paid_remaining', money(line.paid), money(line.remaining))}
      </p>
      <div className="field">
        <label htmlFor="pp-amount">{t('payroll_amount')}</label>
        <div className="centre-money-input">
          <span aria-hidden="true">৳</span>
          <input
            id="pp-amount"
            inputMode="decimal"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor="pp-date">{t('payroll_paid_on')}</label>
        <input
          id="pp-date"
          type="date"
          value={paidOn}
          onChange={(e) => setPaidOn(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="pp-note">{t('payroll_note')}</label>
        <input
          id="pp-note"
          maxLength={200}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      {failure ? <FailureNote text={failure} onRetry={() => void save()} /> : null}
      <p className="help">{t('web_payroll_pay_help')}</p>
      <div className="button-row">
        <button type="button" className="btn btn-outline" onClick={onClose}>
          {t('action_cancel')}
        </button>
        <button
          type="button"
          className="btn btn-primary grow"
          disabled={!body || busy}
          onClick={() => void save()}
        >
          {t('web_payroll_record_payment')}
        </button>
      </div>
    </Sheet>
  )
}

/** One line's card, shared by the manager's payroll and the teacher's My pay. */
export function SalaryCard({
  line,
  actions,
  onRemoveAdjustment,
  disabled = false,
}: {
  line: SalaryLine
  actions?: React.ReactNode
  onRemoveAdjustment?: (adjustment: Adjustment) => void
  /** While a write is on its way or the line is not confirmed fresh. */
  disabled?: boolean
}) {
  const { t, plural } = useT()
  const approved = line.status === 'approved'
  return (
    <article className="card centre-line">
      <div className="centre-line-head">
        <span className="title grow">{line.staff_name}</span>
        <Badge tone={approved ? 'chip-paid' : 'chip-due'}>
          {approved ? t('payroll_status_approved') : t('payroll_status_draft')}
        </Badge>
      </div>
      <div className="meta">
        {basisLine(line, { t, plural })} · {t('payroll_owed', money(line.owed))}
      </div>
      <div className="meta">
        {t('payroll_paid_remaining', money(line.paid), money(line.remaining))}
      </div>
      {line.adjustments.length > 0 ? (
        <ul className="meta centre-adjustments">
          {line.adjustments.map((a) => (
            <li key={a.adjustment_id}>
              <span className="grow">
                {t(
                  a.kind === 'addition'
                    ? 'web_payroll_adjustment_plus'
                    : 'web_payroll_adjustment_minus',
                  money(a.amount),
                  a.label,
                )}
              </span>
              {onRemoveAdjustment ? (
                <button
                  type="button"
                  className="btn btn-text btn-small"
                  disabled={disabled}
                  // Every row says "Remove"; the name says which one [UX-9].
                  aria-label={t('web_payroll_remove_named', a.label)}
                  onClick={() => onRemoveAdjustment(a)}
                >
                  {t('payroll_remove')}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {actions ? <div className="button-row">{actions}</div> : null}
    </article>
  )
}

type Adjustment = SalaryLine['adjustments'][number]

type Open =
  | { sheet: 'adjust' | 'pay' | 'approve'; line: SalaryLine }
  | { sheet: 'remove'; line: SalaryLine; adjustment: Adjustment }
  | { sheet: 'draw' | 'approve-all' }
  | null

/** What an approve-all left behind: the lines that failed, each with why. */
interface BulkResult {
  approved: number
  failed: { line: SalaryLine; text: string }[]
}

export function Payroll() {
  const { t, lang, message, plural } = useT()
  const wide = useWide()
  const [month, setMonth] = useState(currentMonth)
  // A month switch starts from loading (useResource drops the old key's
  // lines), so last month's line ids never sit under this month's heading.
  const { resource, reload } = useResource((signal) => readPayroll(month, signal), [month])
  const [open, setOpen] = useState<Open>(null)
  const [snack, setSnack] = useState<string | null>(null)
  const [bulk, setBulk] = useState<BulkResult | null>(null)
  const [stepFailure, setStepFailure] = useState<string | null>(null)
  // One write at a time: a double click must not send a second money POST.
  const [busy, setBusy] = useState(false)
  const writing = useRef(false)

  const monthName = formatMonthYear(month, lang)
  // Decide only on lines the last read confirmed: not while a re-read is
  // on its way, and not over lines a failed re-read could not confirm.
  const fresh = resource.state === 'loaded' && !resource.refreshing && resource.error === null
  const canAct = fresh && !busy
  const lines = resource.state === 'loading' || resource.state === 'failed' ? [] : resource.data
  const drafts = lines.filter((l) => l.status === 'draft')
  const approved = lines.filter((l) => l.status === 'approved')

  /** Run one write from a confirmation; the sheet stays open on failure. */
  async function step(work: () => Promise<string>) {
    if (writing.current) return
    writing.current = true
    setBusy(true)
    setStepFailure(null)
    try {
      const text = await work()
      setOpen(null)
      setSnack(text)
      reload()
    } catch (e) {
      setStepFailure(failureText(e, t, message))
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  /** Approve each line in turn; one failure never undoes the others. */
  async function approveEach(targets: SalaryLine[]) {
    if (writing.current) return
    writing.current = true
    setBusy(true)
    setOpen(null)
    setBulk(null)
    const result: BulkResult = { approved: 0, failed: [] }
    for (const line of targets) {
      try {
        await approveSalary(line.line_id)
        result.approved += 1
      } catch (e) {
        result.failed.push({ line, text: failureText(e, t, message) })
      }
    }
    setBulk(result)
    writing.current = false
    setBusy(false)
    reload()
  }

  function close() {
    setOpen(null)
    setStepFailure(null)
  }

  const drawButton = (again: boolean) => (
    <button
      type="button"
      className={again ? 'btn btn-text btn-small' : 'btn btn-primary'}
      disabled={!canAct}
      onClick={() => setOpen({ sheet: 'draw' })}
    >
      {again ? t('web_payroll_draw_again', monthName) : t('web_payroll_draw_named', monthName)}
    </button>
  )

  const lineCard = (line: SalaryLine) => (
    <SalaryCard
      key={line.line_id}
      line={line}
      disabled={!canAct}
      onRemoveAdjustment={
        line.status === 'draft'
          ? (adjustment) => setOpen({ sheet: 'remove', line, adjustment })
          : undefined
      }
      actions={
        line.status === 'draft' ? (
          <>
            <button
              type="button"
              className="btn btn-outline"
              disabled={!canAct}
              onClick={() => setOpen({ sheet: 'adjust', line })}
            >
              {t('payroll_adjust')}
            </button>
            <button
              type="button"
              className="btn btn-primary grow"
              disabled={!canAct}
              onClick={() => setOpen({ sheet: 'approve', line })}
            >
              {t('web_payroll_approve_amount', money(line.owed))}
            </button>
          </>
        ) : !Money.fromWire(line.remaining).isZero() ? (
          <button
            type="button"
            className="btn btn-primary grow"
            disabled={!canAct}
            onClick={() => setOpen({ sheet: 'pay', line })}
          >
            {t('web_payroll_pay_amount', money(line.remaining))}
          </button>
        ) : null
      }
    />
  )

  let body: React.ReactNode
  if (resource.state === 'loading') body = <Loading rows={3} />
  else if (resource.state === 'failed')
    body = <ErrorCard title={t('payroll_title')} error={resource.error} onRetry={reload} />
  else if (resource.data.length === 0)
    body = (
      <section className="card centre-empty">
        <h2 className="title">{t('web_payroll_not_drawn', monthName)}</h2>
        <p className="meta">{t('web_payroll_not_drawn_body')}</p>
        <div className="button-row">{drawButton(false)}</div>
      </section>
    )
  else
    body = (
      <>
        {resource.error ? (
          <StaleBanner error={resource.error} loadedAt={resource.loadedAt} />
        ) : null}
        <p className="meta centre-summary">
          {t(
            'web_payroll_summary',
            countText(t, 'web_payroll_salaries', lines.length),
            approved.length,
            drafts.length,
          )}
        </p>
        {drafts.length > 0 ? (
          <Section title={t('web_payroll_drafts_title', drafts.length)}>
            <div className={wide ? 'grid-2' : 'centre-lines'}>{drafts.map(lineCard)}</div>
          </Section>
        ) : null}
        {approved.length > 0 ? (
          <Section title={t('web_payroll_approved_title', approved.length)}>
            <div className={wide ? 'grid-2' : 'centre-lines'}>{approved.map(lineCard)}</div>
          </Section>
        ) : null}
        <div className="button-row">{drawButton(true)}</div>
        {drafts.length > 1 ? (
          <div className="action-bar">
            <button
              type="button"
              className="btn btn-primary btn-money"
              disabled={!canAct}
              onClick={() => setOpen({ sheet: 'approve-all' })}
            >
              {t('web_payroll_approve_all', drafts.length)}
            </button>
          </div>
        ) : null}
      </>
    )

  return (
    <>
      <TopBar title={t('web_nav_staff_payroll')} back={wide ? undefined : '/more'} />
      <StaffPayrollTabs />
      <div className="centre-month">
        <button
          type="button"
          className="icon-btn"
          aria-label={t('web_payroll_prev_month', formatMonthYear(shiftMonth(month, -1), lang))}
          disabled={busy}
          onClick={() => {
            setBulk(null)
            setMonth(shiftMonth(month, -1))
          }}
        >
          ‹
        </button>
        <h2 className="grow" aria-live="polite">
          {monthName}
        </h2>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('web_payroll_next_month', formatMonthYear(shiftMonth(month, 1), lang))}
          disabled={busy || month >= currentMonth()}
          onClick={() => {
            setBulk(null)
            setMonth(shiftMonth(month, 1))
          }}
        >
          ›
        </button>
      </div>
      {bulk && bulk.failed.length === 0 ? (
        <div className="banner" role="status">
          <span className="grow">
            {t(
              'web_payroll_bulk_all',
              countText(t, 'web_payroll_salaries', bulk.approved),
              monthName,
            )}
          </span>
        </div>
      ) : null}
      {bulk && bulk.failed.length > 0 ? (
        <FailureNote
          text={[
            t('web_payroll_bulk_partial', bulk.approved, bulk.failed.length),
            ...bulk.failed.map((f) => t('web_payroll_bulk_failed_line', f.line.staff_name, f.text)),
          ].join(' ')}
          onRetry={canAct ? () => void approveEach(bulk.failed.map((f) => f.line)) : undefined}
        />
      ) : null}
      {body}
      {open?.sheet === 'draw' ? (
        <ConfirmStep
          title={t('web_payroll_draw_title', monthName)}
          confirmLabel={t('web_payroll_draw_named', monthName)}
          cancelLabel={t('web_centre_not_now')}
          busy={busy}
          failure={stepFailure}
          onConfirm={() =>
            void step(async () => {
              const drawn = await drawPayroll(month)
              return t(
                'web_payroll_drawn_snack',
                monthName,
                countText(t, 'web_payroll_salaries', drawn.length),
              )
            })
          }
          onCancel={close}
        >
          <p className="meta">
            {lines.length > 0 ? t('web_payroll_draw_again_body') : t('web_payroll_draw_body')}
          </p>
        </ConfirmStep>
      ) : null}
      {open?.sheet === 'approve' ? (
        <ConfirmStep
          title={t('web_payroll_approve_title', open.line.staff_name, monthName)}
          confirmLabel={t('web_payroll_approve_amount', money(open.line.owed))}
          cancelLabel={t('web_centre_not_now')}
          busy={busy}
          failure={stepFailure}
          onConfirm={() => {
            const { line } = open
            void step(async () => {
              await approveSalary(line.line_id)
              return t('web_payroll_approved_snack', line.staff_name, monthName, money(line.owed))
            })
          }}
          onCancel={close}
        >
          <p className="meta">{t('web_payroll_approve_body')}</p>
        </ConfirmStep>
      ) : null}
      {open?.sheet === 'approve-all' ? (
        <ConfirmStep
          title={plural('payroll_approve_all_title', drafts.length, monthName)}
          confirmLabel={plural('payroll_approve_all_confirm', drafts.length)}
          cancelLabel={t('web_centre_not_now')}
          busy={busy}
          onConfirm={() => void approveEach(drafts)}
          onCancel={close}
        >
          <ul className="list centre-confirm-list">
            {drafts.map((l) => (
              <li key={l.line_id}>
                <div className="row">
                  <span className="grow">{l.staff_name}</span>
                  <span className="amount">{money(l.owed)}</span>
                </div>
              </li>
            ))}
          </ul>
          <p className="meta">{t('web_payroll_approve_all_body')}</p>
        </ConfirmStep>
      ) : null}
      {open?.sheet === 'adjust' ? (
        <AdjustSheet
          line={open.line}
          month={monthName}
          onClose={close}
          onDone={(text) => {
            close()
            setSnack(text)
            reload()
          }}
        />
      ) : null}
      {open?.sheet === 'pay' ? (
        <PaySheet
          line={open.line}
          month={monthName}
          onClose={close}
          onDone={(text) => {
            close()
            setSnack(text)
            reload()
          }}
        />
      ) : null}
      {open?.sheet === 'remove' ? (
        <ConfirmStep
          title={t('web_payroll_remove_title')}
          confirmLabel={t('web_payroll_remove_named', open.adjustment.label)}
          cancelLabel={t('web_centre_keep')}
          tone="danger"
          busy={busy}
          failure={stepFailure}
          onConfirm={() => {
            const { line, adjustment } = open
            void step(async () => {
              await removeSalaryAdjustment(line.line_id, adjustment.adjustment_id)
              return t('web_payroll_removed_snack', adjustment.label, line.staff_name)
            })
          }}
          onCancel={close}
        >
          <p className="meta">
            {t('web_payroll_remove_body', open.adjustment.label, open.line.staff_name)}
          </p>
        </ConfirmStep>
      ) : null}
      {snack ? <Snackbar text={snack} onDismiss={() => setSnack(null)} /> : null}
    </>
  )
}
