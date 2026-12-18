export const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

import { errText } from './i18n'

export const auth = {
  get token() { return localStorage.getItem('token') },
  get role() { return localStorage.getItem('role') },
  get name() { return localStorage.getItem('name') ?? '' },
  save(d: { token: string; role: string; name: string }) {
    localStorage.setItem('token', d.token); localStorage.setItem('role', d.role); localStorage.setItem('name', d.name)
  },
  clear() { ['token', 'role', 'name'].forEach((k) => localStorage.removeItem(k)) },
  get lastEmail() { return localStorage.getItem('last_email') ?? '' },
}

export class NetError extends Error {}

export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(BASE + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(auth.token ? { Authorization: `Bearer ${auth.token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new NetError('مش قادر أوصل للسيرفر. اتأكدي إن شاشة الباك إند شغالة وجربي تاني')
  }
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 && auth.token && !path.startsWith('/auth/')) { auth.clear(); location.reload() }
  if (!res.ok) {
    if (res.status >= 500) throw new Error('حصل خطأ في السيرفر. جربي تاني بعد ثواني')
    const d = data.detail
    throw new Error(typeof d === 'string' ? errText(d) : Array.isArray(d) ? 'بيانات غلط: راجعي الحقول' : 'حصل خطأ')
  }
  return data as T
}

export type Product = {
  id: number; name: string; category: string; price: number; cost: number
  quantity: number; min_quantity: number; image_url: string; colors: { name: string; hex: string; image_url: string }[]; low_stock: boolean
}
