declare const __SP_VERSION__: string
declare const __SP_DIR__: string

// tiny footer so we can tell which build and which folder is really running
export function initDiag() {
  const el = document.createElement('div')
  el.className = 'spdiag'
  const base = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'
  const render = (api: string) => { el.textContent = `web ${__SP_VERSION__} | api ${api} | ${__SP_DIR__} | ${location.host}` }
  render('...')
  document.body.appendChild(el)
  fetch(base + '/openapi.json').then((r) => r.json()).then((j) => render(j.paths && j.paths['/me/email'] ? 'v5 OK' : 'OLD (restart backend)')).catch(() => render('not reachable'))
  navigator.serviceWorker?.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {})
}
