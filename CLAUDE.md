# sleevd — Claude Code Project Brief

## What This Is
**sleevd** is a sports card collection PWA. Users sign in with Google, manage a card collection organized by player, track graded cards, and get AI-powered card identification and pricing via Cardsight AI.

**Stack:** Vite 5 + Vanilla JS (ES modules) + Firebase (Firestore + Storage + Auth + Hosting) + a Cloud Run function (`functions/`) that proxies Cardsight  
**Branches:** `main` is production. Work on a feature branch and open a PR into `main`; merging deploys.  
**Run:** `npm run dev`  
**Test:** `npm run test:e2e` drives the real app in Chromium with made-up cards (`test/`: `src/firebase.js` is swapped for `firebase-fake.js`, so keep their exports in step). Runs on every PR.  
**Deploy:** `.github/workflows/deploy.yml` tests every PR; a push to `main` tests, then publishes the app, the Firestore/Storage rules and the `cardsight` function. Service account roles are listed at the top of that file. Manual fallback: `npm run build && firebase deploy --only hosting`.

---

## Architecture

### Pages (bottom nav / rail nav)
| Page | Slot | File |
|------|------|------|
| Players | `slot-players` | `src/pages/players.js` |
| Collection | `slot-collection` | `src/pages/collection.js` |
| Graded | `slot-graded` | `src/pages/graded.js` |
| Profile/Stats | `slot-stats` | `src/pages/stats.js` |

### Navigation Model
The address is the single source of truth (`src/router.js`): `#/players/<player>/<card>`, `#/collection/<card>`, `#/graded/<card>`, `#/profile`. Refresh, Back, folding the phone and shared links all keep your place.

- **Move with** `go({ tab, player, card })` (or `switchPage(tab)`, `openDetail(playerId)`, `handleCardTap(cardId, ctx)`), **close with** `closeLayer()`. Never touch `history` or show/hide a page directly.
- **Back goes up a level**, not through what was visited: card → list, player → all players, another page → Players, Players → out of the app. What's tapped on Profile is a link (`go(to, { link: true })`, the default there), so Back returns to Profile. Each history entry lists what is under it in `history.state.up`.
- `applyRoute()` in `main.js` reacts to a change: `paintRoute()` (`src/layout.js`) sets `data-tab`, `data-player`, `data-card` on `<body>`, then `showPlayer()` / `showCard()` fill in the content.
- **Layout is CSS only** (`style.css` → LAYOUT, CARD PANE, PAGE HEADERS). Don't add JS that picks a layout or moves elements between containers. `isWide()` in `utils.js` is for gestures only.

| Width | Layout |
|-------|--------|
| < 840px | one page at a time (swipe between them), bottom pill nav, card is a bottom sheet |
| 840–1279px | nav rail, list + card side by side; an open player replaces the gallery |
| ≥ 1280px | gallery + player's cards + card |
| height ≤ 500px | compact headers that hide while scrolling (phone on its side) |

There is one card detail view, `#card-pane` / `#card-panel`, at every size.

**Overlays** (forms, settings, badge picker, lightbox): open with the `open` class (`openSheet()` / `closeSheet()` in `gestures.js`) and list them in the `registerOverlay` table in `main.js`. The router then handles the scrim and the Back button.

### State
`src/state.js` — Firestore subscriptions, `ALL_CARDS`, `ALL_PLAYERS`, `selectedPlayer`, `currentPage`, search queries, filter flags, card sequences for swipe navigation.

### Shell / DOM
`src/shell.js` — renders the entire app HTML into `#app` on startup. All sheets, nav, pages are static HTML; pages populate their content divs dynamically.

---

## Key Files

