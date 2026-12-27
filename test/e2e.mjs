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
    ? r.fulfill({ contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: '<svg xmlns="http://www.w3.org/2000/svg" width="250" height="350"><rect width="250" height="350" fill="#68a"/></svg>' })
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
    name: ['.cd2-player-name', '.cd2-subtitle', '.st-back-no'].map(s => document.querySelector('#card-panel ' + s)?.textContent).join(' '),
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
  await page.tap('#nav-graded'); await wait(page); await page.dispatchEvent('#nav-collection', 'click'); await wait(page)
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

// Back goes up a level, whatever was visited on the way
async function back() {
  const page = await open(390, 844)
  const at = () => page.evaluate(() => location.hash.slice(2) + (document.querySelector('.sheet.open, #settings-page.open') ? '+' : ''))
  const depth = () => page.evaluate(() => (history.state?.up || []).length)
  const steps = async () => { const seen = []; for (let i = 0; i < 9; i++) { seen.push(await at()); if (!await depth()) break; await page.goBack(); await wait(page, 450) } return seen.join(' ') }
  // Pressed directly: without the icon font the icons are words, over their neighbours
  const tap = async sel => { await page.locator(sel).first().dispatchEvent('click'); await wait(page, 500) }
  const start = await page.evaluate(() => history.length)

  for (const n of ['collection', 'graded', 'players', 'graded', 'collection', 'graded']) await tap('#nav-' + n)
  let s = await steps()
  check('back: any page, then Players', s === 'graded players', s)
  const grown = await page.evaluate(() => history.length) - start
  check('back: looking around adds one step', grown === 1, grown)

  await tap('#nav-collection'); await tap('#collectionList .card-item'); s = await steps()
  check('back: a card, its list, Players', /^collection\/c\d+ collection players$/.test(s), s)

  await tap('.player-tile[data-player-id="Player 11"]'); await tap('#cardList .card-item')
  await page.evaluate(() => window._navigateCard('next')); await wait(page, 500); s = await steps()
  check('back: a card, the player, all players', /^players\/Player%2011\/c\d+ players\/Player%2011 players$/.test(s), s)

  await tap('#nav-collection'); await tap('#collection-view [data-page=stats]'); s = await steps()
  check('back: Profile, then Players', s === 'profile players', s)

  await tap('#nav-collection'); await tap('#collection-view [data-page=stats]'); await tap('[data-st-pick^="decade:"]'); await tap('#collectionList .card-item'); s = await steps()
  check('back: what Profile opened returns to Profile', /^collection\/c\d+ collection profile players$/.test(s), s)
  await tap('#collection-view [data-page=stats], #gallery-view [data-page=stats]'); await tap('[data-st-player]'); await tap('#cardList .card-item'); s = await steps()
  check('back: a player opened from Profile too', /^players\/[^/]+\/c\d+ players\/[^/ ]+ profile players$/.test(s), s)
  await tap('#gallery-view [data-page=stats]'); await tap('[data-st-pick^="decade:"]'); await tap('#nav-graded'); s = await steps()
  check('back: moving on with the nav lets go of Profile', s === 'graded players', s)

  // An open sheet, a refresh with one open, then on to another page
  await tap('#nav-collection'); await tap('#nav-fab'); const open1 = await at()
  await page.reload(); await page.waitForSelector('#collectionList .card-item:not(.skel-row)'); await wait(page, 500); const open2 = await at()
  await tap('#nav-graded'); s = [open1, open2, await steps()].join(' ')
  check('back: a sheet, and a refresh behind it', s === 'collection+ collection graded players', s)

  // Opened from a link, with nothing underneath
  const linked = await open(390, 844, '#/collection/c280')
  await linked.evaluate(() => document.getElementById('card-scrim').click()); await wait(linked, 500)
  const l = [await linked.evaluate(() => location.hash)]; await linked.goBack(); await wait(linked, 500); l.push(await linked.evaluate(() => location.hash))
  check('back: a linked card closes to its list, then Players', l.join() === '#/collection,#/players', l)
  await linked.context().close()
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
  await page.click('#playerBackBtn'); await wait(page); s = await look(page)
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

// ── Adding cards ───────────────────────────────────────────────────────────
async function adding() {
  const page = await open(390, 844, '#/collection', { query: '?api' })
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  let reply, pictureWait = 0, sent = 0, cleaned = 0, clean = r => r.fulfill({ contentType: 'image/png', body: Buffer.from(PNG, 'base64') })
  const asked = []
  await page.route('**/api/cardsight/**', async r => {
    const path = new URL(r.request().url()).pathname
    asked.push(path)
    if (path.includes('/identify/')) { sent = r.request().postDataBuffer()?.length; return r.fulfill({ json: reply }) }
    const cleaning = clean
    if (path.includes('/cardmagic/')) cleaned = r.request().postDataBuffer()?.length
    await new Promise(f => setTimeout(f, pictureWait))
    if (path.includes('/cardmagic/')) return cleaning(r)
    return r.fulfill({ json: { data: 'data:image/png;base64,' + PNG } })
  })
  const val = id => page.inputValue('#' + id)
  const cards = set => page.evaluate(s => __data.Cards.filter(c => c.Set.startsWith(s)), set)
  const player = id => page.evaluate(i => __data.Players.find(p => p.id === i), id)
  const formOpen = () => eventually(() => page.evaluate(() => document.getElementById('cardFormSheet').classList.contains('open')), Boolean)
  const shoot = async (tap, height = 2000) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), tap()])
    await chooser.setFiles({ name: 'IMG.bmp', mimeType: 'image/bmp', buffer: picture(3000, height) })
  }

  // A slab of someone new, recognised with certainty, while the catalog's picture is slow
  pictureWait = 2500
  reply = { detections: [{ confidence: 'High',
    card: { id: 'cs1', name: 'José New Jr.', year: '2020', setName: 'Scan Prizm', releaseName: 'Prizm Baseball', manufacturer: 'Panini', number: '7', description: 'Reds', attributes: ['Rookie'], parallelSuggestions: [{ id: 'p', name: 'Silver' }] },
    grading: { company: { name: 'PSA' }, grade: { value: '10' }, certNumber: '12345678' } }] }
  await page.tap('#nav-fab'); await still(page)
  check('add: the sheet opens without the keyboard', await page.evaluate(() => document.activeElement?.id !== 'cs_query'))
  await shoot(() => page.tap('#csScanBtn'), 4000)
  check('add: a sure match goes straight to the form', await formOpen())
  await still(page)
  check('add: a far smaller photo is sent', sent > 0 && sent < 1_500_000, sent)
  const filled = { player: await val('f_player'), name: await val('f_newplayer'), team: await val('f_team'), sport: await val('f_sport'), rc: await val('f_rc'), grade: await val('f_grade') }
  check('add: everything found is filled in', JSON.stringify(filled) === JSON.stringify({ player: '+new', name: 'José New Jr.', team: 'Reds', sport: 'Baseball', rc: 'true', grade: '10' }), filled)
  const pic = () => page.evaluate(() => ({ on: document.querySelector('#f_pics .on')?.dataset.pic, w: document.getElementById('f_imagePreview').naturalWidth }))
  check('photo: yours shows while it is being cleaned up', (await pic()).on === 'mine' && (await pic()).w === 3000, await pic())
  await page.tap('#f_parallels .cf2-chip')
  check('add: a parallel is added to the set', await val('f_set') === 'Scan Prizm Silver', await val('f_set'))

  await eventually(() => cleaned, Boolean) // the first one is on its way
  const firstCleaned = cleaned
  clean = r => r.fulfill({ status: 422, json: { error: 'No card found', code: 'NO_CARD_FOUND' } })
  // On to the next: the camera opens from the same tap. This time a medium
  // match, of a player already here but spelled differently
  reply = { detections: [{ confidence: 'Medium', card: { id: 'cs2', name: 'Wrong Guy', setName: 'Wrong Set', year: '1999',
    suggestions: [{ id: 'cs3', name: 'jose new jr', year: '2021', setName: 'Second Set', number: '8' }] } }] }
  await shoot(() => page.tap('#btnSaveNext'))
  let c = await eventually(() => cards('Scan Prizm'), x => x.length)
  check('add & next: the card is saved, with its cert', c.length === 1 && c[0].Player === 'José New Jr.' && c[0].PSACert === '12345678' && c[0].CardsightId === 'cs1' && c[0].Set === 'Scan Prizm Silver' && c[0].RC === true, c)
  const made = await player('José New Jr.')
  check('add & next: and its player created', made?.Player === 'José New Jr.' && made.Sport === 'Baseball', made)
  await page.waitForSelector('[data-pick="1"]'); await still(page)
  check('add: an unsure match asks first', !await page.evaluate(() => document.getElementById('cardFormSheet').classList.contains('open')))
  await page.tap('[data-pick="1"]'); await formOpen(); await still(page)
  check('add: the player is recognised despite spelling', await val('f_player') === 'José New Jr.', await val('f_player'))
  await page.tap('#f_notthis'); await still(page)
  check('add: "Not this card?" goes back to the matches', await page.isVisible('[data-pick="0"]') && (await look(page)).sheet !== '')
  await page.tap('[data-pick="1"]'); await formOpen(); await still(page)
  await page.tap('#btnSaveCard')
  c = await eventually(() => cards('Second Set'), x => x.length)
  const s = await look(page)
  check('add: "Add card" saves and closes', c.length === 1 && c[0].Player === 'José New Jr.' && !s.sheet && !s.scrim, { c, s })
  // Each was saved with your photo, then given a better one: the first cleaned
  // up, the second (no edges found) from the catalog
  const ups = await eventually(() => page.evaluate(() => window.__uploads?.map(u => u.type)), n => n?.length === 4)
  check('photo: a better picture follows after saving', ups?.filter(t => t === 'image/png').length === 2, ups)
  check('photo: one over 20 MB is shrunk to be cleaned up', firstCleaned > 0 && firstCleaned < 5_000_000, firstCleaned)
  check('photo: the catalog is only asked when cleaning up fails', asked.filter(p => p.includes('/images/')).join() === '/api/cardsight/v1/images/cards/cs3', asked)

  // Nothing recognised: the photo isn't lost
  reply = { detections: [] }
  await page.tap('#nav-fab'); await still(page)
  await shoot(() => page.tap('#csPickBtn'))
  await page.waitForSelector('text=No card found in'); await still(page); await page.tap('#csManualBtn'); await formOpen(); await still(page)
  check('add: no match keeps the photo and lets you type', (await page.getAttribute('#f_imagePreview', 'src')).startsWith('blob:') && await val('f_set') === '')
  await page.tap('#btnSaveCard')
  check('add: a player is still required', await page.isVisible('#f_player_error'))
  await page.tap('#cardFormSheet .cf2-close'); await still(page)

  // Choosing by hand, and it's what gets saved
  pictureWait = 0
  clean = r => r.fulfill({ contentType: 'image/png', body: Buffer.from(PNG, 'base64') })
  reply = { detections: [{ confidence: 'High', card: { id: 'cs5', name: 'Player Number 11', setName: 'Pick Set' } }] }
  await page.tap('#nav-fab'); await still(page)
  await shoot(() => page.tap('#csScanBtn')); await formOpen()
  let p = await eventually(pic, x => x.on === 'clean' && x.w === 1); await still(page)
  check('photo: the clean one takes over', p.on === 'clean' && p.w === 1, p)
  check('photo: the original is sent for cleaning up', cleaned > 18_000_000, cleaned)
  await page.tap('[data-pic="mine"]'); p = await eventually(pic, x => x.w === 3000)
  check('photo: yours is a tap away', p.on === 'mine' && p.w === 3000, p)
  await page.evaluate(() => { window.__uploads = [] })
  await page.tap('#btnSaveCard'); await eventually(() => page.evaluate(() => window.__uploads.length), Boolean); await wait(page, 500)
  const kinds = await page.evaluate(() => window.__uploads.map(u => u.type))
  check('photo: the one you picked is saved', kinds.join() === 'image/jpeg', kinds)

  // Two cards in the photo: no telling which to clean up, so no call is spent
  const before = asked.length
  reply = { detectedCount: 2, detections: reply.detections }
  await page.tap('#nav-fab'); await still(page)
  await shoot(() => page.tap('#csScanBtn')); await formOpen()
  p = await eventually(pic, x => x.on === 'catalog'); await still(page)
  check('photo: with two cards the catalog picture is used', p.on === 'catalog' && !asked.slice(before).some(x => x.includes('cardmagic')), { p, asked: asked.slice(before) })
  await page.tap('#cardFormSheet .cf2-close'); await still(page)

  // A card already saved
  const image = () => page.evaluate(() => __data.Cards.find(c => c.id === 'c280')['App Image'])
  const was = await image()
  const cleanUp = () => page.evaluate(() => { window._openRowMenu('c280', document.querySelector('.card-row-menu-btn')); document.getElementById('omCleanPhoto').click() })
  await cleanUp()
  await page.waitForSelector('text=Photo cleaned up')
  check('clean up: a saved card gets the clean picture', /uploaded/.test(await eventually(image, x => /uploaded/.test(x))), await image())
  await page.tap('.undo-bar-btn')
  check('clean up: undo brings the old one back', await eventually(image, x => x === was) === was, await image())
  clean = r => r.fulfill({ status: 422, json: { error: 'No card found', code: 'NO_CARD_FOUND' } })
  await cleanUp()
  check('clean up: says why it could not', await page.waitForSelector("#offline-note.show:has-text(\"edges\")", { timeout: 5000 }).then(() => true, () => false) && await image() === was)

  // Typing in a stack from one set
  await page.tap('#nav-fab'); await still(page); await page.tap('#csManualBtn'); await formOpen(); await still(page)
  await page.selectOption('#f_player', 'Player 11'); await page.fill('#f_year', '1988'); await page.fill('#f_set', 'Typed Set'); await page.fill('#f_number', '1')
  // A team this player hasn't had yet
  const typing = () => page.isVisible('#f_newteam')
  const boxes = [await typing()] // none to pick from: straight to typing
  for (const label of ['No team', 'New team…']) { await page.selectOption('#f_team', { label }); boxes.push(await typing()) }
  check('team: a place to type it, unless there is none', boxes.join() === 'true,false,true', boxes)
  await page.fill('#f_newteam', ' Typed Team '); await page.tap('#f_number'); await still(page)
  await page.tap('#btnSaveNext'); await still(page)
  const typed = () => page.evaluate(() => __data.Cards.find(c => c.Set === 'Typed Set'))
  check('team: the typed one is saved', (await eventually(typed, Boolean))?.Team === 'Typed Team', await typed())
  const kept = [await val('f_year'), await val('f_set'), await val('f_number'), await val('f_player')]
  check('add & next: typing keeps the set, not the card', JSON.stringify(kept) === JSON.stringify(['1988', 'Typed Set', '', '']) && await formOpen(), kept)
  await page.selectOption('#f_player', 'Player 11')
  check('team: it can be picked next time', (await page.$$eval('#f_team option', o => o.map(x => x.value))).includes('Typed Team') && !await typing())
  await page.selectOption('#f_player', 'Player 12'); await page.locator('#f_newteam').pressSequentially('typed t')
  await page.tap('#f_newteam_suggest .field-suggest-item')
  check('team: ones from other players are suggested', await val('f_newteam') === 'Typed Team', await val('f_newteam'))
  await page.fill('#f_year', '1989'); await page.fill('#f_set', 'Spelling Set'); await page.fill('#f_newteam', 'typed team'); await page.tap('#f_number'); await still(page)
  await page.tap('#btnSaveNext'); await still(page)
  const second = await eventually(() => page.evaluate(() => __data.Cards.find(c => c.Set === 'Spelling Set')), Boolean)
  check('team: keeps the spelling it already has', second?.Team === 'Typed Team', second)
  await page.goBack(); await still(page)
  const end = await look(page)
  check('add: Back closes the form', !end.sheet && end.collection === 390, end)
  return page
}

