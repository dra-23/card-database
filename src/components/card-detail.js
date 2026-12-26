import { db, doc, setDoc } from '../firebase.js'
import * as state from '../state.js'
import { photo, shownPhoto, tcdbSearch, getCleanImg, isOwned, isSold, escapeAttr, vibrate, imgPh, registryUrl as certUrl, labelTierName, popAge } from '../utils.js'
import { markCardSold, unmarkCardSold } from './sold-prompt.js'
import { promptPrice } from './price-prompt.js'
import { promptNotes } from './notes-prompt.js'
import { go } from '../router.js'
import { shrink } from '../photos.js'
import { photoFile } from '../services/clean-photo.js'
import { openCardForm } from './card-form.js'
import { priceCard, savedMarketValue, findCardsightMatch, needsAutoPrice, lastChecked, isBudgetError } from '../services/market-value.js'
import { openCardsightLink } from './cardsight-link.js'

// ── Icons (inline, currentColor so they theme for free) ───────────────────
const ICON_KEBAB    = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="5" r="1.8" fill="currentColor"></circle><circle cx="12" cy="12" r="1.8" fill="currentColor"></circle><circle cx="12" cy="19" r="1.8" fill="currentColor"></circle></svg>`
const ICON_ZOOM      = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"></circle><line x1="20" y1="20" x2="15.3" y2="15.3"></line></svg>`
const ICON_CHECK     = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"></path></svg>`
const ICON_STAR      = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3.5l2.6 5.6 6.1.6-4.6 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6-4.6-4.1 6.1-.6z"></path></svg>`
const ICON_SHARE     = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="12" r="2.1"></circle><circle cx="17" cy="6" r="2.1"></circle><circle cx="17" cy="18" r="2.1"></circle><line x1="8" y1="10.8" x2="15" y2="7.2"></line><line x1="8" y1="13.2" x2="15" y2="16.8"></line></svg>`
const ICON_PENCIL    = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"></path></svg>`
const ICON_ARROW     = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17L17 7"></path><path d="M8 7h9v9"></path></svg>`
const ICON_REFRESH   = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 10-2.3 5.7"></path><path d="M20 5v6h-6"></path></svg>`
const ICON_LINK      = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7"></path><path d="M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7"></path></svg>`
const ICON_CALENDAR  = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"></rect><line x1="3" y1="10" x2="21" y2="10"></line><line x1="8" y1="3" x2="8" y2="7"></line><line x1="16" y1="3" x2="16" y2="7"></line></svg>`
const ICON_LAYERS    = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3l9 5-9 5-9-5z"></path><path d="M3 13l9 5 9-5"></path></svg>`
const ICON_HASH      = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><line x1="9" y1="4" x2="7" y2="20"></line><line x1="17" y1="4" x2="15" y2="20"></line><line x1="4" y1="9" x2="20" y2="9"></line><line x1="4" y1="15" x2="20" y2="15"></line></svg>`
const ICON_BOX       = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M21 8l-9-5-9 5 9 5 9-5z"></path><path d="M3 8v8l9 5 9-5V8"></path><line x1="12" y1="13" x2="12" y2="21"></line></svg>`
const ICON_SPORT     = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="9"></circle><path d="M6 5.5c2 2 3 4.5 3 6.5s-1 4.5-3 6.5"></path><path d="M18 5.5c-2 2-3 4.5-3 6.5s1 4.5 3 6.5"></path></svg>`
const ICON_TEAM      = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"></path></svg>`
const ICON_CHEVRON   = `<svg class="cd2-mv-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"></path></svg>`
const ICON_TAG       = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.6 12.6L12.4 20.8a2 2 0 01-2.8 0L3 14.2V4h10.2l7.4 7.4a2 2 0 010 2.8z"></path><circle cx="7.5" cy="7.5" r="1.2" fill="currentColor" stroke="none"></circle></svg>`

// $12,478.77
const fmtMoney = n => '$' + Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
// 6,139% / 48.2% / 3.5%
const fmtPct = n => Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 1 }) + '%'

function isFavorite(card) {
  return card.Favorite === true || card.Favorite === 'true'
}

function _showToast(msg) {
  const el = document.createElement('div')
  el.className = 'cd2-toast'
  el.textContent = msg
  document.body.appendChild(el)
  requestAnimationFrame(() => el.classList.add('show'))
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 250) }, 1600)
}

// The card's picture as a JPEG: chat apps turn a WebP into a sticker. Kept, so
// that a second tap can share it at once.
let _shot = { url: null, file: null }
async function _sharePicture(card, name) {
  const url = getCleanImg(card[shownPhoto(card)])
  if (!url || !navigator.canShare) return null
  if (_shot.url !== url) {
    const img = await shrink(await photoFile(photo(url, 'large')), 1600, { jpeg: true })
    const file = new File([img], `${name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'card'}.jpg`, { type: 'image/jpeg' })
    if (img.type !== 'image/jpeg' || !navigator.canShare({ files: [file] })) return null
    _shot = { url, file }
  }
  return _shot.file
}

