/**
 * "Record payment": the teacher records money received by hand for one
 * seat. The web counterpart of `RecordPaymentSheetView.kt`.
 *
 * The amount starts at what the server says is owed; channel defaults to
 * cash; the date received defaults to today in Dhaka and is sent only when
 * the teacher picks another day (the server refuses a day in the future
 * and one long before the seat began). The keep-or-waive question is the
 * approval sheet's own ({@link DispositionChoice}), asked only when the
 * typed amount is below what is owed. One retry key per opened sheet, so
 * a resend after a lost response is replayed by the server rather than
 * recorded twice. A failed save keeps everything typed and says why.
 */
import { useId, useState } from 'react'
import { ApiError } from '../../../api/errors'
import type { Money } from '../../../core/money'
import { useT } from '../../../i18n/i18n'
import { Sheet } from '../../../ui/components'
import { WarningIcon } from '../../../ui/icons'
import { mutationId } from '../classes/api'
import { recordPayment } from './api'
import { DispositionChoice } from './ApprovalSheet'
import { dhakaToday } from './format'
import {
  CASH,
  RECORD_CHANNELS,
  RECORD_NOTE_MAX,
  RECORD_REFERENCE_MAX,
  openRecord,
  recordBody,
  recordState,
  typeRecordAmount,
  type RecordInput,
} from './record'

export function RecordPaymentSheet({
  enrollmentId,
  name,
  owed,
  months,
  extraFeeId,
  onClose,
  onRecorded,
}: {
  enrollmentId: string
  /** The seat's display name, for the subtitle. */
  name?: string
  /** What the seat owes now, as the server computed it. */
  owed: Money
  /** The unpaid months, with their years, as the server reported them. */
  months?: string
  /** Record it against this exam or other fee rather than the months. */
  extraFeeId?: string
  onClose: () => void
  /** Called with the amount recorded, in words, once the server accepted it. */
  onRecorded: (amount: string) => void
}) {
  const { t, message } = useT()
  const [opened] = useState<RecordInput>(() => openRecord(owed, mutationId()))
  const [input, setInput] = useState<RecordInput>(opened)
  const [today] = useState(dhakaToday)
  // Anything changed from how the sheet opened is the teacher's typing.
  const dirty = JSON.stringify(input) !== JSON.stringify(opened)
  const [busy, setBusy] = useState(false)
  const [errorText, setErrorText] = useState<string | null>(null)
  const id = useId()
  const state = recordState(owed, input)
  const body = recordBody(owed, input, extraFeeId)
  const invalid = input.typed !== '' && state.received === null
  const blank = input.typed.trim() === ''

  const comparison =
    state.side === 'exact'
      ? t('verify_line_exact')
      : state.side === 'short'
        ? t('verify_line_short_plain')
        : state.side === 'over'
          ? t('verify_line_over_plain')
          : null

  /** Why the confirm button is held back, in words, linked to it. */
  const blocked =
    body !== null
      ? null
      : invalid || blank
        ? t('web_record_needs_amount')
        : state.needsDisposition && input.disposition === null
          ? t('fees_verification_disposition_required')
          : null

  async function confirm() {
    if (!body || !state.received) return
    setBusy(true)
    setErrorText(null)
    try {
      await recordPayment(enrollmentId, body)
      onRecorded(state.received.format())
    } catch (e) {
      const error = e instanceof ApiError ? e : null
      setErrorText(
        error?.offline
          ? t('web_money_offline_nothing_changed')
          : message(error?.messageKey ?? 'error.unexpected'),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title={t('fees_record_title')} subtitle={name} onClose={onClose} dirty={dirty}>
      {errorText ? (
        <div className="banner error" role="alert">
          <WarningIcon />
          <span>{errorText}</span>
        </div>
      ) : null}

      <p className="meta" style={{ marginTop: 0 }}>
        {months
          ? t('web_record_owed_months', owed.format(), months)
          : t('fees_record_owed', owed.format())}
      </p>

      <div className="field">
        <label htmlFor={`${id}-amount`}>{t('verify_received_amount')}</label>
        <div className="money-input">
          <span aria-hidden="true">৳</span>
          <input
            id={`${id}-amount`}
            inputMode="decimal"
            autoComplete="off"
            value={input.typed}
            onChange={(e) => setInput((i) => typeRecordAmount(owed, i, e.target.value))}
            aria-invalid={invalid ? true : undefined}
            aria-describedby={`${id}-amount-state ${id}-amount-help`}
          />
        </div>
        {invalid ? (
          <span className="field-error" id={`${id}-amount-state`}>
            {t('fee_invalid')}
          </span>
        ) : comparison ? (
          <span
            id={`${id}-amount-state`}
            className={state.side === 'exact' ? 'meta accent' : 'meta danger'}
          >
            {comparison}
          </span>
        ) : null}
        <span className="help" id={`${id}-amount-help`}>
          {owed.isZero()
            ? t('web_record_amount_help_blank')
            : t('web_record_amount_help', owed.format())}
        </span>
      </div>

      <fieldset className="field">
        <legend>{t('fees_record_channel')}</legend>
        <div className="chips">
          {RECORD_CHANNELS.map((channel) => (
            <label key={channel} className="chip chip-filter record-channel">
              <input
                type="radio"
                name={`${id}-channel`}
                value={channel}
                checked={input.channel === channel}
                onChange={() => setInput((i) => ({ ...i, channel }))}
              />
              {channel === CASH ? t('fees_record_channel_cash') : channel}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="form-2">
        <div className="field">
          <label htmlFor={`${id}-date`}>{t('web_record_date')}</label>
          <input
            id={`${id}-date`}
            type="date"
            max={today}
            value={input.paidOn ?? today}
            aria-describedby={`${id}-date-help`}
            onChange={(e) => {
              const day = e.target.value
              setInput((i) => ({ ...i, paidOn: day === '' || day === today ? null : day }))
            }}
          />
          <span className="help" id={`${id}-date-help`}>
            {t('web_record_date_help')}
          </span>
        </div>
        <div className="field">
          <label htmlFor={`${id}-reference`}>{t('fees_record_reference')}</label>
          <input
            id={`${id}-reference`}
            autoComplete="off"
            maxLength={RECORD_REFERENCE_MAX}
            value={input.reference}
            onChange={(e) => setInput((i) => ({ ...i, reference: e.target.value }))}
          />
        </div>
      </div>

      {state.needsDisposition ? (
        <DispositionChoice
          value={input.disposition}
          difference={null}
          months={months}
          onChoose={(disposition) => setInput((i) => ({ ...i, disposition }))}
        />
      ) : null}

      <div className="field">
        <label htmlFor={`${id}-note`}>{t('fees_record_note')}</label>
        <textarea
          id={`${id}-note`}
          maxLength={RECORD_NOTE_MAX}
          value={input.note}
          onChange={(e) => setInput((i) => ({ ...i, note: e.target.value }))}
        />
      </div>

      <div className="button-row">
        <button
          type="button"
          className="btn btn-primary btn-money"
          disabled={body === null || busy}
          aria-describedby={blocked ? `${id}-blocked` : undefined}
          onClick={() => void confirm()}
        >
          {t('fees_record_confirm', state.received?.format() ?? input.typed)}
        </button>
        <button type="button" className="btn btn-text btn-money" onClick={onClose}>
          {t('action_cancel')}
        </button>
      </div>
      {blocked ? (
        <p className="meta" id={`${id}-blocked`}>
          {blocked}
        </p>
      ) : (
        <p className="meta">{t('web_record_family_sees')}</p>
      )}
    </Sheet>
  )
}
