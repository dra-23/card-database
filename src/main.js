import './style.css'
import { initTheme, getThemePref, setThemePref } from './theme.js'
import { auth, signInWithGoogle, signOutUser, onAuthStateChanged } from './firebase.js'
import { renderShell } from './shell.js'
import * as state from './state.js'
import { initRouter, route, go, closeLayer, closeTopOverlay, registerOverlay } from './router.js'
import { paintRoute, initPageSwipe, initStatusBar, switchPage } from './layout.js'
import { attachFormDismissGesture, initCardPaneGestures, initHideOnScroll, initFastScroll, initCardLongPress, closeAllForms } from './gestures.js'
import { renderGallery, initGallery, showPlayer, paintPlayerHeader, renderDetail, initCardListDelegation } from './pages/players.js'
import { renderCollectionView } from './pages/collection.js'
import { renderGradedView } from './pages/graded.js'
import { renderStats } from './pages/stats.js'
import { showCard, navigateCard, refreshCurrentCardPanel } from './components/card-detail.js'
import { initGradeDropdown, openCardForm, saveCard, handleFileSelect, setFormFlag, initCardForm } from './components/card-form.js'
import { openPlayerForm, savePlayer, handlePlayerFileSelect, createPlayerEditSheet, openPlayerEditMenu, closePlayerEdit } from './components/player-forms.js'
import { createOverflowMenu, openRowMenu, showDeleteConfirm } from './components/overflow-menu.js'
import { openPSASheet, closePSASheet, fetchPopulation, savePSAData, scanSlab, pickSlabPhoto, removeSlabPhoto } from './components/psa-sheet.js'
import { openCardSearch, closeCardSearch, initCardSearch, nextCard } from './components/card-search.js'
import { openLightbox, closeLightbox, isLightboxOpen, initLightbox } from './components/lightbox.js'
import { openBadgePicker, closeBadgePicker, initBadgePicker } from './components/badge-picker.js'
import { closeCardsightLink, initCardsightLink } from './components/cardsight-link.js'
import { initCardsightUsage } from './components/cardsight-usage.js'
import { initPhotos } from './photos.js'
import { initUpdates } from './components/update-bar.js'
import { initOffline } from './components/offline.js'
import { initImagePlaceholders, initChoiceChips, isOwned, isWanted } from './utils.js'

// ── Apply theme before first paint ─────────────────────────────────────────
initTheme()

// ── Render app shell HTML first ────────────────────────────────────────────
renderShell()

// ── PWA native feel ────────────────────────────────────────────────────────
const _isPWA = () => window.matchMedia('(display-mode: standalone)').matches

if (_isPWA()) {
  document.body.classList.add('pwa')

  document.addEventListener('contextmenu', e => {
    if (e.shiftKey) return
    if (e.target.closest('a, img, video, audio, textarea:not([disabled]), input[type="text"]:not([disabled]), input[type="search"]:not([disabled])')) return
    if (window.getSelection()?.toString().length > 0) return
    e.preventDefault()
  })
}

// ── Auth flow ──────────────────────────────────────────────────────────────
const authScreen = document.getElementById('auth-screen')

document.getElementById('signInBtn').addEventListener('click', signInWithGoogle)

initImagePlaceholders()

// Profile buttons (top bars and the nav rail) show the signed-in Google photo
// instead of the generic person icon — the icon stays if there's no photo or
// it fails to load
function _showProfileAvatar(user) {
  if (!user?.photoURL) return
  const swap = (iconEl, className) => {
    if (!iconEl) return
    const img = document.createElement('img')
    img.className = className
    img.alt = ''
    img.referrerPolicy = 'no-referrer'
    img.onload = () => iconEl.replaceWith(img)
    img.src = user.photoURL
  }
  document.querySelectorAll('.top-bar-icon-btn[data-page="stats"] .material-symbols-outlined')
    .forEach(icon => swap(icon, 'top-bar-avatar'))
  swap(document.querySelector('#rail-stats .material-symbols-outlined'), 'rail-avatar')
}

onAuthStateChanged(auth, user => {
  if (user) {
    authScreen.style.display = 'none'
    document.body.classList.add('signed-in')
    _showProfileAvatar(user)
    startApp()
  } else {
    authScreen.style.display = 'flex'
    document.body.classList.remove('signed-in')
  }
})