async function _handleShare(card, playerName) {
  const parts = [card.Year, card.Set, card.Number ? `#${card.Number}` : ''].filter(Boolean)
  const text  = [playerName, parts.join(' ')].filter(Boolean).join(' — ')
  const url   = card['Card Information'] || ''
  try {
    if (navigator.share) {
      const words = { title: playerName || 'Card', text, ...(url ? { url } : {}) }
      // A share has to follow its tap within a few seconds: don't wait longer
      const file = await Promise.race([_sharePicture(card, text), new Promise(r => setTimeout(r, 3000))]).catch(() => null)
      try {
        await navigator.share(file ? { ...words, files: [file] } : words)
      } catch (e) {
        if (e?.name !== 'NotAllowedError') throw e
        _showToast('Ready. Tap Share again')
      }
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(url ? `${text}\n${url}` : text)
      _showToast('Copied to clipboard')
    }
  } catch (e) {
    if (e?.name !== 'AbortError') console.error('[share]', e)
  }
}

// ── Card detail HTML ───────────────────────────────────────────────────────
export function buildCardDetailHTML(card, ctx) {
  const player      = state.ALL_PLAYERS.find(p => p.id === card.Player)
  const playerName  = player ? (player.Player || player.id) : (card.Player || '')
  const co          = card['Grading Company'] || ''
  const gr          = card.Grade || ''
  const gradeStr    = (co && co !== 'Raw') ? `${co} ${gr}` : ''
  const owned       = isOwned(card)
  const url         = card['Card Information'] || ''
  const parallel    = card.Parallel || ''
  const serial      = card.SerialNumber || card.Serial || card['Serial Number'] || ''
  const notes       = card.Notes || ''
  const isRC        = card.RC       === true || card.RC       === 'true'
  const isAuto      = card.Auto     === true || card.Auto     === 'true'
  const isMem       = card.Mem === true || card.Mem === 'true' || card.Patch === true || card.Patch === 'true'
  const isNumbered  = card.Numbered === true || card.Numbered === 'true'
  const ebayQ       = encodeURIComponent([card.Year, card.Set, playerName, card.Number ? `#${card.Number}` : '', parallel].filter(Boolean).join(' ').trim())
  const ebayUrl     = `https://www.ebay.com/sch/i.html?_nkw=${ebayQ}&LH_Sold=1&LH_Complete=1`
  // Card Information field IS the TCDB link; without one, a search for it
  const tcdbUrl     = url || tcdbSearch(card, playerName)

  const stats = [
    ['Year',         card.Year,                          ICON_CALENDAR],
    ['Set',          card.Set,                            ICON_LAYERS],
    ['Card Number',  card.Number ? `#${card.Number}` : null, ICON_HASH],
    ['Manufacturer', card.Manufacturer,                   ICON_BOX],
    ['Sport',        card.Sport,                          ICON_SPORT],
    ['Team',         card.Team,                           ICON_TEAM],
    ...(parallel ? [['Parallel', parallel, ICON_TAG]] : []),
    ...(serial   ? [['Serial',   serial,   ICON_TAG]] : []),
  ]

  const isGraded    = co && co !== 'Raw'
  const hasPSA      = isGraded && !!card.PSACert
  const hasPSAImages = !!(card.PSAImage || card.PSAImageBack)
  const registryUrl = hasPSA ? certUrl(co, card.PSACert) : ''
  // From a slab scan: Beckett label tier, autograph grade, qualifier
  const slabRows = [
    labelTierName(card.LabelTier) && ['Label', escapeAttr(labelTierName(card.LabelTier))],
    card.AutoGrade && ['Auto Grade', escapeAttr(card.AutoGrade)],
    card.GradeQualifier && ['Qualifier', escapeAttr(card.GradeQualifier)],
  ].filter(Boolean).map(([l, v]) => `<div class="cd2-row"><span class="cd2-row-lbl">${l}</span><span class="cd2-row-val">${v}</span></div>`).join('')
  // Subgrades as four small boxes
  const sg = card.Subgrades
  const subgradeGrid = sg ? `
          <div class="cd2-subgrades" aria-label="Subgrades">
            ${[['Centering', sg.centering], ['Corners', sg.corners], ['Edges', sg.edges], ['Surface', sg.surface]].map(([l, v]) =>
              `<div class="cd2-subgrade"><span class="cd2-subgrade-val">${escapeAttr(v || '—')}</span><span class="cd2-subgrade-lbl">${l}</span></div>`).join('')}
          </div>` : ''
  // Pop as one line: "41 at 9.5 · 6 higher" with its age underneath
  const gradeNum = String(card.Grade || '').match(/\d+(\.\d+)?/)?.[0]
  const popLine = card.PSAPop != null ? `
          <div class="cd2-row cd2-pop-row">
            <span class="cd2-row-lbl">Population</span>
            <span class="cd2-pop">
              <span class="cd2-pop-main"><b>${Number(card.PSAPop).toLocaleString()}</b>${gradeNum ? ` at ${escapeAttr(gradeNum)}` : ''}${card.PSAPopHigher != null ? ` · <b>${Number(card.PSAPopHigher).toLocaleString()}</b> higher` : ''}</span>
              ${card.PSAPopAt ? `<span class="cd2-row-age">Updated ${popAge(card.PSAPopAt)}</span>` : ''}
            </span>
          </div>` : `
          <button type="button" class="cd2-mv-action" data-psa-edit="${escapeAttr(card.id)}">${ICON_LAYERS}<span>Get pop report</span>${ICON_CHEVRON}</button>`

  const psaSection = isGraded ? `
    <div class="cd2-section">
      <div class="cd2-section-label-row">
        <span class="cd2-section-label">Grading · ${co}</span>
        <button class="cd2-edit-icon-btn" data-psa-edit="${escapeAttr(card.id)}" aria-label="Edit grading info">${ICON_PENCIL}</button>
      </div>
      <div class="cd2-card cd2-grade-card" data-co="${co}">
        ${hasPSA ? `
        <div class="cd2-card-rows">
          <div class="cd2-row"><span class="cd2-row-lbl">Cert #</span><span class="cd2-row-val">${escapeAttr(card.PSACert)}</span></div>
          ${card.PSAGrade ? `<div class="cd2-row"><span class="cd2-row-lbl">Grade</span><span class="cd2-grade-pill" data-co="${co}">${card.PSAGrade}</span></div>` : ''}
          ${card.PSAPop != null ? popLine : ''}
          ${slabRows}
        </div>
        ${subgradeGrid}
        ${card.PSAPop == null ? `<div class="cd2-mv-actions-list">${popLine}</div>` : ''}
        ${registryUrl ? `<a href="${registryUrl}" target="_blank" rel="noopener" class="cd2-card-action cd2-btn-registry" data-co="${co}">View cert on ${co} ${ICON_ARROW}</a>` : ''}` : `
        ${subgradeGrid}
        <div class="cd2-mv-actions-list cd2-mv-actions-solo">
          <button type="button" class="cd2-mv-action" data-psa-edit="${escapeAttr(card.id)}">${ICON_PENCIL}<span>Add cert &amp; pop</span><span class="cd2-mv-action-hint">or scan the slab</span>${ICON_CHEVRON}</button>
        </div>`}
      </div>
    </div>` : ''

  const sameSetCards = (card.Year && card.Set)
    ? state.ALL_CARDS
        .filter(c => c.id !== card.id && c.Year === card.Year && c.Set === card.Set && c.Sport === card.Sport)
        .sort((a, b) => String(a.Number ?? '').localeCompare(String(b.Number ?? ''), undefined, { numeric: true }))
    : []

  const setPreviewSection = sameSetCards.length > 0 ? `
    <div class="set-preview-section">
      <div class="set-preview-title">More from ${card.Year} ${card.Set}</div>
      ${sameSetCards.map(c => {
        const p = state.ALL_PLAYERS.find(pl => pl.id === c.Player)
        const pName = p ? (p.Player || p.id) : (c.Player || '')
        const co2 = c['Grading Company'] || '', gr2 = c.Grade || ''
        const cRC  = c.RC   === true || c.RC   === 'true'
        const cAut = c.Auto === true || c.Auto === 'true'
        const cMem = c.Mem  === true || c.Mem  === 'true' || c.Patch === true || c.Patch === 'true'
        const cNum = c.Numbered === true || c.Numbered === 'true'
        const cb1 = (co2 && co2 !== 'Raw') ? `<span class="badge-grade" data-co="${co2}">${co2} ${gr2}</span>` : ''
        const cb2 = cRC  ? `<span class="badge-rc">RC</span>`         : ''
        const cb3 = cAut ? `<span class="badge-auto">AUTO</span>`     : ''
        const cb4 = cMem ? `<span class="badge-mem">MEM</span>`       : ''
        const cb5 = cNum ? `<span class="badge-numbered">#'d</span>`  : ''
        const cBadges = cb1 + cb2 + cb3 + cb4 + cb5
        return `<div class="card-item ${isOwned(c) ? '' : 'not-owned'} set-preview-row" data-set-card-id="${escapeAttr(c.id)}">
          <img class="card-thumb" src="${photo(c['App Image'])}" alt="" loading="lazy" ${imgPh(c)}>
          <div class="card-info">
            <div class="card-info-row1">${c.Set || ''} #${c.Number || 'N/A'}</div>
            <div class="card-info-row2">${pName}</div>
            ${cBadges ? `<div class="card-badge-tray">${cBadges}</div>` : ''}
          </div>
        </div>`
      }).join('')}
    </div>` : ''

  const pricePaid   = card.Price ? `$${parseFloat(card.Price).toFixed(2)}` : '—'
  const fav         = isFavorite(card)
  const yearSetNum  = [card.Year, card.Set].filter(Boolean).join(' ') + (card.Number ? ` #${card.Number}` : '')

  // Ambient glow: a blurred copy of the card image, so it takes the card's colors
  const glowImg = hasPSAImages ? photo(card.PSAImage || card.PSAImageBack) : photo(card['App Image'])

  const heroSection = hasPSAImages ? `
    <div class="cd2-hero-imgs">
      ${card.PSAImage     ? `<div class="cd2-hero-img-wrap cd2-hero-img-wrap-half"><img class="cd2-hero-img cd2-psa-main-img" src="${photo(card.PSAImage, 'large')}" alt="front"></div>` : ''}
      ${card.PSAImageBack ? `<div class="cd2-hero-img-wrap cd2-hero-img-wrap-half"><img class="cd2-hero-img cd2-psa-main-img" src="${photo(card.PSAImageBack, 'large')}" alt="back"></div>` : ''}
    </div>` : `
    <div class="cd2-hero-img-wrap">
      <img class="cd2-hero-img cd2-single-img" src="${photo(card['App Image'], 'large')}" alt="${escapeAttr(card.Set)}" ${imgPh(card)}>
      <button type="button" class="cd2-zoom-btn" data-zoom-single aria-label="Zoom card image">${ICON_ZOOM}</button>
    </div>`

  // Market value: headline value, then what was paid and the gain, then
  // actions as rows. The value, change and notes are painted in by
  // _paintMarketValue / _paintAge once it's known.
  const paidNum0 = parseFloat(card.Price)
  const linked = !!card.CardsightId
  const marketSection = `
    <div class="cd2-section">
      <div class="cd2-section-label-row">
        <span class="cd2-section-label">Market Value</span>
        ${linked ? `<button type="button" class="cd2-edit-icon-btn cd2-mv-refresh" data-mv-refresh aria-label="Refresh market value" title="Refresh value">${ICON_REFRESH}</button>` : ''}
      </div>
      <div class="cd2-card cd2-mv-card">
        <div class="cd2-mv-hero">
          <span class="cd2-mv-cap">Estimated value</span>
          <div class="cd2-mv-figure">
            <span class="cd2-mv-value ${linked ? '' : 'cd2-mv-muted'}" data-mv-value>${linked ? '—' : 'Not checked yet'}</span>
            <span class="cd2-mv-pill" data-mv-pill hidden></span>
          </div>
          <div class="cd2-mv-meta"><span data-mv-note></span><span data-mv-age></span></div>
        </div>
        <div class="cd2-card-rows cd2-mv-rows">
          <div class="cd2-row"><span class="cd2-row-lbl">Paid</span><span class="cd2-row-val">${paidNum0 > 0 ? fmtMoney(paidNum0) : '—'}</span></div>
          <div class="cd2-row" data-mv-change-row hidden><span class="cd2-row-lbl">Gain / Loss</span><span class="cd2-row-val" data-mv-change></span></div>
        </div>
        <div class="cd2-mv-actions-list">
          ${linked
            ? `<button type="button" class="cd2-mv-action" data-mv-link>${ICON_LINK}<span>Cardsight match</span><span class="cd2-mv-action-hint">Change</span>${ICON_CHEVRON}</button>`
            : `<button type="button" class="cd2-mv-action cd2-mv-action-primary" data-mv-check>${ICON_REFRESH}<span>Check current value</span>${ICON_CHEVRON}</button>
               <button type="button" class="cd2-mv-action" data-mv-link>${ICON_LINK}<span>Match on Cardsight manually</span>${ICON_CHEVRON}</button>`}
          ${owned ? `<button type="button" class="cd2-mv-action" data-sold-mark>${ICON_TAG}<span>Mark as sold</span>${ICON_CHEVRON}</button>` : ''}
        </div>
      </div>
    </div>`

  const sold = isSold(card)
  const soldPrice = parseFloat(card.SoldPrice)
  const paidNum   = parseFloat(card.Price)
  const profit    = sold && !isNaN(soldPrice) && paidNum > 0 ? soldPrice - paidNum : null
  const soldDate  = card.SoldDate ? new Date(`${card.SoldDate}T00:00:00`) : null
  const soldDateOk  = soldDate && !isNaN(soldDate)
  const soldDateStr = soldDateOk ? soldDate.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—'
  const soldSection = sold ? `
    <div class="cd2-section">
      <span class="cd2-section-label">Sale</span>
      <div class="cd2-card cd2-mv-card">
        <div class="cd2-mv-hero">
          <span class="cd2-mv-cap">Sold for</span>
          <div class="cd2-mv-figure">
            <span class="cd2-mv-value ${isNaN(soldPrice) ? 'cd2-mv-muted' : ''}">${isNaN(soldPrice) ? 'Price not recorded' : fmtMoney(soldPrice)}</span>
            ${profit != null && paidNum > 0 ? `<span class="cd2-mv-pill ${profit >= 0 ? 'st-up' : 'st-down'}">${profit >= 0 ? '▲' : '▼'} ${fmtPct((profit / paidNum) * 100)}</span>` : ''}
          </div>
        </div>
        <div class="cd2-card-rows cd2-mv-rows">
          <div class="cd2-row"><span class="cd2-row-lbl">Date sold</span><span class="cd2-row-val">${soldDateStr}</span></div>
          <div class="cd2-row"><span class="cd2-row-lbl">Paid</span><span class="cd2-row-val">${paidNum > 0 ? fmtMoney(paidNum) : '—'}</span></div>
          ${profit != null ? `<div class="cd2-row"><span class="cd2-row-lbl">Profit / Loss</span><span class="cd2-row-val ${profit >= 0 ? 'market-gain' : 'market-loss'}">${profit >= 0 ? '+' : '−'}${fmtMoney(profit)}</span></div>` : ''}
        </div>
        <div class="cd2-mv-actions-list">
          <button type="button" class="cd2-mv-action" data-sold-edit>${ICON_PENCIL}<span>Edit sale</span>${ICON_CHEVRON}</button>
          <button type="button" class="cd2-mv-action" data-sold-undo>${ICON_REFRESH}<span>Undo sale</span><span class="cd2-mv-action-hint">back to sleevd</span>${ICON_CHEVRON}</button>
        </div>
      </div>
    </div>` : ''

  const notesSection = notes ? `
    <div class="cd2-section">
      <span class="cd2-section-label">Notes</span>
      <button type="button" class="cd2-notes-btn cd2-notes-filled" data-notes-btn="${escapeAttr(card.id)}">
        <span class="cd2-notes-text">${notes}</span>
        ${ICON_PENCIL}
      </button>
    </div>` : `
    <div class="cd2-section">
      <span class="cd2-section-label">Notes</span>
      <button type="button" class="cd2-notes-btn cd2-notes-empty" data-notes-btn="${escapeAttr(card.id)}">
        <span class="cd2-notes-ph">Add a note</span>
        ${ICON_PENCIL}
      </button>
    </div>`

  const miniThumb = hasPSAImages ? photo(card.PSAImage || card.PSAImageBack) : photo(card['App Image'])
  return `
    <div class="cd2-mini-wrap" aria-hidden="true">
      <div class="cd2-mini">
        ${miniThumb ? `<img class="cd2-mini-thumb" src="${escapeAttr(miniThumb)}" alt="">` : ''}
        <div class="cd2-mini-text">
          <span class="cd2-mini-name">${playerName}</span>
          <span class="cd2-mini-sub">${yearSetNum}</span>
        </div>
        ${gradeStr ? `<span class="badge-grade" data-co="${co}">${gradeStr}</span>` : ''}
      </div>
    </div>
    <div class="cd2-hero">
      ${glowImg ? `<div class="cd2-hero-glow" style="--glow:url('${escapeAttr(glowImg.replace(/'/g, '%27'))}')" aria-hidden="true"></div>` : ''}
      ${heroSection}
    </div>

    <div class="cd2-title-block">
      <h1 class="cd2-player-name">${playerName}</h1>
      <p class="cd2-subtitle">${yearSetNum}</p>
      ${sold ? `<div class="cd2-sold-banner">${ICON_TAG}<span>Sold${soldDateOk ? ` · ${soldDateStr}` : ''}</span></div>` : ''}
      ${(gradeStr || isRC || isAuto || isMem || isNumbered) ? `<div class="cd2-badge-row">
        ${gradeStr   ? `<span class="badge-grade" data-co="${co}">${gradeStr}</span>`   : ''}
        ${isRC       ? `<span class="badge-rc">RC</span>`               : ''}
        ${isAuto     ? `<span class="badge-auto">AUTO</span>`           : ''}
        ${isMem      ? `<span class="badge-mem">MEM</span>`             : ''}
        ${isNumbered ? `<span class="badge-numbered">#'d</span>`        : ''}
      </div>` : ''}
    </div>

    <div class="cd2-quick-actions">
      <div class="cd2-qa-item">
        <button type="button" class="cd2-qa-btn cd2-qa-sleeve ${owned ? 'active' : ''}" data-card-toggle="${escapeAttr(card.id)}" aria-pressed="${owned}" aria-label="Sleevd">${ICON_CHECK}</button>
        <span class="cd2-qa-label">Sleevd</span>
      </div>
      <div class="cd2-qa-item">
        <button type="button" class="cd2-qa-btn cd2-qa-fav ${fav ? 'active' : ''}" data-fav-toggle="${escapeAttr(card.id)}" aria-pressed="${fav}" aria-label="Favorite">${ICON_STAR}</button>
        <span class="cd2-qa-label">Favorite</span>
      </div>
      <div class="cd2-qa-item">
        <button type="button" class="cd2-qa-btn cd2-qa-share" data-share-btn aria-label="Share card">${ICON_SHARE}</button>
        <span class="cd2-qa-label">Share</span>
      </div>
      <div class="cd2-qa-item">
        <button type="button" class="cd2-qa-btn cd2-qa-more" data-card-menu="${escapeAttr(card.id)}" aria-label="Card options">${ICON_KEBAB}</button>
        <span class="cd2-qa-label">Manage</span>
      </div>
    </div>

    <div class="cd2-section">
      <div class="cd2-section-label-row">
        <span class="cd2-section-label">Card Details</span>
        <button class="cd2-edit-icon-btn" data-card-edit="${escapeAttr(card.id)}" aria-label="Edit card details">${ICON_PENCIL}</button>
      </div>
      <div class="cd2-card">
        <div class="cd2-card-rows">
          ${stats.filter(([, val]) => val).map(([lbl, val, icon]) => `
            <div class="cd2-row">
              <span class="cd2-row-lbl">${icon}<span>${lbl}</span></span>
              <span class="cd2-row-val">${val}</span>
            </div>`).join('')}
        </div>
        <div class="cd2-card-action-row">
          <a href="${ebayUrl}" target="_blank" rel="noopener" class="cd2-card-action cd2-btn-ebay">eBay Sold ${ICON_ARROW}</a>
          ${tcdbUrl ? `<a href="${tcdbUrl}" target="_blank" rel="noopener" class="cd2-card-action cd2-btn-tcdb">${url ? 'TCDB' : 'Find on TCDB'} ${ICON_ARROW}</a>` : ''}
        </div>
      </div>
    </div>

    ${soldSection}
    ${psaSection}
    ${marketSection}
    ${notesSection}

    ${setPreviewSection}
  `
}

