// Saving without waiting for the network.
//
// Firestore applies a write on the phone at once and keeps it queued (even
// through a restart) until the server has it, but the promise it returns only
// resolves when the server answers. Awaiting that directly leaves a form stuck
// on "Saving…" with no signal, so firebase.js passes every write through here.
const PATIENCE_MS = 3000

export function settle(write) {
  write.catch(e => console.error('Write failed:', e))
  if (!navigator.onLine) return Promise.resolve()
  // Quick failures (say, permission denied) still reach the caller
  return Promise.race([write, new Promise(r => setTimeout(r, PATIENCE_MS))])
}

// A photo that hasn't uploaded yet is shown from a blob: address that only
// exists on this phone (photos.js). It must never be saved as the card's photo.
export const savable = data =>
  Object.fromEntries(Object.entries(data).filter(([, v]) => !(typeof v === 'string' && v.startsWith('blob:'))))
