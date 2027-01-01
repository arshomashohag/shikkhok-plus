/**
 * The family Fees tab [v2]: for a student, each of their seats; for a
 * guardian, each child and that child's seats. Per seat: the months the
 * server still lists as owed, a payment being checked, a payment the
 * teacher did not accept, exam and other fees still owed, and "Pay ৳X"
 * for THAT seat when the server lists it as payable.
 *
 * There is no cross-seat endpoint, so the tab is composed from each
 * seat's own fee history, the reader's payables and the seat's extra
 * fees (see `mappers.ts`). Every figure and every status word is the
 * server's; nothing is summed and no status is worked out here [TC-9].
 */
import { Link } from 'react-router'
import { formatMonthYear, formatShortDate, initial } from '../../../core/format'
import { useOnline, useResource } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import { Avatar, FeeChip, InfoButton, Loading, StaleBanner, TopBar } from '../../../ui/components'
import { ClockIcon, WarningIcon } from '../../../ui/icons'
import { NotificationsBell } from '../Bell'
import { familyPaths, type Reader } from '../reader'
import {
  readFamilyFees,
  readGuardianHome,
  readMySeats,
  readPayables,
  readSeatExtraFees,
} from '../pay/api'
import {
  headline,
  isUnavailable,
  payablesBySeat,
  seatDues,
  waitingCount,
  type ChildDues,
  type MonthLine,
  type SeatDues,
  type SeatPayable,
  type SeatRow,
} from './mappers'
import '../family.css'

interface SeatRef {
  enrollmentId: string
  batchName: string
  teacherName: string | null
  childName: string | null
}

async function readSeat(
  reader: Reader,
  seat: SeatRef,
  payable: SeatPayable | null,
  signal: AbortSignal,
): Promise<SeatRow> {
  try {
    const [history, extras] = await Promise.all([
      readFamilyFees(reader, seat.enrollmentId, signal),
      // Exam fees are a second list; without them the months still stand.
      readSeatExtraFees(seat.enrollmentId, signal).catch(() => null),
    ])
    return seatDues(seat, history, payable, extras)
  } catch (e) {
    if (signal.aborted) throw e
    return {
      enrollmentId: seat.enrollmentId,
      batchName: seat.batchName,
      childName: seat.childName,
      failed: true,
    }
  }
}

type Loaded = { kind: 'mine'; seats: SeatRow[] } | { kind: 'children'; children: ChildDues[] }

async function loadMine(signal: AbortSignal): Promise<Loaded> {
  const [seats, payables] = await Promise.all([
    readMySeats(signal),
    readPayables('me', '', signal).then(payablesBySeat),
  ])
  const rows = await Promise.all(
    seats.map((s) =>
      readSeat(
        'me',
        {
          enrollmentId: s.enrollment_id,
          batchName: s.batch_name,
          teacherName: s.teacher_display_name ?? null,
          childName: null,
        },
        payables.get(s.enrollment_id) ?? null,
        signal,
      ),
    ),
  )
  return { kind: 'mine', seats: rows }
}

async function loadChildren(signal: AbortSignal): Promise<Loaded> {
  const home = await readGuardianHome(signal)
  const children = await Promise.all(
    (home.children ?? []).map(async (child) => {
      const batches = child.batches ?? []
      const first = batches[0]?.enrollment_id
      // A child's payables come from any one of their seats.
      const payables = first
        ? payablesBySeat(await readPayables('child', first, signal))
        : new Map<string, SeatPayable>()
      const seats = await Promise.all(
        batches.map((b) =>
          readSeat(
            'child',
            {
              enrollmentId: b.enrollment_id,
              batchName: b.batch_name,
              teacherName: b.teacher_display_name ?? null,
              childName: child.display_name,
            },
            payables.get(b.enrollment_id) ?? null,
            signal,
          ),
        ),
      )
      return { key: child.key, name: child.display_name, seats }
    }),
  )
  return { kind: 'children', children }
}

