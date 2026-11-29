/**
 * The pieces a payment decision is made of, shared by the queue
 * (`Verify.tsx`) and the payment itself (`PaymentReview.tsx`), so the
 * teacher reads the same checks, the same button words and the same
 * confirmations wherever they decide.
 *
 * **Every flag here is the server's.** Which button is the filled one
 * follows `comparison` and `duplicate_of` as the server sent them; the
 * amounts on the buttons are the server's strings. Nothing is compared
 * or computed here.
 */
import { useId, useState } from 'react'
import { formatMonthYear, formatShortDate, type Lang } from '../../../core/format'
import { useT } from '../../../i18n/i18n'
import { Sheet } from '../../../ui/components'
import { CheckCircleIcon, WarningIcon } from '../../../ui/icons'
import { reviewName, type PaymentReview } from '../mappers'
import { REVIEW_NOTE_MAX } from './review'

/** What the filled button does for this payment, by the server's flags. */
export type PrimaryAction = 'reject-duplicate' | 'approve' | 'approve-part' | 'approve-over'

export function primaryAction(review: PaymentReview): PrimaryAction {
  if (review.duplicateOf) return 'reject-duplicate'
  if (review.comparison === 'matches') return 'approve'
  return review.comparison === 'short' ? 'approve-part' : 'approve-over'
}

/** The months a payment covers, each with its year: "Oct 2026, Nov 2026". */
export function coveredMonths(review: PaymentReview, lang: Lang): string {
  const periods = [...new Set(review.children.map((c) => c.period.slice(0, 7)))].sort()
  return periods.map((p) => formatMonthYear(p, lang)).join(', ')
}

/** The filled button's words: the amount is always in them. */
export function usePrimaryLabel(): (review: PaymentReview) => string {
  const { t } = useT()
  return (review) => {
    const amount = review.totalAmount.format()
    switch (primaryAction(review)) {
      case 'reject-duplicate':
        return t('web_verify_reject_duplicate')
      case 'approve':
        return t('web_verify_approve_amount', amount)
      case 'approve-part':
        return t('web_verify_approve_part_amount', amount)
      case 'approve-over':
        return t('web_verify_approve_over', amount)
    }
  }
}

/** One line for a queue row: the check that matters most, in words. */
export function useCheckLine(): (review: PaymentReview) => string {
  const { t, lang } = useT()
  return (review) => {
    if (review.duplicateOf) {
      return review.duplicateOf.decidedAt
        ? t('web_verify_check_dup_dated', formatShortDate(review.duplicateOf.decidedAt, lang))
        : t('web_verify_check_dup')
    }
    if (review.comparison === 'matches') {
      return t('web_verify_check_matches', coveredMonths(review, lang))
    }
    return review.comparison === 'short'
      ? t('verify_short', review.difference.format(), review.owedTogether.format())
      : t('verify_over', review.difference.format(), review.owedTogether.format())
  }
}

/**
 * The match checks, shown before the details: how the amount stands
 * against what is owed, and whether the transaction ID was used before.
 */
export function Checks({
  review,
  headingLevel = 2,
}: {
  review: PaymentReview
  headingLevel?: 2 | 3
}) {
  const { t, lang } = useT()
  const headingId = useId()
  const months = coveredMonths(review, lang)
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  const amountOk = review.comparison === 'matches'
  const dup = review.duplicateOf
  return (
    <section className="card money-checks" aria-labelledby={headingId}>
      <Heading id={headingId} className="label">
        {t('web_verify_checks')}
      </Heading>
      <ul className="money-check-list">
        <li className={amountOk ? 'ok' : 'warn'}>
          {amountOk ? <CheckCircleIcon size={20} /> : <WarningIcon size={20} />}
          <div>
            <p className="title">
              {amountOk
                ? t('web_verify_check_matches_title', months)
                : review.comparison === 'short'
                  ? t('verify_short', review.difference.format(), review.owedTogether.format())
                  : t('verify_over', review.difference.format(), review.owedTogether.format())}
            </p>
            <p className="meta">
              {amountOk
                ? t(
                    'web_verify_check_sent_owed',
                    review.totalAmount.format(),
                    review.owedTogether.format(),
                  )
                : review.comparison === 'short'
                  ? t('web_verify_check_owed_on', months)
                  : t('web_verify_check_over_on', months)}
            </p>
          </div>
        </li>
        {dup ? (
          <li className="bad">
            <WarningIcon size={20} />
            <div>
              <p className="title">{t('web_verify_check_dup_title')}</p>
              <p className="meta">
                {dup.decidedAt
                  ? t(
                      'verify_duplicate_body_dated',
                      dup.displayName,
                      t(`verify_decision_${dup.status}`),
                      dup.amount.format(),
                      formatShortDate(dup.decidedAt, lang),
                    )
                  : t(
                      'verify_duplicate_body',
                      dup.displayName,
                      t(`verify_decision_${dup.status}`),
                      dup.amount.format(),
                    )}
              </p>
            </div>
          </li>
        ) : review.transactionId ? (
          <li className="ok">
            <CheckCircleIcon size={20} />
            <div>
              <p className="title">{t('web_verify_check_trx_new')}</p>
              <p className="meta">{t('verify_no_duplicate')}</p>
            </div>
          </li>
        ) : null}
      </ul>
    </section>
  )
}

/** The quick reasons a rejection may carry; each adds itself to the note. */
const QUICK_REASONS = [
  'web_verify_reason_trx_used',
  'web_verify_reason_not_in_statement',
  'web_verify_reason_amount_differs',
  'web_verify_reason_wrong_seat',
] as const

