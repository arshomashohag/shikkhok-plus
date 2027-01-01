/**
 * The strip at the top of every Money screen: the one place money lives.
 *
 * On a phone it is three segments -- To verify (with its count), Dues and
 * This month -- the daily work. A wide window also lists Expenses, Summary
 * and Payment methods, which the phone reaches from More. Links, not
 * buttons: each segment is its own address, so Back and a shared link
 * both land on the right one.
 */
import { Link, useLocation } from 'react-router'
import { useT } from '../../../i18n/i18n'
import { useWide } from '../../../core/useWide'
import { useVerifyCountValue } from '../../../shell/verifyCount'

interface MoneyTab {
  to: string
  label: string
  /** Paths, besides `to`, under which this tab is the current one. */
  also?: readonly string[]
  wideOnly?: boolean
}

const TABS: readonly MoneyTab[] = [
  { to: '/verify', label: 'web_money_tab_verify' },
  { to: '/dues', label: 'web_money_tab_dues', also: ['/seats'] },
  { to: '/collections', label: 'web_money_tab_month' },
  { to: '/expenses', label: 'web_money_tab_expenses', wideOnly: true },
  { to: '/money-summary', label: 'web_money_tab_summary', wideOnly: true },
  { to: '/payment-methods', label: 'web_money_tab_methods', wideOnly: true },
]

function current(tab: MoneyTab, pathname: string): boolean {
  return [tab.to, ...(tab.also ?? [])].some((p) => pathname === p || pathname.startsWith(`${p}/`))
}

export function MoneyTabs() {
  const { t, plural } = useT()
  const wide = useWide()
  const { pathname } = useLocation()
  const pending = useVerifyCountValue()
  const tabs = TABS.filter((tab) => wide || !tab.wideOnly)
  return (
    <nav className={wide ? 'money-tabs wide' : 'money-tabs'} aria-label={t('web_money_tabs')}>
      {tabs.map((tab) => {
        const on = current(tab, pathname)
        return (
          <Link
            key={tab.to}
            to={tab.to}
            className={on ? 'money-tab on' : 'money-tab'}
            aria-current={on ? 'page' : undefined}
          >
            <span>{t(tab.label)}</span>
            {tab.to === '/verify' && pending ? (
              <span className="money-tab-count" aria-label={plural('nav_verify_count', pending)}>
                {pending > 99 ? '99+' : pending}
              </span>
            ) : null}
          </Link>
        )
      })}
    </nav>
  )
}
