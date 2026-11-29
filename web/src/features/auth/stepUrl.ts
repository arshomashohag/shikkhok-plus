/**
 * A multi-step flow's step, kept in the address as `?step=<name>`, so
 * the browser's Back button goes back one step instead of leaving the
 * flow [audit A3, A4].
 *
 * **Only the step's name goes in the address**, never anything typed: a
 * number, a code or a password in a URL would be kept in history
 * [NFR3.3]. What a step needs lives in the screen's memory, so an
 * address naming a step the screen cannot show yet (typed, or reached by
 * Forward after starting again) is put back to the step on screen.
 *
 * The screen owns its step. This hook only mirrors it:
 *
 * - the screen moves on → the address gains an entry (Back returns);
 * - the screen moves back by itself (start again, a lapsed token) → the
 *   address is replaced, so Forward cannot reach the abandoned step;
 * - the address moves back (Back, or a link to an earlier step) →
 *   `onBack` is called with the step named, and the screen goes there.
 */
import { useEffect, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

export function useStepInUrl<S extends string>(
  current: S,
  order: readonly S[],
  onBack: (to: S) => void,
): void {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const named = params.get('step')
  const first = order[0] as S
  const fromUrl = (order as readonly string[]).includes(named ?? '') ? (named as S) : first
  const last = useRef(current)
  const back = useRef(onBack)
  useEffect(() => {
    back.current = onBack
  })

  useEffect(() => {
    const index = (s: S) => Math.max(0, order.indexOf(s))
    const put = (step: S, replace: boolean) =>
      navigate({ search: step === first ? '' : `?step=${step}` }, { replace })
    if (last.current !== current) {
      const forward = index(current) > index(last.current)
      last.current = current
      if (fromUrl !== current) void put(current, !forward)
      return
    }
    if (fromUrl === current) return
    if (index(fromUrl) < index(current)) back.current(fromUrl)
    else void put(current, true)
  }, [current, fromUrl, first, order, navigate])
}
