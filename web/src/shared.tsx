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
export const curLabel = () => (getLang() === 'en' ? 'EGP' : '\u062c.\u0645')
export const egp = (n: number) => {
  const v = Math.round(n)
  const digits = Math.abs(v).toLocaleString('en-US')
  const sign = v < 0 ? '\u200e-' : ''
  return `\u2066${sign}${digits} ${curLabel()}\u2069`
}

/** Pictures the API keeps in the row come back as a short path; the image itself is fetched from the API
 *  origin, which the browser then caches. Anything else (a data URL, an outside link) is used as it is. */
export const imgSrc = (u?: string) => (!u ? '' : u.startsWith('/public/img/') ? BASE.replace(/\/$/, '') + u : u)

export const STATUS: Record<string, string> = { new: 'جديد', shipped: 'اتشحن', delivered: 'اتسلم', canceled: 'اتلغى' }
export const SOURCE: Record<string, string> = { website: 'الموقع', instagram: 'إنستجرام', whatsapp: 'واتساب', other: 'تانية' }

export type OrderT = { subtotal?: number; shipping_fee?: number; governorate?: string; payment_method?: string; payment_status?: string; deposit_due?: number; deposit_info?: string; has_proof?: boolean; payment_proof?: string; status_updated_at?: string; note?: string; id: number; store_name?: string; customer_name: string; customer_phone: string; address: string; status: string; source: string; created_at: string; total: number; items: { product_id: number; quantity: number; unit_price: number; color?: string }[] }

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

export const PAYM: Record<string, string> = { cod: 'الدفع عند الاستلام', deposit: 'عربون', online: 'دفع أونلاين (تجريبي)' }
export const PAYS: Record<string, string> = { unpaid: 'لسه مدفوعش', deposit_pending: 'مستني العربون', deposit_received: 'العربون وصل', paid: 'مدفوع' }

/** KENZ-SHIPPING: the governorates a buyer picks from at checkout. The server keeps the same list
 *  (api/main.py GOVERNORATES) and refuses anything that is not on it. */
export const GOVERNORATES = ['القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'الغربية', 'المنوفية',
  'البحيرة', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'شمال سيناء', 'جنوب سيناء',
  'بني سويف', 'الفيوم', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر',
  'الوادي الجديد', 'مطروح']
