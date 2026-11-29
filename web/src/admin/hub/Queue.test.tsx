/**
 * The moderation queue against a mocked admin API: real tabs with the
 * server's counts, rows in the order the server sends them, a split pane
 * on a desktop window, one-click approval, a required reason for every
 * rejection and suspension, and after a decision the next item selected
 * and focused without re-reading the queue.
 */
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json } from '../../test/render'
import '../strings'
import { ADMIN_BN } from '../strings'
import { resetAdminSessionForTests } from '../session'
import { renderAdmin, serveAdmin, type Call, type Handler } from '../test/renderAdmin'

afterEach(() => {
  vi.unstubAllGlobals()
  resetAdminSessionForTests()
  sessionStorage.clear()
})

/** A desktop-wide window, where the queue and the item sit side by side. */
function wideWindow() {
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: true,
    media,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }))
}

const report = (n: number, hours: number, owner: string | null = `owner-${n}`) => ({
  kind: 'report',
  report_id: `r${n}`,
  target_kind: 'owner_listing',
  target_id: `t${n}`,
  owner_id: owner,
  title: `Teacher ${n}`,
  fields: [
    { key: 'public_name', value: `Teacher ${n}` },
    { key: 'headline_en', value: 'Call me on a number' },
  ],
  reason: 'personal_info',
  note: null,
  reporter_ref: `P-${n}`,
  waited_hours: hours,
  author_ref: null,
  author_role: null,
  reporter_kind: 'account',
  contact_given: null,
})

const BUCKET = 'https://shikkhokplus-media.s3.ap-south-1.amazonaws.com'

const mediaItem = (n: number, reason: string | null = null) => ({
  kind: 'media',
  report_id: null,
  target_kind: 'media',
  target_id: `m${n}`,
  owner_id: `owner-${n}`,
  title: `Teacher ${n}`,
  fields: [
    { key: 'alt_en', value: `Classroom ${n}` },
    { key: 'alt_bn', value: `শ্রেণিকক্ষ ${n}` },
  ],
  reason,
  note: null,
  reporter_ref: null,
  waited_hours: 2,
  author_ref: null,
  author_role: null,
})

const preview = (id: string, w: number) => ({
  width: w,
  url: `${BUCKET}/archive/${id}/${w}.webp?X-Amz-Expires=300&X-Amz-Signature=${id}${w}`,
})

const mediaDetail = (n: number, status = 'pending_review') => ({
  media_id: `m${n}`,
  status,
  width: 1600,
  height: 1200,
  previews: [preview(`m${n}`, 320), preview(`m${n}`, 960), preview(`m${n}`, 1600)],
  alt_en: `Classroom ${n}`,
  alt_bn: `শ্রেণিকক্ষ ${n}`,
  public_name: `Teacher ${n}`,
  public_title: null,
  report_count: status === 'held' ? 1 : 0,
})

const reviewItem = (
  n: number,
  kind: 'review' | 'reply' = 'review',
  reason: string | null = null,
) => ({
  kind: 'review',
  report_id: null,
  target_kind: kind,
  target_id: `v${n}`,
  owner_id: `owner-${n}`,
  title: `Batch ${n}`,
  fields: [{ key: 'review_rating', value: '4' }],
  reason,
  note: null,
  reporter_ref: null,
  waited_hours: 7,
  author_ref: `A${n}REF`,
  author_role: 'guardian',
})

const reviewDetail = (n: number, kind: 'review' | 'reply', status = 'pending') => ({
  target_kind: kind,
  review_id: `v${n}`,
  rating: 4,
  body: `Patient teacher ${n}`,
  tenure: '6_12m',
  author_role: 'guardian',
  author_ref: `A${n}REF`,
  status,
  batch_title: `Batch ${n}`,
  owner_public_name: 'Rahim Sir',
  reply_body: kind === 'reply' ? `Thank you ${n}` : null,
  open_reports: status === 'held' ? 1 : 0,
  waited_hours: 7,
})

type Queues = Partial<Record<'report' | 'media' | 'review' | 'listing', unknown[]>>

