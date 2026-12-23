// "New version ready": the new version downloads in the background and waits.
// Update switches to it (the address, so your place, is kept). Not now leaves
// it waiting; it takes over by itself once the app has been fully closed.
const CHECK_EVERY = 60 * 60 * 1000

export async function initUpdates() {
  if (!import.meta.env.PROD || !navigator.serviceWorker) return
  let reg
  try { reg = await navigator.serviceWorker.register('/sw.js') } catch (e) { console.error('Service worker:', e) }
  if (!reg) return // blocked by the browser

  // No controller means this is the first visit, not an update
  const offer = () => { if (reg.waiting && navigator.serviceWorker.controller) showBar(reg) }
  offer()
  reg.addEventListener('updatefound', () => {
    const next = reg.installing
    next?.addEventListener('statechange', () => { if (next.state === 'installed') offer() })
  })

  // An installed app can stay open for days: look again on coming back to it
  const check = () => { if (navigator.onLine) reg.update().catch(() => {}) }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check() })
  addEventListener('online', check)
  setInterval(check, CHECK_EVERY)
}

function showBar(reg) {
  if (document.getElementById('update-bar')) return
  const bar = document.createElement('div')
  bar.id = 'update-bar'
  bar.className = 'undo-bar'
  bar.setAttribute('role', 'status')
  bar.innerHTML = `
    <span class="undo-bar-text">New version ready</span>
    <button type="button" class="undo-bar-btn" data-later>Not now</button>
    <button type="button" class="undo-bar-btn" data-update>Update</button>`
  document.body.appendChild(bar)
  requestAnimationFrame(() => bar.classList.add('show'))

  bar.querySelector('[data-later]').onclick = () => {
    bar.classList.remove('show')
    setTimeout(() => bar.remove(), 250)
  }
  bar.querySelector('[data-update]').onclick = e => {
    e.currentTarget.disabled = true
    e.currentTarget.textContent = 'Updating…'
    const reload = () => location.reload()
    navigator.serviceWorker.addEventListener('controllerchange', reload, { once: true })
    setTimeout(reload, 5000)
    reg.waiting?.postMessage({ type: 'SKIP_WAITING' })
  }
}
