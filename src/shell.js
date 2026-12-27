import { sportChipsHTML } from './utils.js'

/** Renders the full app HTML into #app */
export function renderShell() {
  document.getElementById('app').innerHTML = authScreenHTML() + appShellHTML()
}

const SPORT_CHIPS = sportChipsHTML()

// Loading skeletons — shown until Firestore's first snapshot, then replaced
// wholesale by each page's first render
const times = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('')
const SKEL_PLAYERS = times(8, () => `
  <div class="player-tile skel-tile" aria-hidden="true">
    <div class="tile-img skel"></div>
    <div class="tile-text-bar"><div class="skel skel-line" style="width:72%"></div><div class="skel skel-line skel-line-sm" style="width:42%"></div></div>
  </div>`)
const SKEL_ROWS = `<div class="skel-group-header" aria-hidden="true"><div class="skel skel-line" style="width:70px"></div></div><div class="collection-card-list">` + times(9, i => `
  <div class="card-item skel-row" aria-hidden="true">
    <div class="card-thumb skel"></div>
    <div class="card-info"><div class="skel skel-line" style="width:${[62, 48, 70, 55][i % 4]}%"></div><div class="skel skel-line skel-line-sm" style="width:38%"></div><div class="skel skel-chip"></div></div>
  </div>`) + `</div>`
const SKEL_GRADED = `<div class="skel-group-header" aria-hidden="true"><div class="skel skel-line" style="width:110px"></div></div><div class="graded-grid">` + times(6, () => `
  <div class="graded-tile skel-tile" aria-hidden="true">
    <div class="graded-tile-img skel"></div>
    <div class="graded-tile-bar"><div class="skel skel-line" style="width:46%"></div><div class="skel skel-line skel-line-sm" style="width:70%"></div></div>
  </div>`) + `</div>`
// One-tap filter chips (wired in main.js → wireFilterChips). An active chip
// fills with its badge color; "Clear" shows while any are on.
const CHIP_SPECS = [
  ['Unsleevd', 'var(--md-accent)'], ['Favorite', '#C9A227'], ['Graded', '#2E7D32'],
  ['RC', '#E8192C'], ['AUTO', '#B8860B'], ['MEM', '#1565C0'], ["#'d", '#78909C'],
  ['Sold', '#6D4C41'],
]
const filterChips = (id, keys, lead = '') => `
  <div class="filter-chips" id="${id}" role="toolbar" aria-label="Filters">
    ${lead}
    ${keys.map((key, i) => `<button type="button" class="fchip" data-chip="${key}" style="--chip:${CHIP_SPECS[i][1]}" aria-pressed="false"><span class="material-symbols-outlined fchip-check">check</span>${CHIP_SPECS[i][0]}</button>`).join('')}
    <button type="button" class="fchip-clear"><span class="material-symbols-outlined">close</span>Clear</button>
  </div>`

// Collection sort — leads the chip row so it's visible without scrolling;
// opens #collSortMenu (main.js → wireCollectionSort). The chip after it shows
// only for what was tapped on Profile (a decade, a sport…); tap it to drop it
const SORT_CHIP = `
    <button type="button" class="fchip fchip-sort" id="collSortBtn" aria-haspopup="menu" aria-expanded="false">
      <span class="material-symbols-outlined">swap_vert</span><span id="collSortLabel">Year</span><span class="material-symbols-outlined fchip-caret">arrow_drop_down</span>
    </button>
    <span class="fchip-divider" aria-hidden="true"></span>
    <button type="button" class="fchip fchip-pick" data-chip="collPick" style="--chip:var(--md-accent)"><span class="material-symbols-outlined fchip-check">check</span><span id="collPickLabel"></span></button>`

const SKEL_STATS = `<div class="stats-content" aria-hidden="true">
  <div class="skel skel-panel"></div>
  <div class="skel skel-panel"></div>
</div>`

