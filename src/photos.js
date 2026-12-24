import { db, auth, storage, doc, updateDoc, ref, uploadBytes, getDownloadURL } from './firebase.js'
import * as state from './state.js'
import { photo } from './utils.js'

// ── Photos you add ─────────────────────────────────────────────────────────
// A new photo is shrunk, kept on the phone and shown right away; the upload
// runs in the background and survives closing the app or losing signal. When
// it's done the photo's address is written to the card or player.
//
//   savePhoto('Cards', cardId, 'App Image', 'cards', file)

const RETRY_MS = 30_000
const GIVE_UP_MS = 7 * 24 * 60 * 60 * 1000 // the card was deleted for good

// ── The waiting line (IndexedDB) ───────────────────────────────────────────
let _dbp = null
const open = () => _dbp ||= new Promise((resolve, reject) => {
  const r = indexedDB.open('sleevd-photos', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('waiting', { keyPath: 'key' })
  r.onsuccess = () => resolve(r.result)
  r.onerror = () => { _dbp = null; reject(r.error) }
})
async function store(mode, run) {
  const d = await open()
  return new Promise((resolve, reject) => {
    const tx = d.transaction('waiting', mode), req = run(tx.objectStore('waiting'))
    tx.oncomplete = () => resolve(req.result)
    tx.onerror = tx.onabort = () => reject(tx.error)
  })
}
const keyOf = (col, id, field) => `${col}/${id}/${field}`

// ── Shrinking ──────────────────────────────────────────────────────────────
export async function shrink(file, maxSide = 1600, { jpeg = false } = {}) {
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
    if (!jpeg && scale === 1 && file.size < 700_000) return file
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    const g = canvas.getContext('2d')
    g.fillStyle = '#fff' // JPEG has no transparency
    g.fillRect(0, 0, canvas.width, canvas.height)
    g.imageSmoothingQuality = 'high'
    g.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    bmp.close()
    const small = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.86))
    return small && (jpeg || small.size < file.size) ? small : file
  } catch { return file } // a format this browser can't open: send it as it is
}

// ── Adding ─────────────────────────────────────────────────────────────────
/** Shows `file` as that photo now and uploads it when possible. Call it
 *  before saving a new card, so the card appears with its photo. */
export async function savePhoto(col, id, field, folder, file) {
  const blob = await shrink(file)
  const base = (file.name || 'photo').replace(/\.\w+$/, '')
  const ext = blob.type === 'image/jpeg' ? 'jpg' : (file.name?.match(/\.(\w+)$/)?.[1] || 'jpg')
  const at = Date.now()
  await store('readwrite', s => s.put({ key: keyOf(col, id, field), col, id, field, blob, at, path: `${folder}/${at}_${base}.${ext}` }))
  state.setPendingPhoto(col, id, field, URL.createObjectURL(blob))
  uploadWaiting()
}

/** Forget a photo that hasn't uploaded yet (removed, or another was picked) */
export async function dropPhoto(col, id, field) {
  if (!state.pendingPhoto(col, id, field)) return
  await store('readwrite', s => s.delete(keyOf(col, id, field)))
  state.setPendingPhoto(col, id, field, null)
}

// ── Uploading ──────────────────────────────────────────────────────────────
let _running = false, _again = false, _retry = null

export async function uploadWaiting() {
  if (_running) { _again = true; return }
  if (!navigator.onLine || !auth.currentUser) return
  _running = true
  clearTimeout(_retry)
  try {
    // One tab at a time, or a photo could be uploaded twice
    if (navigator.locks) await navigator.locks.request('sleevd-photos', { ifAvailable: true }, lock => lock ? _uploadAll() : _later())
    else await _uploadAll()
  } catch (e) {
    console.error('Photo upload:', e)
    _later()
  } finally {
    _running = false
    if (_again) { _again = false; uploadWaiting() }
  }
}
const _later = () => { clearTimeout(_retry); _retry = setTimeout(uploadWaiting, RETRY_MS) }

async function _uploadAll() {
  for (const item of await store('readonly', s => s.getAll())) {
    const snap = await uploadBytes(ref(storage, item.path), item.blob, {
      contentType: item.blob.type || 'image/jpeg',
      // The name is unique, so the picture behind it never changes
      cacheControl: 'private, max-age=31536000, immutable',
    })
    const url = await getDownloadURL(snap.ref)
    // Removed or replaced while it was uploading
    const now = await store('readonly', s => s.get(item.key))
    if (now?.at !== item.at) continue
    // Fetch the phone's own small copy first, so swapping over doesn't blink
    await fetch(photo(url)).catch(() => {})
    try {
      await updateDoc(doc(db, item.col, item.id), { [item.field]: url })
    } catch (e) {
      if (e?.code !== 'not-found') throw e
      // Deleted. Hold on to it for a while in case the delete is undone.
      if (Date.now() - item.at < GIVE_UP_MS) { _later(); continue }
    }
    await store('readwrite', s => s.delete(item.key))
    state.setPendingPhoto(item.col, item.id, item.field, null)
  }
}

/** Once, at startup, before the first cards are shown */
export async function initPhotos() {
  addEventListener('online', uploadWaiting)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) uploadWaiting() })
  // Ask the browser not to clear the saved photos and cards when space is low
  navigator.storage?.persist?.().catch(() => {})
  try {
    const waiting = await Promise.race([store('readonly', s => s.getAll()), new Promise(r => setTimeout(r, 1500, []))])
    for (const p of waiting) state.setPendingPhoto(p.col, p.id, p.field, URL.createObjectURL(p.blob))
  } catch (e) { console.error('Waiting photos:', e) }
  uploadWaiting()
}
