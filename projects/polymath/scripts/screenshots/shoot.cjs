/**
 * Screenshots of the key pages at phone width, with no login and no database.
 *   node scripts/screenshots/shoot.cjs [outDir] [page ...]
 * Starts the dev server itself, fakes the Supabase session in localStorage,
 * and answers every /api and Supabase call from fixtures.cjs. Output: one PNG
 * per page in outDir (default /tmp/aperture-shots).
 */
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')
const { chromium } = require('playwright')
const { routes, tables } = require('./fixtures.cjs')

const PORT = Number(process.env.SHOTS_PORT) || 5199
const BASE = `http://localhost:${PORT}`
// Overlays: open each dialog / sheet and shoot it. `go` runs after the page has loaded.
const fab = async page => { await page.click('#global-voice-fab'); await page.waitForTimeout(900) }
const viaMenu = label => async page => { await fab(page); await page.getByRole('button', { name: new RegExp(label, 'i') }).first().click(); await page.waitForTimeout(900) }
const OVERLAYS = {
  'ov-create-menu': { url: '/', go: fab },
  'ov-record': { url: '/', go: viaMenu('Say it') },
  'ov-write-note': { url: '/', go: viaMenu('Write it') },
  'ov-new-project': { url: '/', go: viaMenu('^Project') },
  'ov-add-list-item': { url: '/', go: viaMenu('List item') },
  'ov-save-article': { url: '/', go: viaMenu('^Article') },
  'ov-update-sheet': { url: '/', go: async p => { const b = p.getByRole('button', { name: 'Update', exact: true }).first(); await b.scrollIntoViewIfNeeded(); await b.click(); await p.waitForTimeout(700); await p.locator('[role=dialog] textarea').first().fill('Finished chapter 4. The town is smaller now.') } },
  'ov-update-inline': { url: '/projects/p-book', go: async p => { await p.locator('textarea[id^=update-]').first().fill('Finished chapter 4. The town is smaller now.'); await p.waitForTimeout(300) } },
  'ov-memory-detail': { url: '/memories', go: async p => { await p.locator('[data-memory-id], article, .glass-card').nth(1).click(); await p.waitForTimeout(900) } },
  'ov-edit-project': { url: '/projects/p-book', go: async p => { await p.click('[aria-label="More options"]'); await p.click('text=Edit details'); await p.waitForTimeout(900) } },
  'ov-reader-settings': { url: '/settings', go: async p => { await p.click('text=Reader type, size and spacing'); await p.waitForTimeout(700) } },
  'ov-space-note': { url: '/projects/p-house', go: async p => { await p.getByRole('button', { name: /stairs creak/i }).first().click(); await p.waitForTimeout(900) } },
  'search-results': { url: '/search', go: async p => { await p.locator('input[type=search], input').first().fill('petrol'); await p.waitForTimeout(1500) } },
  'ov-add-words': { url: '/memories?tab=made', go: async p => { await p.getByRole('button', { name: /add a few words/i }).first().click(); await p.waitForTimeout(900) } },
  'ov-piece': { url: '/projects/p-zine', go: async p => { await p.locator('.grid.grid-cols-3 button').first().click(); await p.waitForTimeout(900) } },
  'ov-ideas-stack': { url: '/projects', go: async p => { const b = p.locator('#stage-idea button').first(); await b.scrollIntoViewIfNeeded(); await b.click(); await p.waitForTimeout(900) } },
  'ov-episode-topic': { url: '/podcast', go: async p => { await p.getByRole('button', { name: /choose what it's about/i }).click(); await p.waitForTimeout(800) } },
  'ov-podcast-update': { url: '/podcast', go: async p => { const b = p.getByRole('button', { name: /tried it\?/i }).first(); await b.scrollIntoViewIfNeeded(); await b.click(); await p.waitForTimeout(800) } },
  'ov-row-update': { url: '/', go: async p => { const b = p.getByRole('button', { name: /^update /i }).first(); await b.scrollIntoViewIfNeeded(); await b.click(); await p.waitForTimeout(800) } },
  'ov-film-item': { url: '/lists/l1', go: async p => { await p.getByText('La haine').first().click(); await p.waitForTimeout(900) } },
  'ov-tv-item': { url: '/lists/l1', go: async p => { await p.getByText('The Pitt').first().click(); await p.waitForTimeout(900) } },
  'ov-book-item': { url: '/lists/l2', go: async p => { await p.getByText('The last house on needless street').first().click(); await p.waitForTimeout(900) } },
  'ov-thread': { url: '/', go: async p => { await p.getByRole('button', { name: /^(dig into this|go further)/i }).first().click(); await p.waitForTimeout(1200) } },
  'ov-thread-open': { url: '/', go: async p => { await p.getByRole('button', { name: /^(dig into this|go further)/i }).first().click(); await p.waitForTimeout(1200); await p.getByRole('button', { name: /more step/i }).first().click(); await p.waitForTimeout(400) } },
  'ov-tryit': { url: '/', go: async p => { await p.getByRole('button', { name: /^try it on/i }).first().click(); await p.waitForTimeout(900) } },
  'ov-stuck': { url: '/projects/p-book', go: async p => { await p.click('text=Stuck? Get help'); await p.locator('textarea[id^=update-]').first().fill('The landlord scene keeps dragging, it goes on for six pages.'); await p.click('text=Get a fix'); await p.waitForTimeout(1500) } },
  'ov-first-make': { url: '/onboarding?preview=1', go: async p => { await p.getByRole('button', { name: /start from my thoughts/i }).click(); await p.waitForTimeout(300); await p.locator('textarea').first().fill('My nan kept every bus ticket she ever had'); await p.click('text=Keep it'); await p.waitForTimeout(500); await p.getByRole('button', { name: /^Next$/ }).click(); await p.waitForTimeout(1200) } },
  'ov-note-thread': { url: '/memories?id=m1', go: async p => { await p.waitForTimeout(1200); const t = p.getByText('What came back').first(); if (await t.count()) await t.scrollIntoViewIfNeeded(); await p.waitForTimeout(400) } },
  'ov-notes-dot': { url: '/', go: async p => { await p.waitForTimeout(800) } },
  'ov-saturday': { url: '/onboarding?preview=1', go: async p => { await p.getByRole('button', { name: /start from my thoughts/i }).click(); await p.waitForTimeout(300); await p.locator('textarea').first().fill('My nan kept every bus ticket she ever had'); await p.getByRole('button', { name: /^Next$/ }).click(); await p.waitForTimeout(1200); await p.locator('text=A wall of bus tickets').click(); await p.waitForTimeout(800) } },
  'ov-toast': { url: '/', go: async p => { await p.evaluate(() => window.__shotToast && window.__shotToast({ title: 'Saved', description: 'Kept on Going Analogue.', variant: 'success', duration: 0 })); await p.waitForTimeout(600) } },
  'ov-toast-error': { url: '/', go: async p => { await p.evaluate(() => window.__shotToast && window.__shotToast({ title: "Couldn't save that", description: 'Try again in a moment.', variant: 'destructive', duration: 0 })); await p.waitForTimeout(600) } },
}
const PAGES = {
  unauth: '/',
  home: '/', projects: '/projects', 'project-big': '/projects/p-book', 'project-quick': '/projects/p-toy',
  'project-keep': '/projects/p-mixes', 'project-idea': '/projects/p-house', 'project-idea-plain': '/projects/p-sleeves', 'project-done': '/projects/p-zine', thoughts: '/memories', 'notes-made': '/memories?tab=made', 'notes-year': '/memories?tab=year', reading: '/reading', lists: '/lists', 'list-films': '/lists/l1', 'list-books': '/lists/l2',
  settings: '/settings', podcast: '/podcast', search: '/search', you: '/you', 'capture-menu': '/', 'taste-find': '/lists',
  ...Object.fromEntries(Object.keys(OVERLAYS).map(k => [k, OVERLAYS[k].url])),
  onboarding: '/onboarding', 'onboarding-2': '/onboarding', 'onboarding-3': '/onboarding', 'carry-full': '/', 'carry-card': '/', 'login': '/login', 'login-code': '/login',
}

function fakeSession() {
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 365
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', aud: 'authenticated', role: 'authenticated', exp, email: 'test@example.com' })}.sig`
  return { access_token: jwt, refresh_token: 'r', expires_in: 31536000, expires_at: exp, token_type: 'bearer',
    user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'test@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } }
}

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(BASE); if (r.ok) return } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 500))
  }
  throw new Error('dev server did not start')
}