function authScreenHTML() {
  return `
<div id="auth-screen" style="display:none; position:fixed; inset:0; background:var(--md-surface-1); z-index:9999; align-items:center; justify-content:center; flex-direction:column; gap:0;">
  <div style="display:flex; flex-direction:column; align-items:center; gap:24px; padding:48px 32px; background:#fff; border-radius:32px; box-shadow:0 8px 40px rgba(0,0,0,0.12); max-width:360px; width:calc(100% - 48px);">
    <img src="/logo.png" style="width:72px; height:72px; border-radius:20px;" onerror="this.style.display='none'">
    <div style="text-align:center;">
      <div style="font-family:'Google Sans Display'; font-size:36px; font-weight:700; line-height:1;">sleevd</div>
      <div style="font-size:16px; color:var(--md-on-surface-variant); margin-top:6px;">Your sports card collection</div>
    </div>
    <button id="signInBtn" style="display:flex; align-items:center; gap:12px; width:100%; height:52px; border-radius:26px; border:1.5px solid #dadce0; background:#fff; font-family:'Google Sans',sans-serif; font-size:16px; font-weight:600; color:#3c4043; cursor:pointer; padding:0 20px; justify-content:center; transition:background 0.15s; box-shadow:0 2px 8px rgba(0,0,0,0.06);">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="20" height="20"><path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v8.7h12.4c-.5 2.9-2.1 5.3-4.5 6.9v5.7h7.3c4.3-4 6.9-9.8 6.9-16.7z"/><path fill="#34A853" d="M24 47c6.2 0 11.4-2 15.2-5.5l-7.3-5.7c-2.1 1.4-4.7 2.2-7.9 2.2-6 0-11.1-4.1-13-9.6H3.5v5.9C7.3 41.8 15 47 24 47z"/><path fill="#FBBC05" d="M11 28.4c-.5-1.4-.7-2.9-.7-4.4s.3-3 .7-4.4v-5.9H3.5C1.3 17.3 0 20.5 0 24s1.3 6.7 3.5 9.3l7.5-5.9z"/><path fill="#EA4335" d="M24 9.5c3.4 0 6.4 1.2 8.8 3.4l6.6-6.6C35.4 2.5 30.1 0 24 0 15 0 7.3 5.2 3.5 12.8l7.5 5.9c1.9-5.5 7-9.2 13-9.2z"/></svg>
      Sign in with Google
    </button>
  </div>
</div>`
}

