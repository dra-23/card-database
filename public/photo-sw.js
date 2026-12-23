// Loaded into the app's service worker (vite.config.js → importScripts).
//
// Answers /_photo/small?u=<address> and /_photo/large?u=<address> (built by
// photo() in src/utils.js) with a reduced copy of that photo, and keeps the
// copy on the phone: lists load at once, and photos you've seen work offline.
// The originals are never touched.
const PHOTOS = {
  small: { cache: 'photos-small-v1', keep: 6000, scale: (w, h) => 480 / Math.min(w, h) },
  large: { cache: 'photos-large-v1', keep: 300,  scale: (w, h) => 1600 / Math.max(w, h) },
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (url.origin !== location.origin || !url.pathname.startsWith('/_photo/')) return
  const size = PHOTOS[url.pathname.slice(8)], source = url.searchParams.get('u')
  if (!size || !/^https?:\/\//.test(source)) return
  event.respondWith(photo(event, size, source))
})

const making = new Map() // copies being made, so one photo isn't fetched twice

async function photo(event, size, source) {
  const cache = await caches.open(size.cache)
  const saved = await cache.match(event.request.url)
  if (saved) return saved

  const key = event.request.url
  if (!making.has(key)) {
    const job = make(size, source).then(async blob => {
      await cache.put(key, new Response(blob, { headers: { 'Content-Type': blob.type } })).catch(() => {})
      event.waitUntil(trim(cache, size.keep))
      return blob
    })
    making.set(key, job)
    job.catch(() => {}).finally(() => making.delete(key))
  }
  try {
    const blob = await making.get(key)
    return new Response(blob, { headers: { 'Content-Type': blob.type } })
  } catch {
    // The other size will do when offline
    const other = await caches.match(key.replace(/\/_photo\/(small|large)/, (_, s) => `/_photo/${s === 'small' ? 'large' : 'small'}`))
    // Some sites let a page show their pictures but not read them: pass the
    // picture straight through, without a saved copy
    return other || fetch(source, { mode: 'no-cors' })
  }
}

async function make(size, source) {
  const get = cache => fetch(source, { mode: 'cors', credentials: 'omit', cache })
  // A copy the browser saved earlier may lack permission to be read: ask again
  const res = await get('default').catch(() => get('reload'))
  if (!res.ok) throw new Error('Photo ' + res.status)
  const original = await res.blob()
  return inTurn(() => reduce(original, size)).catch(() => original)
}

async function reduce(original, size) {
  const bmp = await createImageBitmap(original)
  const scale = size.scale(bmp.width, bmp.height)
  if (scale >= 1) { bmp.close(); return original }
  const canvas = new OffscreenCanvas(Math.round(bmp.width * scale), Math.round(bmp.height * scale))
  const g = canvas.getContext('2d')
  g.imageSmoothingQuality = 'high'
  g.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  bmp.close()
  const small = await canvas.convertToBlob({ type: 'image/webp', quality: 0.82 })
  return small.size < original.size ? small : original
}

// A camera photo takes ~50 MB of memory to open; a screenful at once is a
// lot. Two at a time.
const lines = [Promise.resolve(), Promise.resolve()]
let next = 0
function inTurn(job) {
  const i = next++ % lines.length, run = lines[i].then(job)
  lines[i] = run.catch(() => {})
  return run
}

// Oldest out first
let trimming = false
async function trim(cache, keep) {
  if (trimming) return
  trimming = true
  try {
    const keys = await cache.keys()
    await Promise.all(keys.slice(0, Math.max(0, keys.length - keep)).map(k => cache.delete(k)))
  } finally { trimming = false }
}
