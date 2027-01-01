/**
 * The shared pieces every screen is built from.
 *
 * **These render decisions; they do not make them.** A chip is told
 * which state it is in by a mapper that read the server's answer
 * [TC-9] — nothing here compares an amount or a date.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, type To } from 'react-router'
import type { ApiError } from '../api/errors'
import { useT } from '../i18n/i18n'
import type { Money } from '../core/money'
import { formatShortDate } from '../core/format'
import {
  BackIcon,
  CheckCircleIcon,
  CircleIcon,
  ClockIcon,
  CloudOffIcon,
  HalfCircleIcon,
  InfoIcon,
  WarningIcon,
} from './icons'

// ---------------------------------------------------------------- top bar

export function TopBar({
  title,
  subtitle,
  back,
  actions,
  onBack,
}: {
  title: ReactNode
  subtitle?: ReactNode
  back?: string | true
  actions?: ReactNode
  /**
   * Replaces where Back goes, for a screen that must ask first (a form
   * with typed input, codes shown once). Shown only with `back`.
   */
  onBack?: () => void
}) {
  const navigate = useNavigate()
  const { t } = useT()
  const { key, pathname } = useLocation()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (typeof title === 'string') document.title = `${title} · ShikkhokPlus`
  }, [title])
  // After a navigation (not the first load), a screen reader or keyboard
  // user starts at the new screen's heading, not on the nav link they used
  // or lost on <body>. Not when the new screen already put focus inside
  // itself on purpose, such as a code field.
  useEffect(() => {
    if (key === 'default') return
    const h1 = heading.current
    const active = document.activeElement
    const screen = h1?.closest('main') ?? document.body
    if (active && active !== document.body && screen.contains(active)) return
    h1?.focus({ preventScroll: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])
  return (
    <header className="top-bar">
      {back ? (
        <button
          type="button"
          className="icon-btn"
          aria-label={t('action_back')}
          onClick={() => (onBack ? onBack() : back === true ? navigate(-1) : navigate(back))}
        >
          <BackIcon size={24} />
        </button>
      ) : null}
      <div className="titles">
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {subtitle ? <p className="subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="actions">{actions}</div> : null}
    </header>
  )
}

export function Section({
  title,
  aside,
  children,
}: {
  title: ReactNode
  aside?: ReactNode
  children: ReactNode
}) {
  const id = useId()
  return (
    <section className="section" aria-labelledby={id}>
      <div className="section-head">
        <h2 id={id}>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

// ------------------------------------------------------------- lists

/**
 * One row of a list: the shared row most screens are built from, as
 * Android's `ListRow` (declutter, step two).
 *
 * **What it allows is the point.** A primary line (two lines at most, then
 * an ellipsis), at most ONE meta line, an optional exception line, and a
 * value at the end. Rows had grown three and four facts joined by " · "
 * under every name; one meta line makes each screen choose the fact that
 * matters there and leave the rest to the detail screen a tap away.
 *
 * Renders its own `<li>`, so it goes straight inside a {@link ListSection}.
 */
export function ListRow({
  primary,
  meta,
  flag,
  leading,
  trailing,
  to,
  state,
  end,
  className,
  children,
}: {
  /** What the row is: a name, a batch, a class. */
  primary: ReactNode
  /** The one fact under it that matters on this screen. One line. */
  meta?: string | null
  /** Something unusual worth the eye, in the error ink. Never a second meta line. */
  flag?: string | null
  /** An avatar, a time or an icon. */
  leading?: ReactNode
  /** The value at the end: an amount over a short status. */
  trailing?: ReactNode
  /** Where a tap goes; without it the row is not a link. */
  to?: To
  /** Router state for the link. */
  state?: unknown
  /**
   * A control beside the row and outside its link, such as a "More"
   * button: a button inside a link is neither valid nor reachable.
   */
  end?: ReactNode
  /** Classes on the `<li>`, for a screen's own styles. */
  className?: string
  /** What shows under the row: help for an exception, the row's actions. */
  children?: ReactNode
}) {
  const body = (
    <>
      {leading}
      <div className="grow">
        <div className="title list-row-title">{primary}</div>
        {meta ? <div className="meta list-row-meta">{meta}</div> : null}
        {flag ? <div className="meta danger list-row-flag">{flag}</div> : null}
      </div>
      {trailing ? <div className="end">{trailing}</div> : null}
    </>
  )
  const row =
    to !== undefined ? (
      <Link className="row" to={to} state={state}>
        {body}
      </Link>
    ) : (
      <div className="row">{body}</div>
    )
  return (
    <li className={className}>
      {end ? (
        <div className="list-row-line">
          {row}
          {end}
        </div>
      ) : (
        row
      )}
      {children}
    </li>
  )
}

/**
 * A section of rows: a heading at the section step with its count in a
 * pill and an action at the end, then the rows, or `empty` when there are
 * none. As Android's `ListSection`.
 *
 * The count sits beside the title rather than in it ("To verify · 8"), so
 * the heading reads as a heading and the number as a number; it is inside
 * the `<h2>`, so a screen reader says both together.
 */
export function ListSection({
  title,
  count,
  action,
  empty,
  ordered,
  listClassName,
  className,
  children,
}: {
  title: ReactNode
  /** How many there are; left out, no pill. */
  count?: number | null
  /** A link or button at the heading's end, such as "Review all". */
  action?: ReactNode
  /** What to say when there are no rows. */
  empty?: ReactNode
  /** An `<ol>` rather than a `<ul>`, when the order is the point (a day's classes). */
  ordered?: boolean
  /** Extra classes on the list, for a screen's own row layout. */
  listClassName?: string
  /** Extra classes on the section. */
  className?: string
  /** The rows: {@link ListRow}s, or a screen's own `<li>`s. */
  children?: ReactNode
}) {
  const id = useId()
  const rows = Array.isArray(children) ? children.filter(Boolean) : children ? [children] : []
  const List = ordered ? 'ol' : 'ul'
  return (
    <section
      className={['card flush list-section', className].filter(Boolean).join(' ')}
      aria-labelledby={id}
    >
      <div className="panel-head">
        <h2 id={id}>
          {title}
          {/* The space keeps the title and count two words to a screen reader. */}
          {count !== undefined && count !== null ? (
            <>
              {' '}
              <span className="count-pill">{count}</span>
            </>
          ) : null}
        </h2>
        {action}
      </div>
      {rows.length === 0 ? (
        empty ? (
          <p className="meta list-empty">{empty}</p>
        ) : null
      ) : (
        <List className={['list', listClassName].filter(Boolean).join(' ')}>{rows}</List>
      )}
    </section>
  )
}

// ------------------------------------------------------------- fee chips

/**
 * The five payment states. "Colour + shape + fill style + words": each
 * state differs in all four, so they still separate in greyscale.
 */
export type FeeChipModel =
  | { kind: 'paid'; label?: string }
  | { kind: 'partial'; left: Money | null; label?: string }
  | { kind: 'due'; dueDate: string | null; amount?: Money | null }
  | { kind: 'overdue'; days: number; amount: Money | null }
  | { kind: 'verifying'; amount: Money | null }
  | { kind: 'waived' }
  /** A state this client does not know yet: named as unknown, never guessed. */
  | { kind: 'unknown' }

export function FeeChip({ chip }: { chip: FeeChipModel }) {
  const { t, lang, plural } = useT()
  switch (chip.kind) {
    case 'paid':
      return (
        <span className="chip chip-paid">
          <CheckCircleIcon size={14} />
          {chip.label ?? t('fees_status_paid')}
        </span>
      )
    case 'partial':
      return (
        <span className="chip chip-partial">
          <HalfCircleIcon size={14} />
          {chip.label ??
            (chip.left ? t('batch_fee_left', chip.left.format()) : t('verify_partial'))}
        </span>
      )
    case 'due':
      return (
        <span className="chip chip-due">
          <CircleIcon size={14} />
          {chip.amount
            ? t('batch_fee_due_on', chip.amount.format())
            : chip.dueDate
              ? t('fees_due_on', formatShortDate(chip.dueDate, lang))
              : t('fees_status_unpaid')}
        </span>
      )
    case 'overdue':
      return (
        <span className="chip chip-overdue">
          <WarningIcon size={14} />
          {chip.amount
            ? `${chip.amount.format()} · ${plural('dues_days', chip.days)}`
            : plural('dues_days', chip.days)}
        </span>
      )
    case 'verifying':
      return (
        <span className="chip chip-verifying">
          <ClockIcon size={14} />
          {chip.amount
            ? t('batch_fee_verifying', chip.amount.format())
            : t('student_chip_verifying')}
        </span>
      )
    case 'waived':
      return <span className="chip chip-neutral">{t('fees_status_waived')}</span>
    case 'unknown':
      return <span className="chip chip-neutral">{t('web_status_unknown')}</span>
  }
}

// --------------------------------------------------------- states

export function SkeletonList({ rows = 3 }: { rows?: number }) {
  return (
    <div className="card" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} style={{ padding: '8px 0' }}>
          <span className="skeleton skeleton-line" style={{ width: '55%' }} />
          <span className="skeleton skeleton-line" style={{ width: '35%' }} />
        </div>
      ))}
    </div>
  )
}

