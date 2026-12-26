import { db, doc, setDoc, collection, deleteField } from '../firebase.js'
import { savePhoto } from '../photos.js'
import * as state from '../state.js'
import { isOwned, isSold, photo, tcdbSearch, shownPhoto, getCleanImg, syncChoice } from '../utils.js'
import { openSheet, closeAllForms } from '../gestures.js'
import { go, route } from '../router.js'
import { identifyPhoto, cardPrefill, findPlayer, catalogPicture, cardCount, findCopies } from '../services/identify.js'
import { cleanPhoto } from '../services/clean-photo.js'
import { showUndo } from './undo-bar.js'

// Photo button + AI status line beside the thumbnail
function _setPhotoStatus(status, note = '') {
  const btn   = document.getElementById('selectPhotoBtn')
  const icon  = document.getElementById('selectPhotoIcon')
  const label = document.getElementById('selectPhotoLabel')
  const tag   = document.getElementById('f_ai_tag')
  const hint  = document.getElementById('f_photo_hint')
  const hasPhoto = document.getElementById('f_imagePreview')?.style.display === 'block'
  const isEdit = !!document.getElementById('f_cardId')?.value
  if (btn) btn.disabled = status === 'identifying'
  if (icon) icon.textContent = status === 'identifying' ? 'progress_activity' : 'photo_camera'
  icon?.classList.toggle('cf2-spin', status === 'identifying')
  if (label) label.textContent = status === 'identifying' ? 'Identifying…' : hasPhoto ? 'Change photo' : 'Add photo'
  if (tag) {
    tag.style.display = status === 'matched' || status === 'nomatch' ? '' : 'none'
    tag.className = `cf2-ai-tag${status === 'nomatch' ? ' cf2-ai-miss' : ''}`
    tag.innerHTML = status === 'matched'
      ? '<span class="material-symbols-outlined">auto_awesome</span>Matched by AI'
      : status === 'nomatch' ? `<span class="material-symbols-outlined">help</span>${note || 'No match, fill in below'}` : ''
  }
  if (hint) hint.style.display = !isEdit && status === 'idle' ? '' : 'none'
}

async function _identifyAndPrefill(file) {
  const form = _formNo, pics = _pics
  _setPhotoStatus('identifying')
  _pendingSlab = null
  const { data, error } = await identifyPhoto(file).catch(error => ({ error }))
  if (form !== _formNo || pics !== _pics) return // another card or photo by now
  const found = data?.detections?.[0]
  offerPictures({ clean: cardCount(data) > 1 ? null : () => cleanPhoto(file), catalogId: found?.card?.id })
  if (error || !found) {
    _setPhotoStatus('nomatch', error?.error === 'budget' ? 'Monthly AI limit reached' : '')
    return
  }
  _applyPrefill(cardPrefill(found.card || {}, found.grading), { keepTyped: true })
  _setPhotoStatus(found.card?.name ? 'matched' : 'nomatch')
}

// Fills the form from what was found. `keepTyped`: leave what's already there.
function _applyPrefill(p, { keepTyped = false } = {}) {
  const el = id => document.getElementById(id)
  const fill = (id, val) => { if (val && !(keepTyped && el(id).value)) el(id).value = val }
  fill('f_year', p.year)
  fill('f_set', p.set)
  fill('f_manufacturer', p.manufacturer)
  fill('f_number', p.number)
  fill('f_sport', p.sport)
  for (const flag of ['numbered', 'rc', 'auto', 'mem']) if (p[flag]) setFormFlag(flag, true)
  if (p.gradingCompany && el('f_grading').value === 'Raw') {
    setGrading(p.gradingCompany)
    if (p.grade) el('f_grade').value = p.grade
  }
  if (p.slab) _pendingSlab = p.slab
  if (p.cardsightId) _pendingCardsightId = p.cardsightId

  const player = el('f_player'), match = findPlayer(p.playerName)
  if (match && match.id !== player.value && !(keepTyped && player.value && !player.disabled)) {
    // Also when adding from another player's page: the card says who it is
    _lockPlayer(false)
    player.value = match.id
  } else if (!match && p.playerName && !player.value) {
    player.value = NEW_PLAYER
    el('f_newplayer').value = p.playerName
  }
  _playerChanged()
  if (p.team && !(keepTyped && _team())) _pickTeam(p.team)
  _showParallels(p.parallels || [])
  _checkCopies()
  _offerTcdb()
}

