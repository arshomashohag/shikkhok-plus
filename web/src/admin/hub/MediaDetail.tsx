/**
 * One photo waiting for a decision, in the queue's detail pane: its signed
 * preview, where it would be shown, its descriptions, then Approve (one
 * click) or Reject (a dialog with a required reason).
 *
 * The previews are five-minute signed GETs the browser loads straight from
 * the photo bucket, whose regional endpoint the admin CSP admits in
 * `img-src`. Only the selected photo is read, so deciding one never
 * re-reads the others. Nothing here names the account that uploaded the
 * photo: the server sends only the page's public name or title [TC-14] [D-6].
 */
import { useState } from 'react'
import type { Schemas } from '../../api/endpoints'
import { useResource, type Resource } from '../../core/useResource'
import { useT } from '../../i18n/i18n'
import { decideHubMedia, readHubMedia } from '../screens/api'
import {
  BarFailure,
  FieldList,
  ReasonDialog,
  WaitBadge,
  reasonLabel,
  useDecision,
  useShortcuts,
  type Decided,
  type DetailActions,
  type Item,
} from './shared'

type Preview = Schemas['AdminHubMediaPreview']
type Detail = Schemas['AdminHubMediaDetail']
type Code = NonNullable<Schemas['AdminHubMediaDecisionRequest']['code']>

export const MEDIA_CODES: readonly Code[] = [
  'identifiable_child',
  'personal_info',
  'not_relevant',
  'low_quality',
  'other',
]

/** The widest preview no wider than 960 px, else the narrowest. */
function mainPreview(previews: readonly Preview[]): Preview | undefined {
  const sorted = [...previews].sort((a, b) => a.width - b.width)
  return sorted.filter((p) => p.width <= 960).pop() ?? sorted[0]
}

function largest(previews: readonly Preview[]): Preview | undefined {
  return [...previews].sort((a, b) => b.width - a.width)[0]
}

/** The page a photo is shown on: the owner's public name, and the batch's title. */
function shownOn(detail: Detail | null, item: Item): string {
  const parts = [detail?.public_name, detail?.public_title].filter(Boolean)
  return parts.length ? parts.join(' · ') : (item.title ?? '')
}

/** The photo itself, with a full-size link; or why it is not there yet. */
export function MediaPicture({ resource }: { resource: Resource<Detail> }) {
  const { t, message } = useT()
  if (resource.state === 'failed')
    return (
      <p className="field-error" role="alert">
        {resource.error.offline ? t('web_offline_shell') : message(resource.error.messageKey)}
      </p>
    )
  if (resource.state === 'loading')
    return (
      <p className="meta mod-preview-wait" role="status">
        {t('web_admin_hub_media_loading')}
      </p>
    )
  const detail = resource.data
  const main = mainPreview(detail.previews)
  const big = largest(detail.previews)
  if (!main) return null
  return (
    <figure className="mod-preview">
      <img
        src={main.url}
        srcSet={detail.previews.map((p) => `${p.url} ${p.width}w`).join(', ')}
        sizes="(max-width: 600px) 100vw, 640px"
        alt={detail.alt_en ?? ''}
        width={detail.width ?? undefined}
        height={detail.height ?? undefined}
      />
      {big ? (
        <a
          className="btn btn-outline btn-small mod-full"
          href={big.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('web_admin_hub_full_size')}
          <span className="visually-hidden"> ({t('web_admin_new_tab')})</span>
        </a>
      ) : null}
    </figure>
  )
}

export function MediaDetail({
  item,
  onDecided,
  shortcuts,
}: {
  item: Item
  onDecided: (d: Decided) => void
  shortcuts: React.RefObject<DetailActions>
}) {
  const { t } = useT()
  const { resource } = useResource(() => readHubMedia(item.target_id), [item.target_id])
  const decision = useDecision(onDecided)
  const [rejecting, setRejecting] = useState(false)
  const detail = resource.state === 'loaded' ? resource.data : null

  const send = (body: Schemas['AdminHubMediaDecisionRequest']) => async (): Promise<Decided> => {
    const r = await decideHubMedia(item.target_id, body)
    return { text: t(`web_admin_hub_result_media_${r.status}`), leaves: true }
  }

  function approve() {
    if (!detail || decision.busy || rejecting) return
    void decision.run(send({ decision: 'approve' }))
  }

  function openReject() {
    if (decision.busy) return
    decision.clear()
    setRejecting(true)
  }

  useShortcuts(shortcuts, { approve, reject: openReject })

  return (
    <div className="mod-body">
      <MediaPicture resource={resource} />
      <div className="mod-tags">
        <WaitBadge item={item} />
        {detail?.status === 'held' ? (
          <span className="chip chip-overdue">{t('web_admin_hub_media_held')}</span>
        ) : null}
      </div>
      <dl className="kv">
        <dt>{t('web_admin_hub_shown_on')}</dt>
        <dd>{shownOn(detail, item)}</dd>
        {item.reason ? (
          <>
            <dt>{t('web_admin_hub_reason_label')}</dt>
            <dd>{reasonLabel(t, item.reason)}</dd>
          </>
        ) : null}
        {detail && detail.report_count > 0 ? (
          <>
            <dt>{t('web_admin_hub_reports_label')}</dt>
            <dd>{detail.report_count}</dd>
          </>
        ) : null}
      </dl>
      <FieldList fields={item.fields} />

      <BarFailure decision={decision} />
      <div className="mod-decide">
        <div className="button-row">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!detail || decision.busy}
            onClick={approve}
          >
            {t('web_admin_hub_approve_media')}
            <kbd aria-hidden="true">A</kbd>
          </button>
          <button
            type="button"
            className="btn btn-outline"
            disabled={decision.busy}
            onClick={openReject}
          >
            {t('web_admin_hub_reject_media')}…<kbd aria-hidden="true">R</kbd>
          </button>
        </div>
        <p className="meta">{t('web_admin_hub_affirm_media')}</p>
      </div>

      {rejecting ? (
        <ReasonDialog
          title={t('web_admin_hub_confirm_reject')}
          description={t('web_admin_hub_reject_desc_media', shownOn(detail, item))}
          options={MEDIA_CODES.map((c) => ({
            value: c,
            label: t(`web_admin_hub_rejection_${c}`),
            help: t(`web_admin_hub_rejection_help_media_${c}`),
          }))}
          verb={t('web_admin_hub_reject_media')}
          seen={t('web_admin_hub_reason_seen_owner')}
          busy={decision.busy}
          failure={decision.dialogFailure}
          onCancel={() => {
            decision.clear()
            setRejecting(false)
          }}
          onConfirm={(code) =>
            void decision.run(send({ decision: 'reject', code: code as Code }), true)
          }
        />
      ) : null}
    </div>
  )
}
