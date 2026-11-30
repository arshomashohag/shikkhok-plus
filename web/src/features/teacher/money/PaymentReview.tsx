/**
 * One payment: everything the teacher needs to decide it, the decision,
 * and — once decided — "Change decision…", which says what changing it
 * does and then re-opens the controls with `correcting: true`
 * (`PaymentReviewScreen.kt`).
 *
 * **The match checks come before the details**, and the buttons follow
 * the server's flags: a payment that matches leads with "Approve ৳1,200";
 * a short one with "Approve part…", which opens the approval sheet; a
 * reused transaction ID with the red "Reject as duplicate…", approving it
 * being the deliberate "Approve anyway", which asks first.
 *
 * **Controls appear only on a freshly loaded payment.** A refresh that
 * failed keeps the facts on screen and hides every decision button, and
 * a decision someone else recorded meanwhile (`PAYMENT_ALREADY_DECIDED`)
 * re-reads the payment and says so rather than overwriting it.
 *
 * `?act=approve` opens the approval sheet on arrival, `?act=reject` the
 * rejection and `?act=change` the "Change this decision?" question; none
 * sends anything without the teacher's own click.
 */
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import type { Schemas } from '../../../api/endpoints'
import { ApiError } from '../../../api/errors'
import { ago, formatMonthYear, formatPhone, formatShortDate, initial } from '../../../core/format'
import { useResource } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import { Avatar, ErrorCard, Loading, Snackbar, StaleBanner, TopBar } from '../../../ui/components'
import { WarningIcon } from '../../../ui/icons'
import { reviewName } from '../mappers'
import { paths, seatState } from '../paths'
import { readPayment, approvePayment, rejectPayment } from './api'
import { ApprovalSheet } from './ApprovalSheet'
import {
  AnywayConfirm,
  Checks,
  RedecideConfirm,
  RejectSheet,
  primaryAction,
  usePrimaryLabel,
} from './decide'
import { formatDateTime } from './format'
import {
  ALREADY_DECIDED_CODE,
  asReportedBody,
  canDecide,
  mapPaymentDetail,
  openSheet,
  purposeFields,
  rejectionBody,
  samePurpose,
  type PaymentDetail,
  type PaymentFor,
  type SheetInput,
} from './review'