function appShellHTML() {
  return `
<div id="status-bar-fill" style="position:fixed;top:0;left:0;right:0;height:env(safe-area-inset-top);background:var(--md-surface-1);z-index:9999;pointer-events:none;"></div>

<div id="app-shell">

  <!-- CONTENT ROW: nav rail + page area -->
  <div id="content-row">

  <!-- NAVIGATION RAIL (≥840px; the pill at the bottom below that) -->
  <nav id="nav-rail" aria-label="Main">
    <img id="railLogo" src="/logo.png" alt="" onerror="this.style.display='none'">
    <button class="rail-item active" id="rail-players"    data-page="players">
      <span class="material-symbols-outlined">cards_stack</span>
      <span class="rail-label">Players</span>
    </button>
    <button class="rail-item" id="rail-collection" data-page="collection">
      <span class="material-symbols-outlined">inventory_2</span>
      <span class="rail-label">Collection</span>
    </button>
    <button class="rail-item" id="rail-graded"    data-page="graded">
      <span class="material-symbols-outlined">g_mobiledata_badge</span>
      <span class="rail-label">Graded</span>
    </button>
    <button class="rail-item" id="rail-stats"     data-page="stats">
      <span class="material-symbols-outlined">person</span>
      <span class="rail-label">Profile</span>
    </button>
    <div style="flex:1;"></div>
    <button class="rail-item" id="railThemeToggle" title="Toggle dark mode">
      <span class="material-symbols-outlined" id="railThemeIcon">dark_mode</span>
    </button>
    <button id="signOutBtn" class="rail-item" title="Sign out" style="opacity:0.6;">
      <span class="material-symbols-outlined">logout</span>
      <span class="rail-label">Sign Out</span>
    </button>
  </nav>

    <div id="page-container">
      <div id="page-track">

        <!-- SLOT 0: Players -->
        <div class="page-slot" id="slot-players">
          <div class="view" id="gallery-view">
            <div class="scroll-body" id="galleryScrollBody">
              <div class="page-head">
                <div class="top-bar">
                  <span class="brand">Players</span>
                  <div class="total-count-pill total-count-words" id="totalOwnedCounter">–</div>
                  <button class="top-bar-icon-btn" data-page="stats" aria-label="Profile">
                    <span class="material-symbols-outlined">person</span>
                  </button>
                </div>
              </div>
              <div class="player-grid" id="playerGrid">${SKEL_PLAYERS}</div>
            </div>
            <button class="wide-fab" id="addPlayerFab" title="Add player">
              <span class="material-symbols-outlined" style="font-size:26px;">person_add</span>
            </button>
          </div>
        </div>

        <!-- SLOT 1: Collection -->
        <div class="page-slot" id="slot-collection">
          <div class="view" id="collection-view">
            <div class="master-col" style="height:100%;">
              <div class="scroll-body" id="collectionScrollBody">
                <!-- .page-head sticks to the top of its own list on every
                     screen size; phones slide it away while scrolling down -->
                <div class="page-head">
                  <div class="top-bar">
                    <span class="brand">Collection</span>
                    <div class="total-count-pill" id="collectionOwnedCounter">0</div>
                    <button class="top-bar-icon-btn" data-page="stats" aria-label="Profile">
                      <span class="material-symbols-outlined">person</span>
                    </button>
                  </div>
                  <div class="search-filter-row" id="collSearchRow">
                    <div class="search-wrap">
                      <input type="text" id="collSearchInput" class="search-input-expressive" placeholder="Search player, set, team, #…">
                      <button class="search-clear-btn" tabindex="-1" id="collSearchClear">
                        <span class="material-symbols-outlined" style="font-size:18px;">close</span>
                      </button>
                    </div>
                  </div>
                  ${filterChips('collFilterChips', ['collWishlist', 'collFavorite', 'collGraded', 'collRC', 'collAuto', 'collMem', 'collNumbered', 'collSold'], SORT_CHIP)}
                </div>
                <div id="collectionList">${SKEL_ROWS}</div>
              </div>
              <div class="fast-scroll-bar" id="collFastScroll"><div class="fast-scroll-thumb"></div></div>
              <button class="wide-fab" id="addCardCollFab" title="Add card">
                <span class="material-symbols-outlined" style="font-size:26px;">add</span>
              </button>
            </div>
          </div>
        </div>

        <!-- SLOT 2: Graded -->
        <div class="page-slot" id="slot-graded">
          <div class="view" id="graded-view">
            <div class="master-col" style="height:100%;">
              <div class="scroll-body" id="gradedScrollBody">
                <div class="page-head">
                  <div class="top-bar">
                    <span class="brand">Graded</span>
                    <div class="total-count-pill" id="gradedCounter">0</div>
                    <button class="top-bar-icon-btn" data-page="stats" aria-label="Profile">
                      <span class="material-symbols-outlined">person</span>
                    </button>
                  </div>
                  <div class="search-filter-row" id="gradedSearchRow">
                    <div class="search-wrap">
                      <input type="text" id="gradedSearchInput" class="search-input-expressive" placeholder="Search player, set, grade…">
                      <button class="search-clear-btn" tabindex="-1" id="gradedSearchClear">
                        <span class="material-symbols-outlined" style="font-size:18px;">close</span>
                      </button>
                    </div>
                  </div>
                </div>
                <div class="graded-summary" id="gradedSummary" hidden></div>
                <div id="gradedList">${SKEL_GRADED}</div>
              </div>
            </div>
          </div>
        </div>

        <!-- SLOT 3: Stats -->
        <div class="page-slot" id="slot-stats">
          <div class="view" id="stats-view">
            <div class="scroll-body" id="statsScrollBody">
              <div class="page-head">
                <div class="top-bar">
                  <span class="brand">Profile</span>
                  <button class="top-bar-icon-btn" id="settingsBtn" aria-label="Settings">
                    <span class="material-symbols-outlined">settings</span>
                  </button>
                </div>
              </div>
              <div id="statsContent">${SKEL_STATS}</div>
            </div>
          </div>
        </div>

      </div><!-- /page-track -->

      <!-- Detail view (player cards) -->
      <div class="view" id="detail-view">
        <div class="master-col">
          <div class="scroll-body" id="detailScrollBody">
            <!-- Banner, photo, name and counts scroll away with the list -->
            <div id="detailHero">
            <div id="playerBannerSection">
              <img id="playerBanner" style="width:100%; height:100%; object-fit:cover;">
              <div style="position:absolute; inset:0; background:linear-gradient(transparent, var(--md-surface));"></div>
              <button class="top-bar-icon-btn" id="editPlayerBtn" aria-label="Edit player" style="position:absolute; top:calc(env(safe-area-inset-top) + 12px); right:56px; background:rgba(0,0,0,0.28); color:#fff; backdrop-filter:blur(8px); -webkit-backdrop-filter:blur(8px);">
                <span class="material-symbols-outlined">edit</span>
              </button>
              <button class="top-bar-icon-btn" data-page="stats" aria-label="Profile" style="position:absolute; top:calc(env(safe-area-inset-top) + 12px); right:12px; background:rgba(0,0,0,0.28); color:#fff; backdrop-filter:blur(8px); -webkit-backdrop-filter:blur(8px);">
                <span class="material-symbols-outlined">person</span>
              </button>
            </div>

            <div id="playerThumbSection">
              <img id="playerThumb" style="width:80px; height:110px; border-radius:16px; border:4px solid var(--md-surface); object-fit:cover; background:#eee; box-shadow:0 4px 12px rgba(0,0,0,0.1);">
              <div id="playerDetailPill" style="padding-bottom:8px; flex:1; min-width:0;">
                <h2 id="playerName" style="font-size:24px; font-family:'Google Sans Display'; margin:0 0 6px;"></h2>
                <div class="player-stat-pill" style="display:inline-flex;">
                  <span class="stat-pill-label">sleevd</span>
                  <strong id="detailPillSleevd">0</strong>
                  <span class="stat-pill-sep">·</span>
                  <span class="stat-pill-label">unsleevd</span>
                  <strong id="detailPillUnsleevd">0</strong>
                  <span class="stat-pill-sep">·</span>
                  <span class="stat-pill-label">graded</span>
                  <strong id="detailPillGraded">0</strong>
                </div>
              </div>
            </div>
            </div>
            <div class="page-head">
              <div class="search-filter-row" id="detailSearchRow">
                <button class="detail-search-back-btn" id="detailSearchBackBtn" aria-label="Back">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
                </button>
                <div class="search-wrap">
                  <input type="text" id="cardSearchInput" class="search-input-expressive" placeholder="Search cards...">
                  <button class="search-clear-btn" tabindex="-1" id="cardSearchClear">
                    <span class="material-symbols-outlined" style="font-size:18px;">close</span>
                  </button>
                </div>
              </div>
              ${filterChips('detailFilterChips', ['wishlist', 'favorite', 'graded', 'rc', 'auto', 'mem', 'numbered'])}
            </div>
            <div id="cardList">${SKEL_ROWS}</div>
          </div>
          <div class="fast-scroll-bar" id="detailFastScroll"><div class="fast-scroll-thumb"></div></div>
          <button class="wide-fab" id="addCardDetailFab" title="Add card">
            <span class="material-symbols-outlined" style="font-size:26px;">add</span>
          </button>
        </div>
      </div>

      <!-- The one card detail view: a sheet over the page on small screens, a
           column beside the list from 840px (style.css → CARD PANE) -->
      <div id="card-scrim"></div>
      <aside id="card-pane" aria-label="Card details">
        <div class="sheet-handle"></div>
        <div id="swipeHint"      class="swipe-hint swipe-hint-left">← prev</div>
        <div id="swipeHintRight" class="swipe-hint swipe-hint-right">next →</div>
        <div class="tp-empty">
          <span class="material-symbols-outlined">style</span>
          <p>Select a card to view details</p>
        </div>
        <div id="card-panel"></div>
      </aside>

    </div><!-- /page-container -->

  </div><!-- /content-row -->
</div><!-- /app-shell -->

<!-- MOBILE NAV BAR (3 pages + FAB inside pill) -->
<nav id="nav-bar" aria-label="Main">
  <div id="nav-indicator"></div>
  <button class="nav-item active" id="nav-players"    data-page="players" aria-label="Players">
    <span class="material-symbols-outlined">cards_stack</span><span class="nav-label">Players</span>
  </button>
  <button class="nav-item" id="nav-collection" data-page="collection" aria-label="Collection">
    <span class="material-symbols-outlined">inventory_2</span><span class="nav-label">Collection</span>
  </button>
  <button class="nav-item" id="nav-graded"    data-page="graded" aria-label="Graded">
    <span class="material-symbols-outlined">g_mobiledata_badge</span><span class="nav-label">Graded</span>
  </button>
  <button id="nav-fab" aria-label="Add">
    <span class="material-symbols-outlined" style="font-size:24px;">add</span>
  </button>
</nav>

<!-- SETTINGS PAGE (full-screen push, slides in from right) -->
<div id="settings-page">
  <div class="settings-page-topbar">
    <button class="icon-btn" id="settingsPageBack" aria-label="Back">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
    </button>
    <span class="brand" style="font-size:20px; flex:1; margin-left:10px;">Settings</span>
  </div>
  <div class="settings-page-body">
    <div class="settings-section-title" style="padding-top:8px;">Appearance</div>
    <div class="theme-segmented" id="settingsThemeSegmented">
      <button class="theme-seg-btn" data-pref="light">
        <span class="material-symbols-outlined">light_mode</span>Light
      </button>
      <button class="theme-seg-btn" data-pref="system">
        <span class="material-symbols-outlined">brightness_auto</span>System
      </button>
      <button class="theme-seg-btn" data-pref="dark">
        <span class="material-symbols-outlined">dark_mode</span>Dark
      </button>
    </div>

    <div class="settings-section-title">Cardsight</div>
    <div id="settingsUsage" class="settings-usage"></div>

    <button class="settings-signout-btn" id="settingsSignOutBtn">
      <span class="material-symbols-outlined">logout</span>Sign out
    </button>
  </div>
</div>

<!-- BADGE PICKER SHEET -->
<div class="sheet" id="badgePickerSheet">
  <div class="sheet-handle"></div>
  <div class="sheet-body" style="padding-top:16px;">
    <div style="font-family:'Google Sans Display'; font-size:18px; font-weight:700; margin-bottom:16px;">Quick Badges</div>
    <div class="badge-picker-grid">
      <button class="badge-pick-btn" data-badge="Owned" aria-label="Sleevd">
        <span class="material-symbols-outlined">check_circle</span>
      </button>
      <button class="badge-pick-btn" data-badge="Favorite" aria-label="Favorite">
        <span class="material-symbols-outlined">star</span>
      </button>
      <button class="badge-pick-btn" data-badge="RC" aria-label="Rookie">
        <span class="badge-pick-text">RC</span>
      </button>
      <button class="badge-pick-btn" data-badge="Auto" aria-label="Autograph">
        <span class="badge-pick-text">AUTO</span>
      </button>
      <button class="badge-pick-btn" data-badge="Mem" aria-label="Memorabilia">
        <span class="badge-pick-text">MEM</span>
      </button>
      <button class="badge-pick-btn" data-badge="Numbered" aria-label="Numbered">
        <span class="badge-pick-text">#'d</span>
      </button>
    </div>
  </div>
</div>

<!-- SCRIM -->
<div class="scrim" id="globalScrim"></div>

<!-- IMAGE LIGHTBOX -->
<div id="imgLightbox">
  <button id="imgLightboxClose" aria-label="Close">✕</button>
  <button id="imgLightboxPrev" aria-label="Previous">&#8249;</button>
  <img id="imgLightboxImg" alt="">
  <button id="imgLightboxNext" aria-label="Next">&#8250;</button>
  <div id="imgLightboxCounter"></div>
</div>

<!-- CARD SEARCH SHEET -->
<div class="sheet" id="cardSearchSheet">
  <div class="sheet-handle"></div>
  <div class="sheet-body">
    <h2 style="margin-bottom:16px; font-family:'Google Sans Display';">Add Card</h2>
    <input type="file" id="cs_fileInput" accept="image/*" capture="environment" style="display:none;">
    <input type="file" id="cs_pickInput" accept="image/*" style="display:none;">
    <div class="cs-photo-btns">
      <button type="button" class="cs-scan-btn" id="csScanBtn"><span class="material-symbols-outlined">photo_camera</span>Scan card</button>
      <button type="button" class="cs-scan-btn cs-pick-btn" id="csPickBtn"><span class="material-symbols-outlined">photo_library</span>Photos</button>
    </div>
    <div class="cs-search-row">
      <div class="cs-search-input-wrap">
        <span class="material-symbols-outlined cs-search-icon">search</span>
        <input type="text" id="cs_query" class="cs-search-input" placeholder="Player, set, year…" autocomplete="off" inputmode="search">
        <button id="cs_clear" class="cs-search-clear" style="display:none;">
          <span class="material-symbols-outlined" style="font-size:18px;">close</span>
        </button>
      </div>
      <button class="expressive-btn cs-go-btn" id="csSearchBtn" style="flex-shrink:0;height:48px;width:48px;border-radius:14px;padding:0;background:var(--md-primary);color:#fff;box-shadow:none;">
        <span class="material-symbols-outlined" style="font-size:20px;">arrow_forward</span>
      </button>
    </div>
    <div id="cs_status" style="display:none; font-size:16px; padding:6px 2px; color:var(--md-on-surface-variant);"></div>
    <div id="csResults" class="cs-results"></div>
    <button class="cs-manual-btn" id="csManualBtn">Enter manually</button>
  </div>
</div>

<!-- COLLECTION SORT MENU (positioned under #collSortBtn by main.js) -->
<div class="sort-menu" id="collSortMenu" role="menu" aria-label="Sort collection"></div>

<!-- CARDSIGHT LINK SHEET -->
<div class="sheet" id="cardsightLinkSheet">
  <div class="sheet-handle"></div>
  <div class="sheet-body">
    <h2 style="margin-bottom:4px; font-family:'Google Sans Display';">Link to Cardsight</h2>
    <div id="cslCardLabel" class="csl-card-label"></div>
    <div class="cs-search-row">
      <div class="cs-search-input-wrap">
        <span class="material-symbols-outlined cs-search-icon">search</span>
        <input type="text" id="csl_query" class="cs-search-input" placeholder="Year, name, set…" autocomplete="off" inputmode="search">
      </div>
      <button class="expressive-btn cs-go-btn" id="cslSearchBtn" aria-label="Search" style="flex-shrink:0;height:48px;width:48px;border-radius:14px;padding:0;background:var(--md-primary);color:#fff;box-shadow:none;">
        <span class="material-symbols-outlined" style="font-size:20px;">arrow_forward</span>
      </button>
    </div>
    <div class="csl-hint">Pick the base card. Parallels like Tiffany are detected from your card's set name.</div>
    <div id="csl_status" style="display:none; font-size:16px; padding:6px 2px; color:var(--md-on-surface-variant);"></div>
    <div id="cslResults" class="cs-results"></div>
    <div class="csl-actions">
      <button type="button" class="csl-text-btn csl-danger" id="cslUnlinkBtn">Remove link</button>
      <button type="button" class="csl-text-btn" id="cslCancelBtn">Cancel</button>
    </div>
  </div>
</div>

<!-- CARD FORM SHEET -->
<div class="sheet cf2-sheet" id="cardFormSheet">
  <div class="sheet-handle"></div>
  <div class="cf2-header">
    <div class="cf2-titles">
      <h2 id="cardFormTitle">Add card</h2>
      <p class="cf2-sub" id="cardFormSub"></p>
    </div>
    <button type="button" class="cf2-close" data-close-forms aria-label="Close"><span class="material-symbols-outlined">close</span></button>
  </div>
  <div class="cf2-scroll">
    <input type="hidden" id="f_cardId">
    <input type="file" id="f_fileInput" accept="image/*" style="display:none;">

    <div class="cf2-photo-row">
      <button type="button" class="cf2-photo cf2-photo-sm" id="imagePreviewContainer" aria-label="Change photo">
        <span id="previewPlaceholder" class="cf2-photo-placeholder"><span class="material-symbols-outlined">add_a_photo</span></span>
        <img id="f_imagePreview" class="cf2-photo-img" style="display:none;" alt="">
      </button>
      <div class="cf2-photo-side">
        <button type="button" class="cf2-photo-action" id="selectPhotoBtn">
          <span class="material-symbols-outlined" id="selectPhotoIcon">photo_camera</span><span id="selectPhotoLabel">Add photo</span>
        </button>
        <span class="cf2-ai-tag" id="f_ai_tag" style="display:none;"></span>
        <span class="cf2-photo-hint" id="f_photo_hint">AI fills in the details from a photo</span>
        <button type="button" class="cf2-notthis" id="f_notthis" style="display:none;">Not this card?</button>
      </div>
    </div>
    <div class="cf2-pics">
      <div class="cf2-chips" id="f_pics" role="group" aria-label="Picture to use" style="display:none;"></div>
      <span class="cf2-photo-hint" id="f_pics_note" style="display:none;"></span>
    </div>
    <div class="cf2-have" id="f_have" role="status" style="display:none;">
      <img id="f_have_img" alt="">
      <div class="cf2-have-text"><strong id="f_have_title"></strong><span id="f_have_sub"></span></div>
      <button type="button" class="cf2-have-view" id="f_have_view">View</button>
    </div>

    <div class="cf2-section">
      <span class="cf2-section-label">Card</span>
      <div class="cf2-field" id="f_player_field">
        <label class="cf2-label" for="f_player">Player</label>
        <select id="f_player" class="cf2-select"></select>
        <input type="text" id="f_newplayer" class="cf2-input" placeholder="New player's name" aria-label="New player's name" autocomplete="off" autocapitalize="words" style="display:none;">
        <span class="cf2-error" id="f_player_error">Pick a player</span>
      </div>
      <div class="cf2-row2">
        <div class="cf2-field">
          <label class="cf2-label" for="f_year">Year</label>
          <input type="text" inputmode="numeric" id="f_year" class="cf2-input cf2-mono" placeholder="1991-92">
        </div>
        <div class="cf2-field">
          <label class="cf2-label" for="f_number">Card #</label>
          <input type="text" id="f_number" class="cf2-input cf2-mono">
        </div>
      </div>
      <div class="cf2-field field-suggest-wrap">
        <label class="cf2-label" for="f_set">Set</label>
        <input type="text" id="f_set" class="cf2-input" autocomplete="off">
        <div class="field-suggest-list" id="f_set_suggest"></div>
      </div>
      <div class="cf2-field" id="f_parallels_field" style="display:none;">
        <span class="cf2-label">Is it a parallel? Tap to add it to the set</span>
        <div class="cf2-chips" id="f_parallels"></div>
      </div>
      <div class="cf2-row2">
        <div class="cf2-field field-suggest-wrap">
          <label class="cf2-label" for="f_manufacturer">Manufacturer</label>
          <input type="text" id="f_manufacturer" class="cf2-input" autocomplete="off">
          <div class="field-suggest-list" id="f_manufacturer_suggest"></div>
        </div>
        <div class="cf2-field">
          <label class="cf2-label" for="f_sport">Sport</label>
          <select id="f_sport" class="cf2-select">
            <option value="">Select…</option>
            <option value="Baseball">Baseball</option>
            <option value="Basketball">Basketball</option>
            <option value="Football">Football</option>
            <option value="Hockey">Hockey</option>
            <option value="Golf">Golf</option>
            <option value="Soccer">Soccer</option>
          </select>
        </div>
      </div>
      <div class="cf2-field">
        <label class="cf2-label" for="f_team">Team</label>
        <select id="f_team" class="cf2-select"></select>
        <div class="field-suggest-wrap" id="f_newteam_wrap" style="display:none;">
          <input type="text" id="f_newteam" class="cf2-input" placeholder="Team name" aria-label="Team name" autocomplete="off" autocapitalize="words">
          <div class="field-suggest-list" id="f_newteam_suggest"></div>
        </div>
      </div>
    </div>

    <div class="cf2-section">
      <span class="cf2-section-label">Grading</span>
      <input type="hidden" id="f_grading" value="Raw">
      <div class="cf2-chips" data-choice-for="f_grading" role="radiogroup" aria-label="Grading company">
        <button type="button" class="cf2-chip" role="radio" data-value="Raw">Raw</button>
        <button type="button" class="cf2-chip" role="radio" data-value="PSA">PSA</button>
        <button type="button" class="cf2-chip" role="radio" data-value="BGS">BGS</button>
        <button type="button" class="cf2-chip" role="radio" data-value="SGC">SGC</button>
        <button type="button" class="cf2-chip" role="radio" data-value="CGC">CGC</button>
      </div>
      <div class="cf2-field" id="f_grade_field">
        <label class="cf2-label" for="f_grade">Grade</label>
        <select id="f_grade" class="cf2-select cf2-mono"></select>
      </div>
    </div>

    <div class="cf2-section">
      <span class="cf2-section-label">Attributes</span>
      <div class="cf2-attr-grid">
        <button type="button" id="f_rc_btn" class="cf2-attr-btn" data-attr="rc" aria-pressed="false">
          <span class="cf2-attr-tag">RC</span><span class="cf2-attr-name">Rookie</span>
        </button>
        <button type="button" id="f_auto_btn" class="cf2-attr-btn" data-attr="auto" aria-pressed="false">
          <span class="cf2-attr-tag">AUTO</span><span class="cf2-attr-name">Autograph</span>
        </button>
        <button type="button" id="f_mem_btn" class="cf2-attr-btn" data-attr="mem" aria-pressed="false">
          <span class="cf2-attr-tag">MEM</span><span class="cf2-attr-name">Memorabilia</span>
        </button>
        <button type="button" id="f_numbered_btn" class="cf2-attr-btn" data-attr="numbered" aria-pressed="false">
          <span class="cf2-attr-tag">#'d</span><span class="cf2-attr-name">Numbered</span>
        </button>
      </div>
      <input type="hidden" id="f_rc"       value="false">
      <input type="hidden" id="f_auto"     value="false">
      <input type="hidden" id="f_mem"      value="false">
      <input type="hidden" id="f_numbered" value="false">
      <div class="cf2-field" id="f_serial_field">
        <label class="cf2-label" for="f_serialnumber">Serial #</label>
        <input type="text" id="f_serialnumber" class="cf2-input cf2-mono" placeholder="47/99" autocomplete="off">
      </div>
    </div>

    <div class="cf2-section">
      <span class="cf2-section-label">Purchase</span>
      <div class="cf2-row2">
        <div class="cf2-field">
          <label class="cf2-label" for="f_price">Price paid</label>
          <div class="cf2-prefixed"><span class="cf2-prefix">$</span><input type="text" inputmode="decimal" id="f_price" class="cf2-input cf2-mono" placeholder="0.00"></div>
        </div>
        <div class="cf2-field">
          <label class="cf2-label" for="f_url">Reference link</label>
          <input type="url" id="f_url" class="cf2-input" placeholder="tcdb.com/…" autocomplete="off">
        </div>
      </div>
      <div class="cf2-field" id="f_tcdb" style="display:none;">
        <div class="cf2-chips">
          <a class="cf2-chip" id="f_tcdb_find" target="_blank" rel="noopener">Find on TCDB</a>
          <button type="button" class="cf2-chip" id="f_tcdb_paste">Paste link</button>
        </div>
        <span class="cf2-photo-hint" id="f_tcdb_note" role="status"></span>
      </div>
      <label class="cf2-switch-row" for="f_owned">
        <span class="cf2-switch-text">
          <span class="cf2-switch-title">I own this card</span>
          <span class="cf2-switch-sub">Marks it Sleevd. Turn off to track it as unsleevd.</span>
        </span>
        <input type="checkbox" id="f_owned" class="cf2-switch" checked>
      </label>
    </div>
  </div>

  <div class="cf2-footer">
    <button class="cf2-btn cf2-btn-cancel" id="cancelCardFormBtn">Cancel</button>
    <button class="cf2-btn cf2-btn-cancel" id="btnSaveNext">Add &amp; next</button>
    <button class="cf2-btn cf2-btn-primary" id="btnSaveCard">Add card</button>
  </div>
</div>

<!-- REGISTRY SHEET -->
<div class="sheet" id="psaSheet">
  <div class="sheet-handle"></div>
  <div class="sheet-body">
    <h2 id="registrySheetTitle" style="margin-bottom:20px; font-family:'Google Sans Display';">Registry Entry</h2>
    <div style="display:flex; flex-direction:column; gap:14px;">
      <div class="m3-field">
        <label class="m3-label">Grading Company</label>
        <select id="reg_company" class="m3-select">
          <option value="PSA">PSA</option>
          <option value="BGS">BGS</option>
          <option value="SGC">SGC</option>
          <option value="CGC">CGC</option>
        </select>
      </div>
      <div class="m3-field">
        <label class="m3-label">Cert Number</label>
        <input type="text" id="psa_cert" class="m3-input" placeholder="Cert / serial number" inputmode="numeric">
      </div>
      <div class="m3-field">
        <label class="m3-label">Pop Report</label>
        <input type="text" id="reg_pop" class="m3-input" placeholder="Population count" inputmode="numeric">
      </div>
      <div id="psaFetchStatus" style="display:none; font-size:16px; padding:0 4px; line-height:1.45; white-space:pre-line;"></div>
      <div id="popChoices" class="pop-choices" style="display:none;"></div>
      <button class="expressive-btn" id="btnScanSlab" style="display:flex; align-items:center; justify-content:center; gap:8px; background:var(--md-surface-2); color:var(--md-on-surface); height:52px; border-radius:26px;"><span class="material-symbols-outlined">photo_camera</span>Scan slab label</button>
      <div class="cf2-hint" style="margin:-6px 4px 0; font-size:13px; color:var(--md-on-surface-variant);">One photo of the slab: matches the card, reads the label and gets the pop.</div>
      <input type="file" id="slabFileInput" accept="image/*" capture="environment" hidden>
      <button class="expressive-btn" id="btnLookupPop" style="background:#002D62; color:white; height:52px; border-radius:26px;">Get pop from Cardsight</button>
      <a class="expressive-btn" id="btnOpenRegistry" target="_blank" rel="noopener" style="display:none; align-items:center; justify-content:center; text-decoration:none; background:var(--md-surface-2); color:var(--md-on-surface); height:52px; border-radius:26px;">Open on PSA</a>
      <div style="font-size:13px; font-weight:700; letter-spacing:0.5px; text-transform:uppercase; color:var(--md-on-surface-variant); margin:4px 4px -6px;">Slab photos</div>
      <div class="slab-photos" aria-label="Slab photos">
        ${['front', 'back'].map(side => `
        <div class="slab-photo" data-side="${side}">
          <button type="button" class="slab-photo-pick" data-slab-photo="${side}" aria-label="Choose ${side} slab photo">
            <img alt="">
            <span class="slab-photo-empty"><span class="material-symbols-outlined">add_a_photo</span>${side === 'front' ? 'Front' : 'Back'}</span>
          </button>
          <button type="button" class="slab-photo-remove" data-slab-photo-remove="${side}" aria-label="Remove ${side} photo" hidden><span class="material-symbols-outlined">close</span></button>
        </div>`).join('')}
        <input type="file" id="slabPhotoInput" accept="image/*" hidden>
      </div>
      <button class="expressive-btn" id="btnSavePSA" style="background:var(--md-primary); color:white; height:52px; border-radius:26px;">Save to Card</button>
      <button class="expressive-btn" id="cancelPSABtn" style="background:var(--md-surface-2); color:var(--md-on-surface); height:52px; border-radius:26px;">Cancel</button>
    </div>
  </div>
</div>

<!-- PLAYER FORM SHEET -->
<div class="sheet cf2-sheet" id="playerFormSheet">
  <div class="sheet-handle"></div>
  <div class="cf2-header">
    <div class="cf2-titles">
      <h2>Add player</h2>
      <p class="cf2-sub">Set up their page: photo, banner and sport</p>
    </div>
    <button type="button" class="cf2-close" data-close-forms aria-label="Close"><span class="material-symbols-outlined">close</span></button>
  </div>
  <div class="cf2-scroll">
    <input type="file" id="pf_mainFileInput" accept="image/*" style="display:none;">
    <input type="file" id="pf_bannerFileInput" accept="image/*" style="display:none;">

    <!-- Live preview of the player page header -->
    <div class="cf2-page-preview">
      <button type="button" class="cf2-banner" id="pf_selectBannerBtn" aria-label="Choose banner photo">
        <img id="pf_bannerImgPreview" class="cf2-photo-img" style="display:none;" alt="">
        <span id="pf_bannerImgPlaceholder" class="cf2-banner-ph">Add a banner photo</span>
        <span class="cf2-cam material-symbols-outlined">photo_camera</span>
      </button>
      <button type="button" class="cf2-avatar" id="pf_selectMainBtn" aria-label="Choose player photo">
        <img id="pf_mainImgPreview" class="cf2-photo-img" style="display:none;" alt="">
        <span id="pf_mainImgPlaceholder" class="cf2-avatar-ph material-symbols-outlined">person</span>
        <span class="cf2-cam material-symbols-outlined">photo_camera</span>
      </button>
    </div>

    <div class="cf2-field" id="pf_name_field">
      <label class="cf2-label" for="pf_name">Player name</label>
      <input type="text" id="pf_name" class="cf2-input" autocomplete="off">
      <span class="cf2-error" id="pf_name_error">Enter a name</span>
    </div>
    <div class="cf2-field">
      <span class="cf2-label">Default sport</span>
      <input type="hidden" id="pf_sport" value="Baseball">
      <div class="cf2-chips" data-choice-for="pf_sport" role="radiogroup" aria-label="Default sport">${SPORT_CHIPS}</div>
    </div>
  </div>

  <div class="cf2-footer">
    <button class="cf2-btn cf2-btn-cancel" id="cancelPlayerFormBtn">Cancel</button>
    <button class="cf2-btn cf2-btn-primary" id="btnSavePlayer">Add player</button>
  </div>
</div>

`
}
