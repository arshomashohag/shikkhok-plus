/**
 * Exam responses → what the exam screens draw. Pure, and the test target
 * (the web counterpart of MarksStateMapper.kt).
 *
 * Marks are JSON numbers, not money. Every decision is the server's: an
 * exam's state, whether it is writable, which seats joined after it, and
 * whether it may be published. Nothing here averages or ranks.
 */
import type { Schemas } from '../../../api/endpoints'
import { toLatinDigits } from '../../../core/money'

export type ExamState = 'needs_marks' | 'upcoming' | 'complete'

export interface ExamItem {
  examId: string
  title: string
  subjectName: string
  date: string
  totalMarks: number
  enteredCount: number
  expectedCount: number
  state: ExamState
  published: boolean
  /** Called off by the teacher; kept on the list, flagged, and never written again. */
  cancelled: boolean
  cancellationReason: string | null
  topics: string[]
}

export function mapExam(dto: Schemas['ExamListItemResponse']): ExamItem {
  return {
    examId: dto.exam_id,
    title: dto.title,
    subjectName: dto.subject_name,
    date: dto.date,
    totalMarks: dto.total_marks,
    enteredCount: dto.entered_count,
    expectedCount: dto.expected_count,
    state: dto.state,
    published: dto.published ?? false,
    // A server from before cancelling existed sends no flag: not cancelled.
    cancelled: dto.cancelled ?? false,
    cancellationReason: dto.cancellation_reason ?? null,
    topics: (dto.topics ?? []).map(String),
  }
}

/**
 * Whether "Cancel exam" is offered: an exam still on whose results are
 * not out. The server refuses a published one (`marks.exam.published`)
 * and answers a second cancel with the exam as it is, so this only
 * decides whether to show the button.
 */
export function canCancel(exam: Pick<ExamItem, 'cancelled' | 'published'>): boolean {
  return !exam.cancelled && !exam.published
}

/**
 * The tab's groups, as ExamsTab.kt: needs marks, coming up, marked (newest
 * first), then cancelled. A cancelled exam leaves the three working groups
 * whatever its marking state, so it never asks for marks.
 */
export function groupExams(exams: ExamItem[]): { titleKey: string; exams: ExamItem[] }[] {
  const on = exams.filter((e) => !e.cancelled)
  return [
    { titleKey: 'batch_exams_needs_marks', exams: on.filter((e) => e.state === 'needs_marks') },
    { titleKey: 'batch_exams_coming', exams: on.filter((e) => e.state === 'upcoming') },
    {
      titleKey: 'batch_exams_done',
      exams: on.filter((e) => e.state === 'complete').reverse(),
    },
    { titleKey: 'exam_cancelled_chip', exams: exams.filter((e) => e.cancelled) },
  ].filter((g) => g.exams.length > 0)
}

/** `unknown`: a state this client does not know yet (a newer server). */
export type ResultState = 'marked' | 'absent' | 'not_entered' | 'joined_after' | 'unknown'

/** The string for each state the server may report. */
export const STATE_KEYS: Record<ResultState, string> = {
  marked: 'mark_state_marked',
  absent: 'mark_state_absent',
  not_entered: 'mark_state_not_entered',
  joined_after: 'mark_state_joined_after',
  unknown: 'web_status_unknown',
}

const KNOWN: readonly ResultState[] = ['marked', 'absent', 'not_entered', 'joined_after']

/**
 * A state this client cannot name is shown as "Unknown status" on its own
 * row rather than failing the whole results screen, and that row is never
 * editable: typing a mark over a state the client does not understand
 * could overwrite something it cannot see. Failing closed stays, but only
 * for the row.
 */
function knownState(raw: string): ResultState {
  return (KNOWN as readonly string[]).includes(raw) ? (raw as ResultState) : 'unknown'
}

export interface ResultRow {
  enrollmentId: string
  displayName: string
  state: ResultState
  marks: number | null
  /** The server said the exam is writable, and this seat sat it. */
  editable: boolean
  /** Something was recorded, so there is a history to show. */
  hasHistory: boolean
}

export interface ExamResults {
  exam: ExamItem
  rows: ResultRow[]
  writable: boolean
  /** Seats still without a mark or Absent, from the server's own counts. */
  toEnter: number
}

export function mapResults(dto: Schemas['ExamResultsResponse']): ExamResults {
  const exam = mapExam(dto.exam)
  return {
    exam,
    writable: dto.writable,
    toEnter: Math.max(0, exam.expectedCount - exam.enteredCount),
    rows: dto.results.map((r) => mapResultRow(r, dto.writable)),
  }
}

