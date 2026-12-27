import * as state from './state.js'

// ── Card lists ─────────────────────────────────────────────────────────────
// Draws the long lists (Collection, Graded, a player's cards) and the player
// tiles so that the work depends on what changed and what's on screen, not on
// how big the collection is:
//   • a row is only rebuilt when its card changed; everything else stays put,
//     along with its loaded picture and the scroll position
//   • rows far from the screen are left out until you scroll near them, with
//     empty space of about the right height in their place

// Cards per block, the unit that gets drawn. Divisible by most column counts
// so a block rarely ends in a part-filled line.
const BLOCK = 60
const DRAW_AHEAD = 1200 // px

const fromHTML = html => {
  const t = document.createElement('template')
  t.innerHTML = html.trim()
  return t.content.firstElementChild
}

// Puts exactly `els` in `parent`, in order, moving as few as possible
function arrange(parent, els) {
  const wanted = new Set(els)
  let node = parent.firstElementChild
  const skipStrays = () => { while (node && !wanted.has(node)) { const next = node.nextElementSibling; node.remove(); node = next } }
  skipStrays()
  for (const el of els) {
    if (el === node) node = node.nextElementSibling
    else parent.insertBefore(el, node)
    skipStrays()
  }
}

// Keeps one element per item. `build(item, extra)` returns the row's HTML;
// `extra` is anything besides the item itself that the row shows (a string).
function rowCache(build, decorate) {
  const rows = new Map()
  return {
    get(item, extra = '') {
      const old = rows.get(item.id)
      if (old && old.item === item && old.extra === extra) return old.el
      const html = build(item, extra)
      if (old?.html === html) { old.item = item; old.extra = extra; return old.el }
      const el = fromHTML(html)
      decorate?.(el, item)
      if (old) {
        // Keep the loaded picture, so a changed row doesn't blink
        const was = old.el.querySelector('img'), now = el.querySelector('img')
        if (was && now && was.getAttribute('src') === now.getAttribute('src')) {
          for (const a of now.attributes) was.setAttribute(a.name, a.value)
          now.replaceWith(was)
        }
        if (old.el.isConnected) old.el.replaceWith(el)
      }
      rows.set(item.id, { el, item, extra, html })
      return el
    },
    prune() { for (const [id, r] of rows) if (!r.el.isConnected) rows.delete(id) },
  }
}

/** A short list where everything is drawn (the player tiles).
 *  Returns show([{ item, extra }]). */
export function createGrid(id, build, decorate) {
  const rows = rowCache(build, decorate)
  return items => {
    const root = document.getElementById(id)
    if (!root) return
    arrange(root, items.map(({ item, extra }) => rows.get(item, extra)))
    rows.prune()
  }
}

/** A long, grouped list of cards inside the scrolling element `scrollId`.
 *  show(groups, { reset, extra }):
 *    groups  [{ key, head, cards }], or { key, head, subs: [{ key, head, cards }] };
 *            `head` is the heading's HTML
 *    reset   back to the top (the list now shows something else)
 *    extra   card => string, see rowCache
 *  empty(html) shows a message instead. */
export function createCardList(id, scrollId, { gridClass, rowHeight, block = BLOCK, build }) {
  const rows = rowCache(build, (el, card) => el.classList.toggle('tp-selected', card.id === state.currentCardId))
  const parts = new Map() // key → element (headings and blocks)
  let root, scroller, near, extraOf = () => ''
  let columns = 1, lineHeight = rowHeight

  function start() {
    if (root) return true
    root = document.getElementById(id)
    scroller = document.getElementById(scrollId)
    if (!root || !scroller) { root = null; return false }
    near = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting && e.target._cards) draw(e.target)
      rows.prune()
    }, { root: scroller, rootMargin: `${DRAW_AHEAD}px 0px` })
    // Folding or rotating changes how many fit on a line
    let width = root.clientWidth
    new ResizeObserver(() => {
      if (root.clientWidth === width) return
      width = root.clientWidth
      measure()
      for (const el of parts.values()) if (el._cards && !el._drawn) reserve(el)
    }).observe(root)
    return true
  }

  function draw(el) {
    if (!el._drawn) { el._drawn = true; el.style.height = ''; near.unobserve(el) }
    arrange(el, el._cards.map(c => rows.get(c, extraOf(c))))
  }

  function measure() {
    const el = [...parts.values()].find(p => p._drawn && p.firstElementChild)
    if (!el) return
    const cs = getComputedStyle(el)
    columns = cs.gridTemplateColumns.split(' ').length || 1
    lineHeight = (el.firstElementChild.offsetHeight + (parseFloat(cs.rowGap) || 0)) || rowHeight
  }
  const reserve = el => { el.style.height = Math.ceil(el._cards.length / columns) * lineHeight + 'px' }

  function show(groups, { reset = false, extra = () => '' } = {}) {
    if (!start()) return
    extraOf = extra
    if (reset) scroller.scrollTop = 0

    const keep = new Set(), waiting = [], order = [] // everything, top to bottom
    const tree = new Map([[root, []]]) // element → what goes in it
    let inside = root
    const part = (key, make) => {
      let el = parts.get(key)
      if (!el) parts.set(key, el = make())
      keep.add(key)
      order.push(el)
      tree.get(inside).push(el)
      return el
    }
    // A heading sticks only as long as its own section is on screen, so the
    // next one pushes it out
    const section = (key, fill) => {
      const outer = inside
      const el = part(key, () => document.createElement('div'))
      tree.set(inside = el, [])
      fill()
      inside = outer
    }
    const heading = (key, html) => {
      if (part(key, () => fromHTML(html))._html === html) return
      const el = fromHTML(html), old = parts.get(key)
      el._html = html
      if (old.isConnected) old.replaceWith(el)
      parts.set(key, el)
      order[order.length - 1] = el
      tree.get(inside).splice(-1, 1, el)
    }
    const blocks = (key, cards) => {
      for (let i = 0; i < cards.length; i += block) {
        const el = part(`${key}|${i}`, () => { const d = document.createElement('div'); d.className = gridClass; return d })
        el._cards = cards.slice(i, i + block)
        if (!el._drawn) waiting.push(el)
      }
    }
    for (const g of groups) {
      section(`g|${g.key}`, () => {
        heading(`h|${g.key}`, g.head)
        if (!g.subs) return blocks(`b|${g.key}|`, g.cards)
        for (const s of g.subs) section(`gs|${g.key}|${s.key}`, () => {
          heading(`s|${g.key}|${s.key}`, s.head)
          blocks(`b|${g.key}|${s.key}`, s.cards)
        })
      })
    }
    for (const [key, el] of parts) if (!keep.has(key)) { near.unobserve(el); parts.delete(key) }

    for (const el of order) if (el._drawn) draw(el)
    // The top of a new list is drawn right away so it never shows up blank
    if (reset || !order.some(el => el._drawn)) {
      let n = 0
      for (const el of order) {
        if (n >= 40) break
        if (el._cards) { if (!el._drawn) draw(el); n += el._cards.length }
      }
    }
    for (const [el, inner] of tree) arrange(el, inner)
    const rest = waiting.filter(el => !el._drawn)
    if (rest.length) {
      measure()
      rest.forEach(el => { reserve(el); near.unobserve(el); near.observe(el) })
    }
    rows.prune()
  }

  function empty(html) {
    if (!start()) return
    for (const el of parts.values()) near.unobserve(el)
    parts.clear()
    root.innerHTML = html
    rows.prune()
  }

  return { show, empty }
}
