/**
 * Pieces the centre screens share: the sentence for a failed call, the
 * Staff · Payroll strip, a confirmation for a write that cannot be undone,
 * and the inline failure with Retry that keeps what was typed [TC-8].
 */
import { useEffect, useRef, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { ApiError } from '../../../api/errors'
import { useT } from '../../../i18n/i18n'
import { Sheet } from '../../../ui/components'
import { BackIcon, WarningIcon } from '../../../ui/icons'
import './centre.css'

type T = (key: string, ...args: (string | number)[]) => string

/** Offline, or the message the server named. */
export function failureText(e: unknown, t: T, message: (k: string) => string): string {
  const error = e instanceof ApiError ? e : null
  return error?.offline
    ? t('web_money_offline_nothing_changed')
    : message(error?.messageKey ?? 'error.unexpected')
}

/** A failure under a form or a list, with Retry when there is something to repeat. */
export function FailureNote({
  text,
  onRetry,
  id,
}: {
  text: string
  onRetry?: () => void
  id?: string
}) {
  const { t } = useT()
  return (
    <div className="banner error" role="alert" id={id}>
      <WarningIcon />
      <span className="grow">{text}</span>
      {onRetry ? (
        <button type="button" className="btn btn-text btn-small" onClick={onRetry}>
          {t('web_centre_retry')}
        </button>
      ) : null}
    </div>
  )
}

const STAFF_TABS = [
  { to: '/centre-staff', label: 'web_centre_tab_staff' },
  { to: '/centre-payroll', label: 'web_centre_tab_payroll' },
] as const

/**
 * Staff and Payroll are one place with two halves. Links, not buttons:
 * each half has its own address, so Back and a shared link land on it.
 */
export function StaffPayrollTabs() {
  const { t } = useT()
  const { pathname } = useLocation()
  return (
    <nav className="tabs centre-tabs" aria-label={t('web_nav_staff_payroll')}>
      {STAFF_TABS.map((tab) => {
        const on = pathname === tab.to || pathname.startsWith(`${tab.to}/`)
        return (
          <Link key={tab.to} to={tab.to} aria-current={on ? 'page' : undefined}>
            {t(tab.label)}
          </Link>
        )
      })}
    </nav>
  )
}

/**
 * Ask before a write that cannot be taken back: the confirm button names
 * the verb and the thing ("Approve ৳8,000", "Remove member"). `tone`
 * `primary` is for a step the person is taking forward (draw, approve),
 * `danger` for one that takes something away. Focus opens on the safe
 * choice, so an Enter carried over from the button that opened it sends
 * nothing. A failure shows inside the sheet, which stays open for Retry.
 */
export function ConfirmStep({
  title,
  children,
  confirmLabel,
  cancelLabel,
  tone = 'primary',
  busy = false,
  failure,
  onConfirm,
  onCancel,
}: {
  title: ReactNode
  children?: ReactNode
  confirmLabel: string
  cancelLabel?: string
  tone?: 'primary' | 'danger'
  busy?: boolean
  failure?: string | null
  onConfirm: () => void
  onCancel: () => void
}) {
  const { t } = useT()
  return (
    <Sheet title={title} onClose={onCancel}>
      {children}
      {failure ? <FailureNote text={failure} /> : null}
      <div className="button-row">
        <button
          type="button"
          className={
            tone === 'danger' ? 'btn btn-destructive btn-money' : 'btn btn-primary btn-money'
          }
          disabled={busy}
          aria-busy={busy || undefined}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
        <button type="button" className="btn btn-text btn-money" data-autofocus onClick={onCancel}>
          {cancelLabel ?? t('web_centre_go_back')}
        </button>
      </div>
    </Sheet>
  )
}

/**
 * The top bar of a full-screen form whose Back must ask before throwing
 * typed input away: the shared TopBar navigates at once, this one calls
 * `onBack`, which decides. Same markup, title focus and document title.
 */
export function GuardedTopBar({
  title,
  subtitle,
  onBack,
}: {
  title: string
  subtitle?: ReactNode
  onBack: () => void
}) {
  const { t } = useT()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    document.title = `${title} · ShikkhokPlus`
  }, [title])
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
  }, [])
  return (
    <header className="top-bar">
      <button type="button" className="icon-btn" aria-label={t('action_back')} onClick={onBack}>
        <BackIcon size={24} />
      </button>
      <div className="titles">
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {subtitle ? <p className="subtitle">{subtitle}</p> : null}
      </div>
    </header>
  )
}

/**
 * Warn before the tab closes or reloads over typed input. In-app Back is
 * guarded by the screen itself, which asks in its own words.
 */
export function useLeaveWarning(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
}

/**
 * A count in words: `<key>_one` for exactly one, `<key>_other` otherwise,
 * each filled with the number. Bangla says both the same way.
 */
export function countText(t: T, key: string, n: number): string {
  return t(n === 1 ? `${key}_one` : `${key}_other`, n)
}

/** A status in words on a tinted badge: shape and words, never colour alone. */
export function Badge({ tone, children }: { tone: string; children: ReactNode }) {
  return <span className={`chip ${tone}`}>{children}</span>
}