// ── Market value async loader ──────────────────────────────────────────────
const _mvGen = new WeakMap()

async function _loadMarketValue(panelEl, card, { force = false } = {}) {
  if (!card.CardsightId) return
  const gen = (_mvGen.get(panelEl) || 0) + 1
  _mvGen.set(panelEl, gen)
  const alive = () => _mvGen.get(panelEl) === gen

  const valEl = panelEl.querySelector('[data-mv-value]')
  if (valEl) { valEl.textContent = 'Fetching…'; valEl.classList.add('cd2-mv-muted') }
  panelEl.querySelector('[data-mv-pill]')?.setAttribute('hidden', '')
  const refreshBtn = panelEl.querySelector('[data-mv-refresh]')
  refreshBtn?.classList.add('spinning')
  _paintAge(panelEl, '')

  try {
    const { mv, fields, parallel, error } = await priceCard(card, { force })
    // Keep a copy on the card so the Profile page can total it, and so
    // opening the card again doesn't spend another Cardsight call
    if (fields) setDoc(doc(db, 'Cards', card.id), fields, { merge: true }).catch(e => console.error('[saveMarketValue]', e))
    if (!alive()) return

    if (isBudgetError(error)) {
      // Keep showing whatever was saved before
      _showSavedMarketValue(panelEl, card)
      _paintAge(panelEl, 'Monthly Cardsight limit reached')
      return
    }
    if (error) { _paintMarketValue(panelEl, card, null, 'N/A'); return }
    if (!mv) { _paintMarketValue(panelEl, card, null, 'No data'); _paintAge(panelEl, 'Checked just now'); return }

    const lastDate = mv.lastDate ? new Date(mv.lastDate).toLocaleDateString() : null
    _paintMarketValue(panelEl, card, mv.value, null, [
      `Avg of ${mv.sales} sale${mv.sales !== 1 ? 's' : ''}`,
      parallel && `${parallel} parallel`,
      mv.source === 'title-search' && 'matched by listing title',
      lastDate && `Last: ${lastDate}`,
    ].filter(Boolean).join(' · '))
    _paintAge(panelEl, 'Updated just now')
  } catch {
    if (!alive()) return
    _paintMarketValue(panelEl, card, null, 'N/A')
  } finally {
    if (alive()) refreshBtn?.classList.remove('spinning')
  }
}

