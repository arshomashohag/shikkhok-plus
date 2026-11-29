/**
 * What the moderation queue's parts share: the report reasons and their
 * labels, how long an item has waited, the words for a failed decision,
 * and the reason dialog every rejection and suspension goes through.
 *
 * **A reason is chosen, never defaulted.** The dialog opens with nothing
 * selected and its verb button refuses until a reason is picked, so a
 * hurried Enter files no reason at all rather than the most serious one.
 */
import { useEffect, useId, useRef, useState } from 'react'
import type { Schemas } from '../../api/endpoints'
import { ApiError } from '../../api/errors'
import { useT } from '../../i18n/i18n'
import { Sheet } from '../../ui/components'
import { WarningIcon } from '../../ui/icons'

export type Item = Schemas['AdminHubQueueItem']
export type Tab = Schemas['AdminHubQueueResponse']['kind']
export type Reason = Schemas['AdminHubSuspensionRequest']['reason_code']

type T = (key: string, ...args: (string | number)[]) => string

/** Every report and suspension reason, in the server's order; `spam` last, as it was added. */
export const REASONS: readonly Reason[] = [
  'personal_info',
  'child_safety',
  'abusive',
  'fake',
  'misleading',
  'other',
  'spam',
]

export const isReason = (r: string | null): r is Reason => REASONS.some((x) => x === r)

export function reasonLabel(t: (k: string) => string, reason: string | null): string {
  return isReason(reason) ? t(`web_admin_hub_reason_${reason}`) : (reason ?? '')
}

/** A row's identity in the list: its report, else its target. */
export const rowKey = (i: Item) => i.report_id ?? `${i.target_kind}:${i.target_id}`

/** The fields the server also sends as the row's `title`. */
const TITLE_KEYS: ReadonlySet<string> = new Set(['public_name', 'public_title'])

/** The submitted fields, less the one already shown as the row's title. */
export function shownFields(item: Item): Item['fields'] {
  return item.fields.filter((f) => !(TITLE_KEYS.has(f.key) && f.value === item.title))
}

/** A day, for turning the server's whole hours into words. */
const DAY_H = 24

/**
 * How long an item has waited, from the server's whole hours: hours under
 * a day, then days. `suspended` words a suspended listing's time instead.
 */
export function waitLabel(hours: number, t: T, suspended = false): string {
  const base = suspended ? 'web_admin_hub_suspended_for' : 'web_admin_hub_waiting'
  if (hours < DAY_H) return t(`${base}_hours`, hours)
  const days = Math.floor(hours / DAY_H)
  return days === 1 ? t(`${base}_day`) : t(`${base}_days`, days)
}

/** Two days and more is drawn outlined, so the oldest stand out in the list. */
export const isOld = (hours: number) => hours >= 2 * DAY_H

export function WaitBadge({ item }: { item: Item }) {
  const { t } = useT()
  const suspended = item.kind === 'listing'
  return (
    <span className={isOld(item.waited_hours) ? 'mod-age old' : 'mod-age'}>
      {waitLabel(item.waited_hours, t, suspended)}
    </span>
  )
}

/** Why a decision did not go through, as the person reads it. */
export function failureText(e: unknown, t: T, message: (key: string) => string): string {
  if (e instanceof ApiError && !e.offline) return message(e.messageKey)
  return t('web_admin_action_offline')
}

/** True when trying again could help: no connection, or the server said so. */
export const canRetry = (e: unknown) => !(e instanceof ApiError) || e.offline || e.retryable

export interface ReasonOption {
  value: string
  label: string
  help?: string
}

/**
 * The required-reason dialog: a rejection's code or a suspension's reason.
 * Nothing is preselected. "Go back" closes it and sends nothing; focus
 * returns to whatever opened it (the Sheet does that).
 */
