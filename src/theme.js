const KEY = 'sleevd-theme'

export function getThemePref() {
  return localStorage.getItem(KEY) || 'system'
}

let _overPhoto = false

/** The phone picks white or dark status bar icons from the theme color */
export function setStatusBarOverPhoto(on) {
  if (on === _overPhoto) return
  _overPhoto = on
  _paintThemeColor()
}

function _paintThemeColor() {
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.content = _overPhoto || document.documentElement.dataset.theme === 'dark' ? '#13141E' : '#c2caf0'
}

export function applyTheme(pref) {
  const isDark = pref === 'dark' ||
    (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light'
  _paintThemeColor()
}

export function setThemePref(pref) {
  localStorage.setItem(KEY, pref)
  applyTheme(pref)
}

export function initTheme() {
  applyTheme(getThemePref())
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (getThemePref() === 'system') applyTheme('system')
  })
}