/**
 * One row as the server sent it, for either lens: the batch owner's
 * `SeatResultResponse` and a centre examiner's `ExamineeResponse` carry
 * the same four fields, so both screens draw rows through this one rule.
 */
export function mapResultRow(
  r: { enrollment_id: string; display_name: string; result_state: string; marks?: number | null },
  writable: boolean,
): ResultRow {
  const state = knownState(r.result_state)
  return {
    enrollmentId: r.enrollment_id,
    displayName: r.display_name,
    state,
    marks: r.marks ?? null,
    editable: writable && state !== 'joined_after' && state !== 'unknown',
    hasHistory: state === 'marked' || state === 'absent',
  }
}

/** A centre examiner's exam and its rows [D15]: no counts, no topics. */
export interface ExaminerExam {
  examId: string
  title: string
  subjectName: string
  batchName: string
  centreName: string
  date: string
  totalMarks: number
  published: boolean
  cancelled: boolean
  rows: ResultRow[]
  writable: boolean
}

export function mapExaminerResults(dto: Schemas['ExaminerResultsResponse']): ExaminerExam {
  return {
    examId: dto.exam.exam_id,
    title: dto.exam.title,
    subjectName: dto.exam.subject_name,
    batchName: dto.exam.batch_name,
    centreName: dto.exam.centre_name,
    date: dto.exam.date,
    totalMarks: dto.exam.total_marks,
    published: dto.exam.published,
    cancelled: dto.exam.cancelled,
    writable: dto.writable,
    rows: dto.results.map((r) => mapResultRow(r, dto.writable)),
  }
}

/**
 * How many rows the server records as marked and as absent, for the
 * publish confirmation's summary. A count of the server's own states;
 * nothing is averaged or ranked.
 */
export function stateCounts(rows: ResultRow[]): { marked: number; absent: number } {
  return {
    marked: rows.filter((r) => r.state === 'marked').length,
    absent: rows.filter((r) => r.state === 'absent').length,
  }
}

/** Entered / markable, as the counter in the bar ("6/20"). */
export function progressOf(rows: ResultRow[]): { done: number; of: number } {
  const markable = rows.filter((r) => r.editable)
  return { done: markable.filter((r) => r.state !== 'not_entered').length, of: markable.length }
}

export interface HistoryEntry {
  state: ResultState
  marks: number | null
  recordedAt: string
  superseded: boolean
}

export type CorrectionEntry = Schemas['CorrectionEntryResponse']

export function mapHistory(rows: CorrectionEntry[]): HistoryEntry[] {
  return rows.map((r) => ({
    state: knownState(r.result_state),
    marks: r.marks ?? null,
    recordedAt: r.recorded_at,
    superseded: r.superseded,
  }))
}

const MAX_DIGITS = 3
const MAX_DECIMALS = 2

/**
 * Keep a typed mark to the shape the keypad allows (typedNext in
 * MarkEntryScreen.kt): digits, one point, at most three whole digits and
 * two decimals. Bangla digits are read as Latin. Format only: whether the
 * number is within the exam's total is the server's answer.
 */
export function cleanTyped(raw: string): string {
  let out = ''
  for (const ch of toLatinDigits(raw)) {
    const point = out.indexOf('.')
    if (ch === '.') {
      if (point < 0) out = (out || '0') + '.'
    } else if (/[0-9]/.test(ch)) {
      if (point >= 0 ? out.length - point - 1 < MAX_DECIMALS : out.length < MAX_DIGITS) out += ch
    }
  }
  return out
}

/** The number a cleaned entry stands for, or null when nothing is typed. */
export function typedMark(typed: string): number | null {
  const trimmed = typed.replace(/\.$/, '')
  if (!trimmed) return null
  const value = Number(trimmed)
  return Number.isFinite(value) ? value : null
}

/** "04", the roll the design prints beside each name. */
export function rollLabel(index: number): string {
  return String(index + 1).padStart(2, '0')
}

const MAX_TOPICS = 20
const MAX_TOPIC_LENGTH = 120

/** One topic per line, blank lines dropped (topicsOf in ExamCreateForm.kt). */
export function topicsOf(text: string): string[] {
  return text
    .split('\n')
    .map((t) => t.trim())
    .filter(Boolean)
}

export function topicsValid(topics: string[]): boolean {
  return topics.length <= MAX_TOPICS && topics.every((t) => t.length <= MAX_TOPIC_LENGTH)
}