export function PaymentReviewScreen() {
  const { submissionId = '' } = useParams()
  const [search, setSearch] = useSearchParams()
  const { t, message } = useT()
  const primaryLabel = usePrimaryLabel()
  // 'monthly' or a fee id while the teacher is trying another purpose;
  // the server measures the payment against it and writes nothing.
  const [preview, setPreview] = useState<string | null>(null)
  const { resource, reload } = useResource(
    (signal) => readPayment(submissionId, preview, signal).then(mapPaymentDetail),
    [submissionId, preview],
  )
  // The payment as the last write returned it, until the next read.
  const [written, setWritten] = useState<PaymentDetail | null>(null)
  const [correcting, setCorrecting] = useState(false)
  const [sheet, setSheet] = useState<SheetInput | null>(null)
  const [rejecting, setRejecting] = useState(false)
  const [asking, setAsking] = useState<'anyway' | 'redecide' | null>(null)
  const [busy, setBusy] = useState(false)
  const [errorText, setErrorText] = useState<string | null>(null)
  const [snack, setSnack] = useState<string | null>(null)
  const dismissSnack = useCallback(() => setSnack(null), [])

  const loaded = resource.state === 'loaded' ? resource : null
  const detail = written ?? loaded?.data ?? null
  const fresh = loaded !== null && loaded.error === null && !loaded.refreshing
  const deciding = detail !== null && fresh && canDecide(detail, correcting)

  // A new read replaces whatever the last write returned.
  useEffect(() => {
    setWritten(null)
  }, [loaded?.loadedAt])

  // Arriving with ?act= opens the matching control once, never sends.
  const act = search.get('act')
  useEffect(() => {
    if (!act || !detail || !fresh) return
    if (act === 'change') {
      if (detail.status !== 'pending') setAsking('redecide')
    } else if (deciding) {
      if (act === 'approve') setSheet(openSheet(detail))
      if (act === 'reject') setRejecting(true)
    }
    setSearch({}, { replace: true })
  }, [act, detail, fresh, deciding, setSearch])

  async function write(
    send: () => Promise<Schemas['PaymentReviewResponse']>,
    done: (d: PaymentDetail) => string,
  ) {
    setBusy(true)
    setErrorText(null)
    try {
      const decided = mapPaymentDetail(await send())
      setWritten(decided)
      setSheet(null)
      setRejecting(false)
      setAsking(null)
      setCorrecting(false)
      setPreview(null)
      setSnack(done(decided))
    } catch (e) {
      const error = e instanceof ApiError ? e : null
      setErrorText(
        error?.offline ? t('web_verify_offline') : message(error?.messageKey ?? 'error.unexpected'),
      )
      setAsking(null)
      if (error?.code === ALREADY_DECIDED_CODE) {
        setSheet(null)
        setRejecting(false)
        setCorrecting(false)
        reload()
      }
    } finally {
      setBusy(false)
    }
  }

  /** Approve as reported where the server says it matches; else the sheet asks. */
  const approve = (d: PaymentDetail) => {
    const body = asReportedBody(d, '', correcting)
    if (body) {
      void write(
        () => approvePayment(d.submissionId, { ...body, ...purposeFields(preview) }),
        (x) => t('payments_approved', x.totalAmount.format(), reviewName(x)),
      )
    } else {
      setErrorText(null)
      setSheet(openSheet(d))
    }
  }

  const openPart = (d: PaymentDetail) => {
    setErrorText(null)
    setSheet(openSheet(d))
  }

  const decided = detail !== null && detail.status !== 'pending'
  const title = decided ? t('verify_detail_title_decided') : t('verify_detail_title')

  if (resource.state === 'loading') {
    return (
      <>
        <TopBar title={title} subtitle={t('verify_checking')} back={paths.verify()} />
        <Loading rows={4} />
      </>
    )
  }
  if (resource.state === 'failed' || !detail) {
    return (
      <>
        <TopBar title={title} back={paths.verify()} />
        {resource.state === 'failed' ? (
          <ErrorCard
            title={t('verify_detail_load_failed')}
            error={resource.error}
            onRetry={reload}
          />
        ) : null}
      </>
    )
  }

  const action = primaryAction(detail)
  const seat = detail.children.length === 1 ? detail.children[0] : undefined
  const seatLink = seat ? (
    <Link
      className="btn btn-text btn-money"
      to={paths.seatFees(seat.enrollmentId)}
      state={seatState(seat.displayName, detail.batchName)}
    >
      {t('web_verify_open_seat')}
    </Link>
  ) : null

  return (
    <>
      <TopBar title={title} back={paths.verify()} />
      {loaded?.error ? <StaleBanner error={loaded.error} loadedAt={loaded.loadedAt} /> : null}

      <div className="money-detail">
        <Summary detail={detail} />

        {deciding && (detail.options.length > 0 || detail.requested !== null) ? (
          <PurposeCard
            detail={detail}
            busy={busy || resource.state !== 'loaded' || loaded?.refreshing === true}
            onChoose={(choice) => {
              setErrorText(null)
              setPreview(choice?.id ?? 'monthly')
            }}
          />
        ) : null}

        <Checks review={detail} />
        <Facts detail={detail} />

        {decided && !deciding ? <Decision detail={detail} /> : null}
      </div>

      {errorText && !sheet && !rejecting ? (
        <div className="banner error" role="alert" style={{ marginTop: 12 }}>
          <WarningIcon />
          <span>{errorText}</span>
        </div>
      ) : null}

      {deciding ? (
        <div className="action-bar money-actions">
          {action === 'reject-duplicate' ? (
            <>
              <button
                type="button"
                className="btn btn-destructive btn-money"
                disabled={busy}
                onClick={() => setRejecting(true)}
              >
                {primaryLabel(detail)}
              </button>
              <div className="money-actions-row">
                <button
                  type="button"
                  className="btn btn-outline btn-money"
                  disabled={busy}
                  onClick={() => setAsking('anyway')}
                >
                  {t('web_verify_approve_anyway_amount', detail.totalAmount.format())}
                </button>
                <button
                  type="button"
                  className="btn btn-text btn-money"
                  disabled={busy}
                  onClick={() => openPart(detail)}
                >
                  {t('web_verify_approve_part')}
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-primary btn-money"
                disabled={busy}
                onClick={() => (action === 'approve' ? approve(detail) : openPart(detail))}
              >
                {primaryLabel(detail)}
              </button>
              <div className="money-actions-row">
                {action === 'approve' ? (
                  <button
                    type="button"
                    className="btn btn-text btn-money"
                    disabled={busy}
                    onClick={() => openPart(detail)}
                  >
                    {t('web_verify_approve_part')}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-text btn-money money-danger-text"
                  disabled={busy}
                  onClick={() => setRejecting(true)}
                >
                  {t('web_verify_reject_open')}
                </button>
                {action !== 'approve' ? seatLink : null}
              </div>
            </>
          )}
        </div>
      ) : decided ? (
        <div className="action-bar money-actions">
          {fresh ? (
            <button
              type="button"
              className="btn btn-outline btn-money"
              onClick={() => {
                setErrorText(null)
                setAsking('redecide')
              }}
            >
              {t('verify_change_decision')}
            </button>
          ) : null}
          {seatLink}
        </div>
      ) : null}

      {sheet ? (
        <ApprovalSheet
          review={detail}
          initial={sheet}
          correcting={correcting}
          busy={busy}
          errorText={errorText}
          onClose={() => setSheet(null)}
          onConfirm={(body, received) =>
            void write(
              () => approvePayment(detail.submissionId, { ...body, ...purposeFields(preview) }),
              (x) => t('payments_approved', received, reviewName(x)),
            )
          }
        />
      ) : null}

      {rejecting ? (
        <RejectSheet
          review={detail}
          busy={busy}
          errorText={errorText}
          onClose={() => setRejecting(false)}
          onConfirm={(text) =>
            void write(
              () => rejectPayment(detail.submissionId, rejectionBody(text, correcting)),
              (x) => t('web_verify_toast_rejected', reviewName(x), x.totalAmount.format()),
            )
          }
        />
      ) : null}

      {asking === 'anyway' ? (
        <AnywayConfirm
          review={detail}
          busy={busy}
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null)
            approve(detail)
          }}
        />
      ) : null}

      {asking === 'redecide' && detail.status !== 'pending' ? (
        <RedecideConfirm
          status={detail.status}
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            const was = detail.status
            setAsking(null)
            setErrorText(null)
            setCorrecting(true)
            if (was === 'approved') setRejecting(true)
            else setSheet(openSheet(detail))
          }}
        />
      ) : null}

      {snack ? <Snackbar text={snack} onDismiss={dismissSnack} /> : null}
    </>
  )
}

