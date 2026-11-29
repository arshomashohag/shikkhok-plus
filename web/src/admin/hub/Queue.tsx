/**
 * Public-hub moderation: open reports, photos, reviews and replies waiting
 * for a decision, and suspended listings, in the order the server sends
 * them (oldest first; open reports child safety first).
 *
 * A split pane on a desktop window: the queue on the left, the selected
 * item on the right. On a phone, one item at a time with Previous and
 * Next. The four queues are real tabs, each with its count.
 *
 * **Deciding is fast and never silent.** Approve is one click; Reject and
 * Suspend open a dialog whose reason is required and never preselected.
 * After a decision the item leaves the list here, without re-reading the
 * others, the next one is selected and focus moves to it, and the toast
 * names what the server recorded. There is no Undo: the server cannot
 * reverse a decision. A failed decision changes nothing, keeps the item
 * selected and moves focus to the error.
 *
 * **Shortcuts work only while the queue has focus**: J or K (and the
 * arrow keys) move, A approves, R opens the rejection. They never fire
 * from anywhere else on the page.
 *
 * What may be seen is the server's decision: a reporter or a review's
 * author is an opaque reference, a guest reporter is "a guest", a photo
 * names only its page, and nothing else about a student or guardian is in
 * the queue [TC-14] [D-6].
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useResource } from '../../core/useResource'
import { useWide } from '../../core/useWide'
import { useT } from '../../i18n/i18n'
import { Loading, Snackbar, StaleBanner } from '../../ui/components'
import { BackIcon, ChevronIcon, CheckCircleIcon, WarningIcon } from '../../ui/icons'
import { useQueueCounts } from '../counts'
import { readHubQueue } from '../screens/api'
import { AdminFrame, NotAdmin, Unavailable } from '../screens/AdminFrame'
import { isNotAdmin, isUnavailable } from '../errors'
import { MediaDetail } from './MediaDetail'
import { ListingDetail, ReportDetail } from './ReportDetail'
import { ReviewDetail } from './ReviewDetail'
import {
  WaitBadge,
  reasonLabel,
  rowKey,
  type Decided,
  type DetailActions,
  type Item,
  type Tab,
} from './shared'

interface QueueTab {
  id: Tab
  label: string
  empty: string
}

const TABS: readonly [QueueTab, ...QueueTab[]] = [
  { id: 'report', label: 'web_admin_hub_tab_reports', empty: 'web_admin_hub_reports_empty' },
  { id: 'media', label: 'web_admin_hub_tab_media', empty: 'web_admin_hub_media_empty' },
  { id: 'review', label: 'web_admin_hub_tab_reviews', empty: 'web_admin_hub_reviews_empty' },
  { id: 'listing', label: 'web_admin_hub_tab_suspended', empty: 'web_admin_hub_suspended_empty' },
]

/** Queues whose items are approved or rejected, and so take A and R. */
const DECIDES = (tab: Tab) => tab === 'media' || tab === 'review'

/** The line above an item's title: what it is. */
function kindLabel(item: Item, t: (k: string, ...a: (string | number)[]) => string): string {
  const what = t(`web_admin_hub_kind_${item.target_kind}`)
  if (item.kind === 'report') return t('web_admin_hub_report_on', what)
  if (item.kind === 'listing') return t('web_admin_hub_kind_suspended')
  return what
}

/** The list's second line: the reason, or where it is from. */
function subLine(item: Item, t: (k: string, ...a: (string | number)[]) => string): string {
  if (item.kind === 'report') {
    const who = item.reporter_kind === 'guest' ? t('web_admin_hub_guest_report') : null
    return [reasonLabel(t, item.reason), who].filter(Boolean).join(' · ')
  }
  if (item.kind === 'listing') return reasonLabel(t, item.reason)
  return t(`web_admin_hub_kind_${item.target_kind}`)
}

const NONE: ReadonlySet<string> = new Set()

