/** What the end-to-end tests share: people, codes, and the error watch. */
import { fileURLToPath } from 'node:url'
import { test as base, expect, type Page } from '@playwright/test'

const API = process.env.E2E_API_URL ?? ''

/** Good enough for the server's own rules; a test value for a throwaway database. */
export const PASSWORD = 'quiet river stone 42'

export type Role = 'teacher' | 'guardian' | 'student'

/** The seeded person for a role, as an 11-digit number the way people type it. */
export function seededPhone(role: Role): string {
  const phone = process.env[`E2E_${role.toUpperCase()}_PHONE`]
  if (!phone) throw new Error(`scripts/e2e.sh named no ${role} to sign in as`)
  return phone.replace(/^\+88/, '')
}

/** Where a role's signed-in browser state is kept between the two projects. */
export const stateFile = (role: Role) =>
  fileURLToPath(new URL(`../../build/e2e/state-${role}.json`, import.meta.url))

/** The six digits last "sent" to a number, read from the staging outbox. */
export async function codeFor(phone: string): Promise<string> {
  const answer = await fetch(`${API}/staging/last-otp?phone=${encodeURIComponent(`+88${phone}`)}`)
  if (!answer.ok) throw new Error(`no code waiting for ${phone}: HTTP ${answer.status}`)
  const { message } = (await answer.json()) as { message: string }
  const code = /\b\d{6}\b/.exec(message)?.[0]
  if (!code) throw new Error('the message carries no six-digit code')
  return code
}

/** Wait until the screen has finished loading what it asked for. */
export async function settled(page: Page): Promise<void> {
  await expect(page.locator('#main h1').first()).toBeVisible()
  await expect(page.locator('#main .skeleton')).toHaveCount(0)
}

/** Move to an in-app address without reloading, as a link does. */
export async function visit(page: Page, path: string): Promise<void> {
  await page.evaluate((to) => {
    window.history.pushState({}, '', to)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)
}

/** Create an account through the screens and land in the app. */
export async function signUp(
  page: Page,
  who: { role: 'Teacher' | 'Student' | 'Guardian'; name: string; phone: string; username: string },
): Promise<void> {
  await page.goto('/signup')
  await page.getByRole('radio', { name: new RegExp(`^${who.role}`) }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByLabel('Full name').fill(who.name)
  await page.getByRole('textbox', { name: 'Mobile number' }).fill(who.phone)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('textbox', { name: 'Username' }).fill(who.username)
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill(PASSWORD)
  await page.getByRole('textbox', { name: 'Type the password again' }).fill(PASSWORD)
  await page.getByRole('button', { name: /^Send code to/ }).click()
  const code = page.getByRole('textbox', { name: '6-digit code' })
  await expect(code).toBeVisible()
  await code.fill(await codeFor(who.phone))
  await page.getByRole('button', { name: 'Skip for now' }).click()
  await settled(page)
}

/**
 * What went wrong in a page while nobody was looking: an uncaught
 * exception, a console error (a blocked resource, a React warning), or an
 * answer of 400 and above.
 */
export function watch(page: Page): string[] {
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(`exception: ${e.message}`))
  page.on('console', (m) => {
    // The browser's own line for a failed request; the response says more.
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource'))
      problems.push(`console: ${m.text()}`)
  })
  page.on('response', (r) => {
    if (r.status() >= 400)
      problems.push(
        `HTTP ${r.status()} ${r.request().method()} ${new URL(r.url()).pathname} on ${new URL(page.url()).pathname}`,
      )
  })
  return problems
}

/** `test`, whose page fails the test if anything in {@link watch} happened. */
export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page }, use) => {
      const problems = watch(page)
      await use(problems)
      expect(problems, 'errors the page raised along the way').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }
