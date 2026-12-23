import * as state from '../state.js'
import { getCleanImg, isOwned, isWanted, isSold, soldBadgeHTML, matchesSearch, compareText, compareNumber, escapeAttr, imgPh, emptyStateHTML, clearLabel } from '../utils.js'
import { go } from '../router.js'
import { handleCardTap } from '../components/card-detail.js'
import { createGrid, createCardList } from '../list.js'

const list = createCardList('cardList', 'detailScrollBody', {
  gridClass: 'collection-card-list', rowHeight: 100, build: buildCardRow,
})
const showTiles = createGrid('playerGrid', buildTile, (el, p) => el.classList.toggle('tile-selected', p.id === state.selectedPlayer?.id))

export function renderGallery() {
  const owned = new Map()
  state.ALL_CARDS.forEach(c => { if (isOwned(c)) owned.set(c.Player, (owned.get(c.Player) || 0) + 1) })
  const count = p => owned.get(p.id) || 0
  showTiles([...state.ALL_PLAYERS]
    .sort((a, b) => count(b) - count(a) || compareText(a.id, b.id))
    .map(p => ({ item: p, extra: String(count(p)) })))
}

function buildTile(p, owned) {
  return `<div class="player-tile" data-player-id="${escapeAttr(p.id)}">
    <img class="tile-img" src="${getCleanImg(p['Main Image'])}" alt="${escapeAttr(p.Player || p.id)}" decoding="async">
    <button class="tile-edit-btn" data-edit-player="${escapeAttr(p.id)}" aria-label="Edit player">
      <span class="material-symbols-outlined">edit</span>
    </button>
    <div class="tile-text-bar">
      <div class="tile-title">${p.Player || p.id}</div>
      <div class="tile-subtitle">${owned} owned</div>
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
  const banner = getCleanImg(player['Banner_Image']), thumb = getCleanImg(player['Main Image'])
  const set = (id, src) => { const el = document.getElementById(id); if (el.getAttribute('src') !== src) el.src = src }
  set('playerBanner', banner)
  set('playerThumb', thumb)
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
  const gradedCards  = allPlayerCards.filter(c => c['Grading Company'] && c['Grading Company'] !== 'Raw')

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
  if (state.showGradedOnly)   cards = cards.filter(c => c['Grading Company'] && c['Grading Company'] !== 'Raw')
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

  // Counts under the name
  const ps = document.getElementById('detailPillSleevd')
  const pu = document.getElementById('detailPillUnsleevd')
  const pg = document.getElementById('detailPillGraded')
  if (ps) ps.textContent = ownedCards.length
  if (pu) pu.textContent = allPlayerCards.filter(isWanted).length
  if (pg) pg.textContent = gradedCards.length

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
    head: `<div class="year-group-header">${year}<span class="year-count">${cards.filter(isOwned).length} owned</span></div>`,
  })), { reset: !keepPlace })
}

function buildCardRow(c) {
  const owned     = isOwned(c)
  const co        = c['Grading Company'] || '', gr = c.Grade || ''
  const isRC       = c.RC       === true || c.RC       === 'true'
  const isAuto     = c.Auto     === true || c.Auto     === 'true'
  const isMem      = c.Mem === true || c.Mem === 'true' || c.Patch === true || c.Patch === 'true'
  const isNumbered = c.Numbered === true || c.Numbered === 'true'
  const serialNum  = c.SerialNumber || ''
  const gradeBadge    = (co && co !== 'Raw') ? `<span class="badge-grade" data-co="${co}">${co} ${gr}</span>` : ''
  const rcBadge       = isRC       ? `<span class="badge-rc">RC</span>`         : ''
  const autoBadge     = isAuto     ? `<span class="badge-auto">AUTO</span>`     : ''
  const memBadge      = isMem      ? `<span class="badge-mem">MEM</span>`       : ''
  const numberedBadge = isNumbered ? `<span class="badge-numbered">#'d${serialNum ? ` ${serialNum}` : ''}</span>` : ''
  const soldBadge     = soldBadgeHTML(c)
  const hasBadges     = soldBadge || gradeBadge || rcBadge || autoBadge || memBadge || numberedBadge

  return `<div class="card-item ${!owned ? 'not-owned' : ''} ${isSold(c) ? 'is-sold' : ''}" data-card-id="${escapeAttr(c.id)}">
    <img class="card-thumb" src="${getCleanImg(c['App Image'])}" alt="" loading="lazy" decoding="async" ${imgPh(c)}>
    <div class="card-info">
      <div class="card-info-row1">${c.Year} ${c.Set || ''}</div>
      <div class="card-info-row2">#${c.Number || 'N/A'}</div>
      ${hasBadges ? `<div class="card-badge-tray">${soldBadge}${gradeBadge}${rcBadge}${autoBadge}${memBadge}${numberedBadge}</div>` : ''}
    </div>
    <button class="card-row-menu-btn" data-menu-card="${escapeAttr(c.id)}" aria-label="Card options">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>
    </button>
  </div>`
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
