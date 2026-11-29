/**
 * The students & notices screens, against a fetch that answers like the
 * API. What matters most: writes send what the server expects, refusals
 * are worded by the server's key, and no action is offered on a stale read.
 */
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { json, renderScreen } from '../../../test/render'
import { Dues } from '../Dues'
import { mapBatch } from '../mappers'
import { AddStudent } from './AddStudent'
import { FeesTab } from './FeesTab'
import { NoticesTab } from './NoticesTab'
import { StudentsTab } from './StudentsTab'

type Handler = (method: string, url: string, body: unknown) => Response | undefined

const fetchMock = vi.fn()
function api(handler: Handler) {
  fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
    const body = init.body ? (JSON.parse(init.body as string) as unknown) : undefined
    const answer = handler(init.method ?? 'GET', url, body)
    if (!answer) throw new Error(`unexpected ${init.method} ${url}`)
    return answer
  })
}
const calls = (method: string, suffix: string) =>
  fetchMock.mock.calls.filter(
    ([u, i]) => (i as RequestInit).method === method && (u as string).endsWith(suffix),
  )
const bodyOf = (call: unknown[]) => JSON.parse((call[1] as RequestInit).body as string) as unknown

beforeEach(() => vi.stubGlobal('fetch', fetchMock))
afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

const batch = {
  id: 'b1',
  name: 'Physics · Batch A',
  active: true,
  enrollment_count: 2,
  accepted_count: 1,
  default_fee: '1200.00',
  fee_due_day: 10,
  marksheet_visible: false,
  schedule: [],
  subject_options: [],
  subjects: ['Physics'],
  teacher_display_name: null,
}

const seat = (id: string, name: string, patch: Record<string, unknown> = {}) => ({
  enrollment_id: id,
  display_name: name,
  fee_amount: null,
  guardian_phone: '+8801911000003',
  guardian_state: 'accepted',
  inactive_from: null,
  is_removable: true,
  status: 'active',
  student_state: 'accepted',
  ...patch,
})

const noFees = {
  charged: '0.00',
  collected: '0.00',
  counts: { checking: 0, owed: 0, paid: 0 },
  period: '2026-11',
  seats: [],
}

const error = (status: number, code: string, key: string) =>
  json(status, { error: { code, message_key: key, retryable: false } })

