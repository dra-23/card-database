import * as state from './state.js'
import { route, go, closeLayer } from './router.js'
import { isWide } from './utils.js'
import { setStatusBarOverPhoto } from './theme.js'

export const PAGE_NAMES = ['players', 'collection', 'graded', 'stats']

// Which of the four pages, whether a player is open and whether a card is
// open, as attributes on <body>. style.css lays everything out from these
// plus the screen size, so a resize or an unfold needs no JavaScript.
export function paintRoute({ tab, player, card }) {
  const b = document.body, idx = PAGE_NAMES.indexOf(tab)
  b.dataset.tab = tab
  b.toggleAttribute('data-player', !!player)
  b.toggleAttribute('data-card', !!card)
  b.style.setProperty('--page', idx)
  b.classList.remove('nav-hidden')
  PAGE_NAMES.forEach(p => { document.getElementById(`slot-${p}`).inert = p !== tab })
  document.getElementById('detail-view').inert = !player
  document.querySelectorAll('button[data-page]').forEach(btn => {
    const on = btn.dataset.page === tab
    btn.classList.toggle('active', on)
    on ? btn.setAttribute('aria-current', 'page') : btn.removeAttribute('aria-current')
  })
  _paintBar()
}

// ── Top of a player's page ─────────────────────────────────────────────────────────────
// While a player's banner is behind the phone's status bar, `data-banner-top`
// on <body> takes the bar's color away and its icons turn white. The color is
// back before the player's name would slide under the clock.
// `show-back` puts a back arrow in the search row while the banner's own is
// scrolled away.
let _paintBar = () => {}
export function initStatusBar() {
  const list = document.getElementById('detailScrollBody')
  const name = document.getElementById('playerName')
  const back = document.getElementById('playerBackBtn')
  const row = document.getElementById('detailBar')
  const fill = document.getElementById('status-bar-fill')
  const settings = document.getElementById('settings-page')
  const phone = matchMedia('(max-width: 839px)')
  _paintBar = () => {
    const bar = fill.offsetHeight
    const on = bar > 0 && phone.matches && document.body.hasAttribute('data-player') &&
      !settings.classList.contains('open') && name.getBoundingClientRect().top > bar
    document.body.toggleAttribute('data-banner-top', on)
    setStatusBarOverPhoto(on)
    row.classList.toggle('show-back', back.getBoundingClientRect().bottom <= Math.max(bar, list.getBoundingClientRect().top))
  }
  list.addEventListener('scroll', _paintBar, { passive: true })
  addEventListener('resize', _paintBar)
  new MutationObserver(_paintBar).observe(settings, { attributes: true, attributeFilter: ['class'] })
}

export function switchPage(page, opts) { go({ tab: page }, opts) }

// ── Page swipe (phones) ────────────────────────────────────────────────────
// Drag sideways to change page. The finger's distance goes into --drag, which
// moves the pages and the nav highlight together. From a player's page,
// dragging right goes back to all players.
export function initPageSwipe() {
  const root = document.body
  const EDGE = 24 // the screen edges belong to the phone's own back swipe
  let s = null

  const end = commit => {
    if (!s) return
    const { dx, locked, t } = s
    s = null
    root.classList.remove('dragging')
    root.style.setProperty('--drag', '0px')
    if (!locked || !commit) return
    const far = Math.abs(dx) > innerWidth * 0.25 || (Math.abs(dx) > 40 && Math.abs(dx) / (performance.now() - t) > 0.5)
    if (!far) return
    const to = target(dx)
    if (to === 'back') closeLayer()
    else if (to) switchPage(to)
  }
  // Profile isn't reachable by swiping
  const target = dx => {
    if (dx > 0 && state.selectedPlayer) return 'back'
    const i = PAGE_NAMES.indexOf(route.tab) - Math.sign(dx)
    return i >= 0 && i < 3 ? PAGE_NAMES[i] : null
  }

  ;['page-track', 'detail-view'].forEach(id => {
    const el = document.getElementById(id)
    el.addEventListener('touchstart', e => {
      if (e.touches.length > 1) return end(false)
      const p = e.touches[0]
      if (isWide() || route.tab === 'stats' || p.clientX < EDGE || p.clientX > innerWidth - EDGE) return
      // Rows that scroll sideways themselves, and the fast-scroll thumb
      if (e.target.closest?.('.filter-chips, .fast-scroll-bar, input')) return
      s = { x: p.clientX, y: p.clientY, dx: 0, t: performance.now(), locked: false }
    }, { passive: true })

    el.addEventListener('touchmove', e => {
      if (!s) return
      const dx = e.touches[0].clientX - s.x, dy = e.touches[0].clientY - s.y
      if (!s.locked) {
        if (Math.hypot(dx, dy) < 8) return
        if (Math.abs(dx) < Math.abs(dy) * 1.3) { s = null; return }
        s.locked = true
        root.classList.add('dragging')
      }
      if (e.cancelable) e.preventDefault()
      s.dx = dx
      root.style.setProperty('--drag', `${target(dx) ? dx : dx * 0.2}px`)
    }, { passive: false })

    el.addEventListener('touchend',    () => end(true))
    el.addEventListener('touchcancel', () => end(false))
  })
}
