/**
 * T4 · Payment verification: the queue.
 *
 * Buttons appear only once the claim has loaded from the server — never
 * approve from stale data — so a queue that failed to refresh keeps its
 * cards, says why, and holds its approve buttons back until it refreshes.
 *
 * **Which button is the filled one is the server's call** (`decide.tsx`):
 * a payment that matches leads with "Approve ৳1,200", which approves it
 * as reported in one tap; a short one with "Approve part ৳800…", which
 * opens the approval sheet; a reused transaction ID with the red "Reject
 * as duplicate…", approving it anyway being a deliberate, confirmed step.
 * A phone opens the payment for anything but the one tap
 * (money/PaymentReview.tsx, `?act=` opening the right control there); a
 * wide window decides in place, beside the queue.
 *
 * **Shortcuts belong to the queue, not to the page.** On a wide window
 * J/K (or the arrow keys) move, A approves and R rejects — only while the
 * queue list has focus, as the hint beside it says, and A on a flagged
 * payment asks first rather than approving. Nothing listens on the
 * document, so a key pressed anywhere else does nothing here.
 *
 * Every decision ends in a toast naming the result, with "Change
 * decision…", which re-decides through the server's `correcting` flag on
 * the payment's own screen.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { readQueue, type Schemas } from '../../api/endpoints'
import { ApiError } from '../../api/errors'
import { ago, formatShortDate, initial } from '../../core/format'
import { useResource } from '../../core/useResource'
import { useWide } from '../../core/useWide'
import { useT } from '../../i18n/i18n'
import {
  Avatar,
  EmptyState,
  ErrorCard,
  Loading,
  Snackbar,
  StaleBanner,
  TopBar,
} from '../../ui/components'
import { CheckCircleIcon, ChevronIcon, WarningIcon } from '../../ui/icons'
import { mapQueue, reviewName, type PaymentReview, type QueueModel } from './mappers'
import { paths, seatState } from './paths'
import { approvePayment, rejectPayment } from './money/api'
import { ApprovalSheet } from './money/ApprovalSheet'
import {
  AnywayConfirm,
  Checks,
  RejectSheet,
  coveredMonths,
  primaryAction,
  useCheckLine,
  usePrimaryLabel,
} from './money/decide'
import { MoneyTabs } from './money/MoneyTabs'
import { ALREADY_DECIDED_CODE, asReportedBody, openSheet, rejectionBody } from './money/review'

/** Whether a payment may be approved without opening it. */
export function oneTap(review: PaymentReview): boolean {
  return review.comparison === 'matches' && review.duplicateOf === null
}

/** The payment, opening a control on arrival. */
function open(review: PaymentReview | string, act?: 'approve' | 'reject' | 'change'): string {
  const id = typeof review === 'string' ? review : review.submissionId
  return `${paths.payment(id)}${act ? `?act=${act}` : ''}`
}

interface Snack {
  text: string
  retry?: () => void
  /** The payment just decided, for "Change decision…". */
  decided?: string
}

/** What a wide window is asking about, beside the queue. */
type Asking = { kind: 'part' | 'reject' | 'anyway'; review: PaymentReview } | null

