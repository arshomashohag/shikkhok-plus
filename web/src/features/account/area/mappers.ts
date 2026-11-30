/**
 * Server responses → what the account screens draw. Pure, and the test
 * target, as `InboxMapper`, `ProfileStateMapper` and `DeletionState` are
 * on Android. Nothing here decides anything the server owns: an inbox
 * item's kind, read state and target seat all come from the server.
 */
import type { Schemas } from '../../../api/endpoints'
import { Money, toLatinDigits } from '../../../core/money'
import { accountPaths, familyPaths, reviewPaths, type Reader } from '../../family/reader'
import { paths } from '../../teacher/paths'
import type { Lens } from '../../../session/session'

// ------------------------------------------------------------------ inbox

/** The kinds the API can send, from the generated OpenAPI schema. */
type ApiInboxKind = Schemas['NotificationResponse']['kind']

/**
 * Every kind this client can draw. Sent with each inbox read and with
 * "mark all read" (`?kind=`), so the server's `unread` counts only what
 * this screen will show (PO-10): a kind added on the server later is
 * neither shown nor counted until a client that names it ships.
 *
 * Checked against the API's own kind type, so a kind the server renames
 * or drops fails typecheck here instead of being announced and never
 * matched. A kind the server adds is not an error: by the rule above it
 * waits for a client that names it.
 */
export const INBOX_KINDS = [
  'fee_reminder',
  'payment_approved',
  'payment_partial',
  'payment_rejected',
  'payment_recorded',
  'notice',
  'exam_scheduled',
  'exam_cancelled',
  'marks_available',
  'claim_to_verify',
  'class_cancelled',
  'class_rescheduled',
  'hub_listing_suspended',
  'hub_feedback_question',
  'hub_review_outcome',
  'hub_reviews_published',
  'hub_enquiry_received',
  'hub_enquiry_answered',
  'hub_interest_received',
  'hub_seat_open',
] as const satisfies readonly ApiInboxKind[]

export type InboxKind = (typeof INBOX_KINDS)[number]

function isKind(kind: string): kind is InboxKind {
  return (INBOX_KINDS as readonly string[]).includes(kind)
}

/**
 * Which class a class-change message names, as the server sent it:
 * ISO dates and wall-clock `HH:MM:SS` times in Dhaka. The moved-from
 * pair is set on a reschedule only.
 */
export interface ClassChange {
  date: string
  time: string
  movedFromDate: string | null
  movedFromTime: string | null
}

function classChangeOf(dto: {
  class_date?: string | null
  class_time?: string | null
  moved_from_date?: string | null
  moved_from_time?: string | null
}): ClassChange | null {
  if (!dto.class_date || !dto.class_time) return null
  return {
    date: dto.class_date,
    time: dto.class_time,
    movedFromDate: dto.moved_from_date ?? null,
    movedFromTime: dto.moved_from_time ?? null,
  }
}

export interface InboxMessage {
  id: string
  kind: InboxKind
  batchName: string
  childName: string | null
  amount: Money | null
  period: string | null
  sentAt: string
  unread: boolean
  enrollmentId: string | null
  sourceId: string | null
  preview: string | null
  classChange: ClassChange | null
  /** For the hub's demand question, which one: 60 or 90. */
  feedbackDay: FeedbackDay | null
  /** For a hub review or join-request message, its line, worded from the server's `preview`. */
  wordedLine: WordedLine | null
}

/** A string key and its arguments. */
export interface WordedLine {
  key: string
  args: string[]
}

/** The days the hub's demand question is asked on. */
export type FeedbackDay = 60 | 90

/** The demand question's `preview` is its day, not a line to show. */
function feedbackDayOf(kind: InboxKind, preview: string | null): FeedbackDay | null {
  if (kind !== 'hub_feedback_question') return null
  return preview === '60' ? 60 : preview === '90' ? 90 : null
}

/**
 * A review outcome's `preview` is one word, `published`, `rejected` or
 * `removed`, worded here; never a rejection code, which only the author's
 * own review carries. A word this client does not know says nothing.
 */
const REVIEW_OUTCOME_KEY: Record<string, string> = {
  published: 'inbox_hub_review_outcome_published',
  rejected: 'inbox_hub_review_outcome_rejected',
  removed: 'inbox_hub_review_outcome_removed',
}

