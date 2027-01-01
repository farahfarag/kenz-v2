import { useEffect, type ReactNode } from 'react'
import { Icon } from './theme'

// KENZ-CATS: one map for the whole app, in both directions. A category she typed in Arabic gets an
// English name, a slug gets its Arabic, and anything nobody mapped falls back to a neutral label
// instead of leaving Arabic sitting in the English list.
import { getLang } from './i18n'
const CAT: [string[], string, string][] = [
  // KENZ-CATS-2: the words a seller actually types, plural and singular, English and Arabic. Every
  // one of them lands on the same chip, so "hodies", "Hoodies" and "ملابس" are one category in the
  // market instead of three.
  [['shoes', 'shoe', 'shoeses', 'shoses', 'shose', 'sneakers', 'sandals', 'أحذية', 'احذية', 'حذاء', 'كوتشي', 'صندل'], 'أحذية', 'Shoes'],
  [['accessories', 'accessory', 'أكسسوارات', 'اكسسوارات', 'إكسسوار'], 'أكسسوارات', 'Accessories'],
  [['cloths', 'clothes', 'clothing', 'ملابس', 'hodies', 'hoodie', 'hoodies', 'هودي', 'هوديز', 'blouse', 'blouses',
    'بلوزة', 'بلوزات', 'suit', 'suits', 'بدلة', 'بدل', 'pants', 'trousers', 'بنطلون', 'بناطيل', 'sweatpants',
    'shirt', 'shirts', 'tshirt', 't-shirt', 'تيشيرت', 'تيشرت', 'قميص', 'jacket', 'jackets', 'جاكت', 'skirt',
    'skirts', 'جيبة'], 'ملابس', 'Clothing'],
  [['tops', 'top', 'توبات'], 'توبات', 'Tops'],
  [['bags', 'bag', 'handbag', 'handbags', 'شنط', 'شنطة', 'حقائب', 'حقيبة', 'حقيبة يد'], 'شنط', 'Bags'],
  [['dresses', 'dress', 'فساتين', 'فستان', 'فسطان'], 'فساتين', 'Dresses'],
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
const EN_FOR_AR: Record<string, string> = {}
for (const [, ar, en] of CAT) EN_FOR_AR[ar] = en

/** KENZ-CATS-2: one name per category, whatever was typed into the product.
 *  A product's `category` is free text the seller writes, and some of it is not a category at all:
 *  a bare number ("7", "4"), a whole sentence in capitals ("THE ART OF CARRYING ELEGANCE"), or an
 *  English word sitting in an Arabic list. The market groups by this key, so two spellings of one
 *  category land in one chip instead of two, and anything that is not a category becomes "أخرى"
 *  instead of a chip nobody can read. The product itself is not changed - only the way it is grouped. */
export const catKeyOf = (c?: string): string => {
  const raw = (c || '').trim().replace(/\s+/g, ' ')
  if (!raw) return ''
  const k = raw.toLowerCase()
  if (AR_OF[k]) return AR_OF[k]                  // a known word, Arabic or English
  // KENZ-CATS-3: «Baggy Sweatpants black» is a piece of clothing with two extra words around it, not an
  // unknown category. Any single word of the text that is a known category carries the whole line.
  const words = k.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2)
  for (const w of words) if (AR_OF[w]) return AR_OF[w]
  if (/^[\d\s.,\-_/]+$/.test(raw)) return 'أخرى'  // a number is not a category
  if (raw.length > 28) return 'أخرى'              // a whole sentence is not a category
  if (ARABIC.test(raw)) return raw               // her own Arabic category, kept as she wrote it
  return 'أخرى'                                   // an English word nobody mapped: no English in the Arabic list
}

/** The category as it reads in the language the site is in right now. */
export const catAr = (c?: string) => {
  const key = catKeyOf(c)
  if (!key) return ''
  if (getLang() === 'en') return EN_FOR_AR[key] || 'Other'
  return key
}

/** The names the seller picks from in the product form: the same ones the market groups by. */
export const CAT_NAMES: string[] = CAT.map(([, ar]) => ar)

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
