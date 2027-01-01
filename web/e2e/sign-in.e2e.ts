/**
 * The first-time sign-in, for each role: a code by SMS, a password, a
 * username. Runs first, and leaves each role signed in for the others.
 */
import {
  PASSWORD,
  codeFor,
  expect,
  seededPhone,
  settled,
  stateFile,
  test,
  type Role,
} from './support'

const HOME: Record<Role, string> = {
  teacher: 'Today',
  guardian: 'Children',
  student: 'My batches',
}

for (const role of ['teacher', 'guardian', 'student'] as const) {
  test(`a ${role} signs in with a code and lands on ${HOME[role]}`, async ({ page }) => {
    const phone = seededPhone(role)
    await page.goto('/signin/code')
    await page.getByRole('textbox', { name: 'Mobile number' }).fill(phone)
    await page.getByRole('button', { name: 'Send code' }).click()
    const code = page.getByRole('textbox', { name: '6-digit code' })
    await expect(code).toBeVisible()
    // It checks by itself after the sixth digit.
    await code.fill(await codeFor(phone))
    await page.getByRole('textbox', { name: 'New password' }).fill(PASSWORD)
    await page.getByRole('textbox', { name: 'Type the password again' }).fill(PASSWORD)
    await page.getByRole('button', { name: 'Save password and sign in' }).click()

    // The seeded accounts have no username, so the gate stands in front.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/username/i)
    await page.getByRole('textbox', { name: 'Username' }).fill(`e2e_${role}`)
    await page.locator('main button[type=submit]').click()

    await settled(page)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(HOME[role])
    await page.context().storageState({ path: stateFile(role) })
  })
}
