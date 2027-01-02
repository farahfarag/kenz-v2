export const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

import { errText } from './i18n'

export const auth = {
  get token() { return localStorage.getItem('token') },
  get role() { return localStorage.getItem('role') },
  get name() { return localStorage.getItem('name') ?? '' },
  save(d: { token: string; role: string; name: string }) {
    localStorage.setItem('token', d.token); localStorage.setItem('role', d.role); localStorage.setItem('name', d.name); dropCache()
  },
  clear() { ['token', 'role', 'name'].forEach((k) => localStorage.removeItem(k)); dropCache() },
  get lastEmail() { return localStorage.getItem('last_email') ?? '' },
}

export class NetError extends Error {}

/** KENZ-OWNER-GATE: the unlock key the owner panel's password screen hands back. It lives in session
 *  storage, so closing the tab locks the panel again, and it is sent with every read and write so the
 *  server can answer a panel request only when the panel is open. */
const OWNER_KEY = 'kenz_owner_key'
export const ownerKey = {
  get() { return sessionStorage.getItem(OWNER_KEY) ?? '' },
  set(k: string) { sessionStorage.setItem(OWNER_KEY, k); dropCache() },
  clear() { sessionStorage.removeItem(OWNER_KEY); dropCache() },
}

/* KENZ-FAST: a screen keeps what it already loaded.
   Every read is remembered, so going back to a screen shows its numbers at once and the fresh copy
   arrives quietly behind it - no spinner for something the app already has. A write empties the
   memory, so nothing stale survives an action, and two things are never remembered: the live stock
   poll (it has to move every few seconds) and anything under /auth. */
const CACHE = new Map<string, { at: number; data: any }>()
const INFLIGHT = new Map<string, Promise<any>>()
const FRESH_MS = 1500
const NEVER = /^\/(auth\/|public\/stock)/
export function dropCache() { CACHE.clear(); INFLIGHT.clear() }
/** Load these in the background, so the screen that needs them opens without waiting. */
export function prefetch(paths: string[]) { for (const p of paths) api(p).catch(() => {}) }

/** KENZ-LOAD: which reads are still running, so a screen can show a skeleton past a short delay.
 *  A subscription, not a poll: nothing here touches the network. */
const PENDING = new Map<string, number>()
const PENDING_SUBS = new Set<() => void>()
export function onPending(fn: () => void) { PENDING_SUBS.add(fn); return () => { PENDING_SUBS.delete(fn) } }
export function pendingFor(prefix = '') { let n = 0; for (const [k, v] of PENDING) if (k.startsWith(prefix)) n += v; return n }
function mark(path: string, d: number) { PENDING.set(path, Math.max(0, (PENDING.get(path) ?? 0) + d)); PENDING_SUBS.forEach((f) => f()) }

async function raw<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(BASE + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(auth.token ? { Authorization: `Bearer ${auth.token}` } : {}),
        ...(ownerKey.get() ? { 'X-Kenz-Key': ownerKey.get() } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new NetError('مش قادر أوصل للسيرفر. اتأكد إن شاشة الباك إند شغالة وجرّب تاني')
  }
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 && auth.token && !path.startsWith('/auth/')) { auth.clear(); location.reload() }
  if (!res.ok) {
    if (res.status >= 500) throw new Error('حصل خطأ في السيرفر. جرّب تاني بعد ثواني')
    const d = data.detail
    throw new Error(typeof d === 'string' ? errText(d) : Array.isArray(d) ? 'بيانات غلط: راجع الحقول' : 'حصل خطأ')
  }
  return data as T
}

/** Read: answered from memory at once when the app already has it, refreshed in the background.
 *  Write: goes to the server, then empties the memory. Pass force to skip the memory for one call. */
export async function api<T = any>(path: string, method = 'GET', body?: unknown, force = false): Promise<T> {
  const cacheable = method === 'GET' && !NEVER.test(path)
  if (cacheable && !force) {
    const hit = CACHE.get(path)
    if (hit) {
      if (Date.now() - hit.at > FRESH_MS) revalidate(path)
      return hit.data as T
    }
    const running = INFLIGHT.get(path)
    if (running) return running as Promise<T>  // two screens asking at once share one request
  }
  if (cacheable) mark(path, 1)
  const p = raw<T>(path, method, body)
  if (cacheable) { const done = () => mark(path, -1); p.then(done, done) }
  if (method !== 'GET') { p.then(() => CACHE.clear()).catch(() => {}); return p }  // a write makes every read old
  if (!cacheable) return p  // the live stock poll: never remembered, and it never empties anything
  keep(path, p)
  return p
}

function keep(path: string, p: Promise<any>) {
  INFLIGHT.set(path, p)
  p.then((d) => CACHE.set(path, { at: Date.now(), data: d }))
    .catch(() => {})
    .then(() => { if (INFLIGHT.get(path) === p) INFLIGHT.delete(path) })
}

function revalidate(path: string) {
  if (INFLIGHT.has(path)) return
  keep(path, raw<any>(path, 'GET'))
}

export type Product = {
  id: number; name: string; category: string; price: number; cost: number
  quantity: number; min_quantity: number; image_url: string; colors: { name: string; hex: string; image_url: string }[]; low_stock: boolean
  // KENZ-FIX-50: what the product is, and the sizes it comes in
  description?: string; sizes?: string[]
}