async function main() {
  const out = process.argv[2] || '/tmp/aperture-shots'
  const only = process.argv.slice(3)
  fs.mkdirSync(out, { recursive: true })
  const root = path.resolve(__dirname, '../..')
  const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], {
    cwd: root, stdio: 'ignore',
    env: { ...process.env, VITE_SUPABASE_URL: 'http://localhost:54321', VITE_SUPABASE_ANON_KEY: 'anon' },
  })
  try {
    await waitForServer()
    const browser = await chromium.launch()
    const makeCtx = async (withSession) => {
      const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' })
      if (withSession) await c.addInitScript(sess => { localStorage.setItem('sb-localhost-auth-token', sess) }, JSON.stringify(fakeSession()))
      await c.route('**/localhost:54321/**', r => {
        const m = new URL(r.request().url()).pathname.match(/\/rest\/v1\/(\w+)/)
        r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify((m && tables[m[1]]) || []) })
      })
      await c.route('**/api/**', route => {
        const u = new URL(route.request().url())
        u.searchParams.delete('_t') // cache-buster, never part of the fixture key
        const key = u.pathname.replace(/^\/api\//, '') + u.search
        const hit = routes[key] ?? routes[u.pathname.replace(/^\/api\//, '')]
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(hit ?? {}) })
      })
      return c
    }
    const ctx = await makeCtx(true)
    const anonCtx = await makeCtx(false)
    const failed = []
    for (const [name, url] of Object.entries(PAGES)) {
      if (only.length && !only.includes(name)) continue
      const page = await (name === 'unauth' || name.startsWith('login') ? anonCtx : ctx).newPage()
      page.on('pageerror', e => failed.push(`${name}: ${e.message}`)); page.on('console', async m => { if (m.type() !== 'error') return; const parts = await Promise.all(m.args().map(a => a.jsonValue().catch(() => ''))); let i = 1; const text = String(parts[0] ?? m.text()).replace(/%s/g, () => String(parts[i++] ?? '')); failed.push(`${name} console: ${text.slice(0, 200)}`) })
      await page.goto(BASE + url, { waitUntil: 'networkidle' }).catch(() => {})
      await page.waitForTimeout(3400)
      // Some pages are still on their loading blocks at 3.4s; wait them out.
      await page.waitForFunction(() => !document.querySelector('main .shimmer, main .animate-pulse'), null, { timeout: 8000 }).catch(() => {})
      if (name === 'onboarding-2' || name === 'onboarding-3') { await page.getByRole('button', { name: /start from my thoughts/i }).click(); await page.waitForTimeout(300) }
      if (name === 'onboarding-3') { await page.getByRole('button', { name: 'Skip for now', exact: true }).click(); await page.waitForTimeout(300) }
      if (name === 'carry-card' || name === 'carry-full') { const b = page.getByRole('button', { name: /something to think about/i }).first(); if (await b.count()) { await b.click(); await page.waitForTimeout(900) } }
      if (name === 'carry-full') { await page.click('[aria-label="Read it full screen"]'); await page.waitForTimeout(400) }
      if (name === 'login-code') {
        await page.fill('input[name=email]', 'test@example.com')
        await page.route('**/localhost:54321/auth/v1/otp**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
        await page.click('button[type=submit]'); await page.waitForTimeout(500)
      }
      if (OVERLAYS[name]) { try { await OVERLAYS[name].go(page) } catch (e) { console.log('overlay failed', name, e.message.split('\n')[0]) } }
      if (name === 'capture-menu') { await page.focus('#global-voice-fab'); await page.keyboard.press('Enter'); await page.waitForTimeout(400) }
      if (name === 'taste-find') { await page.getByText('Reading', { exact: true }).first().click().catch(() => {}); await page.waitForTimeout(300); await page.click('text=Find me something to read', { timeout: 5000 }).catch(() => {}); await page.waitForTimeout(600) }
      // Size the window to the page instead of using fullPage, so the floating
      // nav sits at the bottom like it does in the app, not in the middle.
      const h = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight))
      await page.setViewportSize({ width: 390, height: Math.min(Math.max(h, 844), 5000) })
      await page.waitForTimeout(300)
      await page.screenshot({ path: path.join(out, `${name}.png`) })
      console.log('shot', name)
      await page.close()
    }
    if (failed.length) console.log('\npage errors:\n' + failed.join('\n'))
    await browser.close()
  } finally { server.kill() }
}
main().catch(e => { console.error(e); process.exit(1) })
