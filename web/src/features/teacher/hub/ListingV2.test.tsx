/**
 * The listing editor as redesigned: inboxes first, Publish disabled with
 * the reason beside it, Unpublish asks first in the server's status words,
 * Back with unsaved changes asks first, the publish sheet quotes the
 * owner's own values and what is never shown, and a rejected photo says
 * why.
 */
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { json, renderScreen } from '../../../test/render'
import { HubListing } from './Listing'

const fetchMock = vi.fn()
beforeEach(() => vi.stubGlobal('fetch', fetchMock))
afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

const checklist = (done: boolean) =>
  ['public_name', 'slug', 'area', 'headline', 'bio', 'contact_or_none'].map((key) => ({
    key,
    done: key === 'contact_or_none' || key === 'public_name' ? true : done,
  }))

const listing = (over: Record<string, unknown> = {}) => ({
  status: 'draft',
  slug: 'udoy',
  public_name: 'Udoy Coaching',
  public_name_latin: null,
  headline_en: 'Maths and science',
  headline_bn: null,
  bio_en: 'Ten years of teaching.',
  bio_bn: null,
  qualifications: null,
  teaching_mode: ['in_person'],
  district_code: null,
  upazila_code: null,
  street_address: 'House 12, Road 7',
  public_contact_phone: '01711204587',
  consent_version: null,
  published_at: null,
  checklist: checklist(true),
  publishable: true,
  runs_classes: false,
  consent_version_current: '2026-11-14',
  is_centre: true,
  accepts_enquiries: false,
  enquiries_offered: false,
  ...over,
})

const photo = (over: Record<string, unknown> = {}) => ({
  id: 'p1',
  batch_id: null,
  alt_en: 'Students in class',
  alt_bn: 'ক্লাসে শিক্ষার্থী',
  height: null,
  width: null,
  position: 1,
  rejection_code: 'identifiable_child',
  status: 'rejected',
  thumb_url: null,
  ...over,
})

function serve(
  body: unknown,
  extra: (url: string, init: RequestInit) => Response | undefined = () => undefined,
) {
  fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
    const made = extra(url, init)
    if (made) return made
    const path = url.split('?')[0]!
    if (path.endsWith('/v1/hub/listing') && (init.method ?? 'GET') === 'GET') return json(200, body)
    if (path.endsWith('/v1/hub/areas')) return json(200, [])
    if (path.endsWith('/v1/hub/media')) return json(200, [])
    return json(404, {
      error: { code: 'NOT_FOUND', message_key: 'error.unexpected', retryable: false },
    })
  })
}

const sent = (method: string, end: string) =>
  fetchMock.mock.calls.filter(
    ([u, i]) => ((i as RequestInit)?.method ?? 'GET') === method && String(u).endsWith(end),
  )

describe('Listing editor, redesign v2', () => {
  it('puts the join requests inbox, with its count of new ones, before the editor', async () => {
    serve(listing(), (url) =>
      url.endsWith('/v1/hub/enquiries')
        ? json(200, [
            { id: 'e1', status: 'open' },
            { id: 'e2', status: 'closed' },
          ])
        : undefined,
    )
    renderScreen(<HubListing />)
    const inbox = await screen.findByRole('link', { name: /Join requests/ })
    expect(inbox).toHaveTextContent('1 new')
    const name = screen.getByLabelText('Public name')
    expect(inbox.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('disables Publish with the reason beside it', async () => {
    serve(listing({ publishable: false, checklist: checklist(false) }))
    renderScreen(<HubListing />)
    const publish = await screen.findByRole('button', { name: 'Publish' })
    expect(publish).toBeDisabled()
    expect(publish).toHaveAccessibleDescription(/4 left/)
  })

  it('asks before unpublishing, and keeps it public when told to', async () => {
    serve(listing({ status: 'published' }))
    renderScreen(<HubListing />)
    await userEvent.click(await screen.findByRole('button', { name: 'Unpublish' }))
    const dialog = screen.getByRole('dialog', { name: 'Unpublish your listing?' })
    expect(dialog).toHaveTextContent('its link stops opening')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep it public' }))
    expect(sent('POST', '/unpublish')).toHaveLength(0)
  })

  it('unpublishes once confirmed and shows the server’s new status', async () => {
    serve(listing({ status: 'published' }), (url, init) =>
      init.method === 'POST' && url.endsWith('/v1/hub/listing/unpublish')
        ? json(200, listing({ status: 'hidden' }))
        : undefined,
    )
    renderScreen(<HubListing />)
    await userEvent.click(await screen.findByRole('button', { name: 'Unpublish' }))
    await userEvent.click(screen.getByRole('button', { name: 'Unpublish listing' }))
    await waitFor(() => expect(sent('POST', '/unpublish')).toHaveLength(1))
    expect(await screen.findByText('Hidden')).toHaveClass('chip')
    expect(screen.getByRole('button', { name: 'Publish again' })).toBeInTheDocument()
  })

  it('asks before Back throws away unsaved changes', async () => {
    serve(listing())
    renderScreen(<HubListing />)
    await userEvent.type(await screen.findByLabelText('Public name'), ' Centre')
    expect(screen.getByText(/1 unsaved/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    const dialog = screen.getByRole('dialog', { name: 'Discard your changes?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }))
    expect(screen.getByLabelText('Public name')).toHaveValue('Udoy Coaching Centre')
  })

  it('the publish sheet quotes what the public will read and what is never shown', async () => {
    serve(listing(), (url) =>
      url.endsWith('/v1/hub/batch-listings')
        ? json(200, [
            { batch_id: 'b1', status: 'published', teacher_names: ['Nusrat', 'Centre faculty'] },
          ])
        : undefined,
    )
    renderScreen(<HubListing />)
    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }))
    const dialog = await screen.findByRole('dialog', { name: 'Publish your listing' })
    expect(await within(dialog).findByText('Nusrat')).toBeInTheDocument()
    expect(dialog).toHaveTextContent('House 12, Road 7')
    expect(dialog).toHaveTextContent('01711-204587')
    expect(dialog).toHaveTextContent('Your published batches (1)')
    expect(dialog).toHaveTextContent('no names, photos, marks, attendance or dues')
    expect(
      within(dialog).getByRole('button', { name: 'Publish listing' }),
    ).toHaveAccessibleDescription('Tick the box above to publish.')
  })

  it('a photo that was not approved says why', async () => {
    serve(listing(), (url) =>
      url.split('?')[0]!.endsWith('/v1/hub/media') ? json(200, [photo()]) : undefined,
    )
    renderScreen(<HubListing />)
    expect(
      await screen.findByText(/Reason: it shows a child who can be recognised/),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ask about this' })).toBeInTheDocument()
  })
})