/** The "Loading…" a screen announces while its static skeleton shows. */
export function Loading({ rows }: { rows?: number }) {
  const { t } = useT()
  return (
    <div role="status">
      <span className="visually-hidden">{t('batches_loading_label')}</span>
      <SkeletonList rows={rows} />
    </div>
  )
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: ReactNode
  body?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {body ? <p>{body}</p> : null}
      {action}
    </div>
  )
}

/** A failed load with nothing to show: the message the server named, and Try again. */
export function ErrorCard({
  title,
  error,
  onRetry,
}: {
  title: ReactNode
  error: ApiError
  onRetry: () => void
}) {
  const { t, message } = useT()
  return (
    <div className="card error" role="alert">
      <div className="title">{title}</div>
      <p className="meta" style={{ margin: '8px 0 16px' }}>
        {error.offline ? t('web_offline_shell') : message(error.messageKey, error.details)}
      </p>
      {error.retryable ? (
        <button type="button" className="btn btn-outline" onClick={onRetry}>
          {t('auth_retry')}
        </button>
      ) : null}
    </div>
  )
}

/** Shown above data that is still on screen but could not be refreshed. */
export function StaleBanner({ error, loadedAt }: { error: ApiError; loadedAt: Date }) {
  const { t, message, lang } = useT()
  const time = new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD-u-nu-latn' : 'en-GB', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(loadedAt)
  return (
    <div className="banner" role="status">
      <CloudOffIcon />
      <div>
        {error.offline ? (
          <>
            <strong>{t('offline_title')}</strong> {t('offline_figures_from', time)}
          </>
        ) : (
          message(error.messageKey, error.details)
        )}
      </div>
    </div>
  )
}