/**
 * Serve each queue, each photo's and review's detail, and record every
 * decision; `extra` answers anything else first.
 */
function serve(queues: Queues, extra: Handler = () => undefined, held: string[] = []): Call[] {
  return serveAdmin((method, url, body) => {
    const own = extra(method, url, body)
    if (own) return own
    const q = url.match(/\/v1\/admin\/hub\/queue\?kind=(\w+)$/)
    if (q) {
      const kind = q[1] as keyof Queues
      return json(200, { kind, items: queues[kind] ?? [] })
    }
    const mediaDecided = url.match(/\/v1\/admin\/hub\/media\/(m\d+)\/decision$/)
    if (method === 'POST' && mediaDecided) {
      const decision = (body as { decision: string }).decision
      return json(200, {
        media_id: mediaDecided[1],
        status: decision === 'approve' ? 'approved' : 'rejected',
      })
    }
    const mediaRead = url.match(/\/v1\/admin\/hub\/media\/m(\d+)$/)
    if (method === 'GET' && mediaRead) {
      const n = Number(mediaRead[1])
      return json(200, mediaDetail(n, held.includes(`m${n}`) ? 'held' : 'pending_review'))
    }
    const reviewDecided = url.match(/\/v1\/admin\/hub\/reviews\/(v\d+)\/decision$/)
    if (method === 'POST' && reviewDecided) {
      const b = body as { target: string; decision: string }
      return json(200, {
        review_id: reviewDecided[1],
        target: b.target,
        status:
          b.decision === 'approve' ? (b.target === 'reply' ? 'published' : 'approved') : 'rejected',
      })
    }
    const reviewRead = url.match(/\/v1\/admin\/hub\/reviews\/v(\d+)\?target=(review|reply)$/)
    if (method === 'GET' && reviewRead) {
      const n = Number(reviewRead[1])
      const kind = reviewRead[2] as 'review' | 'reply'
      return json(200, reviewDetail(n, kind, held.includes(`v${n}`) ? 'held' : 'pending'))
    }
    const reportDecided = url.match(/\/v1\/admin\/hub\/reports\/(r\d+)\/decision$/)
    if (method === 'POST' && reportDecided)
      return json(200, {
        report_id: reportDecided[1],
        status: (body as { decision: string }).decision,
      })
    const suspension = url.match(/\/v1\/admin\/hub\/owners\/([\w-]+)\/suspension$/)
    if (method === 'PUT' && suspension)
      return json(200, {
        owner_id: suspension[1],
        suspended: (body as { suspended: boolean }).suspended,
      })
    return undefined
  })
}

const writes = (calls: Call[]) => calls.filter((c) => c.method !== 'GET')
const reads = (calls: Call[], part: string) =>
  calls.filter((c) => c.method === 'GET' && c.url.includes(part))