function _timeAgo(ms) {
  const s = (Date.now() - ms) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  const d = Math.floor(s / 86400)
  return d === 1 ? 'yesterday' : `${d}d ago`
}

function _paintAge(panelEl, text) {
  const el = panelEl.querySelector('[data-mv-age]')
  if (el) el.textContent = text
}

// Value (or a muted label like "No data"), the % change pill, the gain/loss
// row and a note on where the value came from
function _paintMarketValue(panelEl, card, value, label, note = '') {
  const valEl     = panelEl.querySelector('[data-mv-value]')
  const pillEl    = panelEl.querySelector('[data-mv-pill]')
  const changeRow = panelEl.querySelector('[data-mv-change-row]')
  const changeEl  = panelEl.querySelector('[data-mv-change]')
  const noteEl    = panelEl.querySelector('[data-mv-note]')
  if (!valEl) return
  if (noteEl) noteEl.textContent = note
  if (changeRow) changeRow.hidden = true
  if (pillEl) pillEl.hidden = true
  if (value == null) { valEl.textContent = label; valEl.classList.add('cd2-mv-muted'); return }

  valEl.textContent = fmtMoney(value)
  valEl.classList.remove('cd2-mv-muted')
  const paid = parseFloat(card.Price)
  if (paid > 0) {
    const diff = value - paid
    const up   = diff >= 0
    const sign = up ? '+' : '−'
    if (changeEl && changeRow) {
      changeEl.textContent = `${sign}${fmtMoney(diff)}`
      changeEl.className = `cd2-row-val ${up ? 'market-gain' : 'market-loss'}`
      changeRow.hidden = false
    }
    if (pillEl) {
      pillEl.textContent = `${up ? '▲' : '▼'} ${fmtPct((diff / paid) * 100)}`
      pillEl.className = `cd2-mv-pill ${up ? 'st-up' : 'st-down'}`
      pillEl.hidden = false
    }
  }
}

