/**
 * S1 · My batches [v2]. The next class; what is due, with "Pay ৳X" for
 * each seat the server lists as payable (opening the pay flow for THAT
 * seat) or "Nothing due now"; then each batch with its schedule, last
 * test and this month's fee chip.
 *
 * Whether anything is due is the server's payables list, never worked out
 * from the chips; a payable read that fails says so rather than claiming
 * nothing is due [TC-9].
 */
import { Link } from 'react-router'
import { listMyBatches } from '../../api/endpoints'
import { familyPaths } from '../family/reader'
import { readPayables } from '../family/pay/api'
import { NotificationsBell } from '../family/Bell'
import {
  formatClock,
  formatMark,
  formatMonthYear,
  formatPhone,
  howSoon,
  whenLabel,
} from '../../core/format'
import { Money } from '../../core/money'
import { useOnline, useResource } from '../../core/useResource'
import { useWide } from '../../core/useWide'
import { useT } from '../../i18n/i18n'
import { useReadySession } from '../../session/session'
import { ErrorCard, FeeChip, Loading, StaleBanner, TopBar } from '../../ui/components'
import { FAMILY_FEES } from '../../shell/nav'
import { CopyNumber } from './CopyNumber'
import { mapStudentBatch, type StudentBatch } from './mappers'
import '../family/family.css'

/** Server weekday (0 = Monday) → string key, as the teacher's batch list words it. */
const WEEKDAY_KEYS = [
  'weekday_mon',
  'weekday_tue',
  'weekday_wed',
  'weekday_thu',
  'weekday_fri',
  'weekday_sat',
  'weekday_sun',
] as const

function scheduleLine(
  b: StudentBatch,
  lang: 'en' | 'bn',
  t: (key: string) => string,
): string | null {
  if (b.schedule.length === 0) return null
  const days = b.schedule.map((s) => t(WEEKDAY_KEYS[s.weekday] ?? 'weekday_mon')).join(', ')
  const first = b.schedule[0]
  return first ? `${days} · ${formatClock(first.startTime, lang)}` : days
}

