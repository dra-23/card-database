import * as state from '../state.js'
import { photo, isOwned, isWanted, matchesSearch, compareText, compareNumber, escapeAttr, emptyStateHTML, clearLabel } from '../utils.js'
import { go } from '../router.js'
import { handleCardTap } from '../components/card-detail.js'
import { savedMarketValue } from '../services/market-value.js'
import { cardRowHTML } from '../components/card-row.js'
import { createGrid, createCardList } from '../list.js'

const list = createCardList('cardList', 'detailScrollBody', {
  gridClass: 'collection-card-list', rowHeight: 103,
  build: c => cardRowHTML(c, { title: `${c.Year} ${c.Set || ''}`, sub: `#${c.Number || 'N/A'}` }),
})
const showTiles = createGrid('playerGrid', buildTile, (el, p) => el.classList.toggle('tile-selected', p.id === state.selectedPlayer?.id))

const isGraded = c => !!c['Grading Company'] && c['Grading Company'] !== 'Raw'
// Four counts share a line, so big amounts are shortened: $950, $4,210, $12.4K
const shortMoney = n => '$' + (n < 10_000 ? Math.round(n).toLocaleString() : n.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 }))

export function renderGallery() {
  const owned = new Map(), graded = new Map()
  const add = (map, id) => map.set(id, (map.get(id) || 0) + 1)
  state.ALL_CARDS.filter(isOwned).forEach(c => { add(owned, c.Player); if (isGraded(c)) add(graded, c.Player) })
  const count = p => owned.get(p.id) || 0
  showTiles([...state.ALL_PLAYERS]
    .sort((a, b) => count(b) - count(a) || compareText(a.id, b.id))
    .map(p => ({ item: p, extra: `${count(p)}|${graded.get(p.id) || 0}` })))
}

function buildTile(p, counts) {
  const [owned, graded] = counts.split('|')
  return `<div class="player-tile" data-player-id="${escapeAttr(p.id)}">
    <img class="tile-img" src="${photo(p['Main Image'])}" alt="${escapeAttr(p.Player || p.id)}" decoding="async">
    <button class="tile-edit-btn" data-edit-player="${escapeAttr(p.id)}" aria-label="Edit player">
      <span class="material-symbols-outlined">edit</span>
    </button>
    <div class="tile-text-bar">
      <div class="tile-count" role="img" aria-label="${owned} owned">${owned}</div>
      <div class="tile-title">${p.Player || p.id}</div>
      <div class="tile-subtitle">${graded} graded</div>
    </div>
  </div>`
}

// Tap opens a player; hold, right-click or the pencil edits them
export function initGallery() {
  const grid = document.getElementById('playerGrid')
  const idOf = e => e.target.closest('[data-player-id]')?.dataset.playerId
  const edit = id => window._openPlayerEditMenu?.(id)
  let timer = null
  const cancel = () => { clearTimeout(timer); timer = null }

  grid.addEventListener('click', e => {
    const id = idOf(e)
    if (!id) return
    if (e.target.closest('.tile-edit-btn')) edit(id)
    else openDetail(id)
  })
  grid.addEventListener('contextmenu', e => { const id = idOf(e); if (id) { e.preventDefault(); edit(id) } })
  grid.addEventListener('touchstart', e => {
    const id = idOf(e)
    cancel()
    if (id) timer = setTimeout(() => edit(id), 500)
  }, { passive: true })
  ;['touchend', 'touchmove', 'touchcancel'].forEach(t => grid.addEventListener(t, cancel, { passive: true }))
}

// ── Player detail ───────────────────────────────────────────────────────────
export function openDetail(id) { go({ tab: 'players', player: id }) }

let _shownId = null

/** Called by main.js whenever the route's player changes (null = closed).
 *  `fresh`: opened just now, rather than returned to with Back */
export function showPlayer(player, { fresh = true } = {}) {
  state.setSelectedPlayer(player)
  document.querySelectorAll('.player-tile').forEach(t => t.classList.toggle('tile-selected', t.dataset.playerId === player?.id))
  document.getElementById('playerGrid')?.classList.toggle('has-selection', !!player)
  if (!player) return

  paintPlayerHeader(player)
  const reset = fresh || _shownId !== player.id
  if (reset) {
    state.setCardSearchQuery('')
    document.getElementById('cardSearchInput').value = ''
    document.getElementById('cardSearchClear')?.classList.remove('visible')
    document.getElementById('detailScrollBody').classList.remove('bar-hidden')
  }
  _shownId = player.id
  renderDetail(player, { keepPlace: !reset })
  // The gallery narrows into a sidebar on the widest screens, so the selected
  // tile can land offscreen; bring it back into view
  requestAnimationFrame(_revealSelectedTile)
}

export function paintPlayerHeader(player) {
  const name = player.Player || player.id
  document.getElementById('playerName').innerText = name
  document.getElementById('cardSearchInput').placeholder = `Search ${name} Cards...`
  // No banner yet: the player's picture stands in
  const src = photo(player['Banner_Image'], 'large') || photo(player['Main Image'], 'large')
  const banner = document.getElementById('playerBanner')
  banner.hidden = !src
  if (src && banner.getAttribute('src') !== src) banner.src = src
  document.getElementById('editPlayerBtn').onclick = () => window._openPlayerEditMenu?.(player.id)
}

