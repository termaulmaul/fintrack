import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'

const BASE_URL = process.env.APP_URL || 'http://localhost:5173'
const OUT_DIR = 'images'

async function waitStable(page) {
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(700)
}

async function capture(page, name) {
  await waitStable(page)
  await page.screenshot({ path: `${OUT_DIR}/${name}`, fullPage: true })
}

async function dashboardHasData(page) {
  return page.evaluate(() => {
    const txt = (document.body?.innerText || '').toLowerCase()
    const mustHaveLabels = [
      'total income',
      'total expense',
      'net cashflow',
      'all time',
      'financial freedom target',
    ]
    const labelsReady = mustHaveLabels.every((label) => txt.includes(label))
    if (!labelsReady) return false

    const txMatch = txt.match(/(\d+)\s+transaction\(s\)/i)
    const txReady = txMatch ? Number(txMatch[1]) > 0 : false
    if (!txReady) return false

    const rupiahCount = (txt.match(/rp/g) || []).length
    return rupiahCount >= 4
  })
}

async function prepareDashboardScreenshot(page) {
  await page.getByRole('button', { name: 'Dashboard' }).click()
  await waitStable(page)

  // force filter: All Time
  await page.selectOption('select', { value: 'all' })
  await waitStable(page)

  // refresh until all cards/sections + values are loaded
  for (let i = 0; i < 15; i += 1) {
    const ready = await dashboardHasData(page)
    if (ready) {
      await page.waitForTimeout(10000)
      return
    }
    await page.reload({ waitUntil: 'domcontentloaded' })
    await waitStable(page)
    await page.selectOption('select', { value: 'all' })
    await waitStable(page)
  }

  throw new Error('Dashboard cards/data not fully loaded after refresh retries')
}

async function run() {
  await mkdir(OUT_DIR, { recursive: true })

  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()

  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' })
  await capture(page, 'login.png')

  await page.getByLabel('Username').fill('admin')
  await page.getByLabel('Password').fill('admin')
  await page.getByRole('button', { name: 'Launch Dashboard' }).click()

  await page.waitForURL((url) => url.toString().startsWith(BASE_URL), { timeout: 15000 })
  await prepareDashboardScreenshot(page)
  await capture(page, 'dashboard.png')

  await page.getByRole('button', { name: 'Transactions' }).click()
  await capture(page, 'transactions.png')

  await page.getByRole('button', { name: '+ Add' }).click()
  await capture(page, 'modal-add-transaction.png')
  await page.locator('button:has-text("×")').first().click()

  await page.getByRole('button', { name: 'Import' }).click()
  await capture(page, 'import.png')

  await page.getByRole('button', { name: 'Categories' }).click()
  await capture(page, 'categories.png')

  await browser.close()
  console.log(`Screenshots saved to ./${OUT_DIR}`)
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