export function FeesScreen({ reader }: { reader: Reader }) {
  const { t } = useT()
  const { resource, reload } = useResource(
    (signal) => (reader === 'me' ? loadMine(signal) : loadChildren(signal)),
    [reader],
  )
  const subtitle = reader === 'child' ? t('web_fees_sub_children') : undefined
  const bar = <TopBar title={t('nav_fees')} subtitle={subtitle} actions={<NotificationsBell />} />

  if (resource.state === 'loading')
    return (
      <>
        {bar}
        <Loading rows={4} />
      </>
    )
  if (resource.state === 'failed')
    return (
      <>
        {bar}
        {/* The payments words: don't pay again until this loads. */}
        <div className="card error" role="alert">
          <h2 className="title" style={{ margin: 0 }}>
            {t('payments_error_title')}
          </h2>
          <p className="meta">{t('payments_error_body')}</p>
          {resource.error.retryable ? (
            <button type="button" className="btn btn-primary" onClick={reload}>
              {t('auth_retry')}
            </button>
          ) : null}
        </div>
      </>
    )

  const data = resource.data
  const all = data.kind === 'mine' ? data.seats : data.children.flatMap((c) => c.seats)
  const fresh = resource.error === null
  return (
    <>
      {bar}
      {resource.error ? <StaleBanner error={resource.error} loadedAt={resource.loadedAt} /> : null}
      {all.length === 0 ? (
        <div className="empty">
          <h2>{t('pay_nothing_title')}</h2>
          <p>{t('pay_nothing_body')}</p>
        </div>
      ) : (
        <>
          <Headline rows={all} />
          {data.kind === 'mine' ? (
            <div className="fees-seats">
              {data.seats.map((s) => (
                <SeatCard key={s.enrollmentId} reader="me" row={s} fresh={fresh} level={2} />
              ))}
            </div>
          ) : (
            data.children.map((child) => (
              <section key={child.key} className="fees-child" aria-labelledby={`fc-${child.key}`}>
                <div className="fees-child-head">
                  <Avatar letter={initial(child.name)} primary />
                  <h2 id={`fc-${child.key}`}>{child.name}</h2>
                </div>
                <div className="fees-seats">
                  {child.seats.map((s) => (
                    <SeatCard key={s.enrollmentId} reader="child" row={s} fresh={fresh} level={3} />
                  ))}
                </div>
              </section>
            ))
          )}
        </>
      )}
    </>
  )
}

/**
 * "Fees due", "Nothing to pay until the teacher checks" or "Nothing due
 * now" (`headline`). While a payment is being checked, how that works is
 * one tap away behind the info icon (declutter), as on Android; the
 * payment itself shows under its batch as Verifying.
 */
function Headline({ rows }: { rows: SeatRow[] }) {
  const { t } = useT()
  const shown = headline(rows)
  const checking = waitingCount(rows)
  if (shown === null) return null
  const title =
    shown === 'due'
      ? t('web_fees_due_title')
      : shown === 'checking'
        ? t('fam_fees_checking_title')
        : t('payments_nothing_due')
  return (
    <section className="card fees-headline" aria-labelledby="fees-headline">
      <h2 id="fees-headline">{title}</h2>
      {checking > 0 ? (
        <InfoButton text={t('fam_fees_verifying_note')} label={t('fam_fees_checking_info')} />
      ) : null}
    </section>
  )
}

function SeatCard({
  reader,
  row,
  fresh,
  level,
}: {
  reader: Reader
  row: SeatRow
  fresh: boolean
  level: 2 | 3
}) {
  const { t, plural } = useT()
  const H = level === 2 ? 'h2' : 'h3'
  const id = `seat-${row.enrollmentId}`
  if (isUnavailable(row))
    return (
      <section className="card fees-seat" aria-labelledby={id}>
        <H id={id} className="fees-seat-title">
          {row.batchName}
        </H>
        <p className="meta" role="status">
          {t('web_fees_seat_failed')}
        </p>
        <Link className="btn btn-outline btn-small" to={familyPaths.fees(reader, row.enrollmentId)}>
          {t('screen_title_fee_history')}
        </Link>
      </section>
    )
  return (
    <section className="card fees-seat" aria-labelledby={id}>
      <div className="fees-seat-head">
        <div className="grow">
          <H id={id} className="fees-seat-title">
            {row.batchName}
          </H>
          {row.teacherName ? <p className="meta">{row.teacherName}</p> : null}
        </div>
        {row.payable?.daysLate !== null && row.payable?.daysLate !== undefined ? (
          <span className="chip chip-overdue">
            <WarningIcon size={14} />
            {plural('guardian_days_late', row.payable.daysLate)}
          </span>
        ) : null}
      </div>
      <SeatBody reader={reader} row={row} fresh={fresh} />
    </section>
  )
}