initUpdates() // on the sign-in screen too

// ── App startup ────────────────────────────────────────────────────────────
let _appStarted = false

function startApp() {
  if (_appStarted) return
  _appStarted = true

  // Firestore
  initPhotos().then(state.subscribeFirestore)
  initOffline()
  initCardsightUsage()
  state.on('players:updated', _onDataChanged)
  state.on('cards:updated', _onDataChanged)

  // Overlays & dynamic elements
  createOverflowMenu()
  createPlayerEditSheet()

  // Forms
  initGradeDropdown()
  wireFormButtons()
  wireNavButtons()
  wireSearchInputs()
  wireFilterChips()
  wireCollectionSort()
  wireEmptyStateActions()

  // Gestures
  initCardPaneGestures()
  attachFormDismissGesture('cardSearchSheet', closeAllForms)
  attachFormDismissGesture('cardFormSheet',   closeAllForms)
  attachFormDismissGesture('playerFormSheet', closeAllForms)
  attachFormDismissGesture('psaSheet',        closePSASheet)
  attachFormDismissGesture('cardsightLinkSheet', closeCardsightLink)
  initCardsightLink()
  attachFormDismissGesture('badgePickerSheet', closeBadgePicker)
  initBadgePicker()
  initCardSearch()
  initLightbox()

  initFastScroll(document.getElementById('detailScrollBody'),     document.getElementById('detailFastScroll'))
  initFastScroll(document.getElementById('collectionScrollBody'), document.getElementById('collFastScroll'))
  initCardListDelegation()
  initGallery()
  initCardLongPress()
  initHideOnScroll()
  initPageSwipe()

  // Sign out (nav rail button)
  document.getElementById('signOutBtn')?.addEventListener('click', signOutUser)

  // Settings page (full-screen push)
  function openSettingsPage() {
    const pref = getThemePref()
    document.querySelectorAll('#settingsThemeSegmented .theme-seg-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.pref === pref)
    })
    document.getElementById('settings-page').classList.add('open')
  }
  function closeSettingsPage() {
    document.getElementById('settings-page').classList.remove('open')
  }
  function _syncRailThemeBtn() {
    const isDark = document.documentElement.dataset.theme === 'dark'
    const icon = document.getElementById('railThemeIcon')
    if (icon) icon.textContent = isDark ? 'light_mode' : 'dark_mode'
    document.getElementById('railThemeToggle')?.classList.toggle('active', isDark)
  }
  _syncRailThemeBtn()

  document.getElementById('railThemeToggle')?.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
    setThemePref(next)
    document.querySelectorAll('#settingsThemeSegmented .theme-seg-btn').forEach(b =>
      b.classList.toggle('active', b.dataset.pref === next)
    )
    _syncRailThemeBtn()
    if (state.currentPage === 'stats') renderStats()
  })

  document.getElementById('settingsBtn')?.addEventListener('click', openSettingsPage)
  document.getElementById('settingsPageBack')?.addEventListener('click', closeSettingsPage)
  document.getElementById('settingsSignOutBtn')?.addEventListener('click', signOutUser)
  document.querySelectorAll('#settingsThemeSegmented .theme-seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      setThemePref(btn.dataset.pref)
      document.querySelectorAll('#settingsThemeSegmented .theme-seg-btn').forEach(b =>
        b.classList.toggle('active', b.dataset.pref === btn.dataset.pref)
      )
      _syncRailThemeBtn()
      if (state.currentPage === 'stats') renderStats()
    })
  })

  // + in the bottom bar
  const _fabAction = () => {
    if (state.selectedPlayer) openCardSearch('player')
    else if (state.currentPage === 'players') openPlayerForm()
    else openCardSearch('collection')
  }
  document.getElementById('nav-fab')?.addEventListener('click', _fabAction)

  document.getElementById('globalScrim').addEventListener('click', closeTopOverlay)
  document.getElementById('card-scrim').addEventListener('click', closeLayer)

  // Bottom to top, the order Back closes them in
  ;[
    ['settings-page',      closeSettingsPage],
    ['playerFormSheet',    closeAllForms],
    ['playerEditSheet',    closePlayerEdit],
    ['cardSearchSheet',    closeCardSearch],
    ['cardFormSheet',      closeAllForms],
    ['psaSheet',           closePSASheet],
    ['cardsightLinkSheet', closeCardsightLink],
    ['badgePickerSheet',   closeBadgePicker],
    ['imgLightbox',        closeLightbox],
  ].forEach(([id, close]) => registerOverlay(id, close))

  // Expose hooks for gestures module
  window._openBadgePicker    = openBadgePicker
  window._openLightbox       = openLightbox
  window._navigateCard       = navigateCard
  window._openRowMenu        = openRowMenu
  window._confirmDeleteCard  = showDeleteConfirm
  window._openCardForm       = openCardForm
  window._openPlayerEditMenu = openPlayerEditMenu
  window._openPSASheet       = openPSASheet

  initStatusBar()
  initRouter(applyRoute)

  // Opened from a home screen shortcut (public/manifest.json)
  const want = new URLSearchParams(location.search).get('go')
  if (want) history.replaceState(history.state, '', location.pathname + location.hash)
  if (want === 'scan') openCardSearch('collection')
  if (want === 'search') document.getElementById('collSearchInput').focus({ preventScroll: true }) // else the browser moves the pages sideways
}

