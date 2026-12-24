// Browser tests with made-up cards: npm run test:e2e
// Needs Playwright with Chromium: npm i -g playwright && playwright install chromium
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdirSync, readFileSync, existsSync } from 'node:fs'
import { extname } from 'node:path'
import { createServer } from 'node:http'
import { preview } from 'vite'

const require = createRequire(import.meta.url)
let pw
try { pw = require('playwright') }
catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright') }

const server = await preview({
  configFile: fileURLToPath(new URL('./vite.config.js', import.meta.url)),
  preview: { port: 4173, strictPort: false }, logLevel: 'error',
})
const URL_ = server.resolvedUrls.local[0]
const shots = fileURLToPath(new URL('../test-results', import.meta.url))
const browser = await pw.chromium.launch()

let failed = 0
function check(name, ok, detail) {
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : '  ' + JSON.stringify(detail)}`)
}

async function open(width, height, hash = '', { offline = false, query = '', base = URL_ } = {}) {
  // `offline`: with the real service worker, whose requests can't be faked here
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, serviceWorkers: offline ? 'allow' : 'block' })
  // Nothing leaves the machine: card pictures are drawn here, the rest is refused
  if (!offline) await ctx.route(u => u.origin !== new URL(URL_).origin, r => r.request().url().startsWith('http://img.test/')
    ? r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="250" height="350"><rect width="250" height="350" fill="#68a"/></svg>' })
    : r.abort())
  const page = await ctx.newPage()
  page.errors = []
  page.on('pageerror', e => page.errors.push(e.message))
  await page.goto(base + query + hash)
  await page.waitForSelector('.player-tile:not(.skel-tile)', { state: 'attached' })
  await wait(page)
  return page
}
const wait = (page, ms = 500) => page.waitForTimeout(ms)
// Slides and fades have finished, however slow the machine is
const still = page => page.evaluate(async () => {
  const frame = () => new Promise(r => requestAnimationFrame(r))
  await frame(); await frame()
  const moving = document.getAnimations().filter(a => a.effect?.getComputedTiming().endTime !== Infinity)
  await Promise.race([Promise.allSettled(moving.map(a => a.finished)), new Promise(r => setTimeout(r, 5000))])
  await frame()
})
// Asks again until the answer is right, for work that goes on in the
// background. Gives back the last answer, so a check on it still fails.
async function eventually(ask, right, ms = 10_000) {
  for (const end = Date.now() + ms; ;) {
    const answer = await ask()
    if (right(answer) || Date.now() > end) return answer
    await new Promise(r => setTimeout(r, 100))
  }
}
const goTo = async (page, hash) => { await page.evaluate(h => { location.hash = h }, hash); await wait(page) }

// Width of each part that is really on screen (0 = not showing), and the address
const look = async page => { await still(page); return page.evaluate(() => {
  const width = sel => {
    const e = document.querySelector(sel), cs = getComputedStyle(e), b = e.getBoundingClientRect()
    if (cs.visibility === 'hidden' || cs.display === 'none') return 0
    return b.left < innerWidth - 1 && b.right > 1 && b.top < innerHeight - 1 && b.bottom > 1 ? Math.round(b.width) : 0
  }
  return {
    hash: location.hash,
    gallery: width('#gallery-view'), collection: width('#collection-view'), graded: width('#graded-view'),
    profile: width('#stats-view'), player: width('#detail-view'), card: width('#card-pane'),
    bar: width('#nav-bar'), rail: width('#nav-rail'),
    sheet: [...document.querySelectorAll('.open')].map(e => e.id).join(), scrim: width('#globalScrim') > 0,
    name: ['.cd2-player-name', '.cd2-subtitle'].map(s => document.querySelector('#card-panel ' + s)?.textContent).join(' '),
  }
}) }

async function swipe(page, x1, y1, x2, y2) {
  const c = await page.context().newCDPSession(page)
  const touch = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  await touch('touchStart', x1, y1)
  for (let i = 1; i <= 8; i++) { await touch('touchMove', x1 + (x2 - x1) * i / 8, y1 + (y2 - y1) * i / 8); await wait(page, 16) }
  await touch('touchEnd')
  await wait(page, 700)
}

// ── Every screen size shows the right parts, and nothing runs off the side ──
const SIZES = [[320, 568], [390, 844], [844, 390], [768, 1024], [884, 1104], [1280, 800], [1920, 1080], [2560, 1080]]
const layout = ([w, h]) => async () => {
  const page = await open(w, h), at = `${w}x${h}`
  let s = await look(page)
  check(`${at} gallery and one navigation`, s.gallery > 0 && (w < 840 ? s.bar && !s.rail : s.rail && !s.bar), s)
  await goTo(page, '#/collection/c280'); s = await look(page)
  check(`${at} card beside or over the list`, s.collection >= Math.min(w, 370) - 1 && s.card >= Math.min(w, 370) - 1 && (w < 840 || s.collection + s.card <= w - s.rail + 1), s)
  await goTo(page, '#/players/Player%2011/c133'); s = await look(page)
  check(`${at} player and card`, s.player > 0 && s.card > 0 && (w < 1280 || s.gallery > 0), s)
  await goTo(page, '#/graded'); s = await look(page)
  check(`${at} graded`, s.graded > 0 && !s.collection && !s.gallery, s)
  await goTo(page, '#/profile'); s = await look(page)
  check(`${at} profile`, s.profile > 0 && !s.graded, s)
  const wide = await page.evaluate(() => [...document.querySelectorAll('body, .scroll-body, #card-panel')]
    .filter(e => e.scrollWidth > e.clientWidth + 1 && !/hidden|clip/.test(getComputedStyle(e).overflowX)).map(e => e.id || 'body'))
  check(`${at} nothing scrolls sideways`, !wide.length, wide)
  return page
}

async function phone() {
  const page = await open(390, 844)
  let s
  await page.tap('.player-tile[data-player-id="Player 11"]'); await wait(page); s = await look(page)
  check('phone: tap a player', s.player === 390 && s.hash === '#/players/Player%2011', s)
  await page.tap('#cardList .card-item:nth-child(1)'); await wait(page); s = await look(page)
  check('phone: tap a card', s.card === 390 && !s.bar, s)
  const first = s.name
  await swipe(page, 320, 600, 60, 600); s = await look(page)
  check('phone: swipe to the next card', s.card === 390 && s.name !== first, s)
  await page.goBack(); await wait(page); s = await look(page)
  check('phone: Back closes the card', !s.card && s.player === 390, s)
  await page.tap('#cardList .card-item:nth-child(1)'); await wait(page)
  await swipe(page, 200, 30, 200, 400); s = await look(page)
  check('phone: drag the card down to close it', !s.card && s.player === 390, s)
  await swipe(page, 60, 600, 330, 600); s = await look(page)
  check('phone: swipe back to all players', !s.player && s.gallery === 390, s)
  await swipe(page, 330, 600, 60, 600); s = await look(page)
  check('phone: swipe to Collection', s.collection === 390 && s.hash === '#/collection', s)
  await page.evaluate(() => { document.getElementById('collectionScrollBody').scrollTop = 900 }); await wait(page)
  await page.tap('#nav-graded'); await wait(page); await page.goBack(); await wait(page)
  const top = await page.evaluate(() => document.getElementById('collectionScrollBody').scrollTop)
  check('phone: Collection keeps its scroll position', top > 850, top)
  await page.tap('#nav-fab'); await wait(page); s = await look(page)
  check('phone: add opens the search sheet', s.sheet === 'cardSearchSheet' && s.scrim, s)
  await page.evaluate(() => document.getElementById('csManualBtn').click()); await wait(page); s = await look(page)
  check('phone: manual entry opens the form', s.sheet === 'cardFormSheet', s)
  await page.goBack(); await wait(page); s = await look(page)
  check('phone: Back closes only the form', !s.sheet && !s.scrim && s.collection === 390, s)
  return page
}

async function saving() {
  const page = await open(390, 844, '#/collection/c280')
  let s = await look(page)
  check('link opens its card', s.card === 390 && s.hash.endsWith('c280'), s)
  await page.reload(); await page.waitForSelector('#card-panel .cd2-player-name'); await wait(page); s = await look(page)
  check('refresh keeps the card', s.card === 390 && s.hash.endsWith('c280'), s)
  await page.tap('#card-panel [data-fav-toggle]'); await wait(page)
  check('favourite is saved', await page.evaluate(() => document.querySelector('#card-panel [data-fav-toggle]').classList.contains('active')))
  await page.evaluate(() => window._confirmDeleteCard('c280')); await page.tap('#_delConfirm'); await wait(page); s = await look(page)
  check('delete closes the card', !s.card && s.collection === 390 && !await page.$('[data-card-id=c280]'), s)
  await page.tap('.undo-bar-btn'); await wait(page)
  check('undo brings it back', !!await page.$('[data-card-id=c280]'))
  await goTo(page, '#/players/Nobody/none'); s = await look(page)
  check('a dead link shows all players', s.gallery === 390 && !s.player && !s.card, s)
  return page
}

async function fold() {
  const page = await open(884, 1104)
  await page.click('.player-tile[data-player-id="Player 11"]'); await wait(page)
  await page.click('#cardList .card-item:nth-child(2)'); await wait(page)
  const before = await look(page)
  await page.setViewportSize({ width: 390, height: 844 }); await wait(page, 700); let s = await look(page)
  check('folding keeps the card', s.card === 390 && s.name === before.name && s.hash === before.hash, s)
  await page.setViewportSize({ width: 884, height: 1104 }); await wait(page, 700); s = await look(page)
  check('unfolding keeps the card', s.player === before.player && s.card === before.card && s.name === before.name, s)
  await page.click('#detailSearchBackBtn'); await wait(page); s = await look(page)
  check('back arrow returns to all players', !s.player && s.gallery > 0, s)
  await page.click('#rail-collection'); await wait(page)
  await page.click('#collectionList .card-item:nth-child(2)'); await wait(page)
  await page.click('#card-panel [data-card-edit]'); await wait(page); s = await look(page)
  check('edit opens the form', s.sheet === 'cardFormSheet' && s.scrim, s)
  await page.click('#cancelCardFormBtn'); await wait(page); s = await look(page)
  check('cancel closes it', !s.sheet && !s.scrim && s.card > 0, s)
  return page
}

// ── Long lists stay quick: only what's near the screen, only what changed ──
async function longLists() {
  const page = await open(390, 844, '#/collection')
  const rows = () => page.evaluate(() => document.querySelectorAll('#collectionList .card-item').length)
  const scrollTo = async y => { await page.evaluate(y => { document.getElementById('collectionScrollBody').scrollTop = y }, y); await wait(page, 200) }
  let n = await rows()
  check('list: draws only the rows near the screen', n > 10 && n < 100, n)

  await scrollTo(1500)
  await page.evaluate(() => document.querySelectorAll('#collectionList .card-item').forEach(e => { e._before = true }))
  await page.evaluate(() => window._openBadgePicker('c121')); await wait(page, 300)
  await page.tap('[data-badge=Favorite]'); await wait(page, 300); await page.goBack(); await wait(page, 300)
  const after = await page.evaluate(() => ({
    rebuilt: [...document.querySelectorAll('#collectionList .card-item')].filter(e => !e._before).length,
    top: document.getElementById('collectionScrollBody').scrollTop,
  }))
  check('list: saving keeps the place and the other rows', after.rebuilt <= 1 && Math.abs(after.top - 1500) < 2, after)

  await scrollTo(1e6); await scrollTo(1e6)
  const end = await page.evaluate(() => {
    const all = [...document.querySelectorAll('#collectionList .card-item')], b = all.at(-1).getBoundingClientRect()
    return { last: document.querySelector('#collectionList').lastElementChild.contains(all.at(-1)), bottom: b.bottom, height: innerHeight }
  })
  check('list: jumping to the end draws the last card', end.last && end.bottom <= end.height, end)

  // Taps in quick succession must not leave cards from the earlier filter behind
  await page.evaluate(() => { const tap = c => document.querySelector(`[data-chip=${c}]`).click(); tap('collRC'); tap('collRC'); tap('collAuto') })
  await wait(page, 300); await scrollTo(1e6); await scrollTo(1e6)
  n = await page.evaluate(() => [...document.querySelectorAll('#collectionList .card-item')].map(e => !!e.querySelector('.badge-auto')))
  check('list: a filter shows exactly its cards', n.length === 34 && n.every(Boolean), n.length)
  await scrollTo(0)
  return page
}

// ── Photos ─────────────────────────────────────────────────────────────────
// A plain 24-bit picture, `w` × `h`
function picture(w, h) {
  const row = Math.ceil(w * 3 / 4) * 4, b = Buffer.alloc(54 + row * h, 0x90)
  b.fill(0, 0, 54); b.write('BM'); b.writeUInt32LE(b.length, 2); b.writeUInt32LE(54, 10); b.writeUInt32LE(40, 14)
  b.writeInt32LE(w, 18); b.writeInt32LE(h, 22); b.writeUInt16LE(1, 26); b.writeUInt16LE(24, 28)
  return b
}
const shownSize = (page, sel) => page.evaluate(s => { const i = document.querySelector(s); return i?.naturalWidth ? [i.naturalWidth, i.naturalHeight] : null }, sel)

async function offline() {
  const big = picture(1500, 2100)
  let served = 0
  const photos = createServer((q, r) => { served++; r.writeHead(200, { 'Content-Type': 'image/bmp', 'Access-Control-Allow-Origin': '*' }); r.end(big) })
  await new Promise(r => photos.listen(0, r))
  const query = `?cards=60&img=http://localhost:${photos.address().port}`
  const page = await open(390, 844, '', { offline: true, query })
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await page.goto(URL_ + query + '#/collection'); await page.waitForSelector('#collectionList .card-item'); 
  const size = () => shownSize(page, '#collectionList .card-thumb')
  const thumb = await eventually(size, t => t?.[0] === 480)
  check('photos: lists use small copies', thumb?.[0] === 480, thumb)

  // Let the photos further down finish too, so none are missing once offline
  const waiting = () => page.evaluate(() => [...document.querySelectorAll('#collectionList .card-thumb')].filter(i => i.src.includes('/_photo/') && !i.complete).length)
  let before = -1
  await eventually(async () => { const same = served === before; before = served; await wait(page, 400); return same && !await waiting() }, Boolean, 20_000)
  // The note only shows for a few seconds, so look for it as it appears
  await page.context().setOffline(true); check('offline: says so', await page.waitForSelector('#offline-note.show', { timeout: 5000 }).then(() => true, () => false))
  await new Promise(r => photos.close(r) || photos.closeAllConnections())
  await page.reload(); await page.waitForSelector('#collectionList .card-item')
  const cold = await eventually(size, t => t?.[0] === 480)
  check('offline: the app and its photos still open', cold?.[0] === 480 && served === before, { cold, served, before })

  // Add a card with a camera-sized photo, with no connection at all
  await page.evaluate(() => window._openCardForm(null, 'collection')); await wait(page, 300)
  await page.selectOption('#f_player', 'Player 11')
  await page.fill('#f_set', 'Offline Set'); await page.fill('#f_year', '1901')
  await page.setInputFiles('#f_fileInput', { name: 'IMG 1.bmp', mimeType: 'image/bmp', buffer: picture(3000, 2000) })
  await page.tap('#btnSaveCard')
  const row = `#collectionList .card-item:has-text("Offline Set") .card-thumb`
  const added = await eventually(
    () => page.locator(row).first().evaluate(i => ({ src: i.src.slice(0, 5), w: i.naturalWidth }), null, { timeout: 500 }).catch(e => e.message),
    a => a.w > 0)
  const s = await look(page)
  check('offline: a new card saves at once, with its photo', !s.sheet && added.src === 'blob:' && added.w === 1600, { s, added })
  const saved = () => page.evaluate(() => __data.Cards.filter(c => c.Set === 'Offline Set').map(c => c['App Image']))
  check('offline: added once, and without a temporary address', JSON.stringify(await saved()) === '[""]', await saved())
  check('offline: nothing uploaded yet', !await page.evaluate(() => window.__uploads))

  await page.context().setOffline(false)
  const up = await eventually(() => page.evaluate(() => window.__uploads), Boolean)
  check('back online: the photo uploads, shrunk', up?.length === 1 && up[0].type === 'image/jpeg' && up[0].size < 700_000 && /^cards\/\d+_IMG 1\.jpg$/.test(up[0].path) && /max-age=31536000/.test(up[0].meta.cacheControl), up)
  const address = await eventually(saved, a => /uploaded/.test(a[0]))
  check('back online: the card gets its address', address.length === 1 && /uploaded/.test(address[0]), address)
  const src = await eventually(() => page.evaluate(() => [...document.querySelectorAll('#collectionList .card-item')].find(e => /Offline Set/.test(e.textContent)).innerHTML), h => !/blob:/.test(h))
  check('back online: the row stops using the temporary one', !/blob:/.test(src), src)
  return page
}