export function Verify() {
  const { t, lang, message } = useT()
  const navigate = useNavigate()
  const { resource, reload } = useResource((signal) => readQueue(signal).then(mapQueue), [])
  const [busy, setBusy] = useState<string | null>(null)
  const [snack, setSnack] = useState<Snack | null>(null)
  const dismissSnack = useCallback(() => setSnack(null), [])
  const wide = useWide()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [asking, setAsking] = useState<Asking>(null)
  const [sheetError, setSheetError] = useState<string | null>(null)
  const queueRef = useRef<HTMLDivElement>(null)

  const pending = resource.state === 'loaded' ? resource.data.pending : []

  /** After a decision: the next payment is chosen and the queue has focus again. */
  function moveOn(decided: PaymentReview) {
    const at = pending.findIndex((r) => r.submissionId === decided.submissionId)
    const next = pending[at + 1] ?? pending[at - 1] ?? null
    setSelectedId(next?.submissionId ?? null)
    window.setTimeout(() => queueRef.current?.focus(), 0)
  }

  function failed(e: unknown, retry: (() => void) | undefined, inSheet: boolean) {
    const error = e instanceof ApiError ? e : null
    const text = error?.offline
      ? t('web_verify_offline')
      : message(error?.messageKey ?? 'error.unexpected')
    if (inSheet && error?.code !== ALREADY_DECIDED_CODE) {
      setSheetError(text)
    } else {
      setAsking(null)
      setSnack({ text, retry: error?.retryable ? retry : undefined })
    }
    // Decided elsewhere meanwhile: show the queue as it is now.
    if (error?.code === ALREADY_DECIDED_CODE) reload()
  }

  async function decide(
    review: PaymentReview,
    send: () => Promise<Schemas['PaymentReviewResponse']>,
    done: string,
    inSheet: boolean,
  ) {
    setBusy(review.submissionId)
    setSheetError(null)
    try {
      await send()
      setAsking(null)
      setSnack({ text: done, decided: review.submissionId })
      moveOn(review)
      reload()
    } catch (e) {
      failed(e, () => void decide(review, send, done, inSheet), inSheet)
    } finally {
      setBusy(null)
    }
  }

  const approvedText = (review: PaymentReview, amount: string) =>
    t('web_verify_toast_approved', amount, reviewName(review), coveredMonths(review, lang))

  /** One tap: only for a payment the server says matches, with a new ID. */
  function approveAsReported(review: PaymentReview) {
    const body = oneTap(review) ? asReportedBody(review, '', false) : null
    if (!body) return
    void decide(
      review,
      () => approvePayment(review.submissionId, body),
      approvedText(review, review.totalAmount.format()),
      false,
    )
  }

  /** "Approve anyway", once confirmed: as reported if it matches, else the sheet asks. */
  function approveAnyway(review: PaymentReview) {
    const body = asReportedBody(review, '', false)
    if (!body) {
      setAsking({ kind: 'part', review })
      return
    }
    void decide(
      review,
      () => approvePayment(review.submissionId, body),
      approvedText(review, review.totalAmount.format()),
      true,
    )
  }

  /** A from the queue, or the filled button: what "approve" means for this payment. */
  function approveIntent(review: PaymentReview) {
    setSheetError(null)
    if (review.duplicateOf) setAsking({ kind: 'anyway', review })
    else if (oneTap(review)) approveAsReported(review)
    else setAsking({ kind: 'part', review })
  }

  let body: React.ReactNode
  let subtitle: string | undefined
  if (resource.state === 'loading') {
    subtitle = t('verify_checking')
    body = <Loading rows={3} />
  } else if (resource.state === 'failed') {
    body = <ErrorCard title={t('verify_load_failed')} error={resource.error} onRetry={reload} />
  } else {
    const { decidedRecently } = resource.data
    // A failed refresh holds the buttons back: never decide against stale data.
    const stale = resource.error !== null || resource.refreshing
    const decidable = !stale && busy === null
    subtitle = pending.length ? t('verify_waiting', pending.length) : t('verify_nothing_waiting')
    body = (
      <>
        {resource.error ? (
          <>
            <StaleBanner error={resource.error} loadedAt={resource.loadedAt} />
            <p className="meta">{t('web_verify_stale_note')}</p>
          </>
        ) : null}
        {pending.length === 0 ? (
          <div className="card">
            <EmptyState title={t('verify_all_caught_up')} body={t('verify_all_caught_up_body')} />
          </div>
        ) : wide ? (
          <WideQueue
            pending={pending}
            decidable={decidable}
            stale={stale}
            selectedId={selectedId}
            onSelect={setSelectedId}
            queueRef={queueRef}
            onApprove={approveIntent}
            onPart={(review) => {
              setSheetError(null)
              setAsking({ kind: 'part', review })
            }}
            onReject={(review) => {
              setSheetError(null)
              setAsking({ kind: 'reject', review })
            }}
            onAnyway={(review) => setAsking({ kind: 'anyway', review })}
          />
        ) : (
          <div className="grid-2">
            {pending.map((r) => (
              <ReviewCard
                key={r.submissionId}
                review={r}
                decidable={decidable}
                stale={stale}
                onApprove={() => approveAsReported(r)}
              />
            ))}
          </div>
        )}
        <DecidedToday decided={decidedRecently} openByDefault={pending.length === 0} />
      </>
    )
  }

  const review = asking?.review ?? null
  return (
    <>
      <TopBar title={t('verify_title')} subtitle={subtitle} />
      <MoneyTabs />
      {body}
      {asking?.kind === 'part' && review ? (
        <ApprovalSheet
          review={review}
          initial={openSheet(review)}
          correcting={false}
          busy={busy !== null}
          errorText={sheetError}
          onClose={() => setAsking(null)}
          onConfirm={(sent, received) =>
            void decide(
              review,
              () => approvePayment(review.submissionId, sent),
              approvedText(review, received),
              true,
            )
          }
        />
      ) : null}
      {asking?.kind === 'reject' && review ? (
        <RejectSheet
          review={review}
          busy={busy !== null}
          errorText={sheetError}
          onClose={() => setAsking(null)}
          onConfirm={(note) =>
            void decide(
              review,
              () => rejectPayment(review.submissionId, rejectionBody(note, false)),
              t('web_verify_toast_rejected', reviewName(review), review.totalAmount.format()),
              true,
            )
          }
        />
      ) : null}
      {asking?.kind === 'anyway' && review ? (
        <AnywayConfirm
          review={review}
          busy={busy !== null}
          onCancel={() => setAsking(null)}
          onConfirm={() => approveAnyway(review)}
        />
      ) : null}
      {snack ? (
        <Snackbar
          text={snack.text}
          action={
            snack.retry ? t('auth_retry') : snack.decided ? t('verify_change_decision') : undefined
          }
          onAction={
            snack.retry ??
            (snack.decided ? () => navigate(open(snack.decided ?? '', 'change')) : undefined)
          }
          onDismiss={dismissSnack}
        />
      ) : null}
    </>
  )
}