export function MyBatches() {
  const { t, lang, plural } = useT()
  const wide = useWide()
  const online = useOnline()
  const { session } = useReadySession()
  const { resource, reload } = useResource(
    (signal) => listMyBatches(signal).then((r) => r.map(mapStudentBatch)),
    [],
  )
  const { resource: payables } = useResource((signal) => readPayables('me', '', signal), [])
  const phone = session.me.phone ? formatPhone(session.me.phone) : null
  const bar = (subtitle?: string) => (
    <TopBar title={t('my_batches_title')} subtitle={subtitle} actions={<NotificationsBell />} />
  )
  const name = session.me.self_name ?? phone ?? undefined

  if (resource.state === 'loading') {
    return (
      <>
        {bar(name)}
        <Loading rows={3} />
      </>
    )
  }
  if (resource.state === 'failed') {
    return (
      <>
        {bar(name)}
        <ErrorCard title={t('my_batches_title')} error={resource.error} onRetry={reload} />
      </>
    )
  }

  const batches = resource.data
  if (batches.length === 0) {
    return (
      <>
        {bar(name)}
        <div className="empty">
          <h2>{t('my_batches_empty_title')}</h2>
          <p>{phone ? t('my_batches_empty_lead') : t('my_batches_empty_body_no_phone')}</p>
          {phone && session.me.phone ? <CopyNumber shown={phone} raw={session.me.phone} /> : null}
          <Link className="btn btn-outline" to="/invitations">
            {t('web_family_check_invitations')}
          </Link>
        </div>
      </>
    )
  }

  const subtitle = [
    session.me.self_name,
    batches.length === 1 ? t('guardian_one_batch') : plural('guardian_batch_count', batches.length),
  ]
    .filter(Boolean)
    .join(' · ')
  const next = batches.find((b) => b.isNext && b.nextSession) ?? null
  const due = payables.state === 'loaded' ? (payables.data.payable ?? []) : []
  const verifying = batches.filter((b) => b.fee?.chip.kind === 'verifying')
  const canPay = online && resource.error === null && payables.state === 'loaded'
  return (
    <>
      {bar(subtitle)}
      {resource.error ? <StaleBanner error={resource.error} loadedAt={resource.loadedAt} /> : null}
      {next?.nextSession ? (
        <Link
          className="hero"
          to={familyPaths.batch('me', next.enrollmentId)}
          style={{ marginTop: resource.error ? 12 : 0 }}
        >
          <div className="meta">{howSoon(next.nextSession.startsInMinutes, t)}</div>
          <div className="hero-amount">{whenLabel(next.nextSession, lang, t)}</div>
          <div className="meta">
            {[next.batchName, next.teacherName].filter(Boolean).join(' · ')}
          </div>
        </Link>
      ) : null}

      <section className="card" aria-labelledby="my-fees" style={{ marginTop: 12 }}>
        <div className="fees-seat-head">
          <h2 id="my-fees" className="title grow" style={{ margin: 0 }}>
            {payables.state === 'loaded'
              ? due.length > 0
                ? t('web_fees_due_title')
                : t('payments_nothing_due')
              : t('nav_fees')}
          </h2>
          <Link className="btn btn-text btn-small" to={FAMILY_FEES}>
            {t('web_family_see_fees')}
          </Link>
        </div>
        {payables.state === 'failed' ? (
          <p className="meta">{t('guardian_payments_unavailable')}</p>
        ) : null}
        {due.length > 0 ? (
          <ul className="list fees-months">
            {due.map((p) => (
              <li key={p.enrollment_id} className="row">
                <span className="grow">
                  <span className="title">{p.batch_name}</span>
                  <span className="meta">
                    {[
                      formatMonthYear(p.period, lang),
                      p.later_periods > 0
                        ? t(
                            'guardian_more_owed',
                            p.later_periods,
                            Money.fromWire(p.total_due).format(),
                          )
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                {canPay ? (
                  <Link className="btn btn-primary" to={familyPaths.pay('me', p.enrollment_id)}>
                    {t('guardian_pay_amount', Money.fromWire(p.total_due).format())}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {verifying.map((b) => (
          <p key={b.enrollmentId} className="meta fees-note-head">
            <span>
              {b.batchName} · {b.fee ? formatMonthYear(b.fee.period, lang) : ''} ·{' '}
              {t('web_family_waiting_check')}
            </span>
            <FeeChip chip={{ kind: 'verifying', amount: null }} />
          </p>
        ))}
      </section>

      <div className="card-grid" style={{ marginTop: wide ? 24 : 12 }}>
        {batches.map((b) => (
          <Link
            key={b.enrollmentId}
            className="card card-link tile"
            to={familyPaths.batch('me', b.enrollmentId)}
          >
            <div className="title">{b.batchName}</div>
            {b.nextSession?.moved ? (
              <div className="meta accent">
                {t('student_today_moved', whenLabel(b.nextSession, lang, t))}
              </div>
            ) : (
              <div className="meta">
                {[
                  b.teacherName,
                  scheduleLine(b, lang, t) ??
                    (b.nextSession
                      ? whenLabel(b.nextSession, lang, t)
                      : t('student_no_next_class')),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            )}
            <hr
              style={{ border: 0, borderTop: '1px solid var(--outline-variant)', margin: '12px 0' }}
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <div className="meta">{t('student_last_test')}</div>
                {b.lastResult ? (
                  <div>
                    <strong>{formatMark(b.lastResult.marks)}</strong>
                    {t('student_out_of', b.lastResult.totalMarks)}{' '}
                    {b.lastResult.rank !== null ? t('student_rank', b.lastResult.rank) : null}
                  </div>
                ) : (
                  <div>{t('student_none_yet')}</div>
                )}
              </div>
              <div>
                <div className="meta">
                  {b.fee ? t('student_fee_month', formatMonthYear(b.fee.period, lang)) : null}
                </div>
                {b.fee ? <FeeChip chip={b.fee.chip} /> : null}
              </div>
            </div>
          </Link>
        ))}
      </div>
    </>
  )
}
