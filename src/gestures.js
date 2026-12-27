import { sheetTransformY, isSidePanel, isWide, vibrate } from './utils.js'
import { closeLayer } from './router.js'
import * as state from './state.js'

// ── Sheet open/close helpers ───────────────────────────────────────────────
// The `open` class is all a sheet needs: style.css animates it, and router.js
// watches it to show the scrim and make Back close it.
export function openSheet(id) {
  const sheet = document.getElementById(id)
  if (!sheet) return
  sheet.style.transition = sheet.style.transform = ''
  sheet.classList.add('open')
}

export function closeSheet(id) {
  const sheet = document.getElementById(id)
  if (!sheet) return
  sheet.style.transition = sheet.style.transform = ''
  sheet.classList.remove('open')
}

export function closeAllForms() {
  ;['cardSearchSheet', 'cardFormSheet', 'playerFormSheet', 'psaSheet', 'playerEditSheet'].forEach(closeSheet)
}

// ── Card pane gestures ─────────────────────────────────────────────────────
// Swipe sideways for the previous/next card; while the pane is a sheet, drag
// down from the top to close it.
export function initCardPaneGestures() {
  const pane  = document.getElementById('card-pane')
  const panel = document.getElementById('card-panel')
  const hintL = document.getElementById('swipeHint')
  const hintR = document.getElementById('swipeHintRight')
  let s = null

  const hints = (l, r) => { hintL.style.opacity = l ? '1' : '0'; hintR.style.opacity = r ? '1' : '0' }
  const settle = () => {
    hints(false, false)
    if (panel.style.transform) {
      const from = panel.style.transform
      panel.style.transform = ''
      panel.animate([{ transform: from }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' })
    }
    pane.style.transition = ''
    pane.style.transform = ''
  }

  pane.addEventListener('touchstart', e => {
    if (e.touches.length > 1 || !state.currentCardId) { s = null; settle(); return }
    // The same-set strip scrolls sideways itself
    if (e.target.closest('.set-strip')) { s = null; return }
    const t = e.touches[0]
    s = { x: t.clientX, y: t.clientY, dx: 0, dy: 0, top: panel.scrollTop, locked: null }
  }, { passive: true })

  pane.addEventListener('touchmove', e => {
    if (!s) return
    s.dx = e.touches[0].clientX - s.x
    s.dy = e.touches[0].clientY - s.y
    const ax = Math.abs(s.dx), ay = Math.abs(s.dy)
    if (!s.locked) {
      if (ax > 10 && ax > ay * 1.5) s.locked = 'x'
      else if (ay > 10) s.locked = !isWide() && s.dy > 0 && s.top <= 0 ? 'y' : 'scroll'
      else return
    }
    if (s.locked === 'scroll') return
    if (e.cancelable) e.preventDefault()
    if (s.locked === 'x') {
      const { prev, next } = state.cardNeighbours()
      const blocked = s.dx > 0 ? !prev : !next
      panel.style.transform = `translateX(${blocked ? s.dx * 0.2 : s.dx}px)`
      hints(s.dx > 40 && prev, s.dx < -40 && next)
    } else {
      pane.style.transition = 'none'
      pane.style.transform = `translateY(${Math.max(0, s.dy)}px)`
    }
  }, { passive: false })

  pane.addEventListener('touchend', () => {
    if (!s) return
    const { locked, dx, dy } = s
    s = null
    if (locked === 'x' && Math.abs(dx) > Math.min(120, pane.clientWidth * 0.3)) {
      const { prev, next } = state.cardNeighbours()
      if (dx < 0 ? next : prev) { hints(false, false); window._navigateCard?.(dx < 0 ? 'next' : 'prev'); return }
    }
    if (locked === 'y' && dy > 150) {
      // Stays where the finger left it; closing the card slides it the rest
      pane.style.transition = ''
      closeLayer()
      return
    }
    settle()
  })
  pane.addEventListener('touchcancel', () => { s = null; settle() }, { passive: true })
}

// ── Form dismiss gesture (swipe down) ─────────────────────────────────────
// Pointer Events (not Touch Events) so this responds to mouse/trackpad drags
// too, not just touch — a plain click-drag previously did nothing but select
// page text, since nothing was listening for mouse input at all.
export function attachFormDismissGesture(sheetId, dismissFn) {
  const sheet  = document.getElementById(sheetId)
  if (!sheet) return
  const handle = sheet.querySelector('.sheet-handle')
  const body   = sheet.querySelector('.sheet-body')
  const fs = { active: false, startY: 0, lastY: 0, startedOnHandle: false, pointerId: null }

  function onStart(clientY, fromHandle, pointerId) {
    if (!sheet.classList.contains('open')) return
    // Right-side panels (tablet+) close with Cancel / ✕ / the scrim instead —
    // a downward drag on a sideways-sliding panel would just snap it shut
    if (isSidePanel(sheet)) return
    fs.active = true; fs.startedOnHandle = fromHandle; fs.pointerId = pointerId
    fs.startY = clientY; fs.lastY = clientY
    sheet.style.transition = 'none'
  }
  function onMove(clientY) {
    if (!fs.active) return
    fs.lastY = clientY
    const dy = clientY - fs.startY
    const atTop = !body || body.scrollTop <= 0
    if (dy > 0 && (fs.startedOnHandle || atTop)) {
      const dampened = dy < 80 ? dy : 80 + (dy - 80) * 0.35
      sheet.style.transform = sheetTransformY(dampened, sheet)
    } else if (dy <= 0) {
      sheet.style.transform = sheetTransformY(0, sheet)
    }
  }
  function onEnd() {
    if (!fs.active) return
    fs.active = false
    const dy = fs.lastY - fs.startY
    const atTop = !body || body.scrollTop <= 0
    sheet.style.transition = 'transform 0.35s cubic-bezier(0.1, 0.7, 0.1, 1)'
    if (dy > 110 && (fs.startedOnHandle || atTop)) {
      sheet.style.transform = sheetTransformY('100%', sheet)
      setTimeout(() => { dismissFn() }, 320)
    } else {
      sheet.style.transform = sheetTransformY(0, sheet)
    }
  }
  // Ignore non-primary mouse buttons (right/middle-click drags); touch and
  // pen pointers report button -1 on down and are always allowed through.
  const isPrimary = e => e.pointerType !== 'mouse' || e.button === 0

  if (handle) handle.addEventListener('pointerdown', e => { if (isPrimary(e)) onStart(e.clientY, true, e.pointerId) })
  if (body)   body.addEventListener('pointerdown',   e => { if (isPrimary(e) && body.scrollTop <= 0) onStart(e.clientY, false, e.pointerId) })

  // Tracked on window, not the sheet itself, so the drag keeps following the
  // pointer even if it strays outside the sheet's bounds mid-gesture — same
  // robustness setPointerCapture was meant to give, without it: capturing a
  // touch-sourced pointer turned out to disrupt how later touches on the
  // page routed on some real mobile browsers (a tap anywhere in the sheet
  // would leave subsequent taps outside it, and the swipe gesture itself,
  // unresponsive until the page reloaded).
  window.addEventListener('pointermove', e => {
    if (!fs.active || e.pointerId !== fs.pointerId) return
    const dy = e.clientY - fs.startY
    const atTop = !body || body.scrollTop <= 0
    if (dy > 8 && (fs.startedOnHandle || atTop) && e.cancelable) e.preventDefault()
    onMove(e.clientY)
  }, { passive: false })
  window.addEventListener('pointerup',     e => { if (e.pointerId === fs.pointerId) onEnd() })
  window.addEventListener('pointercancel', e => { if (e.pointerId === fs.pointerId) onEnd() })
}

// ── Hide bars while scrolling down ─────────────────────────────────────────
// Scrolling down adds `bar-hidden` to that list and `nav-hidden` to <body>;
// scrolling up, or being near the top, removes them. Whether anything really
// hides is up to style.css: only phones and very short windows need the room.
// Neither changes height: that would shift the content, fire another scroll
// event and loop.
export function initHideOnScroll() {
  const HIDE_DELTA = 8, MIN_SCROLL = 40, IDLE_REVEAL_MS = 900
  let idle = null

  document.querySelectorAll('.scroll-body').forEach(el => {
    let last = el.scrollTop, ticking = false
    el.addEventListener('scroll', () => {
      if (ticking) return
      ticking = true
      requestAnimationFrame(() => {
        ticking = false
        const top = el.scrollTop, dy = top - last
        last = top
        const hide = top > MIN_SCROLL && dy > HIDE_DELTA
        const show = top <= MIN_SCROLL || dy < -HIDE_DELTA
        if (!hide && !show) return
        el.classList.toggle('bar-hidden', hide)
        document.body.classList.toggle('nav-hidden', hide)
        clearTimeout(idle)
        idle = setTimeout(() => document.body.classList.remove('nav-hidden'), IDLE_REVEAL_MS)
      })
    }, { passive: true })
  })
}

// ── Fast-scroll bar ─────────────────────────────────────────────────────────
export function initFastScroll(scrollEl, barEl) {
  if (!scrollEl || !barEl) return
  const thumb = barEl.querySelector('.fast-scroll-thumb')
  let dragging = false, barTop = 0, barH = 0

  function reposition() {
    const sr = scrollEl.getBoundingClientRect()
    const pr = barEl.parentElement.getBoundingClientRect()
    const under = parseFloat(getComputedStyle(scrollEl).scrollPaddingTop) || 0 // behind the status bar
    barTop = sr.top + under; barH = sr.height - under
    barEl.style.top    = (barTop - pr.top) + 'px'
    barEl.style.height = barH + 'px'
  }
  function updateThumb() {
    const { scrollTop, scrollHeight, clientHeight } = scrollEl
    if (scrollHeight <= clientHeight + 2) { barEl.classList.remove('scrollable'); return }
    barEl.classList.add('scrollable')
    const thumbH = thumb.offsetHeight
    const track  = barH - thumbH
    thumb.style.top = ((scrollTop / (scrollHeight - clientHeight)) * track) + 'px'
  }

  let _lastHapticTop = -999
  function moveDrag(clientY) {
    const thumbH = thumb.offsetHeight, track = barH - thumbH
    const relY = Math.max(0, Math.min(clientY - barTop - thumbH / 2, track))
    const { scrollHeight, clientHeight } = scrollEl
    scrollEl.scrollTop = (relY / track) * (scrollHeight - clientHeight)
    if (Math.abs(scrollEl.scrollTop - _lastHapticTop) >= 80) {
      vibrate(4); _lastHapticTop = scrollEl.scrollTop
    }
  }

  scrollEl.addEventListener('scroll', updateThumb, { passive: true })
  new ResizeObserver(() => { reposition(); updateThumb() }).observe(scrollEl)

  thumb.addEventListener('touchstart', e => {
    dragging = true; reposition(); _lastHapticTop = scrollEl.scrollTop
    barEl.classList.add('dragging'); vibrate(10); e.preventDefault(); e.stopPropagation()
  }, { passive: false })
  document.addEventListener('touchmove', e => { if (dragging) { moveDrag(e.touches[0].clientY); e.preventDefault() } }, { passive: false })
  const endDrag = () => { if (!dragging) return; dragging = false; barEl.classList.remove('dragging') }
  document.addEventListener('touchend', endDrag)
  document.addEventListener('touchcancel', endDrag)
  thumb.addEventListener('mousedown', e => { dragging = true; reposition(); barEl.classList.add('dragging'); e.preventDefault() })
  document.addEventListener('mousemove', e => { if (dragging) moveDrag(e.clientY) })
  document.addEventListener('mouseup', endDrag)
  setTimeout(() => { reposition(); updateThumb() }, 300)
}

// ── Long-press context menu on card rows ───────────────────────────────────
export function initCardLongPress() {
  const LONG_PRESS_MS = 450
  const containers = [
    { id: 'cardList',       selector: '.card-item'  },
    { id: 'collectionList', selector: '.card-item'  },
    { id: 'gradedList',     selector: '.graded-tile' },
  ]

  containers.forEach(({ id, selector }) => {
    const container = document.getElementById(id)
    if (!container) return
    let timer = null, startX = 0, startY = 0, fired = false, pointerId = null

    // Pointer Events, not Touch Events — this used to be touch-only, so
    // holding down with a mouse on desktop did nothing at all.
    container.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      const row = e.target.closest(selector)
      if (!row || e.target.closest('.card-row-menu-btn')) return
      startX = e.clientX; startY = e.clientY; fired = false; pointerId = e.pointerId
      timer = setTimeout(() => {
        fired = true
        const cardId = row.dataset.cardId
        if (!cardId) return
        vibrate(50)
        window._openBadgePicker?.(cardId)
      }, LONG_PRESS_MS)
    })

    container.addEventListener('pointermove', e => {
      if (!timer || e.pointerId !== pointerId) return
      if (Math.abs(e.clientX - startX) > 8 || Math.abs(e.clientY - startY) > 8) { clearTimeout(timer); timer = null }
    })

    const cancel = e => { if (pointerId !== null && e.pointerId !== pointerId) return; clearTimeout(timer); timer = null }
    container.addEventListener('pointerup',     cancel)
    container.addEventListener('pointercancel', cancel)
    container.addEventListener('click', e => { if (fired) { e.stopImmediatePropagation(); fired = false } }, true)
  })
}
