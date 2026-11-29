/**
 * The notifications bell in every family app bar [v2]: the inbox one tap
 * from each top-level screen, with the server's unread count on it. The
 * count is the inbox's own `unread`, never a tally made here.
 */
import { Link } from 'react-router'
import { useT } from '../../i18n/i18n'
import { BellIcon } from '../../ui/icons'
import { useUnreadCount } from '../account/area/unread'
import { accountPaths } from './reader'
import './family.css'

export function NotificationsBell() {
  const { t } = useT()
  const unread = useUnreadCount() ?? 0
  return (
    <Link
      className="icon-btn family-bell"
      to={accountPaths.inbox()}
      aria-label={unread > 0 ? t('web_family_bell_unread', unread) : t('inbox_title')}
      title={t('inbox_title')}
    >
      <BellIcon size={22} />
      {unread > 0 ? (
        <span className="family-bell-count" aria-hidden="true">
          {unread > 99 ? '99+' : unread}
        </span>
      ) : null}
    </Link>
  )
}