// Closing the app halfway through an upload must not lose the photo
async function interruptedUpload() {
  const page = await open(390, 844, '#/collection/c280', { query: '?slow=60000' })
  const choose = page.waitForEvent('filechooser')
  await page.evaluate(() => { window._openRowMenu('c280', document.querySelector('#collectionList .card-row-menu-btn')); document.getElementById('omChangeImage').click() })
  await (await choose).setFiles({ name: 'a.bmp', mimeType: 'image/bmp', buffer: picture(300, 400) })
  const src = () => page.evaluate(() => document.querySelector('.cd2-single-img').getAttribute('src'))
  const shown = await eventually(src, x => x.startsWith('blob:'))
  check('upload: the new photo shows right away', shown.startsWith('blob:'), shown)
  await page.goto(URL_ + '#/collection/c280'); await page.waitForSelector('.cd2-single-img')
  const up = await eventually(() => page.evaluate(() => window.__uploads?.map(u => u.path)), Boolean)
  const after = await eventually(src, x => /uploaded/.test(x))
  check('upload: finishes after a restart', up?.length === 1, up)
  check('upload: and the card uses it', /uploaded/.test(await page.evaluate(() => __data.Cards.find(c => c.id === 'c280')['App Image'])) && /uploaded/.test(after), after)
  return page
}