export function ReasonDialog({
  title,
  description,
  options,
  verb,
  seen,
  busy,
  failure,
  onConfirm,
  onCancel,
}: {
  title: string
  description: string
  options: readonly ReasonOption[]
  /** The red button's words, naming the act: "Reject photo". */
  verb: string
  /** Under the reasons once one is chosen: who will see it. */
  seen: string
  busy: boolean
  failure: string | null
  onConfirm: (reason: string) => void
  onCancel: () => void
}) {
  const { t } = useT()
  const id = useId()
  const [chosen, setChosen] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)
  const hintId = `${id}-hint`
  const errorId = `${id}-error`

  function submit() {
    if (busy) return
    if (!chosen) {
      setMissing(true)
      document.getElementById(`${id}-0`)?.focus()
      return
    }
    onConfirm(chosen)
  }

  return (
    <Sheet title={title} subtitle={description} onClose={busy ? () => {} : onCancel}>
      <fieldset
        className="field mod-reasons"
        aria-describedby={missing ? `${hintId} ${errorId}` : hintId}
      >
        <legend>{t('web_admin_hub_reason_required')}</legend>
        <div className="mod-reason-grid">
          {options.map((o, i) => (
            <label key={o.value} className="choice mod-reason">
              <input
                id={`${id}-${i}`}
                type="radio"
                name={`${id}-reason`}
                value={o.value}
                checked={chosen === o.value}
                onChange={() => {
                  setChosen(o.value)
                  setMissing(false)
                }}
              />
              <span className="mod-reason-text">
                <span className="title">{o.label}</span>
                {o.help ? <span className="meta">{o.help}</span> : null}
              </span>
            </label>
          ))}
        </div>
        <span id={hintId} className="help">
          {chosen ? seen : t('web_admin_hub_reason_needed', verb)}
        </span>
        {missing ? (
          <span id={errorId} className="field-error" role="alert">
            {t('web_admin_hub_reason_missing')}
          </span>
        ) : null}
      </fieldset>
      {failure ? (
        <div className="banner error" role="alert">
          <WarningIcon />
          <span className="grow">
            <strong>{t('web_admin_hub_failed')}</strong> {failure}
          </span>
        </div>
      ) : null}
      <div className="button-row mod-dialog-actions">
        <button type="button" className="btn btn-outline" disabled={busy} onClick={onCancel}>
          {t('web_admin_hub_cancel')}
        </button>
        <button
          type="button"
          className="btn btn-destructive"
          aria-disabled={!chosen || busy ? true : undefined}
          aria-describedby={hintId}
          onClick={submit}
        >
          {verb}
        </button>
      </div>
    </Sheet>
  )
}

/** The decision bar's failure: what went wrong, that nothing changed, and Retry. */
export function DecisionFailed({
  text,
  retry,
  onRetry,
  focusRef,
}: {
  text: string
  retry: boolean
  onRetry: () => void
  focusRef: React.RefObject<HTMLDivElement | null>
}) {
  const { t } = useT()
  return (
    <div className="banner error mod-failed" role="alert" tabIndex={-1} ref={focusRef}>
      <WarningIcon />
      <span className="grow">
        <strong>{t('web_admin_hub_failed')}</strong> {text}{' '}
        {t('web_admin_hub_failed_still_waiting')}
      </span>
      {retry ? (
        <button type="button" className="btn btn-outline btn-small" onClick={onRetry}>
          {t('auth_retry')}
        </button>
      ) : null}
    </div>
  )
}

/** Each submitted field under its label; long text wraps, never truncated. */
export function FieldList({ fields }: { fields: Item['fields'] }) {
  const { t } = useT()
  if (fields.length === 0) return null
  return (
    <dl className="kv mod-fields">
      {fields.map((f) => (
        <div key={f.key} className="mod-field">
          <dt>{t(`web_admin_hub_field_${f.key}`)}</dt>
          <dd>{f.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * What a detail pane hands the queue, so the queue's keyboard shortcuts
 * act on the item shown: A approves, R opens the rejection.
 */
export interface DetailActions {
  approve?: () => void
  reject?: () => void
}

/** What a decided item tells the queue: the toast's words, and whether it leaves the list. */
export interface Decided {
  text: string
  leaves: boolean
}

interface Failure {
  text: string
  retry: boolean
  /** Shown in the open dialog rather than in the decision bar. */
  inDialog: boolean
  again: () => void
}

/**
 * One item's decisions: sends one at a time, and on failure keeps the item
 * where it is, says nothing changed, and moves focus to the error (the
 * dialog's own error when the act came from a dialog). Never advances on
 * a failure.
 *
 * @param onDecided Told when the server accepted a decision
 */
export function useDecision(onDecided: (d: Decided) => void) {
  const { t, message } = useT()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const failRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (failure && !failure.inDialog) failRef.current?.focus()
  }, [failure])

  async function run(send: () => Promise<Decided>, inDialog = false): Promise<boolean> {
    if (busy) return false
    setBusy(true)
    setFailure(null)
    try {
      const decided = await send()
      setBusy(false)
      onDecided(decided)
      return true
    } catch (e) {
      setBusy(false)
      setFailure({
        text: failureText(e, t, message),
        retry: canRetry(e),
        inDialog,
        again: () => void run(send, inDialog),
      })
      return false
    }
  }

  return {
    busy,
    run,
    failRef,
    /** The failure to show in the decision bar, if any. */
    barFailure: failure && !failure.inDialog ? failure : null,
    /** The failure to show in the open dialog, if any. */
    dialogFailure: failure?.inDialog ? failure.text : null,
    clear: () => setFailure(null),
  }
}

/** The decision bar's failure for a `useDecision`, or nothing. */
export function BarFailure({ decision }: { decision: ReturnType<typeof useDecision> }) {
  const f = decision.barFailure
  if (!f) return null
  return (
    <DecisionFailed text={f.text} retry={f.retry} onRetry={f.again} focusRef={decision.failRef} />
  )
}

/**
 * Keep the queue's shortcut handle pointed at this pane's current acts.
 * Assigned on every render, so the shortcut always runs the latest one.
 */
export function useShortcuts(handle: React.RefObject<DetailActions>, actions: DetailActions) {
  useEffect(() => {
    handle.current = actions
  })
  useEffect(
    () => () => {
      handle.current = {}
    },
    [handle],
  )
}
