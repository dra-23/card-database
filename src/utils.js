// Fields to save from a slab label read by Cardsight identify (`grading` on a
// detection). Only what was actually read is returned.
export function slabFields(grading) {
  if (!grading?.company?.name) return {}
  const out = {}
  if (grading.certNumber) out.PSACert = String(grading.certNumber)
  const sg = grading.subgrades
  if (sg && ['centering', 'corners', 'edges', 'surface'].every(k => sg[k])) {
    out.Subgrades = { centering: sg.centering, corners: sg.corners, edges: sg.edges, surface: sg.surface }
  }
  if (grading.labelTier) out.LabelTier = grading.labelTier
  if (grading.autoGrade?.value) out.AutoGrade = String(grading.autoGrade.value)
  if (grading.qualifier?.code) out.GradeQualifier = grading.qualifier.code
  return out
}

export function subgradesText(sg) {
  if (!sg) return ''
  return [['CEN', sg.centering], ['COR', sg.corners], ['EDG', sg.edges], ['SUR', sg.surface]]
    .filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(' · ')
}

export const labelTierName = t => t === 'black' ? 'Black Label' : t === 'gold' ? 'Gold Label' : ''

// "today", "3 days ago", "2 months ago"
export function popAge(ms) {
  const days = Math.floor((Date.now() - ms) / 86400000)
  if (days < 1) return 'today'
  if (days < 2) return 'yesterday'
  if (days < 45) return `${days} days ago`
  const months = Math.round(days / 30)
  return months < 18 ? `${months} months ago` : `${Math.round(days / 365)} years ago`
}

// Cert lookup page on the grading company's own (free) website
export function registryUrl(company, cert) {
  const c = encodeURIComponent(String(cert || '').trim())
  if (!c) return ''
  switch (company) {
    case 'PSA': return `https://www.psacard.com/cert/${c}`
    case 'BGS': return `https://www.beckett.com/grading/card-lookup?item_id=${c}`
    case 'SGC': return `https://www.gosgc.com/cert-code-lookup?cert_code=${c}`
    case 'CGC': return `https://www.cgccards.com/certlookup/${c}`
    default:    return ''
  }
}

// ── Card search ────────────────────────────────────────────────────────────
// Space-separated tokens must all match (AND). Matches the player's current
// name as well as their id (ids are the name at creation, so a renamed player
// would otherwise be unsearchable), plus team, number (with or without #),
// parallel, grade and the usual year/set/maker.
// Kept per card until the card or the player list changes, so typing in a
// search box doesn't rebuild it for every card on every letter.
const _searchText = new WeakMap()
const NO_PLAYERS = []

export function cardSearchText(card, players = NO_PLAYERS) {
  const saved = _searchText.get(card)
  if (saved?.players === players) return saved.text
  const text = _buildSearchText(card, players)
  _searchText.set(card, { players, text })
  return text
}

function _buildSearchText(card, players) {
  const p = players.find(pl => pl.id === card.Player)
  const co = card['Grading Company'] && card['Grading Company'] !== 'Raw' ? card['Grading Company'] : ''
  return [
    card.Year, card.Set, card.Manufacturer, card.Sport, card.Team,
    p?.Player, card.Player,
    card.Number, card.Number ? `#${card.Number}` : '',
    card.Parallel, card.SerialNumber,
    co, co && card.Grade ? `${co} ${card.Grade}` : '',
  ].filter(Boolean).join(' ').toLowerCase()
}

export function matchesSearch(card, query, players = NO_PLAYERS) {
  const tokens = String(query || '').toLowerCase().trim().split(/\s+/).filter(Boolean)
  if (!tokens.length) return true
  const hay = cardSearchText(card, players)
  return tokens.every(t => hay.includes(t))
}

// Same order as localeCompare, but far quicker over a whole collection
const _text = new Intl.Collator(), _numeric = new Intl.Collator(undefined, { numeric: true })
export const compareText = (a, b) => a === b ? 0 : _text.compare(a, b)
export const compareNumber = (a, b) => _numeric.compare(String(a ?? ''), String(b ?? ''))

