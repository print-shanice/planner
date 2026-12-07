import { test, expect, open, phone } from './fixtures'

test.describe('home', () => {
  test('opens on trips: a schedule by month, side trips in their trip\'s band, past trips after', async ({ page }) => {
    await open(page)
    await expect(page.getByRole('heading', { level: 1, name: 'planner' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'upcoming trips' })).toBeVisible()
    await expect(page.getByText('january 2027', { exact: true })).toBeVisible()
    // the next trip opens on the day you were reading
    await expect(page.getByRole('link', { name: /euro summer 28 jan – 13 jul/ })).toHaveAttribute('href', '#/trip/eu?day=2027-01-28')
    await expect(page.getByText('side trips of euro summer')).toBeVisible()
    if (!phone(page)) await expect(page.getByLabel('where and when')).toContainText(/next.*euro summer.*in 79 days/i)
    await expect(page.getByRole('link', { name: /paris 19 – 23 feb/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /barcelona.*\+ montserrat/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /^someday rome/ })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'past trips' })).toBeVisible()
    await expect(page.getByRole('link', { name: /japan 2024 2 – 12 oct/ })).toBeVisible()
    // one add button on home
    await expect(page.getByRole('button', { name: 'add' })).toHaveCount(1)
  })

  test('the month calendar is a switch away, and opens a day in its trip', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: 'month', exact: true }).click()
    await expect(page.getByRole('group', { name: 'january 2027' })).toBeVisible()
    await page.getByRole('button', { name: 'next month' }).click()
    await page.getByRole('button', { name: 'sat 20 feb' }).click()
    await expect(page).toHaveURL(/#\/trip\/par\?day=2027-02-20/)
    await expect(page.getByRole('heading', { level: 1, name: 'paris' })).toBeVisible()
  })

  test('a side trip card opens the side trip, and back comes home, not to its parent', async ({ page }) => {
    await open(page)
    await page.getByRole('link', { name: /paris 19 – 23 feb/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'paris' })).toBeVisible()
    await page.getByRole('link', { name: 'back to all trips' }).click()
    await expect(page.getByRole('heading', { level: 2, name: 'upcoming trips' })).toBeVisible()
  })

  test('a day opened from the month goes back to that month, through section switches', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: 'month', exact: true }).click()
    await page.getByRole('button', { name: 'next month' }).click()
    await page.getByRole('button', { name: 'sat 20 feb' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'paris' })).toBeVisible()
    await page.getByRole('navigation', { name: 'trip sections' }).getByRole('button', { name: 'money' }).click()
    await expect(page.getByRole('region', { name: 'money' })).toBeVisible()
    await page.getByRole('link', { name: 'back to february 2027' }).click()
    await expect(page.getByRole('group', { name: 'february 2027' })).toBeVisible()
  })

  test('a side trip opened from its parent\'s plan goes back to the parent', async ({ page }) => {
    await open(page, '/trip/eu?day=2027-02-19')
    await page.getByRole('link', { name: /^paris/ }).first().click()
    await expect(page.getByRole('heading', { level: 1, name: 'paris' })).toBeVisible()
    await page.getByRole('link', { name: 'back to euro summer' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'euro summer' })).toBeVisible()
    await expect(page).toHaveURL(/day=2027-02-19/)
  })

  test('the inbox lists links without a trip, and files them under a trip', async ({ page }) => {
    await open(page)
    await page.getByRole('link', { name: 'inbox · 2' }).click()
    const inbox = page.getByRole('region', { name: 'inbox' })
    await expect(inbox.getByRole('listitem')).toHaveCount(2)
    await inbox.getByRole('button', { name: 'move rooftop bar? to a trip' }).click()
    await page.getByRole('option', { name: /^paris/ }).click()
    await expect(inbox.getByRole('listitem')).toHaveCount(1)
    await expect(page.getByRole('link', { name: 'inbox · 1' })).toBeVisible()
    // it is now one of paris's links
    await open(page, '/trip/par?tab=links')
    await expect(page.getByRole('region', { name: 'links' }).getByRole('link', { name: /rooftop bar\?/ })).toBeVisible()
  })

  test('several inbox links can be ticked and moved at once', async ({ page }) => {
    await open(page, '/?view=inbox')
    await page.getByRole('button', { name: 'select all' }).click()
    await expect(page.getByText('2 selected')).toBeVisible()
    await page.getByRole('button', { name: 'move 2 links to a trip' }).click()
    await page.getByRole('option', { name: /^lapland/ }).click()
    await expect(page.getByText('inbox is empty')).toBeVisible()
  })

  test('travels counts only what has happened, and opening flights lists the routes taken', async ({ page }) => {
    await open(page, '/?view=travels')
    await expect(page.getByText('life well lived')).toBeVisible()
    await expect(page.getByRole('term').filter({ hasText: '5' })).toBeVisible()
    await expect(page.getByRole('definition').filter({ hasText: 'countries' })).toBeVisible()
    await expect(page.getByRole('term').filter({ hasText: '3' })).toBeVisible()
    await expect(page.getByRole('definition').filter({ hasText: 'trips' })).toBeVisible()
    const flights = page.getByRole('button', { name: 'flights · 3' })
    await flights.click()
    const list = page.getByRole('list', { name: 'flights' })
    await expect(list.getByRole('listitem')).toHaveCount(3)
    await expect(list).toContainText('singapore to tokyo')
    await flights.click()
    await expect(list).toBeHidden()
    await expect(page.getByRole('button', { name: /first stamped/ })).toHaveCount(5)
    await expect(page.getByRole('link', { name: /pastéis de belém/ })).toBeVisible()
  })

  test('the account sheet shows who is signed in and signs out', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: 'account' }).click()
    const sheet = page.getByRole('dialog')
    await expect(sheet).toContainText('shanice@example.com')
    await sheet.getByRole('button', { name: 'sign out' }).click()
    await expect(page.getByRole('button', { name: 'send link' })).toBeVisible()
  })

  test('phones switch views under the wordmark; laptops list them down a sidebar beside the trips', async ({ page }) => {
    await open(page)
    const nav = page.getByRole('navigation', { name: 'home' })
    const wordmark = page.getByRole('heading', { level: 1, name: 'planner' })
    const a = await nav.boundingBox(), b = await wordmark.boundingBox()
    expect(a!.y).toBeGreaterThan(b!.y + b!.height - 1)
    if (!phone(page)) {
      const trips = await page.getByRole('heading', { level: 2, name: 'upcoming trips' }).boundingBox()
      expect(trips!.x).toBeGreaterThan(a!.x + a!.width)
      await expect(page.getByLabel('where and when')).toBeVisible()
    }
  })
})

