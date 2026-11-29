/**
 * T7 · Fees tab: this batch's money in one place. The month the server
 * calls current — collected against charged and how many seats are paid,
 * being checked or still owe — then each seat with its fee chip, each row
 * opening the seat. Below, the batch's exam and other fees, with Raise
 * fee, which used to sit behind a small chip in the header.
 *
 * **Every figure, count and status is the server's** [TC-9] [D-31]: the
 * month's totals and counts come from `/v1/batches/:id/fees`, each chip
 * from the seat's server state, each extra fee's totals from the server.
 * The full month, with filters and Record payment, is the month screen;
 * the full extra-fee list is its own screen. Both are linked from here.
 */
import { Link } from 'react-router'
import { readBatchFees } from '../../../api/endpoints'
import { formatMonthYear, formatShortDate } from '../../../core/format'
import { Money } from '../../../core/money'
import { useResource } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import {
  EmptyState,
  ErrorCard,
  FeeChip,
  Loading,
  Section,
  StaleBanner,
} from '../../../ui/components'
import { ChevronIcon, PlusIcon } from '../../../ui/icons'
import type { BatchTabProps } from '../area'
import { feeChipFor } from '../mappers'
import { listExtraFees, mapFeeSummary, type FeeSummary } from '../money/extraFees'
import { paths, seatState } from '../paths'

/** The month screen for one batch: `/batches/:batchId/month/:period`. */
export function batchMonthPath(batchId: string, period: string): string {
  return `/batches/${encodeURIComponent(batchId)}/month/${encodeURIComponent(period)}`
}

export function FeesTab({ batchId, batch }: BatchTabProps) {
  const { t, lang } = useT()
  const { resource, reload } = useResource((signal) => readBatchFees(batchId, signal), [batchId])

  let month: React.ReactNode
  if (resource.state === 'loading') month = <Loading rows={4} />
  else if (resource.state === 'failed')
    month = <ErrorCard title={t('batch_fees_failed')} error={resource.error} onRetry={reload} />
  else {
    const fees = resource.data
    const label = formatMonthYear(fees.period, lang)
    month = (
      <>
        {resource.error ? (
          <StaleBanner error={resource.error} loadedAt={resource.loadedAt} />
        ) : null}
        <section className="card fees-month" aria-labelledby="fees-month-title">
          <div className="fees-month-head">
            <h2 id="fees-month-title">{label}</h2>
            {batch?.defaultFee ? (
              <span className="meta">
                {batch.feeDueDay
                  ? t('batch_fee_due', batch.defaultFee.format(), batch.feeDueDay)
                  : t('batch_fee_monthly', batch.defaultFee.format())}
              </span>
            ) : null}
          </div>
          <div className="label">{t('web_fees_collected')}</div>
          <div className="hero-amount">{Money.fromWire(fees.collected).format()}</div>
          <p className="meta" style={{ marginTop: 0 }}>
            {t('web_fees_of_charged', Money.fromWire(fees.charged).format())}
          </p>
          <ul className="fees-counts">
            <li>
              <span className="chip chip-paid">{t('web_fees_count_paid', fees.counts.paid)}</span>
            </li>
            <li>
              <span className="chip chip-verifying">
                {t('web_fees_count_checking', fees.counts.checking)}
              </span>
            </li>
            <li>
              <span className="chip chip-due">{t('web_fees_count_owe', fees.counts.owed)}</span>
            </li>
          </ul>
          <Link className="btn btn-outline" to={batchMonthPath(batchId, fees.period)}>
            {t('web_fees_open_month', label)}
          </Link>
        </section>
        {fees.seats.length === 0 ? (
          <div className="card meta" style={{ marginTop: 12 }}>
            {t('web_fees_no_seats')}
          </div>
        ) : (
          <Section title={t('web_fees_seats_title', fees.seats.length)}>
            <ul className="card flush list">
              {fees.seats.map((s) => {
                const chip = feeChipFor(s)
                return (
                  <li key={s.enrollment_id}>
                    <Link
                      className="row"
                      to={paths.seatFees(s.enrollment_id)}
                      state={seatState(s.display_name, batch?.name)}
                    >
                      <span className="grow title">{s.display_name}</span>
                      {chip ? <FeeChip chip={chip} /> : null}
                      <ChevronIcon />
                    </Link>
                  </li>
                )
              })}
            </ul>
          </Section>
        )}
      </>
    )
  }

  return (
    <>
      {month}
      <ExtraFeesCard batchId={batchId} />
    </>
  )
}

function ExtraFeesCard({ batchId }: { batchId: string }) {
  const { t, lang } = useT()
  const { resource, reload } = useResource(
    (signal) => listExtraFees(batchId, signal).then((r) => r.fees.map(mapFeeSummary)),
    [batchId],
  )
  const raise = (
    <Link className="btn btn-tonal btn-small" to={paths.extraFeeNew(batchId)}>
      <PlusIcon size={18} />
      {t('web_fees_raise')}
    </Link>
  )
  let body: React.ReactNode
  if (resource.state === 'loading') body = <Loading rows={2} />
  else if (resource.state === 'failed')
    body = <ErrorCard title={t('extra_fees_load_failed')} error={resource.error} onRetry={reload} />
  else if (resource.data.length === 0)
    body = <EmptyState title={t('extra_fees_title')} body={t('extra_fees_empty')} />
  else
    body = (
      <ul className="card flush list">
        {resource.data.map((fee: FeeSummary) => (
          <li key={fee.id}>
            <Link className="row" to={paths.extraFee(fee.id)}>
              <div className="grow">
                <div className="title">{fee.label}</div>
                <div className="meta">
                  {[
                    fee.kind === 'exam' ? t('extra_fees_kind_exam') : t('extra_fees_kind_other'),
                    t('extra_fees_due', formatShortDate(fee.dueOn, lang)),
                  ].join(' · ')}
                </div>
                <div className="meta">
                  {fee.owingCount === 0
                    ? t('extra_fees_fully_paid')
                    : t(
                        'extra_fees_counts',
                        fee.paidCount,
                        fee.studentCount,
                        fee.owingCount,
                        fee.owedTotal.format(),
                      )}
                </div>
              </div>
              <div className="end">
                <span className="amount">
                  {t(
                    'extra_fees_collected',
                    fee.collectedTotal.format(),
                    fee.chargedTotal.format(),
                  )}
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    )
  return (
    <Section title={t('extra_fees_title')} aside={raise}>
      {body}
      <p style={{ margin: '8px 0 0' }}>
        <Link to={paths.extraFees(batchId)}>{t('web_fees_all_extra')}</Link>
      </p>
    </Section>
  )
}
