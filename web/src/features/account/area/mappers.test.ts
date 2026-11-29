import { describe, expect, it } from 'vitest'
import type { Schemas } from '../../../api/endpoints'
import { MoneyFormatError } from '../../../core/money'
import { BUNDLES, translate } from '../../../i18n/i18n'
import { KINDS_QUERY } from './api'
import {
  INBOX_KINDS,
  TITLE_KEY,
  footprintOf,
  inboxBody,
  inboxSubject,
  isComplete,
  mapChildren,
  mapDetail,
  mapInbox,
  emailMatches,
  numberMatches,
  profileProblems,
  profileUpdate,
  shownAddress,
  targetFor,
  targetOf,
  type InboxMessage,
} from './mappers'

const t = (key: string, ...args: (string | number)[]) => `${key}(${args.join(',')})`

function item(patch: Partial<Schemas['NotificationResponse']>): Schemas['NotificationResponse'] {
  return {
    notification_id: 'n1',
    kind: 'fee_reminder',
    batch_name: 'Physics · Batch A',
    child_name: null,
    amount: '1200.00',
    period: '2026-10',
    created_at: '2026-11-05T03:00:00Z',
    read: false,
    enrollment_id: 'seat1',
    source_id: null,
    preview: null,
    ...patch,
  }
}

const one = (patch: Partial<Schemas['NotificationResponse']>): InboxMessage => {
  const [m] = mapInbox({ unread: 1, items: [item(patch)] }).messages
  if (!m) throw new Error('dropped')
  return m
}

describe('mapInbox', () => {
  it('keeps the server’s unread count and read state', () => {
    const model = mapInbox({
      unread: 3,
      items: [item({}), item({ notification_id: 'n2', read: true })],
    })
    expect(model.unread).toBe(3)
    expect(model.messages.map((m) => m.unread)).toEqual([true, false])
  })

  it('drops a kind this client does not know, as InboxMapper does', () => {
    const model = mapInbox({
      unread: 1,
      items: [item({ kind: 'something_new' as Schemas['NotificationResponse']['kind'] })],
    })
    expect(model.messages).toEqual([])
  })

  it('keeps the two kinds added for recorded payments and cancelled exams', () => {
    const model = mapInbox({
      unread: 2,
      items: [
        item({ kind: 'payment_recorded' }),
        item({
          notification_id: 'n2',
          kind: 'exam_cancelled',
          amount: null,
          period: null,
          preview: 'Monthly · 2026-11-20',
        }),
      ],
    })
    expect(model.messages.map((m) => m.kind)).toEqual(['payment_recorded', 'exam_cancelled'])
    expect(inboxBody(model.messages[1] as InboxMessage, t, (p) => p)).toBe('Monthly · 2026-11-20')
  })

  it('refuses a number where money belongs', () => {
    expect(() =>
      mapInbox({ unread: 0, items: [item({ amount: 1200 as unknown as string })] }),
    ).toThrow(MoneyFormatError)
  })
})

describe('inbox wording', () => {
  it('titles a guardian’s message with the child, then the batch', () => {
    expect(inboxSubject({ childName: 'Tasnim', batchName: 'Batch A' })).toBe('Tasnim · Batch A')
    expect(inboxSubject({ childName: null, batchName: 'Batch A' })).toBe('Batch A')
  })

  it('prefers the server’s preview', () => {
    expect(inboxBody(one({ preview: 'Bring the worksheet' }), t, (p) => p)).toBe(
      'Bring the worksheet',
    )
  })

  it.each([
    ['fee_reminder', 'inbox_fee_reminder_body(৳1,200,2026-10)'],
    ['payment_approved', 'inbox_payment_approved_body(৳1,200,2026-10)'],
    ['payment_partial', 'inbox_payment_partial_body(৳1,200,2026-10)'],
    ['payment_rejected', 'inbox_payment_rejected_body(৳1,200,2026-10)'],
    ['payment_recorded', 'inbox_payment_recorded_body(৳1,200,2026-10)'],
    ['claim_to_verify', 'inbox_claim_to_verify_body(৳1,200,2026-10)'],
  ] as const)('words a %s from the amount and month the server sent', (kind, line) => {
    expect(inboxBody(one({ kind }), t, (p) => p)).toBe(line)
  })

  it('a fee reminder without a month still says the amount; others say nothing', () => {
    expect(inboxBody(one({ period: null }), t, (p) => p)).toBe(
      'inbox_fee_reminder_body_no_period(৳1,200)',
    )
    expect(inboxBody(one({ kind: 'payment_approved', period: null }), t, (p) => p)).toBeNull()
    expect(inboxBody(one({ kind: 'notice', amount: null }), t, (p) => p)).toBeNull()
  })
})