export const SPORT_ICONS = {
  Basketball: 'BSK',
  Football:   'FB',
  Baseball:   'BB',
  Golf:       'GLF',
  Hockey:     'HK',
  Soccer:     'SOC',
}

export function getCleanImg(url) {
  if (!url) return ''
  const u = url.trim()
  if (u.startsWith('blob:')) return u // still uploading (photos.js)
  if (!u.startsWith('http')) return ''

  // Extract Google Drive file ID from any Drive URL format and use
  // the lh3.googleusercontent.com direct-image endpoint (no CORS issues)
  const driveId =
    (u.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/) ||
     u.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/) ||
     u.match(/drive\.google\.com\/(?:uc|thumbnail)\?.*[?&]id=([a-zA-Z0-9_-]+)/) ||
     u.match(/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/))?.[1]

  if (driveId) return `https://lh3.googleusercontent.com/d/${driveId}`

  return u
}

/** Address to show a photo from: a reduced copy kept on the phone (see
 *  public/photo-sw.js). 'small' for lists and tiles, 'large' for the card
 *  itself. Falls back to the original while the service worker isn't running. */
export function photo(url, size = 'small') {
  const u = getCleanImg(url)
  if (!u.startsWith('http') || !navigator.serviceWorker?.controller) return u
  return `/_photo/${size}?u=${encodeURIComponent(u)}`
}

/** The field with the picture a card is shown with: a slab photo if there is one */
export const shownPhoto = card => ['PSAImage', 'PSAImageBack', 'App Image'].find(f => getCleanImg(card?.[f]))

/** A web search for the card's page on tcdb.com, which has no search we can use
 *  ourselves; '' until there's enough to go on */
export function tcdbSearch(card, player) {
  if (!card.Set || !(player || card.Number)) return ''
  const maker = card.Manufacturer && !card.Set.toLowerCase().includes(card.Manufacturer.toLowerCase()) && card.Manufacturer
  const words = [card.Year, maker, card.Set, card.Number && `#${String(card.Number).replace(/^#/, '')}`, player].filter(Boolean).join(' ')
  return `https://www.google.com/search?q=${encodeURIComponent(`site:tcdb.com ${words}`)}`
}

/** The full-size original behind a photo() address */
export function originalPhoto(src) {
  const u = new URL(src, location.href)
  return u.pathname.startsWith('/_photo/') ? u.searchParams.get('u') : src
}

/** Normalize year strings for consistent sort order.
 *  "1991-92" → "1991-92", "2024" → "2024", "" → "9999" */
export function yearSortKey(year) {
  if (!year) return '9999'
  const s = year.toString().trim()
  return s
}

// A sold card keeps its Owned flag (so un-marking a sale restores it) but is
// no longer counted as in the collection.
export function isSold(card) {
  return card.Sold === true || card.Sold === 'true'
}

export function isOwned(card) {
  return (card.Owned === true || card.Owned === 'true') && !isSold(card)
}

// Unsleevd = still wanted: not in hand and not already sold
export function isWanted(card) {
  return !isOwned(card) && !isSold(card)
}

export function soldBadgeHTML(card) {
  return isSold(card) ? `<span class="badge-sold">SOLD</span>` : ''
}

// Form sheets that become right-side slide-in panels from tablet width up
// (see the matching rule in style.css)
const SIDE_PANEL_IDS = new Set(['cardFormSheet', 'playerFormSheet', 'cardSearchSheet', 'psaSheet', 'cardsightLinkSheet', 'playerEditSheet'])
// The one breakpoint JavaScript knows, and only for gestures: list and card
// side by side (same 840px as style.css). Never use it to choose a layout.
const _wideMQ = window.matchMedia('(min-width: 840px)')
export const isWide = () => _wideMQ.matches

export function isSidePanel(sheet) {
  return _wideMQ.matches && !!sheet && SIDE_PANEL_IDS.has(sheet.id)
}