```
src/
  main.js              — app startup, all event wiring, applyRoute(), FAB actions
  shell.js             — full app HTML (all sheets, nav rail, pages)
  style.css            — all styles (Material Design 3 Expressive tokens)
  router.js            — address ↔ route, Back button, overlay history + scrim
  layout.js            — paintRoute() (route → <body> attributes), phone page swipe
  state.js             — Firestore subscriptions, global state
  cardsight.js         — Cardsight client: calls /api/cardsight (key held server-side)
  list.js              — createCardList() / createGrid(): draws the lists; only changed rows, only near the screen
  photos.js            — savePhoto(): shrink, keep on the phone, upload in the background
  writes.js            — settle(): saves don't wait for the network
  theme.js             — light/dark/system theme, localStorage persist
  gestures.js          — sheet drag-to-dismiss, card pane swipe, hide-on-scroll, long-press
  utils.js             — isOwned()/isSold()/isWanted(), matchesSearch(), getCleanImg(), escapeAttr(), confirmDialog()

  pages/
    players.js         — player tile grid, openDetail, renderDetail
    collection.js      — card list with AND-token search, sort chips
    graded.js          — graded tile grid grouped by player
    stats.js           — profile/stats page (the card back)

  components/
    card-detail.js     — renderCardPanelInto(), showCard(), handleCardTap(), same-set preview
    card-row.js        — cardRowHTML(): a card's row in Collection and on a player's page
    card-form.js       — add/edit card form, AI photo identification, prefill
    card-search.js     — Cardsight text search + scan-to-identify sheet
    badge-picker.js    — long-press badge quick-picker sheet
    overflow-menu.js   — card row context menu
    player-forms.js    — add/edit player forms
    psa-sheet.js       — registry sheet: company, cert, pop (via Cardsight), Scan slab label, slab photos
    lightbox.js        — image lightbox
    price-prompt.js    — price entry prompt
    notes-prompt.js    — notes entry prompt
    sold-prompt.js     — Mark as Sold prompt + markCardSold()/unmarkCardSold()
    update-bar.js      — registers the service worker; "New version ready" bar
    offline.js         — "Offline" / "Back online" note
    undo-bar.js        — showUndo(message, onUndo) snackbar
    cardsight-link.js  — match a card to a Cardsight catalog entry
    cardsight-usage.js — monthly Cardsight call budget

  services/
    market-value.js    — Cardsight pricing → saved MarketValue on cards; resolveParallel()
    identify.js        — identifyPhoto(), cardPrefill(), findPlayer(), catalogPicture()
    clean-photo.js     — cleanPhoto(): a photo made to look scanned (CardMagic)
    population.js      — lookupPopulation(card): pop + pop higher from Cardsight

test/                  — browser tests: e2e.mjs, firebase-fake.js, vite.config.js
public/photo-sw.js     — part of the service worker: reduced photo copies, kept on the phone
functions/index.js     — Cloud Run: `cardsight` (/api/cardsight/**)
```

---

## CSS / Design System

**Tokens:** `--md-primary`, `--md-surface`, `--md-surface-1`, `--md-surface-2`, `--md-on-surface`, `--md-on-surface-variant`, `--md-outline`

**Dark mode:** `[data-theme="dark"]` on `<html>`. Toggled via `src/theme.js`. Pref stored in `localStorage` as `'light'`, `'dark'`, or `'system'`.

**Material 3 Expressive elevation (player tiles):**
```css
box-shadow: 0 2px 4px rgba(0,0,0,0.12), 0 6px 20px rgba(0,0,0,0.09);
transition: box-shadow 0.25s cubic-bezier(0.2,0,0,1), transform 0.25s cubic-bezier(0.2,0,0,1);
/* :active */ transform: scale(0.95); box-shadow: 0 1px 2px rgba(0,0,0,0.10);
/* dark */ box-shadow: 0 2px 6px rgba(0,0,0,0.5), 0 8px 24px rgba(0,0,0,0.4);
```

**Card thumbnails:** `border-radius: 0` (no rounding — preserves full card corners)

**Player tiles:** `aspect-ratio: 3/4`, `object-fit: cover` — always fills the tile edge-to-edge (cropping top/bottom for portrait images, left/right for landscape) so every tile image matches the nameplate's width. The purple count (`.tile-count`) is a small upright tile overlapping the picture's corner.

