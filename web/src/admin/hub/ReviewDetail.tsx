/**
 * One review or reply waiting for a decision, in the queue's detail pane:
 * the author as a role and a reference, the tenure, the stars and the
 * words; for a reply, the review it answers above it. Then Approve (one
 * click) or Reject (a dialog with a required reason).
 *
 * Only the selected item's detail is read. Nothing here names the author:
 * the server sends a role and an opaque reference, never a name, a phone
 * number, a seat or a time [TC-14] [D-6] [Call 14].
 */
import { useState } from 'react'
import type { Schemas } from '../../api/endpoints'
import { useResource } from '../../core/useResource'
import { useT } from '../../i18n/i18n'
import { RatingStars } from '../../ui/components'
import { decideHubReview, readHubReview } from '../screens/api'
import {
  BarFailure,
  ReasonDialog,
  WaitBadge,
  reasonLabel,
  useDecision,
  useShortcuts,
  type Decided,
  type DetailActions,
  type Item,
} from './shared'

type Target = Schemas['AdminHubReviewDecisionRequest']['target']
type Code = NonNullable<Schemas['AdminHubReviewDecisionRequest']['code']>

export const REVIEW_CODES: readonly Code[] = [
  'identifiable_child',
  'personal_info',
  'abusive',
  'off_topic',
  'other',
]

export const targetOf = (item: Item): Target => (item.target_kind === 'reply' ? 'reply' : 'review')

/** "Author A1REF · Guardian", from the queue row's reference and role. */
export function authorLine(
  item: Pick<Item, 'author_ref' | 'author_role'>,
  t: (k: string, ...a: (string | number)[]) => string,
) {
  if (!item.author_ref || !item.author_role) return null
  return t(
    'web_admin_hub_review_author',
    item.author_ref,
    t(`web_admin_hub_review_role_${item.author_role}`),
  )
}

export function ReviewDetail({
  item,
  onDecided,
  shortcuts,
}: {
  item: Item
  onDecided: (d: Decided) => void
  shortcuts: React.RefObject<DetailActions>
}) {
  const { t, message } = useT()
  const target = targetOf(item)
  const { resource } = useResource(
    () => readHubReview(item.target_id, target),
    [item.target_id, target],
  )
  const decision = useDecision(onDecided)
  const [rejecting, setRejecting] = useState(false)
  const detail = resource.state === 'loaded' ? resource.data : null

  const send =
    (body: Omit<Schemas['AdminHubReviewDecisionRequest'], 'target'>) =>
    async (): Promise<Decided> => {
      const r = await decideHubReview(item.target_id, { target, ...body })
      return { text: t(`web_admin_hub_result_${r.target}_${r.status}`), leaves: true }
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

  let words: React.ReactNode
  if (resource.state === 'failed')
    words = (
      <p className="field-error" role="alert">
        {resource.error.offline ? t('web_offline_shell') : message(resource.error.messageKey)}
      </p>
    )
  else if (!detail)
    words = (
      <p className="meta" role="status">
        {t('web_admin_hub_review_loading')}
      </p>
    )
  else
    words = (
      <>
        {target === 'reply' ? (
          <p className="mod-label">{t('web_admin_hub_review_answers')}</p>
        ) : null}
        <div className="mod-rating">
          <RatingStars rating={detail.rating} />
          <span className="title">{t('web_admin_hub_review_rating', detail.rating)}</span>
        </div>
        {detail.body ? <blockquote className="mod-quote">{detail.body}</blockquote> : null}
        {target === 'reply' && detail.reply_body ? (
          <>
            <p className="mod-label">{t('web_admin_hub_review_reply')}</p>
            <blockquote className="mod-quote">{detail.reply_body}</blockquote>
          </>
        ) : null}
        <dl className="kv">
          <dt>{t('web_admin_hub_about')}</dt>
          <dd>
            {[detail.owner_public_name, detail.batch_title].filter(Boolean).join(' · ') ||
              (item.title ?? '')}
          </dd>
        </dl>
      </>
    )

  const author = authorLine(item, t)
  const about = detail?.batch_title ?? item.title ?? ''

  return (
    <div className="mod-body">
      <div className="mod-tags">
        {author ? <span className="chip chip-neutral">{author}</span> : null}
        {detail ? (
          <span className="meta">{t(`web_admin_hub_review_tenure_${detail.tenure}`)}</span>
        ) : null}
      </div>
      {words}
      <div className="mod-tags">
        <WaitBadge item={item} />
        {detail?.status === 'held' ? (
          <span className="chip chip-overdue">{t('web_admin_hub_review_held')}</span>
        ) : null}
        {item.reason ? (
          <span className="meta">{t('web_admin_hub_reason', reasonLabel(t, item.reason))}</span>
        ) : null}
        {detail && detail.open_reports > 0 ? (
          <span className="meta">{t('web_admin_hub_review_reports', detail.open_reports)}</span>
        ) : null}
      </div>

      <BarFailure decision={decision} />
      <div className="mod-decide">
        <div className="button-row">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!detail || decision.busy}
            onClick={approve}
          >
            {t(`web_admin_hub_approve_${target}`)}
            <kbd aria-hidden="true">A</kbd>
          </button>
          <button
            type="button"
            className="btn btn-outline"
            disabled={decision.busy}
            onClick={openReject}
          >
            {t(`web_admin_hub_reject_${target}`)}…<kbd aria-hidden="true">R</kbd>
          </button>
        </div>
        <p className="meta">{t('web_admin_hub_affirm_review')}</p>
      </div>

      {rejecting ? (
        <ReasonDialog
          title={t(`web_admin_hub_confirm_reject_${target}`)}
          description={t('web_admin_hub_reject_desc_review', author ?? '', about)}
          options={REVIEW_CODES.map((c) => ({
            value: c,
            label: t(`web_admin_hub_rejection_${c}`),
            help: t(`web_admin_hub_rejection_help_review_${c}`),
          }))}
          verb={t(`web_admin_hub_reject_${target}`)}
          seen={t('web_admin_hub_reason_seen_author')}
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
