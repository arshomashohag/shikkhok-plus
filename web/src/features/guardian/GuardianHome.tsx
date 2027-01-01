/**
 * G1 · Children [v2]. A child switcher at the top, then that child's
 * fees due with Pay, payments being checked, latest results and batches.
 * Below them, the reviews entry, while the server lists a batch the
 * guardian may review or has reviewed [H4].
 *
 * **One child at a time, and the selected child's name is in every card
 * title**, so a guardian of two never reads one child's marks as the
 * other's. The switcher is a radio group (arrow keys move between
 * children); switching is instant because the server sent every child's
 * summary in one response, and nothing is announced as a live region, so
 * a screen reader is not read the whole page again. "Pay ৳X" opens the
 * pay flow for that seat directly; what is owed is the server's
 * `next_payment` [TC-9].
 */
import { useState } from 'react'
import { Link } from 'react-router'
import { familyPaths } from '../family/reader'
import { ReviewsEntry } from '../family/reviews/MyReviews'
import { NotificationsBell } from '../family/Bell'
import { readGuardianHome, type Schemas } from '../../api/endpoints'
import {
  formatMark,
  formatMonthYear,
  formatPhone,
  formatShortDate,
  initial,
  whenLabel,
} from '../../core/format'
import { Money } from '../../core/money'
import { useOnline, useResource } from '../../core/useResource'
import { useWide } from '../../core/useWide'
import { useT } from '../../i18n/i18n'
import { useReadySession } from '../../session/session'
import {
  Avatar,
  ErrorCard,
  FeeChip,
  Loading,
  Section,
  StaleBanner,
  TopBar,
} from '../../ui/components'
import { ChevronIcon, WarningIcon } from '../../ui/icons'
import { FAMILY_FEES } from '../../shell/nav'
import { CopyNumber } from '../student/CopyNumber'
import '../family/family.css'

type Child = Schemas['ChildSummaryResponse']

export function GuardianHome() {
  const { t } = useT()
  const { session } = useReadySession()
  const { resource, reload } = useResource((signal) => readGuardianHome(signal), [])
  const [selected, setSelected] = useState<string | null>(null)
  const subtitle = session.me.self_name ?? undefined
  const bar = (
    <TopBar title={t('nav_children')} subtitle={subtitle} actions={<NotificationsBell />} />
  )

  if (resource.state === 'loading') {
    return (
      <>
        {bar}
        <Loading rows={3} />
      </>
    )
  }
  if (resource.state === 'failed') {
    return (
      <>
        {bar}
        <ErrorCard title={t('nav_children')} error={resource.error} onRetry={reload} />
      </>
    )
  }

  const children = resource.data.children ?? []
  if (children.length === 0) {
    const phone = session.me.phone ? formatPhone(session.me.phone) : null
    return (
      <>
        {bar}
        <div className="empty">
          <h2>{t('guardian_none_title')}</h2>
          <p>{t('guardian_empty_body')}</p>
          {phone && session.me.phone ? <CopyNumber shown={phone} raw={session.me.phone} /> : null}
          <Link className="btn btn-outline" to="/invitations">
            {t('web_family_check_invitations')}
          </Link>
        </div>
        <ReviewsEntry />
      </>
    )
  }

  const child = children.find((c) => c.key === selected) ?? children[0]
  if (!child) return null
  return (
    <>
      {bar}
      {children.length > 1 ? (
        <fieldset className="child-switch">
          <legend className="visually-hidden">{t('guardian_switch_label')}</legend>
          {children.map((c) => (
            <label key={c.key} className="child-chip">
              <input
                type="radio"
                name="child"
                value={c.key}
                checked={c.key === child.key}
                onChange={() => setSelected(c.key)}
              />
              <Avatar letter={initial(c.display_name)} primary={c.key === child.key} />
              <span>{c.display_name}</span>
            </label>
          ))}
        </fieldset>
      ) : null}
      {resource.error ? <StaleBanner error={resource.error} loadedAt={resource.loadedAt} /> : null}
      <ChildView child={child} fresh={resource.error === null} />
      {/* Reviews are by batch, not by child: one entry, under every child. */}
      <ReviewsEntry />
    </>
  )
}

