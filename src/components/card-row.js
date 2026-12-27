import { photo, isOwned, isSold, soldBadgeHTML, escapeAttr, imgPh } from '../utils.js'
import { savedMarketValue } from '../services/market-value.js'

const flag = v => v === true || v === 'true'
// Cents only matter on small amounts
const money = n => '$' + n.toLocaleString(undefined, n % 1 && n < 100 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })
const change = n => `<small class="${n >= 0 ? 'up' : 'down'}">${n >= 0 ? '+' : '−'}${money(Math.abs(n))}</small>`

// On the right of a row: what the card is worth and the gain on it. A sold card
// shows its sale; `paid` (the Price paid sort) puts the purchase price first.
function rowMoney(c, paid) {
  const cost = parseFloat(c.Price), sale = parseFloat(c.SoldPrice), worth = savedMarketValue(c)
  const box = (n, small) => `<div class="card-row-money">${money(n)}${small}</div>`
  if (isSold(c)) return sale >= 0 ? box(sale, cost > 0 ? change(sale - cost) : '') : ''
  if (paid) return cost > 0 ? box(cost, worth != null ? `<small>worth ${money(worth)}</small>` : '') : ''
  return worth != null ? box(worth, cost > 0 ? change(worth - cost) : '') : ''
}

/** One card in Collection or on a player's page. A long title is cut short; `number` after it never is */
export function cardRowHTML(c, { title, number = '', sub, paid = false }) {
  const co = c['Grading Company']
  const badges = soldBadgeHTML(c)
    + (co && co !== 'Raw' ? `<span class="badge-grade" data-co="${co}">${co} ${c.Grade || ''}</span>` : '')
    + (flag(c.RC) ? '<span class="badge-rc">RC</span>' : '')
    + (flag(c.Auto) ? '<span class="badge-auto">AUTO</span>' : '')
    + (flag(c.Mem) || flag(c.Patch) ? '<span class="badge-mem">MEM</span>' : '')
    + (flag(c.Numbered) ? `<span class="badge-numbered">#'d${c.SerialNumber ? ` ${c.SerialNumber}` : ''}</span>` : '')

  return `<div class="card-item ${!isOwned(c) ? 'not-owned' : ''} ${isSold(c) ? 'is-sold' : ''}" data-card-id="${escapeAttr(c.id)}">
    <img class="card-thumb" src="${photo(c['App Image'])}" alt="" loading="lazy" decoding="async" ${imgPh(c)}>
    <div class="card-info">
      <div class="card-info-row1"><span>${title}</span>${number ? `<span>${number}</span>` : ''}${flag(c.Favorite) ? '<svg class="card-row-star" viewBox="0 0 24 24" role="img" aria-label="Favorite"><path d="M12 17.3 18.2 21l-1.7-7L22 9.2l-7.2-.6L12 2 9.2 8.6 2 9.2 7.5 14l-1.7 7z"/></svg>' : ''}</div>
      <div class="card-info-row2">${sub}</div>
      ${badges ? `<div class="card-badge-tray">${badges}</div>` : ''}
    </div>
    ${rowMoney(c, paid)}
    <button class="card-row-menu-btn" data-menu-card="${escapeAttr(c.id)}" aria-label="Card options">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>
    </button>
  </div>`
}