function _pickTeam(team) {
  const sel = document.getElementById('f_team')
  if (![...sel.options].some(o => o.value === team)) sel.prepend(new Option(team, team))
  sel.value = team
  _teamChanged()
}

function _teamChanged() {
  document.getElementById('f_newteam_wrap').style.display = document.getElementById('f_team').value === NEW_TEAM ? '' : 'none'
}

// The team to save. One typed in keeps the spelling it already has elsewhere.
function _team() {
  const picked = document.getElementById('f_team').value
  if (picked !== NEW_TEAM) return picked
  const typed = document.getElementById('f_newteam').value.trim()
  return state.ALL_CARDS.find(c => c.Team?.toLowerCase() === typed.toLowerCase())?.Team || typed
}

// Prices and pop are looked up for the version named in Set ("Prizm Silver")
function _showParallels(names) {
  const row = document.getElementById('f_parallels')
  row.replaceChildren(...names.map(name => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'cf2-chip'
    b.textContent = name
    b.setAttribute('aria-pressed', 'false')
    b.onclick = () => {
      const set = document.getElementById('f_set'), on = !b.classList.contains('on')
      row.querySelectorAll('.on').forEach(o => {
        if (set.value.endsWith(' ' + o.textContent)) set.value = set.value.slice(0, -o.textContent.length - 1)
        o.classList.remove('on'); o.setAttribute('aria-pressed', 'false')
      })
      if (!on) return
      set.value = `${set.value.trim()} ${name}`.trim()
      b.classList.add('on'); b.setAttribute('aria-pressed', 'true')
    }
    return b
  }))
  document.getElementById('f_parallels_field').style.display = names.length ? '' : 'none'
}

// ── Already have it? ───────────────────────────────────────────────────────
let _copy = null

// ── TCDB link ──────────────────────────────────────────────────────────────
const TCDB_HINT = "Copy the card page's address there, then tap Paste link."

// Offered while there's no link and enough is filled in to search for it
function _offerTcdb() {
  const val = id => document.getElementById(id).value.trim()
  const player = val('f_player') === NEW_PLAYER ? val('f_newplayer') : state.playerById(val('f_player'))?.Player || val('f_player')
  const search = val('f_url') ? '' : tcdbSearch({ Year: val('f_year'), Set: val('f_set'), Number: val('f_number'), Manufacturer: val('f_manufacturer') }, player)
  document.getElementById('f_tcdb').style.display = search ? '' : 'none'
  if (search) document.getElementById('f_tcdb_find').href = search
}