// What's already saved on the card — no Cardsight call
function _showSavedMarketValue(panelEl, card) {
  if (!card.CardsightId) return
  const saved = savedMarketValue(card)
  const checked = lastChecked(card)
  if (saved != null) {
    _paintMarketValue(panelEl, card, saved, null)
    _paintAge(panelEl, `Updated ${_timeAgo(card.MarketValueAt || checked)}`)
  } else if (checked) {
    _paintMarketValue(panelEl, card, null, 'No data')
    _paintAge(panelEl, `Checked ${_timeAgo(checked)}`)
  } else {
    _paintMarketValue(panelEl, card, null, 'Not checked yet')
  }
}

// ── Find a CardsightId via text search, then load pricing ─────────────────
export async function findAndLoadMarketValue(cardId, panelEl) {
  const c = state.ALL_CARDS.find(x => x.id === cardId)
  if (!c) return
  const player     = state.ALL_PLAYERS.find(p => p.id === c.Player)
  const playerName = player ? (player.Player || player.id) : (c.Player || '')
  const valEl = panelEl?.querySelector('[data-mv-value]')
  if (valEl) { valEl.textContent = 'Searching…'; valEl.classList.add('cd2-mv-muted') }

  try {
    const cardsightId = await findCardsightMatch(c, playerName)
    if (!cardsightId) {
      if (valEl && document.contains(valEl)) valEl.textContent = 'Not found'
      return
    }
    await setDoc(doc(db, 'Cards', cardId), { CardsightId: cardsightId }, { merge: true })
    if (panelEl && document.contains(panelEl)) _loadMarketValue(panelEl, { ...c, CardsightId: cardsightId })
  } catch (e) {
    console.error('[findAndLoadMarketValue]', e)
    if (valEl && document.contains(valEl)) valEl.textContent = e.budget ? 'Limit reached' : 'Error'
  }
}

