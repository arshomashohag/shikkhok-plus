/**
 * Every screen a role can reach by following links, opened once in each
 * language on a desktop window. Each must settle with a heading, raise no
 * error, show no broken text and fit the window's width [TC-15].
 *
 * One address per shape: one batch stands for all batches.
 */
import { expect, settled, stateFile, test, visit, type Role } from './support'

/** Far fewer than each role has today; a crawl that found less found nothing. */
const AT_LEAST: Record<Role, number> = { teacher: 35, guardian: 18, student: 15 }

/** Text only a bug puts on a screen: a raw key, a raw value, a raw argument. */
const BROKEN =
  /\bundefined\b|\bNaN\b|\[object |\{\d\}|%\d\$s|\b(?:web|hub|auth|error)_[a-z]+_[a-z_]+\b/

/**
 * The hub preview takes its stylesheet from the public site, whose origin is
 * built in only on a deploy (`VITE_SITE_URL`, web/README.md). Without it the
 * page's own policy blocks the sheet, as documented.
 */
const expectedLocally = (shape: string, problem: string) =>
  shape === '/more/hub/preview' && /\/hub-assets\/hub\.[0-9a-f]+\.css' violates/.test(problem)

const shapeOf = (path: string) =>
  path
    .replace(/[?#].*/, '')
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id')
    .replace(/\d{4}-\d\d(-\d\d)?/g, ':date')

for (const language of ['en', 'bn'] as const) {
  for (const role of ['teacher', 'guardian', 'student'] as const) {
    test.describe(`${role}, ${language}`, () => {
      test.use({ storageState: stateFile(role) })

      test('every reachable screen opens cleanly', async ({ page, problems }, info) => {
        await page.goto('/settings')
        await settled(page)
        if (language === 'bn') {
          await page
            .getByRole('radio', { name: 'বাংলা' })
            .or(page.getByRole('button', { name: 'বাংলা' }))
            .first()
            .click()
          await expect(page.locator('html')).toHaveAttribute('lang', 'bn')
        }

        const queue = ['/', '/more', '/inbox', '/help', '/settings']
        const seen = new Set<string>()
        const wrong: string[] = []
        for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
          const shape = shapeOf(path)
          if (seen.has(shape)) continue
          seen.add(shape)
          const before = problems.length
          await visit(page, path)
          try {
            await settled(page)
          } catch {
            wrong.push(`${shape}: never finished loading`)
            continue
          }
          const found = await page.evaluate(() => ({
            overflow: document.documentElement.scrollWidth - window.innerWidth,
            text: document.querySelector<HTMLElement>('#main')?.innerText ?? '',
            links: [...document.querySelectorAll('a[href^="/"]')].map(
              (a) => a.getAttribute('href') ?? '',
            ),
          }))
          if (found.overflow > 0) wrong.push(`${shape}: ${found.overflow}px wider than the window`)
          const broken = BROKEN.exec(found.text)
          if (broken) wrong.push(`${shape}: shows "${broken[0]}"`)
          wrong.push(
            ...problems
              .splice(before)
              .filter((p) => !expectedLocally(shape, p))
              .map((p) => `${shape}: ${p}`),
          )
          queue.push(...found.links)
        }
        await info.attach('screens opened', { body: [...seen].sort().join('\n') })
        expect(wrong).toEqual([])
        expect(seen.size).toBeGreaterThanOrEqual(AT_LEAST[role])
      })
    })
  }
}