async function _pasteLink() {
  const form = _formNo, note = document.getElementById('f_tcdb_note'), field = document.getElementById('f_url')
  let text
  try { text = await navigator.clipboard.readText() } catch {
    note.textContent = 'Paste it into Reference link above.'
    field.focus()
    return
  }
  if (form !== _formNo) return
  const link = text.match(/https?:\/\/[^\s"<>]+/)?.[0]
  if (link) field.value = link
  note.textContent = link ? TCDB_HINT : "There's no link copied yet. " + TCDB_HINT
  _offerTcdb()
}

function _checkCopies() {
  const val = id => document.getElementById(id).value
  const player = val('f_player') === NEW_PLAYER ? findPlayer(val('f_newplayer'))?.id : val('f_player')
  const found = val('f_cardId') ? [] : findCopies({ Player: player, Year: val('f_year'), Set: val('f_set'), Number: val('f_number'), Manufacturer: val('f_manufacturer') })
  const box = document.getElementById('f_have')
  box.style.display = found.length ? '' : 'none'
  _copy = found[0]?.card || null
  if (!_copy) return
  const { same } = found[0], graded = _copy['Grading Company'] && _copy['Grading Company'] !== 'Raw'
  document.getElementById('f_have_title').textContent =
    isOwned(_copy) ? (same ? 'You already have this card' : 'You may already have this card')
    : isSold(_copy) ? (same ? 'You sold this card' : 'You may have sold this card')
    : same ? 'This card is on your unsleevd list' : 'This may be on your unsleevd list'
  document.getElementById('f_have_sub').textContent = [
    `${_copy.Year} ${_copy.Set} #${_copy.Number}`,
    graded && `${_copy['Grading Company']} ${_copy.Grade || ''}`.trim(),
    found.length > 1 && `${found.length - 1} more`,
  ].filter(Boolean).join(' · ')
  const img = document.getElementById('f_have_img'), src = photo(_copy[shownPhoto(_copy)])
  img.style.display = src ? '' : 'none'
  if (src && img.getAttribute('src') !== src) img.src = src
}

function _viewCopy() {
  if (!_copy) return
  const { id, Player } = _copy
  const { tab, player } = route
  closeAllForms()
  go(tab === 'players' && player === Player ? { tab, player, card: id } : { tab: 'collection', card: id })
}

// ── Player ─────────────────────────────────────────────────────────────────
const NEW_PLAYER = '+new', NEW_TEAM = '+new'

function _lockPlayer(locked) {
  document.getElementById('f_player').disabled = locked
  document.getElementById('f_player_field').classList.toggle('read-only', locked)
}

function _playerChanged() {
  const pid = document.getElementById('f_player').value
  document.getElementById('f_newplayer').style.display = pid === NEW_PLAYER ? '' : 'none'
  const teams = [...new Set(state.ALL_CARDS.filter(c => c.Player === pid).map(c => c.Team).filter(Boolean))]
  document.getElementById('f_team').replaceChildren(...teams.map(t => new Option(t, t)), new Option('New team…', NEW_TEAM), new Option('No team', ''))
  // Nothing to pick from, or one was being typed: straight to typing
  if (!teams.length || document.getElementById('f_newteam').value) document.getElementById('f_team').value = NEW_TEAM
  _teamChanged()
  const sport = document.getElementById('f_sport')
  if (!sport.value) sport.value = state.playerById(pid)?.Sport || ''
}

// Grading company chips (hidden #f_grading). Grade only applies to slabs.
export function setGrading(company) {
  const input = document.getElementById('f_grading')
  if (!input) return
  input.value = ['PSA', 'BGS', 'SGC', 'CGC'].includes(company) ? company : 'Raw'
  syncChoice('f_grading')
  _syncGradeField()
}
function _syncGradeField() {
  const raw = document.getElementById('f_grading').value === 'Raw'
  document.getElementById('f_grade_field').style.display = raw ? 'none' : ''
  if (raw) document.getElementById('f_grade').value = 'N/A'
}

function _showError(fieldId, show) {
  document.getElementById(fieldId)?.classList.toggle('has-error', show)
}

// One-time wiring (main.js → wireFormButtons)
export function initCardForm() {
  // Also after a tap: suggestions and version chips fill in a field themselves
  for (const type of ['input', 'change', 'click']) document.getElementById('cardFormSheet').addEventListener(type, () => setTimeout(() => { _checkCopies(); _offerTcdb() }))
  document.getElementById('f_tcdb_paste').addEventListener('click', _pasteLink)
  document.getElementById('f_have_img').addEventListener('error', e => { e.target.style.display = 'none' })
  document.getElementById('f_have_view').addEventListener('click', _viewCopy)
  document.getElementById('f_grading')?.addEventListener('change', _syncGradeField)
  document.getElementById('imagePreviewContainer')?.addEventListener('click', () => document.getElementById('f_fileInput').click())
  document.getElementById('f_player')?.addEventListener('change', () => {
    _showError('f_player_field', false)
    _playerChanged()
    if (document.getElementById('f_player').value === NEW_PLAYER) document.getElementById('f_newplayer').focus()
  })
  document.getElementById('f_team')?.addEventListener('change', () => {
    _teamChanged()
    if (document.getElementById('f_team').value === NEW_TEAM) document.getElementById('f_newteam').focus()
    else document.getElementById('f_newteam').value = ''
  })
  document.getElementById('f_newplayer')?.addEventListener('input', () => _showError('f_player_field', false))
  document.getElementById('f_notthis')?.addEventListener('click', () => { closeAllForms(); _onNotThis?.() })
}

// ── Grade dropdown init ────────────────────────────────────────────────────
export function initGradeDropdown() {
  const sel = document.getElementById('f_grade')
  if (!sel) return
  let html = '<option value="N/A">N/A</option>'
  for (let i = 10; i >= 1; i -= 0.5) {
    const val = Number.isInteger(i) ? String(i) : i.toFixed(1)
    html += `<option value="${val}">${val}</option>`
  }
  sel.innerHTML = html
}

// ── Toggle badge flag buttons ──────────────────────────────────────────────
const FLAG_IDS = {
  rc:       { hidden: 'f_rc',       btn: 'f_rc_btn' },
  auto:     { hidden: 'f_auto',     btn: 'f_auto_btn' },
  mem:      { hidden: 'f_mem',      btn: 'f_mem_btn' },
  numbered: { hidden: 'f_numbered', btn: 'f_numbered_btn' },
}
export function setFormFlag(flag, active) {
  const cfg = FLAG_IDS[flag]; if (!cfg) return
  const hidden = document.getElementById(cfg.hidden)
  const btn    = document.getElementById(cfg.btn)
  if (!hidden || !btn) return
  hidden.value = active ? 'true' : 'false'
  btn.classList.toggle('selected', active)
  btn.setAttribute('aria-pressed', active ? 'true' : 'false')
  // Serial # only applies to numbered cards
  if (flag === 'numbered') {
    const serial = document.getElementById('f_serial_field')
    if (serial) serial.style.display = active ? '' : 'none'
  }
}

// ── Custom suggest dropdown ────────────────────────────────────────────────
function attachSuggest(inputId, listId, rawValues) {
  const input   = document.getElementById(inputId)
  const listEl  = document.getElementById(listId)
  if (!input || !listEl) return

  // Always refresh options; only wire listeners once
  input._suggestOpts = [...new Set(rawValues.filter(Boolean))].sort()
  if (input.dataset.suggestReady) return
  input.dataset.suggestReady = '1'

  let activeIndex = -1

  function items() { return [...listEl.querySelectorAll('.field-suggest-item')] }

  function setActive(i) {
    const all = items()
    if (!all.length) { activeIndex = -1; return }
    activeIndex = (i + all.length) % all.length
    all.forEach((el, idx) => el.classList.toggle('field-suggest-active', idx === activeIndex))
    all[activeIndex].scrollIntoView({ block: 'nearest' })
  }

  function pick(item) {
    input.value = item.textContent
    listEl.style.display = 'none'
    activeIndex = -1
  }

  function show(q) {
    const opts = input._suggestOpts || []
    const filtered = q
      ? opts.filter(v => v.toLowerCase().includes(q.toLowerCase()))
      : opts
    activeIndex = -1
    if (!filtered.length) { listEl.style.display = 'none'; return }
    listEl.innerHTML = filtered.slice(0, 30).map(v =>
      `<div class="field-suggest-item">${v}</div>`
    ).join('')
    listEl.style.display = 'block'
    listEl.querySelectorAll('.field-suggest-item').forEach(item => {
      item.addEventListener('mousedown', e => {
        e.preventDefault()
        pick(item)
      })
    })
  }

  input.addEventListener('focus', () => show(input.value))
  input.addEventListener('input', () => show(input.value))
  input.addEventListener('blur',  () => setTimeout(() => { listEl.style.display = 'none' }, 150))

  // Arrow keys move the highlight through whichever items are currently
  // showing; Enter picks the highlighted one (or just closes the list if
  // nothing's highlighted, so a plain Enter still submits/tabs normally).
  input.addEventListener('keydown', e => {
    if (listEl.style.display === 'none') return
    const all = items()
    if (!all.length) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive(activeIndex + 1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive(activeIndex - 1)
    } else if (e.key === 'Enter') {
      if (activeIndex < 0) return
      e.preventDefault()
      pick(all[activeIndex])
    } else if (e.key === 'Escape') {
      listEl.style.display = 'none'
      activeIndex = -1
    }
  })
}

// ── The form being filled in ───────────────────────────────────────────────
let _formNo              = 0     // which opening of the form this is
let _newId               = null  // id the new card will have, kept if a save is retried
let _pendingCardsightId  = null
let _pendingSlab         = null  // { company, fields } read from a slab photo
let _onNotThis           = null  // back to the other matches

function _showPreview(src) {
  const img = document.getElementById('f_imagePreview')
  img.src = src || ''
  img.style.display = src ? 'block' : 'none'
  document.getElementById('previewPlaceholder').style.display = src ? 'none' : ''
}

// ── Which picture ──────────────────────────────────────────────────────────
// Up to three to choose from: the photo cleaned up (CardMagic), the photo as
// taken, and the catalog's. Yours shows first; the best one that can be had
// replaces it when ready, unless you tapped one yourself. Nothing waits: a card
// saved before then gets its picture afterwards.
const PIC_NAMES = { clean: 'Cleaned up', mine: 'My photo', catalog: 'Catalog' }
let _pics = {}         // name → { file, preview } once here, { get } until then
let _pic = null        // the one showing
let _wanted = null     // promise of the one to use, while it's on its way
let _byHand = false

function _resetPictures() {
  for (const p of Object.values(_pics)) if (p.preview) URL.revokeObjectURL(p.preview)
  _pics = {}; _pic = null; _wanted = null; _byHand = false
  _paintPictures()
}

function _setMine(file) {
  _resetPictures()
  _pics.mine = { file, preview: URL.createObjectURL(file) }
  _pic = 'mine'
  _paintPictures()
}

/** `clean`: function that makes the clean one. `auto`: fetch one without being asked */
function offerPictures({ clean, catalogId, auto = true }) {
  const pics = _pics
  if (clean) pics.clean = { get: clean }
  if (catalogId) pics.catalog = { get: () => catalogPicture(catalogId).then(p => p || Promise.reject(new Error('The catalog has no picture of this card'))) }
  if (auto && !_byHand) {
    // The catalog's is only fetched if cleaning up didn't work
    const best = _wanted = _load(pics, 'clean').catch(() => _load(pics, 'catalog')).catch(() => null)
    best.then(p => {
      if (pics !== _pics || _wanted !== best) return
      _wanted = null
      if (p) _pic = p.name
      _paintPictures()
    })
  }
  _paintPictures()
}

// Fetched once, however often it's asked for
function _load(pics, name) {
  const p = pics[name]
  if (!p) return Promise.reject(new Error('Not available'))
  return p.loading ||= p.file ? Promise.resolve(p) : p.get().then(
    file => Object.assign(p, { name, file, preview: pics === _pics ? URL.createObjectURL(file) : null }),
    e => { p.failed = e.message; throw e },
  ).finally(() => { if (pics === _pics) _paintPictures() })
}

function _choosePicture(name) {
  const pics = _pics
  _byHand = true
  _pic = name
  const it = _load(pics, name)
  const mine = _wanted = pics[name].file ? null : it.catch(() => null)
  it.catch(() => { if (pics === _pics && _pic === name) _pic = pics.mine ? 'mine' : null })
    .then(() => { if (pics !== _pics) return; if (_wanted === mine) _wanted = null; _paintPictures() })
  _paintPictures()
}

function _paintPictures() {
  const row = document.getElementById('f_pics'), names = Object.keys(PIC_NAMES).filter(n => _pics[n])
  row.style.display = names.length > 1 ? '' : 'none'
  row.replaceChildren(...names.map(name => {
    const p = _pics[name], b = document.createElement('button')
    b.type = 'button'
    b.className = `cf2-chip${_pic === name ? ' on' : ''}`
    b.dataset.pic = name
    b.setAttribute('aria-pressed', _pic === name)
    b.disabled = !!p.failed
    b.textContent = PIC_NAMES[name]
    if (p.loading && !p.file && !p.failed) b.insertAdjacentHTML('afterbegin', '<span class="material-symbols-outlined cf2-spin">progress_activity</span>')
    b.onclick = () => _choosePicture(name)
    return b
  }))
  const note = document.getElementById('f_pics_note'), why = _pics.clean?.failed || _pics.catalog?.failed
  note.textContent = why ? `${why}.` : ''
  note.style.display = why ? '' : 'none'
  const show = _pics[_pic]?.preview || _pics.mine?.preview
  if (show && document.getElementById('f_imagePreview').getAttribute('src') !== show) _showPreview(show)
}

// ── Open card form (add or edit) ───────────────────────────────────────────
export function openCardForm(cardId = null, formCtx = null, prefill = null) {
  const ctx = formCtx || (state.selectedPlayer ? 'player' : 'collection')
  let contextPlayer = null
  if (cardId) {
    const c = state.ALL_CARDS.find(x => x.id === cardId)
    if (c) contextPlayer = state.ALL_PLAYERS.find(p => p.id === c.Player)
  } else if (ctx === 'player') {
    contextPlayer = state.selectedPlayer
  }

  _formNo++
  const isEdit = !!cardId
  const editCard = isEdit ? state.ALL_CARDS.find(x => x.id === cardId) : null
  document.getElementById('cardFormTitle').innerText = isEdit ? 'Edit card' : 'Add card'
  document.getElementById('cardFormSub').innerText = editCard
    ? [contextPlayer?.Player, [editCard.Year, editCard.Set].filter(Boolean).join(' ') + (editCard.Number ? ` #${editCard.Number}` : '')].filter(Boolean).join(' · ')
    : contextPlayer && ctx === 'player' ? `For ${contextPlayer.Player || contextPlayer.id}` : prefill?.onNotThis ? 'Check the details, then add it' : 'Snap a photo and AI fills in the details'
  document.getElementById('f_cardId').value = cardId || ''

  const saveBtn = document.getElementById('btnSaveCard')
  saveBtn.disabled = false
  saveBtn.innerText = isEdit ? 'Save changes' : 'Add card'
  // Adding: "Add & next" takes Cancel's place (the ✕ closes the form)
  document.getElementById('cardFormSheet').classList.toggle('adding', !isEdit)
  document.getElementById('btnSaveNext').style.display = isEdit ? 'none' : ''
  document.getElementById('cancelCardFormBtn').style.display = isEdit ? '' : 'none'
  document.getElementById('f_owned').checked = editCard ? isOwned(editCard) : true
  _showError('f_player_field', false)
  document.querySelector('#cardFormSheet .cf2-scroll').scrollTop = 0

  // Photo always starts from this card's own image (or none) — never a
  // leftover preview from the last card opened
  _resetPictures()
  _showPreview(editCard ? getCleanImg(editCard['App Image']) : '')
  document.getElementById('f_fileInput').value = ''

  // Custom suggest dropdowns for Set and Manufacturer
  attachSuggest('f_set',          'f_set_suggest',          state.ALL_CARDS.map(c => c.Set))
  attachSuggest('f_manufacturer', 'f_manufacturer_suggest', state.ALL_CARDS.map(c => c.Manufacturer))

  attachSuggest('f_newteam',      'f_newteam_suggest',      state.ALL_CARDS.map(c => c.Team))

  // Populate player dropdown
  const playerSel   = document.getElementById('f_player')
  const sortedPlayers = [...state.ALL_PLAYERS].sort((a, b) => (a.Player || a.id).localeCompare(b.Player || b.id))
  const blankOpt    = ctx === 'collection' && !isEdit ? '<option value="">Select player...</option>' : ''
  playerSel.innerHTML = blankOpt + sortedPlayers.map(p => `<option value="${p.id}">${p.Player || p.id}</option>`).join('')
    + (isEdit ? '' : `<option value="${NEW_PLAYER}">New player…</option>`)
  document.getElementById('f_newplayer').value = ''
  document.getElementById('f_newteam').value = ''

  playerSel.value = contextPlayer && (isEdit || ctx === 'player') ? contextPlayer.id : ''
  _lockPlayer(ctx === 'player' && !!contextPlayer)
  document.getElementById('f_sport').value = '' // follows the player
  _showParallels([])
  _playerChanged()

  if (isEdit) {
    const c = editCard
    if (!c) return
    document.getElementById('f_year').value         = c.Year || ''
    document.getElementById('f_set').value          = c.Set || ''
    document.getElementById('f_number').value       = c.Number || ''
    document.getElementById('f_manufacturer').value = c.Manufacturer || ''
    document.getElementById('f_sport').value        = c.Sport || ''
    document.getElementById('f_team').value         = c.Team || ''
    _teamChanged()
    setGrading(c['Grading Company'] || 'Raw')
    document.getElementById('f_grade').value        = c.Grade || 'N/A'
    document.getElementById('f_price').value        = c.Price || ''
    document.getElementById('f_url').value          = c['Card Information'] || ''
    document.getElementById('f_serialnumber').value = c.SerialNumber || ''
    setFormFlag('rc',       c.RC       === true || c.RC       === 'true')
    setFormFlag('auto',     c.Auto     === true || c.Auto     === 'true')
    setFormFlag('mem',      c.Mem === true || c.Mem === 'true' || c.Patch === true || c.Patch === 'true')
    setFormFlag('numbered', c.Numbered === true || c.Numbered === 'true')
  } else {
    ;['f_year','f_set','f_number','f_manufacturer','f_price','f_url'].forEach(id => { document.getElementById(id).value = '' })
    setGrading('Raw')
    setFormFlag('rc', false); setFormFlag('auto', false)
    setFormFlag('mem', false); setFormFlag('numbered', false)
    document.getElementById('f_serialnumber').value = ''
    _newId              = doc(collection(db, 'Cards')).id
    _pendingCardsightId = null
    _pendingSlab        = null

    if (prefill) {
      _applyPrefill(prefill)
      if (prefill.photo) _setMine(prefill.photo)
      if (prefill.pictures) offerPictures(prefill.pictures)
    }
  }
  _copy = null
  _checkCopies()
  document.getElementById('f_tcdb_note').textContent = TCDB_HINT
  _offerTcdb()
  _onNotThis = prefill?.onNotThis || null
  document.getElementById('f_notthis').style.display = _onNotThis ? '' : 'none'

  _setPhotoStatus(prefill?.cardsightId ? 'matched' : 'idle')

  openSheet('cardFormSheet')
}

// ── Save card ──────────────────────────────────────────────────────────────
let _saving = false

// Everything needed to save, read from the form now, so the form can move on
// to the next card while this one is being saved
function _readForm() {
  const val = id => document.getElementById(id).value
  const id = val('f_cardId')
  let player = val('f_player'), newPlayer = null
  if (player === NEW_PLAYER) {
    const name = val('f_newplayer').trim(), known = findPlayer(name)
    player = known ? known.id : name.replaceAll('/', '-') // an id can't hold a slash
    if (!known) newPlayer = { Player: name, Sport: val('f_sport') }
  }
  const card = {
    Player:             player,
    Year:               val('f_year'),
    Set:                val('f_set'),
    Number:             val('f_number'),
    Manufacturer:       val('f_manufacturer'),
    Sport:              val('f_sport'),
    Team:               _team(),
    'Grading Company':  val('f_grading'),
    Grade:              val('f_grade'),
    Price:              val('f_price'),
    'Card Information': val('f_url'),
    RC:                 val('f_rc')       === 'true',
    Auto:               val('f_auto')     === 'true',
    Mem:                val('f_mem')      === 'true',
    Numbered:           val('f_numbered') === 'true',
    SerialNumber:       val('f_serialnumber'),
    Owned:              document.getElementById('f_owned').checked,
  }
  if (id) card.Patch = deleteField()
  else {
    card['App Image'] = ''
    card.Added = Date.now()
    if (_pendingCardsightId) card.CardsightId = _pendingCardsightId
    if (_pendingSlab?.company === card['Grading Company']) Object.assign(card, _pendingSlab.fields)
  }
  return {
    id: id || _newId, card, newPlayer,
    file: _pics[_pic]?.file || _pics.mine?.file,
    later: _wanted,
  }
}

async function _save({ id, card, newPlayer, file, later }) {
  // The photo uploads in the background and fills in 'App Image' when done
  if (file) await savePhoto('Cards', id, 'App Image', 'cards', file)
  await Promise.all([
    newPlayer && setDoc(doc(db, 'Players', card.Player), newPlayer, { merge: true }),
    setDoc(doc(db, 'Cards', id), card, { merge: true }),
  ])
  // Saved before the chosen picture was ready: swap it in when it is
  later?.then(pic => pic && savePhoto('Cards', id, 'App Image', 'cards', pic.file)).catch(e => console.error('Picture:', e))
}

/** `next({ name, card })`: go on to the next card straight away, called within
 *  the tap itself (a browser only opens the camera from a tap) */
export async function saveCard(next = null) {
  if (_saving) return

  // Every card belongs to a player
  const player = document.getElementById('f_player').value
  if (!player || (player === NEW_PLAYER && !document.getElementById('f_newplayer').value.trim())) {
    _showError('f_player_field', true)
    document.getElementById('f_player_field').scrollIntoView({ behavior: 'smooth', block: 'center' })
    return
  }
  const job = _readForm()

  if (next) {
    closeAllForms()
    const save = () => _save(job).catch(e => {
      console.error('saveCard error:', e)
      showUndo(`Couldn't save ${[job.card.Year, job.card.Set].filter(Boolean).join(' ') || 'the card'}`, save, { label: 'Try again', timeout: 60_000 })
    })
    save()
    next({ name: job.newPlayer?.Player || state.playerName(job.card), card: job.card })
    return
  }

  _saving = true
  const saveBtn   = document.getElementById('btnSaveCard')
  const idleLabel = document.getElementById('f_cardId').value ? 'Save changes' : 'Add card'
  saveBtn.disabled = true
  saveBtn.innerText = 'Saving…'
  let failed = false
  try {
    await _save(job)
    closeAllForms()
  } catch (e) {
    console.error('saveCard error:', e)
    failed = true
  } finally {
    _saving = false
    saveBtn.disabled = false
    saveBtn.innerText = failed ? `Couldn't save. Try again` : idleLabel
  }
}

// ── File preview ───────────────────────────────────────────────────────────
let _identifying = false
export function handleFileSelect(input) {
  const file = input.files[0]
  if (!file) return

  _setMine(file)
  if (!_identifying) _setPhotoStatus('idle')

  // Auto-identify only when adding a new card
  if (!document.getElementById('f_cardId').value) {
    _identifying = true
    _identifyAndPrefill(file).finally(() => { _identifying = false })
  } else offerPictures({ clean: () => cleanPhoto(file), auto: false }) // on tapping "Cleaned up"
}