// ── Showing the current route ──────────────────────────────────────────────
// What's on screen now: the route, minus any player or card that turns out
// not to exist (deleted, or a stale link).
let _shown = { tab: null, player: null, card: null }

function applyRoute(next, prev, { pop = false } = {}) {
  const loaded = state.playersLoaded && state.cardsLoaded
  const player = next.player && state.ALL_PLAYERS.find(p => p.id === next.player)
  const card   = next.card && state.cardsLoaded && state.ALL_CARDS.some(c => c.id === next.card)
  const view = {
    tab:    next.tab,
    // Until the data is in, take the address's word for the player so a
    // refresh doesn't flash the gallery first
    player: player ? player.id : loaded ? null : next.player,
    card:   card ? next.card : null,
  }
  const was = _shown
  _shown = view

  paintRoute(view)
  state.setCurrentPage(view.tab)

  if (view.player !== was.player || (player && !state.selectedPlayer)) {
    if (player || !view.player) showPlayer(player || null, { fresh: !pop })
    else document.getElementById('playerName').innerText = view.player
  }
  if (view.card !== was.card) showCard(view.card, view.tab === 'players' ? 'player' : view.tab)
  if (view.tab !== was.tab) _renderPage(view.tab, { entering: true })
}

// Collection and Graded are only rebuilt when their cards have changed since
// they were last drawn; otherwise coming back to them is instant and keeps
// the scroll position.
const _stale = { collection: true, graded: true }

function _renderPage(tab, { entering = false } = {}) {
  if (!state.cardsLoaded) return
  if (tab === 'stats') renderStats({ animate: entering })
  if (!_stale[tab]) return
  _stale[tab] = false
  if (tab === 'collection') renderCollectionView({ keepPlace: true })
  if (tab === 'graded')     renderGradedView({ keepPlace: true })
}

function _onDataChanged() {
  if (!state.playersLoaded || !state.cardsLoaded) return
  updateOwnedCount()
  renderGallery()
  _stale.collection = _stale.graded = true
  const wasPlayer = _shown.player && state.selectedPlayer, wasCard = _shown.card
  applyRoute(route, route, { pop: true })
  // Already open and still there: refresh in place
  if (wasPlayer && state.selectedPlayer) {
    const fresh = state.ALL_PLAYERS.find(p => p.id === _shown.player)
    state.setSelectedPlayer(fresh)
    paintPlayerHeader(fresh)
    renderDetail(fresh, { keepPlace: true })
  }
  if (wasCard && _shown.card === wasCard) refreshCurrentCardPanel()
  _renderPage(_shown.tab)
}

function updateOwnedCount() {
  const count = state.collShowWishlistOnly
    ? state.ALL_CARDS.filter(isWanted).length
    : state.ALL_CARDS.filter(isOwned).length
  const n = (count, word) => `${count.toLocaleString()} ${word}${count === 1 ? '' : 's'}`
  document.getElementById('totalOwnedCounter').innerText = `${n(state.ALL_PLAYERS.length, 'player')} · ${n(count, state.collShowWishlistOnly ? 'unsleevd card' : 'card')}`
}

