/**
 * An open report, and a suspended listing, in the queue's detail pane.
 *
 * A report shows what was reported as the public sees it (a reported
 * photo's own preview included) and offers acts named for what they do.
 * On a photo, review or reply the server carries the decision to the item
 * [R11]: upholding removes it, dismissing keeps it (restoring one the
 * report held). On a listing, upholding records the report and changes
 * nothing on the page; taking a page down is a suspension, its own act
 * with its own required reason.
 *
 * A guest's report names nobody: it says it is a guest's, and whether a
 * way to reach them was given, never the contact itself [TC-14].
 */
import { useState } from 'react'
import { useResource } from '../../core/useResource'
import { useT } from '../../i18n/i18n'
import { WarningIcon } from '../../ui/icons'
import { decideHubReport, readHubMedia, setHubSuspension } from '../screens/api'
import { MediaPicture } from './MediaDetail'
import { authorLine } from './ReviewDetail'
import {
  BarFailure,
  FieldList,
  REASONS,
  ReasonDialog,
  WaitBadge,
  isReason,
  reasonLabel,
  shownFields,
  useDecision,
  type Decided,
  type Item,
} from './shared'

type ContentKind = 'media' | 'review' | 'reply'
const CONTENT: readonly string[] = ['media', 'review', 'reply']
const isContent = (kind: string): kind is ContentKind => CONTENT.includes(kind)

/** Who filed it: an account's reference, or a guest and whether they left a way back. */
function reporterLine(item: Item, t: (k: string, ...a: (string | number)[]) => string) {
  if (item.reporter_kind === 'guest')
    return [
      t('web_admin_hub_guest_report'),
      t(item.contact_given ? 'web_admin_hub_contact_given' : 'web_admin_hub_contact_not_given'),
    ].join(' · ')
  return item.reporter_ref ? t('web_admin_hub_reporter', item.reporter_ref) : null
}

/** A reported photo's preview, read only while the report is shown. */
function ReportedPhoto({ mediaId }: { mediaId: string }) {
  const { resource } = useResource(() => readHubMedia(mediaId), [mediaId])
  return <MediaPicture resource={resource} />
}

/** Suspending a listing: a required reason, nothing preselected. */
function SuspendDialog({
  name,
  busy,
  failure,
  onConfirm,
  onCancel,
}: {
  name: string
  busy: boolean
  failure: string | null
  onConfirm: (reason: string) => void
  onCancel: () => void
}) {
  const { t } = useT()
  return (
    <ReasonDialog
      title={t('web_admin_hub_suspend_title', name)}
      description={t('web_admin_hub_suspend_desc', name)}
      options={REASONS.map((r) => ({ value: r, label: t(`web_admin_hub_reason_${r}`) }))}
      verb={t('web_admin_hub_suspend')}
      seen={t('web_admin_hub_reason_seen_owner')}
      busy={busy}
      failure={failure}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  )
}