describe('targetOf — InboxMapper.targetOf', () => {
  it('marks open the marksheet, for the reader the message is about', () => {
    expect(targetOf(one({ kind: 'marks_available', source_id: 'exam1' }))).toEqual({
      to: '/my/seat1/exams/exam1/marksheet',
      lens: 'student',
    })
    expect(
      targetOf(one({ kind: 'marks_available', source_id: 'exam1', child_name: 'Ayan' })),
    ).toEqual({
      to: '/child/seat1/exams/exam1/marksheet',
      lens: 'guardian',
    })
  })

  it('a fee reminder opens that seat’s fees', () => {
    expect(targetOf(one({ child_name: 'Ayan' }))).toEqual({
      to: '/child/seat1/fees',
      lens: 'guardian',
    })
  })

  it('a payment to check opens that payment, or the queue without one', () => {
    expect(targetOf(one({ kind: 'claim_to_verify', source_id: 'sub1' }))).toEqual({
      to: '/verify/sub1',
      lens: 'teacher',
    })
    expect(targetOf(one({ kind: 'claim_to_verify' }))).toEqual({ to: '/verify', lens: 'teacher' })
  })

  it.each([
    'notice',
    'exam_scheduled',
    'payment_approved',
    'payment_partial',
    'payment_rejected',
  ] as const)('a %s opens its own page', (kind) => {
    expect(targetOf(one({ kind }))).toEqual({ to: '/inbox/n1', lens: null })
  })

  it('marks with no seat or exam fall back to the message itself', () => {
    expect(targetOf(one({ kind: 'marks_available', source_id: null }))).toEqual({
      to: '/inbox/n1',
      lens: null,
    })
  })

  it('a target behind another lens opens the message instead of bouncing home', () => {
    const reminder = one({ child_name: 'Ayan' })
    expect(targetFor(reminder, 'guardian')).toBe('/child/seat1/fees')
    expect(targetFor(reminder, 'teacher')).toBe('/inbox/n1')
    expect(targetFor(one({ kind: 'notice' }), 'teacher')).toBe('/inbox/n1')
  })
})

describe('mapDetail', () => {
  const base: Schemas['NotificationDetailResponse'] = {
    notification_id: 'n1',
    kind: 'payment_partial',
    available: true,
    batch_name: 'Batch A',
    child_name: null,
    created_at: '2026-11-05T03:00:00Z',
    read: false,
    payment: {
      claim_id: 'c1',
      period: '2026-10',
      claimed: '1200.00',
      approved: '800.00',
      outcome: 'partial',
      reason: null,
    },
  }

  it('an unavailable item, or an unknown kind, is unavailable', () => {
    expect(mapDetail({ ...base, available: false })).toEqual({ state: 'unavailable' })
    expect(
      mapDetail({ ...base, kind: 'new_kind' as Schemas['NotificationDetailResponse']['kind'] }),
    ).toEqual({ state: 'unavailable' })
  })

  it('maps a payment block with its money as Money', () => {
    const d = mapDetail(base)
    expect(
      d.state === 'available' && d.content?.kind === 'payment' && d.content.approved?.format(),
    ).toBe('৳800')
  })

  it('maps a notice and an exam', () => {
    const notice = mapDetail({
      ...base,
      kind: 'notice',
      payment: null,
      notice: { body: 'Hello', posted_at: '2026-11-04T10:00:00Z', edited_at: null },
    })
    expect(notice).toMatchObject({ state: 'available', content: { kind: 'notice', body: 'Hello' } })
    const exam = mapDetail({
      ...base,
      kind: 'exam_scheduled',
      payment: null,
      exam: {
        exam_id: 'e1',
        title: 'Monthly',
        date: '2026-11-20',
        subject_name: 'Physics',
        total_marks: 50,
        topics: ['Heat', 'Light'],
        cancelled: false,
      },
    })
    expect(exam).toMatchObject({
      content: { kind: 'exam', totalMarks: 50, topics: ['Heat', 'Light'], cancelled: false },
    })
    const cancelled = mapDetail({
      ...base,
      kind: 'exam_cancelled',
      payment: null,
      exam: {
        exam_id: 'e1',
        title: 'Monthly',
        date: '2026-11-20',
        subject_name: 'Physics',
        total_marks: 50,
        topics: [],
        cancelled: true,
      },
    })
    expect(cancelled).toMatchObject({
      state: 'available',
      kind: 'exam_cancelled',
      content: { kind: 'exam', cancelled: true },
    })
  })
})

