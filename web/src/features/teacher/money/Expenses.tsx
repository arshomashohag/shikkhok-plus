/**
 * `/expenses`: one month's spending, recording an expense, voiding one;
 * `/money-summary`: the month's money in and out and what is owed today.
 *
 * Every total and the surplus-or-deficit verdict come from the server.
 * Months carry their year; an expense's date defaults to today in Dhaka,
 * never UTC's today. A voided expense stays listed, crossed out, and the
 * void is confirmed with the verb named ("Void expense" / "Go back").
 */
import { useCallback, useId, useState } from 'react'
import { Link } from 'react-router'
import { ApiError } from '../../../api/errors'
import { formatMonthYear, formatShortDate } from '../../../core/format'
import { useResource } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import {
  EmptyState,
  ErrorCard,
  Loading,
  Section,
  Sheet,
  Snackbar,
  StaleBanner,
  TopBar,
} from '../../../ui/components'
import { WarningIcon } from '../../../ui/icons'
import { mutationId } from '../classes/api'
import { paths } from '../paths'
import { dhakaToday } from './format'
import {
  EXPENSE_CATEGORIES,
  EXPENSE_WHAT_MAX,
  currentMonth,
  expenseBody,
  listExpenses,
  mapExpenseMonth,
  mapSummary,
  openExpense,
  readMoneySummary,
  recordExpense,
  shiftMonth,
  voidExpense,
  type ExpenseInput,
  type ExpenseRow,
} from './spending'
import { MoneyTabs } from './MoneyTabs'

/** A month and its neighbours, each named with its year. */
export function MonthPicker({ month, onMonth }: { month: string; onMonth: (m: string) => void }) {
  const { t, lang } = useT()
  const last = month >= currentMonth()
  return (
    <div className="money-month-nav">
      <button
        type="button"
        className="icon-btn"
        aria-label={t('web_money_prev_month', formatMonthYear(shiftMonth(month, -1), lang))}
        onClick={() => onMonth(shiftMonth(month, -1))}
      >
        <span aria-hidden="true">‹</span>
      </button>
      <h2 className="title" aria-live="polite" style={{ margin: 0 }}>
        {formatMonthYear(month, lang)}
      </h2>
      <button
        type="button"
        className="icon-btn"
        aria-label={
          last
            ? t('web_money_next_month_none')
            : t('web_money_next_month', formatMonthYear(shiftMonth(month, 1), lang))
        }
        disabled={last}
        onClick={() => onMonth(shiftMonth(month, 1))}
      >
        <span aria-hidden="true">›</span>
      </button>
    </div>
  )
}

function errorText(e: unknown, t: (k: string) => string, message: (k: string) => string) {
  const error = e instanceof ApiError ? e : null
  return error?.offline
    ? t('web_money_offline_nothing_changed')
    : message(error?.messageKey ?? 'error.unexpected')
}