// ------------------------------------------------------- snackbar & sheet

export function Snackbar({
  text,
  action,
  onAction,
  onDismiss,
}: {
  text: string
  action?: string
  onAction?: () => void
  onDismiss: () => void
}) {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, 6000)
    return () => window.clearTimeout(timer)
  }, [text, onDismiss])
  return (
    <div className="snackbar" role="status" aria-live="polite">
      <span className="grow">{text}</span>
      {action && onAction ? (
        <button type="button" onClick={onAction}>
          {action}
        </button>
      ) : null}
    </div>
  )
}

const FOCUSABLE =
  'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), ' +
  'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'

/**
 * Make everything outside `inside` inert: each sibling of each of its
 * ancestors up to <body>. Returns the undo, which touches only what this
 * call changed, so a sheet opened over a sheet leaves the outer one's
 * background as it found it.
 */
function inertOutside(inside: HTMLElement): () => void {
  const changed: Element[] = []
  let node: Element = inside
  while (node.parentElement && node !== document.body) {
    const parent: HTMLElement = node.parentElement
    for (const sibling of Array.from(parent.children)) {
      if (sibling === node || sibling.hasAttribute('inert')) continue
      if (sibling.tagName === 'SCRIPT' || sibling.tagName === 'STYLE') continue
      sibling.setAttribute('inert', '')
      changed.push(sibling)
    }
    node = parent
  }
  return () => {
    for (const el of changed) el.removeAttribute('inert')
  }
}