export function AdminHubQueue() {
  const { t } = useT()
  const wide = useWide()
  const [params, setParams] = useSearchParams()
  const asked = params.get('tab')
  const tab: Tab = TABS.find((x) => x.id === asked)?.id ?? 'report'
  const { resource, reload } = useResource(() => readHubQueue(tab), [tab])
  const { counts, setCount } = useQueueCounts()

  // The items on screen: the server's list, less what was decided here
  // since that read. A new read starts again from the server's list.
  const loadedAt = resource.state === 'loaded' ? resource.loadedAt : null
  const [edits, setEdits] = useState<{ at: Date | null; removed: ReadonlySet<string> }>({
    at: null,
    removed: new Set(),
  })
  const removed = edits.at === loadedAt ? edits.removed : NONE
  const items =
    resource.state === 'loaded' ? resource.data.items.filter((i) => !removed.has(rowKey(i))) : []
  const [chosen, setSelected] = useState<string | null>(null)
  // The chosen item while it is still in the list, else the first.
  const selected =
    chosen && items.some((i) => rowKey(i) === chosen) ? chosen : items[0] ? rowKey(items[0]) : null
  const [toast, setToast] = useState<string | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const detailHeading = useRef<HTMLHeadingElement>(null)
  const emptyHeading = useRef<HTMLHeadingElement>(null)
  const shortcuts = useRef<DetailActions>({})
  /** Where focus goes after the next render: an item, the detail, or the empty state. */
  const pendingFocus = useRef<'item' | 'detail' | 'empty' | null>(null)

  const shown = loadedAt ? items.length : null
  useEffect(() => {
    if (shown !== null) setCount(tab, shown)
  }, [shown, tab, setCount])

  useLayoutEffect(() => {
    const where = pendingFocus.current
    if (!where) return
    pendingFocus.current = null
    if (where === 'empty') emptyHeading.current?.focus()
    else if (where === 'detail') detailHeading.current?.focus()
    else
      listRef.current
        ?.querySelector<HTMLElement>(`[data-key="${CSS.escape(selected ?? '')}"]`)
        ?.focus()
  })

  const index = items.findIndex((i) => rowKey(i) === selected)
  const current = index >= 0 ? items[index] : undefined

  function choose(next: Tab) {
    setToast(null)
    setSelected(null)
    setParams(next === 'report' ? {} : { tab: next }, { replace: true })
  }

  function select(i: number, focus: boolean) {
    const item = items[i]
    if (!item) return
    setSelected(rowKey(item))
    if (focus) pendingFocus.current = wide ? 'item' : 'detail'
  }

  function decided(item: Item, d: Decided) {
    if (!d.leaves) {
      setToast(d.text)
      return
    }
    const at = items.findIndex((i) => rowKey(i) === rowKey(item))
    const rest = items.filter((i) => rowKey(i) !== rowKey(item))
    const next = rest[Math.min(Math.max(at, 0), rest.length - 1)]
    setEdits({ at: loadedAt, removed: new Set([...removed, rowKey(item)]) })
    setSelected(next ? rowKey(next) : null)
    pendingFocus.current = next ? (wide ? 'item' : 'detail') : 'empty'
    setToast(t(next ? 'web_admin_hub_toast_next' : 'web_admin_hub_toast_clear', d.text))
  }

  function onListKey(e: React.KeyboardEvent<HTMLUListElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const key = e.key.toLowerCase()
    if (key === 'j' || e.key === 'ArrowDown') select(Math.min(index + 1, items.length - 1), true)
    else if (key === 'k' || e.key === 'ArrowUp') select(Math.max(index - 1, 0), true)
    else if (e.key === 'Home') select(0, true)
    else if (e.key === 'End') select(items.length - 1, true)
    else if (key === 'a' && DECIDES(tab)) shortcuts.current.approve?.()
    else if (key === 'r' && DECIDES(tab)) shortcuts.current.reject?.()
    else return
    e.preventDefault()
  }

  const tabOf = (id: Tab) => TABS.find((x) => x.id === id) ?? TABS[0]
  const tabLabel = (id: Tab) => t(tabOf(id).label)

  if (resource.state === 'failed' && isNotAdmin(resource.error)) return <NotAdmin />
  if (resource.state === 'failed' && isUnavailable(resource.error)) return <Unavailable />

  // --- the panel's contents
  let panel: React.ReactNode
  if (resource.state === 'loading') panel = <Loading rows={4} />
  else if (resource.state === 'failed')
    panel = (
      <div className="card empty" role="alert">
        <WarningIcon size={28} />
        <h2>{t('web_admin_hub_load_failed')}</h2>
        <p>
          {resource.error.offline
            ? t('web_admin_hub_load_failed_offline')
            : t('web_admin_hub_load_failed_body')}
        </p>
        <button type="button" className="btn btn-primary" onClick={reload}>
          {t('auth_retry')}
        </button>
      </div>
    )
  else if (items.length === 0) {
    const other = TABS.find((x) => x.id !== tab && x.id !== 'listing' && (counts[x.id] ?? 0) > 0)
    panel = (
      <div className="card empty mod-clear">
        <CheckCircleIcon size={32} />
        <h2 ref={emptyHeading} tabIndex={-1}>
          {t('web_admin_hub_clear')}
        </h2>
        <p>{t(tabOf(tab).empty)}</p>
        {other ? (
          <button type="button" className="btn btn-tonal" onClick={() => choose(other.id)}>
            {t('web_admin_hub_go_to', t(other.label), counts[other.id] ?? 0)}
          </button>
        ) : null}
      </div>
    )
  } else {
    const list = wide ? (
      <section
        className="card flush mod-list-card"
        aria-label={t('web_admin_hub_queue_of', tabLabel(tab))}
      >
        <ul
          ref={listRef}
          className="mod-list"
          role="listbox"
          aria-label={t(
            DECIDES(tab) ? 'web_admin_hub_list_label_decide' : 'web_admin_hub_list_label_move',
          )}
          onKeyDown={onListKey}
        >
          {items.map((item, i) => {
            const key = rowKey(item)
            const on = key === selected
            return (
              <li
                key={key}
                data-key={key}
                role="option"
                aria-selected={on}
                tabIndex={on ? 0 : -1}
                className={on ? 'mod-item on' : 'mod-item'}
                onClick={() => select(i, true)}
              >
                <span className="title">{item.title ?? ''}</span>
                <span className="meta">{subLine(item, t)}</span>
                <span className="mod-tags">
                  <WaitBadge item={item} />
                  {/* A photo's or review's reason says why a report held it. */}
                  {(item.kind === 'media' || item.kind === 'review') && item.reason ? (
                    <span className="chip chip-overdue">{t('web_admin_hub_media_held')}</span>
                  ) : null}
                </span>
              </li>
            )
          })}
        </ul>
        <p className="mod-keys" aria-hidden="true">
          <strong>{t('web_admin_hub_keys_title')}</strong> <kbd>J</kbd>
          <kbd>K</kbd> {t('web_admin_hub_key_move')}
          {DECIDES(tab) ? (
            <>
              {' · '}
              <kbd>A</kbd> {t('web_admin_hub_key_approve')} · <kbd>R</kbd>{' '}
              {t('web_admin_hub_key_reject')}
            </>
          ) : null}
        </p>
      </section>
    ) : null

    const detail = current ? (
      <section className="card mod-detail" aria-labelledby="mod-detail-h">
        <div className="mod-detail-head">
          <div className="grow">
            <p className="mod-over">{kindLabel(current, t)}</p>
            <h2 id="mod-detail-h" ref={detailHeading} tabIndex={-1}>
              {current.title ?? ''}
            </h2>
          </div>
          <div className="mod-pager">
            <span className="meta">{t('web_admin_hub_position', index + 1, items.length)}</span>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('web_admin_hub_prev')}
              disabled={index <= 0}
              onClick={() => select(index - 1, !wide)}
            >
              <BackIcon size={20} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('web_admin_hub_next')}
              disabled={index >= items.length - 1}
              onClick={() => select(index + 1, !wide)}
            >
              <ChevronIcon size={20} />
            </button>
          </div>
        </div>
        {current.kind === 'media' ? (
          <MediaDetail
            key={rowKey(current)}
            item={current}
            shortcuts={shortcuts}
            onDecided={(d) => decided(current, d)}
          />
        ) : current.kind === 'review' ? (
          <ReviewDetail
            key={rowKey(current)}
            item={current}
            shortcuts={shortcuts}
            onDecided={(d) => decided(current, d)}
          />
        ) : current.kind === 'report' ? (
          <ReportDetail
            key={rowKey(current)}
            item={current}
            onDecided={(d) => decided(current, d)}
          />
        ) : (
          <ListingDetail
            key={rowKey(current)}
            item={current}
            onDecided={(d) => decided(current, d)}
          />
        )}
      </section>
    ) : null

    panel = (
      <>
        {resource.error ? (
          <StaleBanner error={resource.error} loadedAt={resource.loadedAt} />
        ) : null}
        <div className={wide ? 'mod-split' : 'mod-single'}>
          {list}
          {detail}
        </div>
      </>
    )
  }

  return (
    <AdminFrame
      section="hub"
      title={t('web_admin_hub_title')}
      subtitle={t('web_admin_hub_sub')}
      crumbs={[{ label: t('web_admin_tab_hub'), to: '/hub' }, { label: tabLabel(tab) }]}
    >
      <QueueTabs tab={tab} counts={counts} onChoose={choose} />
      <div role="tabpanel" id="mod-panel" aria-labelledby={`mod-tab-${tab}`}>
        {panel}
      </div>
      {toast ? <Snackbar text={toast} onDismiss={() => setToast(null)} /> : null}
    </AdminFrame>
  )
}