// Scrolls only the gallery's own list (scrollIntoView could also nudge the
// overflow:hidden page containers around it). Leaves it alone if the tile is
// already fully visible; otherwise centers it. Instant rather than smooth:
// the whole layout changes in this same moment anyway, and a smooth scroll
// would only start once the player's (possibly long) card list had rendered.
function _revealSelectedTile() {
  const body = document.getElementById('galleryScrollBody')
  const tile = document.querySelector('.player-tile.tile-selected')
  if (!body || !tile || !body.clientHeight) return
  const b = body.getBoundingClientRect(), t = tile.getBoundingClientRect()
  if (t.top >= b.top && t.bottom <= b.bottom) return
  const target = body.scrollTop + (t.top - b.top) - (b.height - t.height) / 2
  body.scrollTop = Math.max(0, target)
}

/** `keepPlace`: the cards changed, not what's being shown */
export function renderDetail(player, { keepPlace = false } = {}) {
  if (!player) return
  const allPlayerCards = state.ALL_CARDS.filter(c => c.Player === player.id)
  const ownedCards   = allPlayerCards.filter(c => isOwned(c))

  let cards = [...allPlayerCards].sort((a, b) => {
      const yA = a.Year?.toString() || '', yB = b.Year?.toString() || ''
      if (yA !== yB) return compareText(yA, yB)
      const sA = (a.Set || '').toLowerCase(), sB = (b.Set || '').toLowerCase()
      if (sA !== sB) return compareText(sA, sB)
      return compareNumber(a.Number, b.Number)
    })

  if (state.cardSearchQuery) {
    cards = cards.filter(c => matchesSearch(c, state.cardSearchQuery))
  }
  if (state.showGradedOnly)   cards = cards.filter(isGraded)
  if (state.showWishlistOnly) cards = cards.filter(isWanted)
  if (state.showFavoriteOnly) cards = cards.filter(c => c.Favorite === true || c.Favorite === 'true')
  const flag = v => v === true || v === 'true'
  if (state.detailFilterRC)       cards = cards.filter(c => flag(c.RC))
  if (state.detailFilterAuto)     cards = cards.filter(c => flag(c.Auto))
  if (state.detailFilterMem)      cards = cards.filter(c => flag(c.Mem) || flag(c.Patch))
  if (state.detailFilterNumbered) cards = cards.filter(c => flag(c.Numbered))

  state.setCardSequence(cards.map(c => c.id))

  const groups = new Map()
  cards.forEach(c => {
    const key = c.Year?.toString() || ''
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(c)
  })

  // Under the banner: the cards you have, and the ones you want
  const text = (id, t) => { document.getElementById(id).textContent = t }
  const values = ownedCards.map(savedMarketValue).filter(v => v != null)
  text('playerStatSleevd', ownedCards.length)
  text('playerStatUnsleevd', allPlayerCards.filter(isWanted).length)
  text('playerStatGraded', ownedCards.filter(isGraded).length)
  text('playerStatValue', values.length ? shortMoney(values.reduce((sum, v) => sum + v, 0)) : '–')
  const years = allPlayerCards.map(c => parseInt(c.Year)).filter(Boolean)
  const from = Math.min(...years), to = Math.max(...years)
  text('playerSpan', [player.Sport, years.length && (from === to ? from : `${from}–${to}`)].filter(Boolean).join(' · '))

  if (!cards.length) {
    const hasFilters = state.showGradedOnly || state.showWishlistOnly || state.showFavoriteOnly ||
      state.detailFilterRC || state.detailFilterAuto || state.detailFilterMem || state.detailFilterNumbered
    const hasSearch = !!state.cardSearchQuery
    list.empty(hasFilters || hasSearch
      ? emptyStateHTML({ icon: 'filter_alt_off', title: 'No cards match', body: `None of ${escapeAttr(player.Player || player.id)}'s cards match ${hasFilters && hasSearch ? 'these filters and search' : hasFilters ? 'these filters' : 'this search'}.`, action: { scope: 'detail', label: clearLabel(hasFilters, hasSearch) } })
      : emptyStateHTML({ icon: 'style', title: 'No cards yet', body: 'Add a card for this player with the + button.' }))
    return
  }
  list.show([...groups].map(([year, cards]) => ({
    key: year, cards,
    head: `<div class="year-group-header"><span class="year-group-key">${year}</span><span class="year-count">${cards.filter(isOwned).length} owned</span></div>`,
  })), { reset: !keepPlace })
}

// ── Wire up card row clicks via event delegation ───────────────────────────
export function initCardListDelegation() {
  ;['cardList', 'collectionList', 'gradedList'].forEach(listId => {
    const list = document.getElementById(listId)
    if (!list) return
    list.addEventListener('click', e => {
      // 3-dot menu
      const menuBtn = e.target.closest('[data-menu-card]')
      if (menuBtn) { e.stopPropagation(); window._openRowMenu?.(menuBtn.dataset.menuCard, menuBtn); return }
      // Card tap
      const row = e.target.closest('[data-card-id]')
      if (row) {
        const ctx = listId === 'cardList' ? 'player' : listId === 'collectionList' ? 'collection' : 'graded'
        handleCardTap(row.dataset.cardId, ctx)
      }
    })
  })
}