describe('the queues', () => {
  it('are real tabs with each queue’s count, and move with the arrow keys', async () => {
    wideWindow()
    serve({ report: [report(1, 5), report(2, 3)], media: [mediaItem(1)], review: [] })
    renderAdmin('/hub')

    const tabs = await screen.findByRole('tablist', { name: 'Queues' })
    const reports = within(tabs).getByRole('tab', { name: /Reports/ })
    expect(reports).toHaveAttribute('aria-selected', 'true')
    await waitFor(() =>
      expect(within(tabs).getByRole('tab', { name: /Photos/ })).toHaveTextContent('Photos1'),
    )
    expect(reports).toHaveTextContent('Reports2')
    expect(within(tabs).getByRole('tab', { name: /Reviews/ })).toHaveTextContent('Reviews0')
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'mod-tab-report')
    // Each section has its own h1 and document title.
    expect(screen.getByRole('heading', { level: 1, name: 'Moderation' })).toBeInTheDocument()
    expect(document.title).toBe('Moderation · ShikkhokPlus admin')

    reports.focus()
    await userEvent.keyboard('{ArrowRight}')
    const photos = within(tabs).getByRole('tab', { name: /Photos/ })
    expect(photos).toHaveAttribute('aria-selected', 'true')
    expect(photos).toHaveFocus()
    expect(screen.getByTestId('where')).toHaveTextContent('/hub?tab=media')
  })

  it('show “—” rather than 0 while a count is unknown, and a failed read offers Retry', async () => {
    wideWindow()
    let fail = true
    const calls = serveAdmin((_m, url) => {
      if (!url.includes('/v1/admin/hub/queue')) return undefined
      if (fail) throw new TypeError('offline')
      return json(200, { kind: 'report', items: url.includes('kind=report') ? [report(1, 5)] : [] })
    })
    renderAdmin('/hub')

    expect(await screen.findByText("Couldn't load the queue")).toBeInTheDocument()
    const reports = screen.getByRole('tab', { name: /Reports/ })
    expect(reports).toHaveTextContent('—')
    expect(within(reports).getByText('Not loaded yet')).toBeInTheDocument()

    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('option', { name: /Teacher 1/ })).toBeInTheDocument()
    expect(reads(calls, 'kind=report').length).toBeGreaterThan(1)
  })

  it('a clear queue says so, and offers the next queue with work', async () => {
    wideWindow()
    serve({ report: [], media: [], review: [reviewItem(1), reviewItem(2)] })
    renderAdmin('/hub?tab=media')

    expect(await screen.findByRole('heading', { name: 'Queue clear' })).toBeInTheDocument()
    expect(screen.getByText('No photos waiting.')).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: 'Go to Reviews (2)' }))
    expect(screen.getByRole('tab', { name: /Reviews/ })).toHaveAttribute('aria-selected', 'true')
  })
})

