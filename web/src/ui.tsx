import { useEffect, type ReactNode } from 'react'
import { Icon } from './theme'

// KENZ-CATS: one map for the whole app, in both directions. A category she typed in Arabic gets an
// English name, a slug gets its Arabic, and anything nobody mapped falls back to a neutral label
// instead of leaving Arabic sitting in the English list.
import { getLang } from './i18n'
const CAT: [string[], string, string][] = [
  [['shoes', 'shoe', 'أحذية', 'احذية'], 'أحذية', 'Shoes'],
  [['accessories', 'accessory', 'أكسسوارات', 'اكسسوارات'], 'أكسسوارات', 'Accessories'],
  [['cloths', 'clothes', 'clothing', 'ملابس'], 'ملابس', 'Clothing'],
  [['tops', 'top', 'توبات'], 'توبات', 'Tops'],
  [['bags', 'bag', 'شنط', 'حقائب'], 'شنط', 'Bags'],
  [['dresses', 'dress', 'فساتين'], 'فساتين', 'Dresses'],
  [['jewelry', 'jewellery', 'مجوهرات'], 'مجوهرات', 'Jewellery'],
  [['gold', 'ذهب'], 'ذهب', 'Gold'],
  [['silver', 'فضة'], 'فضة', 'Silver'],
  [['scarves', 'أوشحة', 'اوشحة'], 'أوشحة', 'Scarves'],
  [['abayas', 'عبايات'], 'عبايات', 'Abayas'],
  [['gifts', 'gift', 'هدايا'], 'هدايا', 'Gifts'],
  [['wallets', 'wallet', 'محافظ'], 'محافظ', 'Wallets'],
  [['home', 'المنزل', 'منزل'], 'المنزل', 'Home'],
  [['fashion', 'أزياء', 'ازياء'], 'أزياء', 'Fashion'],
  [['beauty', 'جمال'], 'جمال', 'Beauty'],
  [['kids', 'أطفال', 'اطفال'], 'أطفال', 'Kids'],
  [['sale', 'تخفيضات', 'خصومات'], 'تخفيضات', 'Sale'],
]
const AR_OF: Record<string, string> = {}
const EN_OF: Record<string, string> = {}
for (const [keys, ar, en] of CAT) for (const k of keys) { AR_OF[k] = ar; EN_OF[k] = en; if (!AR_OF[ar]) AR_OF[ar] = ar; if (!EN_OF[en.toLowerCase()]) EN_OF[en.toLowerCase()] = en }
const ARABIC = /[\u0600-\u06FF]/
export const catAr = (c?: string) => {
  const raw = (c || '').trim()
  const k = raw.toLowerCase()
  if (getLang() === 'en') {
    if (EN_OF[k]) return EN_OF[k]
    if (ARABIC.test(raw)) return 'Other'
    return raw
  }
  return AR_OF[k] || raw
}

/** One empty state for every list in the app: an icon, one line, and the action that fills it. */
export function Empty({ icon = 'bag', title, text, action }: { icon?: string; title: string; text?: string; action?: ReactNode }) {
  return <div className="empty">
    <span className="empty-ring"><Icon name={icon} size={26} /></span>
    <b>{title}</b>
    {text && <p>{text}</p>}
    {action}
  </div>
}

/** While a dialog is open the page behind it must not scroll. */
export function useBodyLock(active: boolean) {
  useEffect(() => {
    if (!active) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [active])
}