**Player page top:** the banner (or the player's picture if there is none) edge to edge with the name over its foot (`#playerTitle`) and Back, Edit and Profile in its top corners, then sleevd / unsleevd / graded / value on one line in `#playerStats`, then `#detailBar`: search and filters in one row (a back arrow while the banner's is scrolled away, and search is a round button that opens over the chips, and shares the row with them while it holds text; CSS only). Keep it short, so the cards start above the middle of a phone. Keep everything else off the banner. On phones the banner runs up behind the status bar: `initStatusBar()` in `layout.js` sets `data-banner-top` on `<body>` while it's there (clears `#status-bar-fill`, dark `theme-color` for white icons), and `--bar` on the list keeps sticky parts below it.

---

## Cardsight AI Integration

**Client:** `src/cardsight.js` mirrors the subset of the `cardsightai` SDK the app uses (same `{ data, error }` shape) but sends every call to `/api/cardsight/...` with the user's Firebase ID token. The Cloud Run function in `functions/index.js` checks the path against an allowlist and adds the API key from the `CARDSIGHT_API_KEY` secret. Never put the key in a `VITE_` env var: those are baked into the public bundle.

### Current integrations
| Feature | Where | How |
|---------|-------|-----|
| Card pricing | `card-detail.js` | `CardsightId` field → `cardsight.pricing.get()` |
| Text search | `card-search.js` | `cardsight.catalog.search()` |
| Photo identify | `card-search.js` + `card-form.js` | `identifyPhoto(file)` (shrinks, then `cardsight.identify.card`) |
| Photo clean-up | `card-form.js`, `overflow-menu.js` | `cleanPhoto(file)` → `cardsight.cardMagic.process()` |
| Card image fetch | `card-search.js` | `cardsight.images.getCard(id, { format: 'json' })` |
| Slab label read | `card-form.js` (add by photo) + `psa-sheet.js` (Scan slab label) | Full `cardsight.identify.card(file)`: links an unlinked card (`CardsightId`) and reads the label; `slabFields(grading)` in `utils.js` maps cert, subgrades, label tier, auto grade, qualifier. The sheet then fetches the pop and uses the photo as the slab's front picture if it has none |
| Population (pop report) | `psa-sheet.js` → `services/population.js` (an unlinked card is matched first with `findCardsightMatch`) | `cardsight.population.card(id)`, picks base/parallel via `resolveParallel`, then company → grading type (Black Label when `LabelTier` is black, else Standard) → grade |

### Adding a card
`card-search.js` (scan, photo, text search) → `cardPrefill()` in `services/identify.js` → `openCardForm(null, ctx, prefill)`.
- One `identify.card` call gives everything: attributes (RC/AUTO/MEM), team (`description`), slab label, other cards it could be (`card.suggestions`, Medium/Low only) and `parallelSuggestions` (offered as chips that add to Set; never filled in by themselves). Other `detections` are other cards in the same photo.
- `High` confidence skips the results and opens the form; "Not this card?" goes back to them.
- **Which picture** (`offerPictures()` in `card-form.js`): your photo shows first; the version cleaned up by CardMagic replaces it, or the catalog's if that fails (only then is it fetched). Chips let you choose. Nothing waits: a card saved earlier gets its picture afterwards. Only the chosen picture is stored.
- CardMagic (`cleanPhoto()` in `services/clean-photo.js`) is one call per photo and wants the original file, not a shrunk one. It's skipped when the photo has several cards (they come back as a zip). Slabs come back whole. Saved cards: "Clean up photo" in the card's menu, with Undo.
- A player who isn't in the collection is created with the card ("New player…" in the Player list). Names are matched with `findPlayer()`, which ignores accents, case and punctuation.
- Team lists the teams the player already has, plus "New team…" (typed in `f_newteam`, suggesting teams from every card) and "No team". Read it with `_team()`, not from the select.
- "You already have this card": `findCopies()` in `services/identify.js` compares player, year, number and set as the form is filled in (new cards only). A set that only partly matches says "may", since it can be another version.
- TCDB link (`Card Information`): there is no TCDB API, so "Find on TCDB" (`tcdbSearch()` in `utils.js`) opens a web search for the card, and "Paste link" fills in the copied address.
- "Add & next" reads the form, closes it, saves in the background and starts the next card the same way. It opens the camera inside the tap: don't `await` anything before `next()` in `saveCard()`.

---

## Important Patterns

