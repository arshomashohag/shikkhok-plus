/**
 * The product's whole loop, with two people and nothing seeded: a teacher
 * opens a batch and adds a student; the student accepts, pays; the teacher
 * checks the payment; both sides agree on what is owed afterwards.
 */
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { expect, settled, signUp, test, watch } from './support'

const REPO = fileURLToPath(new URL('../..', import.meta.url))

/** The nightly job that charges the month, run the way the host's cron runs it. */
function chargeTheMonth(): void {
  execFileSync(process.env.E2E_PYTHON ?? 'python3', ['-m', 'app.fees.commands', 'generate'], {
    cwd: REPO,
    stdio: 'pipe',
  })
}

/** Today's weekday in Dhaka, as the class-day buttons spell it. */
const dhakaDay = () =>
  new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Asia/Dhaka' }).format(new Date())

test('a teacher sets up a batch, takes attendance, and is paid', async ({
  page: teacher,
  browser,
}) => {
  await signUp(teacher, {
    role: 'Teacher',
    name: 'Karim Sir',
    phone: '01799990001',
    username: 'e2e_karim',
  })
  await expect(teacher.getByRole('heading', { name: 'Set up your teaching' })).toBeVisible()

  await test.step('where the money goes', async () => {
    await teacher.getByRole('link', { name: 'Add payment methods' }).click()
    await teacher.goto('/payment-methods/new')
    await teacher.getByRole('button', { name: 'bKash' }).click()
    await teacher.getByRole('textbox', { name: 'Number to send money to' }).fill('01799990001')
    await teacher.getByRole('button', { name: 'Save' }).click()
    await expect(teacher.locator('#main')).toContainText('bKash')
  })

  await test.step('a batch that meets today, from midnight', async () => {
    await teacher.goto('/batches/new')
    await teacher.getByRole('textbox', { name: 'Type a subject' }).fill('Chemistry')
    await teacher.getByRole('button', { name: 'Add', exact: true }).click()
    await teacher.getByRole('textbox', { name: /^Batch name/ }).fill('Evening Chemistry')
    await teacher.getByRole('button', { name: dhakaDay(), exact: true }).click()
    await teacher.getByLabel('Starts').fill('00:00')
    await teacher.getByLabel('Ends').fill('23:45')
    await teacher.getByRole('textbox', { name: /^Monthly fee/ }).fill('1200')
    await teacher.getByRole('button', { name: 'Create batch' }).click()
    await expect(teacher.getByRole('heading', { level: 1 })).toHaveText('Evening Chemistry')
    await expect(teacher.locator('#main')).toContainText('৳1,200/mo')
  })

  await test.step('one student', async () => {
    await teacher.goto('/students/new')
    await teacher.getByRole('textbox', { name: 'Student name' }).fill('Rima Khatun')
    await teacher.getByRole('textbox', { name: "Student's phone" }).fill('01799990002')
    await teacher.getByText('Evening Chemistry').click()
    await expect(teacher.getByRole('checkbox', { name: /^Evening Chemistry/ })).toBeChecked()
    await teacher.getByRole('button', { name: 'Add student' }).click()
    const row = teacher.getByRole('row', { name: /Rima Khatun/ })
    await expect(row).toContainText('Evening Chemistry')
    await expect(row).toContainText('Pending')
    // Soft: wrong copy is reported, and the journey carries on.
    await expect.soft(teacher.locator('#main')).not.toContainText('1 students')
  })

  const student = await (await browser.newContext({ locale: 'en-US' })).newPage()
  const studentProblems = watch(student)
  await test.step('the student accepts the seat', async () => {
    await signUp(student, {
      role: 'Student',
      name: 'Rima Khatun',
      phone: '01799990002',
      username: 'e2e_rima',
    })
    await student.goto('/invitations')
    await student
      .getByRole('button', { name: /accept/i })
      .first()
      .click()
    await student.goto('/my-batches')
    await expect(student.locator('#main')).toContainText('Evening Chemistry')
  })

  await test.step('attendance, and it is there when the class is opened again', async () => {
    await teacher.goto('/batches')
    await teacher
      .getByRole('link', { name: /Evening Chemistry/ })
      .first()
      .click()
    await teacher.getByRole('tab', { name: 'Classes' }).click()
    await teacher.locator('#main a[href*="/classes/"]').first().click()
    await settled(teacher)
    await expect(teacher.locator('#main')).toContainText('Rima Khatun')
    const sent = teacher.waitForResponse(
      (r) => r.url().endsWith('/attendance') && r.request().method() !== 'GET',
    )
    await teacher.getByRole('button', { name: /^Save/ }).last().click()
    expect((await sent).ok()).toBe(true)
    await expect(teacher.getByText('1 present · 0 absent')).toBeVisible()
    // Saving returns to the month; the class then opens as its saved record.
    await teacher.locator('#main a[href*="/classes/"]').first().click()
    await settled(teacher)
    await expect(teacher.locator('#main')).toContainText('1 of 1')
  })

  await test.step('the month is charged, and the student pays it', async () => {
    chargeTheMonth()
    await student.goto('/fees')
    await student
      .getByRole('link', { name: /^Pay ৳1,200/ })
      .first()
      .click()
    await student.getByRole('radio', { name: /^bKash/ }).click()
    await student.getByRole('button', { name: 'Continue' }).click()
    await expect(student.locator('#main')).toContainText('01799-990001')
    await student.getByRole('button', { name: "I've sent ৳1,200" }).click()
    await student.getByRole('textbox', { name: /transaction id/i }).fill('E2E7K2M9QX')
    await student.locator('#main button[type=submit]').click()
    await student.goto('/fees')
    await expect(student.locator('#main')).toContainText('Verifying')
  })

  await test.step('the teacher approves it', async () => {
    await teacher.goto('/verify')
    await expect(teacher.getByRole('option', { name: /Rima Khatun.*৳1,200/ })).toBeVisible()
    await expect(teacher.locator('#main')).toContainText('E2E7K2M9QX')
    await teacher.getByRole('button', { name: 'Approve ৳1,200' }).click()
    await expect(teacher.getByRole('option', { name: /Rima Khatun/ })).toHaveCount(0)
    await teacher.goto('/students')
    await expect(teacher.getByRole('row', { name: /Rima Khatun/ })).toContainText('৳0')
  })

  await test.step('and the student owes nothing', async () => {
    await student.goto('/fees')
    await settled(student)
    await expect(student.locator('#main')).not.toContainText('Verifying')
    await expect(student.getByRole('link', { name: /^Pay ৳/ })).toHaveCount(0)
  })
  expect(studentProblems).toEqual([])
})

