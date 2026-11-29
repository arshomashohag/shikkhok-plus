/**
 * The frame every admin screen sits in: its breadcrumbs (drawn in the
 * shell's top bar, `../AdminChrome`), its own h1 and document title, and
 * the screen.
 *
 * Access is the server's to decide. A 403 means this number is not, or
 * no longer, an administrator: the screen says so and offers Sign out
 * rather than an error that suggests trying again, and the shell hides
 * its navigation. A 404 means the request did not come through the admin
 * edge, and says that instead. A 401 never reaches here: the client ends
 * the session and the app returns to sign-in (`../client.ts`).
 */
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import type { ApiError } from '../../api/errors'
import { useT } from '../../i18n/i18n'
import { ErrorCard } from '../../ui/components'
import { ShieldIcon } from '../../ui/icons'
import '../strings'
import { usePageFrame, type Crumb } from '../page'
import { endAdminSession } from '../session'
import { isNotAdmin, isUnavailable } from './mappers'
import './admin.css'
import './admin-v2.css'

export type AdminSection = 'overview' | 'teachers' | 'hub' | 'help'

/** Each section's name, as the rail, the breadcrumbs and the h1 say it. */
export const SECTION_LABEL: Record<AdminSection, string> = {
  overview: 'web_admin_tab_overview',
  teachers: 'web_admin_tab_teachers',
  hub: 'web_admin_tab_hub',
  help: 'web_admin_tab_help',
}

/**
 * The page's h1, which also names the browser tab. After a navigation
 * (not the first load) focus starts here, unless the screen already put
 * it somewhere inside itself on purpose.
 */
function PageHead({
  title,
  subtitle,
  actions,
}: {
  title: string
  subtitle?: ReactNode
  actions?: ReactNode
}) {
  const { key, pathname } = useLocation()
  const heading = useRef<HTMLHeadingElement>(null)
  // The first load of the app has the key "default"; read through a ref so
  // the focus moves once per address, not once per history entry.
  const firstLoad = useRef(key === 'default')
  firstLoad.current = key === 'default'
  useEffect(() => {
    document.title = `${title} · ShikkhokPlus admin`
  }, [title])
  useEffect(() => {
    if (firstLoad.current) return
    const h1 = heading.current
    const active = document.activeElement
    const screen = h1?.closest('main') ?? document.body
    if (active && active !== document.body && screen.contains(active)) return
    h1?.focus({ preventScroll: true })
  }, [pathname])
  return (
    <header className="top-bar admin-pagehead">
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

export function AdminFrame({
  section,
  title,
  subtitle,
  crumbs,
  actions,
  before,
  children,
}: {
  section: AdminSection
  /** The h1; the section's name when not given. */
  title?: string
  subtitle?: ReactNode
  /** After "Admin": the section's name alone when not given. */
  crumbs?: Crumb[]
  actions?: ReactNode
  /** Above the h1, such as a back link. */
  before?: ReactNode
  children: ReactNode
}) {
  const { t } = useT()
  const name = t(SECTION_LABEL[section])
  usePageFrame({ section, crumbs: crumbs ?? [{ label: name }], denied: false })
  return (
    <>
      {before}
      <PageHead title={title ?? name} subtitle={subtitle} actions={actions} />
      {children}
    </>
  )
}

/** A back link that keeps where it leads, such as a filtered list. */
export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link className="btn btn-text btn-small admin-back" to={to}>
      <span aria-hidden="true">←</span> {label}
    </Link>
  )
}

function Denied({ children }: { children: ReactNode }) {
  const { t } = useT()
  usePageFrame({ section: null, crumbs: [], denied: true })
  useLayoutEffect(() => {
    document.title = `${t('web_admin_title')} · ShikkhokPlus`
  }, [t])
  return (
    <div className="card admin-denied" role="alert">
      <span className="admin-denied-icon" aria-hidden="true">
        <ShieldIcon size={28} />
      </span>
      {children}
    </div>
  )
}

/** Shown when the server no longer treats this session as an administrator's. */
export function NotAdmin() {
  const { t } = useT()
  return (
    <Denied>
      <h1>{t('web_admin_not_admin_title')}</h1>
      <p className="meta">{t('web_admin_not_admin_body')}</p>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => endAdminSession('signed-out')}
      >
        {t('web_admin_sign_out')}
      </button>
    </Denied>
  )
}

/** Shown when a request did not come through the admin edge (a 404). */
export function Unavailable() {
  const { t } = useT()
  return (
    <Denied>
      <h1>{t('web_admin_unavailable_title')}</h1>
      <p className="meta">{t('web_admin_unavailable')}</p>
    </Denied>
  )
}

/**
 * A failed load: the not-an-administrator page for a 403, the
 * not-available page for a 404, else the error with Retry.
 */
export function AdminFailure({
  section,
  title,
  error,
  onRetry,
}: {
  section: AdminSection
  title: string
  error: ApiError
  onRetry: () => void
}) {
  if (isNotAdmin(error)) return <NotAdmin />
  if (isUnavailable(error)) return <Unavailable />
  return (
    <AdminFrame section={section}>
      <ErrorCard title={title} error={error} onRetry={onRetry} />
    </AdminFrame>
  )
}

/** A figure with its label, and a line under it. A link when it leads somewhere. */
export function Stat({
  label,
  value,
  sub,
  to,
}: {
  label: string
  value: string
  sub?: string
  to?: string
}) {
  const content = (
    <>
      <span className="label">{label}</span>
      <span className="figure">{value}</span>
      {sub ? <span className="meta">{sub}</span> : null}
    </>
  )
  return to ? (
    <Link className="card kpi admin-stat" to={to}>
      {content}
    </Link>
  ) : (
    <div className="card kpi admin-stat">{content}</div>
  )
}