// Compact header (thumb + name) that appears once the title scrolls away.
// Either the panel or the pane around it scrolls, depending on layout.
function _wireMiniHeader(panelEl) {
  panelEl._miniObs?.disconnect()
  const mini  = panelEl.querySelector('.cd2-mini')
  const title = panelEl.querySelector('.cd2-player-name')
  if (!mini || !title || !('IntersectionObserver' in window)) return
  const scroller = [panelEl, panelEl.parentElement].find(el => el && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) || null
  const obs = new IntersectionObserver(([e]) => {
    const rootTop = e.rootBounds ? e.rootBounds.top : 0
    mini.classList.toggle('show', !e.isIntersecting && e.boundingClientRect.top < rootTop)
  }, { root: scroller, rootMargin: '-56px 0px 0px 0px', threshold: 0 })
  obs.observe(title)
  panelEl._miniObs = obs
}

// ── Render card into a panel element ──────────────────────────────────────
// `keepScroll` is for in-place refreshes of the card already on screen (a
// saved market value, a favorite toggle…): the panel re-renders from
// scratch, so without it every data change would jump back to the top.
export function renderCardPanelInto(panelEl, cardId, ctx, { keepScroll = false } = {}) {
  const card = state.ALL_CARDS.find(c => c.id === cardId)
  if (!card) return
  // Depending on layout either the panel or the pane around it scrolls
  const scrollers = [panelEl, panelEl.parentElement].filter(Boolean)
  const saved = keepScroll ? scrollers.map(el => el.scrollTop) : null
  panelEl.innerHTML = buildCardDetailHTML(card, ctx)
  if (saved) {
    const restore = () => scrollers.forEach((el, i) => { el.scrollTop = saved[i] })
    restore()
    // The hero image can take a moment to get its height back; until it
    // does the page is shorter and the restored position gets clamped
    panelEl.querySelector('.cd2-hero-img')?.addEventListener('load', restore, { once: true })
  } else {
    panelEl.scrollTop = 0
  }

  _wireMiniHeader(panelEl)

  // Toggle sleeved (owned)
  panelEl.querySelector(`[data-card-toggle]`)?.addEventListener('click', async () => {
    const c = state.ALL_CARDS.find(x => x.id === cardId)
    if (!c) return
    const markingSleevd = !isOwned(c)
    const updates = { Owned: markingSleevd }
    if (markingSleevd && isSold(c)) {
      // Back in hand: clear the sale (keeps the original purchase price)
      Object.assign(updates, { Sold: false, SoldPrice: '', SoldDate: '' })
    } else if (markingSleevd) {
      const price = await promptPrice()
      if (price !== null) updates.Price = String(price)
    }
    await setDoc(doc(db, 'Cards', cardId), updates, { merge: true })
  })

  // Sold: mark / edit / undo
  panelEl.querySelector('[data-sold-mark]')?.addEventListener('click', () => markCardSold(cardId))
  panelEl.querySelector('[data-sold-edit]')?.addEventListener('click', () => markCardSold(cardId))
  panelEl.querySelector('[data-sold-undo]')?.addEventListener('click', () => unmarkCardSold(cardId))

  // Toggle favorite
  panelEl.querySelector('[data-fav-toggle]')?.addEventListener('click', async () => {
    const c = state.ALL_CARDS.find(x => x.id === cardId)
    if (!c) return
    await setDoc(doc(db, 'Cards', cardId), { Favorite: !isFavorite(c) }, { merge: true })
  })

  // Share
  panelEl.querySelector('[data-share-btn]')?.addEventListener('click', () => {
    const c = state.ALL_CARDS.find(x => x.id === cardId)
    if (!c) return
    const player = state.ALL_PLAYERS.find(p => p.id === c.Player)
    _handleShare(c, player ? (player.Player || player.id) : (c.Player || ''))
  })

  // Card details edit button
  panelEl.querySelector('[data-card-edit]')?.addEventListener('click', () => {
    openCardForm(cardId)
  })

  // 3-dot menu
  panelEl.querySelector(`[data-card-menu]`)?.addEventListener('click', e => {
    window._openRowMenu?.(cardId, e.currentTarget)
  })

  // PSA edit / link
  panelEl.querySelectorAll('[data-psa-edit]').forEach(el => el.addEventListener('click', () => {
    window._openPSASheet?.(cardId)
  }))

  // Notes add/edit
  panelEl.querySelector('[data-notes-btn]')?.addEventListener('click', async () => {
    const c = state.ALL_CARDS.find(x => x.id === cardId)
    if (!c) return
    const result = await promptNotes(c.Notes || '')
    if (result !== null) await setDoc(doc(db, 'Cards', cardId), { Notes: result }, { merge: true })
  })

  // Same-set card preview taps
  panelEl.querySelectorAll('[data-set-card-id]').forEach(el => {
    el.addEventListener('click', () => handleCardTap(el.dataset.setCardId, ctx))
  })

  // Market value: check (no CardsightId yet) / refresh (already synced)
  panelEl.querySelector('[data-mv-check]')?.addEventListener('click', () => {
    findAndLoadMarketValue(cardId, panelEl)
  })
  panelEl.querySelector('[data-mv-link]')?.addEventListener('click', () => {
    openCardsightLink(cardId)
  })
  panelEl.querySelector('[data-mv-refresh]')?.addEventListener('click', () => {
    _loadMarketValue(panelEl, card, { force: true })
  })

  // Show the saved value; only spend a Cardsight call if it's never been
  // checked or the last check is over a month old
  _showSavedMarketValue(panelEl, card)
  if (needsAutoPrice(card)) _loadMarketValue(panelEl, card)

  // Hero image(s) — click to enlarge, consistent with graded front/back
  const singleImg = panelEl.querySelector('.cd2-single-img')
  if (singleImg) {
    const openSingle = () => window._openLightbox?.([singleImg.src], 0)
    singleImg.addEventListener('click', openSingle)
    panelEl.querySelector('[data-zoom-single]')?.addEventListener('click', openSingle)
  }
  const mainPSAImgs = [...panelEl.querySelectorAll('.cd2-psa-main-img')]
  mainPSAImgs.forEach((img, i) => {
    img.addEventListener('click', () => {
      window._openLightbox?.(mainPSAImgs.map(im => im.src), i)
    })
  })
}