// ── Already have it, sharing, shortcuts, recently added ────────────────────
// ── Profile: the numbers add up, and a tap shows the cards behind them ──────
async function profile() {
  const page = await open(390, 844, '#/profile')
  await page.evaluate(() => {
    const cards = window.__data.Cards
    window.__data.Cards = cards.map((c, i) => ({
      ...c, Sport: ['Baseball', 'Basketball', 'Curling'][i % 3], Year: i === 1 ? '' : c.Year,
      ...(i % 10 === 1 ? { MarketValue: i * 3, CardsightId: 'x' + i } : {}), Favorite: i === 2,
      ...(i === 3 ? { Sold: true, SoldPrice: '20', SoldDate: '2026-05-01' } : {}),
    }))
  })
  await page.evaluate(() => window.__changed('Cards')); await wait(page, 1300)
  const back = await page.evaluate(() => {
    const num = e => +e.textContent.replace(/[^0-9.]/g, '') || 0
    const rows = [...document.querySelectorAll('.st-lines tbody tr')].map(r => [...r.querySelectorAll('td')].map(num))
    return {
      sums: rows[0].map((_, i) => rows.reduce((s, r) => s + r[i], 0)).join(),
      totals: [...document.querySelectorAll('.st-lines tfoot td')].map(num).join(),
      names: [...document.querySelectorAll('.st-lines tbody th')].map(e => e.textContent).join(),
      parts: [...document.querySelectorAll('.st-panel')].map(e => e.id).join(),
    }
  })
  check('profile: the decades add up to the totals', back.sums === back.totals && back.totals.startsWith('239,'), back)
  check('profile: cards without a year have their own line', back.names === '’80s,’90s,’00s,’10s,’20s,No year', back.names)
  check('profile: every part is there', back.parts === 'stBack,stTimeline,stGrades,stMarket,stSales,stSport,stBadges,stPlayers', back.parts)

  const shown = () => page.evaluate(() => [location.hash, document.getElementById('collectionOwnedCounter').textContent, [...document.querySelectorAll('#collFilterChips .on')].map(e => e.lastChild.textContent).join()].join(' '))
  for (const [what, tap, count, chip] of [
    ['a decade', '.st-lines tbody tr:nth-child(2)', '.st-lines tbody tr:nth-child(2) td', '1990s'],
    ['a sport', '[data-st-pick="sport:Other"]', '[data-st-pick="sport:Other"] .st-sport-val', 'Other'],
    ['a grade', '[data-st-pick="grade:10"]', '[data-st-pick="grade:10"] .st-grade-count', 'Grade 10'],
    ['favorites', '[data-filter="collFavorite"]', '[data-filter="collFavorite"] b', 'Favorite'],
  ]) {
    const n = await page.textContent(count)
    await page.locator(tap).click(); await still(page)
    const s = await shown()
    check(`profile: tapping ${what} shows those cards`, s === `#/collection ${n} ${chip}`, { s, n })
    if (what === 'a decade') {
      await page.tap('#collFilterChips [data-chip="collPick"]'); await wait(page)
      const all = await shown()
      check('profile: the chip lets go of them', all === '#/collection 299 ' && !await page.isVisible('[data-chip="collPick"]'), all)
    }
    await page.goBack(); await still(page)
  }
  return page
}