test.describe('public holidays and the month at a glance', () => {
  test('on a laptop the month and what is beside it share one top rule and one line under their titles', async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) < 1024, 'laptops only: on a phone they stack')
    await open(page)
    await page.getByRole('button', { name: 'month', exact: true }).click()
    const cal = (await page.locator('.home-month .cal').boundingBox())!
    const side = (await page.locator('.home-month .month-side').boundingBox())!
    const head = (await page.locator('.home-month .cal-head').boundingBox())!
    const tabs = (await page.locator('.home-month .month-tabs').boundingBox())!
    expect(side.y).toBe(cal.y)
    expect(tabs.y + tabs.height).toBe(head.y + head.height)
  })

  test('beside the month: what\'s on and what\'s to do as tabs, then the month\'s holidays, which never move', async ({ page }) => {
    test.skip(phone(page), 'the side panel sits beside the month on a laptop; on a phone it falls under it')
    await open(page)
    await page.getByRole('button', { name: 'month', exact: true }).click()
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'next month' }).click()
    await expect(page.getByRole('group', { name: 'april 2027' })).toBeVisible()
    await expect(page.getByRole('button', { name: /tue 27 apr · king's day/ })).toBeVisible()
    const glance = page.getByRole('complementary', { name: 'april at a glance' })
    await expect(glance.getByRole('tab', { name: /on in april/ })).toHaveAttribute('aria-selected', 'true')
    await expect(glance.getByRole('link', { name: /^barcelona/ })).toBeVisible()
    const hols = glance.getByRole('region', { name: 'holidays in april' })
    await expect(hols).toContainText(/king's day/i)
    const before = await hols.boundingBox()
    await glance.getByRole('tab', { name: /to do/ }).click()
    await expect(glance.getByRole('tab', { name: /to do/ })).toHaveAttribute('aria-selected', 'true')
    expect((await hols.boundingBox())!.y).toBe(before!.y)
  })

  test('"add a holiday" on the month makes your own holiday: underlined, listed beside the month, and named in the plan', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: 'month', exact: true }).click()
    await page.getByRole('button', { name: 'next month' }).click()
    await page.getByRole('button', { name: 'add a holiday' }).click()
    await page.getByRole('button', { name: /^tue 2 feb/ }).click()
    await page.getByRole('button', { name: /^thu 4 feb/ }).click()
    await expect(page.getByText('tue 2 – thu 4 feb · 3 days')).toBeVisible()
    await page.getByRole('textbox', { name: 'name these days' }).fill('exam week')
    await page.getByRole('button', { name: 'add holiday' }).click()
    await expect(page.locator('[data-day="2027-02-03"]')).toHaveAttribute('data-off', '')
    await expect(page.getByRole('region', { name: 'holidays in february' })).toContainText('exam week')
    await page.getByRole('button', { name: /^wed 3 feb/ }).click()
    await expect(page.getByTestId('itin-2027-02-03')).toContainText('exam week · day 2 of 3')
  })

  test("days you can't travel: marked from the month, struck through and listed on their own", async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: 'month', exact: true }).click()
    const month = page.getByTestId('calendar')
    for (let i = 0; i < 12 && !(await month.getByText('june').isVisible()); i++) await page.getByRole('button', { name: 'next month' }).click()
    await expect(page.locator('[data-day="2027-06-15"]')).toHaveAttribute('data-busy', '')
    await expect(page.getByRole('region', { name: "can't travel in june" })).toContainText('exams')
    await page.getByRole('button', { name: 'add a holiday' }).click()
    await page.getByRole('button', { name: /^tue 1 jun/ }).click()
    await page.getByRole('button', { name: /^wed 2 jun/ }).click()
    await page.getByRole('button', { name: "can't travel", exact: true }).click()
    await page.getByRole('textbox', { name: 'name these days' }).fill('thesis deadline')
    await page.getByRole('button', { name: "add days you can't travel" }).click()
    await expect(page.locator('[data-day="2027-06-02"]')).toHaveAttribute('data-busy', '')
    await expect(page.getByRole('region', { name: "can't travel in june" })).toContainText('thesis deadline')
  })

  test('a holiday opens its day in the plan, and the day strip marks it', async ({ page }) => {
    await open(page, '/trip/eu?day=2027-04-27')
    const line = page.getByTestId('holiday')
    await expect(line).toContainText(/king's day/i)
    await expect(line).toContainText(/public holiday in netherlands/i)
    await expect(page.getByRole('navigation', { name: 'days' }).getByRole('button', { name: /27 april · king's day/i })).toBeVisible()
  })
})

test('a to-do typed on a day shows as [to do], is listed under "to do" for its month, and is ticked off from its card', async ({ page }) => {
  await open(page, '/trip/par?day=2027-02-21')
  await page.getByRole('textbox', { name: /add to sun 21 feb/ }).fill('buy winter wear [to do]')
  await page.getByRole('textbox', { name: /add to sun 21 feb/ }).press('Enter')
  const line = page.getByTestId('itin-line').filter({ hasText: /buy winter wear/ }).or(page.getByTestId('itin-line').filter({ has: page.locator('input[value="buy winter wear"]') }))
  await expect(line.first()).toContainText('to do')
  await open(page)
  await page.getByRole('button', { name: 'month', exact: true }).click()
  await page.getByRole('button', { name: 'next month' }).click()
  await page.getByRole('tab', { name: /to do/ }).click()
  await page.getByRole('link', { name: /buy winter wear/ }).click()
  const card = page.getByRole('dialog')
  await expect(card).toContainText('to do')
  const status = card.getByRole('group', { name: 'status' })
  await expect(status.getByRole('button', { name: 'to do' })).toHaveAttribute('aria-pressed', 'true')
  await status.getByRole('button', { name: 'done' }).click()
  await expect(status.getByRole('button', { name: 'done' })).toHaveAttribute('aria-pressed', 'true')
})
