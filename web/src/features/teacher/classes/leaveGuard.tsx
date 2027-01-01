/**
 * "Discard changes?" before leaving a full-page form that holds typed
 * input: recording a class, creating or editing a batch, the schedule.
 *
 * The app runs on a plain `BrowserRouter`, which has no navigation
 * blocker, so the guard works where a person actually leaves from:
 *
 *  * an in-app link anywhere on the page (the rail, the bottom bar, a
 *    breadcrumb) and the top bar's back arrow — caught before the router
 *    sees the click, and asked about in a confirmation;
 *  * a reload or a closed tab — the browser's own `beforeunload` prompt.
 *
 * Nothing is written by leaving; the confirmation only says what would be
 * lost. A screen that has just saved calls `release()` before it navigates,
 * so its own successful exit is never asked about.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useT } from '../../../i18n/i18n'
import { ConfirmSheet } from '../../../ui/components'

export interface LeaveGuard {
  /** The confirmation, when one is open; render it anywhere on the screen. */
  prompt: ReactNode
  /** Leave on purpose (after a save): no question is asked. */
  release: () => void
  /** Go to `to`, asking first while there are unsaved changes. */
  leave: (to: string) => void
}

/** Where an in-app link points, or null for anything the guard should not hold back. */
function internalTarget(anchor: HTMLAnchorElement, e: MouseEvent): string | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
    return null
  if (anchor.target && anchor.target !== '_self') return null
  if (anchor.hasAttribute('download')) return null
  const url = new URL(anchor.href, window.location.href)
  if (url.origin !== window.location.origin) return null
  return `${url.pathname}${url.search}${url.hash}`
}

export function useLeaveGuard(
  dirty: boolean,
  options: {
    /** Where the top bar's back arrow goes. */
    back: string
    title?: string
    body?: string
    /** The two buttons' words, where "discard" and "keep editing" are not it. */
    leave?: string
    stay?: string
  },
): LeaveGuard {
  const { t } = useT()
  const navigate = useNavigate()
  const [pending, setPending] = useState<string | null>(null)
  const released = useRef(false)
  const state = useRef({ dirty, back: options.back })
  useEffect(() => {
    state.current = { dirty, back: options.back }
  })

  useEffect(() => {
    if (!dirty) return
    released.current = false
    function onClick(e: MouseEvent) {
      if (!state.current.dirty || released.current) return
      const target = e.target instanceof Element ? e.target : null
      // A choice inside a sheet or dialog is that sheet's business.
      if (!target || target.closest('.sheet-backdrop')) return
      const backButton = target.closest('.top-bar > button.icon-btn:first-child')
      if (backButton) {
        e.preventDefault()
        e.stopPropagation()
        setPending(state.current.back)
        return
      }
      const anchor = target.closest('a[href]')
      if (!(anchor instanceof HTMLAnchorElement)) return
      const to = internalTarget(anchor, e)
      if (to === null) return
      e.preventDefault()
      e.stopPropagation()
      setPending(to)
    }
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (!state.current.dirty || released.current) return
      e.preventDefault()
      e.returnValue = ''
    }
    document.addEventListener('click', onClick, true)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [dirty])

  const release = useCallback(() => {
    released.current = true
  }, [])

  const leave = useCallback(
    (to: string) => {
      if (state.current.dirty && !released.current) setPending(to)
      else navigate(to)
    },
    [navigate],
  )

  const prompt =
    pending !== null ? (
      <ConfirmSheet
        title={options.title ?? t('web_leave_title')}
        body={options.body ?? t('web_leave_body')}
        confirmLabel={options.leave ?? t('web_leave_discard')}
        cancelLabel={options.stay ?? t('web_leave_keep')}
        onConfirm={() => {
          const to = pending
          released.current = true
          setPending(null)
          navigate(to)
        }}
        onCancel={() => setPending(null)}
      />
    ) : null

  return { prompt, release, leave }
}