export function ReportDetail({ item, onDecided }: { item: Item; onDecided: (d: Decided) => void }) {
  const { t } = useT()
  const decision = useDecision(onDecided)
  const [suspending, setSuspending] = useState(false)
  const kind = item.target_kind
  const content = isContent(kind)
  // A review or reply is what a family or the owner wrote, not the owner's
  // listing, so its report offers no suspension.
  const aboutWriting = kind === 'review' || kind === 'reply'
  const reporter = reporterLine(item, t)
  const author = authorLine(item, t)

  const decide = (upheld: boolean) => async (): Promise<Decided> => {
    if (!item.report_id) throw new Error('a report row without a report')
    await decideHubReport(item.report_id, upheld ? 'upheld' : 'dismissed')
    const text = content
      ? t(upheld ? `web_admin_hub_result_removed_${kind}` : `web_admin_hub_result_kept_${kind}`)
      : t(upheld ? 'web_admin_hub_result_report_upheld' : 'web_admin_hub_result_report_dismissed')
    return { text, leaves: true }
  }

  const suspend = (reason: string) => async (): Promise<Decided> => {
    if (!item.owner_id) throw new Error('no owner to suspend')
    await setHubSuspension(item.owner_id, {
      suspended: true,
      reason_code: isReason(reason) ? reason : 'other',
    })
    // The report stays open: suspending is not a decision on it.
    return {
      text: t('web_admin_hub_toast_report_open', t('web_admin_hub_result_listing_suspended')),
      leaves: false,
    }
  }

  return (
    <div className="mod-body">
      <div className="banner mod-reported">
        <WarningIcon />
        <span className="grow">
          <strong>{t('web_admin_hub_reported', reasonLabel(t, item.reason))}</strong>
          {reporter ? <> · {reporter}</> : null}
        </span>
        <WaitBadge item={item} />
      </div>
      {item.note ? (
        <>
          <p className="mod-label">{t('web_admin_hub_reporter_note')}</p>
          <blockquote className="mod-quote">{item.note}</blockquote>
        </>
      ) : null}

      <p className="mod-label">{t('web_admin_hub_reported_as_public')}</p>
      {author ? (
        <div className="mod-tags">
          <span className="chip chip-neutral">{author}</span>
        </div>
      ) : null}
      {kind === 'media' ? <ReportedPhoto mediaId={item.target_id} /> : null}
      <FieldList fields={shownFields(item)} />

      <BarFailure decision={decision} />
      <div className="mod-decide">
        <div className="button-row">
          {content ? (
            <>
              <button
                type="button"
                className="btn btn-danger"
                disabled={decision.busy}
                onClick={() => void decision.run(decide(true))}
              >
                {t(`web_admin_hub_remove_${kind}`)}
              </button>
              <button
                type="button"
                className="btn btn-outline"
                disabled={decision.busy}
                onClick={() => void decision.run(decide(false))}
              >
                {t(`web_admin_hub_keep_${kind}`)}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-outline"
                disabled={decision.busy}
                onClick={() => void decision.run(decide(true))}
              >
                {t('web_admin_hub_uphold')}
              </button>
              <button
                type="button"
                className="btn btn-outline"
                disabled={decision.busy}
                onClick={() => void decision.run(decide(false))}
              >
                {t('web_admin_hub_dismiss')}
              </button>
            </>
          )}
        </div>
        <p className="meta">
          {t(content ? 'web_admin_hub_report_content_note' : 'web_admin_hub_report_listing_note')}
        </p>
        {item.owner_id && !aboutWriting ? (
          <p className="mod-suspend-line">
            <span className="meta">{t('web_admin_hub_suspend_prompt')}</span>{' '}
            <button
              type="button"
              className="btn btn-text btn-small"
              disabled={decision.busy}
              onClick={() => {
                decision.clear()
                setSuspending(true)
              }}
            >
              {t('web_admin_hub_suspend_open')}
            </button>
          </p>
        ) : null}
      </div>

      {suspending ? (
        <SuspendDialog
          name={item.title ?? ''}
          busy={decision.busy}
          failure={decision.dialogFailure}
          onCancel={() => {
            decision.clear()
            setSuspending(false)
          }}
          onConfirm={(reason) =>
            void decision.run(suspend(reason), true).then((ok) => {
              if (ok) setSuspending(false)
            })
          }
        />
      ) : null}
    </div>
  )
}

export function ListingDetail({
  item,
  onDecided,
}: {
  item: Item
  onDecided: (d: Decided) => void
}) {
  const { t } = useT()
  const decision = useDecision(onDecided)

  const lift = async (): Promise<Decided> => {
    if (!item.owner_id) throw new Error('no owner to restore')
    await setHubSuspension(item.owner_id, {
      suspended: false,
      reason_code: isReason(item.reason) ? item.reason : 'other',
    })
    return { text: t('web_admin_hub_result_listing_lifted'), leaves: true }
  }

  return (
    <div className="mod-body">
      <dl className="kv">
        <dt>{t('web_admin_hub_listing')}</dt>
        <dd>{item.title ?? ''}</dd>
        <dt>{t('web_admin_hub_suspended_label')}</dt>
        <dd>
          <WaitBadge item={item} />
        </dd>
        <dt>{t('web_admin_hub_reason_label')}</dt>
        <dd>{reasonLabel(t, item.reason)}</dd>
      </dl>
      <FieldList fields={shownFields(item)} />
      <BarFailure decision={decision} />
      {item.owner_id ? (
        <div className="mod-decide">
          <div className="button-row">
            <button
              type="button"
              className="btn btn-primary"
              disabled={decision.busy}
              onClick={() => void decision.run(lift)}
            >
              {t('web_admin_hub_lift')}
            </button>
          </div>
          <p className="meta">{t('web_admin_hub_lift_note')}</p>
        </div>
      ) : null}
    </div>
  )
}