// ── Wire nav buttons ───────────────────────────────────────────────────────
function wireNavButtons() {
  document.querySelectorAll('button[data-page]').forEach(btn => {
    btn.addEventListener('click', () => switchPage(btn.dataset.page, { link: false }))
  })

  // Wide FABs
  document.getElementById('addPlayerFab')?.addEventListener('click',   () => openPlayerForm())
  document.getElementById('addCardCollFab')?.addEventListener('click', () => openCardSearch('collection'))
  document.getElementById('addCardDetailFab')?.addEventListener('click', () => openCardSearch('player'))

  // Back button in player detail
  ;['playerBackBtn', 'barBackBtn'].forEach(id => document.getElementById(id)?.addEventListener('click', () => {
    // With a card open beside the list this still means "leave this player"
    if (route.card) go({ tab: 'players' })
    else closeLayer()
  }))
}

// ── Wire form buttons ──────────────────────────────────────────────────────
function wireFormButtons() {
  document.getElementById('btnSaveCard')?.addEventListener('click', () => saveCard())
  document.getElementById('btnSaveNext')?.addEventListener('click', () => saveCard(nextCard))
  document.getElementById('btnSavePlayer')?.addEventListener('click', savePlayer)
  initChoiceChips()
  initCardForm()
  document.getElementById('pf_name')?.addEventListener('input', () => document.getElementById('pf_name_field')?.classList.remove('has-error'))
  document.getElementById('btnLookupPop')?.addEventListener('click', fetchPopulation)
  document.getElementById('btnScanSlab')?.addEventListener('click', scanSlab)
  document.getElementById('psaSheet')?.addEventListener('click', e => {
    const pick = e.target.closest('[data-slab-photo]')
    if (pick) return pickSlabPhoto(pick.dataset.slabPhoto)
    const rm = e.target.closest('[data-slab-photo-remove]')
    if (rm) removeSlabPhoto(rm.dataset.slabPhotoRemove)
  })
  document.getElementById('btnSavePSA')?.addEventListener('click', savePSAData)
  document.getElementById('cancelPSABtn')?.addEventListener('click', closePSASheet)
  document.getElementById('cancelCardFormBtn')?.addEventListener('click', closeAllForms)
  document.querySelectorAll('[data-close-forms]').forEach(b => b.addEventListener('click', () => closeAllForms()))
  document.getElementById('cancelPlayerFormBtn')?.addEventListener('click', closeAllForms)
  document.getElementById('selectPhotoBtn')?.addEventListener('click', () => document.getElementById('f_fileInput').click())
  document.getElementById('f_fileInput')?.addEventListener('change', e => handleFileSelect(e.target))
  document.getElementById('pf_selectMainBtn')?.addEventListener('click', () => document.getElementById('pf_mainFileInput').click())
  document.getElementById('pf_selectBannerBtn')?.addEventListener('click', () => document.getElementById('pf_bannerFileInput').click())
  document.getElementById('pf_mainFileInput')?.addEventListener('change', e => handlePlayerFileSelect(e.target, 'pf_mainImgPreview', 'pf_mainImgPlaceholder'))
  document.getElementById('pf_bannerFileInput')?.addEventListener('change', e => handlePlayerFileSelect(e.target, 'pf_bannerImgPreview', 'pf_bannerImgPlaceholder'))
  document.getElementById('f_rc_btn')?.addEventListener('click',       () => setFormFlag('rc',       document.getElementById('f_rc').value       !== 'true'))
  document.getElementById('f_auto_btn')?.addEventListener('click',     () => setFormFlag('auto',     document.getElementById('f_auto').value     !== 'true'))
  document.getElementById('f_mem_btn')?.addEventListener('click',      () => setFormFlag('mem',      document.getElementById('f_mem').value      !== 'true'))
  document.getElementById('f_numbered_btn')?.addEventListener('click', () => setFormFlag('numbered', document.getElementById('f_numbered').value !== 'true'))
}

