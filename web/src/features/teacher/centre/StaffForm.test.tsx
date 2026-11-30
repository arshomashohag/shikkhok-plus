/**
 * Staff as screens: the list links to Members for app access and offers no
 * second way to invite a teacher; the add form is a screen of short
 * sections with the address closed, errors linked to their fields, and a
 * Back that asks before throwing typed input away; editing names what a
 * change does, and marking someone as left says what ends.
 */
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { json, renderScreen } from '../../../test/render'
import { Staff } from './Staff'
import { EditStaff, NewStaff } from './StaffForm'

const fetchMock = vi.fn()
beforeEach(() => vi.stubGlobal('fetch', fetchMock))
afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

const row = (over: Record<string, unknown> = {}) => ({
  staff_id: 's1',
  kind: 'teacher',
  display_name: 'Nusrat',
  phone: '01712430918',
  email: null,
  role_label: null,
  staff_house: null,
  staff_road: null,
  staff_city: null,
  staff_postcode: null,
  pay_basis: 'per_class',
  pay_rate: '600.00',
  joined_on: '2026-02-03',
  left_on: null,
  status: 'active',
  access: 'active',
  ...over,
})

function app(path: string) {
  return renderScreen(
    <Routes>
      <Route path="/centre-staff" element={<Staff />} />
      <Route path="/centre-staff/new" element={<NewStaff />} />
      <Route path="/centre-staff/:staffId" element={<EditStaff />} />
      <Route path="/centre-members" element={<p>Members screen</p>} />
    </Routes>,
    path,
  )
}

const posts = () =>
  fetchMock.mock.calls.filter(([, i]) => ['POST', 'PATCH'].includes((i as RequestInit).method!))

describe('Staff list', () => {
  it('filters by kind and status, links app access to Members, and has one Add', async () => {
    fetchMock.mockResolvedValue(
      json(200, [
        row(),
        row({ staff_id: 's2', kind: 'other', display_name: 'Abdul', role_label: 'Office' }),
        row({ staff_id: 's3', display_name: 'Rafiq', status: 'left', left_on: '2026-09-30' }),
      ]),
    )
    app('/centre-staff')
    expect(await screen.findByRole('button', { name: 'All · 3' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('link', { name: 'Members' })).toHaveAttribute('href', '/centre-members')
    expect(screen.queryByRole('button', { name: /Invite a teacher/ })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Left · 1' }))
    expect(screen.getByText('Rafiq')).toBeInTheDocument()
    expect(screen.queryByText('Nusrat')).toBeNull()
    expect(screen.getByText(/^Left on 30 Sept? 2026$/)).toHaveClass('chip')
  })
})

describe('Add staff', () => {
  it('starts with the address closed and opens it on request', async () => {
    app('/centre-staff/new')
    expect(await screen.findByRole('heading', { name: 'Add staff', level: 1 })).toBeInTheDocument()
    expect(screen.queryByLabelText('Email (optional)')).toBeNull()
    const more = screen.getByRole('button', { name: 'Add email and address' })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(more)
    expect(screen.getByLabelText('Email (optional)')).toBeInTheDocument()
  })

  it('links each error to its field and sends nothing', async () => {
    app('/centre-staff/new')
    await userEvent.click(await screen.findByRole('button', { name: 'Save staff record' }))
    const name = screen.getByLabelText('Name')
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(name).toHaveAccessibleDescription('Enter a name.')
    expect(posts()).toHaveLength(0)
  })

  it('asks before Back throws typed input away', async () => {
    app('/centre-staff/new')
    await userEvent.type(await screen.findByLabelText('Name'), 'Kamal')
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    const dialog = screen.getByRole('dialog', { name: 'Discard this new staff record?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }))
    expect(screen.getByLabelText('Name')).toHaveValue('Kamal')
  })

  it('saves other staff and returns to the list with a sentence naming them', async () => {
    fetchMock.mockImplementation((_u: string, init: RequestInit = {}) =>
      Promise.resolve(init.method === 'POST' ? json(201, row({ kind: 'other' })) : json(200, [])),
    )
    app('/centre-staff/new')
    await userEvent.type(await screen.findByLabelText('Name'), 'Kamal')
    await userEvent.type(screen.getByLabelText('Amount a month'), '6000')
    await userEvent.click(screen.getByRole('button', { name: 'Save staff record' }))
    await waitFor(() => expect(posts()).toHaveLength(1))
    expect(await screen.findByText('Kamal added to staff.')).toBeInTheDocument()
  })
})

describe('Edit staff', () => {
  it('says when a new pay amount applies, and what marking as left ends', async () => {
    fetchMock.mockResolvedValue(json(200, [row()]))
    app('/centre-staff/s1')
    expect(
      await screen.findByText(/A new pay amount applies from the next payroll you draw/),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Mark as left…' }))
    const dialog = screen.getByRole('dialog', { name: 'Mark Nusrat as left?' })
    expect(dialog).toHaveTextContent('Their app access ends at once.')
    expect(dialog).toHaveTextContent('Past salaries stay on record.')
    expect(posts()).toHaveLength(0)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep' }))
    expect(posts()).toHaveLength(0)
  })
})
