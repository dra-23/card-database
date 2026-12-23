// Stands in for src/firebase.js in browser tests (see vite.config.js here):
// 40 players and 300 cards (?cards=3000 for more), kept in memory. Same exports as the real file.
const SETS = ['Topps Chrome', 'Bowman', 'Panini Prizm', 'Upper Deck', 'Donruss Optic', 'Select']
const img = i => `http://img.test/${i}.svg`

const data = {
  Players: Array.from({ length: 40 }, (_, i) => ({
    id: 'Player ' + i, Player: 'Player Number ' + i, Sport: 'Baseball',
    'Main Image': img(i), Banner_Image: img(i + 3),
  })),
  Cards: Array.from({ length: +new URLSearchParams(location.search).get('cards') || 300 }, (_, i) => ({
    id: 'c' + i, Player: 'Player ' + (i * 7 % 40), Year: String(1985 + i % 40), Set: SETS[i % 6],
    Number: String(i), Sport: 'Baseball', Owned: i % 5 !== 0, RC: i % 4 === 0, Auto: i % 9 === 0,
    Price: String(i), 'App Image': img(i),
    'Grading Company': i % 6 === 0 ? 'PSA' : 'Raw', Grade: i % 6 === 0 ? '10' : '',
  })),
}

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

export const auth = { currentUser: { uid: 'test', getIdToken: async () => '' } }
export const db = {}, storage = {}, googleProvider = {}
export const collection = (_, name) => ({ name })
export const doc = (_, name, id) => ({ name, id, isDoc: true })
export const query = c => c
export const where = () => {}
export const deleteField = () => DELETE
export const ref = () => ({})
export const uploadBytes = async () => {}
export const getDownloadURL = async () => ''

export function onSnapshot(r, f) {
  if (r.isDoc) { setTimeout(() => f(snapshot())); return () => {} }
  ;(listeners[r.name] ||= new Set()).add(f)
  setTimeout(() => send(r.name, f))
  return () => listeners[r.name].delete(f)
}

export async function setDoc(r, values, { merge } = {}) {
  if (!data[r.name]) return
  const old = data[r.name].find(d => d.id === r.id)
  const next = { ...(merge ? old : {}), ...values, id: r.id }
  for (const k in next) if (next[k] === DELETE) delete next[k]
  data[r.name] = old ? data[r.name].map(d => d === old ? next : d) : [...data[r.name], next]
  changed(r.name)
}
export async function addDoc(c, values) {
  const id = 'new' + Math.random().toString(36).slice(2)
  await setDoc({ name: c.name, id }, values)
  return { id }
}
export async function deleteDoc(r) {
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
export const onAuthStateChanged = (_, f) => setTimeout(() => f({ uid: 'test', displayName: 'Test' }))
