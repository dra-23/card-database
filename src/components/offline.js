// A short note when the connection goes (or was never there) and when it's back.
// Everything already on the phone keeps working; saves are sent later.
let _hide = null

export const hideNote = () => document.getElementById('offline-note')?.classList.remove('show')

export function note(icon, text, ms = 5000) {
  let el = document.getElementById('offline-note')
  if (!el) {
    el = document.createElement('div')
    el.id = 'offline-note'
    el.setAttribute('role', 'status')
    document.body.appendChild(el)
  }
  el.innerHTML = `<span class="material-symbols-outlined${icon === 'progress_activity' ? ' cf2-spin' : ''}">${icon}</span>${text}`
  requestAnimationFrame(() => el.classList.add('show'))
  clearTimeout(_hide)
  _hide = setTimeout(() => el.classList.remove('show'), ms)
}

export function initOffline() {
  const offline = () => note('cloud_off', 'Offline. Changes are saved here and sent later.')
  addEventListener('offline', offline)
  addEventListener('online', () => note('cloud_done', 'Back online'))
  if (!navigator.onLine) offline()
}