// A new version is offered, waits for a tap, and keeps your place
async function newVersion() {
  // The built app on a server whose service worker can change, like a deploy
  let version = 1
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' }
  const site = createServer((q, r) => {
    const path = q.url.split('?')[0]
    const file = fileURLToPath(new URL('../dist-e2e' + (path === '/' ? '/index.html' : path), import.meta.url))
    if (!existsSync(file)) { r.writeHead(404); return r.end() }
    r.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'text/plain', 'Cache-Control': 'no-cache' })
    r.end(path === '/sw.js' ? readFileSync(file) + `\n// version ${version}` : readFileSync(file))
  })
  await new Promise(r => site.listen(0, r))
  const page = await open(390, 844, '#/collection', { offline: true, query: '?img=http://localhost:9', base: `http://localhost:${site.address().port}/` })
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await wait(page)
  check('update: nothing offered on a first visit', !await page.$('#update-bar'))

  const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  const showing = () => eventually(() => page.evaluate(() => {
    const b = document.getElementById('update-bar'); return !!b && getComputedStyle(b).opacity === '1'
  }), Boolean)
  const gone = () => eventually(() => page.$('#update-bar'), b => !b).then(b => !b)
  version = 2; await comeBack()
  check('update: offered on coming back to the app', await showing())
  await page.evaluate(() => { window._sameVisit = true; window._openCardForm(null, 'collection') }); await still(page)
  check('update: stays out of the way of a form', await page.evaluate(() => getComputedStyle(document.getElementById('update-bar')).opacity) === '0')
  await page.goBack(); await still(page)
  await page.tap('#update-bar [data-later]')
  check('update: Not now puts it away without reloading', await gone() && await page.evaluate(() => window._sameVisit === true))

  version = 3; await comeBack(); await showing()
  await Promise.all([page.waitForEvent('load'), page.tap('#update-bar [data-update]')])
  await page.waitForSelector('#collectionList .card-item'); await wait(page, 800)
  const s = await look(page)
  const waiting = await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting)
  check('update: tapping it switches over and keeps your place', s.collection === 390 && !waiting && !await page.$('#update-bar'), { s, waiting })

  // The sign-in screen gets new versions too, or a broken one could stay stuck
  version = 4
  const out = await page.context().newPage()
  await out.goto(`http://localhost:${site.address().port}/?signedout`)
  check('update: offered on the sign-in screen', await out.waitForSelector('#update-bar.show', { timeout: 8000 }).then(() => out.isVisible('#update-bar [data-update]'), () => false))
  await out.close()
  site.closeAllConnections(); site.close()
  return page
}

const tests = [phone, saving, fold, longLists, newVersion, offline, interruptedUpload, ...SIZES.map(z => Object.defineProperty(layout(z), 'name', { value: 'size ' + z.join('x') }))]
await Promise.all([0, 1, 2, 3].map(async () => {
  for (let t; (t = tests.shift());) {
    try {
      const page = await t()
      check(`${t.name}: no page errors`, !page.errors.length, page.errors)
      await page.context().close()
    } catch (e) {
      check(t.name, false, e.message)
      mkdirSync(shots, { recursive: true })
      await Promise.all(browser.contexts().flatMap(c => c.pages()).map((p, i) => p.screenshot({ path: `${shots}/${t.name}-${i}.png` }).catch(() => {})))
    }
  }
}))

await browser.close()
await new Promise(r => server.httpServer.close(r))
console.log(failed ? `\n${failed} failed` : '\nAll passed')
process.exit(failed ? 1 : 0)
