/**
 * One ticket, as support sees it: its status, which app it came from, the
 * thread and a reply box, Close or Reopen, and beside them who asked
 * (within the administrator boundary: a teacher's name, otherwise a role
 * and a reference) with a link to their other tickets. Back returns to
 * the list it was opened from, filter and all. Every
 * action is a write and needs a connection; the server's answer replaces
 * what is on screen.
 */
import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { formatDateTime } from '../../core/format'
import { useResource } from '../../core/useResource'
import { useT } from '../../i18n/i18n'
import { Loading, StaleBanner } from '../../ui/components'
import { MessageList, ReplyBox, writeErrorText } from '../../features/help/Conversation'
import { BODY_MAX } from '../../features/help/mappers'
import { readAdminTicket, replyAsSupport, setTicketStatus } from './api'
import { AdminFailure, AdminFrame, BackLink } from './AdminFrame'
import { StatusBadge } from './HelpDesk'
import {
  ADMIN_STATUS_KEY,
  mapAdminThread,
  ticketsBack,
  PLATFORM_KEY,
  requesterDetail,
  requesterLabel,
  type AdminThread,
} from './mappers'
import { adminPaths } from './paths'

export function AdminTicketView() {
  const { ticketId = '' } = useParams()
  const { t, lang, message } = useT()
  // The list this ticket was opened from, so Back keeps its filter.
  const from = ticketsBack((useLocation().state as { from?: unknown } | null)?.from)
  const backTo = adminPaths.tickets(from)
  const backLabel = from.ref
    ? t('web_admin_back_person')
    : from.status
      ? t('web_admin_back_status', t(ADMIN_STATUS_KEY[from.status]))
      : t('web_admin_back_all')
  const listCrumb = {
    label: from.status
      ? t('web_admin_crumb_help_filter', t(ADMIN_STATUS_KEY[from.status]))
      : t('web_admin_tab_help'),
    to: backTo,
  }
  const back = <BackLink to={backTo} label={backLabel} />
  const { resource, reload } = useResource(
    () => readAdminTicket(ticketId).then(mapAdminThread),
    [ticketId],
  )
  // The thread the server returned from the last action, until a re-read.
  const [changed, setChanged] = useState<AdminThread | null>(null)
  const [busy, setBusy] = useState(false)
  const [statusError, setStatusError] = useState<{ text: string; retryable: boolean } | null>(null)
  useEffect(() => setChanged(null), [resource])

  if (resource.state === 'loading')
    return (
      <AdminFrame
        section="help"
        title={t('web_admin_ticket_title')}
        before={back}
        crumbs={[listCrumb, { label: t('web_admin_ticket_title') }]}
      >
        <Loading rows={3} />
      </AdminFrame>
    )
  if (resource.state === 'failed')
    return (
      <AdminFailure
        section="help"
        title={t('web_admin_ticket_title')}
        error={resource.error}
        onRetry={reload}
      />
    )

  const thread = changed ?? resource.data
  const { ticket } = thread
  const label = requesterLabel(ticket.requester, t)
  const detail = requesterDetail(ticket.requester, t)
  const next = ticket.status === 'closed' ? 'open' : 'closed'

  async function reply(body: string) {
    setChanged(mapAdminThread(await replyAsSupport(ticketId, body)))
  }

  async function changeStatus() {
    setBusy(true)
    setStatusError(null)
    try {
      setChanged(mapAdminThread(await setTicketStatus(ticketId, next)))
    } catch (e) {
      setStatusError(writeErrorText(e, t('web_admin_action_offline'), message))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AdminFrame
      section="help"
      title={ticket.subject}
      before={back}
      crumbs={[listCrumb, { label: ticket.subject }]}
    >
      {resource.error ? <StaleBanner error={resource.error} loadedAt={resource.loadedAt} /> : null}
      <div className="card admin-ticket-head">
        <dl className="kv">
          <dt>{t('web_admin_asked_from')}</dt>
          <dd>
            {ticket.platform ? t(PLATFORM_KEY[ticket.platform]) : t('web_admin_platform_unknown')}
          </dd>
          <dt>{t('web_admin_col_status')}</dt>
          <dd>
            <StatusBadge status={ticket.status} />
          </dd>
          <dt>{t('web_admin_asked_at')}</dt>
          <dd>{formatDateTime(ticket.createdAt, lang, true)}</dd>
        </dl>
        <div className="button-row">
          <button
            type="button"
            className={next === 'closed' ? 'btn btn-outline btn-small' : 'btn btn-tonal btn-small'}
            disabled={busy}
            onClick={() => void changeStatus()}
          >
            {next === 'closed' ? t('web_admin_close') : t('web_admin_reopen')}
          </button>
        </div>
        {statusError ? (
          <div className="banner error help-error" role="alert">
            <span className="grow">{statusError.text}</span>
            {statusError.retryable ? (
              <button
                type="button"
                className="btn btn-outline btn-small"
                disabled={busy}
                onClick={() => void changeStatus()}
              >
                {t('auth_retry')}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="admin-ticket-layout">
        <div className="admin-ticket-thread">
          <MessageList messages={thread.messages} mine="support" requesterLabel={label} />
          <ReplyBox
            label={t('web_admin_reply_label')}
            sendLabel={t('web_admin_reply_send')}
            offlineText={t('web_help_send_offline')}
            max={BODY_MAX}
            onSend={reply}
          />
        </div>
        <aside className="card admin-asker" aria-labelledby="admin-asker-h">
          <h2 id="admin-asker-h">{t('web_admin_requester')}</h2>
          <p className="title">{label}</p>
          {detail ? <p className="meta">{detail}</p> : null}
          <Link
            className="btn btn-text btn-small"
            to={adminPaths.tickets({ ref: ticket.requester.ref })}
          >
            {t('web_admin_their_tickets')}
          </Link>
          <p className="meta admin-drawer-note">{t('web_admin_requester_note')}</p>
        </aside>
      </div>
    </AdminFrame>
  )
}
