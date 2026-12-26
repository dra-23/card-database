import { db, doc, setDoc, deleteDoc } from '../firebase.js'
import { savePhoto, dropPhoto } from '../photos.js'
import { cleanPhoto, photoFile } from '../services/clean-photo.js'
import { note, hideNote } from './offline.js'
import * as state from '../state.js'
import { closeLayer } from '../router.js'
import { openCardForm } from './card-form.js'
import { markCardSold, unmarkCardSold } from './sold-prompt.js'
import { isSold, getCleanImg, shownPhoto } from '../utils.js'
import { showUndo } from './undo-bar.js'
import { openCardsightLink } from './cardsight-link.js'

let _activeCardId = null

export function createOverflowMenu() {
  const popup = document.createElement('div')
  popup.id = 'overflowMenuPopup'
  popup.className = 'overflow-menu-popup'
  popup.innerHTML = `
    <button class="overflow-menu-item" id="omEdit">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>
      Edit
    </button>
    <button class="overflow-menu-item" id="omChangeImage">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>
      Change Image
    </button>
    <button class="overflow-menu-item" id="omCleanPhoto">
      <span class="material-symbols-outlined" style="font-size:20px">auto_fix_high</span>
      Clean up photo
    </button>
    <button class="overflow-menu-item" id="omSold">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M21.41 11.58l-9-9C12.05 2.22 11.55 2 11 2H4c-1.1 0-2 .9-2 2v7c0 .55.22 1.05.59 1.42l9 9c.36.36.86.58 1.41.58s1.05-.22 1.41-.59l7-7c.37-.36.59-.86.59-1.41s-.23-1.06-.59-1.42zM5.5 7C4.67 7 4 6.33 4 5.5S4.67 4 5.5 4 7 4.67 7 5.5 6.33 7 5.5 7z"/></svg>
      <span id="omSoldLabel">Mark as Sold</span>
    </button>
    <button class="overflow-menu-item" id="omCardsight">
      <span class="material-symbols-outlined" style="font-size:20px">link</span>
      <span id="omCardsightLabel">Cardsight match</span>
    </button>
    <div style="height:1px; background:var(--md-outline); opacity:0.12; margin:4px 0;"></div>
    <button class="overflow-menu-item destructive" id="omDelete">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
      Delete Card
    </button>
  `
  document.body.appendChild(popup)

  const imgInput = document.createElement('input')
  imgInput.type = 'file'; imgInput.accept = 'image/*'; imgInput.style.display = 'none'; imgInput.id = 'omImageInput'
  document.body.appendChild(imgInput)

  document.getElementById('omEdit').addEventListener('click', () => {
    closeMenu(); openCardForm(_activeCardId)
  })

  document.getElementById('omChangeImage').addEventListener('click', () => {
    closeMenu(); imgInput.value = ''; imgInput.click()
  })
  imgInput.addEventListener('change', async () => {
    const file = imgInput.files[0]
    if (!file || !_activeCardId) return
    await savePhoto('Cards', _activeCardId, 'App Image', 'cards', file)
  })

  document.getElementById('omCleanPhoto').addEventListener('click', () => {
    closeMenu(); cleanSavedPhoto(_activeCardId)
  })

  document.getElementById('omSold').addEventListener('click', () => {
    const id = _activeCardId
    closeMenu()
    const card = state.ALL_CARDS.find(c => c.id === id)
    if (card && isSold(card)) unmarkCardSold(id)
    else markCardSold(id)
  })

  document.getElementById('omCardsight').addEventListener('click', () => {
    closeMenu(); openCardsightLink(_activeCardId)
  })

  document.getElementById('omDelete').addEventListener('click', () => {
    const id = _activeCardId
    closeMenu()
    showDeleteConfirm(id)
  })

  document.addEventListener('pointerdown', e => {
    if (popup.classList.contains('open') && !popup.contains(e.target)) closeMenu()
  })
}