/** The label one "payment for" choice reads as. */
function useForLabel(): (choice: PaymentFor) => string {
  const { t } = useT()
  return (choice) => choice?.label ?? t('payment_for_monthly')
}

/**
 * "Payment for": the monthly fee and every extra fee each covered child
 * was charged. Choosing one re-reads the payment measured against it, so
 * "matches" or "short" is always the server's answer for what is chosen.
 */
function PurposeCard({
  detail,
  busy,
  onChoose,
}: {
  detail: PaymentDetail
  busy: boolean
  onChoose: (choice: PaymentFor) => void
}) {
  const { t, lang } = useT()
  const label = useForLabel()
  const choices: PaymentFor[] = [null, ...detail.options]
  return (
    <section className="card" aria-labelledby="payment-for-title">
      <h2 className="label" id="payment-for-title">
        {t('payment_for_title')}
      </h2>
      <div className="list" role="radiogroup" aria-labelledby="payment-for-title">
        {choices.map((choice) => {
          const on = samePurpose(choice, detail.appliedTo)
          return (
            <label key={choice?.id ?? 'monthly'} className="row" style={{ cursor: 'pointer' }}>
              <input
                type="radio"
                name="payment-for"
                checked={on}
                disabled={busy}
                onChange={() => onChoose(choice)}
              />
              <span className="grow">
                <span className="title">{label(choice)}</span>
                {choice ? (
                  <span className="meta">
                    {' '}
                    · {t('extra_fees_due', formatShortDate(choice.dueOn, lang))}
                  </span>
                ) : null}
              </span>
              {samePurpose(choice, detail.requested) ? (
                <span className="chip chip-neutral">{t('payment_for_family_chose')}</span>
              ) : null}
            </label>
          )
        })}
      </div>
      {samePurpose(detail.appliedTo, detail.requested) ? null : (
        <p className="meta" role="status">
          {t('payment_for_changed', label(detail.appliedTo), label(detail.requested))}
        </p>
      )}
    </section>
  )
}

function StatusChip({ status }: { status: PaymentDetail['status'] }) {
  const { t } = useT()
  if (status === 'approved')
    return <span className="chip chip-paid">{t('verify_decision_approved')}</span>
  if (status === 'rejected')
    return <span className="chip chip-due">{t('verify_decision_rejected')}</span>
  return <span className="chip chip-verifying">{t('verify_decision_pending')}</span>
}