function SeatBody({ reader, row, fresh }: { reader: Reader; row: SeatDues; fresh: boolean }) {
  const { t, lang } = useT()
  const online = useOnline()
  // "Your teacher did not accept…" opens a sentence with the fallback.
  const teacher = row.teacherName ?? t('pay_teacher_fallback')
  const nothing =
    row.owed.length === 0 &&
    row.waiting.length === 0 &&
    row.rejected.length === 0 &&
    row.extra.length === 0
  return (
    <>
      {row.owed.length > 0 ? (
        <ul className="list fees-months" aria-label={t('web_fees_owed_months')}>
          {row.owed.map((m) => (
            <li key={m.period} className="row">
              <span className="grow">
                <span className="title">{formatMonthYear(m.period, lang)}</span>
                <span className="meta">
                  {/* A month nothing was paid on says its amount once, as the
                      server flags it; "of" is for one partly paid (declutter). */}
                  {m.status === 'partly_paid'
                    ? t('fees_outstanding_of_charged', m.outstanding.format(), m.charged.format())
                    : m.outstanding.format()}
                  {' · '}
                  {t('fees_due_on', formatShortDate(m.dueDate, lang))}
                </span>
              </span>
              <FeeChip
                chip={
                  m.status === 'partly_paid'
                    ? { kind: 'partial', left: m.outstanding }
                    : { kind: 'due', dueDate: null }
                }
              />
            </li>
          ))}
        </ul>
      ) : null}

      {row.extra.map((f) => (
        <div key={f.id} className="row fees-extra">
          <span className="grow">
            <span className="title">{f.label}</span>
            <span className="meta">
              {t('family_extra_fee_line', f.owed.format(), formatShortDate(f.dueOn, lang))}
            </span>
          </span>
          <FeeChip
            chip={
              f.status === 'partly_paid'
                ? { kind: 'partial', left: f.owed }
                : { kind: 'due', dueDate: f.dueOn }
            }
          />
        </div>
      ))}

      {row.waiting.map((w) => (
        <PaymentNote key={`w-${w.period}`} kind="waiting" item={w} teacher={teacher} />
      ))}
      {row.rejected.map((r) => (
        <PaymentNote key={`r-${r.period}`} kind="rejected" item={r} teacher={teacher} />
      ))}

      {nothing ? <p className="meta">{t('payments_nothing_due')}</p> : null}

      <div className="fees-seat-foot">
        {/* The total only where it adds something: one owed row already says it. */}
        {row.owed.length + row.extra.length === 1 ? (
          <span />
        ) : row.outstanding ? (
          <span className="fees-owed">{t('fees_total_outstanding', row.outstanding.format())}</span>
        ) : (
          <span className="meta">{t('fees_empty')}</span>
        )}
        <span className="fees-actions">
          <Link className="btn btn-text btn-small" to={familyPaths.fees(reader, row.enrollmentId)}>
            {t('screen_title_fee_history')}
          </Link>
          {row.payable && fresh ? (
            online ? (
              <Link
                className="btn btn-primary btn-money"
                to={familyPaths.pay(reader, row.enrollmentId)}
              >
                {t('guardian_pay_amount', row.payable.totalDue.format())}
              </Link>
            ) : (
              <button type="button" className="btn btn-primary btn-money" disabled>
                {t('pay_needs_connection')}
              </button>
            )
          ) : null}
        </span>
      </div>
    </>
  )
}

/** A payment being checked, or one the teacher did not accept, on its seat. */
function PaymentNote({
  kind,
  item,
  teacher,
}: {
  kind: 'waiting' | 'rejected'
  item: MonthLine
  teacher: string
}) {
  const { t, lang } = useT()
  const { line } = item
  const channel = line.channel === 'cash' ? t('verify_method_cash') : line.channel
  const sent = t(
    'web_fees_sent_line',
    line.amount.format(),
    channel,
    formatShortDate(line.paidOn, lang),
    formatMonthYear(item.period, lang),
  )
  return (
    <div className={kind === 'waiting' ? 'banner fees-note' : 'banner error fees-note'}>
      {kind === 'waiting' ? <ClockIcon /> : <WarningIcon />}
      <div className="grow">
        <div className="fees-note-head">
          <strong>{sent}</strong>
          {kind === 'waiting' ? (
            <FeeChip chip={{ kind: 'verifying', amount: null }} />
          ) : (
            <span className="chip chip-overdue">{t('web_fees_rejected')}</span>
          )}
        </div>
        {/* Waiting: the chip says it is being checked; the line keeps only
            what prevents a costly mistake, paying twice. */}
        {kind === 'waiting' ? (
          <p className="meta">{t('fam_fees_waiting_short')}</p>
        ) : (
          <>
            <p className="meta">{t('web_fees_rejected_body', teacher)}</p>
            {line.decisionNote ? (
              <p className="fees-reason">{t('web_fees_reason', line.decisionNote)}</p>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}
