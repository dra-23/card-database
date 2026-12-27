import * as state from '../state.js'
import { photo, isOwned, isWanted, isSold, soldBadgeHTML, matchesSearch, compareText, compareNumber, escapeAttr, imgPh, emptyStateHTML, clearLabel } from '../utils.js'
import { savedMarketValue } from '../services/market-value.js'
import { createCardList } from '../list.js'

const list = createCardList('collectionList', 'collectionScrollBody', {
  gridClass: 'collection-card-list', rowHeight: 100,
  build: (c, extra) => buildCollectionRow(c, extra.split('|')[0] || null),
})

/** `keepPlace`: the cards changed, not what's being shown */
export function renderCollectionView({ keepPlace = false } = {}) {
  if (!state.cardsLoaded) return

  // 1. Filter
  let cards = state.collShowWishlistOnly
    ? state.ALL_CARDS.filter(isWanted)
    : [...state.ALL_CARDS]

  if (state.collShowGradedOnly) {
    cards = cards.filter(c => c['Grading Company'] && c['Grading Company'] !== 'Raw')
  }
  // Sold cards are hidden unless the Sold chip is on
  cards = state.collShowSoldOnly ? cards.filter(isSold) : cards.filter(c => !isSold(c))
  if (state.collShowFavoriteOnly) cards = cards.filter(c => c.Favorite === true || c.Favorite === 'true')
  if (state.collFilterRC)       cards = cards.filter(c => c.RC       === true || c.RC       === 'true')
  if (state.collFilterAuto)     cards = cards.filter(c => c.Auto     === true || c.Auto     === 'true')
  if (state.collFilterMem)      cards = cards.filter(c => c.Mem      === true || c.Mem      === 'true' || c.Patch === true || c.Patch === 'true')
  if (state.collFilterNumbered) cards = cards.filter(c => c.Numbered === true || c.Numbered === 'true')

  if (state.collPick)           cards = cards.filter(state.collPick.test)

  if (state.collSearchQuery) {
    cards = cards.filter(c => matchesSearch(c, state.collSearchQuery, state.ALL_PLAYERS))
  }

  // 2. Sort — primary key determined by chip, sub-order always: year → set → number
  const sortBy = state.collSortBy || 'year'

  const subSort = (a, b) => {
    const yA = parseInt(a.Year) || 0, yB = parseInt(b.Year) || 0
    if (yA !== yB) return yA - yB
    const setA = (a.Set || '').toLowerCase(), setB = (b.Set || '').toLowerCase()
    if (setA !== setB) return compareText(setA, setB)
    const spA = (a.Sport || '').toLowerCase(), spB = (b.Sport || '').toLowerCase()
    if (spA !== spB) return compareText(spA, spB)
    return compareNumber(a.Number, b.Number)
  }

  // Value / Gain-Loss use market values saved on each card (no API calls);
  // cards without one sort after, in normal year order
  const gainOf = c => {
    const mv = savedMarketValue(c), paid = parseFloat(c.Price)
    return mv != null && paid > 0 ? mv - paid : null
  }
  const paidOf = c => { const p = parseFloat(c.Price); return p > 0 ? p : null }
  const byMetric = metric => (a, b) => {
    const mA = metric(a), mB = metric(b)
    if (mA != null && mB != null && mA !== mB) return mB - mA
    if ((mA == null) !== (mB == null)) return mA == null ? 1 : -1
    return subSort(a, b)
  }

  if (sortBy === 'value') {
    cards.sort(byMetric(savedMarketValue))
  } else if (sortBy === 'gain') {
    cards.sort(byMetric(gainOf))
  } else if (sortBy === 'paid') {
    cards.sort(byMetric(paidOf))
  } else if (sortBy === 'added') {
    cards.sort(byMetric(c => c.Added || null))
  } else if (sortBy === 'sport') {
    cards.sort((a, b) => {
      const sA = (a.Sport || '').toLowerCase(), sB = (b.Sport || '').toLowerCase()
      if (sA !== sB) return compareText(sA, sB)
      return subSort(a, b)
    })
  } else if (sortBy === 'set') {
    cards.sort((a, b) => {
      const setA = (a.Set || '').toLowerCase(), setB = (b.Set || '').toLowerCase()
      if (setA !== setB) return compareText(setA, setB)
      return subSort(a, b)
    })
  } else {
    cards.sort(subSort)
  }

  const counterEl = document.getElementById('collectionOwnedCounter')
  if (counterEl) counterEl.innerText = cards.length

  state.setCollCardSequence(cards.map(c => c.id))

  // 3. Group by sort mode
  const groups = new Map()
  cards.forEach(c => {
    let key
    if (sortBy === 'value') {
      const mv = savedMarketValue(c)
      key = mv == null ? 'No value yet' : (VALUE_BANDS.find(([min]) => mv >= min) || VALUE_BANDS[VALUE_BANDS.length - 1])[1]
    } else if (sortBy === 'gain') {
      const g = gainOf(c)
      key = g == null ? 'No value or purchase price' : g >= 0 ? 'Gaining' : 'Losing'
    } else if (sortBy === 'paid') {
      const p = paidOf(c)
      key = p == null ? 'No purchase price' : (VALUE_BANDS.find(([min]) => p >= min) || VALUE_BANDS[VALUE_BANDS.length - 1])[1]
    } else if (sortBy === 'added') key = addedWhen(c.Added)
    else if (sortBy === 'sport') key = c.Sport || '(Unknown Sport)'
    else if (sortBy === 'set') key = c.Set || '(Unknown Set)'
    else key = c.Year?.toString() || 'Unknown'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(c)
  })

  if (groups.size === 0) {
    const hasFilters = state.collShowWishlistOnly || state.collShowSoldOnly || state.collShowGradedOnly || state.collShowFavoriteOnly ||
      state.collFilterRC || state.collFilterAuto || state.collFilterMem || state.collFilterNumbered || !!state.collPick
    const hasSearch = !!state.collSearchQuery
    list.empty(hasFilters || hasSearch
      ? emptyStateHTML({ icon: 'filter_alt_off', title: 'No cards match', body: `Nothing in your collection matches ${hasFilters && hasSearch ? 'these filters and search' : hasFilters ? 'these filters' : 'this search'}.`, action: { scope: 'collection', label: clearLabel(hasFilters, hasSearch) } })
      : emptyStateHTML({ icon: 'inventory_2', title: 'No cards yet', body: 'Add your first card with the + button.' }))
    return
  }
  // Money sorts keep their high-to-low order and show the amount on each row
  const rowMoney = sortBy === 'value' || sortBy === 'gain' ? 'value' : sortBy === 'paid' ? 'paid' : null
  const heading = (key, n) => `<div class="year-group-header"><span class="year-group-key">${key}</span><span class="year-count">${n} card${n !== 1 ? 's' : ''}</span></div>`

  list.show([...groups].map(([key, cards]) => {
    const group = { key, head: heading(key, cards.length), cards }
    // Sport and Set are split by year inside each group; money sorts keep
    // their high-to-low order instead
    if (sortBy !== 'year' && sortBy !== 'added' && !rowMoney) {
      const years = new Map()
      cards.forEach(c => {
        const year = c.Year?.toString() || 'Unknown'
        if (!years.has(year)) years.set(year, [])
        years.get(year).push(c)
      })
      if (years.size > 1) group.subs = [...years].map(([year, cards]) => ({ key: year, head: `<div class="year-sub-header">${year}</div>`, cards }))
    }
    return group
  }), { reset: !keepPlace, extra: c => `${rowMoney || ''}|${state.playerName(c)}` })
}