/**
 * A join request's answer: its `preview` is the outcome code, worded as
 * the guardian's list words it. A request received carries no preview at
 * all, since nothing a guardian typed is ever in an inbox [H5].
 */
const ENQUIRY_ANSWER_KEY: Record<string, string> = {
  added: 'hub_enquiry_outcome_added',
  not_now: 'hub_enquiry_outcome_not_now',
  call_us: 'hub_enquiry_outcome_call_us',
}

/** Kinds whose `preview` is a value to word, not a line to show as sent. */
const WORDED_PREVIEW: readonly InboxKind[] = [
  'hub_feedback_question',
  'hub_review_outcome',
  'hub_reviews_published',
  'hub_enquiry_received',
  'hub_enquiry_answered',
  'hub_interest_received',
  'hub_seat_open',
]

/** The line for a hub review or join-request message; null for any other kind. */
function wordedLineOf(kind: InboxKind, preview: string | null): WordedLine | null {
  if (kind === 'hub_enquiry_received') return { key: 'hub_enquiry_inbox_received_body', args: [] }
  if (kind === 'hub_interest_received') return { key: 'web_hub_interest_inbox_body', args: [] }
  if (kind === 'hub_seat_open') return { key: 'web_hub_seat_open_inbox_body', args: [] }
  if (kind === 'hub_enquiry_answered') {
    const key = preview ? ENQUIRY_ANSWER_KEY[preview] : undefined
    return key ? { key, args: [] } : null
  }
  if (kind === 'hub_review_outcome') {
    const key = preview ? REVIEW_OUTCOME_KEY[preview] : undefined
    return key ? { key, args: [] } : null
  }
  // How many were published, in Latin digits; shown as sent.
  if (kind === 'hub_reviews_published' && preview && /^[0-9]+$/.test(preview)) {
    return { key: 'inbox_hub_reviews_published_body', args: [preview] }
  }
  return null
}

export interface InboxModel {
  messages: InboxMessage[]
  unread: number
}

/** A kind this client does not know is dropped, as `InboxMapper.toMessage` does. */
export function mapInbox(dto: Schemas['InboxResponse']): InboxModel {
  return {
    unread: dto.unread,
    messages: (dto.items ?? []).flatMap((i) =>
      isKind(i.kind)
        ? [
            {
              id: i.notification_id,
              kind: i.kind,
              batchName: i.batch_name,
              childName: i.child_name ?? null,
              amount: Money.fromWireOrNull(i.amount),
              period: i.period ?? null,
              sentAt: i.created_at,
              unread: !i.read,
              enrollmentId: i.enrollment_id ?? null,
              sourceId: i.source_id ?? null,
              preview: WORDED_PREVIEW.includes(i.kind) ? null : (i.preview ?? null),
              classChange: classChangeOf(i),
              feedbackDay: feedbackDayOf(i.kind, i.preview ?? null),
              wordedLine: wordedLineOf(i.kind, i.preview ?? null),
            },
          ]
        : [],
    ),
  }
}

/** The string key for a message's title, `{1}` being "child · batch". */
export const TITLE_KEY: Record<InboxKind, string> = {
  fee_reminder: 'inbox_fee_reminder_title',
  payment_approved: 'inbox_payment_approved_title',
  payment_partial: 'inbox_payment_partial_title',
  payment_rejected: 'inbox_payment_rejected_title',
  payment_recorded: 'inbox_payment_recorded_title',
  notice: 'inbox_notice_title',
  exam_scheduled: 'inbox_exam_scheduled_title',
  exam_cancelled: 'inbox_exam_cancelled_title',
  marks_available: 'inbox_marks_available_title',
  claim_to_verify: 'inbox_claim_to_verify_title',
  class_cancelled: 'inbox_class_cancelled_title',
  class_rescheduled: 'inbox_class_rescheduled_title',
  hub_listing_suspended: 'web_inbox_hub_listing_suspended_title',
  hub_feedback_question: 'inbox_hub_feedback_question_title',
  hub_review_outcome: 'inbox_hub_review_outcome_title',
  hub_reviews_published: 'inbox_hub_reviews_published_title',
  hub_enquiry_received: 'hub_enquiry_inbox_received_title',
  hub_enquiry_answered: 'hub_enquiry_inbox_answered_title',
  hub_interest_received: 'web_hub_interest_inbox_title',
  hub_seat_open: 'web_hub_seat_open_inbox_title',
}

