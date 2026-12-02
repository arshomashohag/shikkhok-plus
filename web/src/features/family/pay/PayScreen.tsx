/**
 * S3 · Pay, for a student and for a guardian [v2].
 *
 * Three steps, **each in the URL** (`?step=…&method=…`), so the browser's
 * Back goes to the step before and a reload keeps the step:
 *
 * 1. **How will you pay** (`method`): who and what it is for, what the
 *    server says is owed, and the teacher's methods or cash.
 * 2. **Send the money** (`send`, mobile money only): the number and the
 *    amount, each with a Copy button that says when it failed.
 * 3. **Tell your teacher** (`tell`): the transaction ID (mobile), the
 *    account it came from (bank, shown with the bank's details), or, for
 *    cash, that the teacher records it, with a way to say it was handed
 *    over. "Send for checking" lists exactly what is still missing.
 *
 * Then **Sent** says what happens next and links to the payment's line.
 * What was typed lives here, above the steps, so moving between them
 * keeps it; leaving the flow with typed input asks "Discard what you
 * typed?" first.
 *
 * **What is owed is the server's figure** (`/v1/payments/owed`), and it
 * only fills the amount; the person can send any amount. Nothing here
 * adds, subtracts or compares money [TC-9]. Sending needs fresh data and
 * a connection, and a retry of the same payment reuses its mutation id so
 * a lost response can never record the money twice. There is no offline
 * queue [D-9].
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import type { Schemas } from '../../../api/endpoints'
import { ApiError, UNEXPECTED_KEY } from '../../../api/errors'
import { copyText } from '../../../core/codes'
import { formatPhone, formatShortDate } from '../../../core/format'
import { Money } from '../../../core/money'
import { useOnline } from '../../../core/useResource'
import { useT } from '../../../i18n/i18n'
import {
  ConfirmSheet,
  EmptyState,
  ErrorCard,
  FeeChip,
  Loading,
  TopBar,
} from '../../../ui/components'
import { CheckCircleIcon, CircleIcon, ClockIcon, WarningIcon } from '../../../ui/icons'
import { useLeaveGuard } from '../../../ui/leaveGuard'
import { FAMILY_FEES } from '../../../shell/nav'
import { familyPaths, type Reader } from '../reader'
import {
  readGuardianHome,
  readMySeats,
  readOwedTogether,
  readSeatMethods,
  submitPayment,
} from './api'
import {
  attemptFor,
  childPayBatches,
  dhakaToday,
  initialBatch,
  initialSelection,
  joinNames,
  missingFor,
  myPayBatches,
  outcomeOf,
  requestOf,
  suggestedAmount,
  toggleSeat,
  type Missing,
  type PayBatch,
  type PayChoice,
  type PayForm,
  type PaymentAttempt,
  type SentOutcome,
} from './mappers'
import './pay.css'

interface Scope {
  batches: PayBatch[]
  batch: PayBatch
  selected: string[]
  methods: Schemas['PaymentMethodResponse'][]
  teacherName: string | null
}

type Load =
  | { state: 'loading' }
  | { state: 'failed'; error: ApiError }
  | { state: 'none' }
  | { state: 'ready'; scope: Scope }

type Owed =
  | { state: 'loading' }
  | { state: 'failed' }
  | { state: 'loaded'; data: Schemas['OwedTogetherResponse'] }

interface Sent {
  payment: Schemas['PaymentSubmittedResponse']
  reference: string | null
  outcome: SentOutcome
  choice: PayChoice
}

type StepName = 'method' | 'send' | 'tell' | 'sent'

function asApiError(e: unknown): ApiError {
  // eslint-disable-next-line no-console -- a client bug, not a server answer: kept visible to the developer; it logs the thrown error only
  if (!(e instanceof ApiError)) console.error(e)
  return e instanceof ApiError ? e : new ApiError(0, 'UNEXPECTED', UNEXPECTED_KEY, true)
}

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`

const blankForm = (): PayForm => ({
  amount: '',
  paidOn: dhakaToday(),
  transactionId: '',
  fromAccount: '',
  note: '',
})

/** The choice the URL names, if the teacher still offers it. */
function choiceOf(scope: Scope, method: string | null): PayChoice | null {
  if (method === 'cash') return { kind: 'cash' }
  const found = scope.methods.find((m) => m.method_id === method)
  return found ? { kind: 'method', method: found } : null
}

const choiceKey = (c: PayChoice) => (c.kind === 'cash' ? 'cash' : c.method.method_id)
const choiceKind = (c: PayChoice) => (c.kind === 'cash' ? 'cash' : c.method.kind)