let _cleaning = false
async function cleanSavedPhoto(id) {
  const card = state.ALL_CARDS.find(c => c.id === id), field = shownPhoto(card)
  if (!field || _cleaning) return
  _cleaning = true
  const folder = field === 'App Image' ? 'cards' : 'slabs', before = card[field]
  note('progress_activity', 'Cleaning up the photo…', 90_000)
  try {
    const original = await photoFile(getCleanImg(before))
    const file = await cleanPhoto(original)
    hideNote()
    // Deleted, or given another photo meanwhile
    if (state.ALL_CARDS.find(c => c.id === id)?.[field] !== before) return
    await savePhoto('Cards', id, field, folder, file)
    showUndo('Photo cleaned up', async () => {
      if (before.startsWith('blob:')) return savePhoto('Cards', id, field, folder, original)
      await dropPhoto('Cards', id, field)
      await setDoc(doc(db, 'Cards', id), { [field]: before }, { merge: true })
    }, { timeout: 12_000 })
  } catch (e) {
    console.error('Clean up:', e)
    note('error', e instanceof TypeError ? "Couldn't load the photo" : e.message)
  } finally { _cleaning = false }
}

export function showDeleteConfirm(cardId) {
  const overlay = document.createElement('div')
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:2000;display:flex;align-items:center;justify-content:center;padding:24px;'
  overlay.innerHTML = `
    <div style="background:var(--md-surface);border-radius:28px;padding:24px;width:100%;max-width:320px;">
      <div style="font-size:18px;font-weight:700;font-family:'Google Sans Display';margin-bottom:8px;">Delete Card?</div>
      <div style="font-size:17px;color:var(--md-on-surface-variant);margin-bottom:24px;line-height:1.5;">This card will be removed from your collection.</div>
      <div style="display:flex;gap:12px;">
        <button id="_delCancel" style="flex:1;height:48px;border:none;border-radius:24px;background:var(--md-surface-2);font-family:'Google Sans',sans-serif;font-size:16px;font-weight:700;cursor:pointer;color:var(--md-on-surface);">Cancel</button>
        <button id="_delConfirm" style="flex:1;height:48px;border:none;border-radius:24px;background:#C62828;color:#fff;font-family:'Google Sans',sans-serif;font-size:16px;font-weight:700;cursor:pointer;">Delete</button>
      </div>
    </div>
  `
  document.body.appendChild(overlay)

  overlay.querySelector('#_delCancel').onclick  = () => overlay.remove()
  overlay.querySelector('#_delConfirm').onclick = async () => {
    overlay.remove()
    try {
      // Close card sheet if the deleted card is currently open
      if (cardId === state.currentCardId) {
        closeLayer()
      }
      // Keep a copy so Undo can put the card back exactly as it was
      const snapshot = state.ALL_CARDS.find(c => c.id === cardId)
      await deleteDoc(doc(db, 'Cards', cardId))
      if (snapshot) {
        const { id, ...data } = snapshot
        showUndo('Card deleted', () => setDoc(doc(db, 'Cards', id), data))
      }
    } catch (e) {
      console.error('deleteCard error:', e)
    }
  }
  // Tap outside to cancel
  overlay.addEventListener('pointerdown', e => { if (e.target === overlay) overlay.remove() })
}

function closeMenu() {
  document.getElementById('overflowMenuPopup')?.classList.remove('open')
}

export function openRowMenu(cardId, anchorBtn, clientX, clientY) {
  _activeCardId = cardId

  const popup = document.getElementById('overflowMenuPopup')
  const popupW = popup.offsetWidth
  const card = state.ALL_CARDS.find(c => c.id === cardId)
  document.getElementById('omCleanPhoto').style.display = shownPhoto(card) ? '' : 'none'
  const soldLabel = document.getElementById('omSoldLabel')
  if (soldLabel) soldLabel.textContent = card && isSold(card) ? 'Undo Sold' : 'Mark as Sold'
  document.getElementById('omCardsightLabel').textContent = card?.CardsightId ? 'Change Cardsight match' : 'Match on Cardsight'
  const popupH = popup.offsetHeight
  let left, top

  if (clientX !== undefined && clientX !== null) {
    left = Math.min(clientX - 10, window.innerWidth - popupW - 8)
    if (left < 8) left = 8
    top = clientY + 8
    if (top + popupH > window.innerHeight) top = clientY - popupH
  } else if (anchorBtn) {
    const rect = anchorBtn.getBoundingClientRect()
    left = rect.right - popupW; if (left < 8) left = 8
    top  = rect.bottom + 6;    if (top + popupH > window.innerHeight) top = rect.top - popupH
  } else {
    left = window.innerWidth / 2 - popupW / 2; top = window.innerHeight / 2 - 80
  }

  popup.style.left = left + 'px'
  popup.style.top  = Math.max(8, top) + 'px'
  popup.classList.add('open')
}