// Kept since December 2026; cards from before then have no date
function addedWhen(ms) {
  if (!ms) return 'Added earlier'
  const days = (Date.now() - ms) / 86_400_000
  return days < 7 ? 'Last 7 days' : days < 30 ? 'Last 30 days'
    : new Date(ms).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
}

const VALUE_BANDS = [[1000, '$1,000+'], [250, '$250 – $999'], [100, '$100 – $249'], [25, '$25 – $99'], [-Infinity, 'Under $25']]
const money = n => '$' + n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// Market value (and gain/loss vs. paid) under the row, for the value sorts
function valueLine(c) {
  const mv = savedMarketValue(c)
  if (mv == null) return ''
  const paid = parseFloat(c.Price)
  const gain = paid > 0 ? mv - paid : null
  const g = gain == null ? '' : ` <span class="card-row-gain ${gain >= 0 ? 'up' : 'down'}">${gain >= 0 ? '+' : '−'}${money(Math.abs(gain))}</span>`
  return `<div class="card-row-value">${money(mv)}${g}</div>`
}

// Purchase price under the row (and current value if one's saved), for the
// Price paid sort
function paidLine(c) {
  const paid = parseFloat(c.Price)
  if (!(paid > 0)) return ''
  const mv = savedMarketValue(c)
  return `<div class="card-row-value">Paid ${money(paid)}${mv != null ? ` <span class="card-row-worth">· worth ${money(mv)}</span>` : ''}</div>`
}