/** A wide window's queue: the list on the left, the chosen payment beside it. */
function WideQueue({
  pending,
  decidable,
  stale,
  selectedId,
  onSelect,
  queueRef,
  onApprove,
  onPart,
  onReject,
  onAnyway,
}: {
  pending: PaymentReview[]
  decidable: boolean
  stale: boolean
  selectedId: string | null
  onSelect: (id: string) => void
  queueRef: React.RefObject<HTMLDivElement | null>
  onApprove: (review: PaymentReview) => void
  onPart: (review: PaymentReview) => void
  onReject: (review: PaymentReview) => void
  onAnyway: (review: PaymentReview) => void
}) {
  const { t } = useT()
  const hintId = useId()
  const checkLine = useCheckLine()
  const index = Math.max(
    0,
    pending.findIndex((r) => r.submissionId === selectedId),
  )
  const selected = pending[index] ?? null

  // Keep the chosen row in view as J and K move through a long queue.
  useEffect(() => {
    if (!selected) return
    document.getElementById(`q-${selected.submissionId}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [selected])

  /** Keys the queue answers while it has focus, and only then. */
  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey || !selected) return
    const key = e.key.toLowerCase()
    if (key === 'j' || key === 'arrowdown' || key === 'k' || key === 'arrowup') {
      const next = pending[index + (key === 'j' || key === 'arrowdown' ? 1 : -1)]
      e.preventDefault()
      if (next) onSelect(next.submissionId)
    } else if (key === 'a' && decidable) {
      e.preventDefault()
      onApprove(selected)
    } else if (key === 'r' && decidable) {
      e.preventDefault()
      onReject(selected)
    }
  }

  return (
    <div className="dash queue-split">
      <div>
        <p className="meta queue-hint" id={hintId}>
          {t('web_verify_keys_hint')}
        </p>
        <div
          ref={queueRef}
          className="card flush queue-list"
          role="listbox"
          tabIndex={0}
          aria-label={t('web_verify_queue')}
          aria-describedby={hintId}
          aria-activedescendant={selected ? `q-${selected.submissionId}` : undefined}
          onKeyDown={onKeyDown}
        >
          {pending.map((r) => {
            const name = reviewName(r)
            const on = r.submissionId === selected?.submissionId
            return (
              <div
                key={r.submissionId}
                id={`q-${r.submissionId}`}
                role="option"
                aria-selected={on}
                className="queue-item"
                onClick={() => {
                  onSelect(r.submissionId)
                  queueRef.current?.focus()
                }}
              >
                <Avatar letter={initial(name)} />
                <span className="grow">
                  <span className="title">{name}</span>
                  <span className="meta">
                    {[r.batchName, r.channelLabel, ago(r.submittedAt, new Date(), t)]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <span className={r.duplicateOf ? 'meta danger' : 'meta'}>{checkLine(r)}</span>
                </span>
                <span className="amount">{r.totalAmount.format()}</span>
              </div>
            )
          })}
        </div>
      </div>
      {selected ? (
        <WideDetail
          key={selected.submissionId}
          review={selected}
          decidable={decidable}
          stale={stale}
          onApprove={() => onApprove(selected)}
          onPart={() => onPart(selected)}
          onReject={() => onReject(selected)}
          onAnyway={() => onAnyway(selected)}
        />
      ) : null}
    </div>
  )
}

/** The chosen payment on a wide window: checks first, then the details, then the decision. */
function WideDetail({
  review,
  decidable,
  stale,
  onApprove,
  onPart,
  onReject,
  onAnyway,
}: {
  review: PaymentReview
  decidable: boolean
  stale: boolean
  onApprove: () => void
  onPart: () => void
  onReject: () => void
  onAnyway: () => void
}) {
  const { t, lang } = useT()
  const primaryLabel = usePrimaryLabel()
  const name = reviewName(review)
  const headingId = useId()
  const reasonId = useId()
  const action = primaryAction(review)
  const seat = review.children.length === 1 ? review.children[0] : undefined
  return (
    <section className="card review-detail" aria-labelledby={headingId}>
      <div className="review-head">
        <Avatar letter={initial(name)} />
        <div className="grow">
          <h2 id={headingId} className="title">
            {name}
          </h2>
          <p className="meta" style={{ margin: 0 }}>
            {review.batchName}
            {seat ? (
              <>
                {' · '}
                <Link
                  to={paths.seatFees(seat.enrollmentId)}
                  state={seatState(seat.displayName, review.batchName)}
                >
                  {t('web_verify_open_seat')}
                </Link>
              </>
            ) : null}
          </p>
        </div>
        <div className="end">
          <div className="hero-amount" style={{ margin: 0 }}>
            {review.totalAmount.format()}
          </div>
          <p className="meta" style={{ margin: 0 }}>
            {t('web_verify_covers', coveredMonths(review, lang))}
          </p>
        </div>
      </div>

      <Checks review={review} headingLevel={3} />

      <dl className="kv">
        {review.transactionId ? (
          <>
            <dt>{t('verify_transaction_id')}</dt>
            <dd className="mono">{review.transactionId}</dd>
          </>
        ) : null}
        {review.channelLabel ? (
          <>
            <dt>{t('verify_method')}</dt>
            <dd>{review.channelLabel}</dd>
          </>
        ) : null}
        {review.fromAccount ? (
          <>
            <dt>{t('verify_paid_from')}</dt>
            <dd>{review.fromAccount}</dd>
          </>
        ) : null}
        <dt>{t('verify_paid_on')}</dt>
        <dd>{formatShortDate(review.paidOn, lang)}</dd>
        {review.children.length > 1 ? (
          <>
            <dt>{t('verify_owed_together')}</dt>
            <dd>{review.children.map((c) => `${c.displayName} ${c.owed.format()}`).join(', ')}</dd>
          </>
        ) : null}
        {review.payerNote ? (
          <>
            <dt>{t('verify_their_note')}</dt>
            <dd>{review.payerNote}</dd>
          </>
        ) : null}
      </dl>

      <div className="button-row review-actions">
        <button
          type="button"
          className={
            action === 'reject-duplicate'
              ? 'btn btn-destructive btn-money'
              : 'btn btn-primary btn-money'
          }
          disabled={!decidable}
          aria-describedby={stale ? reasonId : undefined}
          onClick={action === 'reject-duplicate' ? onReject : onApprove}
        >
          {primaryLabel(review)}
        </button>
        {action === 'reject-duplicate' ? (
          <button
            type="button"
            className="btn btn-outline"
            disabled={!decidable}
            onClick={onAnyway}
          >
            {t('web_verify_approve_anyway_open', review.totalAmount.format())}
          </button>
        ) : null}
        {action === 'approve' || action === 'reject-duplicate' ? (
          <button type="button" className="btn btn-text" disabled={!decidable} onClick={onPart}>
            {t('web_verify_approve_part')}
          </button>
        ) : null}
        {action !== 'reject-duplicate' ? (
          <button
            type="button"
            className="btn btn-text money-danger-text"
            disabled={!decidable}
            onClick={onReject}
          >
            {t('web_verify_reject_open')}
          </button>
        ) : null}
      </div>
      <p className="meta" id={reasonId}>
        {stale ? t('web_verify_needs_connection') : t('web_verify_after_decision')}
      </p>
    </section>
  )
}

/** A phone's card: who, how much, the one check that matters, and the next step. */
function ReviewCard({
  review,
  decidable,
  stale,
  onApprove,
}: {
  review: PaymentReview
  decidable: boolean
  stale: boolean
  onApprove: () => void
}) {
  const { t, lang } = useT()
  const primaryLabel = usePrimaryLabel()
  const checkLine = useCheckLine()
  const reasonId = useId()
  const name = reviewName(review)
  const check = checkLine(review)
  const action = primaryAction(review)
  return (
    <article
      className={review.duplicateOf ? 'card vcard flagged' : 'card vcard'}
      aria-label={t('web_verify_card_label', name, review.totalAmount.format(), check)}
    >
      <div className="vcard-head">
        <Avatar letter={initial(name)} />
        <div className="grow">
          <div className="title">{name}</div>
          <div className="meta">
            {[review.batchName, review.channelLabel, ago(review.submittedAt, new Date(), t)]
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>
        <div className="end">
          <span className="amount">{review.totalAmount.format()}</span>
          <span className="meta">{coveredMonths(review, lang)}</span>
        </div>
      </div>
      <p className={action === 'approve' ? 'vcard-check ok' : 'vcard-check warn'}>
        {action === 'approve' ? <CheckCircleIcon size={16} /> : <WarningIcon size={16} />}
        {check}
      </p>
      {review.transactionId ? (
        <p className="meta" style={{ margin: 0 }}>
          {t('verify_queue_trx', '')}
          <span className="mono">{review.transactionId}</span>
        </p>
      ) : null}
      {action === 'reject-duplicate' ? (
        <Link className="btn btn-outline btn-money" to={open(review)}>
          {t('web_verify_review_payment')}
        </Link>
      ) : (
        <div className="button-row vcard-actions">
          <Link className="btn btn-outline" to={open(review)}>
            {t('verify_review')}
          </Link>
          {action === 'approve' ? (
            <button
              type="button"
              className="btn btn-primary grow"
              disabled={!decidable}
              aria-describedby={stale ? reasonId : undefined}
              onClick={onApprove}
            >
              {primaryLabel(review)}
            </button>
          ) : (
            <Link className="btn btn-primary grow" to={open(review, 'approve')}>
              {primaryLabel(review)}
            </Link>
          )}
        </div>
      )}
      {stale && action === 'approve' ? (
        <p className="meta" id={reasonId} style={{ margin: 0 }}>
          {t('web_verify_needs_connection')}
        </p>
      ) : null}
    </article>
  )
}

/** Today's decisions, each one open to "Change decision…". */
function DecidedToday({
  decided,
  openByDefault,
}: {
  decided: QueueModel['decidedRecently']
  openByDefault: boolean
}) {
  const { t } = useT()
  const [open_, setOpen] = useState(openByDefault)
  const panelId = useId()
  if (decided.length === 0) return null
  return (
    <section className="section" aria-label={t('verify_decided_today')}>
      <button
        type="button"
        className="btn btn-outline btn-money decided-toggle"
        aria-expanded={open_}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        <span>{t('web_verify_decided_count', decided.length)}</span>
        <ChevronIcon size={20} style={{ transform: open_ ? 'rotate(90deg)' : undefined }} />
      </button>
      {open_ ? (
        <ul className="card flush list" id={panelId} style={{ marginTop: 8 }}>
          {decided.map((d) => (
            <li key={d.submissionId} className="row">
              <div className="grow">
                <Link className="title" to={paths.payment(d.submissionId)}>
                  {d.displayName}
                </Link>
                <div className="meta">
                  {[d.batchName, d.amount.format(), ago(d.decidedAt, new Date(), t)].join(' · ')}
                </div>
              </div>
              <span className={d.status === 'approved' ? 'chip chip-paid' : 'chip chip-neutral'}>
                {d.status === 'approved'
                  ? t('verify_decision_approved')
                  : t('web_verify_status_rejected')}
              </span>
              <Link className="btn btn-text btn-small" to={open(d.submissionId, 'change')}>
                {t('verify_change_decision')}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