describe('Add student (T8)', () => {
  function renderAdd() {
    renderScreen(
      <Routes>
        <Route path="/batches/:batchId/students/new" element={<AddStudent />} />
        <Route path="/batches/:batchId" element={<p>batch screen</p>} />
      </Routes>,
      '/batches/b1/students/new',
    )
  }

  it('keeps the batch fee by default and sends the normalised numbers', async () => {
    api((m, u) => {
      if (u.endsWith('/v1/batches') && m === 'GET') return json(200, [batch])
      if (u.endsWith('/roster')) return json(200, [seat('e1', 'Tasnim')])
      if (u.endsWith('/enrollments') && m === 'POST') return json(201, seat('e2', 'Rafsan'))
    })
    renderAdd()
    await userEvent.type(await screen.findByLabelText("Student's phone"), '01711-845220')
    await userEvent.type(screen.getByLabelText('Student name'), 'Rafsan')
    await userEvent.type(screen.getByLabelText('Guardian phone (optional)'), '+8801913554108')
    expect(screen.getByRole('switch')).toBeChecked()
    expect(screen.getByText('Batch fee · ৳1,200')).toBeInTheDocument()
    expect(screen.queryByLabelText('Fee for this student (optional)')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Add student' }))
    await screen.findByText('batch screen')
    expect(bodyOf(calls('POST', '/enrollments')[0]!)).toEqual({
      display_name: 'Rafsan',
      student_phone: '01711845220',
      guardian_phone: '01913554108',
      fee_amount: null,
      client_mutation_id: expect.any(String),
    })
  })

  it('asks for a different fee only when the toggle is off, as a money string', async () => {
    api((m, u) => {
      if (u.endsWith('/v1/batches') && m === 'GET') return json(200, [batch])
      if (u.endsWith('/roster')) return json(200, [])
      if (u.endsWith('/enrollments') && m === 'POST') return json(201, seat('e2', 'Rafsan'))
    })
    renderAdd()
    await userEvent.type(await screen.findByLabelText("Student's phone"), '01711845220')
    await userEvent.type(screen.getByLabelText('Student name'), 'Rafsan')
    await userEvent.click(screen.getByRole('switch'))
    const fee = screen.getByLabelText('Fee for this student (optional)')
    await userEvent.type(fee, '1,000.5')
    await userEvent.click(screen.getByRole('button', { name: 'Save & add next' }))
    // Stays open, says how many were added, and clears for the next one.
    expect(await screen.findByText(/1 added so far/)).toBeInTheDocument()
    expect(screen.getByLabelText("Student's phone")).toHaveValue('')
    expect(bodyOf(calls('POST', '/enrollments')[0]!)).toMatchObject({ fee_amount: '1000.50' })
  })

  it('holds Save until the phone is a mobile number, and says how many digits it has', async () => {
    api((m, u) => {
      if (u.endsWith('/v1/batches') && m === 'GET') return json(200, [batch])
      if (u.endsWith('/roster')) return json(200, [seat('e1', 'Jannatul Ferdous')])
    })
    renderAdd()
    await userEvent.type(await screen.findByLabelText("Student's phone"), '0181920773')
    await userEvent.type(screen.getByLabelText('Student name'), 'jannatul ferdous')
    expect(screen.getByText(/This one has 10/)).toBeInTheDocument()
    expect(screen.getByText(/Jannatul Ferdous is already in this batch/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add student' })).toBeDisabled()
  })

  it('shows the server’s refusal in its own words', async () => {
    api((m, u) => {
      if (u.endsWith('/v1/batches') && m === 'GET') return json(200, [batch])
      if (u.endsWith('/roster')) return json(200, [])
      if (u.endsWith('/enrollments'))
        return error(409, 'CONFLICT', 'enrollment.student_already_in_batch')
    })
    renderAdd()
    await userEvent.type(await screen.findByLabelText("Student's phone"), '01711845220')
    await userEvent.type(screen.getByLabelText('Student name'), 'Rafsan')
    await userEvent.click(screen.getByRole('button', { name: 'Add student' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This student is already in this batch.',
    )
  })
})

describe('emails on the roster and the quick-add [W7 steps 7–8]', () => {
  const props = { batchId: 'b1', batch: mapBatch(batch), reloadBatch: () => undefined }

  it('a declined seat with no phone is named by the guardian email', async () => {
    api((_m, u) => {
      if (u.endsWith('/roster'))
        return json(200, [
          seat('e1', 'Tasnim', {
            guardian_phone: null,
            guardian_email: 'mother@example.com',
            guardian_state: 'declined',
            student_email: null,
            unknown_new_field: 'tolerated',
          }),
        ])
      if (u.endsWith('/fees')) return json(200, noFees)
    })
    renderScreen(<StudentsTab {...props} />)
    expect(
      await screen.findByRole('button', { name: 'Actions for mother@example.com' }),
    ).toBeInTheDocument()
  })

  it('a declined seat with neither phone nor email keeps the plain words', async () => {
    api((_m, u) => {
      if (u.endsWith('/roster'))
        return json(200, [
          seat('e1', 'Tasnim', {
            guardian_phone: null,
            guardian_email: null,
            guardian_state: 'declined',
          }),
        ])
      if (u.endsWith('/fees')) return json(200, noFees)
    })
    renderScreen(<StudentsTab {...props} />)
    expect(
      await screen.findByRole('button', {
        name: 'Actions for Declined seat (no number recorded)',
      }),
    ).toBeInTheDocument()
  })

  it('the quick-add links to the full form, this batch chosen, to record by email', async () => {
    api((m, u) => {
      if (u.endsWith('/v1/batches') && m === 'GET') return json(200, [batch])
      if (u.endsWith('/roster')) return json(200, [])
    })
    renderScreen(
      <Routes>
        <Route path="/batches/:batchId/students/new" element={<AddStudent />} />
      </Routes>,
      '/batches/b1/students/new',
    )
    const link = await screen.findByTestId('add-by-email')
    expect(link).toHaveTextContent('Record by email instead')
    expect(link).toHaveAttribute('href', '/students/new?batch=b1')
  })
})

describe('Students tab', () => {
  const props = { batchId: 'b1', batch: mapBatch(batch), reloadBatch: () => undefined }

  it('says how many accepted, and offers removal only where the server allows it', async () => {
    api((_m, u) => {
      if (u.endsWith('/roster'))
        return json(200, [seat('e1', 'Tasnim'), seat('e2', 'Rafsan', { is_removable: false })])
      if (u.endsWith('/fees')) return json(200, noFees)
    })
    renderScreen(<StudentsTab {...props} />)
    expect(await screen.findByText('1 of 2 accepted.')).toBeInTheDocument()
    // Every row opens the seat. No child's name in the URL [C-35]: it
    // travels as navigation state.
    expect(screen.getByRole('link', { name: /Rafsan/ })).toHaveAttribute('href', '/seats/e2/fees')
    await userEvent.click(screen.getByRole('button', { name: 'Actions for Rafsan' }))
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull()
    // The row and its actions are two controls, never one link twice.
    expect(screen.queryByRole('link', { name: 'Fee history' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Actions for Tasnim' }))
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument()
  })

  it('offers marking inactive when a removal is refused because someone accepted', async () => {
    api((m, u) => {
      if (u.endsWith('/roster')) return json(200, [seat('e1', 'Tasnim')])
      if (u.endsWith('/fees')) return json(200, noFees)
      if (m === 'DELETE') return error(409, 'ENROLLMENT_CLAIMED', 'enrollment.remove.claimed')
      if (m === 'PATCH') return json(200, {})
    })
    renderScreen(<StudentsTab {...props} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Tasnim' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
    const confirm = await screen.findByRole('dialog', { name: 'Remove this place?' })
    // The safe choice has focus; the destructive one names its verb.
    expect(within(confirm).getByRole('button', { name: 'Keep student' })).toHaveFocus()
    await userEvent.click(within(confirm).getByRole('button', { name: 'Remove student' }))
    const refused = await screen.findByRole('dialog', { name: "This place can't be removed" })
    await userEvent.click(within(refused).getByRole('button', { name: 'Mark inactive' }))
    await waitFor(() => expect(calls('PATCH', '/e1/inactive-from')).toHaveLength(1))
    expect(bodyOf(calls('PATCH', '/e1/inactive-from')[0]!)).toEqual({
      inactive_from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    })
  })

  it('does not offer Mark inactive again once the server recorded a date', async () => {
    // A seat nobody accepted stays `dormant` even when marked inactive.
    api((_m, u) => {
      if (u.endsWith('/roster'))
        return json(200, [
          seat('e1', 'Tasnim', {
            status: 'dormant',
            student_state: 'pending',
            inactive_from: '2026-11-05',
          }),
        ])
      if (u.endsWith('/fees')) return json(200, noFees)
    })
    renderScreen(<StudentsTab {...props} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Tasnim' }))
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark inactive' })).toBeNull()
  })

  it('still lists names when fee status failed, and hides the chips', async () => {
    api((_m, u) => {
      if (u.endsWith('/roster')) return json(200, [seat('e1', 'Tasnim')])
      if (u.endsWith('/fees'))
        return json(503, {
          error: { code: 'TRANSIENT', message_key: 'error.unexpected', retryable: true },
        })
    })
    renderScreen(<StudentsTab {...props} />)
    expect(await screen.findByText('Tasnim')).toBeInTheDocument()
    expect(screen.getByText("Fee status couldn't load")).toBeInTheDocument()
  })

  it('empty: offers the first student, from the teacher list first', async () => {
    // Students live apart from any batch [0018], so adding one to a batch
    // opens the picker of existing students, with "New student" inside it.
    api((_m, u) => (u.endsWith('/roster') ? json(200, []) : json(200, noFees)))
    renderScreen(<StudentsTab {...props} />)
    expect(await screen.findByRole('link', { name: 'Add first student' })).toHaveAttribute(
      'href',
      '/batches/b1/students/pick',
    )
  })
})

describe('Notices tab', () => {
  const props = { batchId: 'b1', batch: null, reloadBatch: () => undefined }

  it('posts, edits and takes down a notice', async () => {
    let notices = [
      {
        announcement_id: 'n1',
        body: 'Bring the worksheet',
        created_at: new Date().toISOString(),
        edited: false,
      },
    ]
    api((m, u, body) => {
      if (u.endsWith('/announcements') && m === 'GET') return json(200, notices)
      if (u.endsWith('/announcements') && m === 'POST') {
        notices = [
          {
            announcement_id: 'n2',
            body: (body as { body: string }).body,
            created_at: new Date().toISOString(),
            edited: false,
          },
          ...notices,
        ]
        return json(201, notices[0])
      }
      if (m === 'PUT') return json(200, { ...notices[0], edited: true })
      if (m === 'DELETE') return new Response(null, { status: 204 })
    })
    renderScreen(<NoticesTab {...props} />)
    expect(await screen.findByText('Bring the worksheet')).toBeInTheDocument()

    // The composer comes before the list.
    const composer = screen.getByLabelText('New notice to this batch')
    expect(
      composer.compareDocumentPosition(screen.getByText('Bring the worksheet')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    await userEvent.type(composer, '  Test on Saturday  ')
    await userEvent.click(screen.getByRole('button', { name: 'Send' }))
    // A notice reaches every family: Send asks first, showing the text.
    const ask = await screen.findByRole('dialog', { name: 'Send this notice?' })
    expect(ask).toHaveTextContent('Test on Saturday')
    expect(calls('POST', '/announcements')).toHaveLength(0)
    await userEvent.click(within(ask).getByRole('button', { name: 'Send notice' }))
    await waitFor(() => expect(calls('POST', '/announcements')).toHaveLength(1))
    expect(bodyOf(calls('POST', '/announcements')[0]!)).toEqual({ body: 'Test on Saturday' })
    expect(await screen.findByText('Test on Saturday')).toBeInTheDocument()
    expect(screen.getByLabelText('New notice to this batch')).toHaveValue('')

    const first = screen.getAllByRole('article')[1]!
    await userEvent.click(within(first).getByRole('button', { name: 'Remove' }))
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Take down notice' }),
    )
    await waitFor(() => expect(calls('DELETE', '/v1/announcements/n1')).toHaveLength(1))
  })

  it('keeps the text and says why when a notice could not be sent', async () => {
    api((m, u) => {
      if (u.endsWith('/announcements') && m === 'GET') return json(200, [])
      if (u.endsWith('/announcements') && m === 'POST')
        return json(503, {
          error: { code: 'TRANSIENT', message_key: 'error.unexpected', retryable: true },
        })
    })
    renderScreen(<NoticesTab {...props} />)
    const composer = await screen.findByLabelText('New notice to this batch')
    await userEvent.type(composer, 'Test on Saturday')
    await userEvent.click(screen.getByRole('button', { name: 'Send' }))
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Send notice' }),
    )
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Notice not sent.')
    expect(composer).toHaveValue('Test on Saturday')
    expect(composer).toHaveAttribute('aria-invalid', 'true')
  })

  it('asks before throwing away an edited notice', async () => {
    api(() =>
      json(200, [
        {
          announcement_id: 'n1',
          body: 'Bring the worksheet',
          created_at: new Date().toISOString(),
          edited: false,
        },
      ]),
    )
    renderScreen(<NoticesTab {...props} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    const sheet = await screen.findByRole('dialog', { name: 'Edit notice' })
    await userEvent.type(within(sheet).getByLabelText('Notice'), ' and pens')
    await userEvent.keyboard('{Escape}')
    expect(
      await screen.findByRole('dialog', { name: 'Discard what you typed?' }),
    ).toBeInTheDocument()
  })

  it('empty: says what a notice is for', async () => {
    api(() => json(200, []))
    renderScreen(<NoticesTab {...props} />)
    expect(await screen.findByText('No notices yet')).toBeInTheDocument()
  })
})

describe('Fees tab', () => {
  const props = { batchId: 'b1', batch: mapBatch(batch), reloadBatch: () => undefined }

  it('shows the server’s month, each seat opening the seat, and the extra fees', async () => {
    api((_m, u) => {
      if (u.endsWith('/b1/fees'))
        return json(200, {
          charged: '2400.00',
          collected: '1200.00',
          counts: { checking: 1, owed: 1, paid: 1 },
          period: '2026-11',
          seats: [
            {
              enrollment_id: 'e1',
              display_name: 'Tasnim',
              outstanding: '0.00',
              current_status: 'paid',
            },
            {
              enrollment_id: 'e2',
              display_name: 'Rafsan',
              outstanding: '1200.00',
              verifying: '1200.00',
              current_status: 'unpaid',
            },
          ],
        })
      if (u.endsWith('/extra-fees'))
        return json(200, {
          fees: [
            {
              extra_fee_id: 'x1',
              purpose: 'exam',
              label: 'Model test fee',
              exam_title: null,
              amount: '500.00',
              due_on: '2026-12-05',
              student_count: 2,
              paid_count: 1,
              owing_count: 1,
              charged_total: '1000.00',
              collected_total: '500.00',
              owed_total: '500.00',
            },
          ],
        })
    })
    renderScreen(<FeesTab {...props} />)
    expect(await screen.findByRole('heading', { name: 'Nov 2026' })).toBeInTheDocument()
    expect(screen.getByText('৳1,200')).toBeInTheDocument()
    expect(screen.getByText('of ৳2,400 charged')).toBeInTheDocument()
    expect(screen.getByText('1 to verify')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Rafsan/ })).toHaveAttribute('href', '/seats/e2/fees')
    expect(screen.getByRole('link', { name: /Open Nov 2026/ })).toHaveAttribute(
      'href',
      '/batches/b1/month/2026-11',
    )
    expect(await screen.findByRole('link', { name: /Model test fee/ })).toHaveAttribute(
      'href',
      '/extra-fees/x1',
    )
    expect(screen.getByRole('link', { name: 'Raise fee' })).toHaveAttribute(
      'href',
      '/batches/b1/fees/new',
    )
  })
})

describe('Dues reminders', () => {
  const dues = {
    summary: {
      count: 2,
      remindable: 1,
      total: '9600.00',
      late_total: '6000.00',
      groups: [{ bucket: 'over_30', count: 2, share: 100, total: '9600.00' }],
    },
    rows: [
      {
        enrollment_id: 'e1',
        display_name: 'A',
        batch_id: 'b1',
        batch_name: 'B',
        bucket: 'over_30',
        days_late: 68,
        outstanding: '6000.00',
        remindable: true,
        last_reminded_at: null,
      },
      {
        enrollment_id: 'e2',
        display_name: 'C',
        batch_id: 'b1',
        batch_name: 'B',
        bucket: 'over_30',
        days_late: 40,
        outstanding: '3600.00',
        remindable: false,
        last_reminded_at: new Date().toISOString(),
      },
    ],
  }

  it('reminds the seats the server marked, whatever the filter shows', async () => {
    api((m, u) => {
      if (u.endsWith('/v1/me/dues')) return json(200, dues)
      if (u.endsWith('/v1/reminders') && m === 'POST') return json(200, { sent: 1, skipped: 0 })
    })
    renderScreen(<Dues />)
    await userEvent.click(await screen.findByRole('button', { name: 'Not reminded' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remind 1 late students' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remind 1 students?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send reminders' }))
    expect(await screen.findByText('Reminded 1 students')).toBeInTheDocument()
    expect(bodyOf(calls('POST', '/v1/reminders')[0]!)).toEqual({ enrollment_ids: ['e1'] })
  })

  it('holds the reminder back offline', async () => {
    api((_m, u) => (u.endsWith('/v1/me/dues') ? json(200, dues) : undefined))
    renderScreen(<Dues />)
    const button = await screen.findByRole('button', { name: 'Remind 1 late students' })
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    fetchMock.mockRejectedValue(new TypeError('offline'))
    await act(async () => {
      window.dispatchEvent(new Event('offline'))
    })
    await waitFor(() => expect(button).toBeDisabled())
    expect(screen.getByText('Reminders need a connection.')).toBeInTheDocument()
  })

  it('offers no reminder when the server marks nobody remindable', async () => {
    api(() => json(200, { ...dues, summary: { ...dues.summary, remindable: 0 } }))
    renderScreen(<Dues />)
    await screen.findByText('Owed to you')
    expect(screen.queryByRole('button', { name: /Remind/ })).toBeNull()
  })
})
