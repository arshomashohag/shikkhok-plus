/**
 * The consent sheet a listing is published through. It says, with the
 * owner's own values, what anyone will be able to read and what is never
 * shown, who is named (for a centre: only those who agreed, everyone else
 * as "Centre faculty"), and where the photos stand. Publish stays disabled,
 * with the reason beside it, until the box is ticked. The version sent is
 * the one the server named in its last answer, never one this client knows.
 *
 * Every line is the server's: the names are the batch listings'
 * `teacher_names` (the server already swapped in "Centre faculty" for
 * anyone who has not agreed), the photo counts are of the statuses it
 * sent, and a part it could not read is left out rather than guessed.
 */
import { useState } from 'react'
import { listBatchListings, listHubPhotos } from '../../../api/endpoints'
import { formatPhone } from '../../../core/format'
import { useResource } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import { Sheet } from '../../../ui/components'
import { CENTRE_FACULTY, type Listing } from './hub.mappers'
import { failureText, FailureBanner } from './hubUi'

/** The distinct names the centre's batch pages will show, and whether any read "Centre faculty". */
function namesShown(lists: { teacher_names: string[] }[]): { named: string[]; faculty: boolean } {
  const all = lists.flatMap((b) => b.teacher_names)
  return {
    named: [...new Set(all.filter((n) => n !== CENTRE_FACULTY))],
    faculty: all.includes(CENTRE_FACULTY),
  }
}

export function PublishSheet({
  listing,
  consentVersion,
  onPublish,
  onClose,
}: {
  /** The listing as last saved, for the values the sheet quotes. */
  listing?: Listing
  /** `consent_version_current` from the listing the person is looking at. */
  consentVersion: string
  onPublish: (consentVersion: string) => Promise<void>
  onClose: () => void
}) {
  const { t, message } = useT()
  // The agreement is to one version of the terms: when the server names a
  // newer one (an outdated-consent refusal reloads it), the box is unticked.
  const [agreedTo, setAgreedTo] = useState<string | null>(null)
  const agreed = agreedTo === consentVersion
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const batches = useResource((signal) => listBatchListings(signal), [])
  const photos = useResource((signal) => listHubPhotos(null, signal), [])

  async function publish() {
    setBusy(true)
    setFailure(null)
    try {
      await onPublish(consentVersion)
    } catch (e) {
      setFailure(failureText(e, t, message))
    } finally {
      setBusy(false)
    }
  }

  const batchList = batches.resource.state === 'loaded' ? batches.resource.data : null
  const published = batchList?.filter((b) => b.status === 'published').length ?? null
  const photoList = photos.resource.state === 'loaded' ? photos.resource.data : null
  const counted = (statuses: string[]) =>
    photoList?.filter((p) => statuses.includes(p.status)).length ?? 0
  const people = batchList && listing?.is_centre ? namesShown(batchList) : null
  const street = listing?.is_centre ? listing.street_address?.trim() : ''
  const phone = listing?.public_contact_phone?.trim()

  return (
    <Sheet title={t('web_hub_publish_title')} onClose={onClose}>
      {people && (people.named.length > 0 || people.faculty) ? (
        <section className="hub-publish-part" aria-labelledby="hp-teachers">
          <h3 id="hp-teachers">{t('web_hub_publish_teachers')}</h3>
          <p className="meta">{t('web_hub_publish_teachers_help')}</p>
          <ul className="list">
            {people.named.map((n) => (
              <li key={n}>
                <div className="row">
                  <span className="grow">{n}</span>
                  <span className="chip chip-paid">{t('web_hub_publish_named')}</span>
                </div>
              </li>
            ))}
            {people.faculty ? (
              <li>
                <div className="row">
                  <span className="grow">{t('web_hub_publish_faculty_others')}</span>
                  <span className="chip chip-neutral">{t('web_hub_centre_faculty')}</span>
                </div>
              </li>
            ) : null}
          </ul>
        </section>
      ) : null}
      {photoList ? (
        <section className="hub-publish-part" aria-labelledby="hp-photos">
          <h3 id="hp-photos">{t('web_hub_photos_title')}</h3>
          <p className="meta">
            {t(
              'web_hub_publish_photos',
              counted(['approved']),
              counted(['pending_review', 'processing', 'held']),
              counted(['rejected']),
            )}
          </p>
        </section>
      ) : null}
      <section className="hub-publish-part" aria-labelledby="hp-public">
        <h3 id="hp-public">{t('web_hub_publish_anyone')}</h3>
        <ul>
          <li>{t('web_hub_publish_item_profile')}</li>
          {street ? <li>{t('web_hub_publish_item_street', street)}</li> : null}
          <li>
            {phone
              ? t('web_hub_publish_item_phone', formatPhone(phone))
              : t('web_hub_publish_item_no_phone')}
          </li>
          <li>
            {published !== null
              ? t('web_hub_publish_item_batches_n', published)
              : t('web_hub_publish_item_batches')}
          </li>
        </ul>
      </section>
      <section className="hub-publish-part" aria-labelledby="hp-never">
        <h3 id="hp-never">{t('web_hub_publish_never_title')}</h3>
        <ul>
          <li>{t('web_hub_publish_never_students')}</li>
          <li>{t('web_hub_publish_never_private')}</li>
        </ul>
      </section>
      <p>{t('web_hub_publish_unpublish')}</p>
      <label className="choice">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreedTo(e.target.checked ? consentVersion : null)}
        />
        <span className="grow">{t('web_hub_publish_agree')}</span>
      </label>
      {failure ? <FailureBanner text={failure} /> : null}
      <div className="button-row">
        <button type="button" className="btn btn-outline" onClick={onClose}>
          {t('action_cancel')}
        </button>
        <button
          type="button"
          className="btn btn-primary grow"
          disabled={!agreed || busy}
          aria-describedby={agreed ? undefined : 'hp-tick'}
          onClick={() => void publish()}
        >
          {t('web_hub_publish_confirm')}
        </button>
      </div>
      {agreed ? null : (
        <p id="hp-tick" className="meta">
          {t('web_hub_publish_tick')}
        </p>
      )}
    </Sheet>
  )
}