/**
 * A bottom sheet on a phone, a centred dialog on a desktop window.
 *
 * Modal in fact, not only in `aria-modal`: while it is open the rest of
 * the page is inert and Tab cycles inside the sheet. Focus moves to the
 * first field once, when it opens — never again on a parent's re-render,
 * which would pull the cursor out of the field being typed in — and goes
 * back where it was when it closes. An element marked `data-autofocus`
 * takes that first focus instead.
 *
 * **A sheet holding typed input does not lose it to a stray tap.** With
 * `dirty`, a backdrop tap or Escape asks before discarding [UX-10]; the
 * sheet's own Cancel button still closes at once, because that one is a
 * choice rather than an accident.
 */
export function Sheet({
  title,
  subtitle,
  onClose,
  dirty = false,
  children,
}: {
  title: ReactNode
  subtitle?: ReactNode
  onClose: () => void
  /** True while the sheet holds input that closing would throw away. */
  dirty?: boolean
  children: ReactNode
}) {
  const { t } = useT()
  const ref = useRef<HTMLDivElement>(null)
  const backdrop = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const [asking, setAsking] = useState(false)
  /** The last element focused inside the sheet, to return to after the discard prompt. */
  const lastFocused = useRef<HTMLElement | null>(null)
  // Callers pass an inline arrow, a new function every render: read the
  // latest through a ref so the opening effect never re-runs because of it.
  const latest = useRef({ onClose, dirty })
  useEffect(() => {
    latest.current = { onClose, dirty }
  })
  useEffect(() => {
    const sheet = ref.current
    const outer = backdrop.current
    if (!sheet || !outer) return
    const active = document.activeElement
    const previous = active instanceof HTMLElement ? active : null
    const restore = inertOutside(outer)
    ;(
      sheet.querySelector<HTMLElement>('[data-autofocus]') ??
      sheet.querySelector<HTMLElement>(FOCUSABLE) ??
      sheet
    ).focus()
    return () => {
      restore()
      if (previous?.isConnected) previous.focus()
    }
  }, [])

  // Back from the discard prompt: if focus did not land inside this sheet
  // (the prompt returns it to whatever had it when it opened, which may
  // have been <body>), put it on the field the person was last in.
  useEffect(() => {
    const sheet = ref.current
    if (asking || !sheet || sheet.contains(document.activeElement)) return
    const target = lastFocused.current
    ;(target?.isConnected && sheet.contains(target) ? target : sheet).focus()
  }, [asking])

  /** A stray tap or Escape: close a clean sheet, ask about a dirty one. */
  function dismiss() {
    if (latest.current.dirty) setAsking(true)
    else latest.current.onClose()
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') {
      // The innermost sheet answers: one Escape closes one sheet.
      e.stopPropagation()
      dismiss()
      return
    }
    if (e.key !== 'Tab' || !ref.current) return
    const items = Array.from(ref.current.querySelectorAll<HTMLElement>(FOCUSABLE))
    const first = items[0]
    const last = items[items.length - 1]
    if (!first || !last) {
      e.preventDefault()
    } else if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  return (
    <div
      className="sheet-backdrop"
      ref={backdrop}
      onKeyDown={onKeyDown}
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return
        // The backdrop is not focusable, so a press on it would otherwise
        // blur the field to <body> before the discard prompt opens, and
        // "Keep editing" would hand focus back to <body>: the phone's
        // keyboard closes and Escape stops reaching the sheet.
        e.preventDefault()
        dismiss()
      }}
    >
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={ref}
        tabIndex={-1}
        onFocus={(e) => {
          if (e.target !== e.currentTarget) lastFocused.current = e.target
        }}
      >
        <div className="sheet-handle" />
        <h2 id={titleId}>{title}</h2>
        {subtitle ? (
          <p className="meta" style={{ marginTop: 0 }}>
            {subtitle}
          </p>
        ) : null}
        {children}
      </div>
      {asking ? (
        <ConfirmSheet
          title={t('web_sheet_discard_title')}
          body={t('web_sheet_discard_body')}
          confirmLabel={t('web_sheet_discard')}
          cancelLabel={t('web_sheet_keep_editing')}
          onConfirm={() => {
            setAsking(false)
            latest.current.onClose()
          }}
          onCancel={() => setAsking(false)}
        />
      ) : null}
    </div>
  )
}