/** The four queues, as tabs: arrow keys move between them, each shows its count. */
function QueueTabs({
  tab,
  counts,
  onChoose,
}: {
  tab: Tab
  counts: ReturnType<typeof useQueueCounts>['counts']
  onChoose: (tab: Tab) => void
}) {
  const { t } = useT()
  const refs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({})

  function onKey(e: React.KeyboardEvent) {
    const at = TABS.findIndex((x) => x.id === tab)
    let to = -1
    if (e.key === 'ArrowRight') to = (at + 1) % TABS.length
    else if (e.key === 'ArrowLeft') to = (at - 1 + TABS.length) % TABS.length
    else if (e.key === 'Home') to = 0
    else if (e.key === 'End') to = TABS.length - 1
    if (to < 0) return
    e.preventDefault()
    const next = TABS[to]?.id
    if (!next) return
    onChoose(next)
    refs.current[next]?.focus()
  }

  return (
    <div
      className="tabs mod-tabs"
      role="tablist"
      aria-label={t('web_admin_hub_queues')}
      onKeyDown={onKey}
    >
      {TABS.map((x) => {
        const n = counts[x.id]
        return (
          <button
            key={x.id}
            ref={(el) => {
              refs.current[x.id] = el
            }}
            id={`mod-tab-${x.id}`}
            type="button"
            role="tab"
            aria-selected={tab === x.id}
            aria-controls="mod-panel"
            tabIndex={tab === x.id ? 0 : -1}
            onClick={() => onChoose(x.id)}
          >
            <span>{t(x.label)}</span>
            <span className="tab-count">
              {n === null ? (
                <>
                  <span aria-hidden="true">—</span>
                  <span className="visually-hidden">{t('web_admin_count_unknown')}</span>
                </>
              ) : (
                n
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}