### Window hook pattern (avoiding circular imports)
`gestures.js` calls `window._openBadgePicker`, `window._openRowMenu`, etc. These are set in `main.js` after importing the actual functions. Same pattern for `window._navigateCard`, `window._openLightbox`, `window._openCardForm`.

### Card navigation context
`handleCardTap(cardId, ctx)`: `ctx` is `'player'`, `'collection'`, or `'graded'` and decides the address and which list prev/next swipes through (`state.cardNeighbours()`). Going card to card replaces the history entry, so Back closes the card.

### Lists
Collection, Graded and a player's cards are drawn by `createCardList()` in `src/list.js`, the player tiles by `createGrid()`. Pages work out what to show and call `list.show(groups, { reset, extra })`; never write to a list's `innerHTML`.

- A row is rebuilt only when its card is a different object or its `extra` string changed, so **anything a row shows that isn't on the card itself must be in `extra`** (player name, sort mode, owned count).
- `state.js` keeps the same object for documents that didn't change. **Never edit a card or player in place**; save it and let the snapshot replace it.
- A group of rows is one rounded shape (`.collection-card-list`: 6px blocks, 3px gaps, like an `.st-panel`). The saved value and gain show on the right of a row, the sale if it's sold, or the price paid in the Price paid sort.
- Graded shows the whole slab (`object-fit: contain`), with your slab count, average and 10s in `#gradedSummary` above the list (hidden while searching).
- Each group is a section holding its heading and rows, so a sticky heading is pushed out by the next one. Page headers hide by moving `top` through `--dock`, the same as the headings; don't animate them with transforms (see PAGE HEADERS in `style.css`).
- Rows far from the screen don't exist yet, so don't look up a card's row in the DOM to find out about the card.
- Pass `keepPlace` to the page's render function when the data changed, and leave it out when the filter, search or sort did (back to the top).
- Look players up with `state.playerById(id)` / `state.playerName(card)`, and sort with `compareText` / `compareNumber` from `utils.js`.

### Photos
- **Show** a photo with `photo(url)` (lists, tiles) or `photo(url, 'large')` (the card itself), from `utils.js`. It points at `/_photo/…`, which `public/photo-sw.js` answers with a reduced copy saved on the phone. `getCleanImg()` gives the original address; use it for saving, not for showing.
- **Add** a photo with `savePhoto(col, id, field, folder, file)` from `photos.js`, never `uploadBytes` directly. It waits in IndexedDB until uploaded, then writes the address to the card. Until then `state` puts a `blob:` address in that field so it shows everywhere; `firebase.js` strips those from every save. When a photo is removed or swapped for a link, also call `dropPhoto()`.

### New versions
The service worker is in `prompt` mode: a new version installs and waits, `update-bar.js` offers it, and tapping Update activates it and reloads. It looks for one at startup, on returning to the app, on reconnecting and hourly. Don't call `skipWaiting()` anywhere else: it would swap files under an open form.

