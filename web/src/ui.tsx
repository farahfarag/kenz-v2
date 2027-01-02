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

/* KENZ-FIX-48: one colour list for the whole app.
 *
 * A product's colours were free text, so the market ended up with "burgundy" and "burgandy",
 * "white & pink" and "pink & white", "gold rings" and "gold nacklace" as six different colours in the
 * filter. The seller now picks from these names (she can still pick the exact shade with the colour
 * picker), and the market reads an older free-text colour back onto the nearest name here, so two
 * spellings of one colour are one filter chip.
 *
 * A two-tone colour is one colour whose hex carries both shades separated by "|": "#7b1e2b|#f8fafc".
 * The swatch is then drawn as a circle split in two. It is stored in the same place the single colour
 * was, so nothing in the API or the database had to change.
 */
export type PaletteColor = { key: string; ar: string; en: string; hex: string }

export const PALETTE: PaletteColor[] = [
  { key: 'black', ar: 'أسود', en: 'Black', hex: '#111827' },
  { key: 'white', ar: 'أبيض', en: 'White', hex: '#f8fafc' },
  { key: 'gray', ar: 'رمادي', en: 'Gray', hex: '#9ca3af' },
  { key: 'beige', ar: 'بيج', en: 'Beige', hex: '#e7d7c1' },
  { key: 'brown', ar: 'بني', en: 'Brown', hex: '#7c4a2d' },
  { key: 'burgundy', ar: 'نبيتي', en: 'Burgundy', hex: '#7b1e2b' },
  { key: 'red', ar: 'أحمر', en: 'Red', hex: '#dc2626' },
  { key: 'pink', ar: 'وردي', en: 'Pink', hex: '#f472b6' },
  { key: 'purple', ar: 'موف', en: 'Purple', hex: '#8b5cf6' },
  { key: 'blue', ar: 'أزرق', en: 'Blue', hex: '#2563eb' },
  { key: 'navy', ar: 'كحلي', en: 'Navy', hex: '#1e293b' },
  { key: 'turquoise', ar: 'تركواز', en: 'Turquoise', hex: '#06b6d4' },
  { key: 'green', ar: 'أخضر', en: 'Green', hex: '#16a34a' },
  { key: 'olive', ar: 'زيتي', en: 'Olive', hex: '#4d7c0f' },
  { key: 'yellow', ar: 'أصفر', en: 'Yellow', hex: '#facc15' },
  { key: 'orange', ar: 'برتقالي', en: 'Orange', hex: '#f97316' },
  { key: 'gold', ar: 'ذهبي', en: 'Gold', hex: '#d4af37' },
  { key: 'silver', ar: 'فضي', en: 'Silver', hex: '#c0c0c0' },
]

const PAL_OF: Record<string, string> = {}
for (const c of PALETTE) { PAL_OF[c.key] = c.key; PAL_OF[c.ar] = c.key; PAL_OF[c.en.toLowerCase()] = c.key }
// the spellings sellers actually typed, and the words that mean one of these colours
const PAL_ALIAS: Record<string, string> = (() => {
  const pairs: [string, string][] = [
    ['burgandy', 'burgundy'], ['maroon', 'burgundy'], ['نبيتى', 'burgundy'], ['عنابي', 'burgundy'],
    ['off white', 'white'], ['offwhite', 'white'], ['cream', 'beige'], ['كريمي', 'beige'], ['كريم', 'beige'],
    ['light blue', 'blue'], ['sky', 'blue'], ['سماوي', 'blue'], ['لبني', 'blue'], ['baby blue', 'blue'],
    ['dark blue', 'navy'],
    ['grey', 'gray'], ['فضى', 'silver'],
    ['دهبي', 'gold'], ['جولد', 'gold'], ['rose gold', 'gold'], ['rosegold', 'gold'],
    ['فوشيا', 'pink'], ['fuchsia', 'pink'], ['روز', 'pink'], ['بمبي', 'pink'],
    ['بنفسجي', 'purple'], ['lilac', 'purple'], ['lavender', 'purple'], ['violet', 'purple'],
    ['اخضر', 'green'], ['khaki', 'olive'], ['كاكي', 'olive'],
    ['برتقالى', 'orange'], ['اصفر', 'yellow'], ['mustard', 'yellow'],
    ['احمر', 'red'], ['تركوازي', 'turquoise'], ['tiffany', 'turquoise'],
    ['اسود', 'black'], ['ابيض', 'white'],
  ]
  const out: Record<string, string> = {}
  for (const [k, v] of pairs) if (!out[k]) out[k] = v
  return out
})()

const palOfWord = (w: string): string => {
  const k = w.trim().toLowerCase().replace(/\s+/g, ' ')
  return PAL_OF[k] || PAL_ALIAS[k] || ''
}

/** The palette key a colour name lands on: "burgandy" and "نبيتي" are both "burgundy".
 *  A two-tone name ("نبيتي وأبيض", "white & pink") gives both keys, joined by "|". */
export function colorKeys(name?: string): string[] {
  const raw = (name || '').trim()
  if (!raw) return []
  const whole = palOfWord(raw)
  if (whole) return [whole]
  const parts = raw.split(/\s*(?:&|\+|\/|,|\band\b)\s*/i).map(palOfWord).filter(Boolean)
  if (parts.length >= 2) return [parts[0], parts[1]]
  if (parts.length === 1) return parts
  // Arabic joins two words with a «و» glued to the second one («نبيتي وأبيض»). It is only read as a
  // join when both sides are colours on their own, so a word that merely contains a «و» («موف») stays
  // one word.
  for (let i = 1; i < raw.length; i++) {
    if (raw[i] !== 'و') continue
    const left = raw.slice(0, i).trim(), right = raw.slice(i + 1).trim()
    if (palOfWord(left) && palOfWord(right)) return [palOfWord(left), palOfWord(right)]
  }
  // a name that carries a colour inside a longer phrase ("gold rings", "burgundy dress")
  for (const w of raw.split(/[^\p{L}\p{N}]+/u)) { const k = palOfWord(w); if (k) return [k] }
  return []
}

/** The one key a colour is filed under in the market filter. */
export const colorKey = (name?: string): string => colorKeys(name)[0] || ''

/** The colour as it reads in the language the site is in right now. */
export function colorLabel(name?: string): string {
  const keys = colorKeys(name)
  if (!keys.length) return (name || '').trim()
  const en = getLang() === 'en'
  const words = keys.map((k) => { const c = PALETTE.find((x) => x.key === k); return c ? (en ? c.en : c.ar) : k })
  if (words.length > 1) return words.join(en ? ' & ' : ' و')
  return words[0]
}

/** The two shades of a colour, or one. A stored two-tone colour is "#a|#b". */
export const colorShades = (hex?: string): string[] => (hex || '').split('|').map((h) => h.trim()).filter(Boolean)

/** The CSS background of a swatch: one shade, or a circle split down the middle. */
export function colorDotStyle(hex?: string): { background: string } {
  const sh = colorShades(hex)
  if (sh.length > 1) return { background: `linear-gradient(90deg, ${sh[0]} 0 50%, ${sh[1]} 50% 100%)` }
  return { background: sh[0] || '#999999' }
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