/** "Child · Batch", or just the batch for the reader's own seat. */
export function inboxSubject(m: { childName: string | null; batchName: string }): string {
  return [m.childName, m.batchName].filter(Boolean).join(' · ')
}

type T = (key: string, ...args: (string | number)[]) => string

/** Renders a class's ISO date and `HH:MM[:SS]` time in the reader's language. */
export type ClassWhen = (isoDate: string, time: string) => string

/** Language-neutral fallback: the server's own date and the clock. */
const plainWhen: ClassWhen = (isoDate, time) => `${isoDate} ${time.slice(0, 5)}`

/**
 * A class change's line: which class was cancelled, or where it moved
 * from and to. Null for a message about no class.
 */
export function classLine(
  kind: InboxKind,
  change: ClassChange | null,
  t: T,
  when: ClassWhen = plainWhen,
): string | null {
  if (!change) return null
  const now = when(change.date, change.time)
  if (kind === 'class_cancelled') return t('inbox_class_cancelled_body', now)
  if (kind === 'class_rescheduled' && change.movedFromDate && change.movedFromTime) {
    return t('inbox_class_rescheduled_body', when(change.movedFromDate, change.movedFromTime), now)
  }
  return null
}

/**
 * The second line, as `InboxScreen.body` builds it: which class, for a
 * class change; the server's preview when it sent one; else the amount
 * (and month) the server reported.
 */
export function inboxBody(
  m: InboxMessage,
  t: T,
  monthName: (period: string) => string,
  when: ClassWhen = plainWhen,
): string | null {
  const line = classLine(m.kind, m.classChange, t, when)
  if (line) return line
  if (m.feedbackDay) return t('hub_feedback_day', String(m.feedbackDay))
  if (m.wordedLine) return t(m.wordedLine.key, ...m.wordedLine.args)
  if (m.preview) return m.preview
  if (!m.amount) return null
  const money = m.amount.format()
  if (!m.period) {
    return m.kind === 'fee_reminder' ? t('inbox_fee_reminder_body_no_period', money) : null
  }
  const key =
    m.kind === 'payment_approved'
      ? 'inbox_payment_approved_body'
      : m.kind === 'payment_partial'
        ? 'inbox_payment_partial_body'
        : m.kind === 'payment_rejected'
          ? 'inbox_payment_rejected_body'
          : m.kind === 'payment_recorded'
            ? 'inbox_payment_recorded_body'
            : m.kind === 'claim_to_verify'
              ? 'inbox_claim_to_verify_body'
              : 'inbox_fee_reminder_body'
  return t(key, money, monthName(m.period))
}

/** Where opening a message goes, and under which lens that screen lives. */
export interface InboxTarget {
  to: string
  /** Null: every lens can open it. */
  lens: Lens | null
}

/**
 * `InboxMapper.targetOf`: marks → the marksheet, a fee reminder → that
 * seat's fees, a payment to check → that payment (or the queue);
 * everything else → this message's own page. A message about a child is
 * read through the guardian lens, one about the reader's own seat
 * through the student lens (Android: `guardian = childName != null`).
 */
export function targetOf(m: InboxMessage): InboxTarget {
  const reader: Reader = m.childName !== null ? 'child' : 'me'
  const readerLens: Lens = reader === 'child' ? 'guardian' : 'student'
  if (m.kind === 'marks_available' && m.enrollmentId && m.sourceId) {
    return { to: familyPaths.marksheet(reader, m.enrollmentId, m.sourceId), lens: readerLens }
  }
  if (m.kind === 'fee_reminder' && m.enrollmentId) {
    return { to: familyPaths.fees(reader, m.enrollmentId), lens: readerLens }
  }
  if (m.kind === 'claim_to_verify') {
    return { to: m.sourceId ? paths.payment(m.sourceId) : paths.verify(), lens: 'teacher' }
  }
  if (m.kind === 'hub_listing_suspended') return { to: paths.hub(), lens: 'teacher' }
  if (m.kind === 'hub_feedback_question' && m.sourceId && m.feedbackDay) {
    return { to: paths.hubFeedback(m.sourceId, m.feedbackDay), lens: 'teacher' }
  }
  // The author's own review of the batch; the owner's Reviews screen [H4].
  if (m.kind === 'hub_review_outcome' && m.sourceId) {
    return { to: reviewPaths.editor(m.sourceId), lens: 'guardian' }
  }
  if (m.kind === 'hub_reviews_published') return { to: paths.hubReviews(), lens: 'teacher' }
  // A request to the owner opens under the current teacher workspace, as
  // new reviews do; an answer opens the guardian's own list, under any lens.
  if (m.kind === 'hub_enquiry_received' && m.sourceId) {
    return { to: paths.hubEnquiry(m.sourceId), lens: 'teacher' }
  }
  if (m.kind === 'hub_enquiry_answered') return { to: accountPaths.myEnquiries(), lens: null }
  // A family's interest opens the owner's requests screen, where interests are listed.
  if (m.kind === 'hub_interest_received') return { to: paths.hubEnquiries(), lens: 'teacher' }
  // A seat-open notice opens the family's own list, under any lens [0053].
  if (m.kind === 'hub_seat_open') return { to: accountPaths.myEnquiries(), lens: null }
  return { to: accountPaths.inboxItem(m.id), lens: null }
}

