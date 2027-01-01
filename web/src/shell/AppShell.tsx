/**
 * The frame around every signed-in screen: a bottom bar on a phone-width
 * window and a side rail on a desktop-width one, with the same tabs.
 *
 * On desktop the rail follows the web boards: the mark and a collapse
 * toggle at the top, the tabs as pills, and who is signed in at the
 * bottom. Collapsing keeps the icons and is remembered on this computer.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { request } from '../api/client'
import type { components } from '../api/schema'
import { useT } from '../i18n/i18n'
import { usePwa } from '../pwa/pwa'
import { useReadySession } from '../session/session'
import { useOnline } from '../core/useResource'
import { Avatar, Snackbar } from '../ui/components'
import {
  BuildingIcon,
  CalendarIcon,
  CheckBadgeIcon,
  CloudOffIcon,
  DownloadIcon,
  HomeIcon,
  LayersIcon,
  MailIcon,
  MoreIcon,
  PanelIcon,
  StarIcon,
  StoreIcon,
  UsersIcon,
  WalletIcon,
} from '../ui/icons'
import { useInCentre } from '../session/useInCentre'
import { tabsFor, homeFor, isTabActive, type Tab } from './nav'
import { VerifyCountContext } from './verifyCount'
import { pageWidth } from './pageWidth'
import { useUnreadCount } from '../features/account/area'
import { formatPhone, initial } from '../core/format'
import { MfaPrompt, PasswordPrompt } from '../features/account/security'
import { needsPassword } from '../features/account/security/PasswordPrompt'

const ICONS = {
  home: HomeIcon,
  layers: LayersIcon,
  wallet: WalletIcon,
  users: UsersIcon,
  mail: MailIcon,
  more: MoreIcon,
  verify: CheckBadgeIcon,
  calendar: CalendarIcon,
  building: BuildingIcon,
  store: StoreIcon,
  star: StarIcon,
} as const

const COLLAPSE_KEY = 'sp.rail.collapsed'

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSE_KEY) === '1'
  } catch {
    return false
  }
}

function storeCollapsed(value: boolean): void {
  try {
    if (value) window.localStorage.setItem(COLLAPSE_KEY, '1')
    else window.localStorage.removeItem(COLLAPSE_KEY)
  } catch {
    // Private window: the rail simply opens expanded next time.
  }
}

/**
 * How many payments wait for this teacher, for the rail's count. Read
 * again on every navigation, so deciding one on the Verify screen and
 * moving on shows the new number. Null until known or when it fails --
 * the count is a convenience and never blocks the rail.
 *
 * Asks the count route, which builds no review: the whole queue was read
 * on every route change only to take its length.
 */
function useVerifyCount(enabled: boolean): number | null {
  const { pathname } = useLocation()
  const [count, setCount] = useState<number | null>(null)
  useEffect(() => {
    if (!enabled) return
    let live = true
    request<components['schemas']['VerificationQueueCountResponse']>(
      'GET',
      '/v1/claims/queue/count',
    ).then(
      (q) => {
        if (live) setCount(q.pending)
      },
      () => {
        if (live) setCount(null)
      },
    )
    return () => {
      live = false
    }
  }, [enabled, pathname])
  return enabled ? count : null
}

function NavItems({ tabs, verify, unread }: { tabs: Tab[]; verify: number; unread: number }) {
  const { t, plural } = useT()
  const { pathname } = useLocation()
  // A rail section item (Hub listing under /more/hub) owns its path, so
  // More is not lit as well while it is the current one.
  const sectionActive = tabs.some((tab) => tab.section && isTabActive(tab, pathname))
  const out: ReactNode[] = []
  let lastSection: Tab['section'] | undefined
  for (const tab of tabs) {
    if (tab.section && tab.section !== lastSection) {
      out.push(
        <p key={`section-${tab.section}`} className="rail-section" aria-hidden="true">
          {t(tab.section === 'centre' ? 'web_nav_section_centre' : 'web_nav_section_hub')}
        </p>,
      )
    }
    lastSection = tab.section
    const Icon = ICONS[tab.icon]
    const count = tab.badge === 'verify' ? verify : tab.badge === 'unread' ? unread : 0
    const shown = count > 99 ? '99+' : String(count)
    const active = isTabActive(tab, pathname) && !(tab.to === '/more' && sectionActive)
    out.push(
      <Link
        key={tab.to}
        to={tab.to}
        title={t(tab.label)}
        aria-current={active ? 'page' : undefined}
        className={['nav-item', active ? 'active' : '', tab.section ? 'desktop-only rail-sub' : '']
          .filter(Boolean)
          .join(' ')}
      >
        <span className="nav-icon">
          <Icon size={22} />
          {count > 0 ? (
            <span className="nav-badge" aria-hidden="true">
              {shown}
            </span>
          ) : null}
        </span>
        <span className="nav-label">{t(tab.label)}</span>
        {count > 0 ? (
          <span
            className={tab.badge === 'unread' ? 'nav-count soft' : 'nav-count'}
            aria-label={
              tab.badge === 'unread'
                ? t('web_account_unread_count', count)
                : plural('nav_verify_count', count)
            }
          >
            {shown}
          </span>
        ) : null}
      </Link>,
    )
  }
  return out
}

