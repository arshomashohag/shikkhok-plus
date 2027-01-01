/**
 * A centre teacher's own pay, read-only [D15] (CT-Pay-M): one card per
 * approved salary line at every centre, the month with its year, how it
 * was worked out, bonuses and deductions, and what has been paid. The
 * server returns only lines that pay this account.
 *
 * Every word and figure is the server's: the status chip prints the
 * line's own `status`, and owed, paid and left are its own amounts. The
 * client never decides a line is "paid" from the numbers [TC-9].
 */
import { readMyPay, type Schemas } from '../../api/endpoints'
import { formatMonthYear, formatShortDate } from '../../core/format'
import { Money } from '../../core/money'
import { useResource } from '../../core/useResource'
import { useT } from '../../i18n/i18n'
import { EmptyState, ErrorCard, Loading, StaleBanner, TopBar } from '../../ui/components'
import './classTeacher.css'

type SalaryLine = Schemas['SalaryLineResponse']

const money = (wire: string) => Money.fromWire(wire).format()

/** The server's status, in words. A status this client does not know is said as unknown. */
export function payStatusKey(status: string): string {
  if (status === 'approved') return 'payroll_status_approved'
  if (status === 'draft') return 'payroll_status_draft'
  return 'web_status_unknown'
}

function PayCard({ line }: { line: SalaryLine }) {
  const { t, lang, plural } = useT()
  const month = formatMonthYear(line.period, lang)
  return (
    <section className="card ct-pay" aria-label={`${month} · ${line.centre_name}`}>
      <div className="ct-pay-head">
        <div className="grow">
          <h2 className="ct-pay-month">{month}</h2>
          <span className="meta">{line.centre_name}</span>
        </div>
        <span className="chip chip-neutral">{t(payStatusKey(line.status))}</span>
      </div>
      <dl className="ct-pay-lines">
        <div className="ct-pay-row">
          <dt>{t('web_ct_pay_basis')}</dt>
          <dd>
            {line.basis === 'per_class'
              ? plural('payroll_basis_per_class', line.classes_held, money(line.rate))
              : t('payroll_basis_monthly', money(line.rate))}
          </dd>
        </div>
        {line.adjustments.map((a) => (
          <div key={a.adjustment_id} className="ct-pay-row">
            <dt>{a.label}</dt>
            <dd>
              {a.kind === 'addition' ? '+' : '−'} {money(a.amount)}
            </dd>
          </div>
        ))}
        <div className="ct-pay-row ct-pay-total">
          <dt>{t('payroll_amount')}</dt>
          <dd className="amount">{money(line.owed)}</dd>
        </div>
        <div className="ct-pay-row">
          <dt>{t('web_ct_pay_paid')}</dt>
          <dd className="amount">{money(line.paid)}</dd>
        </div>
        <div className="ct-pay-row">
          <dt>{t('web_ct_pay_left')}</dt>
          <dd className="amount">{money(line.remaining)}</dd>
        </div>
      </dl>
      {line.payments.length > 0 ? (
        <ul className="meta ct-pay-payments">
          {line.payments.map((p) => (
            <li key={p.expense_id}>
              {t('web_ct_pay_payment', formatShortDate(p.paid_on, lang), money(p.amount))}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

export function MyPay() {
  const { t } = useT()
  const { resource, reload } = useResource((signal) => readMyPay(signal), [])
  let body: React.ReactNode
  if (resource.state === 'loading') body = <Loading rows={2} />
  else if (resource.state === 'failed')
    body = <ErrorCard title={t('my_pay_title')} error={resource.error} onRetry={reload} />
  else if (resource.data.length === 0)
    body = <EmptyState title={t('my_pay_title')} body={t('my_pay_empty')} />
  else
    body = (
      <>
        {resource.error ? (
          <StaleBanner error={resource.error} loadedAt={resource.loadedAt} />
        ) : null}
        {resource.data.map((line) => (
          <PayCard key={line.line_id} line={line} />
        ))}
        <p className="meta">{t('web_ct_pay_note')}</p>
      </>
    )
  return (
    <>
      <TopBar title={t('my_pay_title')} />
      {body}
    </>
  )
}
