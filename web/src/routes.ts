/* KENZ-ROUTES: every public screen has its own address, so a store or a product can be shared, a
 * refresh lands back on the same screen, and the browser's back button walks back through the app.
 *
 * A real path (/store/roma) needs the server to hand index.html to a path it has no file for, which
 * is what the vercel.json that comes with this fix does. The app also still understands the older
 * ?store= link (the QR codes printed before this) and the code email's #otp= link.
 *
 * Writing is replace, never push: the app already keeps one spare history entry for its own back
 * handling (nav.ts), and a second entry per screen would cost two back presses to leave a screen.
 */
export type Screen = 'landing' | 'login' | 'market' | 'store' | 'product' | 'cart' | 'orders' | 'settings' | 'privacy' | 'terms'
export type Route = { screen: Screen; slug?: string; id?: number }

/** The screen the current address names. Unknown addresses fall back to the landing page. */
export function readRoute(): Route {
  if (/[#&]otp=\d{6}/.test(location.href)) return { screen: 'login' }   // KENZ-OTP-LINK: the code email
  const parts = location.pathname.replace(/\/+$/, '').split('/').filter(Boolean)
  const first = parts[0] || ''
  if (!first) {
    const s = new URLSearchParams(location.search).get('store')   // KENZ-QR: the printed ?store= link
    return s ? { screen: 'store', slug: s } : { screen: 'landing' }
  }
  if (first === 'login') return { screen: 'login' }
  if (first === 'market') return { screen: 'market' }
  if (first === 'store' && parts[1]) return { screen: 'store', slug: decodeURIComponent(parts[1]) }
  if (first === 'product' && parts[1]) return { screen: 'product', id: Number(parts[1]) || 0 }
  if (first === 'cart') return { screen: 'cart' }
  if (first === 'orders') return { screen: 'orders' }
  if (first === 'settings') return { screen: 'settings' }
  if (first === 'privacy') return { screen: 'privacy' }
  if (first === 'terms') return { screen: 'terms' }
  return { screen: 'landing' }
}

/** The address of a screen, as it goes in the address bar and in a shared link. */
export function routePath(r: Route): string {
  switch (r.screen) {
    case 'login': return '/login'
    case 'market': return '/market'
    case 'store': return `/store/${encodeURIComponent(r.slug || '')}`
    case 'product': return `/product/${r.id || ''}`
    case 'cart': return '/cart'
    case 'orders': return '/orders'
    case 'settings': return '/settings'
    case 'privacy': return '/privacy'
    case 'terms': return '/terms'
    default: return '/'
  }
}

export function writeRoute(r: Route) {
  if (typeof history === 'undefined' || !history.replaceState) return
  if (/[#&]otp=\d{6}/.test(location.hash)) return   // the code link is being read: leave it alone
  const next = routePath(r)
  if (location.pathname + location.search === next) return
  try { history.replaceState(history.state, '', next) } catch { /* older browser */ }
}

/** A full link to a screen, for sharing. */
export function routeLink(r: Route) {
  return location.origin + routePath(r)
}