const cardPanel = () => document.getElementById('card-panel')

export function refreshCurrentCardPanel() {
  if (state.currentCardId) renderCardPanelInto(cardPanel(), state.currentCardId, state.activeCardContext, { keepScroll: true })
}

/** Called by main.js whenever the route's card changes (null = closed) */
export function showCard(cardId, ctx) {
  state.setCurrentCardId(cardId)
  if (cardId) {
    state.setActiveCardContext(ctx)
    renderCardPanelInto(cardPanel(), cardId, ctx)
  }
  const pane = document.getElementById('card-pane')
  pane.style.transition = pane.style.transform = ''
  document.querySelectorAll('.tp-selected').forEach(el => el.classList.remove('tp-selected'))
  if (cardId) document.querySelectorAll(`.page-slot [data-card-id="${CSS.escape(cardId)}"], #cardList [data-card-id="${CSS.escape(cardId)}"]`)
    .forEach(el => el.classList.add('tp-selected'))
}

export function handleCardTap(cardId, ctx) {
  go(ctx === 'player'
    ? { tab: 'players', player: state.selectedPlayer?.id, card: cardId }
    : { tab: ctx, card: cardId })
}

// ── Card navigation (prev/next) ────────────────────────────────────────────
export function navigateCard(dir) {
  const id = state.cardNeighbours()[dir]
  if (!id) return
  const panel = cardPanel()
  panel.style.transform = ''
  handleCardTap(id, state.activeCardContext)
  panel.animate(
    [{ transform: `translateX(${dir === 'next' ? 100 : -100}%)` }, { transform: 'none' }],
    { duration: 320, easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' })
}
