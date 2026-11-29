/**
 * The tabs each lens sees. Redesign v2 ("Calm Ledger"): the teacher lands
 * on Today, and money has one home -- the Money tab, which opens on the
 * payments waiting to be verified and carries their count, on the phone's
 * bottom bar as well as the desktop rail.
 *
 * A wide window's rail also lists the centre and hub tools in their own
 * labelled sections, so the phone's five slots stay for daily work and
 * the long tail is one click away on a desktop.
 */
import type { Lens } from '../session/session'

export type TabIcon =
  | 'home'
  | 'layers'
  | 'wallet'
  | 'users'
  | 'mail'
  | 'more'
  | 'verify'
  | 'calendar'
  | 'building'
  | 'store'
  | 'star'

export interface Tab {
  to: string
  label: string
  icon: TabIcon
  /**
   * Other paths under which this tab counts as the current one: the
   * Money tab stays lit on Dues, Collections and a seat's fee history,
   * which are all part of it.
   */
  match?: readonly string[]
  /** Which count, if any, this tab carries. */
  badge?: 'verify' | 'unread'
  /**
   * Only in the desktop side rail, under a section heading. The phone's
   * bar keeps its five slots; these screens are reached from More there.
   */
  section?: 'centre' | 'hub'
}

/** Every path the Money tab owns, so it stays the current tab across them. */
export const MONEY_PATHS: readonly string[] = [
  '/money',
  '/verify',
  '/dues',
  '/collections',
  '/expenses',
  '/money-summary',
  '/payment-methods',
  '/extra-fees',
  '/seats',
]

/** The family Fees tab: every seat's dues, both lenses. */
export const FAMILY_FEES = '/fees'

export function tabsFor(lens: Lens | null, inCentre = false): Tab[] {
  const more: Tab = { to: '/more', label: 'nav_more', icon: 'more', badge: 'unread' }
  switch (lens) {
    case 'teacher': {
      const tabs: Tab[] = [
        { to: '/today', label: 'nav_today', icon: 'home' },
        { to: '/batches', label: 'nav_batches', icon: 'layers' },
        { to: '/students', label: 'nav_students', icon: 'users' },
        {
          to: '/verify',
          label: 'web_nav_money',
          icon: 'wallet',
          match: MONEY_PATHS,
          badge: 'verify',
        },
        more,
      ]
      if (inCentre) {
        tabs.push(
          {
            to: '/centre-timetable',
            label: 'timetable_title',
            icon: 'calendar',
            section: 'centre',
          },
          {
            to: '/centre-staff',
            label: 'web_nav_staff_payroll',
            icon: 'users',
            match: ['/centre-staff', '/centre-payroll'],
            section: 'centre',
          },
          { to: '/centre-members', label: 'web_nav_members', icon: 'building', section: 'centre' },
        )
      }
      tabs.push(
        {
          to: '/more/hub',
          label: 'web_nav_hub_listing',
          icon: 'store',
          match: ['/more/hub/batches', '/more/hub/preview', '/more/hub/feedback'],
          section: 'hub',
        },
        {
          to: '/more/hub/enquiries',
          label: 'hub_enquiry_inbox_title',
          icon: 'mail',
          section: 'hub',
        },
        { to: '/more/hub/reviews', label: 'hub_reviews_title', icon: 'star', section: 'hub' },
      )
      return tabs
    }
    case 'class_teacher':
      return [
        { to: '/my-classes', label: 'nav_my_classes', icon: 'layers' },
        { to: '/my-exams', label: 'nav_my_exams', icon: 'verify' },
        { to: '/my-pay', label: 'nav_my_pay', icon: 'wallet' },
        more,
      ]
    // Family: what is owed is one tap away on its own tab [v2]. The
    // unread count moves to the bell in each family app bar, so More
    // carries none.
    case 'student':
      return [
        { to: '/my-batches', label: 'nav_my_batches', icon: 'layers', match: ['/my'] },
        { to: FAMILY_FEES, label: 'nav_fees', icon: 'wallet' },
        { ...more, badge: undefined },
      ]
    case 'guardian':
      return [
        { to: '/children', label: 'nav_children', icon: 'users', match: ['/child', '/reviews'] },
        { to: FAMILY_FEES, label: 'nav_fees', icon: 'wallet' },
        { ...more, badge: undefined },
      ]
    case null:
      return [{ to: '/invitations', label: 'nav_invitations', icon: 'mail' }, more]
  }
}

/** Whether `pathname` falls under `tab`: its own path or one it owns. */
export function isTabActive(tab: Tab, pathname: string): boolean {
  const under = (base: string) => pathname === base || pathname.startsWith(`${base}/`)
  if (under(tab.to)) return true
  return (tab.match ?? []).some(under)
}

/**
 * Where a lens lands after sign-in. Teachers start on Today, where the
 * next class, the payments to verify and what is owed are one glance.
 */
export function homeFor(lens: Lens | null): string {
  switch (lens) {
    case 'teacher':
      return '/today'
    case 'class_teacher':
      return '/my-classes'
    case 'student':
      return '/my-batches'
    case 'guardian':
      return '/children'
    case null:
      return '/invitations'
  }
}
