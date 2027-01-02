import { useEffect, useRef, useState } from 'react'
import { BASE } from './api'
import { getLang } from './i18n'

export function Count({ to, suffix = '' }: { to: number; suffix?: string }) {
  const [v, setV] = useState(0)
  const raf = useRef(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setV(to); return }
    const t0 = performance.now()
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 900)
      setV(to * (1 - Math.pow(1 - p, 3)))
      if (p < 1) raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf.current)
  }, [to])
  return <>{Math.round(v).toLocaleString('en-US')}{suffix}</>
}

export type SummaryT = { sales: number; cost_of_goods: number; expenses: number; net_profit: number; orders: number; top_products: { name: string; sold: number }[] }
// KENZ-CURRENCY: one currency label for the whole site, following the language.
// Arabic keeps her currency mark, English shows EGP, and the number formatting stays exactly as it was.
// KENZ-FIX-43: some store names are typed with fancy Unicode letters (𝑹𝒐𝒎𝒂 𝑺𝒕𝒐𝒓𝒆). They break search,
// because nobody can type them, and they show as empty boxes on phones without that font. NFKC turns
// them back into the plain letters they are drawn to look like, so search can compare like with like.
export const plain = (s: string) => { try { return (s || '').normalize('NFKC').toLowerCase() } catch { return (s || '').toLowerCase() } }
export const toPlain = (s: string) => { try { return (s || '').normalize('NFKC') } catch { return s } }
export const hasFancy = (s: string) => (s || '') !== toPlain(s)

export const curLabel = () => (getLang() === 'en' ? 'EGP' : '\u062c.\u0645')
export const egp = (n: number) => {
  const v = Math.round(n)
  const digits = Math.abs(v).toLocaleString('en-US')
  const sign = v < 0 ? '\u200e-' : ''
  return `\u2066${sign}${digits} ${curLabel()}\u2069`
}

/** KENZ-SETTLEMENT: money with its piastres, so a column of amounts adds up to the total printed
 *  under it by hand. A whole pound still shows without «.00». */
/** KENZ-DATES: one date for the whole app - «10 يناير 2027», Latin digits, following the language.
 *  Every place that used to print the first ten characters of a timestamp uses this instead. */
export const fmtDate = (iso?: string | null, withYear = true) => {
  if (!iso) return ''
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z')
  if (isNaN(d.getTime())) return String(iso).slice(0, 10)
  const opts: Intl.DateTimeFormatOptions = withYear ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short' }
  try { return d.toLocaleDateString(getLang() === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn', opts) } catch { return String(iso).slice(0, 10) }
}

export const egp2 = (n: number) => {
  const v = Math.round((Number(n) || 0) * 100) / 100
  const digits = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
  const sign = v < 0 ? '\u200e-' : ''
  return `\u2066${sign}${digits} ${curLabel()}\u2069`
}

/** Pictures the API keeps in the row come back as a short path; the image itself is fetched from the API
 *  origin, which the browser then caches. Anything else (a data URL, an outside link) is used as it is. */
export const imgSrc = (u?: string) => (!u ? '' : u.startsWith('/public/img/') ? BASE.replace(/\/$/, '') + u : u)

export const STATUS: Record<string, string> = { new: 'جديد', shipped: 'اتشحن', delivered: 'اتسلم', canceled: 'اتلغى' }
export const SOURCE: Record<string, string> = { website: 'الموقع', instagram: 'إنستجرام', whatsapp: 'واتساب', other: 'تانية' }

export type OrderT = { subtotal?: number; shipping_fee?: number; governorate?: string; payment_method?: string; payment_status?: string; deposit_due?: number; deposit_info?: string; has_proof?: boolean; payment_proof?: string; status_updated_at?: string; note?: string; id: number; store_name?: string; customer_name: string; customer_phone: string; address: string; status: string; source: string; created_at: string; total: number; items: { product_id: number; name?: string; quantity: number; unit_price: number; color?: string; size?: string }[] 
  // KENZ-COMMISSION-VISIBLE: the store's own 5% on this order (seller's copy only)
  commission_percent?: number; commission_amount?: number; commission_at?: string }

/** KENZ-SETTLEMENT: what a merchant owes, and every settlement point with its own amount and state. */
export type SettleT = { mode: string; days: string; days_set: boolean; today: number; week: number; owed: number
  paid: number; blocked: boolean; next_due_at: string
  pay: { instapay: string; vodafone: string; set: boolean }
  points: { id: number; due_at: string; amount: number; carried: number; total: number; orders_count: number
    status: string; claimed_at: string; paid_at: string }[] }

/** KENZ-SETTLEMENT-DAYS: the three settlement days, the way a merchant reads them. The stored value
 *  is still a plain list underneath, but nobody ever sees it as one. */
export const DAY_CHOICES = [
  { key: '10', ar: 'يوم 10', en: 'The 10th' },
  { key: '20', ar: 'يوم 20', en: 'The 20th' },
  { key: 'last', ar: 'آخر الشهر', en: 'Month end' },
]
const daysOn = (s: string) => new Set((s || '').split(',').map((x) => x.trim()).filter(Boolean))
export const daysLabel = (s: string) => {
  const on = daysOn(s)
  const ar = getLang() !== 'en'
  const parts = DAY_CHOICES.filter((d) => on.has(d.key)).map((d) => (ar ? d.ar : d.en))
  if (!parts.length) return ar ? 'لسه مش متحددة' : 'not set yet'
  return parts.join(ar ? ' و' : ' and ')
}
export function DaysPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const on = daysOn(value)
  const ar = getLang() !== 'en'
  const toggle = (k: string) => {
    const next = new Set(on)
    if (next.has(k)) next.delete(k); else next.add(k)
    onChange(DAY_CHOICES.filter((d) => next.has(d.key)).map((d) => d.key).join(','))
  }
  return <div className="kz-days">
    {DAY_CHOICES.map((d) => <button type="button" key={d.key} aria-pressed={on.has(d.key)}
      className={'kz-day' + (on.has(d.key) ? ' on' : '')} onClick={() => toggle(d.key)}>{ar ? d.ar : d.en}</button>)}
  </div>
}

export type ColorT = { name: string; hex: string; image_url: string }

/** Shrinks a picked photo to max 480px JPEG and returns it as a data URL (stored with the product).
 *  A transfer receipt keeps its size a little bigger, so the amount and the date stay readable. */
export function resizeImage(file: File, max = 480, quality = 0.75): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image(); const url = URL.createObjectURL(file)
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height))
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', quality))
    }
    img.src = url
  })
}

export const PAYM: Record<string, string> = { cod: 'الدفع عند الاستلام', deposit: 'عربون', instapay: 'إنستاباي', vodafone: 'فودافون كاش' }
export const PAYS: Record<string, string> = { unpaid: 'لسه مدفوعش', deposit_pending: 'مستني العربون', deposit_received: 'العربون وصل', transfer_pending: 'مستني تأكيد المبلغ', paid: 'مدفوع' }

/** KENZ-SHIPPING: the governorates a buyer picks from at checkout. The server keeps the same list
 *  (api/main.py GOVERNORATES) and refuses anything that is not on it. */
export const GOVERNORATES = ['القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'الغربية', 'المنوفية',
  'البحيرة', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'شمال سيناء', 'جنوب سيناء',
  'بني سويف', 'الفيوم', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر',
  'الوادي الجديد', 'مطروح']