function Summary({ detail }: { detail: PaymentDetail }) {
  const { t, lang } = useT()
  const label = useForLabel()
  const name = reviewName(detail)
  const forLine =
    detail.appliedTo === null && detail.requested === null
      ? null
      : samePurpose(detail.appliedTo, detail.requested)
        ? t('payment_for_applied', label(detail.appliedTo))
        : t('payment_for_applied_instead', label(detail.appliedTo), label(detail.requested))
  const channel = detail.method.kind === 'cash' ? t('verify_method_cash') : detail.channelLabel
  const sentBy =
    detail.submitterRole === 'guardian'
      ? t('web_verify_sent_by_guardian')
      : detail.submitterRole === 'student'
        ? t('web_verify_sent_by_student')
        : null
  const over = [sentBy, channel].filter(Boolean).join(' · ')
  // One child: the per-child line would only repeat the amount above.
  const lines = detail.children.length > 1 || detail.status === 'approved'
  return (
    <section className="card" aria-label={name}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <Avatar letter={initial(name)} />
        <div className="grow">
          <div className="title">{name}</div>
          <div className="meta">{detail.batchName}</div>
          {forLine ? <div className="meta">{forLine}</div> : null}
        </div>
        <StatusChip status={detail.status} />
      </div>
      {over ? (
        <p className="label" style={{ margin: '12px 0 0' }}>
          {over}
        </p>
      ) : null}
      <div className="hero-amount" style={{ marginTop: over ? 0 : 12 }}>
        {detail.totalAmount.format()}
      </div>
      {lines ? (
        <dl className="money-lines" style={{ marginTop: 12 }}>
          {detail.children.map((c) => {
            const approved = detail.approved[c.enrollmentId]
            return (
              <div key={c.enrollmentId}>
                <dt>{t('verify_child_line', c.displayName, formatMonthYear(c.period, lang))}</dt>
                <dd className="amount">
                  {c.owed.format()}
                  {approved && detail.status === 'approved' ? (
                    <span className="meta">
                      {' '}
                      · {t('web_money_approved_amount', approved.format())}
                    </span>
                  ) : null}
                </dd>
              </div>
            )
          })}
          <div className="money-lines-total">
            <dt>{t('verify_owed_together')}</dt>
            <dd className="amount">{detail.owedTogether.format()}</dd>
          </div>
        </dl>
      ) : null}
    </section>
  )
}

function Facts({ detail }: { detail: PaymentDetail }) {
  const { t, lang } = useT()
  const sender = detail.submitterPhone ? formatPhone(detail.submitterPhone) : null
  const provider = detail.method.provider ?? ''
  const method =
    detail.method.kind === 'mobile'
      ? t('verify_method_mobile', provider, formatPhone(detail.method.number ?? ''))
      : detail.method.kind === 'bank'
        ? t('verify_method_bank', provider, detail.method.number ?? '')
        : detail.method.kind === 'cash'
          ? t('verify_method_cash')
          : provider
  return (
    <section className="card" aria-labelledby="payment-details-title">
      <h2 className="label" id="payment-details-title">
        {t('web_verify_details')}
      </h2>
      <dl className="kv" style={{ marginTop: 8 }}>
        {sender ? (
          <>
            <dt>{t('verify_sent_by')}</dt>
            <dd>
              {detail.submitterRole === 'guardian'
                ? t('verify_from_guardian', sender)
                : detail.submitterRole === 'student'
                  ? t('verify_from_student', sender)
                  : sender}
            </dd>
          </>
        ) : null}
        <dt>{t('verify_method')}</dt>
        <dd>{method}</dd>
        {detail.transactionId ? (
          <>
            <dt>{t('verify_transaction_id')}</dt>
            <dd className="mono">{detail.transactionId}</dd>
          </>
        ) : null}
        {detail.fromAccount ? (
          <>
            <dt>{t('verify_paid_from')}</dt>
            <dd>{detail.fromAccount}</dd>
          </>
        ) : null}
        <dt>{t('verify_paid_on')}</dt>
        <dd>{formatShortDate(detail.paidOn, lang)}</dd>
        <dt>{t('verify_submitted')}</dt>
        <dd>
          {formatDateTime(detail.submittedAt, lang)} · {ago(detail.submittedAt, new Date(), t)}
        </dd>
        {detail.payerNote ? (
          <>
            <dt>{t('verify_their_note')}</dt>
            <dd>{detail.payerNote}</dd>
          </>
        ) : null}
      </dl>
    </section>
  )
}

function Decision({ detail }: { detail: PaymentDetail }) {
  const { t, lang } = useT()
  const rejected = detail.status === 'rejected'
  return (
    <section className="card">
      {detail.decidedAt ? (
        <div className="title">
          {t(
            rejected ? 'verify_decided_by_you_rejected' : 'verify_decided_by_you_approved',
            formatDateTime(detail.decidedAt, lang),
          )}
        </div>
      ) : null}
      {detail.decisionNote ? <p style={{ margin: '8px 0 0' }}>“{detail.decisionNote}”</p> : null}
      {rejected ? <p className="meta">{t('verify_rejected_help')}</p> : null}
    </section>
  )
}