export function PayScreen({ reader }: { reader: Reader }) {
  const { seat = '' } = useParams()
  const { t } = useT()
  const navigate = useNavigate()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [nonce, setNonce] = useState(0)
  const [form, setForm] = useState<PayForm>(blankForm)
  const [owed, setOwed] = useState<Owed>({ state: 'loading' })
  // The exam or other fee this payment is for; null is the monthly fee.
  const [forFee, setForFee] = useState<string | null>(null)
  const [feeOptions, setFeeOptions] = useState<Schemas['ExtraFeeRefResponse'][]>([])
  const [picked, setPicked] = useState<string | null>(null)
  const [sent, setSent] = useState<Sent | null>(null)
  const [attempt, setAttempt] = useState<PaymentAttempt | null>(null)

  const scopeFor = useCallback(
    async (batches: PayBatch[], batch: PayBatch, selected: string[]): Promise<Scope> => {
      const first = batch.seats[0]?.enrollmentId ?? ''
      const methods = await readSeatMethods(reader, first)
      return {
        batches,
        batch,
        selected,
        methods: methods.methods,
        teacherName: methods.teacher_display_name ?? batch.teacherName,
      }
    },
    [reader],
  )

  useEffect(() => {
    let live = true
    setLoad({ state: 'loading' })
    ;(async (): Promise<Load> => {
      const batches =
        reader === 'me'
          ? myPayBatches(await readMySeats())
          : childPayBatches(await readGuardianHome())
      const batch = initialBatch(batches, seat)
      if (!batch) return { state: 'none' }
      return {
        state: 'ready',
        scope: await scopeFor(batches, batch, initialSelection(batch, seat)),
      }
    })().then(
      (next) => live && setLoad(next),
      (e: unknown) => live && setLoad({ state: 'failed', error: asApiError(e) }),
    )
    return () => {
      live = false
    }
  }, [reader, seat, scopeFor, nonce])

  const scope = load.state === 'ready' ? load.scope : null
  const selectedKey = scope ? scope.selected.join(',') : ''

  // A different set of children may not share the chosen fee.
  useEffect(() => {
    setForFee(null)
  }, [selectedKey])

  // What the chosen seats owe together, from the server. It fills the
  // amount only while the field is empty or still shows the previous
  // suggestion, so a figure the person typed is never overwritten.
  const owedRef = useRef<Schemas['OwedTogetherResponse'] | null>(null)
  useEffect(() => {
    if (!selectedKey) return
    let live = true
    setOwed({ state: 'loading' })
    readOwedTogether(selectedKey.split(','), forFee).then(
      (o) => {
        if (!live) return
        if (forFee === null) setFeeOptions(o.extra_fee_options ?? [])
        const previous = owedRef.current
        const before = previous ? suggestedAmount(Money.fromWire(previous.owed_together)) : ''
        owedRef.current = o
        setOwed({ state: 'loaded', data: o })
        setForm((f) =>
          f.amount === '' || f.amount === before
            ? { ...f, amount: suggestedAmount(Money.fromWire(o.owed_together)) }
            : f,
        )
      },
      () => {
        // The owed line is a convenience; without it the amount is typed.
        if (live) setOwed({ state: 'failed' })
      },
    )
    return () => {
      live = false
    }
  }, [selectedKey, forFee])

  const suggestion =
    owed.state === 'loaded' ? suggestedAmount(Money.fromWire(owed.data.owed_together)) : ''
  const dirty =
    sent === null &&
    (form.transactionId.trim() !== '' ||
      form.fromAccount.trim() !== '' ||
      form.note.trim() !== '' ||
      (form.amount !== '' && form.amount !== suggestion))
  const here = location.pathname
  const guard = useLeaveGuard(dirty, (p) => p === here)

  const requested = (params.get('step') as StepName | null) ?? 'method'
  const choice = scope ? choiceOf(scope, params.get('method')) : null
  let step: StepName = requested
  if (step === 'sent' && !sent) step = choice ? 'tell' : 'method'
  if ((step === 'send' || step === 'tell') && !choice) step = 'method'
  if (step === 'send' && choice && choiceKind(choice) !== 'mobile') step = 'tell'

  const goTo = (next: StepName, method?: string, replace = false) => {
    const p = new URLSearchParams()
    if (next !== 'method') p.set('step', next)
    if (method) p.set('method', method)
    setParams(p, { replace })
  }

  /** Back one step, or out of the flow from the first. */
  const back = () => {
    if (step === 'method') {
      guard.ask(() => (location.key === 'default' ? navigate(FAMILY_FEES) : navigate(-1)))
    } else if (location.key !== 'default') navigate(-1)
    else if (step === 'tell' && choice && choiceKind(choice) === 'mobile')
      goTo('send', choiceKey(choice), true)
    else goTo('method', choice ? choiceKey(choice) : undefined, true)
  }

  const chooseBatch = async (key: string) => {
    if (!scope) return
    const batch = scope.batches.find((b) => b.key === key)
    if (!batch || batch.key === scope.batch.key) return
    try {
      const next = await scopeFor(scope.batches, batch, initialSelection(batch, null))
      setLoad({ state: 'ready', scope: next })
      setPicked(null)
      setForm(blankForm())
      setAttempt(null)
    } catch (e) {
      setLoad({ state: 'failed', error: asApiError(e) })
    }
  }

  const owedMoney = owed.state === 'loaded' ? Money.fromWire(owed.data.owed_together) : null
  const typed = Money.fromTyped(form.amount)
  const shown =
    typed && !typed.isZero() ? typed : owedMoney && !owedMoney.isZero() ? owedMoney : null

  let title: string
  let subtitle: string | undefined
  if (step === 'sent') {
    title = t('pay_sent_title')
  } else if (step === 'method' || !choice) {
    title =
      owedMoney && !owedMoney.isZero()
        ? t('guardian_pay_amount', owedMoney.format())
        : t('pay_title')
    subtitle = t('web_pay_step_method')
  } else if (choice.kind === 'cash') {
    title = shown ? t('web_pay_title_cash', shown.format()) : t('pay_cash')
    subtitle = scope ? payingFor(scope, t) : undefined
  } else if (choice.method.kind === 'bank') {
    title = shown ? t('web_pay_title_bank', shown.format()) : t('pay_bank_title')
    subtitle = t('web_pay_step_bank')
  } else {
    const provider = choice.method.provider ?? ''
    title = shown
      ? t('web_pay_title_mobile', shown.format(), provider)
      : t('pay_mobile_title', provider)
    subtitle = step === 'send' ? t('web_pay_step_send') : t('web_pay_step_tell')
  }

  let body: React.ReactNode
  if (load.state === 'loading') body = <Loading rows={3} />
  else if (load.state === 'failed')
    body = (
      <ErrorCard title={t('pay_title')} error={load.error} onRetry={() => setNonce((n) => n + 1)} />
    )
  else if (load.state === 'none')
    body = <EmptyState title={t('pay_nothing_title')} body={t('pay_nothing_body')} />
  else if (step === 'sent' && sent)
    body = <SentStep reader={reader} scope={load.scope} sent={sent} />
  else if (step === 'method' || !choice)
    body = (
      <MethodStep
        scope={load.scope}
        owed={owed}
        picked={picked ?? (choice ? choiceKey(choice) : null)}
        onPick={setPicked}
        onBatch={(key) => void chooseBatch(key)}
        onToggle={(s) =>
          setLoad({
            state: 'ready',
            scope: {
              ...load.scope,
              selected: toggleSeat(load.scope.batch, load.scope.selected, s),
            },
          })
        }
        feeOptions={feeOptions}
        forFee={forFee}
        onFee={setForFee}
        onContinue={(key) => {
          const c = choiceOf(load.scope, key)
          if (c) goTo(choiceKind(c) === 'mobile' ? 'send' : 'tell', key)
        }}
      />
    )
  else if (step === 'send' && choice.kind === 'method')
    body = (
      <SendStep
        method={choice.method}
        amount={shown}
        onSent={() => goTo('tell', choiceKey(choice))}
      />
    )
  else
    body = (
      <TellStep
        scope={load.scope}
        choice={choice}
        form={form}
        setForm={setForm}
        forFee={forFee}
        amount={shown}
        attempt={attempt}
        setAttempt={setAttempt}
        onOther={() => goTo('method', choiceKey(choice))}
        onSent={(payment, reference) => {
          setSent({ payment, reference, outcome: outcomeOf(payment.status), choice })
          goTo('sent', choiceKey(choice), true)
        }}
      />
    )

  return (
    <>
      <TopBar
        title={title}
        subtitle={subtitle}
        back={step === 'sent' ? FAMILY_FEES : true}
        onBack={step === 'sent' ? undefined : back}
      />
      {step !== 'sent' && load.state === 'ready' ? <Steps step={step} choice={choice} /> : null}
      <div className="form-page">{body}</div>
      {guard.asking ? (
        <ConfirmSheet
          title={t('web_sheet_discard_title')}
          body={t('web_pay_discard_body')}
          confirmLabel={t('web_pay_discard_confirm')}
          cancelLabel={t('web_sheet_keep_editing')}
          onConfirm={guard.confirm}
          onCancel={guard.cancel}
        />
      ) : null}
    </>
  )
}

