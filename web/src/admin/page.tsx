/**
 * What the screen on show tells the admin shell: which section it is in,
 * its breadcrumbs for the top bar, and whether access was refused (then
 * the shell offers no navigation, only Sign out).
 */
import { createContext, useContext, useLayoutEffect } from 'react'

export interface Crumb {
  label: string
  /** A link when given; the current page when not. */
  to?: string
}

export interface PageFrame {
  section: string | null
  crumbs: Crumb[]
  denied: boolean
}

export const EMPTY_FRAME: PageFrame = { section: null, crumbs: [], denied: false }

const PageFrameContext = createContext<(frame: PageFrame) => void>(() => {})

export const PageFrameProvider = PageFrameContext.Provider

/** Tell the shell about this screen; compared by value, so a re-render costs nothing. */
export function usePageFrame(frame: PageFrame): void {
  const set = useContext(PageFrameContext)
  const key = JSON.stringify(frame)
  useLayoutEffect(() => {
    set(JSON.parse(key) as PageFrame)
  }, [key, set])
}
