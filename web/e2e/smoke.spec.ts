import { test, expect } from '@playwright/test'

// Smoke tests: every key page renders its (server-rendered) heading without crashing, and the SEO
// routes are served. We intentionally assert on stable server-rendered content, not client-hydrated
// widgets or data-dependent text, so the suite signals "did it load + not error", not flake.

const PAGES: [path: string, heading: string][] = [
  ['/', 'Football predictions'],
  ['/teams', 'Teams'],
  ['/results', 'Results'],
  ['/calibration', 'Calibration'],
  ['/about', 'How it works'],
  ['/mix', 'Surprise me'],
]

for (const [path, heading] of PAGES) {
  test(`${path} renders its heading`, async ({ page }) => {
    const res = await page.goto(path, { waitUntil: 'domcontentloaded' })
    expect(res?.ok(), `${path} returned ${res?.status()}`).toBeTruthy()
    await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible()
  })
}

test('robots.txt and sitemap.xml are served', async ({ request }) => {
  expect((await request.get('/robots.txt')).ok()).toBeTruthy()
  const sitemap = await request.get('/sitemap.xml')
  expect(sitemap.ok()).toBeTruthy()
  expect(await sitemap.text()).toContain('<urlset')
})

test('a fixture opens its match page', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  const firstCard = page.locator('a[href^="/match/"]').first()
  // Off-season or pre-hydration: only assert the flow when a card is actually present.
  await firstCard.waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {})
  if ((await firstCard.count()) > 0) {
    await firstCard.click()
    await expect(page).toHaveURL(/\/match\/\d+/)
    // The match page is dynamic (several Supabase reads); give a cold render room.
    await expect(page.getByText('vs', { exact: true }).first()).toBeVisible({ timeout: 20_000 })
  }
})

test('llms.txt is served and states the honesty limits', async ({ request }) => {
  const res = await request.get('/llms.txt')
  expect(res.ok()).toBeTruthy()
  const text = await res.text()
  expect(text).toContain('# PitchOdds')
  expect(text).toContain('does not guarantee wins')
})

test('a page previews as itself, not as the home page', async ({ request }) => {
  const html = await (await request.get('/results')).text()
  expect(html).toContain('<link rel="canonical" href="https://pitchodds.app/results"')
  expect(html).toMatch(/property="og:title" content="Prediction results and track record"/)
})
