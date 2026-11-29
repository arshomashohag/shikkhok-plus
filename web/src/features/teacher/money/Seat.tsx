/**
 * One seat — a student in a batch — as their teacher reads it: one screen
 * for what used to be two (fee history and progress), opened from every
 * person row (Dues, the batch month, Verify, the roster).
 *
 * The header holds the student's and batch's names, the latest month's
 * state as the server set it, and what the seat owes now (the server's
 * `total_outstanding`). Below it: "Record payment", which opens the sheet,
 * and two tabs, Fee history and Progress. Each tab keeps its own address
 * (`/seats/:id/fees`, `/seats/:id/progress`), so a notification's deep
 * link, Back and a shared link all land on the right one.
 *
 * The fee history is a ledger of months, each with its year, newest
 * first: what was charged, what is still owed, the latest payment, and in
 * words what was kept owed or waived — all the server's figures and
 * statuses. Nothing here adds, subtracts or compares an amount.
 *
 * Names come from navigation state only, never from the URL [C-35]: a
 * seat opened from a pasted link shows its figures under a plain title.
 * Reminders stay bulk and live on Dues; this screen says so rather than
 * offering a per-seat reminder the API does not have.
 */
import { useCallback, useId, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { formatMonthYear, formatShortDate, formatShortMonth, initial } from '../../../core/format'
import { Money } from '../../../core/money'
import { useResource } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import {
  Avatar,
  ErrorCard,
  FeeChip,
  Loading,
  Snackbar,
  StaleBanner,
  TopBar,
  type FeeChipModel,
} from '../../../ui/components'
import { paths } from '../paths'
import { readSeatDashboard, readSeatFees } from './api'
import { mapFeeHistory, type FeeCycleRow, type FeeHistory, type MonthCell } from './fees'
import { HistoryLineText } from './HistoryLineText'
import { readSeatNames, seatState } from './paths'
import { RecordPaymentSheet } from './RecordPaymentSheet'
import { DashboardView } from './SeatProgress'

/** What a seat with nothing charged yet owes: the server's zero. */
const NOTHING_OWED = Money.fromWire('0.00')

/** How many months the ledger reads at first, and how many more each "Show earlier" adds. */
const FIRST_MONTHS = 6
const MORE_MONTHS = 12

type SeatTab = 'fees' | 'progress'

/** The fee history tab: `/seats/:enrollmentId/fees`. */
export function SeatFees() {
  return <SeatScreen tab="fees" />
}

/** The progress tab: `/seats/:enrollmentId/progress`. */
export function SeatProgress() {
  return <SeatScreen tab="progress" />
}

/** A cycle's chip, from the status the server set; a month being checked says so. */
export function cycleChip(row: FeeCycleRow, cell: MonthCell | undefined): FeeChipModel {
  if (cell?.kind === 'checking') return { kind: 'verifying', amount: null }
  switch (row.status) {
    case 'paid':
      return { kind: 'paid' }
    case 'partly_paid':
      return { kind: 'partial', left: row.outstanding }
    case 'unpaid':
      return { kind: 'due', dueDate: row.dueDate }
    case 'waived':
      return { kind: 'waived' }
    case 'unknown':
      return { kind: 'unknown' }
  }
}

/** The months still owed, oldest first, by the server's status: "Sept 2026, Oct 2026". */
export function unpaidMonths(history: FeeHistory, lang: 'bn' | 'en'): string | undefined {
  if (history.kind !== 'loaded') return undefined
  const open = history.rows
    .filter((r) => !r.settled && r.status !== 'unknown')
    .map((r) => r.period)
    .sort()
  if (open.length === 0) return undefined
  const first = open[0] ?? ''
  const last = open[open.length - 1] ?? ''
  if (first === last) return formatMonthYear(first, lang)
  const sameYear = first.slice(0, 4) === last.slice(0, 4)
  return `${sameYear ? formatShortMonth(first, lang) : formatMonthYear(first, lang)}–${formatMonthYear(last, lang)}`
}

function SeatScreen({ tab }: { tab: SeatTab }) {
  const { enrollmentId = '' } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  // From the link that opened this, never from the URL [C-35].
  const { name, batch } = readSeatNames(location.state)
  const { t, lang } = useT()
  const [months, setMonths] = useState(FIRST_MONTHS)
  const { resource, reload } = useResource(
    (signal) => readSeatFees(enrollmentId, months, signal).then(mapFeeHistory),
    [enrollmentId, months],
  )
  const [recording, setRecording] = useState(false)
  const [snack, setSnack] = useState<string | null>(null)
  const dismissSnack = useCallback(() => setSnack(null), [])
  const tabsId = useId()

  // Back returns to wherever the teacher came from; a seat opened from a
  // pasted link or a new tab has no "from", so Back goes to Dues.
  const opened = (window.history.state as { idx?: number } | null)?.idx ?? 0
  const back = opened > 0 ? true : paths.dues()
  const title = name ?? t('web_seat_title')
  const state = seatState(name, batch)

  const tabs = (
    <div className="tabs seat-tabs" role="tablist" aria-label={t('web_seat_sections')}>
      {(
        [
          ['fees', 'screen_title_fee_history', paths.seatFees(enrollmentId)],
          ['progress', 'screen_title_progress', paths.seatProgress(enrollmentId)],
        ] as const
      ).map(([key, label, to]) => (
        <Link
          key={key}
          id={`${tabsId}-${key}`}
          role="tab"
          className="tab"
          aria-selected={tab === key}
          aria-controls={`${tabsId}-panel`}
          to={to}
          state={state}
          replace
          onKeyDown={(e) => {
            // Arrow keys move between the two tabs, as a tab list does.
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
            e.preventDefault()
            const other = key === 'fees' ? 'progress' : 'fees'
            navigate(
              other === 'fees' ? paths.seatFees(enrollmentId) : paths.seatProgress(enrollmentId),
              {
                state,
                replace: true,
              },
            )
            document.getElementById(`${tabsId}-${other}`)?.focus()
          }}
        >
          {t(label)}
        </Link>
      ))}
    </div>
  )

  const history = resource.state === 'loaded' ? resource.data : null
  const owed = history?.kind === 'loaded' ? history.totalOutstanding : NOTHING_OWED
  const openMonths = history ? unpaidMonths(history, lang) : undefined

  return (
    <>
      <TopBar title={title} subtitle={batch} back={back} />
      {resource.state === 'loaded' && resource.error ? (
        <StaleBanner error={resource.error} loadedAt={resource.loadedAt} />
      ) : null}

      {resource.state === 'failed' ? (
        <ErrorCard title={t('screen_title_fee_history')} error={resource.error} onRetry={reload} />
      ) : (
        <SeatSummary
          name={name}
          history={history}
          openMonths={openMonths}
          onRecord={() => setRecording(true)}
        />
      )}

      {tabs}
      <div id={`${tabsId}-panel`} role="tabpanel" aria-labelledby={`${tabsId}-${tab}`}>
        {tab === 'progress' ? (
          <DashboardView
            title={t('screen_title_progress')}
            load={(range, signal) => readSeatDashboard(enrollmentId, range, signal)}
            feesLink={paths.seatFees(enrollmentId)}
            feesLinkState={state}
            cacheKey={enrollmentId}
            embedded
          />
        ) : resource.state === 'loading' ? (
          <Loading rows={4} />
        ) : history ? (
          <Ledger
            history={history}
            canShowMore={history.kind === 'loaded' && history.rows.length >= months}
            onShowMore={() => setMonths((m) => m + MORE_MONTHS)}
          />
        ) : null}
      </div>

      {recording ? (
        <RecordPaymentSheet
          enrollmentId={enrollmentId}
          name={[name, batch].filter(Boolean).join(' · ') || undefined}
          owed={owed}
          months={openMonths}
          onClose={() => setRecording(false)}
          onRecorded={() => {
            setRecording(false)
            setSnack(t('fees_record_done'))
            reload()
          }}
        />
      ) : null}
      {snack ? <Snackbar text={snack} onDismiss={dismissSnack} /> : null}
    </>
  )
}

/** The header card: what the seat owes now, the latest month's state, and the one action. */
function SeatSummary({
  name,
  history,
  openMonths,
  onRecord,
}: {
  name: string | undefined
  history: FeeHistory | null
  openMonths: string | undefined
  onRecord: () => void
}) {
  const { t, lang } = useT()
  const latest = history?.kind === 'loaded' ? history.rows[0] : undefined
  const latestCell =
    history?.kind === 'loaded' && latest
      ? history.months.find((m) => m.period === latest.period)
      : undefined
  return (
    <section className="card seat-summary" aria-label={t('web_seat_summary')}>
      <div className="seat-summary-head">
        {name ? <Avatar letter={initial(name)} /> : null}
        <div className="grow">
          <p className="label" style={{ margin: 0 }}>
            {t('web_seat_owes_now')}
          </p>
          <p className="hero-amount" style={{ margin: 0 }}>
            {history === null
              ? '…'
              : history.kind === 'loaded'
                ? history.totalOutstanding.format()
                : NOTHING_OWED.format()}
          </p>
        </div>
        {latest ? (
          <div className="end">
            <span className="meta">{formatMonthYear(latest.period, lang)}</span>
            <FeeChip chip={cycleChip(latest, latestCell)} />
          </div>
        ) : null}
      </div>
      {openMonths ? <p className="meta">{t('web_seat_open_months', openMonths)}</p> : null}
      {history?.kind === 'empty' ? <p className="meta">{t('fees_empty')}</p> : null}
      <p className="meta">
        {t('web_seat_reminders')} <Link to={paths.dues()}>{t('web_seat_reminders_link')}</Link>
      </p>
      <button
        type="button"
        className="btn btn-primary btn-money"
        disabled={history === null}
        onClick={onRecord}
      >
        {t('fees_record_payment')}
      </button>
    </section>
  )
}

/** The months, newest first under their year, each with what happened in it. */
function Ledger({
  history,
  canShowMore,
  onShowMore,
}: {
  history: FeeHistory
  canShowMore: boolean
  onShowMore: () => void
}) {
  const { t, lang } = useT()
  if (history.kind === 'empty') return null
  const years = [...new Set(history.rows.map((r) => r.period.slice(0, 4)))]
  return (
    <div className="seat-ledger">
      {years.map((year) => (
        <section key={year} aria-labelledby={`seat-year-${year}`}>
          <h2 className="label seat-year" id={`seat-year-${year}`}>
            {year}
          </h2>
          <ul className="card flush list">
            {history.rows
              .filter((r) => r.period.startsWith(year))
              .map((row) => {
                const cell = history.months.find((m) => m.period === row.period)
                return (
                  <li key={row.period} className="row seat-month">
                    <div className="grow">
                      <div className="seat-month-head">
                        <h3 className="title">{formatMonthYear(row.period, lang)}</h3>
                        <FeeChip chip={cycleChip(row, cell)} />
                      </div>
                      <div className="meta">
                        {t(
                          'fees_outstanding_of_charged',
                          row.outstanding.format(),
                          row.charged.format(),
                        )}
                        {' · '}
                        {t('fees_due_on', formatShortDate(row.dueDate, lang))}
                      </div>
                      {cell?.line ? <HistoryLineText line={cell.line} /> : null}
                      {row.status === 'partly_paid' ? (
                        <div className="meta seat-carried">
                          {t('web_seat_kept_owed', row.outstanding.format())}
                        </div>
                      ) : row.status === 'waived' ? (
                        <div className="meta seat-carried">{t('web_seat_waived_line')}</div>
                      ) : null}
                    </div>
                  </li>
                )
              })}
          </ul>
        </section>
      ))}
      {canShowMore ? (
        <button type="button" className="btn btn-outline seat-more" onClick={onShowMore}>
          {t('web_seat_show_earlier')}
        </button>
      ) : null}
    </div>
  )
}
