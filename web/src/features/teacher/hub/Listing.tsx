/**
 * The owner's public listing: the page parents find on ShikkhokPlus.
 *
 * Read top to bottom as the owner works: the inboxes that need an answer
 * (join requests, reviews) first, then where the page stands in the
 * server's words (Draft, Published, Hidden, Suspended) with Publish or
 * Unpublish, then progress as section rows and the server's checklist,
 * then the editor itself in short sections (About, Location, Contact)
 * with a save bar that says how many changes are unsaved.
 *
 * The screen renders the server's decisions. The checklist and the
 * `publishable` flag arrive computed and are all that enable Publish;
 * when Publish is disabled the reason is shown beside it. The client
 * never decides completeness. A suspended listing is read-only, with the
 * reason it cannot be changed and how to appeal. A failed save keeps
 * everything typed and offers Retry, since there is no offline write
 * queue [TC-8]. Back with unsaved changes asks first. Unpublishing asks
 * first and says what the public stops seeing.
 *
 * Join requests [H5]: "Receive join requests" is offered only while the
 * server says `enquiries_offered`, and saves on its own, apart from the
 * form, so nothing typed is lost or sent with it. The inbox row is drawn
 * only once the inbox read succeeds.
 */
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import {
  checkHubSlug,
  listHubAreas,
  publishHubListing,
  readHubListing,
  saveHubListing,
  unpublishHubListing,
  type Schemas,
} from '../../../api/endpoints'
import { ApiError } from '../../../api/errors'
import { publicPageUrl } from '../../../core/site'
import { useResource } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import { ErrorCard, Loading, Section, Snackbar, StaleBanner, TopBar } from '../../../ui/components'
import { ChevronIcon, WarningIcon } from '../../../ui/icons'
import { helpPaths } from '../../help/paths'
import { paths } from '../paths'
import { ConfirmStep, GuardedTopBar, useLeaveWarning } from '../centre/centreUi'
import {
  divisionOf,
  draftOf,
  TEACHING_MODES,
  updateBody,
  type Draft,
  type Listing as ListingModel,
} from './hub.mappers'
import {
  Checklist,
  failureText,
  FailureBanner,
  HubInboxes,
  OwnerPageViews,
  StatusChip,
} from './hubUi'
import { Photos } from './Photos'
import { PublishSheet } from './PublishSheet'

type Area = Schemas['AreaOption']

function AreaSelect({
  id,
  label,
  value,
  options,
  disabled,
  onChange,
  blank,
}: {
  id: string
  label: string
  value: string
  options: Area[]
  disabled: boolean
  onChange: (code: string) => void
  /** What the empty choice says; "Choose…" unless given. */
  blank?: string
}) {
  const { t, lang } = useT()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">{blank ?? t('web_hub_area_choose')}</option>
        {options.map((a) => (
          <option key={a.code} value={a.code}>
            {lang === 'bn' ? a.name_bn : a.name_en}
          </option>
        ))}
      </select>
    </div>
  )
}

/** A city corporation: the one area whose children are offered as a third, optional level. */
const CITY = 'city_corporation'

/** The city corporation whose thanas are offered, with those thanas. */
interface City {
  code: string
  thanas: Area[]
}

/**
 * Division → district → upazila or city corporation → optional thana, each
 * level read from the server's area list. A thana is stored in place of
 * its city corporation; leaving it blank stores the city corporation.
 */
