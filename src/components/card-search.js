import { cardsight } from '../cardsight.js'
import { openCardForm } from './card-form.js'
import { openSheet, closeSheet } from '../gestures.js'
import { identifyPhoto, cardPrefill, cardCount } from '../services/identify.js'
import { cleanPhoto } from '../services/clean-photo.js'
import { escapeAttr } from '../utils.js'

let _ctx = null
let _scan = null    // the photo being identified: { file, url, grading, many }
let _via = 'manual' // how the last card was found, so "Add & next" does the same
let _input = 'cs_fileInput'

// ── Open / close ───────────────────────────────────────────────────────────
export function openCardSearch(ctx = 'player', note = '') {
  _ctx = ctx
  _forgetScan()
  _clearResults()
  _setStatus(note)
  document.getElementById('cs_query').value = ''
  document.getElementById('cs_clear').style.display = 'none'

  openSheet('cardSearchSheet')

  // On a phone the keyboard would cover the sheet
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) setTimeout(() => document.getElementById('cs_query')?.focus(), 380)
}

export const closeCardSearch = () => closeSheet('cardSearchSheet')

const _isOpen = () => document.getElementById('cardSearchSheet').classList.contains('open')

function _forgetScan() {
  if (_scan) URL.revokeObjectURL(_scan.url)
  _scan = null
}

/** After "Add & next": the same way in as the card just added */
export function nextCard({ name, card }) {
  const added = `Added ${[name, card.Year, card.Set].filter(Boolean).join(' ')}`
  if (_via === 'manual') {
    // Typing in a stack usually means the same set
    openCardForm(null, _ctx || 'collection', { year: card.Year, set: card.Set, manufacturer: card.Manufacturer, sport: card.Sport })
    return
  }
  openCardSearch(_ctx, `${added}. Ready for the next one.`)
  if (_via === 'scan') document.getElementById(_input).click()
  else document.getElementById('cs_query').focus()
}

// ── Helpers ────────────────────────────────────────────────────────────────
function _clearResults() {
  const el = document.getElementById('csResults')
  if (el) el.innerHTML = ''
}

function _setStatus(msg, isError = false) {
  const el = document.getElementById('cs_status')
  if (!el) return
  el.textContent = msg
  el.style.display = msg ? 'block' : 'none'
  el.style.color = isError ? 'var(--md-primary)' : 'var(--md-on-surface-variant)'
}

// ── Text search ────────────────────────────────────────────────────────────
export async function doCardSearch() {
  const q = (document.getElementById('cs_query')?.value || '').trim()
  if (q.length < 2) return

  _clearResults()
  _setStatus('Searching…')

  try {
    const { data, error } = await cardsight.catalog.search({ q, type: 'card', take: 20 })
    if (error?.error === 'budget') { _setStatus('Monthly Cardsight limit reached — enter the card manually', true); return }
    if (error || !data) { _setStatus('Search failed', true); return }
    _setStatus('')
    _renderSearchResults(data.results || [])
  } catch (e) {
    _setStatus(e?.message || 'Search failed', true)
  }
}

function _renderSearchResults(results) {
  const el = document.getElementById('csResults')
  if (!results.length) {
    el.innerHTML = '<div class="cs-empty">No cards found. Try a different search.</div>'
    return
  }

  el.innerHTML = results.map((r, i) => {
    const meta = [r.year, r.setName || r.releaseName, r.manufacturerName].filter(Boolean).join(' · ')
    const parallel = r.parallelName ? `<span class="cs-parallel-tag">${r.parallelName}</span>` : ''
    return `
      <div class="cs-result-item" data-idx="${i}">
        <img class="cs-result-thumb" data-thumb="${i}" alt="">
        <div class="cs-result-body">
          <div class="cs-result-name">${r.name}${parallel}</div>
          <div class="cs-result-meta">${meta}</div>
        </div>
        <span class="material-symbols-outlined cs-chevron">chevron_right</span>
      </div>`
  }).join('')

  el.querySelectorAll('.cs-result-item').forEach(item => {
    item.addEventListener('click', () => _selectSearchResult(results[+item.dataset.idx]))
  })

  _fetchResultImages(results, el)
}

// Each image is its own Cardsight call, and the plan caps calls per month —
// only the top few results get a thumbnail
const THUMB_LIMIT = 3

async function _fetchResultImages(results, el) {
  await Promise.allSettled(
    results.slice(0, THUMB_LIMIT).map(async (r, i) => {
      if (!r.id) return
      try {
        const { data } = await cardsight.images.getCard(r.id, { format: 'json' })
        if (!data?.data) return
        const img = el.querySelector(`[data-thumb="${i}"]`)
        if (img) { img.src = data.data; img.classList.add('cs-result-thumb--loaded') }
      } catch (_) {}
    })
  )
}

async function _selectSearchResult(r) {
  _via = 'search'
  if (!r.id) { _openWithPrefill(cardPrefill(r)); return }
  _setStatus('Fetching card details…')
  const { data } = await cardsight.catalog.cards.get(r.id).catch(() => ({}))
  _setStatus('')
  if (!_isOpen()) return
  _openWithPrefill({ ...cardPrefill({ ...r, year: '', manufacturer: '', ...data }), pictures: { catalogId: r.id } })
}

