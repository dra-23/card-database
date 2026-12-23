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

/** Go to { tab, player?, card? }. Moving sideways at the same depth (card to
 *  card, player to player) replaces the entry, so Back closes rather than
 *  stepping through everything you looked at. */
export function go(to) {
  const next = { tab: to.tab, player: to.player || null, card: to.card || null }
  const url = format(next)
  if (url === format(route)) return
  _whenSettled(() => {
    const sideways = next.tab === route.tab &&
      ((next.card && route.card && next.player === route.player) ||
       (next.player && route.player && next.player !== route.player))
    if (sideways)       history.replaceState({ ...history.state, v: 'route' }, '', url)
    // An overlay's own entry becomes the new page's entry
    else if (_guarded()) history.replaceState({ v: 'route', from: format(route) }, '', url)
    else                history.pushState({ v: 'route', from: format(route) }, '', url)
    _set(next, { pop: false })
  })
}

/** Close the current card, or else the current player. Steps back when we got
 *  here from inside the app; after a refresh or a link there may be nothing of
 *  ours behind us, so go to the parent instead. */
export function closeLayer() {
  if (_stepping || (!route.card && !route.player)) return
  const from = history.state?.from && parse(history.state.from)
  // Behind a player there can be another player (switched with a card open):
  // closing means the gallery, not that one
  if (from && (route.card || !from.player)) {
    _stepping = true
    history.back()
    return
  }
  const next = route.card ? { ...route, card: null } : { ...route, player: null }
  history.replaceState(history.state, '', format(next))
  _set(next, { pop: false })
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
      _stepping = true
      history.back()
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
  if (_guarded()) history.replaceState({ ...history.state, v: 'route' }, '')
  addEventListener('popstate', _onPop)
  _onRoute(route, { tab: null, player: null, card: null }, { pop: true })
}
