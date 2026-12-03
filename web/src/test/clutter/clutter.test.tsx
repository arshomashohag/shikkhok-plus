/**
 * The clutter budget, web half: each main screen, rendered at phone width
 * from a recorded set of API responses, holds the words and pieces of
 * text recorded in `web/clutter-budget.json`.
 *
 * **Why the whole page and not the first screen.** jsdom lays nothing
 * out, so it cannot tell what is above the fold. The Android screenshot
 * tests count the first screen of the same screens; this counts the page,
 * which still catches a sentence added anywhere. Font sizes are held by
 * `webTypeScale.test.ts`, so they are not counted again here.
 *
 * **Where the responses come from.** Each `<screen>.json` is what the app
 * read from a seeded local API, with every phone number replaced by a
 * `+88017000…` test number. The clock is set to when they were recorded,
 * so "2 h ago" reads the same on every run.
 *
 * **Changing the budget.** Busier than recorded fails; take something off
 * the screen, or raise the budget for a change worth the reading and say
 * why in the PR. Calmer than recorded also fails, so a gain is locked in
 * by the change that made it. Rewrite with
 * `CLUTTER_UPDATE=1 npx vitest run src/test/clutter` and commit the file.
 */
import { cleanup } from '@testing-library/react'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ReactNode } from 'react'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { FeesTab } from '../../features/family/fees'
import { GuardianHome } from '../../features/guardian/GuardianHome'
import { BatchDetail } from '../../features/teacher/BatchDetail'
import { Dues } from '../../features/teacher/Dues'
import { Today } from '../../features/teacher/Today'
import { Verify } from '../../features/teacher/Verify'
import { json } from '../render'
import { mockSignedIn, renderRoutes } from '../signedIn'

interface Recording {
  path: string
  capturedAt: string
  routes: Record<string, { status: number; body: unknown }>
}

interface Clutter {
  words: number
  pieces: number
}

const HERE = join(__dirname)
const BUDGET_FILE = join(HERE, '../../../clutter-budget.json')
const UPDATE = process.env.CLUTTER_UPDATE === '1'

const SCREENS: { name: string; route: string; lens: 'teacher' | 'guardian'; element: ReactNode }[] =
  [
    { name: 'teacher-today', route: '/today', lens: 'teacher', element: <Today /> },
    { name: 'teacher-dues', route: '/dues', lens: 'teacher', element: <Dues /> },
    {
      name: 'batch-students',
      route: '/batches/:batchId',
      lens: 'teacher',
      element: <BatchDetail />,
    },
    { name: 'teacher-verify', route: '/verify', lens: 'teacher', element: <Verify /> },
    { name: 'guardian-children', route: '/children', lens: 'guardian', element: <GuardianHome /> },
    {
      name: 'guardian-fees',
      route: '/fees',
      lens: 'guardian',
      element: <FeesTab reader="child" />,
    },
  ]

/** A word has a letter, a digit or the taka sign, as the measuring script counts it. */
const WORD = /[\p{L}\p{N}৳]/u

/** Text a reader would not see: hidden, or there for a screen reader only. */
function unseen(el: Element): boolean {
  return (
    el.closest('[hidden], [aria-hidden="true"], .vh, .sr-only, template, script, style') !== null
  )
}

/** Words and separate pieces of text in `root`, counting each element with its own text once. */
function measure(root: Element): Clutter {
  const pieces = new Map<Element, string>()
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.textContent?.trim()
    const el = n.parentElement
    if (!text || !el || unseen(el)) continue
    pieces.set(el, `${pieces.get(el) ?? ''} ${text}`)
  }
  let words = 0
  for (const text of pieces.values())
    words += text
      .trim()
      .split(/\s+/)
      .filter((w) => WORD.test(w)).length
  return { words, pieces: pieces.size }
}

/** Waits until nothing says it is loading and the text has stopped changing. */
async function settled(root: Element): Promise<void> {
  let last = ''
  let still = 0
  for (let i = 0; i < 200 && still < 10; i++) {
    await new Promise((r) => setTimeout(r, 50))
    const now = root.textContent ?? ''
    still = now === last && !now.includes('Loading…') ? still + 1 : 0
    last = now
  }
  if (last.includes('Loading…')) throw new Error('The screen was still loading after ten seconds')
}

function readBudget(): Record<string, Clutter> {
  try {
    return JSON.parse(readFileSync(BUDGET_FILE, 'utf8')) as Record<string, Clutter>
  } catch {
    return {}
  }
}

const measured: Record<string, Clutter> = {}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
})

afterAll(() => {
  if (UPDATE) writeFileSync(BUDGET_FILE, `${JSON.stringify(measured, null, 2)}\n`)
})

describe('each main screen holds its clutter budget', () => {
  const budget = readBudget()

  it.each(SCREENS)('$name', { timeout: 15_000 }, async ({ name, route, lens, element }) => {
    const rec = JSON.parse(readFileSync(join(HERE, `${name}.json`), 'utf8')) as Recording
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(rec.capturedAt))
    const me = (rec.routes['/v1/me']?.body ?? {}) as Record<string, unknown>
    mockSignedIn(
      (method, url) => {
        const hit = method === 'GET' ? rec.routes[new URL(url, 'http://x').pathname] : undefined
        return hit ? json(hit.status, hit.body) : undefined
      },
      lens,
      () => me,
    )

    const { container } = renderRoutes([{ path: route, element }], rec.path)
    await settled(container)
    const got = measure(container)
    measured[name] = got
    if (UPDATE) return

    const want = budget[name]
    if (!want) throw new Error(`${name} has no budget yet: rewrite web/clutter-budget.json`)
    expect(
      got.words <= want.words && got.pieces <= want.pieces,
      `${name} is busier than its budget: ${JSON.stringify(got)}, budget ${JSON.stringify(want)}`,
    ).toBe(true)
    expect(got, `${name} is calmer than its budget, so lock the gain in`).toEqual(want)
  })
})
