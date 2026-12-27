// ── Router ─────────────────────────────────────────────────────────────────
// The address bar is the one record of where you are:
//   #/players   #/players/<player>   #/players/<player>/<card>
//   #/collection/<card>   #/graded/<card>   #/profile
// Everything on screen follows from it, so refresh, Back, folding the phone
// and shared links all land in the same place. Nothing here knows about
// screen size: applyRoute (layout.js) puts the route on <body> as attributes
// and style.css decides whether a card is a sheet or a column.

const TAB_SLUG = { players: 'players', collection: 'collection', graded: 'graded', stats: 'profile' }
const SLUG_TAB = Object.fromEntries(Object.entries(TAB_SLUG).map(([tab, slug]) => [slug, tab]))

const decode = s => { try { return decodeURIComponent(s) } catch { return s } }

function parse(hash) {
  const [slug, a, b] = hash.replace(/^#\/?/, '').split('/').map(decode)
  const tab = SLUG_TAB[slug] || 'players'
  return {
    tab,
    player: (tab === 'players' && a) || null,
    card:   (tab === 'players' ? b : tab === 'stats' ? null : a) || null,
  }
}

function format({ tab, player, card }) {
  return '#/' + [TAB_SLUG[tab], player, card].filter(Boolean).map(encodeURIComponent).join('/')
}

export let route = parse(location.hash)

let _onRoute = () => {}

function _set(next, info) {
  const prev = route
  route = next
  _onRoute(next, prev, info)
}

// ── What Back does ─────────────────────────────────────────────────────────
// Back goes up a level, not through everything you looked at:
//   card → its list,  player → all players,  another page → Players,  Players → out
// Each history entry keeps the addresses under it in `up`, so the browser's
// history can be kept in that shape: _move() steps back to where the old and
// the new path part, and writes the rest from there.
const HOME = '#/players'
const _up = () => history.state?.up || []

/** The addresses from the bottom up to `next`, itself included */
function _pathTo(next, link) {
  const here = [..._up(), format(route)], url = format(next)
  // Followed from Profile: Back returns there
  if (link) return [...here, url]
  if (next.tab === route.tab && next.card && route.card && next.player === route.player) return [...here.slice(0, -1), url]

  // What this page was opened over: nothing, Players, or Profile as well
  let under = []
  if (next.tab === route.tab) {
    under = here
    while (under.length && parse(under.at(-1)).tab === next.tab) under = under.slice(0, -1)
  }
  if (url === HOME) return [HOME]
  if (!under.length) under = [HOME]
  return [...under, ...(next.card ? [format({ ...next, card: null })] : []), url]
}

function _move(path, next, info) {
  const here = [..._up(), format(route)]
  let same = 0
  while (same < here.length && same < path.length && here[same] === path[same]) same++
  const at = here.length - 1 + (_guarded() ? 1 : 0) // an open overlay has an entry too
  const first = Math.min(same, path.length - 1)
  const write = () => path.slice(first).forEach((url, i) => {
    const entry = { v: 'route', up: path.slice(0, first + i) }
    if (!i && first <= at) history.replaceState(entry, '', url)
    else history.pushState(entry, '', url)
  })
  first < at ? _stepBack(at - first, write) : write()
  _set(next, info)
}

/** Go to { tab, player?, card? }. `link`: something on the page led there, so
 *  Back should return to the page. That is what anything tapped on Profile
 *  does; the nav buttons pass false. */
export function go(to, { link } = {}) {
  _whenSettled(() => {
    const next = { tab: to.tab, player: to.player || null, card: to.card || null }
    if (format(next) === format(route)) return
    _move(_pathTo(next, link ?? route.tab === 'stats'), next, { pop: false })
  })
}

/** Close the current card, or else the current player: the same as Back, or
 *  the page above when a shared link opened it with nothing underneath */
export function closeLayer() {
  if (_stepping || (!route.card && !route.player)) return
  const up = _up()
  if (up.length) return _move(up, parse(up.at(-1)), { pop: true })
  go(route.card ? { ...route, card: null } : { ...route, player: null })
}

// ── Overlays ───────────────────────────────────────────────────────────────
// Forms, sheets, settings and the lightbox sit on top of a route without
// changing it. While any is open there is exactly one extra history entry, so
// Back closes the overlay and leaves the page underneath alone. Every overlay
// marks itself with the `open` class; watching that means none of them has to
// manage history or the scrim itself.
const _overlays = []   // { el, close }, bottom to top
let _stepping = false  // a history.back() of ours hasn't landed yet
let _queue = []
let _landed = null     // what to do once it has
let _landing = null    // which one, for the timer below

function _stepBack(n, then = null) {
  _stepping = true
  _landed = then
  history.go(-n)
  // Nothing to step back to (it can't happen, but nothing would move again)
  const mine = _landing = {}
  setTimeout(() => { if (_stepping && _landing === mine) _onPop() }, 1000)
}

const _isOpen = o => o.el.classList.contains('open')
const _guarded = () => history.state?.v === 'overlay'
export const overlayOpen = () => _overlays.some(_isOpen)

function _whenSettled(fn) { _stepping ? _queue.push(fn) : fn() }

export function closeTopOverlay() {
  _overlays.filter(_isOpen).pop()?.close()
}

function _syncOverlays() {
  const open = _overlays.filter(_isOpen)
  document.getElementById('globalScrim')
    ?.classList.toggle('show', open.some(o => o.el.classList.contains('sheet')))
  _whenSettled(() => {
    if (overlayOpen() && !_guarded()) {
      history.pushState({ ...history.state, v: 'overlay' }, '')
    } else if (!overlayOpen() && _guarded()) {
      _stepBack(1)
    }
  })
}

export function registerOverlay(id, close) {
  const el = document.getElementById(id)
  if (!el) return
  _overlays.push({ el, close })
  new MutationObserver(_syncOverlays).observe(el, { attributes: true, attributeFilter: ['class'] })
}

function _onPop() {
  const ours = _stepping
  _stepping = false
  _landed?.()
  _landed = null
  // Back pressed with something on top: that press closes it
  if (!ours && overlayOpen()) closeTopOverlay()
  const next = parse(location.hash)
  if (format(next) !== format(route)) _set(next, { pop: true })
  const q = _queue; _queue = []
  q.forEach(_whenSettled)
}

export function initRouter(onRoute) {
  _onRoute = onRoute
  // Refreshed with an overlay open: the overlay is gone, its entry isn't
  addEventListener('popstate', _onPop)
  if (_guarded()) _stepBack(1)
  _onRoute(route, { tab: null, player: null, card: null }, { pop: true })
}
