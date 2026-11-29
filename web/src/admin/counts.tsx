/**
 * How many items wait in each moderation queue, for the rail, the queue's
 * tabs and the Overview.
 *
 * The API has no count route, so each count is the length of the queue
 * the server returned: read once when the administrator moves to another
 * section, and set again by the queue screen when it reads or decides an
 * item. Null until known, or when the read failed, and drawn as "—",
 * never as 0.
 */
import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { Schemas } from '../api/endpoints'
import { readHubQueue } from './screens/api'

export type QueueKind = Schemas['AdminHubQueueResponse']['kind']
export type QueueCounts = Record<QueueKind, number | null>

export const QUEUE_KINDS: readonly QueueKind[] = ['report', 'media', 'review', 'listing']

const UNKNOWN: QueueCounts = { report: null, media: null, review: null, listing: null }

interface CountsValue {
  counts: QueueCounts
  setCount: (kind: QueueKind, n: number | null) => void
}

const CountsContext = createContext<CountsValue>({ counts: UNKNOWN, setCount: () => {} })

export const CountsProvider = CountsContext.Provider

export function useQueueCounts(): CountsValue {
  return useContext(CountsContext)
}

/**
 * Read every queue's length whenever `section` changes.
 *
 * @param section The part of the app the administrator is in
 */
export function useCountsLoader(section: string): CountsValue {
  const [counts, setCounts] = useState<QueueCounts>(UNKNOWN)
  const setCount = useCallback(
    (kind: QueueKind, n: number | null) =>
      setCounts((c) => (c[kind] === n ? c : { ...c, [kind]: n })),
    [],
  )
  useEffect(() => {
    let live = true
    for (const kind of QUEUE_KINDS) {
      readHubQueue(kind).then(
        (q) => {
          // A body without a list is no count at all, not zero.
          if (live) setCount(kind, Array.isArray(q.items) ? q.items.length : null)
        },
        () => {
          if (live) setCount(kind, null)
        },
      )
    }
    return () => {
      live = false
    }
  }, [section, setCount])
  return { counts, setCount }
}
