/**
 * Teachers and coaching centres, most recently seen first, as the server
 * orders them. A table on a wide window, a list on a phone. Choosing a
 * name opens its subscriber details beside the list.
 *
 * The API returns the whole list in one order and takes no search, sort
 * or page, so there is none here beyond the name search, which only hides
 * rows on screen and decides nothing. The details are subscriber
 * information only: the server sends nothing about students, guardians
 * or the records a teacher keeps [TC-14] [D-6].
 */
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ago, formatDateTime } from '../../core/format'
import { useResource } from '../../core/useResource'
import { useWide } from '../../core/useWide'
import { useT } from '../../i18n/i18n'
import { EmptyState, Loading, StaleBanner } from '../../ui/components'
import { CrossIcon } from '../../ui/icons'
import { readWorkspaces } from './api'
import { AdminFailure, AdminFrame } from './AdminFrame'
import {
  displayRef,
  filterWorkspaces,
  mapWorkspaces,
  PLATFORM_KEY,
  workspaceName,
  type Workspace,
} from './mappers'
import { adminPaths } from './paths'

export function AdminTeachers() {
  const { t } = useT()
  const wide = useWide()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const { resource, reload } = useResource(() => readWorkspaces().then(mapWorkspaces), [])
  /** The row button that opened the details, to return focus to on Close. */
  const opener = useRef<HTMLElement | null>(null)

  if (resource.state === 'loading')
    return (
      <AdminFrame section="teachers">
        <Loading rows={5} />
      </AdminFrame>
    )
  if (resource.state === 'failed')
    return (
      <AdminFailure
        section="teachers"
        title={t('web_admin_tab_teachers')}
        error={resource.error}
        onRetry={reload}
      />
    )

  const all = resource.data
  const shown = filterWorkspaces(all, query)
  const selected = all.find((w) => w.id === open) ?? null

  function show(w: Workspace, from: HTMLElement) {
    opener.current = from
    setOpen(w.id)
  }

  function close() {
    setOpen(null)
    const from = opener.current
    opener.current = null
    if (from?.isConnected) from.focus()
  }

  return (
    <AdminFrame section="teachers" subtitle={t('web_admin_workspaces_count', all.length)}>
      {resource.error ? <StaleBanner error={resource.error} loadedAt={resource.loadedAt} /> : null}
      {all.length === 0 ? (
        <div className="card">
          <EmptyState title={t('web_admin_no_workspaces')} />
        </div>
      ) : (
        <div className={selected ? 'admin-drawer-layout open' : 'admin-drawer-layout'}>
          {selected ? <Subscriber w={selected} onClose={close} /> : null}
          <div className="card flush admin-list-card">
            <div className="toolbar admin-toolbar">
              <div className="field admin-search">
                <label htmlFor="admin-teacher-search">{t('web_admin_filter_name')}</label>
                <input
                  id="admin-teacher-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
            </div>
            {shown.length === 0 ? (
              <p className="meta admin-empty-line">{t('web_admin_no_match')}</p>
            ) : wide ? (
              <WorkspaceTable list={shown} open={open} onOpen={show} />
            ) : (
              <ul className="list">
                {shown.map((w) => (
                  <WorkspaceRow key={w.id} w={w} open={open === w.id} onOpen={show} />
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </AdminFrame>
  )
}

function Platforms({ w }: { w: Workspace }) {
  const { t } = useT()
  if (w.platforms.length === 0) return <span className="meta">{t('web_admin_no_app')}</span>
  return (
    <span className="chips admin-chips">
      {w.platforms.map((p) => (
        <span key={p} className="chip chip-neutral">
          {t(PLATFORM_KEY[p])}
        </span>
      ))}
    </span>
  )
}

function LastSeen({ at, labelled }: { at: string | null; labelled?: boolean }) {
  const { t, lang } = useT()
  if (!at) return <span className="meta">{t('web_admin_never_seen')}</span>
  const when = ago(at, new Date(), t)
  return (
    <span className="admin-when">
      <span>{labelled ? t('web_admin_last_seen', when) : when}</span>
      <span className="meta">{formatDateTime(at, lang, true)}</span>
    </span>
  )
}

function kindLabel(w: Workspace, t: (key: string) => string): string {
  return t(w.kind === 'centre' ? 'web_admin_kind_centre' : 'web_admin_kind_teacher')
}

type OnOpen = (w: Workspace, from: HTMLElement) => void

function WorkspaceTable({
  list,
  open,
  onOpen,
}: {
  list: Workspace[]
  open: string | null
  onOpen: OnOpen
}) {
  const { t, lang } = useT()
  return (
    <div className="table-wrap">
      <table className="data-table">
        <caption className="visually-hidden">{t('web_admin_teachers_caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('web_admin_col_name')}</th>
            <th scope="col">{t('web_admin_col_kind')}</th>
            <th scope="col">{t('web_admin_col_apps')}</th>
            <th scope="col">{t('web_admin_col_joined')}</th>
            <th scope="col" aria-sort="descending">
              {t('web_admin_col_last_seen')}
            </th>
            <th scope="col">
              <span className="visually-hidden">{t('web_admin_help_questions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {list.map((w) => (
            <tr key={w.id} className={open === w.id ? 'admin-row-open' : undefined}>
              <td className={w.name ? 'admin-name' : 'admin-name unnamed'}>
                <button
                  type="button"
                  className="admin-rowbtn"
                  aria-expanded={open === w.id}
                  onClick={(e) => onOpen(w, e.currentTarget)}
                >
                  {workspaceName(w, t)}
                </button>
              </td>
              <td className="admin-nowrap">{kindLabel(w, t)}</td>
              <td>
                <Platforms w={w} />
              </td>
              <td className="admin-nowrap">{formatDateTime(w.joinedAt, lang, true)}</td>
              <td>
                <LastSeen at={w.lastSeenAt} />
              </td>
              <td className="admin-nowrap">
                {w.ref ? (
                  <Link className="btn btn-text btn-small" to={adminPaths.tickets({ ref: w.ref })}>
                    {t('web_admin_help_questions')}
                  </Link>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function WorkspaceRow({ w, open, onOpen }: { w: Workspace; open: boolean; onOpen: OnOpen }) {
  const { t, lang } = useT()
  return (
    <li className="row admin-workspace">
      <div className="grow">
        <button
          type="button"
          className={w.name ? 'admin-rowbtn title' : 'admin-rowbtn title unnamed'}
          aria-expanded={open}
          onClick={(e) => onOpen(w, e.currentTarget)}
        >
          {workspaceName(w, t)}
        </button>
        <span className="meta">
          {kindLabel(w, t)} · {t('web_admin_joined_on', formatDateTime(w.joinedAt, lang, true))}
        </span>
        <div className="admin-workspace-foot">
          <Platforms w={w} />
          <LastSeen at={w.lastSeenAt} labelled />
        </div>
        {w.ref ? (
          <Link
            className="btn btn-text btn-small admin-inline-link"
            to={adminPaths.tickets({ ref: w.ref })}
          >
            {t('web_admin_help_questions')}
          </Link>
        ) : null}
      </div>
    </li>
  )
}

/** One subscriber's details: what the server sends about the workspace, and nothing else. */
function Subscriber({ w, onClose }: { w: Workspace; onClose: () => void }) {
  const { t, lang } = useT()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus()
  }, [w.id])
  return (
    <aside
      className="card admin-drawer"
      aria-labelledby="admin-drawer-h"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
    >
      <div className="admin-drawer-head">
        <p className="mod-over">{t('web_admin_subscriber')}</p>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('web_admin_close_details')}
          onClick={onClose}
        >
          <CrossIcon size={20} />
        </button>
      </div>
      <h2 id="admin-drawer-h" ref={heading} tabIndex={-1} className={w.name ? '' : 'unnamed'}>
        {workspaceName(w, t)}
      </h2>
      <p className="meta">
        {kindLabel(w, t)}
        {w.ref ? (
          <>
            {' '}
            · <span className="mono">{displayRef(w.ref)}</span>
          </>
        ) : null}
      </p>
      <dl className="kv">
        <dt>{t('web_admin_col_joined')}</dt>
        <dd>{formatDateTime(w.joinedAt, lang, true)}</dd>
        <dt>{t('web_admin_col_last_seen')}</dt>
        <dd>
          <LastSeen at={w.lastSeenAt} />
        </dd>
        <dt>{t('web_admin_col_apps')}</dt>
        <dd>
          <Platforms w={w} />
        </dd>
      </dl>
      {w.ref ? (
        <div className="button-row">
          <Link className="btn btn-outline btn-small" to={adminPaths.tickets({ ref: w.ref })}>
            {t('web_admin_help_questions')}
          </Link>
        </div>
      ) : null}
      <p className="meta admin-drawer-note">{t('web_admin_subscriber_note')}</p>
    </aside>
  )
}