// ── Wire search inputs ─────────────────────────────────────────────────────
function wireSearchInputs() {
  const bind = (inputId, clearId, onInput) => {
    const input = document.getElementById(inputId)
    const clear = document.getElementById(clearId)
    if (!input) return
    input.addEventListener('input', () => {
      if (clear) clear.classList.toggle('visible', input.value.length > 0)
      onInput(input.value)
    })
    input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur() })
    // Pressing it doesn't take the focus, so a box being typed in stays open
    clear?.addEventListener('mousedown', e => e.preventDefault())
    clear?.addEventListener('click', () => {
      if (!input.value) return input.blur() // nothing to clear: close the box
      input.value = ''
      clear.classList.remove('visible')
      onInput('')
    })
  }
  bind('cardSearchInput', 'cardSearchClear', v => { state.setCardSearchQuery(v); if (state.selectedPlayer) renderDetail(state.selectedPlayer) })
  bind('collSearchInput', 'collSearchClear', v => { state.setCollSearchQuery(v); renderCollectionView() })
  bind('gradedSearchInput', 'gradedSearchClear', v => { state.setGradedSearchQuery(v); renderGradedView() })
}

// ── Filter chips ───────────────────────────────────────────────────────────
// Each filter is a chip that toggles with one tap; "Clear" appears at the end
// of the row while any are on. See .filter-chips in shell.js / style.css.
function _wireChipRow(rowId, filters, render) {
  const row = document.getElementById(rowId)
  if (!row) return { set() {} }
  const sync = () => {
    let active = 0
    row.querySelectorAll('[data-chip]').forEach(chip => {
      const on = !!filters[chip.dataset.chip]?.get()
      chip.classList.toggle('on', on)
      chip.setAttribute('aria-pressed', on)
      if (on) active++
    })
    row.classList.toggle('has-active', active > 0)
  }
  row.addEventListener('click', e => {
    const chip = e.target.closest('[data-chip]')
    if (chip) {
      filters[chip.dataset.chip]?.toggle()
    } else if (e.target.closest('.fchip-clear')) {
      Object.values(filters).forEach(f => { if (f.get()) f.toggle() })
    } else return
    sync()
    render()
  })
  sync()
  // Set exactly these filters on (everything else off)
  return {
    set(keys) {
      Object.entries(filters).forEach(([key, f]) => { if (f.get() !== keys.includes(key)) f.toggle() })
      sync()
    },
  }
}

const _chipRows = {}

function _clearSearch(inputId, clearId, setQuery) {
  const input = document.getElementById(inputId)
  if (input) input.value = ''
  document.getElementById(clearId)?.classList.remove('visible')
  setQuery('')
}

// "Clear filters" buttons on empty list states (utils.js → emptyStateHTML)
function wireEmptyStateActions() {
  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-empty-clear]')
    if (!btn) return
    const scope = btn.dataset.emptyClear
    if (scope === 'collection') {
      _chipRows.coll?.set([])
      _clearSearch('collSearchInput', 'collSearchClear', state.setCollSearchQuery)
      updateOwnedCount()
      renderCollectionView()
    } else if (scope === 'detail') {
      _chipRows.detail?.set([])
      _clearSearch('cardSearchInput', 'cardSearchClear', state.setCardSearchQuery)
      if (state.selectedPlayer) renderDetail(state.selectedPlayer)
    } else if (scope === 'graded') {
      _clearSearch('gradedSearchInput', 'gradedSearchClear', state.setGradedSearchQuery)
      renderGradedView()
    }
  })
}

// ── Collection sort menu ───────────────────────────────────────────────────
const COLL_SORTS = [
  ['year',  'Year',        'calendar_month'],
  ['added', 'Recently added', 'schedule'],
  ['set',   'Set',         'layers'],
  ['sport', 'Sport',       'sports_baseball'],
  ['value', 'Value',       'payments'],
  ['paid',  'Price paid',  'sell'],
  ['gain',  'Gain / Loss', 'trending_up'],
]
const SORT_KEY = 'sleevd.collSort'

