import { settle, savable } from '../src/writes.js'

// Stands in for src/firebase.js in browser tests (see vite.config.js here):
// 40 players and 300 cards (?cards=3000 for more), kept in memory. Same exports as the real file.
const SETS = ['Topps Chrome', 'Bowman', 'Panini Prizm', 'Upper Deck', 'Donruss Optic', 'Select']
const params = new URLSearchParams(location.search)
const img = i => `${params.get('img') || 'http://img.test'}/${i}.svg`

const data = {
  Players: Array.from({ length: 40 }, (_, i) => ({
    id: 'Player ' + i, Player: 'Player Number ' + i, Sport: 'Baseball',
    'Main Image': img(i), Banner_Image: img(i + 3),
  })),
  Cards: Array.from({ length: +params.get('cards') || 300 }, (_, i) => ({
    id: 'c' + i, Player: 'Player ' + (i * 7 % 40), Year: String(1985 + i % 40), Set: SETS[i % 6],
    Number: String(i), Sport: 'Baseball', Owned: i % 5 !== 0, RC: i % 4 === 0, Auto: i % 9 === 0,
    Price: String(i), 'App Image': img(i),
    'Grading Company': i % 6 === 0 ? 'PSA' : 'Raw', Grade: i % 6 === 0 ? '10' : '',
  })),
}

window.__data = data
const listeners = {}
const DELETE = Symbol('deleteField')
// `before`: what this listener was last given, so docChanges() is right
const snapshot = (rows = [], before = []) => {
  const docs = rows.map(({ id, ...d }) => ({ id, data: () => d }))
  const had = new Set(before), has = new Set(rows.map(r => r.id))
  const docChanges = () => [
    ...docs.filter((_, i) => !had.has(rows[i])).map(doc => ({ doc })),
    ...before.filter(r => !has.has(r.id)).map(r => ({ type: 'removed', doc: { id: r.id } })),
  ]
  return { docs, docChanges, forEach: f => docs.forEach(f), exists: () => false, data: () => undefined }
}
const last = new Map()
const send = (name, f) => { const before = last.get(f); last.set(f, data[name]); f(snapshot(data[name], before)) }
const changed = name => listeners[name]?.forEach(f => send(name, f))
window.__changed = changed // after a test has put other cards in __data

export const auth = { currentUser: { uid: 'test', displayName: 'Sam Tester', email: 'sam@example.com', photoURL: img(0), getIdToken: async () => params.has('api') ? 'token' : '' } }
export const db = {}, storage = {}, googleProvider = {}
export const collection = (_, name) => ({ name })
export const doc = (at, name, id) => ({ name: name || at.name, id: id || 'new' + Math.random().toString(36).slice(2), isDoc: true })
export const query = c => c
export const where = () => {}
export const deleteField = () => DELETE
export const ref = (_, path) => ({ path })
export const uploadBytes = async (ref, blob, meta) => {
  if (!navigator.onLine) await new Promise(() => {})
  await new Promise(r => setTimeout(r, +params.get('slow') || 50))
  ;(window.__uploads ||= []).push({ path: ref.path, size: blob.size, type: blob.type, meta })
  return { ref }
}
export const getDownloadURL = async ref => img('uploaded')

export function onSnapshot(r, f) {
  if (r.isDoc) { setTimeout(() => f(snapshot())); return () => {} }
  ;(listeners[r.name] ||= new Set()).add(f)
  setTimeout(() => send(r.name, f))
  return () => listeners[r.name].delete(f)
}

// Like Firestore: applied here at once, but the promise waits for the server
const server = () => navigator.onLine ? Promise.resolve() : new Promise(() => {})
const write = run => { run(); return server() }
export const setDoc    = (r, v, options) => settle(write(() => set(r, savable(v), options)))
export const deleteDoc = r => settle(write(() => remove(r)))
export const updateDoc = (r, v) => settle(data[r.name].some(d => d.id === r.id)
  ? write(() => set(r, savable(v), { merge: true })) : Promise.reject({ code: 'not-found' }))

function set(r, values, { merge } = {}) {
  if (!data[r.name]) return
  const old = data[r.name].find(d => d.id === r.id)
  const next = { ...(merge ? old : {}), ...values, id: r.id }
  for (const k in next) if (next[k] === DELETE) delete next[k]
  data[r.name] = old ? data[r.name].map(d => d === old ? next : d) : [...data[r.name], next]
  changed(r.name)
}
function remove(r) {
  data[r.name] = data[r.name].filter(d => d.id !== r.id)
  changed(r.name)
}
export function writeBatch() {
  const jobs = []
  return {
    set: (...a) => jobs.push(() => setDoc(...a)),
    update: (r, v) => jobs.push(() => setDoc(r, v, { merge: true })),
    delete: r => jobs.push(() => deleteDoc(r)),
    commit: async () => { for (const j of jobs) await j() },
  }
}

export const signInWithGoogle = () => {}, signOutUser = () => {}
export const onAuthStateChanged = (_, f) => setTimeout(() => f(params.has('signedout') ? null : { uid: 'test', displayName: 'Test' }))