function RecordSheet({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t, message } = useT()
  // Today in Dhaka: UTC's today is yesterday between midnight and 6 am.
  const [today] = useState(dhakaToday)
  const [opened] = useState<ExpenseInput>(() => openExpense(mutationId(), today))
  const id = useId()
  const [input, setInput] = useState<ExpenseInput>(opened)
  const dirty = JSON.stringify(input) !== JSON.stringify(opened)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const body = expenseBody(input)
  const set = (patch: Partial<ExpenseInput>) => setInput((i) => ({ ...i, ...patch }))

  async function save() {
    if (!body) return
    setBusy(true)
    setFailure(null)
    try {
      await recordExpense(body)
      onSaved()
    } catch (e) {
      setFailure(errorText(e, t, message))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title={t('expenses_record')} onClose={onClose} dirty={dirty}>
      <fieldset className="field" style={{ marginTop: 0 }}>
        <legend>{t('expenses_category')}</legend>
        <div className="chips">
          {EXPENSE_CATEGORIES.map((c) => (
            <label key={c} className="chip chip-filter record-channel">
              <input
                type="radio"
                name={`${id}-cat`}
                value={c}
                checked={input.category === c}
                onChange={() => set({ category: c })}
              />
              {t(`expenses_cat_${c}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor="exp-what">{t('expenses_what')}</label>
        <input
          id="exp-what"
          maxLength={EXPENSE_WHAT_MAX}
          value={input.what}
          onChange={(e) => set({ what: e.target.value })}
        />
      </div>
      <div className="field">
        <label htmlFor="exp-amount">{t('expenses_amount')}</label>
        <div className="money-input">
          <span aria-hidden="true">৳</span>
          <input
            id="exp-amount"
            inputMode="decimal"
            autoComplete="off"
            value={input.typed}
            aria-describedby="exp-amount-help"
            onChange={(e) => set({ typed: e.target.value })}
          />
        </div>
        <span className="help" id="exp-amount-help">
          {t('web_expenses_amount_help')}
        </span>
      </div>
      <div className="field">
        <label htmlFor="exp-date">{t('expenses_spent_on')}</label>
        <input
          id="exp-date"
          type="date"
          max={today}
          value={input.spentOn}
          aria-describedby="exp-date-help"
          onChange={(e) => set({ spentOn: e.target.value })}
        />
        <span className="help" id="exp-date-help">
          {t('web_expenses_date_help')}
        </span>
      </div>
      <div className="field">
        <label htmlFor="exp-payee">{t('expenses_payee')}</label>
        <input
          id="exp-payee"
          value={input.payee}
          onChange={(e) => set({ payee: e.target.value })}
        />
      </div>
      <div className="field">
        <label htmlFor="exp-note">{t('expenses_note')}</label>
        <input id="exp-note" value={input.note} onChange={(e) => set({ note: e.target.value })} />
      </div>
      {failure ? (
        <div className="banner error" role="alert">
          <WarningIcon />
          <span>{failure}</span>
        </div>
      ) : null}
      <div className="button-row">
        <button type="button" className="btn btn-outline" onClick={onClose}>
          {t('action_cancel')}
        </button>
        <button
          type="button"
          className="btn btn-primary grow"
          disabled={!body || busy}
          aria-describedby={body ? undefined : 'exp-blocked'}
          onClick={() => void save()}
        >
          {t('expenses_save')}
        </button>
      </div>
      {body ? null : (
        <p className="meta" id="exp-blocked">
          {t('web_expenses_blocked')}
        </p>
      )}
    </Sheet>
  )
}

function VoidSheet({
  row,
  onClose,
  onVoided,
}: {
  row: ExpenseRow
  onClose: () => void
  onVoided: () => void
}) {
  const { t, message } = useT()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  async function confirm() {
    setBusy(true)
    setFailure(null)
    try {
      await voidExpense(row.id, reason.trim() || null)
      onVoided()
    } catch (e) {
      setFailure(errorText(e, t, message))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title={t('expenses_void_title')} onClose={onClose} dirty={reason.trim() !== ''}>
      <p className="meta">{t('web_expenses_void_body', row.what, row.amount.format())}</p>
      <div className="field">
        <label htmlFor="void-reason">{t('expenses_void_reason')}</label>
        <input id="void-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      {failure ? (
        <div className="banner error" role="alert">
          <WarningIcon />
          <span>{failure}</span>
        </div>
      ) : null}
      <div className="button-row money-stack">
        <button
          type="button"
          className="btn btn-destructive btn-money"
          disabled={busy}
          onClick={() => void confirm()}
        >
          {t('web_expenses_void_confirm')}
        </button>
        <button type="button" className="btn btn-text btn-money" onClick={onClose}>
          {t('web_money_go_back')}
        </button>
      </div>
    </Sheet>
  )
}

export function Expenses() {
  const { t, lang } = useT()
  const [month, setMonth] = useState(currentMonth)
  const { resource, reload } = useResource(
    (signal) => listExpenses(month, signal).then(mapExpenseMonth),
    [month],
  )
  const [recording, setRecording] = useState(false)
  const [voiding, setVoiding] = useState<ExpenseRow | null>(null)
  const [snack, setSnack] = useState<string | null>(null)
  const dismiss = useCallback(() => setSnack(null), [])
  const add = (
    <button type="button" className="btn btn-primary" onClick={() => setRecording(true)}>
      {t('expenses_record')}
    </button>
  )

  return (
    <>
      <TopBar
        title={t('expenses_title')}
        back="/more"
        actions={
          <>
            <Link className="btn btn-text btn-small" to={paths.moneySummary()}>
              {t('money_open_summary')}
            </Link>
            {add}
          </>
        }
      />
      <MoneyTabs />
      <MonthPicker month={month} onMonth={setMonth} />
      {resource.state === 'loading' ? (
        <Loading />
      ) : resource.state === 'failed' ? (
        <ErrorCard title={t('expenses_load_failed')} error={resource.error} onRetry={reload} />
      ) : (
        <>
          {resource.error ? (
            <StaleBanner error={resource.error} loadedAt={resource.loadedAt} />
          ) : null}
          {resource.data.rows.length === 0 ? (
            <EmptyState
              title={t('web_expenses_empty_title')}
              body={t('expenses_empty')}
              action={add}
            />
          ) : (
            <>
              <div className="card">
                <div className="hero-amount" style={{ margin: 0 }}>
                  {t('expenses_month_total', resource.data.total.format())}
                </div>
                <p className="meta" style={{ margin: 0 }}>
                  {t('web_expenses_voided_not_counted')}
                </p>
              </div>
              <ul className="card flush list" style={{ marginTop: 12 }}>
                {resource.data.rows.map((row) => (
                  <li key={row.id} className="row">
                    <div className="grow">
                      <div
                        className="title"
                        style={row.voided ? { textDecoration: 'line-through' } : undefined}
                      >
                        {row.what}
                      </div>
                      <div className="meta">
                        {t(`expenses_cat_${row.category}`)} · {formatShortDate(row.spentOn, lang)}
                        {row.payee ? ` · ${row.payee}` : ''}
                      </div>
                      {row.voided ? (
                        <div className="meta">
                          <span className="chip chip-neutral">{t('expenses_voided')}</span>
                          {row.voidReason ? ` ${row.voidReason}` : ''}
                        </div>
                      ) : null}
                    </div>
                    <span
                      className="title"
                      style={row.voided ? { textDecoration: 'line-through' } : undefined}
                    >
                      {row.amount.format()}
                    </span>
                    {row.voided ? null : (
                      <button
                        type="button"
                        className="btn btn-text btn-small money-danger-text"
                        aria-label={t('web_expenses_void_row', row.what)}
                        onClick={() => setVoiding(row)}
                      >
                        {t('web_expenses_void_open')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {resource.data.byCategory.length > 0 ? (
                <Section title={t('expenses_by_category')}>
                  <dl className="card money-lines">
                    {resource.data.byCategory.map((c) => (
                      <div key={c.category}>
                        <dt>{t(`expenses_cat_${c.category}`)}</dt>
                        <dd className="amount">{c.total.format()}</dd>
                      </div>
                    ))}
                  </dl>
                </Section>
              ) : null}
            </>
          )}
        </>
      )}
      {recording ? (
        <RecordSheet
          onClose={() => setRecording(false)}
          onSaved={() => {
            setRecording(false)
            setSnack(t('expenses_saved'))
            reload()
          }}
        />
      ) : null}
      {voiding ? (
        <VoidSheet
          row={voiding}
          onClose={() => setVoiding(null)}
          onVoided={() => {
            setVoiding(null)
            setSnack(t('web_expenses_voided_toast', voiding.what))
            reload()
          }}
        />
      ) : null}
      {snack ? <Snackbar text={snack} onDismiss={dismiss} /> : null}
    </>
  )
}

export function MoneySummaryScreen() {
  const { t, lang } = useT()
  const [month, setMonth] = useState(currentMonth)
  const { resource, reload } = useResource(
    (signal) => readMoneySummary(month, signal).then(mapSummary),
    [month],
  )
  return (
    <>
      <TopBar
        title={t('summary_title')}
        subtitle={t('summary_basis')}
        back="/more"
        actions={
          <Link className="btn btn-text btn-small" to={paths.expenses()}>
            {t('money_open_expenses')}
          </Link>
        }
      />
      <MoneyTabs />
      <MonthPicker month={month} onMonth={setMonth} />
      {resource.state === 'loading' ? (
        <Loading />
      ) : resource.state === 'failed' ? (
        <ErrorCard title={t('summary_title')} error={resource.error} onRetry={reload} />
      ) : (
        <>
          {resource.error ? (
            <StaleBanner error={resource.error} loadedAt={resource.loadedAt} />
          ) : null}
          <section className="money-tiles" aria-label={formatMonthYear(month, lang)}>
            <div className="card">
              <div className="label">{t('summary_collected')}</div>
              <div className="hero-amount">{resource.data.collected.total.format()}</div>
              <div className="meta">
                {[
                  `${t('summary_monthly')} ${resource.data.collected.monthly.format()}`,
                  `${t('summary_exam')} ${resource.data.collected.exam.format()}`,
                  `${t('summary_other')} ${resource.data.collected.other.format()}`,
                ].join(' · ')}
              </div>
            </div>
            <div className="card">
              <div className="label">{t('summary_spent')}</div>
              <div className="hero-amount">{resource.data.spentTotal.format()}</div>
              <div className="meta">{t('web_expenses_voided_not_counted')}</div>
            </div>
            <div className="card">
              <div className="label">{t(`summary_${resource.data.netKind}`)}</div>
              <div className="hero-amount">{resource.data.net.format()}</div>
            </div>
            <div className="card">
              <div className="label">{t('summary_owed_today')}</div>
              <div className="meta">
                {t('summary_owed_monthly')}{' '}
                <span className="amount">{resource.data.owedMonthly.format()}</span>
              </div>
              <div className="meta">
                {t('summary_owed_extra')}{' '}
                <span className="amount">{resource.data.owedExtra.format()}</span>
              </div>
              <Link className="btn btn-text btn-small" to={paths.dues()}>
                {t('web_summary_see_dues')}
              </Link>
            </div>
          </section>
          {resource.data.spentByCategory.length > 0 ? (
            <Section title={t('summary_spent')}>
              <dl className="card money-lines">
                {resource.data.spentByCategory.map((c) => (
                  <div key={c.category}>
                    <dt>{t(`expenses_cat_${c.category}`)}</dt>
                    <dd className="amount">{c.total.format()}</dd>
                  </div>
                ))}
              </dl>
            </Section>
          ) : null}

          {resource.data.fees.length > 0 ? (
            <Section title={t('summary_per_fee')}>
              <ul className="card flush list">
                {resource.data.fees.map((f) => (
                  <li key={f.id} className="row">
                    <div className="grow">
                      <div className="title">{f.label}</div>
                      <div className="meta">
                        {t('summary_fee_line', f.collected.format(), f.spent.format())}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </>
      )}
    </>
  )
}
