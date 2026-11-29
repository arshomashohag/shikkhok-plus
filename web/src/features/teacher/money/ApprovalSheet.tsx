/**
 * T4 "Partial · carry forward or waive": approve an amount other than, or
 * as well as, what was reported. The web counterpart of
 * `ApprovalSheetView.kt`, including the case the first web slice refused:
 * a payment shared by several children, where the teacher names the child
 * who carries a shortfall or receives the extra as credit.
 */
import { useId, useState } from 'react'
import type { Schemas } from '../../../api/endpoints'
import { formatMonthYear } from '../../../core/format'
import { useT } from '../../../i18n/i18n'
import { Sheet } from '../../../ui/components'
import { WarningIcon } from '../../../ui/icons'
import type { PaymentReview } from '../mappers'
import { coveredMonths } from './decide'
import {
  REVIEW_NOTE_MAX,
  sheetBody,
  sheetState,
  typeAmount,
  type Disposition,
  type SheetInput,
} from './review'

export function ApprovalSheet({
  review,
  initial,
  correcting,
  busy,
  errorText,
  onClose,
  onConfirm,
}: {
  review: PaymentReview
  initial: SheetInput
  correcting: boolean
  busy: boolean
  /** The server's refusal of the last attempt, already in words. */
  errorText: string | null
  onClose: () => void
  onConfirm: (body: Schemas['PaymentApprovalRequest'], received: string) => void
}) {
  const { t, lang } = useT()
  const [input, setInput] = useState<SheetInput>(initial)
  const state = sheetState(review, input)
  const body = sheetBody(review, input, correcting)
  const amountId = useId()
  const difference = state.shownDifference?.format() ?? null
  // Anything changed from how the sheet opened is the teacher's typing.
  const dirty = JSON.stringify(input) !== JSON.stringify(initial)

  const comparison =
    state.side === 'exact'
      ? t('verify_line_exact')
      : state.side === 'short'
        ? difference
          ? t('verify_line_short', difference)
          : t('verify_line_short_plain')
        : state.side === 'over'
          ? difference
            ? t('verify_line_over', difference)
            : t('verify_line_over_plain')
          : null

  const childHeading =
    state.side === 'over'
      ? t('verify_credit_to')
      : input.disposition === 'waived'
        ? t('verify_waive_for')
        : difference
          ? t('verify_carry_onto', difference)
          : t('verify_carry_onto_plain')

  const choose = (disposition: Disposition) => setInput((i) => ({ ...i, disposition }))

  return (
    <Sheet
      title={
        state.side === 'short' && state.received
          ? t('verify_sheet_title_partial', state.received.format(), review.owedTogether.format())
          : t('verify_sheet_title')
      }
      subtitle={t('verify_sheet_sub', review.batchName)}
      onClose={onClose}
      dirty={dirty}
    >
      {errorText ? (
        <div className="banner error" role="alert">
          <WarningIcon />
          <span>{errorText}</span>
        </div>
      ) : null}

      <dl className="money-lines">
        {review.children.map((c) => (
          <div key={c.enrollmentId}>
            <dt>{t('verify_child_line', c.displayName, formatMonthYear(c.period, lang))}</dt>
            <dd className="amount">{c.owed.format()}</dd>
          </div>
        ))}
        <div className="money-lines-total">
          <dt>{t('verify_owed_together')}</dt>
          <dd className="amount">{review.owedTogether.format()}</dd>
        </div>
      </dl>

      <div className="field">
        <label htmlFor={amountId}>{t('verify_received_amount')}</label>
        <div className="money-input">
          <span aria-hidden="true">৳</span>
          <input
            id={amountId}
            inputMode="decimal"
            autoComplete="off"
            value={input.typed}
            onChange={(e) => setInput((i) => typeAmount(review, i, e.target.value))}
            aria-invalid={input.typed !== '' && state.received === null ? true : undefined}
            aria-describedby={`${amountId}-state ${amountId}-help`}
          />
        </div>
        {input.typed !== '' && state.received === null ? (
          <span className="field-error" id={`${amountId}-state`}>
            {t('fee_invalid')}
          </span>
        ) : comparison ? (
          <span
            id={`${amountId}-state`}
            className={state.side === 'exact' ? 'meta accent' : 'meta danger'}
          >
            {comparison}
          </span>
        ) : null}
        <span className="help" id={`${amountId}-help`}>
          {t('web_verify_received_help', review.totalAmount.format())}
        </span>
      </div>

      {state.needsDisposition ? (
        <DispositionChoice
          value={input.disposition}
          difference={difference}
          months={coveredMonths(review, lang)}
          onChoose={choose}
        />
      ) : null}

      {state.needsChild ? (
        <fieldset className="field">
          <legend>{childHeading}</legend>
          {review.children.map((c) => (
            <label key={c.enrollmentId} className="choice">
              <input
                type="radio"
                name="bearer"
                checked={input.childId === c.enrollmentId}
                onChange={() => setInput((i) => ({ ...i, childId: c.enrollmentId }))}
              />
              <span>
                <span className="title">{c.displayName}</span>
                <br />
                <span className="meta">
                  {t(
                    'verify_marked_paid',
                    review.children
                      .filter((o) => o.enrollmentId !== c.enrollmentId)
                      .map((o) => o.displayName)
                      .join(', '),
                  )}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}

      <div className="field">
        <label htmlFor={`${amountId}-note`}>{t('verify_note_to_them')}</label>
        <textarea
          id={`${amountId}-note`}
          aria-describedby={`${amountId}-note-help`}
          maxLength={REVIEW_NOTE_MAX}
          value={input.note}
          onChange={(e) => setInput((i) => ({ ...i, note: e.target.value }))}
        />
        <span className="help" id={`${amountId}-note-help`}>
          {t('verify_reject_reason_count', input.note.length, REVIEW_NOTE_MAX)}
        </span>
      </div>

      <div className="button-row">
        <button
          type="button"
          className="btn btn-primary btn-money"
          disabled={body === null || busy}
          onClick={() => body && state.received && onConfirm(body, state.received.format())}
        >
          {t('verify_partial_confirm', state.received?.format() ?? input.typed)}
        </button>
        <button type="button" className="btn btn-text btn-money" onClick={onClose}>
          {t('action_cancel')}
        </button>
      </div>
    </Sheet>
  )
}

/**
 * Keep it owed or waive: the question a short amount must answer [BR5.4].
 * Neither is preselected, because the two have opposite consequences for
 * the family. Shared by this sheet and the "Record payment" sheet, so the
 * teacher reads the same choice in the same words on both.
 *
 * The words are the server's rule (`app/fees/verification.py`): keeping
 * it owed writes nothing and leaves each month's shortfall on that month,
 * settled oldest first by the next payment; waiving forgives the
 * shortfall in every unpaid month, each on its own month. The amount is
 * named only when the server has said what it is.
 */
export function DispositionChoice({
  value,
  difference,
  months,
  onChoose,
}: {
  value: Disposition | null
  /** The shortfall in words, when the server has said what it is. */
  difference: string | null
  /** The unpaid months it applies to, with their years, when known. */
  months?: string
  onChoose: (disposition: Disposition) => void
}) {
  const { t } = useT()
  const name = useId()
  const waive = difference
    ? months
      ? t('web_money_waive_amount_months', difference, months)
      : t('web_money_waive_amount', difference)
    : months
      ? t('web_money_waive_months', months)
      : t('web_money_waive')
  return (
    <fieldset className="field">
      <legend>
        {difference ? t('web_money_still_owed_amount', difference) : t('web_money_still_owed')}
      </legend>
      <label className="choice">
        <input
          type="radio"
          name={name}
          checked={value === 'carried'}
          onChange={() => onChoose('carried')}
        />
        <span>
          <span className="title">{t('web_money_keep_owed')}</span>
          <br />
          <span className="meta">
            {difference
              ? t('verify_carry_forward_amount', difference)
              : t('verify_carry_forward_body')}
          </span>
        </span>
      </label>
      <label className="choice">
        <input
          type="radio"
          name={name}
          checked={value === 'waived'}
          onChange={() => onChoose('waived')}
        />
        <span>
          <span className="title">{waive}</span>
          <br />
          <span className="meta">{t('web_money_waive_body')}</span>
        </span>
      </label>
    </fieldset>
  )
}