export function AppShell() {
  const { t } = useT()
  const { session } = useReadySession()
  const pwa = usePwa()
  const online = useOnline()
  const inCentre = useInCentre()
  const tabs = tabsFor(session.lens, inCentre)
  const unread = useUnreadCount() ?? 0
  const verifyCount = useVerifyCount(session.lens === 'teacher')
  const [collapsed, setCollapsed] = useState(readCollapsed)
  // An email-only account has no phone; it is shown by its address.
  const contact = session.me.phone ? formatPhone(session.me.phone) : (session.me.email ?? '')
  const name = session.me.self_name ?? contact
  const role = session.lens ? t(`lens_${session.lens}`) : t('web_role_none')
  const { pathname } = useLocation()
  const width = pageWidth(pathname)
  // The two-step verification suggestion sits on the home screen only.
  const home = pathname === homeFor(session.lens) || pathname === '/today'

  const toggle = () => {
    setCollapsed((c) => {
      storeCollapsed(!c)
      return !c
    })
  }

  return (
    <VerifyCountContext.Provider value={verifyCount}>
      <div className={collapsed ? 'shell rail-collapsed' : 'shell'}>
        <a className="skip-link" href="#main">
          {t('web_skip_to_content')}
        </a>
        <div className="titlebar-drag" />
        <nav className="rail" aria-label="ShikkhokPlus">
          <div className="rail-top">
            <Link className="rail-brand" to={homeFor(session.lens)}>
              <img src={`${import.meta.env.BASE_URL}icons/favicon.svg`} alt="" />
              <span>
                Shikkhok<span className="plus">Plus</span>
              </span>
            </Link>
            <button
              type="button"
              className="rail-toggle"
              onClick={toggle}
              aria-expanded={!collapsed}
              aria-label={collapsed ? t('web_rail_expand') : t('web_rail_collapse')}
              title={collapsed ? t('web_rail_expand') : t('web_rail_collapse')}
            >
              <PanelIcon size={20} />
            </button>
          </div>
          <NavItems tabs={tabs} verify={verifyCount ?? 0} unread={unread} />
          <div className="rail-footer">
            {pwa.canInstall ? (
              <button
                type="button"
                className="btn btn-tonal btn-small"
                onClick={() => void pwa.install()}
                title={t('web_install')}
              >
                <DownloadIcon size={18} />
                <span>{t('web_install')}</span>
              </button>
            ) : null}
            {name ? (
              <Link
                className="rail-me"
                to="/more"
                title={t('web_signed_in_as', name)}
                aria-label={t('web_signed_in_as', name)}
              >
                <Avatar letter={initial(name)} />
                <span className="who">
                  <span className="name">{name}</span>
                  <span className="meta">{[role, contact].filter(Boolean).join(' · ')}</span>
                </span>
              </Link>
            ) : null}
          </div>
        </nav>
        <main id="main" className={`shell-main width-${width}`} tabIndex={-1}>
          {!online ? (
            <div className="banner" role="status" style={{ marginTop: 16 }}>
              <CloudOffIcon />
              <span>{t('web_offline_banner')}</span>
            </div>
          ) : null}
          {/* Setting a password comes first, on every screen until it is done;
            the two-step suggestion waits for it, on the home screen. */}
          <PasswordPrompt />
          {home && !needsPassword(session.me) ? <MfaPrompt /> : null}
          <Outlet />
        </main>
        <nav className="bottom-nav" aria-label="ShikkhokPlus">
          <NavItems
            tabs={tabs.filter((tab) => !tab.section)}
            verify={verifyCount ?? 0}
            unread={unread}
          />
        </nav>
        {pwa.updateReady ? (
          <Snackbar
            text={t('web_update_ready')}
            action={t('web_update_reload')}
            onAction={pwa.applyUpdate}
            onDismiss={pwa.dismissUpdate}
          />
        ) : null}
      </div>
    </VerifyCountContext.Provider>
  )
}