/** Transform for `sheet` dragged/offset `px` down from open ('100%' = closed).
 *  Side panels slide on the X axis instead. */
export function sheetTransformY(px, sheet) {
  if (isSidePanel(sheet)) return px === '100%' || px > 0 ? 'translateX(100%)' : 'translateX(0)'
  return `translateY(${px === '100%' ? 'calc(100% + 24px)' : `${px}px`})`
}

export function escapeAttr(str) {
  return (str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}

// Caption for the placeholder that replaces a card image if it fails to load
// (or there isn't one): "1990 / Bowman / #378"
export function imgPh(card) {
  const lines = [String(card?.Year || ''), String(card?.Set || '').split(' - ')[0], card?.Number ? `#${card.Number}` : '']
  return `data-ph="${escapeAttr(lines.filter(Boolean).join('\n'))}"`
}

const PH_IMG = '.card-thumb, .graded-tile-img, .cd2-single-img, .cd2-psa-main-img, .st-mv-thumb'

// One capture-phase listener for every card image in the app — swaps a broken
// or empty image for a styled placeholder so lists don't show grey boxes
const FADE_IMG = 'img.card-thumb, img.tile-img, img.graded-tile-img, img.cd2-hero-img, img.st-mv-thumb'

export function initImagePlaceholders() {
  // Fade images in as they load (style.css → .img-fade). Images already
  // complete when rendered (cache hits) are marked right away by the observer.
  document.documentElement.classList.add('img-fade')
  const markLoaded = img => { if (img.matches?.(FADE_IMG)) img.dataset.loaded = '' }
  document.addEventListener('load', e => { if (e.target instanceof HTMLImageElement) markLoaded(e.target) }, true)
  new MutationObserver(muts => {
    for (const m of muts) for (const n of m.addedNodes) {
      if (!(n instanceof Element)) continue
      const imgs = n.matches(FADE_IMG) ? [n] : n.querySelectorAll(FADE_IMG)
      imgs.forEach(img => { if (img.complete && img.naturalWidth) markLoaded(img) })
    }
  }).observe(document.body, { childList: true, subtree: true })

  document.addEventListener('error', e => {
    const img = e.target
    if (!(img instanceof HTMLImageElement)) return
    // No reduced copy to be had: try the original before giving up
    if (img.getAttribute('src')?.startsWith('/_photo/') && navigator.onLine) { img.src = originalPhoto(img.src); return }
    if (!img.matches(PH_IMG) || !img.isConnected) return
    const ph = document.createElement('div')
    ph.className = `${img.className} img-ph`
    ph.setAttribute('role', 'img')
    ph.setAttribute('aria-label', 'No image')
    const mark = document.createElement('span')
    mark.className = 'material-symbols-outlined img-ph-mark'
    mark.textContent = 'style'
    const text = document.createElement('span')
    text.className = 'img-ph-text'
    text.textContent = img.dataset.ph || ''
    ph.append(mark, text)
    img.replaceWith(ph)
    ph._img = img
  }, true)

  // Pictures that couldn't load without a connection get another go
  addEventListener('online', () => document.querySelectorAll('.img-ph').forEach(ph => {
    if (!ph._img) return
    ph.replaceWith(ph._img)
    ph._img.src = ph._img.getAttribute('src')
  }))
}

// ── Choice chips ───────────────────────────────────────────────────────────
// Single-select chips backed by a hidden input, so form code keeps reading
// and setting `input.value`:
//   <input type="hidden" id="pf_sport" value="Baseball">
//   <div class="cf2-chips" data-choice-for="pf_sport"><button data-value="Baseball">…</button>…</div>
// Tapping a chip sets the input and fires 'change' on it. After setting
// the value in code, call syncChoice(inputId) to update the chips.
export function syncChoice(inputId) {
  const input = document.getElementById(inputId)
  document.querySelectorAll(`[data-choice-for="${inputId}"] [data-value]`).forEach(chip => {
    const on = chip.dataset.value === input?.value
    chip.classList.toggle('on', on)
    chip.setAttribute('aria-checked', on)
  })
}
export function initChoiceChips() {
  document.addEventListener('click', e => {
    const chip = e.target.closest('[data-choice-for] [data-value]')
    if (!chip) return
    const inputId = chip.closest('[data-choice-for]').dataset.choiceFor
    const input = document.getElementById(inputId)
    if (!input || input.value === chip.dataset.value) return
    input.value = chip.dataset.value
    syncChoice(inputId)
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

export const SPORTS = ['Baseball', 'Basketball', 'Football', 'Hockey', 'Golf', 'Soccer']
export const sportChipsHTML = () =>
  SPORTS.map(s => `<button type="button" class="cf2-chip" role="radio" data-value="${s}">${s}</button>`).join('')

// ── Confirm dialog ─────────────────────────────────────────────────────────
// Resolves true if confirmed. Tap outside or Cancel resolves false.
// `requireText` (e.g. 'DELETE') adds a field the word must be typed into
// before the confirm button enables — for destructive, hard-to-undo actions.
export function confirmDialog({ title, body, confirmLabel = 'Delete', danger = true, requireText = '' }) {
  return new Promise(resolve => {
    const overlay = document.createElement('div')
    overlay.className = 'confirm-overlay'
    overlay.innerHTML = `
      <div class="confirm-box" role="alertdialog" aria-modal="true">
        <div class="confirm-title"></div>
        <div class="confirm-body"></div>
        ${requireText ? `
        <label class="confirm-type">
          <span class="confirm-type-label">Type <b></b> to confirm</span>
          <input type="text" class="confirm-type-input" autocomplete="off" autocapitalize="characters" spellcheck="false">
        </label>` : ''}
        <div class="confirm-actions">
          <button type="button" class="confirm-btn confirm-cancel">Cancel</button>
          <button type="button" class="confirm-btn confirm-go ${danger ? 'confirm-danger' : 'confirm-ok'}"></button>
        </div>
      </div>`
    overlay.querySelector('.confirm-title').textContent = title
    overlay.querySelector('.confirm-body').textContent = body
    const go = overlay.querySelector('.confirm-go')
    go.textContent = confirmLabel
    const input = overlay.querySelector('.confirm-type-input')
    const matches = () => !requireText || input.value.trim().toUpperCase() === requireText.toUpperCase()
    if (input) {
      overlay.querySelector('.confirm-type-label b').textContent = requireText
      go.disabled = true
      input.addEventListener('input', () => { go.disabled = !matches() })
      input.addEventListener('keydown', e => { if (e.key === 'Enter' && matches()) done(true) })
    }
    const done = ok => { overlay.remove(); resolve(ok) }
    overlay.querySelector('.confirm-cancel').onclick = () => done(false)
    go.onclick = () => { if (matches()) done(true) }
    overlay.addEventListener('pointerdown', e => { if (e.target === overlay) done(false) })
    document.body.appendChild(overlay)
    input?.focus()
  })
}

// Empty list state. `action` adds a button handled in main.js by its
// data-empty-clear scope ('collection' | 'detail' | 'graded').
export function emptyStateHTML({ icon, title, body = '', action = null }) {
  return `<div class="empty-state">
    <span class="material-symbols-outlined empty-state-icon">${icon}</span>
    <div class="empty-state-title">${title}</div>
    ${body ? `<div class="empty-state-body">${body}</div>` : ''}
    ${action ? `<button type="button" class="empty-state-btn" data-empty-clear="${action.scope}"><span class="material-symbols-outlined">filter_alt_off</span>${action.label}</button>` : ''}
  </div>`
}

// "Clear filters" / "Clear search" / "Clear filters and search"
export function clearLabel(hasFilters, hasSearch) {
  return hasFilters && hasSearch ? 'Clear filters and search' : hasFilters ? 'Clear filters' : 'Clear search'
}

export function vibrate(ms = 10) {
  if (navigator.vibrate) navigator.vibrate(ms)
}
