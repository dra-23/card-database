import { db, collection, onSnapshot } from './firebase.js'

// ── Core data ──────────────────────────────────────────────────────────────
export let ALL_PLAYERS = []
export let ALL_CARDS   = []
export let playersLoaded = false
export let cardsLoaded   = false

// ── UI state ───────────────────────────────────────────────────────────────
export let currentPage        = 'players'
export let selectedPlayer     = null
export let currentCardId      = null
export let activeCardContext  = 'player'

// Card list filters / search (player detail page)
export let cardSearchQuery    = ''
export let showGradedOnly     = false
export let showWishlistOnly   = false
export let showFavoriteOnly   = false
export let detailFilterRC       = false
export let detailFilterAuto     = false
export let detailFilterMem      = false
export let detailFilterNumbered = false

// Collection filters / search
export let collSearchQuery       = ''
export let collShowGradedOnly    = false
export let collShowWishlistOnly  = false
export let collShowFavoriteOnly  = false
export let collShowSoldOnly      = false
export let collFilterRC          = false
export let collFilterAuto        = false
export let collFilterMem         = false
export let collFilterNumbered    = false
export let collSortBy            = 'year'

// Graded search
export let gradedSearchQuery = ''

// Navigable sequences (used by card-to-card swipe)
export let cardSequence       = []
export let collCardSequence   = []
export let gradedCardSequence = []

// ── Setters ────────────────────────────────────────────────────────────────
export function setCurrentPage(p)       { currentPage = p }
export function setSelectedPlayer(p)    { selectedPlayer = p }
export function setCurrentCardId(id)    { currentCardId = id }
export function setActiveCardContext(c) { activeCardContext = c }

export function setCardSearchQuery(v)   { cardSearchQuery = v }
export function setShowGradedOnly(v)    { showGradedOnly = v }
export function setShowWishlistOnly(v)  { showWishlistOnly = v }
export function setShowFavoriteOnly(v)  { showFavoriteOnly = v }
export function setDetailFilterRC(v)       { detailFilterRC = v }
export function setDetailFilterAuto(v)     { detailFilterAuto = v }
export function setDetailFilterMem(v)      { detailFilterMem = v }
export function setDetailFilterNumbered(v) { detailFilterNumbered = v }

export function setCollSearchQuery(v)      { collSearchQuery = v }
export function setCollShowGradedOnly(v)   { collShowGradedOnly = v }
export function setCollShowWishlistOnly(v) { collShowWishlistOnly = v }
export function setCollShowFavoriteOnly(v) { collShowFavoriteOnly = v }
export function setCollShowSoldOnly(v)     { collShowSoldOnly = v }
export function setCollFilterRC(v)         { collFilterRC = v }
export function setCollFilterAuto(v)       { collFilterAuto = v }
export function setCollFilterMem(v)        { collFilterMem = v }
export function setCollFilterNumbered(v)   { collFilterNumbered = v }
export function setCollSortBy(v)           { collSortBy = v }

export function setGradedSearchQuery(v) { gradedSearchQuery = v }

export function setCardSequence(seq)       { cardSequence = seq }
export function setCollCardSequence(seq)   { collCardSequence = seq }
export function setGradedCardSequence(seq) { gradedCardSequence = seq }

// The list the open card was picked from, and its neighbours in it
export function cardNeighbours() {
  const seq = activeCardContext === 'player' ? cardSequence : activeCardContext === 'graded' ? gradedCardSequence : collCardSequence
  const i = seq.indexOf(currentCardId)
  return { prev: i > 0 ? seq[i - 1] : null, next: i >= 0 ? seq[i + 1] || null : null }
}

// ── Simple event bus ───────────────────────────────────────────────────────
const _handlers = {}
export function on(event, fn)    { (_handlers[event] = _handlers[event] || []).push(fn) }
export function emit(event, ...args) { (_handlers[event] || []).forEach(fn => fn(...args)) }

// ── Lookups ────────────────────────────────────────────────────────────────
let _players = new Map()
export const playerById = id => _players.get(id)
export function playerName(card) {
  const p = _players.get(card.Player)
  return p ? (p.Player || p.id) : (card.Player || '')
}

// ── Firestore subscriptions ────────────────────────────────────────────────
// Only documents that changed become new objects. Unchanged cards stay the very
// same object, which is how list.js knows it can leave their rows alone, so
// never edit a card or player in place.
function _rows(snap, old) {
  const kept = new Map(old.map(d => [d.id, d]))
  snap.docChanges().forEach(ch => kept.delete(ch.doc.id))
  return snap.docs.map(d => kept.get(d.id) || { id: d.id, ...d.data() })
}
const _changed = (snap, loaded) => !loaded || snap.docChanges().length > 0

export function subscribeFirestore() {
  onSnapshot(collection(db, 'Players'), snap => {
    if (!_changed(snap, playersLoaded)) return
    ALL_PLAYERS = _rows(snap, ALL_PLAYERS)
    _players = new Map(ALL_PLAYERS.map(p => [p.id, p]))
    playersLoaded = true
    emit('players:updated')
    _checkReady()
  })

  onSnapshot(collection(db, 'Cards'), snap => {
    if (!_changed(snap, cardsLoaded)) return
    ALL_CARDS = _rows(snap, ALL_CARDS)
    cardsLoaded = true
    emit('cards:updated')
    _checkReady()
  })
}

let _ready = false
function _checkReady() {
  if (!_ready && playersLoaded && cardsLoaded) {
    _ready = true
    emit('data:ready')
  }
}
