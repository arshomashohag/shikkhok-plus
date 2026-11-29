/**
 * Ask before leaving a screen that holds something the person would lose:
 * a form with typed input, or codes shown only once.
 *
 * The app uses `BrowserRouter`, which has no navigation blocker, so this
 * guards the ways out it can see: a click on any in-app link (the bottom
 * bar, the rail, a link in the page) and, through `ask`, the screen's own
 * Back button. A reload or a closed tab gets the browser's own prompt.
 * The browser's Back button is not stopped; screens that need it to work
 * keep their steps in the URL instead.
 *
 * A link that stays on the same path (another step of the same flow,
 * which keeps what was typed) is let through.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

export interface LeaveGuard {
  /** True while a way out is waiting for the person's answer. */
  asking: boolean
  /** Leave now if nothing would be lost, else ask first. */
  ask: (leave: () => void) => void
  /** The person chose to leave. */
  confirm: () => void
  /** The person chose to stay. */
  cancel: () => void
}

function sameOrigin(url: URL): boolean {
  return url.origin === window.location.origin
}

/**
 * @param active Whether leaving would lose something now
 * @param stays Whether a link to this path stays inside the guarded screen
 */
export function useLeaveGuard(
  active: boolean,
  stays: (pathname: string) => boolean = (p) => p === window.location.pathname,
): LeaveGuard {
  const [pending, setPending] = useState<(() => void) | null>(null)
  const latest = useRef({ active, stays })
  useEffect(() => {
    latest.current = { active, stays }
  })
  /** A link the person already agreed to follow, let through once. */
  const allowed = useRef<HTMLAnchorElement | null>(null)

  useEffect(() => {
    if (!active) return
    const onClick = (e: MouseEvent) => {
      if (!latest.current.active || e.defaultPrevented) return
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const target = e.target instanceof Element ? e.target : null
      const anchor = target?.closest('a[href]')
      if (!(anchor instanceof HTMLAnchorElement)) return
      if (allowed.current === anchor) {
        allowed.current = null
        return
      }
      if (anchor.target && anchor.target !== '_self') return
      if (anchor.hasAttribute('download')) return
      const url = new URL(anchor.href, window.location.href)
      if (!sameOrigin(url) || latest.current.stays(url.pathname)) return
      e.preventDefault()
      e.stopPropagation()
      setPending(() => () => {
        allowed.current = anchor
        anchor.click()
      })
    }
    const onUnload = (e: BeforeUnloadEvent) => {
      if (latest.current.active) e.preventDefault()
    }
    document.addEventListener('click', onClick, true)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('beforeunload', onUnload)
    }
  }, [active])

  const ask = useCallback((leave: () => void) => {
    if (latest.current.active) setPending(() => leave)
    else leave()
  }, [])
  const confirm = useCallback(() => {
    const leave = pending
    setPending(null)
    leave?.()
  }, [pending])
  const cancel = useCallback(() => setPending(null), [])

  return { asking: pending !== null, ask, confirm, cancel }
}
