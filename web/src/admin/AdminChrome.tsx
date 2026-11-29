/**
 * The admin app's frames: the sign-in page (the main app's brand panel,
 * saying what this is for) and, once signed in, the main app's shell
 * pattern -- a side rail on a desktop window and a bottom bar on a phone,
 * with the wordmark and an "Admin" badge -- and a top bar with the
 * breadcrumbs, when the session ends, the language and Sign out.
 *
 * The session's end is the server's `expires_in`, held in `./session.ts`:
 * the clock counts down to it and warns five minutes before.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { usePrefs } from '../core/prefs'
import { MarkOnBlue } from '../features/auth/MarkOnBlue'
import { useT } from '../i18n/i18n'
import {
  CheckIcon,
  HelpIcon,
  HomeIcon,
  LogOutIcon,
  ShieldIcon,
  TeacherIcon,
  WarningIcon,
} from '../ui/icons'
import { CountsProvider, useCountsLoader } from './counts'
import { EMPTY_FRAME, PageFrameProvider, type PageFrame } from './page'
import { endAdminSession, type AdminSession } from './session'
import { formatUntil } from './useAdminSession'
import './admin-app.css'

/** বাংলা ⇄ English, as one button naming the other language. */
export function LanguageToggle({ className = 'btn btn-text btn-small' }: { className?: string }) {
  const { lang, update } = usePrefs()
  const { t } = useT()
  const other = lang === 'bn' ? 'en' : 'bn'
  return (
    <button
      type="button"
      className={className}
      lang={other}
      title={t('web_language')}
      onClick={() => update({ lang: other })}
    >
      {other === 'bn' ? 'বাংলা' : 'English'}
    </button>
  )
}

/** EN | বাংলা, the two languages side by side with the current one pressed. */
function LanguageSwitch() {
  const { lang, update } = usePrefs()
  const { t } = useT()
  return (
    <div className="segmented admin-lang" role="group" aria-label={t('web_language')}>
      <button
        type="button"
        lang="en"
        aria-pressed={lang === 'en'}
        onClick={() => update({ lang: 'en' })}
      >
        EN
      </button>
      <button
        type="button"
        lang="bn"
        aria-pressed={lang === 'bn'}
        onClick={() => update({ lang: 'bn' })}
      >
        বাংলা
      </button>
    </div>
  )
}

function Brand() {
  const { t } = useT()
  return (
    <span className="admin-brand-name">
      <span>
        Shikkhok<span className="plus">Plus</span>
      </span>
      <span className="admin-badge">{t('web_admin_brand_badge')}</span>
    </span>
  )
}

export function AdminAuthFrame({ children }: { children: ReactNode }) {
  const { t } = useT()
  const points = [
    'web_admin_auth_point_allowlist',
    'web_admin_auth_point_two_codes',
    'web_admin_auth_point_hour',
  ]
  return (
    <div className="auth-page admin-auth">
      <aside className="auth-hero">
        <div className="admin-auth-top">
          <div className="auth-brand">
            <MarkOnBlue />
            <Brand />
          </div>
          <LanguageToggle className="btn btn-small admin-lang-on-blue" />
        </div>
        <p className="auth-tagline">{t('web_admin_auth_tagline')}</p>
        <ul className="auth-points">
          {points.map((key) => (
            <li key={key}>
              <CheckIcon size={20} />
              <span>{t(key)}</span>
            </li>
          ))}
        </ul>
        <p className="admin-auth-note">{t('web_admin_auth_note')}</p>
      </aside>
      <div className="auth-panel">
        <div className="auth-card">{children}</div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------ signed in

/** Warn this many minutes before the session ends. */
const WARN_MINUTES = 5

/** Re-render every `ms`, for a clock. */
function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), ms)
    return () => window.clearInterval(timer)
  }, [ms])
  return now
}

/** Whole minutes until the session ends, never below zero. */
export function minutesLeft(expiresAt: number, now: number): number {
  return Math.max(0, Math.ceil((expiresAt - now) / 60_000))
}

type NavId = 'overview' | 'hub' | 'teachers' | 'help'

const NAV: readonly { id: NavId; to: string; label: string; Icon: typeof HomeIcon }[] = [
  { id: 'overview', to: '/', label: 'web_admin_tab_overview', Icon: HomeIcon },
  { id: 'hub', to: '/hub', label: 'web_admin_tab_hub', Icon: ShieldIcon },
  { id: 'teachers', to: '/teachers', label: 'web_admin_tab_teachers', Icon: TeacherIcon },
  { id: 'help', to: '/help', label: 'web_admin_tab_help', Icon: HelpIcon },
]

/** Which section an address is in. */
export function sectionOf(pathname: string): NavId {
  if (pathname.startsWith('/hub')) return 'hub'
  if (pathname.startsWith('/teachers')) return 'teachers'
  if (pathname.startsWith('/help')) return 'help'
  return 'overview'
}