/**
 * "Reject payment": quick reasons plus a note, both optional. The button
 * names the verb and is red; the way out says "Go back", never a word the
 * rejection itself uses.
 */
export function RejectSheet({
  review,
  busy,
  errorText,
  onClose,
  onConfirm,
}: {
  review: PaymentReview
  busy: boolean
  /** The server's refusal of the last attempt, already in words. */
  errorText: string | null
  onClose: () => void
  onConfirm: (note: string) => void
}) {
  const { t, lang } = useT()
  const id = useId()
  const [picked, setPicked] = useState<string[]>([])
  const [text, setText] = useState('')
  const reasons = picked.map((key) => t(`${key}_note`)).join(' ')
  const note = [reasons, text.trim()].filter(Boolean).join(' ').slice(0, REVIEW_NOTE_MAX)
  const name = reviewName(review)
  const toggle = (key: string) =>
    setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]))
  return (
    <Sheet
      title={review.duplicateOf ? t('web_verify_reject_dup_title') : t('verify_reject_title')}
      onClose={onClose}
      dirty={note !== ''}
    >
      {errorText ? (
        <div className="banner error" role="alert">
          <WarningIcon />
          <span>{errorText}</span>
        </div>
      ) : null}
      <p className="meta" style={{ marginTop: 0 }}>
        {t(
          'web_verify_reject_body',
          name,
          review.totalAmount.format(),
          coveredMonths(review, lang),
        )}
      </p>
      <fieldset className="field">
        <legend>{t('web_verify_reasons')}</legend>
        {review.duplicateOf ? (
          <p className="meta" style={{ marginTop: 0 }}>
            {t('web_verify_reason_suggested', t('web_verify_reason_trx_used'))}
          </p>
        ) : null}
        <div className="chips" role="group" aria-label={t('web_verify_reasons')}>
          {QUICK_REASONS.map((key) => (
            <button
              key={key}
              type="button"
              className="chip chip-filter"
              aria-pressed={picked.includes(key)}
              onClick={() => toggle(key)}
            >
              {t(key)}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor={`${id}-note`}>{t('verify_reject_reason')}</label>
        <textarea
          id={`${id}-note`}
          aria-describedby={`${id}-count`}
          maxLength={REVIEW_NOTE_MAX}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <span className="help" id={`${id}-count`}>
          {t('verify_reject_reason_count', note.length, REVIEW_NOTE_MAX)}
        </span>
      </div>
      <div className="button-row money-stack">
        <button
          type="button"
          className="btn btn-destructive btn-money"
          disabled={busy}
          onClick={() => onConfirm(note)}
        >
          {t('web_verify_reject_payment')}
        </button>
        <button type="button" className="btn btn-text btn-money" onClick={onClose}>
          {t('web_money_go_back')}
        </button>
      </div>
    </Sheet>
  )
}

/**
 * A choice to confirm that is not destructive: the action in the given
 * style, then a way back that has the first focus, so an Enter carried
 * over from the button that opened it decides nothing.
 */
export function ConfirmChoice({
  title,
  body,
  confirmLabel,
  cancelLabel,
  tone = 'primary',
  busy = false,
  onConfirm,
  onCancel,
}: {
  title: string
  body: React.ReactNode
  confirmLabel: string
  cancelLabel: string
  tone?: 'primary' | 'danger'
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <Sheet title={title} onClose={onCancel}>
      <p className="meta" style={{ marginTop: 0 }}>
        {body}
      </p>
      <div className="button-row money-stack">
        <button
          type="button"
          className={
            tone === 'danger' ? 'btn btn-destructive btn-money' : 'btn btn-primary btn-money'
          }
          disabled={busy}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
        <button type="button" className="btn btn-text btn-money" data-autofocus onClick={onCancel}>
          {cancelLabel}
        </button>
      </div>
    </Sheet>
  )
}

/** "Approve a reused TrxID?": asked before a flagged payment is approved. */
export function AnywayConfirm({
  review,
  busy,
  onConfirm,
  onCancel,
}: {
  review: PaymentReview
  busy: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const { t, lang } = useT()
  const dup = review.duplicateOf
  const what = dup
    ? [
        dup.amount.format(),
        t(`verify_decision_${dup.status}`),
        dup.decidedAt ? formatShortDate(dup.decidedAt, lang) : null,
      ]
        .filter(Boolean)
        .join(', ')
    : ''
  return (
    <ConfirmChoice
      title={t('web_verify_anyway_title')}
      body={t('web_verify_anyway_body', review.transactionId ?? '', dup?.displayName ?? '', what)}
      confirmLabel={t('web_verify_approve_anyway_amount', review.totalAmount.format())}
      cancelLabel={t('web_money_go_back')}
      busy={busy}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  )
}

/**
 * "Change this decision?": what changing it does, before anything is
 * re-opened. Re-deciding is the server's `correcting: true`.
 */
export function RedecideConfirm({
  status,
  onConfirm,
  onCancel,
}: {
  status: 'approved' | 'rejected'
  onConfirm: () => void
  onCancel: () => void
}) {
  const { t } = useT()
  return (
    <ConfirmChoice
      title={t('web_verify_redecide_title')}
      body={t('web_verify_redecide_body')}
      confirmLabel={
        status === 'approved' ? t('web_verify_reject_instead') : t('web_verify_approve_instead')
      }
      cancelLabel={
        status === 'approved' ? t('web_verify_keep_approved') : t('web_verify_keep_rejected')
      }
      tone={status === 'approved' ? 'danger' : 'primary'}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  )
}