/**
 * Where to go from the lens being looked through now. A target behind a
 * different lens (a guardian's fee reminder read while looking as a
 * teacher) opens the message's own page instead, which every lens has,
 * rather than a screen the router would bounce home from.
 */
export function targetFor(m: InboxMessage, current: Lens | null): string {
  const target = targetOf(m)
  return target.lens === null || target.lens === current ? target.to : accountPaths.inboxItem(m.id)
}

export type InboxContent =
  | { kind: 'notice'; body: string; postedAt: string; editedAt: string | null }
  | {
      kind: 'exam'
      title: string
      date: string
      subjectName: string
      totalMarks: number
      topics: string[]
      /** The teacher called it off; its date no longer stands. */
      cancelled: boolean
    }
  | {
      kind: 'payment'
      period: string
      claimed: Money
      approved: Money | null
      outcome: 'approved' | 'partial' | 'pending' | 'rejected'
      reason: string | null
    }
  | { kind: 'class'; classKind: InboxKind; change: ClassChange }

export type InboxDetail =
  | { state: 'unavailable' }
  | {
      state: 'available'
      kind: InboxKind
      batchName: string
      childName: string | null
      unread: boolean
      content: InboxContent | null
    }

/** `InboxMapper.afterDetail`: gone, or of an unknown kind → unavailable. */
export function mapDetail(dto: Schemas['NotificationDetailResponse']): InboxDetail {
  if (!dto.available || !isKind(dto.kind)) return { state: 'unavailable' }
  let content: InboxContent | null = null
  if (dto.notice) {
    content = {
      kind: 'notice',
      body: dto.notice.body,
      postedAt: dto.notice.posted_at,
      editedAt: dto.notice.edited_at ?? null,
    }
  } else if (dto.exam) {
    content = {
      kind: 'exam',
      title: dto.exam.title,
      date: dto.exam.date,
      subjectName: dto.exam.subject_name,
      totalMarks: dto.exam.total_marks,
      topics: (dto.exam.topics as unknown[]).map(String),
      cancelled: dto.exam.cancelled ?? false,
    }
  } else if (dto.payment) {
    content = {
      kind: 'payment',
      period: dto.payment.period,
      claimed: Money.fromWire(dto.payment.claimed),
      approved: Money.fromWireOrNull(dto.payment.approved),
      outcome: dto.payment.outcome,
      reason: dto.payment.reason ?? null,
    }
  } else {
    const change = classChangeOf(dto)
    if (change) content = { kind: 'class', classKind: dto.kind, change }
  }
  return {
    state: 'available',
    kind: dto.kind,
    batchName: dto.batch_name,
    childName: dto.child_name ?? null,
    unread: !dto.read,
    content,
  }
}

export const OUTCOME_KEY: Record<'approved' | 'partial' | 'pending' | 'rejected', string> = {
  approved: 'inbox_outcome_approved',
  partial: 'inbox_outcome_partial',
  pending: 'inbox_outcome_pending',
  rejected: 'inbox_outcome_rejected',
}

// ---------------------------------------------------------------- profile

export interface PostalAddress {
  house: string
  road: string
  city: string
  postcode: string
}

export function postalOf(me: Schemas['MeResponse']): PostalAddress {
  return {
    house: me.address_house ?? '',
    road: me.address_road ?? '',
    city: me.address_city ?? '',
    postcode: me.address_postcode ?? '',
  }
}