function NavLinks({ waiting }: { waiting: number | null }) {
  const { t } = useT()
  const { pathname } = useLocation()
  const here = sectionOf(pathname)
  return NAV.map(({ id, to, label, Icon }) => {
    const count = id === 'hub' && waiting ? waiting : 0
    const shown = count > 99 ? '99+' : String(count)
    return (
      <Link
        key={id}
        to={to}
        className={id === here ? 'nav-item active' : 'nav-item'}
        aria-current={id === here ? 'page' : undefined}
      >
        <span className="nav-icon">
          <Icon size={22} />
          {count > 0 ? (
            <span className="nav-badge" aria-hidden="true">
              {shown}
            </span>
          ) : null}
        </span>
        <span className="nav-label">{t(label)}</span>
        {count > 0 ? (
          <span className="nav-count" aria-label={t('web_admin_nav_waiting', count)}>
            {shown}
          </span>
        ) : null}
      </Link>
    )
  })
}

/** "Session ends 14:32 · 41 min left", and a warning in the last five minutes. */
function useSessionClock(session: AdminSession) {
  const { t, lang } = useT()
  const now = useNow(15_000)
  const left = minutesLeft(session.expiresAt, now)
  const at = formatUntil(session.expiresAt, lang)
  return {
    line: t('web_admin_session_ends', at, left),
    warning: left <= WARN_MINUTES ? t('web_admin_session_warning', at, left) : null,
  }
}

/** The signed-in frame: rail or bottom bar, top bar, then the screen. */
export function AdminShell({ session }: { session: AdminSession }) {
  const { t } = useT()
  const { pathname } = useLocation()
  const section = sectionOf(pathname)
  const counts = useCountsLoader(section)
  const [frame, setFrame] = useState<PageFrame>(EMPTY_FRAME)
  const setPageFrame = useCallback(
    (next: PageFrame) =>
      setFrame((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next)),
    [],
  )
  const clock = useSessionClock(session)
  const { report, media, review } = counts.counts
  // Suspended listings are not waiting for anything, so they are not counted.
  const known = [report, media, review].filter((n): n is number => n !== null)
  const waiting = known.length ? known.reduce((a, b) => a + b, 0) : null
  const nav = !frame.denied
  const crumbs = frame.crumbs
  const onOverview = frame.section === 'overview'

  return (
    <CountsProvider value={counts}>
      <PageFrameProvider value={setPageFrame}>
        <div className={nav ? 'shell admin-shell' : 'shell admin-shell no-nav'}>
          <a className="skip-link" href="#main">
            {t('web_skip_to_content')}
          </a>
          {nav ? (
            <nav className="rail" aria-label={t('web_admin_nav_label')}>
              <div className="rail-top">
                <Link className="rail-brand" to="/">
                  <img src="/icons/favicon.svg" alt="" />
                  <Brand />
                </Link>
              </div>
              <NavLinks waiting={waiting} />
            </nav>
          ) : null}
          <div className="admin-column">
            <header className="admin-topbar">
              <Link className="admin-topbar-brand mobile-only" to="/">
                <img src="/icons/favicon.svg" alt="" />
                <Brand />
              </Link>
              {nav && crumbs.length ? (
                <nav className="admin-crumbs desktop-only" aria-label={t('web_admin_breadcrumb')}>
                  <ol>
                    <li>
                      {onOverview ? (
                        <span>{t('web_admin_crumb_root')}</span>
                      ) : (
                        <Link to="/">{t('web_admin_crumb_root')}</Link>
                      )}
                    </li>
                    {crumbs.map((c, i) => (
                      <li key={`${i}-${c.label}`}>
                        {c.to && i < crumbs.length - 1 ? (
                          <Link to={c.to}>{c.label}</Link>
                        ) : (
                          <span aria-current={i === crumbs.length - 1 ? 'page' : undefined}>
                            {c.label}
                          </span>
                        )}
                      </li>
                    ))}
                  </ol>
                </nav>
              ) : null}
              <span className="admin-topbar-end">
                <span className="admin-session">{clock.line}</span>
                <LanguageSwitch />
                <button
                  type="button"
                  className="btn btn-outline btn-small admin-signout"
                  onClick={() => endAdminSession('signed-out')}
                >
                  <LogOutIcon size={18} />
                  <span>{t('web_admin_sign_out')}</span>
                </button>
              </span>
            </header>
            <main id="main" className="shell-main admin-main" tabIndex={-1}>
              {clock.warning ? (
                <div className="banner admin-session-warning" role="status">
                  <WarningIcon />
                  <span className="grow">{clock.warning}</span>
                </div>
              ) : null}
              <Outlet />
            </main>
          </div>
          {nav ? (
            <nav className="bottom-nav admin-bottom-nav" aria-label={t('web_admin_nav_label')}>
              <NavLinks waiting={waiting} />
            </nav>
          ) : null}
        </div>
      </PageFrameProvider>
    </CountsProvider>
  )
}