// Sale price (and profit vs. paid, when both are known) under a sold row
function soldLine(c) {
  const sold = parseFloat(c.SoldPrice), paid = parseFloat(c.Price)
  if (!(sold >= 0) || isNaN(sold)) return ''
  const profit = paid > 0 ? sold - paid : null
  return `<div class="card-row-value">Sold ${money(sold)}${profit != null ? ` <span class="card-row-worth ${profit >= 0 ? 'market-gain' : 'market-loss'}">· ${profit >= 0 ? '+' : '−'}${money(Math.abs(profit))}</span>` : ''}</div>`
}

function buildCollectionRow(c, rowMoney = null) {
  const owned       = isOwned(c)
  const playerName  = state.playerName(c)
  const co          = c['Grading Company'] || '', gr = c.Grade || ''
  const isRC        = c.RC       === true || c.RC       === 'true'
  const isAuto      = c.Auto     === true || c.Auto     === 'true'
  const isMem       = c.Mem === true || c.Mem === 'true' || c.Patch === true || c.Patch === 'true'
  const isNumbered  = c.Numbered === true || c.Numbered === 'true'
  const gradeBadge    = (co && co !== 'Raw') ? `<span class="badge-grade" data-co="${co}">${co} ${gr}</span>` : ''
  const rcBadge       = isRC       ? `<span class="badge-rc">RC</span>`         : ''
  const autoBadge     = isAuto     ? `<span class="badge-auto">AUTO</span>`     : ''
  const memBadge      = isMem      ? `<span class="badge-mem">MEM</span>`       : ''
  const numberedBadge = isNumbered ? `<span class="badge-numbered">#'d</span>` : ''
  const soldBadge     = soldBadgeHTML(c)
  const hasBadges     = soldBadge || gradeBadge || rcBadge || autoBadge || memBadge || numberedBadge

  return `<div class="card-item ${!owned ? 'not-owned' : ''} ${isSold(c) ? 'is-sold' : ''}" data-card-id="${escapeAttr(c.id)}">
    <img class="card-thumb" src="${photo(c['App Image'])}" alt="" loading="lazy" decoding="async" ${imgPh(c)}>
    <div class="card-info">
      <div class="card-info-row1">${c.Set || ''} #${c.Number || 'N/A'}</div>
      <div class="card-info-row2">${playerName}</div>
      ${hasBadges ? `<div class="card-badge-tray">${soldBadge}${gradeBadge}${rcBadge}${autoBadge}${memBadge}${numberedBadge}</div>` : ''}
      ${isSold(c) ? soldLine(c) : rowMoney === 'value' ? valueLine(c) : rowMoney === 'paid' ? paidLine(c) : ''}
    </div>
    <button class="card-row-menu-btn" data-menu-card="${escapeAttr(c.id)}" aria-label="Card options">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>
    </button>
  </div>`
}