function payingFor(scope: Scope, t: (k: string, ...a: (string | number)[]) => string): string {
  const names = scope.batch.seats
    .filter((s) => scope.selected.includes(s.enrollmentId))
    .map((s) => s.childName)
    .filter((n): n is string => Boolean(n))
  return [names.length ? joinNames(names, t('pay_and')) : null, scope.batch.name]
    .filter(Boolean)
    .join(' · ')
}

/** Three bars, the current one filled; the subtitle says the step in words. */
function Steps({ step, choice }: { step: StepName; choice: PayChoice | null }) {
  const bank = choice !== null && choiceKind(choice) !== 'mobile'
  const at = step === 'method' ? 1 : step === 'send' ? 2 : 3
  return (
    <div className="pay-steps" aria-hidden="true">
      {[1, 2, 3].map((n) => (
        <span key={n} className={n <= at || (bank && n === 2 && at === 3) ? 'on' : undefined} />
      ))}
    </div>
  )
}

// -------------------------------------------------------------- step 1

function MethodStep({
  scope,
  owed,
  picked,
  onPick,
  onBatch,
  onToggle,
  feeOptions,
  forFee,
  onFee,
  onContinue,
}: {
  scope: Scope
  owed: Owed
  picked: string | null
  onPick: (key: string) => void
  onBatch: (key: string) => void
  onToggle: (seat: string) => void
  feeOptions: Schemas['ExtraFeeRefResponse'][]
  forFee: string | null
  onFee: (id: string | null) => void
  onContinue: (key: string) => void
}) {
  const { t } = useT()
  const mobile = scope.methods.filter((m) => m.kind === 'mobile')
  const bank = scope.methods.filter((m) => m.kind === 'bank')
  // Mid-sentence only: "Ask your teacher how to pay…".
  const teacher = scope.teacherName ?? t('pay_teacher_fallback_in_sentence')
  const ready = picked !== null && owed.state !== 'loading'
  return (
    <>
      <PayingFor scope={scope} owed={owed} onBatch={onBatch} onToggle={onToggle} />

      {feeOptions.length > 0 ? (
        <fieldset className="card field pay-fieldset">
          <legend>{t('pay_for_question')}</legend>
          {[null, ...feeOptions].map((fee) => (
            <label key={fee?.extra_fee_id ?? 'monthly'} className="pay-option">
              <input
                type="radio"
                name="pay-for"
                checked={forFee === (fee?.extra_fee_id ?? null)}
                onChange={() => onFee(fee?.extra_fee_id ?? null)}
              />
              <span className="grow">
                <span className="title">{fee ? fee.label : t('payment_for_monthly')}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}

      <fieldset className="card pay-fieldset">
        <legend className="pay-heading">{t('pay_choose_heading')}</legend>
        <p className="meta" style={{ marginTop: 0 }}>
          {scope.teacherName ? t('pay_choose_sub', scope.teacherName) : t('pay_choose_sub_unnamed')}
        </p>
        {scope.methods.length === 0 ? (
          <div className="banner info" role="status">
            <div>
              <strong>{t('web_pay_no_methods_title')}</strong>{' '}
              {t('web_pay_no_methods_body', teacher)}
            </div>
          </div>
        ) : null}
        {mobile.length > 0 ? <p className="label pay-group">{t('pay_group_mobile')}</p> : null}
        {mobile.map((m) => (
          <MethodOption
            key={m.method_id}
            value={m.method_id}
            picked={picked}
            onPick={onPick}
            title={m.provider ?? ''}
            detail={t('web_pay_mobile_hint')}
          />
        ))}
        <p className="label pay-group">{t('web_pay_group_other')}</p>
        {bank.map((m) => (
          <MethodOption
            key={m.method_id}
            value={m.method_id}
            picked={picked}
            onPick={onPick}
            title={t('web_pay_bank_option')}
            detail={[m.provider, m.branch_name].filter(Boolean).join(' · ')}
          />
        ))}
        <MethodOption
          value="cash"
          picked={picked}
          onPick={onPick}
          title={t('web_pay_cash_option')}
          detail={t('web_pay_cash_option_hint')}
        />
      </fieldset>

      <div className="action-bar">
        <button
          type="button"
          className="btn btn-primary btn-money"
          disabled={!ready}
          aria-describedby="pay-continue-why"
          onClick={() => picked && onContinue(picked)}
        >
          {t('web_pay_continue')}
        </button>
        {!ready ? (
          <p className="meta pay-why" id="pay-continue-why">
            {picked === null ? t('web_pay_pick_method') : t('web_pay_waiting_owed')}
          </p>
        ) : null}
      </div>
    </>
  )
}

function MethodOption({
  value,
  picked,
  onPick,
  title,
  detail,
}: {
  value: string
  picked: string | null
  onPick: (key: string) => void
  title: string
  detail: string
}) {
  return (
    <label className="pay-option">
      <input
        type="radio"
        name="pay-method"
        value={value}
        checked={picked === value}
        onChange={() => onPick(value)}
      />
      <span className="grow">
        <span className="title">{title}</span>
        {detail ? <span className="meta">{detail}</span> : null}
      </span>
    </label>
  )
}

/** Who and what this payment is for, and what the server says is owed. */
function PayingFor({
  scope,
  owed,
  onBatch,
  onToggle,
}: {
  scope: Scope
  owed: Owed
  onBatch: (key: string) => void
  onToggle: (seat: string) => void
}) {
  const { t } = useT()
  const seats = scope.batch.seats
  const names =
    owed.state === 'loaded'
      ? joinNames(
          owed.data.children.map((c) => c.display_name),
          t('pay_and'),
        )
      : ''
  const together = owed.state === 'loaded' ? Money.fromWire(owed.data.owed_together) : null
  return (
    <section className="card pay-for" aria-labelledby="pay-for-h">
      <h2 id="pay-for-h" className="label" style={{ margin: 0 }}>
        {t('web_pay_paying_for')}
      </h2>
      {scope.batches.length > 1 ? (
        <div className="pay-batches" role="radiogroup" aria-label={t('pay_batch')}>
          {scope.batches.map((b) => (
            <label key={b.key} className="pay-option">
              <input
                type="radio"
                name="pay-batch"
                checked={b.key === scope.batch.key}
                onChange={() => onBatch(b.key)}
              />
              <span className="grow">
                <span className="title">{b.name}</span>
                {b.seats.some((s) => s.childName) ? (
                  <span className="meta">
                    {b.seats
                      .map((s) => s.childName)
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                ) : null}
              </span>
            </label>
          ))}
        </div>
      ) : (
        <p className="title" style={{ margin: '4px 0 0' }}>
          {scope.batch.name}
        </p>
      )}
      {seats.length > 1 ? (
        <fieldset className="field">
          <legend>{t('pay_for')}</legend>
          <div className="chips">
            {seats.map((s) => (
              <button
                key={s.enrollmentId}
                type="button"
                className="chip chip-filter"
                aria-pressed={scope.selected.includes(s.enrollmentId)}
                onClick={() => onToggle(s.enrollmentId)}
              >
                {s.childName ?? t('pay_for_self')}
              </button>
            ))}
          </div>
        </fieldset>
      ) : seats[0]?.childName ? (
        <p className="meta" style={{ margin: '2px 0 0' }}>
          {seats[0].childName}
        </p>
      ) : null}
      <p className="meta pay-owed" role="status">
        {owed.state === 'loading'
          ? t('web_pay_checking_owed')
          : owed.state === 'failed'
            ? t('web_pay_owed_failed')
            : together?.isZero()
              ? t('pay_owed_nothing', names)
              : t('pay_owed_for', names, together?.format() ?? '')}
      </p>
    </section>
  )
}

// -------------------------------------------------------------- step 2

/** A value to copy into another app: 44px, and it says when copying failed. */
function CopyValue({ text, label }: { text: string; label: string }) {
  const { t } = useT()
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  return (
    <span className="pay-copy">
      <button
        type="button"
        className="btn btn-tonal btn-small"
        aria-label={label}
        onClick={() => void copyText(text).then((ok) => setState(ok ? 'copied' : 'failed'))}
      >
        {state === 'copied' ? t('web_pay_copied') : t('pay_copy')}
      </button>
      {state === 'failed' ? (
        <span className="field-error" role="alert">
          {t('web_pay_copy_failed')}
        </span>
      ) : null}
      {state === 'copied' ? (
        <span className="visually-hidden" role="status">
          {t('web_pay_copied')}
        </span>
      ) : null}
    </span>
  )
}

function SendStep({
  method,
  amount,
  onSent,
}: {
  method: Schemas['PaymentMethodResponse']
  amount: Money | null
  onSent: () => void
}) {
  const { t } = useT()
  const provider = method.provider ?? ''
  const number = method.mobile_number ?? ''
  const plain = amount ? amount.wire.replace(/\.00$/, '') : ''
  return (
    <>
      <h2 className="pay-heading">{t('web_pay_send_heading', provider)}</h2>
      <section className="card pay-destination" aria-label={t('web_pay_where_to_send')}>
        <p className="meta" style={{ margin: 0 }}>
          {[t('pay_send_to'), method.account_name].filter(Boolean).join(' · ')}
        </p>
        <div className="pay-number-row">
          <span className="pay-number grow">{number ? formatPhone(number) : '—'}</span>
          {number ? <CopyValue text={number} label={t('web_pay_copy_number', number)} /> : null}
        </div>
        {amount ? (
          <>
            <p className="meta" style={{ margin: '12px 0 0' }}>
              {t('pay_amount')}
            </p>
            <div className="pay-number-row">
              <span className="pay-number grow">{amount.format()}</span>
              <CopyValue text={plain} label={t('web_pay_copy_amount', plain)} />
            </div>
          </>
        ) : null}
        {method.note ? (
          <p className="meta" style={{ marginBottom: 0 }}>
            {method.note}
          </p>
        ) : null}
      </section>
      <section className="card" aria-labelledby="pay-how">
        <h3 id="pay-how" className="pay-subheading">
          {t('web_pay_how_heading')}
        </h3>
        <ol className="pay-how">
          <li>{t('web_pay_how_1', provider)}</li>
          <li>{amount ? t('web_pay_how_2', amount.format()) : t('web_pay_how_2_any')}</li>
          <li>{t('web_pay_how_3')}</li>
        </ol>
      </section>
      <div className="banner info">
        <div>{t('web_pay_nothing_sent_here', provider)}</div>
      </div>
      <div className="action-bar">
        <button type="button" className="btn btn-primary btn-money" onClick={onSent}>
          {amount ? t('web_pay_i_sent', amount.format()) : t('web_pay_i_sent_any')}
        </button>
      </div>
    </>
  )
}

// -------------------------------------------------------------- step 3

const MISSING_KEY: Record<Missing, string> = {
  transaction_id: 'web_pay_missing_txn',
  from_account: 'web_pay_missing_account',
  amount: 'web_pay_missing_amount',
  paid_on: 'web_pay_missing_date',
  seats: 'web_pay_missing_seats',
}

function TellStep({
  scope,
  choice,
  form,
  setForm,
  forFee,
  amount,
  attempt,
  setAttempt,
  onOther,
  onSent,
}: {
  scope: Scope
  choice: PayChoice
  form: PayForm
  setForm: React.Dispatch<React.SetStateAction<PayForm>>
  forFee: string | null
  amount: Money | null
  attempt: PaymentAttempt | null
  setAttempt: (a: PaymentAttempt) => void
  onOther: () => void
  onSent: (payment: Schemas['PaymentSubmittedResponse'], reference: string | null) => void
}) {
  const { t, message } = useT()
  const online = useOnline()
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState<ApiError | null>(null)
  const kind = choiceKind(choice)
  const provider = choice.kind === 'method' ? (choice.method.provider ?? '') : ''
  // "Your teacher checks…" opens a sentence; "Bring ৳1,500 to your teacher" does not.
  const teacher = scope.teacherName ?? t('pay_teacher_fallback')
  const teacherInSentence = scope.teacherName ?? t('pay_teacher_fallback_in_sentence')

  const { request, problem } = useMemo(
    () => requestOf(scope.selected, choice, form, forFee),
    [scope.selected, choice, form, forFee],
  )
  const missing = missingFor(scope.selected, choice, form)
  const set = (k: keyof PayForm) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))

  async function send(e: FormEvent) {
    e.preventDefault()
    if (!request || sending || !online) return
    const next = attemptFor(attempt, request, newId)
    setAttempt(next)
    setSending(true)
    setFailed(null)
    try {
      const payment = await submitPayment({ ...request, client_mutation_id: next.clientMutationId })
      onSent(payment, request.transaction_id ?? request.from_account ?? null)
    } catch (err) {
      setFailed(asApiError(err))
      setSending(false)
    }
  }

  const typedAmount = form.amount === '' ? null : Money.fromTyped(form.amount)
  const amountBad = form.amount !== '' && typedAmount === null

  const fields = (
    <>
      {kind === 'mobile' ? (
        <div className="field">
          <label htmlFor="pay-txn">{t('pay_txn_label')}</label>
          <input
            id="pay-txn"
            className="mono"
            autoComplete="off"
            autoCapitalize="characters"
            value={form.transactionId}
            onChange={set('transactionId')}
            aria-invalid={problem === 'transaction_id_short' || undefined}
            aria-describedby={
              problem === 'transaction_id_short' ? 'pay-txn-error pay-txn-help' : 'pay-txn-help'
            }
          />
          {problem === 'transaction_id_short' ? (
            <span id="pay-txn-error" className="field-error" role="alert">
              {t('pay_txn_short', provider)}
            </span>
          ) : null}
          <span id="pay-txn-help" className="help">
            {t('web_pay_txn_help', provider)}
          </span>
        </div>
      ) : null}
      {kind === 'bank' ? (
        <div className="field">
          <label htmlFor="pay-from">{t('web_pay_sent_from')}</label>
          <input
            id="pay-from"
            value={form.fromAccount}
            onChange={set('fromAccount')}
            aria-describedby="pay-from-help"
          />
          <span id="pay-from-help" className="help">
            {t('web_pay_sent_from_help')}
          </span>
        </div>
      ) : null}
      <div className="field">
        <label htmlFor="pay-amount">{t('web_pay_amount_sent')}</label>
        <div className="pay-affix">
          <span aria-hidden="true">৳</span>
          <input
            id="pay-amount"
            inputMode="decimal"
            value={form.amount}
            onChange={set('amount')}
            aria-invalid={amountBad || undefined}
            aria-describedby={amountBad ? 'pay-amount-error' : undefined}
          />
        </div>
        {amountBad ? (
          <span id="pay-amount-error" className="field-error" role="alert">
            {t('fee_invalid')}
          </span>
        ) : null}
      </div>
      <div className="field">
        <label htmlFor="pay-date">{t('pay_date')}</label>
        <input
          id="pay-date"
          type="date"
          max={dhakaToday()}
          value={form.paidOn}
          onChange={set('paidOn')}
        />
      </div>
      <div className="field">
        <label htmlFor="pay-note">{t('pay_note')}</label>
        <textarea
          id="pay-note"
          maxLength={500}
          value={form.note}
          onChange={set('note')}
          aria-describedby={kind === 'bank' ? 'pay-note-help' : undefined}
        />
        {kind === 'bank' ? (
          <span id="pay-note-help" className="help">
            {t('web_pay_bank_note_help')}
          </span>
        ) : null}
      </div>
    </>
  )

  const submit = (
    <>
      {failed ? (
        <div className="banner error" role="alert" style={{ marginTop: 16 }}>
          <WarningIcon />
          <div>
            {failed.offline ? (
              <>
                <strong>{t('pay_offline_title')}</strong> {t('pay_offline_body')}
              </>
            ) : (
              message(failed.messageKey, failed.details)
            )}
          </div>
        </div>
      ) : null}
      <div className="action-bar">
        <button
          type="submit"
          className="btn btn-primary btn-money"
          disabled={!request || sending || !online}
          aria-describedby={!request && missing.length > 0 ? 'pay-missing' : undefined}
        >
          {!online ? t('pay_needs_connection') : sending ? t('pay_sending') : t('pay_send')}
        </button>
        {!request && missing.length > 0 ? (
          <div id="pay-missing" className="pay-missing">
            <p className="meta" style={{ margin: 0 }}>
              {t('web_pay_missing_lead')}
            </p>
            <ul>
              {missing.map((m) => (
                <li key={m}>{t(MISSING_KEY[m], provider)}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </>
  )

  if (choice.kind === 'cash')
    return (
      <>
        <section className="card" aria-labelledby="pay-cash-h">
          <h2 id="pay-cash-h" className="pay-heading" style={{ marginTop: 0 }}>
            {t('web_pay_cash_heading')}
          </h2>
          <p>{t('web_pay_cash_body')}</p>
          <ol className="pay-how">
            <li>
              {amount
                ? t('web_pay_cash_1', amount.format(), teacherInSentence)
                : t('web_pay_cash_1_any', teacherInSentence)}
            </li>
            <li>{t('web_pay_cash_2')}</li>
            <li>{t('web_pay_cash_3')}</li>
          </ol>
        </section>
        <div className="banner info">
          <div>{t('web_pay_cash_until')}</div>
        </div>
        <div className="button-row">
          <Link className="btn btn-primary btn-money" to={FAMILY_FEES}>
            {t('web_pay_cash_ok')}
          </Link>
          <button type="button" className="btn btn-text" onClick={onOther}>
            {t('web_pay_other_way')}
          </button>
        </div>
        <details className="card pay-cash-tell">
          <summary>{t('web_pay_cash_tell')}</summary>
          <p className="meta">{t('pay_cash_help')}</p>
          <form onSubmit={(e) => void send(e)} noValidate>
            {fields}
            {submit}
          </form>
        </details>
      </>
    )

  return (
    <>
      {choice.method.kind === 'bank' ? (
        <BankDetails method={choice.method} amount={amount} />
      ) : null}
      <form className="card" onSubmit={(e) => void send(e)} noValidate>
        <h2 className="pay-heading" style={{ marginTop: 0 }}>
          {t('web_pay_tell_heading')}
        </h2>
        <p className="meta" style={{ marginTop: 0 }}>
          {kind === 'mobile'
            ? t('web_pay_tell_mobile', provider, teacher)
            : t('web_pay_tell_bank', teacher)}
        </p>
        {fields}
        {submit}
      </form>
    </>
  )
}

function BankDetails({
  method,
  amount,
}: {
  method: Schemas['PaymentMethodResponse']
  amount: Money | null
}) {
  const { t } = useT()
  const number = method.account_number ?? ''
  const plain = amount ? amount.wire.replace(/\.00$/, '') : ''
  return (
    <section className="card pay-destination" aria-labelledby="pay-bank-h">
      <h2 id="pay-bank-h" className="pay-subheading" style={{ marginTop: 0 }}>
        {t('web_pay_bank_heading')}
      </h2>
      <dl className="kv" style={{ marginTop: 0 }}>
        {method.provider ? (
          <>
            <dt>{t('pay_bank_name')}</dt>
            <dd>{method.provider}</dd>
          </>
        ) : null}
        {method.branch_name ? (
          <>
            <dt>{t('pay_branch')}</dt>
            <dd>{method.branch_name}</dd>
          </>
        ) : null}
        {method.account_name ? (
          <>
            <dt>{t('pay_account_name')}</dt>
            <dd>{method.account_name}</dd>
          </>
        ) : null}
      </dl>
      {number ? (
        <div className="pay-number-row">
          <span className="grow">
            <span className="meta">{t('pay_account_no')}</span>
            <span className="pay-number" style={{ display: 'block' }}>
              {number}
            </span>
          </span>
          <CopyValue text={number} label={t('web_pay_copy_account', number)} />
        </div>
      ) : null}
      {amount ? (
        <div className="pay-number-row">
          <span className="grow">
            <span className="meta">{t('pay_amount')}</span>
            <span className="pay-number" style={{ display: 'block' }}>
              {amount.format()}
            </span>
          </span>
          <CopyValue text={plain} label={t('web_pay_copy_amount', plain)} />
        </div>
      ) : null}
      {method.note ? <p className="meta">{method.note}</p> : null}
    </section>
  )
}

// ----------------------------------------------------------------- sent

function SentStep({ reader, scope, sent }: { reader: Reader; scope: Scope; sent: Sent }) {
  const { t, lang } = useT()
  // "Your teacher will check…" opens a sentence; "…and your teacher has approved it" does not.
  const teacher = scope.teacherName ?? t('pay_teacher_fallback')
  const teacherInSentence = scope.teacherName ?? t('pay_teacher_fallback_in_sentence')
  const amount = Money.fromWire(sent.payment.total_amount).format()
  const names = joinNames(
    [...new Set(sent.payment.claims.map((c) => c.display_name))],
    t('pay_and'),
  )
  const { choice, outcome, reference } = sent
  let body: string
  if (outcome === 'approved') body = t('pay_recorded_body_approved', amount, teacherInSentence)
  else if (outcome === 'rejected') body = t('pay_recorded_body_rejected', amount, teacherInSentence)
  else if (choice.kind === 'cash') body = t('pay_sent_body_cash', teacher, amount)
  else if (choice.method.kind === 'bank')
    body = t('pay_sent_body_bank', teacher, amount, reference ?? '')
  else
    body = t('pay_sent_body_mobile', teacher, amount, choice.method.provider ?? '', reference ?? '')
  const status =
    outcome === 'approved'
      ? t('inbox_outcome_approved')
      : outcome === 'rejected'
        ? t('inbox_outcome_rejected')
        : t('pay_pending')
  const seat = sent.payment.claims[0]?.enrollment_id ?? scope.selected[0] ?? ''

  return (
    <>
      <section className="card" role="status" aria-labelledby="pay-sent-h">
        {outcome === 'pending' ? <FeeChip chip={{ kind: 'verifying', amount: null }} /> : null}
        {outcome === 'approved' ? (
          <FeeChip chip={{ kind: 'paid', label: t('inbox_outcome_approved') }} />
        ) : null}
        <h2 id="pay-sent-h" className="pay-heading">
          {outcome === 'pending' ? t('web_pay_sent_heading') : t('pay_recorded_title')}
        </h2>
        <p className="pay-sent-body">{body}</p>
        <dl className="kv">
          <dt>{t('pay_for')}</dt>
          <dd>{t('pay_for_line', names, scope.batch.name)}</dd>
          <dt>{t('pay_amount_row')}</dt>
          <dd className="amount">{amount}</dd>
          <dt>{t('pay_paid_on_row')}</dt>
          <dd>{formatShortDate(sent.payment.paid_on, lang)}</dd>
          {reference ? (
            <>
              <dt>{t('verify_transaction_id')}</dt>
              <dd className="mono">{reference}</dd>
            </>
          ) : null}
          <dt>{t('pay_status_row')}</dt>
          <dd>{status}</dd>
        </dl>
      </section>
      {outcome === 'pending' ? (
        <>
          <section className="card" aria-labelledby="pay-next-h">
            <h3 id="pay-next-h" className="pay-subheading" style={{ marginTop: 0 }}>
              {t('web_pay_next_heading')}
            </h3>
            <ol className="pay-next">
              <li>
                <CheckCircleIcon size={18} />
                <span>
                  <strong>{t('web_pay_next_1')}</strong>
                  <span className="meta">{formatShortDate(sent.payment.paid_on, lang)}</span>
                </span>
              </li>
              <li>
                <ClockIcon size={18} />
                <span>
                  <strong>{t('web_pay_next_2', teacher)}</strong>
                  <span className="meta">{t('pay_until_verified')}</span>
                </span>
              </li>
              <li>
                <CircleIcon size={18} />
                <span>
                  <strong>{t('web_pay_next_3')}</strong>
                  <span className="meta">{t('web_pay_next_3_sub')}</span>
                </span>
              </li>
            </ol>
          </section>
          <div className="banner">
            <WarningIcon />
            <div>{t('web_pay_dont_resend', amount)}</div>
          </div>
        </>
      ) : null}
      <div className="action-bar">
        <Link className="btn btn-primary btn-money" to={familyPaths.fees(reader, seat)}>
          {t('web_pay_view_payment')}
        </Link>
        <Link className="btn btn-text" to={FAMILY_FEES}>
          {t('web_pay_back_to_fees')}
        </Link>
      </div>
    </>
  )
}
