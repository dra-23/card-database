import * as state from '../state.js'
import { cardsight } from '../cardsight.js'
import { shrink } from '../photos.js'
import { slabFields, isOwned, isSold } from '../utils.js'

// Recognising a card from a photo, and turning what Cardsight says about a
// card into form fields (`prefill` for openCardForm).

const SPORTS = ['Baseball', 'Basketball', 'Football', 'Hockey', 'Golf', 'Soccer']
export const sportFromName = name =>
  SPORTS.find(s => (name || '').toLowerCase().includes(s.toLowerCase())) || ''

// "Ronald Acuña Jr." and "ronald acuna jr" are the same player
const plain = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export const findPlayer = name => {
  const n = plain(name)
  return n ? state.ALL_PLAYERS.find(p => plain(p.Player || p.id) === n || plain(p.id) === n) : undefined
}

/** { data, error } from Cardsight. A camera photo is several MB; 2000px is
 *  plenty to recognise a card and read a slab label, and uploads far quicker. */
export async function identifyPhoto(file) {
  const small = await shrink(file, 2000)
  return cardsight.identify.card(small instanceof File ? small : new File([small], 'card.jpg', { type: small.type }))
}

/** How many cards are in the photo that was identified */
export const cardCount = data => Math.max(data?.detectedCount || 0, data?.detections?.length || 0)

/** `card`: from a photo, a suggestion or the catalog. `grading`: the slab label */
export function cardPrefill(card, grading) {
  const tags = (card.attributes || []).map(a => String(a).toLowerCase())
  const company = grading?.company?.name || ''
  return {
    year:         card.year || card.releaseYear || '',
    set:          card.setName || '',
    manufacturer: card.manufacturer || card.manufacturerName || '',
    number:       card.number || '',
    sport:        sportFromName(card.releaseName) || sportFromName(card.setName),
    team:         card.description || '',
    playerName:   card.name || '',
    numbered:     !!(card.numberedTo || card.parallel?.numberedTo),
    rc:           tags.some(a => a === 'rc' || a.includes('rookie')),
    auto:         tags.some(a => a === 'au' || a.includes('auto')),
    mem:          tags.some(a => a === 'gu' || /mem|patch|relic|game-used/.test(a)),
    gradingCompany: company,
    grade:        grading?.grade?.value || '',
    // Cert number, subgrades, label tier
    slab:         company ? { company, fields: slabFields(grading) } : null,
    // Possible versions, best first; offered in the form, never filled in
    parallels:    [...new Set([card.parallel, ...(card.parallelSuggestions || [])].map(p => p?.name).filter(Boolean))].slice(0, 4),
    cardsightId:  card.id || '',
  }
}

/** The catalog's picture of a card as a File, or null. The last one is kept:
 *  going back to the matches and picking the same card asks for it again. */
let _last = { id: null }
export function catalogPicture(id) {
  if (_last.id !== id) {
    const now = _last = { id, file: _catalogPicture(id) }
    now.file.then(f => { if (!f) now.id = null })
  }
  return _last.file
}
async function _catalogPicture(id) {
  try {
    const { data } = await cardsight.images.getCard(id, { format: 'json' })
    if (!data?.data) return null
    const [meta, b64] = data.data.split(',')
    const type = meta.match(/:(.*?);/)[1]
    return new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'card.jpg', { type })
  } catch { return null }
}

const words = s => new Set(plain(s).split(' ').filter(Boolean))
const within = (a, b) => [...a].every(w => b.has(w))
const cardNo = s => plain(String(s ?? '')).replaceAll(' ', '').replace(/^0+(?=.)/, '')

/** Cards you already have that are this one: same player, year, number and set.
 *  `same: false` when the set only partly matches ("Prizm" / "Prizm Silver"),
 *  which can be another version of the card. Best match first. */
export function findCopies({ Player, Year, Set: set, Number: no, Manufacturer }) {
  const n = cardNo(no), year = String(Year || '').trim().slice(0, 4), name = plain(set), all = words(`${Manufacturer || ''} ${set || ''}`)
  if (!Player || !year || !name || !n) return []
  const rank = c => isOwned(c) ? 2 : isSold(c) ? 0 : 1
  return state.ALL_CARDS
    .filter(c => c.Player === Player && String(c.Year || '').trim().slice(0, 4) === year && cardNo(c.Number) === n && plain(c.Set))
    .map(card => {
      const theirs = words(`${card.Manufacturer || ''} ${card.Set}`)
      const same = plain(card.Set) === name || (within(all, theirs) && within(theirs, all))
      return { card, same, near: same || within(words(set), theirs) || within(words(card.Set), all) }
    })
    .filter(m => m.near)
    .sort((a, b) => b.same - a.same || rank(b.card) - rank(a.card))
}
