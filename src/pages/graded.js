import * as state from '../state.js'
import { photo, isOwned, isSold, matchesSearch, compareText, compareNumber, escapeAttr, imgPh, emptyStateHTML } from '../utils.js'
import { savedMarketValue } from '../services/market-value.js'
import { createCardList } from '../list.js'

const list = createCardList('gradedList', 'gradedScrollBody', {
  // Up to a dozen tiles fit on a line, so blocks are bigger to come out even
  gridClass: 'graded-grid', rowHeight: 320, block: 360, build: buildGradedRow,
})

/** `keepPlace`: the cards changed, not what's being shown */
export function renderGradedView({ keepPlace = false } = {}) {
  if (!state.cardsLoaded) return

  let cards = state.ALL_CARDS.filter(c => {
    const co = c['Grading Company']
    return co && co !== 'Raw' && co !== ''
  })

  if (state.gradedSearchQuery) {
    cards = cards.filter(c => matchesSearch(c, state.gradedSearchQuery, state.ALL_PLAYERS))
  }

  cards.sort((a, b) => {
    const yA = parseInt(a.Year) || 0, yB = parseInt(b.Year) || 0
    if (yA !== yB) return yA - yB
    const setA = (a.Set || '').toLowerCase(), setB = (b.Set || '').toLowerCase()
    if (setA !== setB) return compareText(setA, setB)
    return compareNumber(a.Number, b.Number)
  })

  const counterEl = document.getElementById('gradedCounter')
  if (counterEl) counterEl.innerText = cards.length
  state.setGradedCardSequence(cards.map(c => c.id))

  // Group by player (preserve sort order within each group)
  const playerGroups = new Map()
  cards.forEach(c => {
    const name = state.playerName(c) || '(Unknown Player)'
    if (!playerGroups.has(name)) playerGroups.set(name, [])
    playerGroups.get(name).push(c)
  })

  // Sort player groups: most cards first, then alphabetical
  const sortedGroups = [...playerGroups.entries()].sort((a, b) =>
    b[1].length - a[1].length || compareText(a[0], b[0])
  )

  // Slabs you have, at the top; out of the way while searching
  const summary = document.getElementById('gradedSummary')
  const mine = cards.filter(isOwned), grades = mine.map(c => parseFloat(c.Grade)).filter(g => !isNaN(g))
  summary.hidden = !!state.gradedSearchQuery || !mine.length
  if (!summary.hidden) summary.innerHTML = [
    [mine.length, 'slabs'],
    [grades.length ? (grades.reduce((sum, g) => sum + g, 0) / grades.length).toFixed(1) : '–', 'avg grade'],
    [grades.filter(g => g >= 10).length, 'gem mint 10s'],
  ].map(([n, label]) => `<div><b>${n}</b>${label}</div>`).join('')

  if (sortedGroups.length === 0) {
    list.empty(state.gradedSearchQuery
      ? emptyStateHTML({ icon: 'search_off', title: 'No graded cards match', body: `Nothing matches “${escapeAttr(state.gradedSearchQuery)}”.`, action: { scope: 'graded', label: 'Clear search' } })
      : emptyStateHTML({ icon: 'workspace_premium', title: 'No graded cards yet', body: 'Cards with a PSA, BGS, SGC or CGC grade show up here.' }))
    return
  }

  list.show(sortedGroups.map(([name, cards]) => ({
    key: name, cards,
    head: `<div class="year-group-header"><span class="year-group-key">${name}</span><span class="year-count">${cards.length} card${cards.length !== 1 ? 's' : ''}</span></div>`,
  })), { reset: !keepPlace })
}

function buildGradedRow(c) {
  const co          = c['Grading Company'] || ''
  const gr          = c.Grade || ''
  const owned       = isOwned(c)
  const worth       = savedMarketValue(c)
  const imgSrc      = photo(c.PSAImage || c['App Image'])

  return `<div class="graded-tile ${!owned ? 'not-owned' : ''} ${isSold(c) ? 'is-sold' : ''}" data-card-id="${escapeAttr(c.id)}" data-co="${co}">
    <img class="graded-tile-img" src="${imgSrc}" alt="" decoding="async" ${imgPh(c)}>
    ${isSold(c) ? '<span class="badge-sold graded-tile-sold">SOLD</span>' : ''}
    <div class="graded-tile-bar">
      <div class="graded-tile-grade ${String(gr).length > 4 ? 'long' : ''}"><small>${co}</small>${gr}</div>
      <div class="graded-tile-set">${c.Year || ''} ${c.Set || ''}
        <small>#${c.Number || 'N/A'}${worth != null ? ` · $${Math.round(worth).toLocaleString()}` : ''}</small>
      </div>
    </div>
  </div>`
}