describe('photos', () => {
  it('reads only the selected photo, and approves it in one click', async () => {
    wideWindow()
    const calls = serve({ media: [mediaItem(1), mediaItem(2)] })
    renderAdmin('/hub?tab=media')

    const list = await screen.findByRole('listbox', {
      name: 'Queue items. J and K move, A approves, R rejects.',
    })
    const options = within(list).getAllByRole('option')
    expect(options).toHaveLength(2)
    expect(options[0]).toHaveAttribute('aria-selected', 'true')
    const image = await screen.findByRole('img', { name: 'Classroom 1' })
    expect(image).toHaveAttribute('src', preview('m1', 960).url)
    for (const w of [320, 960, 1600])
      expect(image.getAttribute('srcset')).toContain(`${preview('m1', w).url} ${w}w`)
    expect(screen.getByRole('link', { name: /Full size/ })).toHaveAttribute(
      'href',
      preview('m1', 1600).url,
    )
    expect(reads(calls, '/hub/media/m2')).toHaveLength(0)
    const queueReads = reads(calls, 'kind=media').length
    const firstReads = reads(calls, '/hub/media/m1').length

    await userEvent.click(screen.getByRole('button', { name: 'Approve photo' }))
    await waitFor(() =>
      expect(writes(calls)).toEqual([
        expect.objectContaining({
          url: '/v1/admin/hub/media/m1/decision',
          body: { decision: 'approve' },
        }),
      ]),
    )
    // The decided photo leaves; the next is selected and focused; the toast names the result.
    expect(await screen.findByText('Photo approved · next item selected')).toBeInTheDocument()
    const left = within(list).getAllByRole('option')
    expect(left).toHaveLength(1)
    expect(left[0]).toHaveTextContent('Teacher 2')
    expect(left[0]).toHaveAttribute('aria-selected', 'true')
    expect(left[0]).toHaveFocus()
    expect(await screen.findByRole('img', { name: 'Classroom 2' })).toBeInTheDocument()
    // Nothing else was re-read: not the queue, not the first photo.
    expect(reads(calls, 'kind=media')).toHaveLength(queueReads)
    expect(reads(calls, '/hub/media/m1')).toHaveLength(firstReads)
    expect(screen.getByRole('tab', { name: /Photos/ })).toHaveTextContent('Photos1')
  })

  it('reject needs a reason, with none preselected, and Go back sends nothing', async () => {
    wideWindow()
    const calls = serve({ media: [mediaItem(1)] })
    renderAdmin('/hub?tab=media')
    await screen.findByRole('img', { name: 'Classroom 1' })

    const open = screen.getByRole('button', { name: 'Reject photo…' })
    await userEvent.click(open)
    const dialog = screen.getByRole('dialog', { name: 'Reject this photo?' })
    const radios = within(dialog).getAllByRole('radio')
    expect(radios.map((r) => (r as HTMLInputElement).value)).toEqual([
      'identifiable_child',
      'personal_info',
      'not_relevant',
      'low_quality',
      'other',
    ])
    expect(radios.some((r) => (r as HTMLInputElement).checked)).toBe(false)
    const verb = within(dialog).getByRole('button', { name: 'Reject photo' })
    expect(verb).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(verb)
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Choose a reason first.')
    expect(writes(calls)).toEqual([])

    await userEvent.click(within(dialog).getByRole('button', { name: 'Go back' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(writes(calls)).toEqual([])
    expect(screen.getByRole('button', { name: 'Reject photo…' })).toHaveFocus()

    await userEvent.click(screen.getByRole('button', { name: 'Reject photo…' }))
    const again = screen.getByRole('dialog', { name: 'Reject this photo?' })
    await userEvent.click(within(again).getByRole('radio', { name: /Low quality/ }))
    expect(within(again).getByText('The owner will see this reason.')).toBeInTheDocument()
    await userEvent.click(within(again).getByRole('button', { name: 'Reject photo' }))
    await waitFor(() =>
      expect(writes(calls)).toEqual([
        expect.objectContaining({
          url: '/v1/admin/hub/media/m1/decision',
          body: { decision: 'reject', code: 'low_quality' },
        }),
      ]),
    )
    expect(await screen.findByText('Photo rejected · queue clear')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Queue clear' })).toHaveFocus()
  })

  it('a failed decision changes nothing, keeps the photo selected, and Retry sends again', async () => {
    wideWindow()
    let down = true
    const calls = serve({ media: [mediaItem(1), mediaItem(2)] }, (method) => {
      if (method === 'POST' && down) throw new TypeError('offline')
      return undefined
    })
    renderAdmin('/hub?tab=media')
    await screen.findByRole('img', { name: 'Classroom 1' })

    await userEvent.click(screen.getByRole('button', { name: 'Approve photo' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No connection. Nothing was changed.')
    expect(alert).toHaveTextContent('The item is still waiting.')
    expect(alert).toHaveFocus()
    expect(screen.getAllByRole('option')).toHaveLength(2)
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true')

    down = false
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Photo approved · next item selected')).toBeInTheDocument()
    expect(writes(calls)).toHaveLength(2)
  })

  it('J and K move, A approves and R rejects, only while the queue has focus', async () => {
    wideWindow()
    const calls = serve({ media: [mediaItem(1), mediaItem(2), mediaItem(3)] })
    renderAdmin('/hub?tab=media')
    await screen.findByRole('img', { name: 'Classroom 1' })
    expect(screen.getByText('When the queue has focus:')).toBeInTheDocument()

    // Away from the queue, the letters do nothing.
    screen.getByRole('heading', { level: 1, name: 'Moderation' }).focus()
    await userEvent.keyboard('ja')
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true')
    expect(writes(calls)).toEqual([])

    const options = screen.getAllByRole('option')
    options[0]!.focus()
    await userEvent.keyboard('j')
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByRole('option')[1]).toHaveFocus()
    await userEvent.keyboard('k')
    expect(screen.getAllByRole('option')[0]).toHaveFocus()
    await userEvent.keyboard('j')
    await screen.findByRole('img', { name: 'Classroom 2' })

    await userEvent.keyboard('a')
    await waitFor(() =>
      expect(writes(calls)[0]).toMatchObject({ url: '/v1/admin/hub/media/m2/decision' }),
    )
    // Approving the second selects the one after it, and the queue keeps focus.
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(2))
    expect(screen.getAllByRole('option')[1]).toHaveTextContent('Teacher 3')
    expect(screen.getAllByRole('option')[1]).toHaveFocus()

    await screen.findByRole('img', { name: 'Classroom 3' })
    await userEvent.keyboard('r')
    expect(screen.getByRole('dialog', { name: 'Reject this photo?' })).toBeInTheDocument()
    expect(writes(calls)).toHaveLength(1)
  })

  it('a phone shows one photo at a time, with Previous and Next', async () => {
    serve({ media: [mediaItem(1), mediaItem(2)] })
    renderAdmin('/hub?tab=media')
    await screen.findByRole('img', { name: 'Classroom 1' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByText('1 of 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous item' })).toBeDisabled()

    await userEvent.click(screen.getByRole('button', { name: 'Next item' }))
    expect(screen.getByText('2 of 2')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Teacher 2' })).toHaveFocus()
  })

  it('a held photo says why', async () => {
    wideWindow()
    serve({ media: [mediaItem(2, 'child_safety')] }, undefined, ['m2'])
    renderAdmin('/hub?tab=media')
    expect(await screen.findAllByText('Held after a report')).not.toHaveLength(0)
    expect(screen.getByText('Child safety')).toBeInTheDocument()
  })
})

describe('reviews and replies', () => {
  it('names the author only by reference and role, approves in one click, rejects with a code', async () => {
    wideWindow()
    const calls = serve(
      { review: [reviewItem(1), reviewItem(2, 'review', 'child_safety')] },
      undefined,
      ['v2'],
    )
    renderAdmin('/hub?tab=review')

    expect(await screen.findByText('Author A1REF · Guardian')).toBeInTheDocument()
    expect(await screen.findByText('Enrolled 6–12 months')).toBeInTheDocument()
    expect(screen.getByText('Rating: 4 of 5')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '4 out of 5 stars' })).toBeInTheDocument()
    expect(screen.getByText('Patient teacher 1')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Approve review' }))
    await waitFor(() =>
      expect(writes(calls)[0]).toMatchObject({
        url: '/v1/admin/hub/reviews/v1/decision',
        body: { target: 'review', decision: 'approve' },
      }),
    )
    expect(
      await screen.findByText('Review approved, for the weekly publication · next item selected'),
    ).toBeInTheDocument()

    expect(await screen.findByText('Open reports: 1')).toBeInTheDocument()
    expect(screen.getByText('Reason: Child safety')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Reject review…' }))
    const dialog = screen.getByRole('dialog', { name: 'Reject this review?' })
    expect(
      within(dialog)
        .getAllByRole('radio')
        .map((r) => (r as HTMLInputElement).value),
    ).toEqual(['identifiable_child', 'personal_info', 'abusive', 'off_topic', 'other'])
    await userEvent.click(within(dialog).getByRole('radio', { name: /Off topic/ }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reject review' }))
    await waitFor(() =>
      expect(writes(calls)[1]).toMatchObject({
        url: '/v1/admin/hub/reviews/v2/decision',
        body: { target: 'review', decision: 'reject', code: 'off_topic' },
      }),
    )
  })

  it('a reply shows the review it answers, and approving names the server’s result', async () => {
    wideWindow()
    const calls = serve({ review: [reviewItem(3, 'reply')] })
    renderAdmin('/hub?tab=review')

    expect(await screen.findByText('The review it answers')).toBeInTheDocument()
    expect(screen.getByText('Patient teacher 3')).toBeInTheDocument()
    expect(screen.getByText("The teacher's reply")).toBeInTheDocument()
    expect(screen.getByText('Thank you 3')).toBeInTheDocument()
    expect(reads(calls, '/hub/reviews/v3?target=reply').length).toBeGreaterThan(0)

    await userEvent.click(screen.getByRole('button', { name: 'Approve reply' }))
    await waitFor(() =>
      expect(writes(calls)[0]).toMatchObject({
        url: '/v1/admin/hub/reviews/v3/decision',
        body: { target: 'reply', decision: 'approve' },
      }),
    )
    expect(await screen.findByText('Reply published · queue clear')).toBeInTheDocument()
  })

  it('says a held review waits for its open report, and keeps it', async () => {
    wideWindow()
    const calls = serve({ review: [reviewItem(4, 'review', 'child_safety')] }, (method) =>
      method === 'POST'
        ? json(409, {
            error: {
              code: 'REVIEW_REPORT_OPEN',
              message_key: 'hub.review.report_open',
              retryable: false,
            },
          })
        : undefined,
    )
    renderAdmin('/hub?tab=review')
    await screen.findByText('Patient teacher 4')
    await userEvent.click(screen.getByRole('button', { name: 'Approve review' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(
      /A report about this review or reply is still open. Decide the report first./,
    )
    // Not retryable: no Retry offered.
    expect(within(alert).queryByRole('button')).toBeNull()
    expect(screen.getAllByRole('option')).toHaveLength(1)
    expect(writes(calls)).toHaveLength(1)
  })
})

describe('reports', () => {
  it('show the reported review, by reference only, with acts named for what they do', async () => {
    wideWindow()
    const calls = serve({
      report: [
        {
          ...report(1, 5),
          target_kind: 'review',
          title: 'HSC Physics',
          fields: [
            { key: 'review_rating', value: '2' },
            { key: 'review_body', value: 'Too strict' },
          ],
          author_ref: 'ABCDEF1234',
          author_role: 'guardian',
        },
      ],
    })
    renderAdmin('/hub')

    expect(await screen.findByText('Reported: Personal information')).toBeInTheDocument()
    expect(screen.getByText(/Reporter P-1/)).toBeInTheDocument()
    expect(screen.getByText('Author ABCDEF1234 · Guardian')).toBeInTheDocument()
    expect(screen.getByText('Too strict')).toBeInTheDocument()
    // A review is what a family wrote, not the owner's listing: no suspension here.
    expect(screen.queryByRole('button', { name: /Suspend/ })).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Remove review' }))
    await waitFor(() =>
      expect(writes(calls)).toEqual([
        expect.objectContaining({
          url: '/v1/admin/hub/reports/r1/decision',
          body: { decision: 'upheld' },
        }),
      ]),
    )
    expect(
      await screen.findByText('Report upheld, review removed · queue clear'),
    ).toBeInTheDocument()
  })

  it('a reported photo shows the photo, and keeping it dismisses the report', async () => {
    wideWindow()
    const calls = serve({
      report: [{ ...report(1, 30), target_kind: 'media', target_id: 'm7', fields: [] }],
    })
    renderAdmin('/hub')
    expect(await screen.findByRole('img', { name: 'Classroom 7' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Keep photo, close report' }))
    await waitFor(() =>
      expect(writes(calls)[0]).toMatchObject({
        url: '/v1/admin/hub/reports/r1/decision',
        body: { decision: 'dismissed' },
      }),
    )
    expect(await screen.findByText('Report closed, photo kept · queue clear')).toBeInTheDocument()
  })

  it('a guest’s report says so and whether a contact was given, never the contact', async () => {
    wideWindow()
    serve({
      report: [
        {
          ...report(1, 5),
          reason: 'spam',
          reporter_ref: null,
          reporter_kind: 'guest',
          contact_given: true,
        },
      ],
    })
    renderAdmin('/hub')
    expect(await screen.findByText('Reported: Spam')).toBeInTheDocument()
    expect(screen.getByText(/Guest report · contact given/)).toBeInTheDocument()
    expect(screen.queryByText(/Reporter/)).toBeNull()
  })

  it('lists reports as served, and a listing’s report is upheld or dismissed', async () => {
    wideWindow()
    const calls = serve({ report: [report(1, 52), report(2, 3)] })
    renderAdmin('/hub')

    const options = await screen.findAllByRole('option')
    expect(options[0]).toHaveTextContent('Teacher 1')
    expect(options[0]).toHaveTextContent('Waiting 2 days')
    expect(options[1]).toHaveTextContent('Waiting 3 h')
    expect(
      screen.getByText(/Upholding records that the report was right; it changes nothing/),
    ).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Dismiss report' }))
    await waitFor(() =>
      expect(writes(calls)[0]).toMatchObject({
        url: '/v1/admin/hub/reports/r1/decision',
        body: { decision: 'dismissed' },
      }),
    )
    expect(await screen.findByText('Report dismissed · next item selected')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Uphold report' }))
    await waitFor(() =>
      expect(writes(calls)[1]).toMatchObject({
        url: '/v1/admin/hub/reports/r2/decision',
        body: { decision: 'upheld' },
      }),
    )
  })

  it('suspending a listing needs a reason, and leaves the report open', async () => {
    wideWindow()
    const calls = serve({ report: [report(1, 5)] })
    renderAdmin('/hub')

    await userEvent.click(await screen.findByRole('button', { name: 'Suspend the whole listing…' }))
    const dialog = screen.getByRole('dialog', { name: "Suspend Teacher 1's listing?" })
    const radios = within(dialog).getAllByRole('radio')
    expect(radios.map((r) => (r as HTMLInputElement).value)).toContain('spam')
    expect(radios.some((r) => (r as HTMLInputElement).checked)).toBe(false)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Suspend listing' }))
    expect(writes(calls)).toEqual([])

    await userEvent.click(within(dialog).getByRole('radio', { name: 'Child safety' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Suspend listing' }))
    await waitFor(() =>
      expect(writes(calls)).toEqual([
        expect.objectContaining({
          url: '/v1/admin/hub/owners/owner-1/suspension',
          body: { suspended: true, reason_code: 'child_safety' },
        }),
      ]),
    )
    expect(await screen.findByText('Listing suspended · the report stays open')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getAllByRole('option')).toHaveLength(1)
  })

  it('names the target kind and shows every submitted field with its label', async () => {
    wideWindow()
    serve({
      report: [
        {
          ...report(1, 5),
          target_kind: 'batch_listing',
          title: 'HSC Physics',
          fields: [
            { key: 'public_title', value: 'HSC Physics' },
            { key: 'description_en', value: 'Weekend batch' },
            { key: 'syllabus_bn', value: 'সিলেবাস' },
            { key: 'subject_tags', value: 'physics, maths' },
          ],
        },
      ],
    })
    renderAdmin('/hub')
    expect(await screen.findByText('Report on a Batch page')).toBeInTheDocument()
    const detail = screen.getByRole('region', { name: 'HSC Physics' })
    expect(within(detail).getByText('Description (English)')).toBeInTheDocument()
    expect(within(detail).getByText('Weekend batch')).toBeInTheDocument()
    expect(within(detail).getByText('Syllabus (Bangla)')).toBeInTheDocument()
    expect(within(detail).getByText('সিলেবাস')).toBeInTheDocument()
    expect(within(detail).getByText('physics, maths')).toBeInTheDocument()
    // The title is the heading, not repeated as a field.
    expect(within(detail).queryByText('Public title')).toBeNull()
  })
})

describe('suspended listings', () => {
  it('lift in one click with the suspension’s own reason', async () => {
    wideWindow()
    const calls = serve({
      listing: [
        {
          ...report(1, 300, 'owner-9'),
          kind: 'listing',
          report_id: null,
          reason: 'fake',
          reporter_ref: null,
          reporter_kind: null,
        },
      ],
    })
    renderAdmin('/hub?tab=listing')
    expect(await screen.findAllByText('Suspended 12 days')).toHaveLength(2)
    await userEvent.click(screen.getByRole('button', { name: 'Lift suspension' }))
    await waitFor(() =>
      expect(writes(calls)).toEqual([
        expect.objectContaining({
          url: '/v1/admin/hub/owners/owner-9/suspension',
          body: { suspended: false, reason_code: 'fake' },
        }),
      ]),
    )
    expect(await screen.findByText('Suspension lifted · queue clear')).toBeInTheDocument()
  })
})

describe('the words', () => {
  it('in Bangla, Reject and Go back share no word', () => {
    expect(ADMIN_BN['web_admin_hub_reject_media']).toBe('ছবি প্রত্যাখ্যান করুন')
    expect(ADMIN_BN['web_admin_hub_cancel']).toBe('ফিরে যান')
    for (const key of Object.keys(ADMIN_BN).filter((k) => k.startsWith('web_admin_hub_')))
      expect(ADMIN_BN[key], key).not.toContain('বাতিল')
  })
})