function wireCollectionSort() {
  const btn  = document.getElementById('collSortBtn')
  const menu = document.getElementById('collSortMenu')
  const label = document.getElementById('collSortLabel')
  if (!btn || !menu) return

  // Remembered per device — a convenience, so failures just fall back to Year
  try {
    const saved = localStorage.getItem(SORT_KEY)
    if (COLL_SORTS.some(([k]) => k === saved)) state.setCollSortBy(saved)
  } catch {}

  const sync = () => {
    const cur = state.collSortBy || 'year'
    label.textContent = (COLL_SORTS.find(([k]) => k === cur) || COLL_SORTS[0])[1]
    menu.innerHTML = COLL_SORTS.map(([k, name, icon]) => `
      <button type="button" class="sort-menu-opt${k === cur ? ' on' : ''}" role="menuitemradio" aria-checked="${k === cur}" data-sort="${k}">
        <span class="material-symbols-outlined">${icon}</span><span class="sort-menu-label">${name}</span><span class="material-symbols-outlined sort-menu-check">check</span>
      </button>`).join('')
  }
  const close = () => {
    if (!menu.classList.contains('open')) return
    menu.classList.remove('open')
    btn.setAttribute('aria-expanded', 'false')
  }
  const open = () => {
    sync()
    const r = btn.getBoundingClientRect()
    menu.style.left = Math.max(8, Math.min(r.left, innerWidth - 220)) + 'px'
    menu.style.top  = (r.bottom + 6) + 'px'
    menu.classList.add('open')
    btn.setAttribute('aria-expanded', 'true')
  }

  btn.addEventListener('click', e => { e.stopPropagation(); menu.classList.contains('open') ? close() : open() })
  menu.addEventListener('click', e => {
    const opt = e.target.closest('[data-sort]')
    if (!opt) return
    state.setCollSortBy(opt.dataset.sort)
    try { localStorage.setItem(SORT_KEY, opt.dataset.sort) } catch {}
    sync()
    close()
    renderCollectionView()
    document.getElementById('collectionScrollBody')?.scrollTo({ top: 0 })
  })
  document.addEventListener('click', e => { if (!menu.contains(e.target) && e.target !== btn) close() })
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close() })
  document.addEventListener('scroll', e => { if (!menu.contains(e.target)) close() }, true)
  addEventListener('resize', close)
  sync()
}

function wireFilterChips() {
  const flag = (get, set) => ({ get, toggle: () => set(!get()) })

  const coll = _chipRows.coll = _wireChipRow('collFilterChips', {
    collWishlist: flag(() => state.collShowWishlistOnly, state.setCollShowWishlistOnly),
    collFavorite: flag(() => state.collShowFavoriteOnly, state.setCollShowFavoriteOnly),
    collGraded:   flag(() => state.collShowGradedOnly,   state.setCollShowGradedOnly),
    collRC:       flag(() => state.collFilterRC,         state.setCollFilterRC),
    collAuto:     flag(() => state.collFilterAuto,       state.setCollFilterAuto),
    collMem:      flag(() => state.collFilterMem,        state.setCollFilterMem),
    collNumbered: flag(() => state.collFilterNumbered,   state.setCollFilterNumbered),
    collSold:     flag(() => state.collShowSoldOnly,     state.setCollShowSoldOnly),
    collPick:     { get: () => !!state.collPick, toggle: () => state.setCollPick(null) }, // turned on below
  }, () => { updateOwnedCount(); renderCollectionView() })

  // Profile's numbers jump here with exactly the given filters applied, or
  // with a pick: { label, test }
  window._showCollectionFiltered = (keys, pick = null) => {
    if (pick) document.getElementById('collPickLabel').textContent = pick.label
    state.setCollPick(pick)
    coll.set(pick ? [...keys, 'collPick'] : keys)
    _clearSearch('collSearchInput', 'collSearchClear', state.setCollSearchQuery)
    document.getElementById('collFilterChips').scrollLeft = 0
    updateOwnedCount()
    _stale.collection = true
    document.getElementById('collectionScrollBody').scrollTop = 0
    switchPage('collection')
  }

  _chipRows.detail = _wireChipRow('detailFilterChips', {
    wishlist: flag(() => state.showWishlistOnly,   state.setShowWishlistOnly),
    favorite: flag(() => state.showFavoriteOnly,   state.setShowFavoriteOnly),
    graded:   flag(() => state.showGradedOnly,     state.setShowGradedOnly),
    rc:       flag(() => state.detailFilterRC,     state.setDetailFilterRC),
    auto:     flag(() => state.detailFilterAuto,   state.setDetailFilterAuto),
    mem:      flag(() => state.detailFilterMem,    state.setDetailFilterMem),
    numbered: flag(() => state.detailFilterNumbered, state.setDetailFilterNumbered),
  }, () => { if (state.selectedPlayer) renderDetail(state.selectedPlayer) })
}