function AreaPickers({
  draft,
  readOnly,
  set,
}: {
  draft: Draft
  readOnly: boolean
  set: (patch: Partial<Draft>) => void
}) {
  const { t } = useT()
  const [divisions, setDivisions] = useState<Area[]>([])
  const [division, setDivision] = useState<string | null>(null)
  const [districts, setDistricts] = useState<Area[]>([])
  const [upazilas, setUpazilas] = useState<Area[]>([])
  const [city, setCity] = useState<City | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  /** Load one level; a failure is shown with Retry, never as an empty list. */
  function load(parent: string | undefined, into: (a: Area[]) => void, signal: AbortSignal) {
    listHubAreas(parent, signal)
      .then((a) => {
        setFailed(false)
        into(a)
      })
      .catch((e: unknown) => {
        if (!(e instanceof DOMException && e.name === 'AbortError')) setFailed(true)
      })
  }

  useEffect(() => {
    const ctl = new AbortController()
    load(undefined, setDivisions, ctl.signal)
    return () => ctl.abort()
  }, [attempt])

  // Until the person picks one, the division is the one the saved district sits in.
  const chosen =
    division ??
    divisionOf(
      draft.districtCode,
      divisions.map((d) => d.code),
    )

  useEffect(() => {
    if (!chosen) {
      setDistricts([])
      return
    }
    const ctl = new AbortController()
    load(chosen, setDistricts, ctl.signal)
    return () => ctl.abort()
  }, [chosen, attempt])

  useEffect(() => {
    if (!draft.districtCode) {
      setUpazilas([])
      return
    }
    const ctl = new AbortController()
    load(draft.districtCode, setUpazilas, ctl.signal)
    return () => ctl.abort()
  }, [draft.districtCode, attempt])

  // Whether the stored code is already explained by the city shown.
  const settled =
    city !== null &&
    (city.code === draft.upazilaCode || city.thanas.some((a) => a.code === draft.upazilaCode))

  useEffect(() => {
    const code = draft.upazilaCode
    if (settled) return
    const direct = upazilas.find((a) => a.code === code)
    if (!code || (direct && direct.kind !== CITY)) {
      setCity(null)
      return
    }
    // A city corporation chosen directly, or a saved thana: read the thanas
    // of the district's city corporations until one holds the code.
    const cities = direct ? [direct] : upazilas.filter((a) => a.kind === CITY)
    if (cities.length === 0) return
    const ctl = new AbortController()
    Promise.all(cities.map((c) => listHubAreas(c.code, ctl.signal)))
      .then((lists) => {
        setFailed(false)
        const i = direct ? 0 : lists.findIndex((l) => l.some((a) => a.code === code))
        const hit = cities[i]
        const thanas = lists[i]
        setCity(hit && thanas ? { code: hit.code, thanas } : null)
      })
      .catch((e: unknown) => {
        if (!(e instanceof DOMException && e.name === 'AbortError')) setFailed(true)
      })
    return () => ctl.abort()
  }, [draft.upazilaCode, upazilas, settled, attempt])

  return (
    <>
      {failed ? (
        <FailureBanner text={t('web_hub_areas_failed')} onRetry={() => setAttempt((n) => n + 1)} />
      ) : null}
      <AreaSelect
        id="hub-division"
        label={t('web_hub_field_division')}
        value={chosen}
        options={divisions}
        disabled={readOnly}
        onChange={(code) => {
          setDivision(code)
          set({ districtCode: '', upazilaCode: '' })
        }}
      />
      <AreaSelect
        id="hub-district"
        label={t('web_hub_field_district')}
        value={draft.districtCode}
        options={districts}
        disabled={readOnly || !chosen}
        onChange={(code) => set({ districtCode: code, upazilaCode: '' })}
      />
      <AreaSelect
        id="hub-upazila"
        label={t('web_hub_field_upazila')}
        value={city ? city.code : draft.upazilaCode}
        options={upazilas}
        disabled={readOnly || !draft.districtCode}
        onChange={(code) => set({ upazilaCode: code })}
      />
      {city ? (
        <AreaSelect
          id="hub-thana"
          label={t('web_hub_field_thana')}
          value={draft.upazilaCode === city.code ? '' : draft.upazilaCode}
          options={city.thanas}
          disabled={readOnly}
          blank={t('web_hub_thana_whole_city')}
          onChange={(code) => set({ upazilaCode: code || city.code })}
        />
      ) : null}
    </>
  )
}