describe('profile', () => {
  const me: Schemas['MeResponse'] = {
    self_name: 'Rokeya',
    phone: '+8801911000003',
    address_house: '12',
    address_road: 'Road 5',
    address_city: 'Dhaka',
    address_postcode: '1205',
    lenses: [],
    has_password: true,
    username_required: false,
  }

  it('shows the four parts on one line, else the legacy address', () => {
    expect(shownAddress(me)).toBe('12, Road 5, Dhaka 1205')
    expect(
      shownAddress({
        ...me,
        address_house: null,
        address_road: null,
        address_city: null,
        address_postcode: null,
        address: 'Old one-line address',
      }),
    ).toBe('Old one-line address')
  })

  it('a complete address needs every part and a 4-digit postcode, Bangla digits allowed', () => {
    expect(isComplete({ house: '12', road: 'R', city: 'D', postcode: '১২০৫' })).toBe(true)
    expect(isComplete({ house: '12', road: 'R', city: 'D', postcode: '120' })).toBe(false)
    expect(isComplete({ house: ' ', road: 'R', city: 'D', postcode: '1205' })).toBe(false)
  })

  // Changed by the v2 client decision (address optional): each filled part
  // is sent on its own, and a blank part is left as it is (null).
  it('sends a blank name as null, and an emptied address part as "" so it is removed', () => {
    expect(profileUpdate('  ', { house: ' 12 ', road: 'R', city: 'D', postcode: '১২০৫' })).toEqual({
      self_name: null,
      address_house: '12',
      address_road: 'R',
      address_city: 'D',
      address_postcode: '1205',
    })
    expect(profileUpdate('Rokeya', { house: '12', road: '', city: 'D', postcode: '' })).toEqual({
      self_name: 'Rokeya',
      address_house: '12',
      address_road: '',
      address_city: 'D',
      address_postcode: '',
    })
  })

  it('stops a save only for an empty name or a typed postcode that is not 4 digits', () => {
    const blank = { house: '', road: '', city: '', postcode: '' }
    expect(profileProblems('Rokeya', blank)).toEqual([])
    expect(profileProblems(' ', blank)).toEqual(['name'])
    expect(profileProblems('Rokeya', { ...blank, postcode: '12' })).toEqual(['postcode'])
    expect(profileProblems('Rokeya', { ...blank, postcode: '১২০৫' })).toEqual([])
  })
})

describe('deletion', () => {
  it.each([
    ['01911000003', true],
    ['01911-000003', true],
    ['8801911000003', true],
    ['+880 1911 000003', true],
    ['০১৯১১০০০০০৩', true],
    ['000003', false],
    ['1911000003', false],
    ['01911000004', false],
    ['', false],
  ])('number %p matches the account: %p', (typed, expected) => {
    expect(numberMatches(typed, '+8801911000003')).toBe(expected)
  })

  it('nothing matches an account with no number', () => {
    expect(numberMatches('01911000003', null)).toBe(false)
  })

  it.each([
    ['rina@example.com', true],
    ['  Rina@Example.COM ', true],
    ['rina@example.co', false],
    ['example.com', false],
    ['', false],
  ])('email %p matches an email-only account: %p', (typed, expected) => {
    expect(emailMatches(typed, 'rina@example.com')).toBe(expected)
  })

  it('no email matches an account with no email', () => {
    expect(emailMatches('rina@example.com', null)).toBe(false)
  })

  it('a teacher footprint exists only for someone who owns batches', () => {
    expect(footprintOf({ batch_count: 0, student_count: 0, outstanding: '0.00' })).toBeNull()
    const f = footprintOf({ batch_count: 2, student_count: 7, outstanding: '37200.00' })
    expect(f?.batchCount).toBe(2)
    expect(f?.outstanding.format()).toBe('৳37,200')
  })
})