/** Four Latin digits once Bangla digits are mapped. Format only. */
export function postcodeIsValid(raw: string): boolean {
  return /^[0-9]{4}$/.test(toLatinDigits(raw.trim()))
}

/** `PostalAddress.isComplete`: Save is offered only for a whole address. */
export function isComplete(a: PostalAddress): boolean {
  return (
    a.house.trim() !== '' &&
    a.road.trim() !== '' &&
    a.city.trim() !== '' &&
    postcodeIsValid(a.postcode)
  )
}

/** `MeDto.shownAddress`: the four parts on one line, else the legacy one-line address. */
export function shownAddress(me: Schemas['MeResponse']): string | null {
  const a = postalOf(me)
  const place = [a.city.trim(), toLatinDigits(a.postcode.trim())].filter(Boolean).join(' ')
  const line = [a.house.trim(), a.road.trim(), place].filter(Boolean).join(', ')
  return line || me.address || null
}

/**
 * The PATCH body. **The address is optional** [v2, client decision]:
 * each part is sent when it is filled in and left as it is (null) when
 * blank, so a name can be saved with no address at all. The server
 * accepts a part on its own and refuses a blank one, so a saved part can
 * be corrected but not removed from here (a backend dependency, named on
 * the screen). A blank name is likewise null.
 */
export function profileUpdate(
  selfName: string,
  address: PostalAddress,
): Schemas['ProfileUpdateRequest'] {
  // The form shows the whole address, so an empty part is sent as "",
  // which removes it: the address is optional for every role [0054].
  const part = (v: string) => v.trim()
  const postcode = address.postcode.trim()
  return {
    self_name: selfName.trim() || null,
    address_house: part(address.house),
    address_road: part(address.road),
    address_city: part(address.city),
    address_postcode: postcode ? toLatinDigits(postcode) : '',
  }
}

export type ProfileProblem = 'name' | 'postcode'

/** What stops a save: an empty name, or a postcode that is typed but not 4 digits. */
export function profileProblems(selfName: string, address: PostalAddress): ProfileProblem[] {
  const out: ProfileProblem[] = []
  if (selfName.trim() === '') out.push('name')
  if (address.postcode.trim() !== '' && !postcodeIsValid(address.postcode)) out.push('postcode')
  return out
}

// --------------------------------------------------------------- deletion

const LOCAL_NUMBER_DIGITS = 11

/**
 * `numberMatches` from `DeletionState.kt`: at least the full local number,
 * and the END of the stored one. `01611477203` and `8801611477203` both
 * match `+8801611477203`; a short tail like `477203` does not.
 */
export function numberMatches(typed: string, phone: string | null | undefined): boolean {
  if (!phone) return false
  const mine = toLatinDigits(phone).replace(/\D/g, '')
  const theirs = toLatinDigits(typed).replace(/\D/g, '')
  return theirs.length >= LOCAL_NUMBER_DIGITS && mine.endsWith(theirs)
}

/**
 * The confirmation for an email-only account, which has no number to
 * type: the whole address, ignoring case and surrounding spaces.
 */
export function emailMatches(typed: string, email: string | null | undefined): boolean {
  if (!email) return false
  return typed.trim().toLowerCase() === email.trim().toLowerCase()
}

export interface TeacherFootprint {
  batchCount: number
  studentCount: number
  outstanding: Money
}

/** A teacher's footprint, only when they own batches (`takeIf { it.batchCount > 0 }`). */
export function footprintOf(dto: Schemas['DeletionSummaryResponse']): TeacherFootprint | null {
  return dto.batch_count > 0
    ? {
        batchCount: dto.batch_count,
        studentCount: dto.student_count,
        outstanding: Money.fromWire(dto.outstanding),
      }
    : null
}

// --------------------------------------------------------------- children

export interface ChildRow {
  key: string
  name: string
  batchCount: number
  batches: { enrollmentId: string; batchName: string; teacherName: string | null }[]
}

/** The guardian home's children, grouped by the server (its `key`), not here. */
export function mapChildren(dto: Schemas['GuardianHomeResponse']): ChildRow[] {
  return (dto.children ?? []).map((c) => ({
    key: c.key,
    name: c.display_name,
    batchCount: c.batch_count,
    batches: (c.batches ?? []).map((b) => ({
      enrollmentId: b.enrollment_id,
      batchName: b.batch_name,
      teacherName: b.teacher_display_name ?? null,
    })),
  }))
}
