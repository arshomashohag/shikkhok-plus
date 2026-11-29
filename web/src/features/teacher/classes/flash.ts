/**
 * A one-time confirmation carried to the screen a save returns to — "Class
 * saved · 16 present · 2 absent" on Today after recording a class.
 *
 * It travels in navigation state, never in the URL, so a reload or a
 * pasted link never repeats it, and it holds only words the saving screen
 * already showed. The screen that reads it clears it once shown.
 */
import { useCallback, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'

export interface Flash {
  text: string
  /** Where "Edit" goes back to, when the confirmation offers it. */
  to?: string
}

export function flashState(flash: Flash): { flash: Flash } {
  return { flash }
}

function read(state: unknown): Flash | null {
  const f = (state as { flash?: unknown } | null)?.flash
  if (typeof f !== 'object' || f === null) return null
  const { text, to } = f as Record<string, unknown>
  if (typeof text !== 'string' || !text) return null
  return { text, to: typeof to === 'string' && to.startsWith('/') ? to : undefined }
}

/** The flash this screen was opened with, and a way to put it away. */
export function useFlash(): [Flash | null, () => void] {
  const location = useLocation()
  const navigate = useNavigate()
  const [flash, setFlash] = useState<Flash | null>(() => read(location.state))
  const dismiss = useCallback(() => {
    setFlash(null)
    // Drop it from history too, so Back-then-Forward does not show it again.
    if (read(location.state))
      navigate(`${location.pathname}${location.search}`, { replace: true, state: null })
  }, [location.pathname, location.search, location.state, navigate])
  return [flash, dismiss]
}
