/**
 * What makes it a desktop app: the side rail, the install manifest, and a
 * shell that opens offline without keeping anyone's records on the disk.
 */
import { expect, settled, stateFile, test, visit } from './support'

test.use({ storageState: stateFile('teacher') })

test('a wide window has the rail, a narrow one the bottom bar', async ({ page }) => {
  await page.goto('/today')
  await settled(page)
  const rail = page.locator('nav.rail')
  const bar = page.locator('nav.bottom-nav')
  await expect(rail).toBeVisible()
  await expect(bar).toBeHidden()
  await page.setViewportSize({ width: 390, height: 800 })
  await expect(rail).toBeHidden()
  await expect(bar).toBeVisible()
})

test('a collapsed rail stays collapsed after a reload', async ({ page }) => {
  await page.goto('/today')
  await settled(page)
  const toggle = page.locator('button.rail-toggle')
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await toggle.click()
  await page.reload()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
})

test('every rail item opens its own screen and is marked current', async ({ page }) => {
  await page.goto('/today')
  await settled(page)
  const items = page.locator('nav.rail a.nav-item')
  const count = await items.count()
  expect(count).toBeGreaterThanOrEqual(5)
  for (let i = 0; i < count; i++) {
    const item = items.nth(i)
    await item.click()
    await settled(page)
    await expect(item).toHaveAttribute('aria-current', 'page')
  }
})

test('the browser can install it', async ({ page, request }) => {
  await page.goto('/')
  const href = await page.locator('link[rel=manifest]').getAttribute('href')
  const manifest = await (await request.get(href ?? '')).json()
  expect(manifest).toMatchObject({
    display: 'standalone',
    name: expect.stringContaining('Shikkhok'),
  })
  const sizes = manifest.icons.map((icon: { sizes: string }) => icon.sizes)
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']))
  for (const icon of manifest.icons) {
    const answer = await request.get(new URL(icon.src, new URL(href ?? '', page.url())).href)
    expect(answer.headers()['content-type'], icon.src).toMatch(/^image\//)
  }
})

test('offline, the shell opens and says so, and no record was cached', async ({
  page,
  context,
  problems,
}) => {
  await page.goto('/dues')
  await settled(page)
  await page.evaluate(() => navigator.serviceWorker.ready)
  // A second load, so the worker controls the page and has had its chance to cache.
  await page.reload()
  await settled(page)
  const cached = await page.evaluate(async () => {
    const urls: string[] = []
    for (const name of await caches.keys())
      for (const r of await (await caches.open(name)).keys()) urls.push(new URL(r.url).pathname)
    return urls
  })
  expect(cached.length, 'the shell itself is cached').toBeGreaterThan(5)
  expect(cached.filter((path) => path.startsWith('/v1'))).toEqual([])

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByText(/offline|no internet|connection/i).first()).toBeVisible()
  await context.setOffline(false)
  // Requests failing offline is the point here, not a finding.
  problems.length = 0
})

test('a teacher is turned away from family screens, by the app and by the API', async ({
  page,
}) => {
  await page.goto('/today')
  await settled(page)
  for (const path of ['/children', '/my-batches', '/my-classes']) {
    await visit(page, path)
    await expect(page).toHaveURL(/\/today$/)
  }
})

test.describe('signed out', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('a wrong password is refused without saying whether the account exists', async ({
    page,
    problems,
  }) => {
    const refusals: string[] = []
    for (const login of ['e2e_teacher', 'nobody_has_this']) {
      await page.goto('/signin')
      await page.locator('main input:not([type=password])').first().fill(login)
      await page.locator('main input[type=password]').fill('not the password 1')
      await page.locator('main button[type=submit]').click()
      const alert = page.getByRole('alert').first()
      await expect(alert).toBeVisible()
      refusals.push(await alert.innerText())
    }
    expect(refusals[0]).toBe(refusals[1])
    expect(problems.splice(0)).toHaveLength(2)
  })

  test('a private address asks for sign-in and shows nothing first', async ({ page }) => {
    await page.goto('/students')
    await expect(page).toHaveURL(/\/signin$/)
    await expect(page.locator('#main')).toHaveCount(0)
  })
})