/**
 * Ask before a destructive write: the one confirmation every screen uses,
 * first written for removing a place on the Students tab [UX-8, UX-9].
 * Nothing is sent until the confirm button is pressed; Cancel, Escape and
 * the backdrop send nothing. It opens with focus on Cancel, the safe
 * choice, so an Enter carried over from the button that opened it (or a
 * second one pressed by reflex) destroys nothing.
 */
export function ConfirmSheet({
  title,
  body,
  confirmLabel,
  cancelLabel,
  busy = false,
  onConfirm,
  onCancel,
}: {
  title: ReactNode
  body?: ReactNode
  confirmLabel: string
  /** Defaults to "Cancel". */
  cancelLabel?: string
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const { t } = useT()
  return (
    <Sheet title={title} onClose={onCancel}>
      {body ? <p className="meta">{body}</p> : null}
      <div className="button-row">
        <button
          type="button"
          className="btn btn-danger btn-money"
          disabled={busy}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
        <button type="button" className="btn btn-text btn-money" data-autofocus onClick={onCancel}>
          {cancelLabel ?? t('action_cancel')}
        </button>
      </div>
    </Sheet>
  )
}

export function Avatar({ letter, primary }: { letter: string; primary?: boolean }) {
  return (
    <span className={primary ? 'avatar primary' : 'avatar'} aria-hidden="true">
      {letter}
    </span>
  )
}

/**
 * A review's rating as five stars, read aloud as "4 out of 5 stars". The
 * rating is the server's whole number; nothing here averages or rounds.
 */
export function RatingStars({ rating }: { rating: number }) {
  const { t } = useT()
  const filled = Math.max(0, Math.min(5, rating))
  return (
    <span role="img" aria-label={t('hub_review_stars', filled)} className="rating-stars">
      {'★'.repeat(filled)}
      {'☆'.repeat(5 - filled)}
    </span>
  )
}

/**
 * An explanation one tap away (declutter), as Android's `InfoButton`: a
 * small "i" that shows `text` under it, so a sentence about how the app
 * works stops sitting on the screen for every visit after the first.
 *
 * Only text that explains goes behind it, never text that prevents a
 * costly mistake: "don't pay this again" stays where the second payment
 * would be made. It holds the text it was given, so it works offline.
 */
export function InfoButton({ text, label }: { text: string; label: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <span className="info">
      <button
        type="button"
        className="icon-btn info-btn"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
      >
        <InfoIcon size={20} />
      </button>
      {open ? (
        <span id={id} role="note" className="info-text">
          {text}
        </span>
      ) : null}
    </span>
  )
}
