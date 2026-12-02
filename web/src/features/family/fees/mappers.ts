/**
 * The family Fees tab: what each seat owes, what is being checked and what
 * was not accepted, composed from the per-seat endpoints the API has.
 *
 * **Nothing here computes money or a status** [TC-9]. There is no
 * cross-seat endpoint, so each seat's own answers are put side by side:
 * the months still owed are the cycles the server marked `unpaid` or
 * `partly_paid`, with the outstanding figure it sent; the payment being
 * checked and the one not accepted are the month's latest payment line,
 * attached to the seat whose history it came from; and "Pay" is offered
 * only for a seat the server lists as payable, for the amount it sent.
 * No figure is added to another, and no total is shown that the server
 * did not send.
 */
import type { Schemas } from '../../../api/endpoints'
import { Money } from '../../../core/money'
import { mapFeeHistory, type CycleStatus, type HistoryLine } from '../../teacher/money/fees'

/** What the server says this seat can pay now, from its payables. */
export interface SeatPayable {
  period: string
  amountDue: Money
  totalDue: Money
  laterPeriods: number
  daysLate: number | null
}

export interface OwedMonth {
  period: string
  status: Extract<CycleStatus, 'unpaid' | 'partly_paid'>
  outstanding: Money
  charged: Money
  dueDate: string
}

export interface MonthLine {
  period: string
  line: HistoryLine
}

export interface OwedExtra {
  id: string
  label: string
  owed: Money
  dueOn: string
  status: 'unpaid' | 'partly_paid'
}

/** One seat's dues, as its own endpoints answered. */
export interface SeatDues {
  enrollmentId: string
  batchName: string
  teacherName: string | null
  /** Null for the student's own seat. */
  childName: string | null
  payable: SeatPayable | null
  /** The server's outstanding total for this seat; null when nothing was charged yet. */
  outstanding: Money | null
  owed: OwedMonth[]
  /** Payments sent and not yet checked by the teacher. */
  waiting: MonthLine[]
  /** Payments the teacher did not accept, on months still owed. */
  rejected: MonthLine[]
  extra: OwedExtra[]
}

/** A seat whose fee history could not be read: named, never guessed at. */
export interface SeatUnavailable {
  enrollmentId: string
  batchName: string
  childName: string | null
  failed: true
}

export type SeatRow = SeatDues | SeatUnavailable

export function isUnavailable(row: SeatRow): row is SeatUnavailable {
  return 'failed' in row
}

/** A guardian's child, with that child's seats. */
export interface ChildDues {
  key: string
  name: string
  seats: SeatRow[]
}

/** The payables the server listed, by seat. */
export function payablesBySeat(dto: Schemas['PayablesResponse']): Map<string, SeatPayable> {
  const out = new Map<string, SeatPayable>()
  for (const p of dto.payable ?? []) {
    if (out.has(p.enrollment_id)) continue
    out.set(p.enrollment_id, {
      period: p.period,
      amountDue: Money.fromWire(p.amount_due),
      totalDue: Money.fromWire(p.total_due),
      laterPeriods: p.later_periods,
      daysLate: p.days_late ?? null,
    })
  }
  return out
}

const OWED = new Set<CycleStatus>(['unpaid', 'partly_paid'])
const SETTLED_MONTH = new Set(['paid', 'waived'])

/**
 * One seat's dues from its fee history, payables and extra fees.
 *
 * @param seat Who the seat is (its batch, teacher and child)
 * @param history The seat's fee history, as the server sent it
 * @param payable The server's payable row for this seat, if it listed one
 * @param extras The seat's exam and other fees, or null when they failed to load
 */
export function seatDues(
  seat: {
    enrollmentId: string
    batchName: string
    teacherName: string | null
    childName: string | null
  },
  history: Schemas['FeeHistoryResponse'],
  payable: SeatPayable | null,
  extras: Schemas['SeatExtraFeesResponse'] | null,
): SeatDues {
  const fees = mapFeeHistory(history)
  const owed: OwedMonth[] = []
  const waiting: MonthLine[] = []
  const rejected: MonthLine[] = []
  if (fees.kind === 'loaded') {
    for (const row of fees.rows) {
      if (!OWED.has(row.status)) continue
      owed.push({
        period: row.period,
        status: row.status as OwedMonth['status'],
        outstanding: row.outstanding,
        charged: row.charged,
        dueDate: row.dueDate,
      })
    }
    for (const cell of [...fees.months].reverse()) {
      if (!cell.line) continue
      if (cell.line.outcome === 'pending') waiting.push({ period: cell.period, line: cell.line })
      // A refusal on a month since paid or waived is history, not news.
      else if (cell.line.outcome === 'rejected' && !SETTLED_MONTH.has(cell.kind))
        rejected.push({ period: cell.period, line: cell.line })
    }
  }
  owed.sort((a, b) => (a.period < b.period ? -1 : a.period > b.period ? 1 : 0))
  const extra: OwedExtra[] = (extras?.fees ?? []).flatMap((f) =>
    f.status === 'unpaid' || f.status === 'partly_paid'
      ? [
          {
            id: f.extra_fee_id,
            label: f.label,
            owed: Money.fromWire(f.owed),
            dueOn: f.due_on,
            status: f.status,
          },
        ]
      : [],
  )
  return {
    ...seat,
    payable,
    outstanding: fees.kind === 'loaded' ? fees.totalOutstanding : null,
    owed,
    waiting,
    rejected,
    extra,
  }
}

/** Whether anything on the tab is waiting for a teacher's check. */
export function waitingCount(rows: readonly SeatRow[]): number {
  return rows.reduce((n, r) => (isUnavailable(r) ? n : n + r.waiting.length), 0)
}

/** Whether the server listed anything payable on any seat. */
export function anyPayable(rows: readonly SeatRow[]): boolean {
  return rows.some((r) => !isUnavailable(r) && r.payable !== null)
}

/**
 * The line that heads the tab, as Android's `FamilyFeesMapper.headline`.
 *
 * **Three cases cover every seat that loaded.** A seat the family accepted
 * that still owes is either payable or waiting on a payment being checked;
 * the server never leaves it as neither (app/fees/payables.py). So
 * "nothing due" is said only when neither holds anything, and a seat whose
 * payment is being checked is never headed "nothing due" while it still
 * owes.
 *
 * **None when a seat failed to load** and nothing else is payable or being
 * checked: that seat may owe, so "Nothing due now" would claim what nobody
 * knows, beside the seat's own "couldn't load" notice.
 */
export type FeesHeadline = 'due' | 'checking' | 'nothing_due'

export function headline(rows: readonly SeatRow[]): FeesHeadline | null {
  if (anyPayable(rows)) return 'due'
  if (waitingCount(rows) > 0) return 'checking'
  if (rows.some(isUnavailable)) return null
  return 'nothing_due'
}