// ── Scan / identify ────────────────────────────────────────────────────────
export async function doCardScan(file) {
  if (!file) return
  _via = 'scan'
  _forgetScan()
  const scan = _scan = { file, url: URL.createObjectURL(file) }
  _setStatus('')
  document.getElementById('csResults').innerHTML = `
    <div class="cs-scan-card">
      <img class="cs-scan-img" src="${scan.url}" alt="">
      <div class="cs-scan-info cs-scanning"><span class="material-symbols-outlined cf2-spin">progress_activity</span>Identifying…</div>
    </div>`

  const { data, error } = await identifyPhoto(file).catch(error => ({ error }))
  if (scan !== _scan || !_isOpen()) return // closed, or another photo since

  const found = data?.detections || []
  scan.many = cardCount(data) > 1
  // A slab whose card wasn't recognised comes back with only its label
  const top = found.find(d => d.card?.name) || found[0]
  if (error || !top) {
    _scanFailed(error?.error === 'budget' ? 'Monthly Cardsight limit reached.'
      : error ? "Couldn't identify the card." : 'No card found in the photo.')
    return
  }
  if (!top.card?.name) { _use(top.card || {}, top.grading); return }
  _renderScanResults(top)
  // Sure of it: straight to the form. "Not this card?" there comes back here.
  if (top.confidence === 'High') _use(top.card, top.grading)
}

function _scanFailed(why) {
  document.getElementById('csResults').innerHTML = `
    <div class="cs-scan-card">
      <img class="cs-scan-img" src="${_scan.url}" alt="">
      <div class="cs-scan-info">
        <div class="cs-result-name">${why}</div>
        <div class="cs-result-meta">Try another photo, or enter it manually. Your photo is kept.</div>
      </div>
    </div>`
}

function _renderScanResults(top) {
  const el = document.getElementById('csResults')
  // Other cards it could be, best first
  const cards = [top.card, ...(top.card.suggestions || [])]
  const line = c => [c.year, c.setName || c.releaseName, c.number && `#${c.number}`].filter(Boolean).join(' · ')
  const g = _scan.grading = top.grading
  el.innerHTML = `
    <div class="cs-scan-card" data-pick="0" role="button">
      <img class="cs-scan-img" src="${_scan.url}" alt="">
      <div class="cs-scan-info">
        <div class="cs-result-name">${escapeAttr(top.card.name)}</div>
        <div class="cs-result-meta">${escapeAttr(line(top.card))}</div>
        ${g ? `<div class="cs-result-meta">${escapeAttr([g.company?.name, g.grade?.value].filter(Boolean).join(' '))}</div>` : ''}
        <button type="button" class="cf2-photo-action">Use this card</button>
      </div>
    </div>
    ${cards.length > 1 ? '<div class="cs-alt-label">Or is it one of these?</div>' : ''}
    ${cards.slice(1).map((c, i) => `
      <div class="cs-result-item" data-pick="${i + 1}" role="button">
        <div class="cs-result-body">
          <div class="cs-result-name">${escapeAttr(c.name || 'Unknown')}</div>
          <div class="cs-result-meta">${escapeAttr(line(c))}</div>
        </div>
        <span class="material-symbols-outlined cs-chevron">chevron_right</span>
      </div>`).join('')}`
  el.querySelectorAll('[data-pick]').forEach(e => { e.onclick = () => _use(cards[+e.dataset.pick], g) })
}

function _use(card, grading) {
  const scan = _scan
  _openWithPrefill({
    ...cardPrefill(card, grading),
    photo:     _scan.file,
    // Cleaned up once per photo, also when you go back and pick another match
    pictures:  { clean: _scan.many ? null : () => scan.clean ||= cleanPhoto(scan.file), catalogId: card.id },
    // Back to the matches as they were
    onNotThis: card.name ? () => openSheet('cardSearchSheet') : null,
  })
}

// ── Handoff to card form ───────────────────────────────────────────────────
function _openWithPrefill(prefill) {
  closeCardSearch()
  openCardForm(null, _ctx, prefill)
}

// ── Wire up DOM events ─────────────────────────────────────────────────────
export function initCardSearch() {
  const searchBtn = document.getElementById('csSearchBtn')
  const manualBtn = document.getElementById('csManualBtn')
  const input     = document.getElementById('cs_query')
  const clearBtn  = document.getElementById('cs_clear')

  if (!searchBtn) return

  searchBtn.addEventListener('click', doCardSearch)

  input.addEventListener('keydown', e => { if (e.key === 'Enter') doCardSearch() })
  input.addEventListener('input', () => {
    clearBtn.style.display = input.value ? 'flex' : 'none'
  })
  clearBtn.addEventListener('click', () => {
    input.value = ''
    clearBtn.style.display = 'none'
    _clearResults()
    _setStatus('')
    input.focus()
  })

  // Two inputs: only one with `capture` opens the camera, and only one
  // without it offers photos already taken
  for (const [btn, input] of [['csScanBtn', 'cs_fileInput'], ['csPickBtn', 'cs_pickInput']]) {
    const el = document.getElementById(input)
    document.getElementById(btn).addEventListener('click', () => { _input = input; el.click() })
    el.addEventListener('change', () => { const file = el.files[0]; el.value = ''; doCardScan(file) })
  }

  manualBtn.addEventListener('click', () => {
    if (_scan) return _use({}, _scan.grading) // the photo comes along
    _via = 'manual'
    closeCardSearch()
    openCardForm(null, _ctx)
  })
}