function Field({
  id,
  label,
  value,
  onChange,
  disabled,
  help,
  multiline,
  maxLength,
  type,
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  disabled: boolean
  help?: string
  multiline?: boolean
  maxLength?: number
  type?: string
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {multiline ? (
        <textarea
          id={id}
          value={value}
          maxLength={maxLength}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          id={id}
          type={type}
          value={value}
          maxLength={maxLength}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {help ? <span className="help">{help}</span> : null}
    </div>
  )
}

/**
 * Where the owner teaches [0051], for the distance and the map on the
 * public hub. Typed or pasted as `latitude, longitude`, or read once from
 * this device when the owner asks; the server keeps only the ~500 m square
 * around it, and the field then shows that square's centre. Optional, and
 * clearing it removes the place.
 */
function PlaceField({
  value,
  disabled,
  onChange,
}: {
  value: string
  disabled: boolean
  onChange: (v: string) => void
}) {
  const { t } = useT()
  const [locating, setLocating] = useState(false)
  const [failed, setFailed] = useState(false)
  const geo = typeof navigator !== 'undefined' ? navigator.geolocation : undefined

  function locate() {
    if (!geo) return
    setLocating(true)
    setFailed(false)
    geo.getCurrentPosition(
      (position) => {
        setLocating(false)
        // Six decimals at most; the server snaps it to its grid cell anyway.
        onChange(`${position.coords.latitude.toFixed(6)},${position.coords.longitude.toFixed(6)}`)
      },
      () => {
        setLocating(false)
        setFailed(true)
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 },
    )
  }

  return (
    <div className="field">
      <label htmlFor="hub-place">{t('web_hub_field_place')}</label>
      <input
        id="hub-place"
        value={value}
        maxLength={40}
        inputMode="decimal"
        placeholder="23.746, 90.374"
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
      <span className="help">{t('web_hub_place_help')}</span>
      <div className="button-row">
        {geo ? (
          <button
            type="button"
            className="btn btn-text btn-small"
            disabled={disabled || locating}
            onClick={locate}
          >
            {t('web_hub_place_locate')}
          </button>
        ) : null}
        {value ? (
          <button
            type="button"
            className="btn btn-text btn-small"
            disabled={disabled}
            onClick={() => onChange('')}
          >
            {t('web_hub_place_clear')}
          </button>
        ) : null}
      </div>
      {failed ? (
        <span className="field-error" role="alert">
          {t('web_hub_place_locate_failed')}
        </span>
      ) : null}
    </div>
  )
}

/**
 * Whether the owner receives join requests, saved the moment it changes;
 * drawn only while the server offers it. A failure leaves the switch at
 * what the server holds and offers Retry.
 */
function EnquiriesSwitch({
  listing,
  readOnly,
  onSaved,
}: {
  listing: ListingModel
  readOnly: boolean
  onSaved: (next: ListingModel) => void
}) {
  const { t, message } = useT()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<{ text: string; wanted: boolean } | null>(null)
  if (!listing.enquiries_offered) return null

  async function write(next: boolean) {
    setBusy(true)
    setFailure(null)
    try {
      onSaved(await saveHubListing({ accepts_enquiries: next }))
    } catch (e) {
      setFailure({
        text: `${t('hub_enquiry_switch_failed')} ${failureText(e, t, message)}`,
        wanted: next,
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card" style={{ marginTop: 16 }}>
      <label className="choice" htmlFor="hub-enquiries">
        <input
          id="hub-enquiries"
          type="checkbox"
          role="switch"
          checked={listing.accepts_enquiries}
          disabled={readOnly}
          aria-disabled={busy || undefined}
          aria-busy={busy || undefined}
          aria-labelledby="hub-enquiries-label"
          aria-describedby="hub-enquiries-help"
          onChange={() => {
            if (!busy) void write(!listing.accepts_enquiries)
          }}
        />
        <span>
          <strong id="hub-enquiries-label">{t('hub_enquiry_switch')}</strong>
          <span id="hub-enquiries-help" className="help">
            {t('hub_enquiry_switch_help')}
          </span>
        </span>
      </label>
      {failure ? (
        <FailureBanner text={failure.text} onRetry={() => void write(failure.wanted)} />
      ) : null}
    </section>
  )
}

/** Where the page stands, in the server's status, with what the owner can do next. */
function StatusCard({
  saved,
  publicUrl,
  publish,
}: {
  saved: ListingModel
  publicUrl: string | null
  publish: React.ReactNode
}) {
  const { t, lang } = useT()
  const status = saved.status
  return (
    <section className="card hub-status" aria-labelledby="hub-status-title">
      <div className="hub-status-head">
        <h2 id="hub-status-title" className="title grow">
          {t(`web_hub_state_${status}_title`)}
        </h2>
        <StatusChip status={status} />
      </div>
      <p className="meta">{t(`web_hub_state_${status}_body`)}</p>
      {publicUrl ? <p className="hub-url mono">{publicUrl.replace(/^https?:\/\//, '')}</p> : null}
      {saved.runs_classes ? (
        <p>
          <span className="chip chip-paid">{t('web_hub_badge_runs_classes')}</span>
        </p>
      ) : null}
      {publish}
      {/* Both open a tab of their own, so nothing typed here is lost. */}
      <div className="button-row">
        <Link
          className="btn btn-text"
          to={paths.hubPreview(lang)}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('hub_preview_as_public')}
        </Link>
        {publicUrl ? (
          <a className="btn btn-text" href={publicUrl} target="_blank" rel="noopener noreferrer">
            {t('hub_view_public_page')}
          </a>
        ) : null}
      </div>
    </section>
  )
}

/** Progress as section rows: each part of the page, and what it holds now. */
function SectionRows({ saved, draft }: { saved: ListingModel; draft: Draft }) {
  const { t } = useT()
  const done = saved.checklist.filter((i) => i.done).length
  const rows: { href?: string; to?: string; title: string; meta: string }[] = [
    {
      href: '#hub-about',
      title: t('web_hub_section_about'),
      meta: draft.headlineEn || draft.headlineBn || t('web_hub_row_not_written'),
    },
    {
      href: '#hub-location',
      title: t('web_hub_section_location'),
      meta: draft.districtCode ? t('web_hub_row_area_chosen') : t('web_hub_row_area_missing'),
    },
    {
      href: '#hub-contact',
      title: t('web_hub_section_contact'),
      meta: draft.phone ? draft.phone : t('web_hub_row_no_phone'),
    },
    { href: '#hub-photos', title: t('web_hub_photos_title'), meta: t('web_hub_row_photos') },
    {
      to: paths.hubBatches(),
      title: t('web_hub_row_batches'),
      meta: t('web_hub_row_batches_meta'),
    },
  ]
  return (
    <Section
      title={t('web_hub_checklist_title')}
      aside={<span className="meta">{t('web_hub_progress', done, saved.checklist.length)}</span>}
    >
      <div
        className="progress-bar hub-progress"
        role="img"
        aria-label={t('web_hub_progress', done, saved.checklist.length)}
      >
        <span style={{ flex: done, background: 'var(--primary)' }} />
        <span style={{ flex: saved.checklist.length - done }} />
      </div>
      <div className="card flush">
        <Checklist items={saved.checklist} />
      </div>
      <nav aria-label={t('web_hub_sections')}>
        <ul className="card flush list hub-rows">
          {rows.map((r) => (
            <li key={r.title}>
              {r.to ? (
                <Link className="row" to={r.to}>
                  <span className="grow">
                    <span className="title">{r.title}</span>
                    <span className="meta hub-block">{r.meta}</span>
                  </span>
                  <ChevronIcon />
                </Link>
              ) : (
                <a className="row" href={r.href}>
                  <span className="grow">
                    <span className="title">{r.title}</span>
                    <span className="meta hub-block">{r.meta}</span>
                  </span>
                  <ChevronIcon />
                </a>
              )}
            </li>
          ))}
        </ul>
      </nav>
    </Section>
  )
}

function Editor({
  listing,
  onChanged,
  banner,
}: {
  listing: ListingModel
  onChanged: () => void
  /** Shown under the top bar: a re-read that failed, for one. */
  banner?: React.ReactNode
}) {
  const { t, message, lang } = useT()
  const navigate = useNavigate()
  // What the server holds now; replaced by each save's answer.
  const [saved, setSaved] = useState(listing)
  const [draft, setDraft] = useState<Draft>(() => draftOf(listing))
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [slugNote, setSlugNote] = useState<'available' | 'taken' | null>(null)
  const [publishing, setPublishing] = useState(false)
  const [asking, setAsking] = useState<'leave' | 'discard' | 'unpublish' | null>(null)
  const [stepFailure, setStepFailure] = useState<string | null>(null)
  const [snack, setSnack] = useState<string | null>(null)

  const suspended = saved.status === 'suspended'
  const body = updateBody(draft, saved)
  const dirty = body !== null
  const changes = body ? Object.keys(body).length : 0
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }))
  useLeaveWarning(dirty)

  async function save() {
    if (!body) return
    setBusy(true)
    setFailure(null)
    try {
      const next = await saveHubListing(body)
      setSaved(next)
      setDraft(draftOf(next))
      setSnack(next.status === 'published' ? t('web_hub_saved_live') : t('web_hub_saved_draft'))
      onChanged()
    } catch (e) {
      // The draft stays exactly as typed; Retry sends the same changes.
      setFailure(`${t('web_hub_save_failed')} ${failureText(e, t, message)}`)
    } finally {
      setBusy(false)
    }
  }

  /** Checked when the person leaves the field, and only for a changed address. */
  async function checkSlug() {
    const slug = draft.slug.trim()
    if (!slug || slug === (saved.slug ?? '')) return
    setSlugNote(null)
    try {
      const r = await checkHubSlug(slug)
      setSlugNote(r.available ? 'available' : 'taken')
    } catch (e) {
      setFailure(failureText(e, t, message))
    }
  }

  async function publish(version: string) {
    let next: ListingModel
    try {
      next = await publishHubListing(version)
    } catch (e) {
      // The terms changed since this page loaded. Read the listing again
      // for the current version, leaving anything typed as it is, and let
      // the sheet ask for agreement to the new terms.
      if (e instanceof ApiError && e.messageKey === 'hub.consent_outdated') {
        const fresh = await readHubListing().catch(() => null)
        if (fresh) setSaved(fresh)
      }
      throw e
    }
    setSaved(next)
    setDraft(draftOf(next))
    setPublishing(false)
    setSnack(t('web_hub_published_snack'))
    onChanged()
  }

  async function unpublish() {
    setBusy(true)
    setStepFailure(null)
    try {
      const next = await unpublishHubListing()
      setSaved(next)
      setDraft(draftOf(next))
      setAsking(null)
      setSnack(t('web_hub_unpublished'))
      onChanged()
    } catch (e) {
      setStepFailure(failureText(e, t, message))
    } finally {
      setBusy(false)
    }
  }

  const missing = saved.checklist.filter((i) => !i.done).length
  const canPublish = saved.publishable && !dirty && !suspended && saved.status !== 'published'
  const blocked = canPublish
    ? null
    : dirty
      ? t('web_hub_save_first')
      : !saved.publishable
        ? t('web_hub_publish_blocked', missing)
        : null
  // The server's status decides; the site's address is the build's.
  const publicUrl =
    saved.status === 'published' && saved.slug ? publicPageUrl(lang, saved.slug) : null

  const publishAction = suspended ? null : saved.status === 'published' ? (
    <div className="button-row">
      <button
        type="button"
        className="btn btn-outline"
        disabled={busy || dirty}
        aria-describedby={dirty ? 'hub-publish-reason' : undefined}
        onClick={() => setAsking('unpublish')}
      >
        {t('web_hub_unpublish')}
      </button>
      {dirty ? (
        <p id="hub-publish-reason" className="meta">
          {t('web_hub_save_first')}
        </p>
      ) : null}
    </div>
  ) : (
    <div className="hub-publish">
      <button
        type="button"
        className="btn btn-primary"
        disabled={!canPublish || busy}
        aria-describedby={blocked ? 'hub-publish-reason' : undefined}
        onClick={() => setPublishing(true)}
      >
        {t(saved.status === 'hidden' ? 'web_hub_publish_again' : 'web_hub_publish')}
      </button>
      {blocked ? (
        <p id="hub-publish-reason" className="meta">
          {blocked}
        </p>
      ) : null}
    </div>
  )

  return (
    <>
      <GuardedTopBar
        title={t('web_hub_title')}
        onBack={() => (dirty ? setAsking('leave') : navigate('/more'))}
      />
      {banner}
      <HubInboxes />

      {suspended ? (
        <div className="banner error" role="alert">
          <WarningIcon />
          <div>
            <strong>{t('web_hub_suspended_title')}</strong>
            <br />
            {t('web_hub_suspended_body')}{' '}
            <Link to={helpPaths.ask()}>{t('web_hub_suspended_appeal')}</Link>
          </div>
        </div>
      ) : null}

      <StatusCard saved={saved} publicUrl={publicUrl} publish={publishAction} />
      {saved.status === 'published' ? <OwnerPageViews /> : null}
      <SectionRows saved={saved} draft={draft} />

      <form
        className="hub-form"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <fieldset disabled={suspended} className="hub-fieldset">
          <section className="card hub-section" id="hub-about" aria-labelledby="hub-about-h">
            <h2 id="hub-about-h">{t('web_hub_section_about')}</h2>
            <Field
              id="hub-name"
              label={t('web_hub_field_public_name')}
              value={draft.publicName}
              maxLength={120}
              disabled={suspended}
              onChange={(v) => set({ publicName: v })}
            />
            <Field
              id="hub-name-latin"
              label={t('web_hub_field_public_name_latin')}
              value={draft.publicNameLatin}
              maxLength={120}
              disabled={suspended}
              help={t('web_hub_public_name_latin_help')}
              onChange={(v) => set({ publicNameLatin: v })}
            />
            <div className="field">
              <label htmlFor="hub-slug">{t('web_hub_field_slug')}</label>
              <input
                id="hub-slug"
                value={draft.slug}
                maxLength={60}
                disabled={suspended}
                autoCapitalize="none"
                aria-describedby="hub-slug-help hub-slug-note"
                aria-invalid={slugNote === 'taken' ? true : undefined}
                onBlur={() => void checkSlug()}
                onChange={(e) => {
                  setSlugNote(null)
                  set({ slug: e.target.value })
                }}
              />
              <span id="hub-slug-help" className="help">
                {t('web_hub_slug_help')} {t('web_hub_slug_on_blur')}
              </span>
              <span
                id="hub-slug-note"
                className={slugNote === 'taken' ? 'field-error' : 'help'}
                role="status"
              >
                {slugNote === 'taken'
                  ? t('web_hub_slug_taken')
                  : slugNote === 'available'
                    ? t('web_hub_slug_available')
                    : ''}
              </span>
            </div>
            <Field
              id="hub-headline-en"
              label={t('web_hub_field_headline_en')}
              value={draft.headlineEn}
              maxLength={140}
              disabled={suspended}
              onChange={(v) => set({ headlineEn: v })}
            />
            <Field
              id="hub-headline-bn"
              label={t('web_hub_field_headline_bn')}
              value={draft.headlineBn}
              maxLength={140}
              disabled={suspended}
              onChange={(v) => set({ headlineBn: v })}
            />
            <Field
              id="hub-bio-en"
              label={t('web_hub_field_bio_en')}
              value={draft.bioEn}
              maxLength={4000}
              multiline
              disabled={suspended}
              onChange={(v) => set({ bioEn: v })}
            />
            <Field
              id="hub-bio-bn"
              label={t('web_hub_field_bio_bn')}
              value={draft.bioBn}
              maxLength={4000}
              multiline
              disabled={suspended}
              onChange={(v) => set({ bioBn: v })}
            />
            <Field
              id="hub-quals"
              label={t('web_hub_field_qualifications')}
              value={draft.qualifications}
              maxLength={1000}
              multiline
              disabled={suspended}
              onChange={(v) => set({ qualifications: v })}
            />
            <fieldset className="field hub-fieldset">
              <legend>{t('web_hub_field_mode')}</legend>
              {TEACHING_MODES.map((m) => (
                <label key={m} className="choice">
                  <input
                    type="checkbox"
                    checked={draft.modes.includes(m)}
                    disabled={suspended}
                    onChange={(e) =>
                      set({
                        modes: e.target.checked
                          ? [...draft.modes, m]
                          : draft.modes.filter((x) => x !== m),
                      })
                    }
                  />
                  <span className="grow">{t(`web_hub_mode_${m}`)}</span>
                </label>
              ))}
            </fieldset>
          </section>

          <section className="card hub-section" id="hub-location" aria-labelledby="hub-location-h">
            <h2 id="hub-location-h">{t('web_hub_section_location')}</h2>
            <AreaPickers draft={draft} readOnly={suspended} set={set} />
            {saved.is_centre ? (
              <Field
                id="hub-street"
                label={t('web_hub_field_street')}
                value={draft.streetAddress}
                maxLength={200}
                disabled={suspended}
                onChange={(v) => set({ streetAddress: v })}
              />
            ) : null}
            {/*
              STREET-ADDRESS-OPT-IN SLOT: the centre's "Show street address on
              my page" switch goes here once the backend's opt-in field lands.
              Nothing is drawn for it until then.
            */}
            <PlaceField
              value={draft.place}
              disabled={suspended}
              onChange={(v) => set({ place: v })}
            />
          </section>

          <section className="card hub-section" id="hub-contact" aria-labelledby="hub-contact-h">
            <h2 id="hub-contact-h">{t('web_hub_section_contact')}</h2>
            <Field
              id="hub-phone"
              label={t('web_hub_field_phone')}
              value={draft.phone}
              maxLength={40}
              type="tel"
              disabled={suspended}
              help={t('web_hub_phone_help')}
              onChange={(v) => set({ phone: v })}
            />
          </section>
        </fieldset>

        {/* Only what the switch changed: the draft keeps whatever was typed. */}
        <EnquiriesSwitch listing={saved} readOnly={suspended} onSaved={setSaved} />

        {failure ? <FailureBanner text={failure} onRetry={() => void save()} /> : null}

        {suspended ? null : (
          <div className="action-bar hub-save-bar">
            <p className="meta" aria-live="polite">
              {dirty
                ? t(
                    saved.status === 'published' ? 'web_hub_unsaved_live' : 'web_hub_unsaved_draft',
                    changes,
                  )
                : t('web_hub_all_saved')}
            </p>
            <div className="button-row">
              {dirty ? (
                <button
                  type="button"
                  className="btn btn-text"
                  disabled={busy}
                  onClick={() => setAsking('discard')}
                >
                  {t('web_hub_discard')}
                </button>
              ) : null}
              <button type="submit" className="btn btn-primary grow" disabled={!dirty || busy}>
                {t('web_hub_save')}
              </button>
            </div>
          </div>
        )}
      </form>

      <div id="hub-photos">
        <Photos batchId={null} readOnly={suspended} />
      </div>
      {dirty ? <p className="meta">{t('hub_preview_saved_only')}</p> : null}

      {publishing ? (
        <PublishSheet
          listing={saved}
          consentVersion={saved.consent_version_current}
          onPublish={publish}
          onClose={() => setPublishing(false)}
        />
      ) : null}
      {asking === 'unpublish' ? (
        <ConfirmStep
          title={t('web_hub_unpublish_title')}
          confirmLabel={t('web_hub_unpublish_confirm')}
          cancelLabel={t('web_hub_keep_public')}
          tone="danger"
          busy={busy}
          failure={stepFailure}
          onConfirm={() => void unpublish()}
          onCancel={() => {
            setAsking(null)
            setStepFailure(null)
          }}
        >
          <p className="meta">{t('web_hub_unpublish_body')}</p>
          <p className="meta">{t('web_hub_unpublish_kept')}</p>
        </ConfirmStep>
      ) : null}
      {asking === 'discard' || asking === 'leave' ? (
        <ConfirmStep
          title={t('web_hub_discard_title')}
          confirmLabel={t('web_hub_discard_confirm')}
          cancelLabel={t('web_sheet_keep_editing')}
          tone="danger"
          onConfirm={() => {
            if (asking === 'leave') navigate('/more')
            else {
              setDraft(draftOf(saved))
              setAsking(null)
            }
          }}
          onCancel={() => setAsking(null)}
        >
          <p className="meta">
            {saved.status === 'published'
              ? t('web_hub_discard_body_live')
              : t('web_hub_discard_body')}
          </p>
        </ConfirmStep>
      ) : null}
      {snack ? <Snackbar text={snack} onDismiss={() => setSnack(null)} /> : null}
    </>
  )
}

export function HubListing() {
  const { t } = useT()
  const { resource, reload } = useResource((signal) => readHubListing(signal), [])

  if (resource.state === 'loading' || resource.state === 'failed')
    return (
      <>
        <TopBar title={t('web_hub_title')} back="/more" />
        {resource.state === 'loading' ? (
          <Loading rows={4} />
        ) : (
          <ErrorCard title={t('web_hub_title')} error={resource.error} onRetry={reload} />
        )}
      </>
    )
  return (
    <Editor
      listing={resource.data}
      onChanged={() => undefined}
      banner={
        resource.error ? <StaleBanner error={resource.error} loadedAt={resource.loadedAt} /> : null
      }
    />
  )
}