async function everyday() {
  const page = await open(390, 844, '#/players', { query: '?go=scan' })
  check('shortcut: Scan opens the add sheet, once', (await look(page)).sheet === 'cardSearchSheet' && !page.url().includes('go='), page.url())
  const search = await open(390, 844, '#/collection', { query: '?go=search' })
  const typing = await search.evaluate(() => [document.activeElement.id, Math.round(document.getElementById('collSearchRow').getBoundingClientRect().left)])
  check('shortcut: Search is ready to type in, and in view', typing.join() === 'collSearchInput,0', typing)
  await search.context().close()
  await page.goBack(); await still(page)

  await goTo(page, '#/players')
  const count = await page.textContent('#totalOwnedCounter')
  check('players: says how many players and cards', count === '40 players · 240 cards', count)

  await goTo(page, '#/players/' + encodeURIComponent('Player 0'))
  const top0 = await page.evaluate(() => { const mine = __data.Cards.filter(c => c.Player === 'Player 0'), own = mine.filter(c => c.Owned), g = own.filter(c => c['Grading Company'] !== 'Raw'); const t = document.querySelector('[data-player-id="Player 0"]'); return [[...document.querySelectorAll('#playerStats b')].map(b => b.textContent).join() + '|' + t.querySelector('.tile-count').textContent + '|' + t.querySelector('.tile-subtitle').textContent, `${own.length},${mine.length - own.length},${g.length},–|${own.length}|${g.length} graded`] })
  check('player: the counts on the page and the tile', top0[0] === top0[1], top0)
  const spill = await page.evaluate(() => { const s = document.getElementById('playerStats'), b = [...s.querySelectorAll('b')], was = b.map(e => e.textContent); return [320, 374, 390].map(w => { s.parentElement.style.width = w + 'px'; ['1,400', '146', '88', '$12,367'].forEach((v, i) => { b[i].textContent = v }); const over = s.scrollWidth - s.clientWidth; s.parentElement.style.width = ''; was.forEach((v, i) => { b[i].textContent = v }); return over }).join() })
  check('player: big counts fit a narrow column', spill === '0,0,0', spill)
  const arrows = async y => { await page.evaluate(y => { document.getElementById('detailScrollBody').scrollTop = y }, y); await wait(page, 500); return page.evaluate(() => ['playerBackBtn', 'barBackBtn'].map(id => { const b = document.getElementById(id).getBoundingClientRect(); return +!!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest('#' + id) }).join('')) }
  const arrowsAt = [await arrows(0), await arrows(120), await arrows(0), await arrows(400), await arrows(380)]
  await page.tap('#barBackBtn'); await wait(page)
  check('player: a back arrow in the search row once the banner has gone', arrowsAt.join() === '10,01,10,00,01' && await page.evaluate(() => location.hash) === '#/players', arrowsAt)
  await goTo(page, '#/players/' + encodeURIComponent('Player 0')); await arrows(0)
  // One row: search opens over the filters, and shares with them once typed in
  const row = () => page.evaluate(() => { const w = q => document.querySelector('#detailBar ' + q).getBoundingClientRect(); return { box: Math.round(w('.search-wrap').width), chips: document.querySelector('#detailBar .fchip').checkVisibility({ visibilityProperty: true }), high: w('.search-wrap').height, cards: document.querySelectorAll('#cardList .card-item').length } })
  const rows = [await row()]
  await page.tap('#cardSearchInput'); await wait(page, 400); rows.push(await row())
  await page.keyboard.type('zzz'); await page.keyboard.press('Enter'); await wait(page, 400); rows.push(await row())
  await page.tap('#cardSearchClear'); await wait(page, 400); rows.push(await row())
  await page.tap('#cardSearchInput'); await wait(page, 400); await page.tap('#cardSearchClear'); await wait(page, 400); rows.push(await row())
  check('player: search opens, shares the row with the filters, and closes', rows.map(r => +(r.box > 300) + '' + +(r.box > 100) + +r.chips + +(r.cards > 0)).join(' ') === '0011 1101 0110 0011 0011', rows)
  await goTo(page, '#/players')

  // While the bars hide and come back, nothing may show between them, and the
  // search bar stays under the banner's counts
  const glued = (body, above) => page.evaluate(async ([body, above]) => {
    const el = document.getElementById(body), box = e => e.getBoundingClientRect(), bad = []
    const look = when => {
      const head = box(el.querySelector('.page-head')), top = box(el).top
      const next = [...el.querySelectorAll('.year-group-header')].map(box).find(b => b.bottom > Math.max(head.bottom, top) + 1)
      if (next.top - Math.max(head.bottom, top) > 1.5 && !(document.getElementById('gradedSummary').contains(document.elementFromPoint(200, head.bottom + 20)))) bad.push([when, 'gap', Math.round(next.top - head.bottom)])
      if (above && head.top < box(document.querySelector(above)).bottom - 1 && box(document.querySelector(above)).bottom > top) bad.push([when, 'covers', Math.round(head.top)])
    }
    for (const step of [...Array(45).fill(14), ...Array(45).fill(-14)]) { el.scrollTop += step; await new Promise(requestAnimationFrame); look(Math.round(el.scrollTop)) }
    return bad
  }, [body, above])
  await goTo(page, '#/players/' + encodeURIComponent('Player 0'))
  let gaps = await glued('detailScrollBody', '#playerStats')
  check('scrolling: a player page has no gap under the search bar', !gaps.length, gaps.slice(0, 5))
  await goTo(page, '#/collection')
  gaps = await glued('collectionScrollBody')
  check('scrolling: no cards between the title and the year', !gaps.length, gaps.slice(0, 5))
  await page.evaluate(() => { document.getElementById('collectionScrollBody').scrollTop = 0 }); await still(page)
  await goTo(page, '#/players')

  // Under a status bar 58px high: in the corner, and not hidden by it
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 58 } })
  await goTo(page, '#/players/' + encodeURIComponent('Player 0'))
  const under = await page.evaluate(() => { const y = q => document.querySelector(q).getBoundingClientRect().top; return ['#playerBackBtn', '#editPlayerBtn', '#playerBannerSection [data-page]'].map(q => Math.round(y(q) - y('#playerBannerSection'))).concat(y('#playerBannerSection')) })
  check('status bar: the banner buttons are in its corner', under.join() === '70,70,70,0', under)
  const bar = async () => (await still(page), page.evaluate(() => [document.getElementById('status-bar-fill').checkVisibility({ opacityProperty: true }), document.querySelector('meta[name="theme-color"]').content, ...['.page-head', '.year-group-header'].map(q => Math.round(document.querySelector('#detailScrollBody ' + q).getBoundingClientRect().top))].join()))
  const scrollTo = async y => { await page.evaluate(y => { document.getElementById('detailScrollBody').scrollTop = y }, y); await wait(page, 600) }
  const bars = [await bar()]
  await page.evaluate(() => document.getElementById('settings-page').classList.add('open')); await still(page); bars.push(await bar())
  await page.evaluate(() => document.getElementById('settings-page').classList.remove('open')); await still(page); bars.push(await bar())
  await scrollTo(480); bars.push(await bar())
  await scrollTo(465); bars.push(await bar())
  await scrollTo(0); bars.push(await bar())
  await goTo(page, '#/players'); bars.push(await bar())
  await goTo(page, '#/players/' + encodeURIComponent('Player 0'))
  check('status bar: clear over the banner, colored everywhere else', bars.map(b => b.split(',').slice(0, 2).join()).join(' ') === 'false,#13141E true,#c2caf0 false,#13141E true,#c2caf0 true,#c2caf0 false,#13141E true,#c2caf0', bars)
  await scrollTo(100); const above = await bar(); await scrollTo(170); const reached = await bar(); await scrollTo(0)
  check('status bar: the name never slides under the clock', above.startsWith('false') && reached.startsWith('true'), [above, reached])
  check('status bar: headings and search stop below it', bars[3].endsWith(',-2,58') && bars[4].endsWith(',58,118'), bars)
  await page.evaluate(() => window._openLightbox([document.getElementById('playerBanner').src])); await still(page)
  const close = await page.evaluate(() => { const b = document.getElementById('imgLightboxClose').getBoundingClientRect(); return [b.top, document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest('button')?.id] })
  check('status bar: the photo viewer can be closed', close.join() === '74,imgLightboxClose', close)
  await page.tap('#imgLightboxClose'); await still(page)
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: {} })
  await goTo(page, '#/players')

  // c1 is in the collection, c280 is on the unsleevd list
  const fill = async (player, year, set, no) => {
    await page.selectOption('#f_player', player)
    await page.fill('#f_year', year); await page.fill('#f_set', set); await page.fill('#f_number', no); await wait(page, 50)
    return page.evaluate(() => document.getElementById('f_have').offsetHeight ? document.getElementById('f_have_title').textContent : '')
  }
  await page.evaluate(() => window._openCardForm(null, 'collection')); await still(page)
  const said = [
    await fill('Player 7', '1986', 'bowman ', '#01'), await fill('Player 7', '1986-87', 'Bowman Chrome', '1'),
    await fill('Player 7', '1986', 'Bowman', '2'), await fill('Player 7', '1986', 'Select', '1'), await fill('Player 8', '1986', 'Bowman', '1'),
    await fill('Player 0', '1985', 'Donruss Optic', '280'),
  ]
  check('have it: says so for the same card only', JSON.stringify(said) === JSON.stringify(['You already have this card', 'You may already have this card', '', '', '', 'This card is on your unsleevd list']), said)
  await page.tap('#f_have_view'); await still(page)
  let s = await look(page)
  check('have it: View opens that card', s.hash === '#/collection/c280' && !s.sheet && s.card > 0, s)

  // Editing a card doesn't warn about the card itself
  await page.evaluate(() => window._openCardForm('c1')); await still(page)
  check('have it: not while editing', !await page.isVisible('#f_have'))
  await page.goBack(); await still(page)

  // Sharing
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  await page.route('http://img.test/280.svg', r => r.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }))
  await page.evaluate(() => {
    window.__shared = []
    navigator.canShare = () => true
    navigator.share = async d => { __shared.push({ text: d.text, files: d.files?.map(f => [f.name, f.type]) }) }
  })
  const shared = n => eventually(() => page.evaluate(() => __shared), l => l.length === n)
  await page.tap('#card-panel [data-share-btn]')
  const one = (await shared(1))[0]
  check('share: the picture goes along', one?.files?.[0]?.join() === 'Player-Number-0-1985-Donruss-Optic-280.jpg,image/jpeg' && one.text.includes('Donruss Optic'), one)
  await page.unroute('http://img.test/280.svg')
  await goTo(page, '#/collection/c1'); await still(page)
  await page.tap('#card-panel [data-share-btn]')
  const two = (await shared(2))[1]
  check('share: just the words without a usable picture', two && !two.files && two.text.includes('Bowman'), two)

  // The card's value sits under its name, and becomes the sale once it's sold
  const valueCard = () => page.evaluate(() => {
    const at = q => document.querySelector('#card-panel ' + q)?.getBoundingClientRect().top
    return { text: document.querySelector('#card-panel .cd2-mv-card').innerText.replace(/\s+/g, ' '), order: at('.cd2-player-name') < at('.cd2-mv-card') && at('.cd2-mv-card') < at('.cd2-quick-actions') && at('.cd2-quick-actions') < at('.cd2-facts') }
  })
  // Changed as if on another device: the favorite tap brings the new data in
  const setCard = async f => {
    await page.evaluate(f => { window.__data.Cards = window.__data.Cards.map(c => c.id === 'c1' ? { ...c, ...f } : c) }, f)
    await page.tap('#card-panel [data-fav-toggle]'); await wait(page, 150)
  }
  let v = await valueCard()
  check('card: value and price paid are under the name', v.order && /Not checked yet Paid \$1\.00 Check current value/.test(v.text), v)
  await setCard({ CardsightId: 'x', MarketValue: 5, MarketValueAt: Date.now() })
  v = await valueCard()
  check('card: a known value shows the gain', /\$5\.00 ▲ .*Paid \$1\.00 \+\$4\.00 .*Updated/.test(v.text), v)
  await setCard({ Sold: true, SoldPrice: '3', SoldDate: '2026-12-01' })
  v = await valueCard()
  check('card: a sold card shows the sale', /^Sold for \$3\.00 ▲ .*Paid \$1\.00 \+\$2\.00 Edit sale Undo sale$/.test(v.text.trim()), v)
  await setCard({ Sold: false, SoldPrice: '', SoldDate: '', CardsightId: '', MarketValue: null, MarketValueAt: null })

  // The rest of the pane: grading in the same columns, the same-set strip, the menu
  await setCard({ 'Grading Company': 'BGS', Grade: '7.5', PSACert: '123', Manufacturer: 'Bowman', Notes: 'A <b>note' })
  const pane = () => page.evaluate(() => {
    const p = document.querySelector('#card-panel'), strip = p.querySelector('.set-strip')
    return { facts: [...p.querySelectorAll('.cd2-facts > div')].map(d => d.innerText.replace(/\n/g, '=')).join(), links: [...p.querySelectorAll('.cd2-links > *')].map(a => a.textContent.trim()).join(), note: p.querySelector('.cd2-notes-text')?.textContent, strip: strip?.children.length, wide: p.scrollWidth > p.clientWidth }
  })
  let d = await pane()
  check('card: grading reads like the details, without repeats', /Grade=BGS 7\.5,Cert #=123$/.test(d.facts) && !/Manufacturer/.test(d.facts) && /View cert,Get pop report$/.test(d.links), d)
  check('card: the number is in its box, and not repeated', (await look(page)).name.endsWith('1986 Bowman No.1') && !/Number/.test(d.facts), (await look(page)).name)
  check('card: the note shows as written', d.note === 'A <b>note' && !d.wide, d)
  await setCard({ PSAPop: 1204, PSAPopHigher: 0 })
  d = await pane()
  check('card: population is shown once known', /Population=1,204,Graded higher=0$/.test(d.facts) && /View cert$/.test(d.links), d)
  await page.tap('#card-panel [data-card-menu]'); await wait(page, 250)
  const menu = await page.evaluate(() => { const r = document.getElementById('overflowMenuPopup').getBoundingClientRect(); return { text: document.getElementById('overflowMenuPopup').innerText, fits: r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth } })
  check('card: the menu has the sale and the match', /Mark as Sold/.test(menu.text) && /Match on Cardsight/.test(menu.text) && menu.fits, menu)
  await page.tap('#omCardsight'); await still(page)
  check('card: the menu opens the match sheet', (await look(page)).sheet === 'cardsightLinkSheet')
  await page.goBack(); await still(page)
  await page.locator('#card-panel .set-strip').scrollIntoViewIfNeeded(); await still(page)
  const was = (await look(page)).hash, box = await page.locator('#card-panel .set-strip').boundingBox()
  await swipe(page, 300, box.y + 60, 60, box.y + 60)
  check('card: swiping the strip keeps the card', (await look(page)).hash === was && !await page.evaluate(() => document.getElementById('card-panel').style.transform))
  await page.evaluate(() => { document.querySelector('.set-strip').scrollLeft = 0 })
  await page.tap('#card-panel .set-strip-card'); await still(page)
  check('card: the strip opens another card', (await look(page)).hash !== was)
  await goTo(page, '#/collection/c1'); await still(page)
  await setCard({ 'Grading Company': 'Raw', Grade: '', PSACert: '', Manufacturer: '', Notes: '', PSAPop: null, PSAPopHigher: null })

  // TCDB: a search for the card, and pasting the link found
  const tcdb = await page.evaluate(() => { const a = document.querySelector('#card-panel [data-link="tcdb"]'); return [a.textContent.trim(), new URL(a.href).searchParams.get('q')] })
  check('tcdb: a card without a link has a search', tcdb.join('|') === 'Find on TCDB|site:tcdb.com 1986 Bowman #1 Player Number 7', tcdb)
  await page.tap('#card-panel [data-card-edit]'); await still(page)
  await page.fill('#f_manufacturer', 'Topps'); await wait(page, 50)
  const q = await page.evaluate(() => new URL(document.getElementById('f_tcdb_find').href).searchParams.get('q'))
  check('tcdb: the form searches for what is filled in', q === 'site:tcdb.com 1986 Topps Bowman #1 Player Number 7', q)
  const paste = async text => { await page.evaluate(t => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => t } }) }, text); await page.tap('#f_tcdb_paste'); await wait(page, 100); return page.inputValue('#f_url') }
  check('tcdb: only a link is pasted', await paste('no link') === '' && /no link copied/.test(await page.textContent('#f_tcdb_note')))
  const link = 'https://www.tcdb.com/ViewCard.cfm/sid/1/cid/2/1986-Bowman-1'
  check('tcdb: the link is filled in, and the offer goes', await paste(link) === link && !await page.isVisible('#f_tcdb'))
  await page.tap('#btnSaveCard'); await eventually(async () => (await look(page)).sheet, x => !x)
  const saved = await page.evaluate(() => { const a = document.querySelector('#card-panel [data-link="tcdb"]'); return [a.textContent.trim(), a.href] })
  check('tcdb: the card links to it', saved.join() === 'TCDB,' + link, saved)

  // Recently added
  await goTo(page, '#/collection')
  await page.evaluate(() => window._openCardForm(null, 'collection')); await still(page)
  await fill('Player 7', '2099', 'Newest Set', '1')
  await page.tap('#btnSaveCard'); await eventually(async () => (await look(page)).sheet, x => !x)
  await page.tap('#collSortBtn'); await page.tap('[data-sort="added"]'); await still(page)
  const top = await page.evaluate(() => [document.querySelector('#collectionList .year-group-key').textContent, document.querySelector('#collectionList .card-info-row1').innerText.replace(/\s+/g, ' '), typeof __data.Cards.find(c => c.Set === 'Newest Set').Added])
  check('recently added: the new card is first', top.join('|') === 'Last 7 days|Newest Set #1|number', top)

  // What a card is worth shows on its row, and slabs are added up on Graded
  await page.evaluate(() => { const was = __data.Cards; __data.Cards = was.map(c => c.id === 'c40' ? { ...c, MarketValue: 1250.4, Favorite: true } : c.id === 'c12' ? { ...c, Grade: '9' } : c); __changed('Cards') })
  await page.tap('#collSortBtn'); await page.tap('[data-sort="year"]'); await still(page)
  const worth = await page.evaluate(() => { const r = document.querySelector('#collectionList [data-card-id="c40"]'); return [r.querySelector('.card-row-money')?.innerText, !!r.querySelector('.card-row-star')] })
  check('collection: a row shows its value, the gain and a favorite', worth.join() === '$1,250\n+$1,210,true', worth)
  await goTo(page, '#/graded')
  const slabs = await page.evaluate(() => { const g = __data.Cards.filter(c => c['Grading Company'] !== 'Raw' && c.Owned); return [document.getElementById('gradedSummary').innerText.match(/[\d.]+/g).slice(0, 3).join(), [g.length, (g.reduce((n, c) => n + +c.Grade, 0) / g.length).toFixed(1), g.filter(c => c.Grade === '10').length].join()] })
  check('graded: slabs, average and 10s at the top', slabs[0] === slabs[1], slabs)
  await goTo(page, '#/collection')

  // The words of a card you don't own are as readable as the others
  await page.tap('#collSortBtn'); await page.tap('[data-sort="year"]'); await still(page)
  const seen = await page.evaluate(() => { const r = document.querySelector('.card-item.not-owned'); return [getComputedStyle(r).opacity, getComputedStyle(r.querySelector('.card-info-row1')).opacity, getComputedStyle(r.querySelector('.card-thumb')).opacity] })
  check('unsleevd: only the picture fades', seen.join() === '1,1,0.4', seen)
  return page
}

const tests = [everyday, back, profile, saving, fold, adding, longLists, newVersion, offline, interruptedUpload, ...SIZES.map(z => Object.defineProperty(layout(z), 'name', { value: 'size ' + z.join('x') }))]
async function run(t) {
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
// Swipes depend on timing (held too long, one is a long press), so not while
// other tests keep the machine busy
await run(phone)
await Promise.all([0, 1, 2, 3].map(async () => {
  for (let t; (t = tests.shift());) await run(t)
}))

await browser.close()
await new Promise(r => server.httpServer.close(r))
console.log(failed ? `\n${failed} failed` : '\nAll passed')
process.exit(failed ? 1 : 0)
