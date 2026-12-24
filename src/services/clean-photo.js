import { cardsight } from '../cardsight.js'
import { shrink } from '../photos.js'

// Cardsight's CardMagic: a phone photo in, a picture of just the card out,
// straightened and squared up as if scanned. A slab comes back whole, with its
// label. One photo, one call; only for a photo with one card in it.

const MAX_BYTES = 20 * 1024 * 1024, MAX_SIDE = 8192

// It works best from the original, so only a photo over its limits is shrunk
async function sendable(file) {
  if (file.size < 8_000_000) return file
  let side = 0
  try { const b = await createImageBitmap(file); side = Math.max(b.width, b.height); b.close() } catch { /* HEIC: it can read those itself */ }
  return file.size <= MAX_BYTES && side <= MAX_SIDE ? file : shrink(file, 4096)
}

/** → the picture as a File. Throws an Error whose message can be shown. */
export async function cleanPhoto(photo) {
  if (!navigator.onLine) throw new Error('Cleaning up a photo needs a connection')
  const { data, error } = await cardsight.cardMagic.process(await sendable(photo), {
    graded: 'slab', paddingPercent: 2, longEdge: 1600,
  })
  if (error) {
    throw new Error(error.error === 'budget' ? 'Monthly Cardsight limit reached'
      : error.code === 'NO_CARD_FOUND' ? "Couldn't find the card's edges in this photo"
      : "Couldn't clean up this photo")
  }
  // Several cards come back as a zip, with no telling which one is meant
  if (!data?.type.startsWith('image/')) throw new Error('More than one card in this photo')
  return new File([data], 'card.jpg', { type: data.type })
}

/** The photo at an address (or blob:) as a file */
export async function photoFile(url) {
  const get = cache => fetch(url, { credentials: 'omit', cache })
  const res = await get('default').catch(() => get('reload')) // see photo-sw.js
  if (!res.ok) throw new Error("Couldn't load the photo")
  const blob = await res.blob()
  return new File([blob], 'card.jpg', { type: blob.type })
}