test('leaving while attendance is still being saved asks first', async ({ page }) => {
  // Nobody absent and nothing typed is the everyday case: "Everyone starts
  // present". Saving sends the topic, which records the class, and then the
  // attendance; leaving between the two loses the second.
  await signUp(page, {
    role: 'Teacher',
    name: 'Salma Miss',
    phone: '01799990003',
    username: 'e2e_salma',
  })
  await page.goto('/batches/new')
  await page.getByRole('textbox', { name: 'Type a subject' }).fill('Biology')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('textbox', { name: /^Batch name/ }).fill('Morning Biology')
  await page.getByRole('button', { name: dhakaDay(), exact: true }).click()
  await page.getByLabel('Starts').fill('00:00')
  await page.getByLabel('Ends').fill('23:45')
  await page.getByRole('button', { name: 'Create batch' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Morning Biology')
  await page.goto('/students/new')
  await page.getByRole('textbox', { name: 'Student name' }).fill('Tania Islam')
  await page.getByRole('textbox', { name: "Student's phone" }).fill('01799990004')
  await page.getByText('Morning Biology').click()
  await page.getByRole('button', { name: 'Add student' }).click()
  await expect(page.getByRole('row', { name: /Tania Islam/ })).toBeVisible()
  await page.goto('/batches')
  await page
    .getByRole('link', { name: /Morning Biology/ })
    .first()
    .click()
  await page.getByRole('tab', { name: 'Classes' }).click()
  await page.locator('#main a[href*="/classes/"]').first().click()
  await settled(page)

  // Hold the attendance write open, as a slow connection does.
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/attendance', async (route) => {
    if (route.request().method() === 'GET') return route.continue()
    await held
    await route.abort().catch(() => undefined)
  })
  const writing = page.waitForRequest(
    (r) => r.url().endsWith('/attendance') && r.method() !== 'GET',
  )
  await page.getByRole('button', { name: /^Save/ }).last().click()
  await writing

  const asked: string[] = []
  page.on('dialog', (dialog) => {
    asked.push(dialog.type())
    void dialog.accept()
  })
  await page.reload()
  release()
  await settled(page)
  const after = await page.locator('#main').innerText()
  expect(asked, `the class now reads: ${after.replace(/\s+/g, ' ')}`).toEqual(['beforeunload'])
})
