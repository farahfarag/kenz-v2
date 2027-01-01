// KENZ-GUEST-CART: a visitor can shop before making an account. The cart lives in this browser, not
// on the server, and the moment they sign in it moves into their account in one go. Nothing here
// talks to the server until that sign-in.
import { api } from './api'

export type GuestLine = {
  id: number; product_id: number; store_id?: number; store_name?: string; name: string; color?: string
  image_url?: string; price: number; quantity: number; line_total: number
}
export type GuestCart = { items: GuestLine[]; total: number }

const KEY = 'kenz_guest_cart'

export function guestRead(): GuestCart {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}')
    const items: GuestLine[] = Array.isArray(raw.items)
      ? raw.items.filter((i: GuestLine) => i && i.product_id && i.quantity > 0 && i.price >= 0)
      : []
    return { items, total: items.reduce((a, i) => a + i.line_total, 0) }
  } catch { return { items: [], total: 0 } }
}

function save(c: GuestCart): GuestCart {
  const next = { items: c.items, total: c.items.reduce((a, i) => a + i.line_total, 0) }
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* a full or locked storage must not swallow the click */ }
  return next
}

/** Add one piece. The same product in the same colour stays one line, exactly like the account's own
 *  cart, so a second press makes it two pieces instead of two lines. `max` is what is still available
 *  to this browser, so the last piece cannot be added twice. */
export function guestAdd(
  p: { id: number; store_id?: number; store_name?: string; name: string; price: number; image_url?: string },
  color: string, max: number,
): GuestCart {
  const c = guestRead()
  const row = c.items.find((i) => i.product_id === p.id && (i.color || '') === (color || ''))
  if (row) {
    if (row.quantity + 1 > max) return c
    row.quantity += 1
    row.line_total = row.price * row.quantity
  } else {
    if (max <= 0) return c
    c.items.push({
      id: -Date.now(), product_id: p.id, store_id: p.store_id, store_name: p.store_name, name: p.name, color,
      image_url: p.image_url, price: p.price, quantity: 1, line_total: p.price,
    })
  }
  return save(c)
}

/** KENZ-FIX-41: the pieces in a line, from the cart itself. One piece is the floor: taking the last one
 *  out is the line's own "مسح". */
export function guestSetQty(productId: number, color: string, qty: number, max: number): GuestCart {
  const c = guestRead()
  const row = c.items.find((i) => i.product_id === productId && (i.color || '') === (color || ''))
  if (!row) return c
  const next = Math.max(1, Math.min(Math.max(1, max), qty))
  row.quantity = next
  row.line_total = row.price * next
  return save(c)
}

export function guestRemove(id: number): GuestCart {
  return save({ items: guestRead().items.filter((i) => i.id !== id), total: 0 })
}

/** How many pieces of this product this browser is holding, so the card's number counts them. */
export function guestQty(c: GuestCart, productId: number): number {
  return c.items.filter((i) => i.product_id === productId).reduce((a, i) => a + i.quantity, 0)
}

export function guestClear() { try { localStorage.removeItem(KEY) } catch { /* nothing to clear */ } }

/** Signing in: every line goes into the account's own cart, then the browser's copy is emptied.
 *  A line the server refuses (sold out while the visitor was deciding) is dropped and named back, so
 *  the visitor is told instead of quietly losing it. */
export async function guestMerge(): Promise<{ moved: number; dropped: string[] }> {
  const c = guestRead()
  if (!c.items.length) return { moved: 0, dropped: [] }
  const dropped: string[] = []
  let moved = 0
  for (const i of c.items) {
    try {
      await api('/cart', 'POST', { product_id: i.product_id, quantity: i.quantity, color: i.color || '' })
      moved += i.quantity
    } catch { dropped.push(i.name) }
  }
  guestClear()
  return { moved, dropped }
}