### Offline
`setDoc` / `updateDoc` / `deleteDoc` from `src/firebase.js` go through `settle()`: they return at once when offline and after 3 seconds at most, with Firestore sending the write later. Don't import them from `firebase/firestore`, and don't use `addDoc` (choose the id with `doc(collection(db, 'Cards'))`, so a retry can't add the card twice).

### Search
`matchesSearch(card, query, players)` in `utils.js`, used by Collection, Graded and player detail. AND-token matching: the query splits on spaces and every token must appear in the card's text: year, set, manufacturer, sport, team, player name and id, number (with or without `#`), parallel, serial, and grading company + grade. Player ids are the name at creation, so a renamed player is only found by name via the `players` lookup.

### Settings page
Full-screen push page (`#settings-page`), not a sheet. Slides in from right with CSS `translateX(100%) → translateX(0)`.

### Badge picker
Long-press on any card row calls `window._openBadgePicker(cardId)`. Sheet (`#badgePickerSheet`) shows Sleevd/Favorite/RC/AUTO/MEM/#'d toggles. Saves to Firestore immediately on tap via `setDoc` merge. Sleevd follows `isOwned()`, so turning it on for a sold card clears the sale.

### Undo bar
`showUndo(message, onUndo)` from `components/undo-bar.js` after reversible changes: mark sold / edit sale / remove sale (restores the previous sale fields) and delete card (re-creates the document from the copy in `state.ALL_CARDS`). Removing a sale has no confirm dialog because the undo bar covers it.

### Home screen shortcuts
`shortcuts` in `public/manifest.json` open `/?go=scan` or `/?go=search`, handled at the end of `startApp()`. Scan opens the add sheet: a browser only opens the camera from a tap.

### Card detail layout
The picture with a shadow in its own colors (`.cd2-hero-shadow`, a blurred copy kept tight behind it), then the back of the card: one `.st-panel` (shared with the Profile page) with number box + name bar, badges, value (estimated value, or the sale with Edit / Undo, beside the price paid), action row, details in two columns (`facts()`), links (`data-link` gives each its own color: eBay, TCDB, the grading company) and notes. Grading and the same-set strip are panels of their own. Mark as Sold and the Cardsight match are in the Manage menu (`overflow-menu.js`).

### Profile page
Laid out like the back of a card, in the app's own colors. Every part is an `.st-panel` (a Material 3 Expressive group: 28px outer corners, 6px inner ones, 3px of page showing between its blocks; no outlines). `cardBackHTML()` is the first one: number box, name bar, vitals, a line per decade (the best of each column is marked, and the columns add up to Totals), what you paid, and "Did you know?" (`findFacts()`, a different one on each visit).
- One column on a phone in the order set in `style.css` (`#stMarket { order: 1 }` …), two `.st-col` columns when wide.
- Any row with `data-st-pick="decade:1980"` (also year, set, sport, grade, company) opens Collection with just those cards: `showPick()` → `window._showCollectionFiltered([], { label, test })` → `state.collPick`, shown as a chip that is only there while it's on.

### Same-set preview in card detail
Bottom of card detail shows other cards from same Year + Set + Sport. The strip (`.set-strip`) scrolls sideways, so the card swipe in `gestures.js` ignores touches that start on it. Tapping uses `handleCardTap(id, ctx)`.

### Dark mode toggle (nav rail)
`#railThemeToggle` button in `#nav-rail`. Toggles `'dark'` ↔ `'light'` (not system, so it always visually changes). `_syncRailThemeBtn()` syncs icon and active state. Kept in sync with Settings page theme picker.

---

## Firestore Schema

**Collection: `Cards`**
```
Player (ref id), Year, Set, Number, Manufacturer, Sport, Team,
Grading Company, Grade, Price, Card Information (URL), App Image (URL),
RC (bool), Auto (bool), Mem (bool), Numbered (bool), Owned (bool),
CardsightId (string), PSACert, PSAPop,
Sold (bool), SoldPrice (string), SoldDate (YYYY-MM-DD),
PSAPopHigher (number), PSAPopAt (ms timestamp), PSAImage/PSAImageBack (slab photos: uploaded on the registry sheet to Storage `slabs/`, or legacy PSA scans), PSAGrade (legacy),
Subgrades ({centering, corners, edges, surface}), LabelTier ('black' | 'gold'), AutoGrade, GradeQualifier,
Added (ms timestamp: when the card was added; cards from before Dec 2026 don't have it),
PopVariant ('base' | Cardsight parallel id: version picked for the pop lookup)
```
Pop fields keep their `PSA` prefix but hold whichever company's pop (from Cardsight). PSA's free cert API was discontinued in Oct 2026 (paid tiers from $179/yr), so the app no longer calls it; the cert is checked on the grader's website via `registryUrl()` in `utils.js`.

Adding a Cardsight endpoint means adding it to `CARDSIGHT_ALLOWED` in `functions/index.js`; merging deploys it. A new Cardsight key goes in Google Secret Manager as a new version of `CARDSIGHT_API_KEY`, then run the workflow by hand so the function picks it up.
A sold card keeps its `Owned` flag; `isOwned()` returns false while `Sold` is set, and `isWanted()` (unsleevd) excludes sold cards. Sale prompt + helpers live in `src/components/sold-prompt.js`.

**Collection: `Players`** (document id = player name at creation; renaming changes `Player`, not the id)
```
Player (name), Sport, Main Image (URL), Banner_Image (URL)
```