it('keeps the server’s grouping of children', () => {
  const rows = mapChildren({
    children: [
      {
        key: 'k1',
        display_name: 'Tasnim',
        batch_count: 2,
        batches: [
          {
            enrollment_id: 'e1',
            batch_name: 'A',
            teacher_display_name: 'Mahfuz',
            next_session: null,
          },
          { enrollment_id: 'e2', batch_name: 'B', teacher_display_name: null, next_session: null },
        ],
      },
    ],
  } as Schemas['GuardianHomeResponse'])
  expect(rows).toEqual([
    {
      key: 'k1',
      name: 'Tasnim',
      batchCount: 2,
      batches: [
        { enrollmentId: 'e1', batchName: 'A', teacherName: 'Mahfuz' },
        { enrollmentId: 'e2', batchName: 'B', teacherName: null },
      ],
    },
  ])
})

describe('class changes (PO-1, PO-10)', () => {
  const cancelled = {
    kind: 'class_cancelled' as const,
    amount: null,
    period: null,
    source_id: 'session1',
    class_date: '2099-04-12',
    class_time: '16:00:00',
  }
  const moved = {
    ...cancelled,
    kind: 'class_rescheduled' as const,
    class_date: '2099-04-14',
    class_time: '18:00:00',
    moved_from_date: '2099-04-12',
    moved_from_time: '16:00:00',
  }
  const when = (d: string, time: string) => `${d}@${time.slice(0, 5)}`

  it('keeps both new kinds instead of dropping them', () => {
    const model = mapInbox({ unread: 2, items: [item(cancelled), item(moved)] })
    expect(model.messages.map((m) => m.kind)).toEqual(['class_cancelled', 'class_rescheduled'])
    expect(model.messages[1]?.classChange).toEqual({
      date: '2099-04-14',
      time: '18:00:00',
      movedFromDate: '2099-04-12',
      movedFromTime: '16:00:00',
    })
  })

  it('words a cancellation from the class the server named', () => {
    expect(inboxBody(one(cancelled), t, (p) => p, when)).toBe(
      'inbox_class_cancelled_body(2099-04-12@16:00)',
    )
  })

  it('words a move from where it was to where it is', () => {
    expect(inboxBody(one(moved), t, (p) => p, when)).toBe(
      'inbox_class_rescheduled_body(2099-04-12@16:00,2099-04-14@18:00)',
    )
  })

  it('a reschedule missing its old time says nothing rather than half a sentence', () => {
    const half = one({ ...moved, moved_from_date: null, moved_from_time: null })
    expect(inboxBody(half, t, (p) => p, when)).toBeNull()
  })

  it('a message about no class is worded as before', () => {
    expect(one({}).classChange).toBeNull()
    expect(inboxBody(one({}), t, (p) => p, when)).toBe('inbox_fee_reminder_body(৳1,200,2026-10)')
  })

  it('opens to the class line on its own page', () => {
    const d = mapDetail({ ...item(moved), available: true })
    expect(d.state === 'available' && d.content).toEqual({
      kind: 'class',
      classKind: 'class_rescheduled',
      change: {
        date: '2099-04-14',
        time: '18:00:00',
        movedFromDate: '2099-04-12',
        movedFromTime: '16:00:00',
      },
    })
  })

  it('titles and lines come from Bangla strings, with no English fallback', () => {
    for (const key of [
      TITLE_KEY.class_cancelled,
      TITLE_KEY.class_rescheduled,
      'inbox_class_cancelled_body',
      'inbox_class_rescheduled_body',
    ]) {
      const bn = BUNDLES.bn[key]
      expect(typeof bn, key).toBe('string')
      expect(bn).not.toEqual(BUNDLES.en[key])
      expect(bn).toMatch(/[ঀ-৿]/)
    }
    expect(translate('bn', 'inbox_class_rescheduled_body', 'ক', 'খ')).toBe(
      'ক্লাসটি ক থেকে সরিয়ে খ-এ নেওয়া হয়েছে।',
    )
  })

  it('draws a suspended hub listing with its own Bangla title and opens the editor', () => {
    expect(INBOX_KINDS).toContain('hub_listing_suspended')
    const key = TITLE_KEY.hub_listing_suspended
    expect(translate('en', key, 'Sumi')).toBe('Listing suspended · Sumi')
    expect(BUNDLES.bn[key]).toMatch(/[ঀ-৿]/)
  })

  it('opens the hub demand question for its owner and day, showing the day not the preview', () => {
    const m = one({
      kind: 'hub_feedback_question',
      batch_name: 'Udoy Coaching',
      amount: null,
      period: null,
      enrollment_id: null,
      source_id: 'centre-1',
      preview: '90',
    })
    expect(m.preview).toBeNull()
    expect(m.feedbackDay).toBe(90)
    expect(targetOf(m)).toEqual({ to: '/more/hub/feedback/centre-1/90', lens: 'teacher' })
    expect(inboxBody(m, t, (p) => p)).toBe('hub_feedback_day(90)')
    expect(translate('en', TITLE_KEY.hub_feedback_question, 'Udoy Coaching')).toBe(
      'Did the hub bring you a student? · Udoy Coaching',
    )
    expect(translate('bn', 'hub_feedback_question')).toBe('হাব থেকে কি কোনো শিক্ষার্থী পেয়েছেন?')
    // A day it does not know opens the message's own page instead.
    expect(targetOf({ ...m, feedbackDay: null }).to).toBe('/inbox/n1')
  })

  it('opens a review outcome in its editor and new reviews on the teacher Reviews screen', () => {
    const outcome = one({
      kind: 'hub_review_outcome',
      batch_name: 'Physics · Batch A',
      amount: null,
      period: null,
      enrollment_id: null,
      source_id: 'batch-1',
      preview: 'removed',
    })
    expect(INBOX_KINDS).toContain('hub_review_outcome')
    // The preview is a word to translate, never a line to show as sent.
    expect(outcome.preview).toBeNull()
    expect(inboxBody(outcome, t, (p) => p)).toBe('inbox_hub_review_outcome_removed()')
    expect(targetOf(outcome)).toEqual({ to: '/reviews/batch-1', lens: 'guardian' })
    expect(targetFor(outcome, 'teacher')).toBe('/inbox/n1')
    // An outcome this client does not know says nothing rather than a raw word.
    expect(
      inboxBody(
        one({
          ...outcome,
          kind: 'hub_review_outcome',
          amount: null,
          period: null,
          preview: 'archived',
        }),
        t,
        (p) => p,
      ),
    ).toBeNull()

    const published = one({
      kind: 'hub_reviews_published',
      batch_name: 'Physics · Batch A',
      amount: null,
      period: null,
      enrollment_id: null,
      source_id: 'owner-1',
      preview: '2',
    })
    expect(INBOX_KINDS).toContain('hub_reviews_published')
    expect(inboxBody(published, t, (p) => p)).toBe('inbox_hub_reviews_published_body(2)')
    expect(targetOf(published)).toEqual({ to: '/more/hub/reviews', lens: 'teacher' })
    for (const [key, text] of [
      [TITLE_KEY.hub_review_outcome, 'Your review · Physics · Batch A'],
      [TITLE_KEY.hub_reviews_published, 'New reviews · Physics · Batch A'],
    ] as const) {
      expect(translate('en', key, 'Physics · Batch A')).toBe(text)
      expect(BUNDLES.bn[key]).toMatch(/[ঀ-৿]/)
    }
  })

  it('opens a received join request for its owner and an answer on my requests [H5]', () => {
    const received = one({
      kind: 'hub_enquiry_received',
      batch_name: 'Physics · Batch A',
      amount: null,
      period: null,
      enrollment_id: null,
      source_id: 'enq-1',
      preview: null,
    })
    expect(INBOX_KINDS).toContain('hub_enquiry_received')
    expect(inboxBody(received, t, (p) => p)).toBe('hub_enquiry_inbox_received_body()')
    expect(targetOf(received)).toEqual({ to: '/more/hub/enquiries/enq-1', lens: 'teacher' })
    // Read through another lens, the message opens on its own page instead.
    expect(targetFor(received, 'guardian')).toBe('/inbox/n1')

    const answered = (preview: string | null) =>
      one({
        kind: 'hub_enquiry_answered',
        batch_name: 'Physics · Batch A',
        amount: null,
        period: null,
        enrollment_id: null,
        source_id: 'enq-1',
        preview,
      })
    expect(INBOX_KINDS).toContain('hub_enquiry_answered')
    // The preview is the outcome code, worded here and never shown as sent.
    expect(answered('call_us').preview).toBeNull()
    expect(inboxBody(answered('added'), t, (p) => p)).toBe('hub_enquiry_outcome_added()')
    expect(inboxBody(answered('not_now'), t, (p) => p)).toBe('hub_enquiry_outcome_not_now()')
    expect(inboxBody(answered('call_us'), t, (p) => p)).toBe('hub_enquiry_outcome_call_us()')
    expect(inboxBody(answered('archived'), t, (p) => p)).toBeNull()
    // Any lens may hold a request of its own.
    expect(targetOf(answered('added'))).toEqual({ to: '/hub-enquiries', lens: null })
    expect(targetFor(answered('added'), 'teacher')).toBe('/hub-enquiries')

    for (const [key, text] of [
      [TITLE_KEY.hub_enquiry_received, 'New join request · Physics · Batch A'],
      [TITLE_KEY.hub_enquiry_answered, 'Your join request · Physics · Batch A'],
    ] as const) {
      expect(translate('en', key, 'Physics · Batch A')).toBe(text)
      expect(BUNDLES.bn[key]).toMatch(/[ঀ-৿]/)
    }
  })

  it("opens a family's interest on the owner's requests screen [0049]", () => {
    const interested = one({
      kind: 'hub_interest_received',
      batch_name: 'Physics · Batch A',
      amount: null,
      period: null,
      enrollment_id: null,
      source_id: 'int-1',
      preview: null,
    })
    expect(INBOX_KINDS).toContain('hub_interest_received')
    expect(inboxBody(interested, t, (p) => p)).toBe('web_hub_interest_inbox_body()')
    expect(targetOf(interested)).toEqual({ to: '/more/hub/enquiries', lens: 'teacher' })
    expect(translate('en', TITLE_KEY.hub_interest_received, 'Physics · Batch A')).toBe(
      'A family is interested · Physics · Batch A',
    )
    expect(BUNDLES.bn[TITLE_KEY.hub_interest_received]).toMatch(/[ঀ-৿]/)
  })

  it("opens a seat-open notice on the family's own list [0053]", () => {
    const told = one({
      kind: 'hub_seat_open',
      batch_name: 'Physics · Batch A',
      amount: null,
      period: null,
      enrollment_id: null,
      source_id: 'int-1',
      preview: null,
    })
    expect(INBOX_KINDS).toContain('hub_seat_open')
    expect(inboxBody(told, t, (p) => p)).toBe('web_hub_seat_open_inbox_body()')
    expect(targetOf(told)).toEqual({ to: '/hub-enquiries', lens: null })
    expect(translate('en', TITLE_KEY.hub_seat_open, 'Physics · Batch A')).toBe(
      'A seat may be open · Physics · Batch A',
    )
    expect(BUNDLES.bn[TITLE_KEY.hub_seat_open]).toMatch(/[ঀ-৿]/)
  })

  it('announces every kind it can draw, so the badge counts only those', () => {
    expect(INBOX_KINDS).toContain('class_cancelled')
    expect(INBOX_KINDS).toContain('class_rescheduled')
    const announced = new URLSearchParams(KINDS_QUERY).getAll('kind')
    expect(announced).toEqual([...INBOX_KINDS])
    expect(Object.keys(TITLE_KEY).sort()).toEqual([...INBOX_KINDS].sort())
  })

  it('names only kinds the API declares, checked at typecheck', () => {
    type ApiKind = Schemas['NotificationResponse']['kind']
    // Every announced kind is one the API can send (`tsc` fails otherwise).
    const announced: readonly ApiKind[] = INBOX_KINDS
    // The API's kind is a closed set, not `string`, so that check has teeth:
    // a kind the server never sends is refused.
    // @ts-expect-error -- 'class_moved' is not a kind the API declares
    const stale: ApiKind = 'class_moved'
    expect(announced).toBe(INBOX_KINDS)
    expect(stale).toBe('class_moved')
  })
})