function ChildView({ child, fresh }: { child: Child; fresh: boolean }) {
  const { t, lang, plural } = useT()
  const wide = useWide()
  const online = useOnline()
  const name = child.display_name
  const pay = child.next_payment ?? null

  return (
    <div>
      {/* The name only: the batches are listed below, so a count here was
          the same fact twice (declutter). */}
      <p className="meta" style={{ margin: '0 0 12px' }}>
        <strong>{name}</strong>
      </p>

      <div className={wide ? 'dash dash-2' : undefined}>
        <div>
          {pay ? (
            <section className="card" aria-labelledby="child-due">
              <div className="fees-seat-head">
                <h2 id="child-due" className="label grow" style={{ margin: 0 }}>
                  {t('web_family_fees_due_of', name)}
                </h2>
                {pay.days_late !== null && pay.days_late !== undefined ? (
                  <span className="chip chip-overdue">
                    <WarningIcon size={14} />
                    {plural('guardian_days_late', pay.days_late)}
                  </span>
                ) : null}
              </div>
              <div className="hero-amount">{Money.fromWire(pay.amount_due).format()}</div>
              <div className="meta">
                {[
                  pay.batch_name,
                  formatMonthYear(pay.period, lang),
                  pay.due_date ? t('guardian_due_on', formatShortDate(pay.due_date, lang)) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
              {pay.later_periods > 0 ? (
                <div className="meta">
                  {t(
                    'guardian_more_owed',
                    pay.later_periods,
                    Money.fromWire(pay.total_due).format(),
                  )}
                </div>
              ) : null}
              <div className="button-row">
                {online && fresh ? (
                  <Link
                    className="btn btn-primary btn-money"
                    to={familyPaths.pay('child', pay.enrollment_id)}
                  >
                    {t('guardian_pay_amount', Money.fromWire(pay.total_due).format())}
                  </Link>
                ) : (
                  <button type="button" className="btn btn-primary btn-money" disabled>
                    {t('pay_needs_connection')}
                  </button>
                )}
                <Link className="btn btn-text" to={FAMILY_FEES}>
                  {t('web_family_see_fees')}
                </Link>
              </div>
            </section>
          ) : (
            <section className="card" aria-labelledby="child-due">
              {/* Nothing payable while a payment is checked is not "nothing
                  due": the seat still owes until the teacher approves it,
                  and the waiting payment is listed just below. */}
              <h2 id="child-due" className="title" style={{ margin: 0 }}>
                {(child.waiting ?? []).length > 0
                  ? t('fam_fees_checking_title')
                  : t('payments_nothing_due')}
              </h2>
              <div className="button-row">
                <Link className="btn btn-outline" to={FAMILY_FEES}>
                  {t('web_family_see_fees')}
                </Link>
              </div>
            </section>
          )}

          {/* A waiting payment names no seat, so it opens Fees, where each
              one sits under the seat whose history it came from. */}
          {(child.waiting ?? []).map((w, i) => (
            <Link
              key={i}
              className="card card-link"
              to={FAMILY_FEES}
              style={{ display: 'flex', gap: 12, alignItems: 'center' }}
            >
              {/* One row: what it was for and when it was sent, then the
                  amount over the chip that says it is being checked. */}
              <div className="grow">
                <div className="title">
                  {w.batch_name} · {formatMonthYear(w.period, lang)}
                </div>
                {w.submitted_at ? (
                  <div className="meta">
                    {t('guardian_sent_checking', formatShortDate(w.submitted_at, lang))}
                  </div>
                ) : null}
              </div>
              <div className="end">
                <span className="amount">{Money.fromWire(w.amount).format()}</span>
                <FeeChip chip={{ kind: 'verifying', amount: null }} />
              </div>
            </Link>
          ))}
        </div>
        <Section title={t('guardian_latest_results', name)}>
          {(child.latest_results ?? []).length === 0 ? (
            <div className="card meta">{t('student_results_empty')}</div>
          ) : (
            <ul className="card flush list">
              {(child.latest_results ?? []).map((r, i) => (
                <li key={i}>
                  <Link className="row" to={familyPaths.progress('child', r.enrollment_id)}>
                    <div className="grow">
                      <div className="title">{r.batch_name}</div>
                      <div className="meta">
                        {r.title} · {formatShortDate(r.date, lang)}
                      </div>
                    </div>
                    <div className="end">
                      <span>
                        <strong style={{ fontSize: '1.25rem' }}>{formatMark(r.marks)}</strong>
                        {t('student_out_of', r.total_marks)}
                      </span>
                      <span className="meta">{trendLine(r, t)}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section title={t('guardian_batches_of', name)}>
        <ul className="card flush list">
          {(child.batches ?? []).map((b) => (
            <li key={b.enrollment_id}>
              <Link className="row" to={familyPaths.batch('child', b.enrollment_id)}>
                <div className="grow">
                  <div className="title">{b.batch_name}</div>
                  <div className="meta">
                    {[
                      b.teacher_display_name,
                      b.next_session
                        ? t(
                            'web_family_next',
                            whenLabel(
                              {
                                date: b.next_session.date,
                                startTime: b.next_session.start_time,
                                startsInMinutes: b.next_session.starts_in_minutes ?? null,
                              },
                              lang,
                              t,
                            ),
                          )
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
                <ChevronIcon />
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  )
}

/** The server says which way it went; the client only words it. */
function trendLine(
  r: Schemas['ChildResultResponse'],
  t: (key: string, ...args: (string | number)[]) => string,
): string {
  const previous =
    r.previous_marks === null || r.previous_marks === undefined
      ? null
      : formatMark(r.previous_marks)
  switch (r.trend) {
    case 'up':
      return previous ? t('guardian_up_from', previous) : ''
    case 'down':
      return previous ? t('guardian_down_from', previous) : ''
    case 'same':
      return t('guardian_same_as_last')
    case 'first':
      return t('guardian_first_test')
  }
}
