import { confetti, flyToCart } from './fx'
import './kenz-addons.css'  // KENZ-ADDITIONS
import { useEffect, useRef, useState } from 'react'
import { api, auth } from './api'
import { useBackState, navBackTag } from './nav'
import { writeRoute, type Route } from './routes'   // KENZ-ROUTES
import { successCheck } from './fx'
import { egp, curLabel, imgSrc, resizeImage, STATUS, PAYM, PAYS, GOVERNORATES, type OrderT } from './shared'
import { OrderThread } from './orderchat'  // KENZ-ORDER-CHAT
import { HeaderTools, Icon, LangPill, ThemeSettings } from './theme'
import { Empty, catAr, catKeyOf, colorDotStyle, colorKey, colorKeys, colorLabel, useBodyLock } from './ui'
import { t, useLang } from './i18n'
import { BrandLine } from './brandline' // KENZ-BRANDLINE
import { Profile, type MeT } from './profile'
import { Hairline, SkeletonCards, usePending } from './kz-load'
import { StoreShare } from './intel'
import { guestAdd, guestMerge, guestQty, guestRead, guestRemove, guestSetQty, type GuestCart, type GuestLine } from './guestcart'
import { plain } from './shared'

type P = { id: number; name: string; category: string; price: number; quantity: number; image_url: string; colors: { name: string; hex: string; image_url: string }[]; store_name: string; store_slug: string; rating: number; reviews: number; description?: string; sizes?: string[] }
type StoreShip = { store_id: number; name: string; methods: string[]; deposit_info: string; deposit_percent: number; subtotal?: number; shipping_fee?: number; free_shipping_over?: number; shipping?: number
  // KENZ-TRANSFER: where to send the money and the exact amount for this store
  instapay?: string; vodafone_cash?: string; total?: number }
type Cart = { items: { id: number; product_id: number; store_id?: number; name: string; color?: string; size?: string; image_url?: string; price: number; quantity: number; line_total: number }[]; total: number; subtotal?: number; shipping?: number; grand_total?: number; payment?: { options: string[]; stores: StoreShip[] } }
type View = 'shop' | 'cart' | 'orders' | 'settings'
const CAT_ICON: Record<string, string> = { 'ملابس': 'shirt', 'إكسسوارات': 'ring', 'شنط': 'bag' }

const niceName = (n: string) => (/^[\x20-\x7e]+$/.test(n) ? n.replace(/\b[a-z]/g, (m) => m.toUpperCase()) : n)

// KENZ-FIX-8/9: no "N left" number on the card. One mark at a single piece left, and "sold out"
// only when it is gone, in the language of the screen.
const StockBadge = ({ q }: { q: number }) => {
  const lang = useLang()
  if (q === 1) return <span className="stock-badge low">{lang === 'en' ? 'Last piece' : 'آخر قطعة'}</span>
  return q <= 0 ? <span className="stock-badge out">{t('خلص')}</span> : null
}

const imgOf = (p: P, color?: string) => p.colors?.find((c) => c.name === color)?.image_url || p.image_url || p.colors?.find((c) => c.image_url)?.image_url || ''

// KENZ-ADDITIONS: stars on the card (no sales count - that is the seller's number), and the seller's own accounts on the store page.
const CONTACT_LABEL: Record<string, string> = { whatsapp: 'واتساب', instagram: 'إنستجرام', facebook: 'فيسبوك', telegram: 'تيليجرام', tiktok: 'تيك توك' }
type ContactT = { p: string; v: string }

// KENZ-ADDITIONS-3: the real app marks, drawn inline so a demo needs no internet.
const BRAND: Record<string, { d: string; c: string }> = {
  whatsapp: { c: '#25D366', d: 'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z' },
  instagram: { c: '#E1306C', d: 'M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077' },
  facebook: { c: '#1877F2', d: 'M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z' },
  telegram: { c: '#229ED9', d: 'M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z' },
  tiktok: { c: '#111111', d: 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z' },
}
const Brand = ({ p, size = 17, color }: { p: string; size?: number; color?: string }) => {
  const b = BRAND[p]
  if (!b) return null
  return <svg className="kz-ico" viewBox="0 0 24 24" width={size} height={size} fill={color ?? b.c} aria-hidden="true" focusable="false"><path d={b.d} /></svg>
}

function contactHref(p: string, v: string, msg = '') {
  const val = (v || '').trim()
  if (!val) return ''
  if (p === 'whatsapp') {
    let d = val.replace(/\D/g, '')
    if (d.startsWith('00')) d = d.slice(2)
    else if (d.startsWith('0')) d = '20' + d.slice(1)   // 0101... → 20101... (an Egyptian number)
    return 'https://wa.me/' + d + (msg ? '?text=' + encodeURIComponent(msg) : '')
  }
  const user = val.replace(/^https?:\/\/(www\.)?/i, '').replace(/^@/, '').replace(/\/+$/, '')
  if (p === 'instagram') return 'https://instagram.com/' + user.replace(/^instagram\.com\//i, '')
  if (p === 'facebook') return 'https://facebook.com/' + user.replace(/^(facebook|fb)\.com\//i, '')
  if (p === 'telegram') return 'https://t.me/' + user.replace(/^(t\.me|telegram\.me)\//i, '')
  if (p === 'tiktok') return 'https://tiktok.com/@' + user.replace(/^tiktok\.com\/@?/i, '')
  return ''
}

// KENZ-FIX-8: the stars were demo numbers, not real reviews, so they are gone from the card.

function Swatches({ p, value, onPick }: { p: P; value: string; onPick: (n: string) => void }) {
  // the row is always there, even with one colour: that is what keeps every card the same height
  if (!p.colors?.length) return <div className="sw"><span className="sw-none">{t('لون واحد')}</span></div>
  // KENZ-FIX-48: a two-tone colour is one dot split in two, and the name beside it is the palette's
  // own word in the language the site is in.
  return <div className="sw">{value ? <span className="sw-val">{colorLabel(value)}</span> : null}{p.colors.map((c) => <button key={c.name} type="button" title={colorLabel(c.name)} aria-label={colorLabel(c.name)} className={'dot' + (c.name === value ? ' on' : '')} style={colorDotStyle(c.hex)} onClick={(e) => { e.stopPropagation(); onPick(c.name) }} />)}</div>
}

function Thumb({ p, color }: { p: P; color?: string }) {
  const src = imgSrc(imgOf(p, color))
  // KENZ-FIX-40: a picture still on its way shows a soft shimmer (drawn as the picture's own
  // background, so nothing on the page moves), and one that never arrives falls back to the
  // category mark instead of a flat empty box.
  const [bad, setBad] = useState(false)
  useEffect(() => { setBad(false) }, [src])
  if (!src || bad) return <div className="thumb ph"><Icon name={CAT_ICON[catKeyOf(p.category)] ?? 'bag'} size={40} /></div>
  return <img className="thumb" src={src} alt={p.name} loading="lazy" decoding="async" onError={() => setBad(true)} />
}

export function Market({ onLogin, onLogout, onHome, initialStore = '', initialRoute }: { onLogin: () => void; onLogout: () => void; onHome: () => void; initialStore?: string; initialRoute?: Route }) {
  useLang()   // KENZ-FIX-9: the labels here follow the language switch without a reload
  const buyer = !!auth.token  // sellers can also shop with the same account
  // KENZ-ROUTES: a link that names a screen opens that screen (/#/cart, /#/orders, /#/settings)
  const [view, setView] = useBackState<View>(
    initialRoute && (initialRoute.screen === 'cart' || initialRoute.screen === 'orders' || initialRoute.screen === 'settings')
      ? initialRoute.screen as View : 'shop')
  // KENZ-FIX-44: the settings are a drawer OVER a screen, not instead of one. What was on the screen
  // when the gear was pressed stays rendered and dimmed behind it, and closing goes back to it.
  const [setBack, setSetBack] = useState<View>('shop')
  const under: View = view === 'settings' ? setBack : view
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  // KENZ-QR: the store's printed link opens the market already filtered to that store
  const [store, setStore] = useBackState(initialStore || (initialRoute?.screen === 'store' ? initialRoute.slug : '') || new URLSearchParams(location.search).get('store') || '')
  type StoreHit = { name: string; slug: string; description: string; logo_url: string; product_count: number; contacts?: ContactT[] }
  const [info, setInfo] = useState<StoreHit | null>(null)
  const [stores, setStores] = useState<StoreHit[]>([])
  const [allStores, setAllStores] = useState<StoreHit[]>([])
  const [browse, setBrowse] = useState<'products' | 'stores'>('products')
  useEffect(() => { if (store) api<typeof info>(`/public/stores/${store}`).then(setInfo).catch(() => setInfo(null)); else setInfo(null) }, [store])
  const [items, setItems] = useState<P[]>([])
  const [all, setAll] = useState<P[]>([])
  const [loaded, setLoaded] = useState(false)   // KENZ-LOADER: false until the first product list lands
  const [stock, setStock] = useState<Record<number, number>>({})
  const [liveOk, setLiveOk] = useState(true)
  const [sel, setSel, setSelNow] = useBackState<P | null>(null, 'sel')
  // KENZ-FIX-41: the product window can now take more than one piece, show the picture full size,
  // and hand out the product's own link.
  const [qty, setQty] = useState(1)
  const [zoom, setZoom] = useState('')
  const [copied, setCopied] = useState(false)
  useEffect(() => { setQty(1); setCopied(false) }, [sel?.id])
  // closing a product is going back one screen, not opening a new one
  const closeSel = () => { if (!navBackTag('sel')) setSelNow(null) }
  // KENZ-ROUTES: the address bar follows what is open, so every screen has a link that can be shared
  useEffect(() => {
    const screen = sel ? 'product' : view === 'cart' ? 'cart' : view === 'orders' ? 'orders' : view === 'settings' ? 'settings' : store ? 'store' : 'market'
    writeRoute({ screen, slug: store, id: sel?.id })
  }, [view, store, sel?.id])
  // ...and a link that names a product opens that product, once its list is here
  const openedLink = useRef(false)
  useEffect(() => {
    if (openedLink.current || initialRoute?.screen !== 'product' || !initialRoute.id || !all.length) return
    const p = all.find((x) => x.id === initialRoute.id)
    if (!p) return
    openedLink.current = true
    setSelNow(p)
  }, [all])
  // KENZ-ADDITIONS: the seller's accounts, read when a product is opened (the WhatsApp button needs them)
  const [selInfo, setSelInfo] = useState<{ name: string; contacts?: ContactT[] } | null>(null)
  useEffect(() => {
    if (!sel) { setSelInfo(null); return }
    api<{ name: string; contacts?: ContactT[] }>(`/public/stores/${sel.store_slug}`).then(setSelInfo).catch(() => setSelInfo(null))
  }, [sel?.store_slug])
  const [cart, setCart] = useState<Cart>({ items: [], total: 0 })
  // KENZ-GUEST-CART: a visitor shops without an account. Their cart is this browser's, and it moves
  // into their account the moment they sign in.
  const [gcart, setGcart] = useState<GuestCart>(guestRead())
  const [msg, setMsg] = useState('')
  const [need, setNeed] = useState(false)
  const [menu, setMenu] = useState(false)
  const [pick, setPick] = useState<Record<number, string>>({})
  // KENZ-FIX-52: the size the buyer picked for a product, the same way the colour is picked
  const [pickedSize, setPickedSize] = useState<Record<number, string>>({})
  const [me, setMe] = useState<MeT | null>(null)
  useEffect(() => { if (view === 'settings' && auth.token) api<MeT>('/me').then(setMe).catch(() => setMe(null)) }, [view])
  // KENZ-FIX-43: the market's own order and filters
  const [sort, setSort] = useState('')
  const [colorF, setColorF] = useState('')
  const [availOnly, setAvailOnly] = useState(false)
  // KENZ-FIX-44: with a colour filter on, a card shows that colour's own photo. Before this the filter
  // only removed cards, so a "black" filter looked like it had done nothing at all: every card that
  // stayed was still standing on its default colour.
  const colorOf = (p: P) => pick[p.id] ?? (colorF && colorNamed(p, colorF) ? colorNamed(p, colorF) : p.colors?.[0]?.name ?? '')
  // a product with no sizes answers "" and nothing about the buyer's path changes for it
  const sizeOf = (p: P) => pickedSize[p.id] ?? (p.sizes?.[0] ?? '')
  const isSeller = !!auth.token && auth.role === 'seller'
  // KENZ-FAST: the grid paints from this list the moment it is here, instead of waiting for the
  // debounced search pass below to come back with the same products.
  // KENZ-FIX-40: this read is for the categories and their counts, not for the grid. It used to seed
  // the grid too, which is how a search or a store page got painted with the whole market first.
  useEffect(() => { api<P[]>('/public/products').then((d) => { setAll(d); setLoaded(true) }).catch(() => setLoaded(true)) }, [])
  // KENZ-STORES-TAB: the متاجر entry in the categories needs the whole store list, not a search.
  useEffect(() => { api<StoreHit[]>('/public/stores').then(setAllStores).catch(() => setAllStores([])) }, [])
  // KENZ-LIVE-STOCK: the number on a card is "how many you can still add right now", asked again
  // every few seconds: stock, minus what other buyers hold in their carts, minus what is already in
  // your own cart. So it moves when you add, when you take something out, and when someone else
  // takes the last piece. If the live endpoint does not answer, the card falls back to the quantity
  // in the product list, which is fetched again on the same beat, so a stale number never sticks.
  const listUrl = () => `/public/products?q=${encodeURIComponent(q)}&store=${store}`
  const listUrlRef = useRef(listUrl())
  useEffect(() => { listUrlRef.current = listUrl() })
  const sync = () => {
    api<{ id: number; quantity: number }[]>('/public/stock')
      .then((rows) => { const nx: Record<number, number> = {}; rows.forEach((r) => { nx[r.id] = r.quantity }); setStock(nx); setLiveOk(true) })
      .catch(() => { setStock({}); setLiveOk(false); api<P[]>(listUrlRef.current).then(setItems).catch(() => {}) })
  }
  useEffect(() => {
    sync()
    const t = window.setInterval(sync, 5000)
    const again = () => sync()
    window.addEventListener('focus', again)
    document.addEventListener('visibilitychange', again)
    return () => { window.clearInterval(t); window.removeEventListener('focus', again); document.removeEventListener('visibilitychange', again) }
  }, [])
  // KENZ-GUEST-CART: for a visitor the number on the card also takes off what is already in their own
  // cart, because the server cannot hold a cart that has no account behind it.
  const qOf = (p: P) => {
    const base = stock[p.id] === undefined ? p.quantity : stock[p.id]
    return buyer ? base : Math.max(0, base - guestQty(gcart, p.id))
  }
  // KENZ-FIX-40: opening a store used to show the whole market for a moment before that store's own
  // products arrived. The old list is not the answer to the new filter, so it steps aside for the
  // skeletons until the right list lands.
  const [storePending, setStorePending] = useState(false)
  useEffect(() => { setStorePending(true) }, [store])
  useEffect(() => {
    let live = true
    const t = setTimeout(() => api<P[]>(`/public/products?q=${encodeURIComponent(q)}&store=${store}`)
      .then((d) => { if (!live) return; setItems(d); setStorePending(false) })
      .catch(() => { if (live) setStorePending(false) }), 200)
    return () => { live = false; clearTimeout(t) }
  }, [q, cat, store])
  // KENZ-STORE-SEARCH: the box finds stores by name too, not only products. One query, two groups.
  useEffect(() => {
    const t = setTimeout(() => {
      const term = q.trim()
      if (!term) { setStores([]); return }
      api<StoreHit[]>(`/public/stores?q=${encodeURIComponent(term)}`).then(setStores).catch(() => setStores([]))
    }, 200)
    return () => clearTimeout(t)
  }, [q])
  const loadCart = () => { if (buyer) api<Cart>('/cart').then(setCart) }
  useEffect(loadCart, [buyer])
  const cartSig = cart.items.map((i) => i.product_id + ':' + i.quantity).join(',')
  useEffect(() => { if (buyer) sync() }, [cartSig])
  // KENZ-GUEST-CART: signing in does not throw the visitor's cart away. Every line moves into the
  // account's own cart first, then the browser's copy is emptied - and a line the server refuses
  // (sold out while they were deciding) is named out loud rather than dropped in silence.
  useEffect(() => {
    if (!buyer) return
    if (!guestRead().items.length) { setGcart(guestRead()); return }
    let live = true
    guestMerge().then(({ moved, dropped }) => {
      if (!live) return
      setGcart(guestRead()); loadCart(); sync()
      if (dropped.length) setMsg(`مش متاح خلاص: ${dropped.join(' · ')}`)
      else if (moved) setMsg('✓ السلة اللي كنت جمعتها اتحولت لحسابك')
      if (dropped.length || moved) setTimeout(() => setMsg(''), 3500)
    }).catch(() => {})
    return () => { live = false }
  }, [buyer])
  // KENZ-FIX-8: one category, one place. The key ignores case and stray spaces, so "Casual" and
  // " Casual " (two stores, two spellings) count as the same category here and in the grid below.
  // KENZ-CATS-2: one category, one place, and the group is the cleaned name rather than the raw text
  // she typed, so "7" or a whole sentence in capitals cannot become a chip of its own.
  const catKey = (p: P) => catKeyOf(p.category)
  // KENZ-FIX-43: the market has a real order and real filters now, and a search that still finds a
  // store whose name was typed with fancy Unicode (𝑹𝒐𝒎𝒂) by comparing the plain letters of both.
  const kq = plain(q.trim())
  const pool = (() => {
    if (!kq) return items
    const extra = all.filter((p) => !items.some((x) => x.id === p.id) && (plain(p.name).includes(kq) || plain(p.store_name).includes(kq)))
    return [...items, ...extra]
  })()
  // KENZ-FIX-48: one chip per real colour. "burgundy" and "burgandy", "white & pink" and "pink & white"
  // were four chips for two colours; they are two now, because each colour name is filed under its
  // palette colour first.
  const colorOpts = (() => {
    const m = new Map<string, string>()
    all.forEach((p) => (p.colors ?? []).forEach((c) => { const k = colorKey(c.name); if (k && !m.has(k)) m.set(k, c.name) }))
    return [...m.entries()]
  })()
  // the product's own colour name that answers to a palette key (the filter holds keys, not names)
  const colorNamed = (p: P, key: string) => (p.colors ?? []).find((c) => colorKeys(c.name).includes(key))?.name || ''
  const shown = (() => {
    let list = cat ? pool.filter((p) => catKey(p) === cat) : pool
    if (colorF) list = list.filter((p) => !!colorNamed(p, colorF))
    if (availOnly) list = list.filter((p) => qOf(p) > 0)
    if (sort === 'cheap') return [...list].sort((a, b) => a.price - b.price)
    if (sort === 'rich') return [...list].sort((a, b) => b.price - a.price)
    if (sort === 'new') return [...list].sort((a, b) => b.id - a.id)
    return list
  })()
  // the same tolerance for the store list: a search for "roma" finds «𝑹𝒐𝒎𝒂 𝑺𝒕𝒐𝒓𝒆»
  const storeHits = (() => {
    if (!kq) return stores
    const extra = allStores.filter((s) => !stores.some((x) => x.slug === s.slug) && plain(s.name).includes(kq))
    return [...stores, ...extra]
  })()
  const cats = (() => { const m = new Map<string, string>(); all.forEach((p) => { const k = catKey(p); if (k && !m.has(k)) m.set(k, k) }); return [...m.entries()] })()
  // KENZ-FIX-17: on a phone the category row is a scroller, and a chip that did not fit was cut
  // through the middle of its word at the edge. The row now rests on a chip edge, and the edge where
  // more chips are waiting fades out, so a word is never sliced. Nothing to scroll means no fade.
  const catsRef = useRef<HTMLElement | null>(null)
  const catsStarted = useRef(false)
  const [catsEdge, setCatsEdge] = useState('')
  useEffect(() => {
    const el = catsRef.current
    if (!el) return
    const measure = () => {
      const max = el.scrollWidth - el.clientWidth
      if (max <= 1) { setCatsEdge(''); return }
      // RTL engines report the start as 0 and scroll towards negative (or positive, by engine)
      const far = el.scrollLeft >= max - 1 || el.scrollLeft <= -(max - 1)
      setCatsEdge(far ? '' : 'kz-cats-more')
    }
    if (!catsStarted.current) { catsStarted.current = true; el.scrollLeft = 0 }  // the row opens at its true start
    measure()
    el.addEventListener('scroll', measure, { passive: true })
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => { el.removeEventListener('scroll', measure); ro.disconnect() }
  }, [view, all.length, allStores.length, cats.length, store])
  async function add(p: P, el?: HTMLElement, many = 1) {
    const n = Math.max(1, Math.min(many, qOf(p) || 1))
    // KENZ-GUEST-CART: a visitor adds to their own cart with the same answer on the press - the toast,
    // the picture flying, the count moving - and only meets the account at checkout.
    if (!buyer) {
      const color = colorOf(p)
      let next = gcart
      for (let k = 0; k < n; k++) {
        const before = guestQty(next, p.id)
        next = guestAdd({ id: p.id, store_name: p.store_name, name: p.name, price: p.price, image_url: imgOf(p, color) }, color, qOf(p) + before, sizeOf(p))
      }
      setGcart(next)
      setMsg(`✓ اتضاف "${p.name}"${color ? ` (${colorLabel(color)})` : ''}${sizeOf(p) ? ` · ${sizeOf(p)}` : ''}${n > 1 ? ` × ${n}` : ''} للسلة`)
      if (el) {
        const im = (el.closest('.pcard') ?? el.closest('.sheet'))?.querySelector('img') as HTMLImageElement | null
        const r = el.getBoundingClientRect()
        confetti(r.left + r.width / 2, r.top, 18)
        flyToCart(el, im?.src)
      }
      closeSel()
      setTimeout(() => setMsg(''), 2500)
      return
    }
    // KENZ-FIX-8: the click is answered on the spot. The picture starts flying, the cart count moves and
    // the toast shows before the server is asked; its answer (or its error) replaces the guess a moment later.
    const color = colorOf(p)
    const size = sizeOf(p)
    const line = { id: -Date.now(), product_id: p.id, name: p.name, color, size, image_url: imgOf(p, color), price: p.price, quantity: n, line_total: p.price * n }
    setCart((c) => ({ ...c, items: [...c.items, line], total: c.total + p.price * n }))
    setMsg(`✓ اتضاف "${p.name}"${color ? ` (${color})` : ''}${n > 1 ? ` × ${n}` : ''} للسلة`)
    if (el) {
      const im = (el.closest('.pcard') ?? el.closest('.sheet'))?.querySelector('img') as HTMLImageElement | null
      const r = el.getBoundingClientRect()
      confetti(r.left + r.width / 2, r.top, 18)
      flyToCart(el, im?.src)
    }
    closeSel()
    setTimeout(() => setMsg(''), 2500)
    try { setCart(await api<Cart>('/cart', 'POST', { product_id: p.id, quantity: n, color, size })); sync() }
    catch (x) { setMsg((x as Error).message); loadCart(); sync() }
  }
  useBodyLock(!!sel || need || menu || view === 'settings')   // KENZ-FIX-43: settings is a drawer now, so the page behind it stays still   // the menu is a drawer too: nothing behind it scrolls
  // KENZ-GUEST-CART: the bubble counts the cart this screen is actually showing - the account's or the
  // browser's.
  const count = (buyer ? cart.items : gcart.items).reduce((a, i) => a + i.quantity, 0)
  const searching = q.trim().length > 0
  const storeCard = (st: StoreHit) => <button key={st.slug} type="button" className="scard" onClick={() => { setQ(''); setBrowse('products'); setStore(st.slug) }}>
    {st.logo_url ? <img className="logo-prev" src={st.logo_url} alt="" loading="lazy" decoding="async" /> : <span className="logo-prev"><Icon name="shop" size={22} /></span>}
    <span className="scard-t"><b>{st.name}</b><span>{st.product_count} {t('منتج متاح')}</span></span>
  </button>
  const storeGrid = (list: StoreHit[]) => <div className="sgrid">{list.map(storeCard)}</div>
  const cardOf = (p: P, i: number) => <div key={p.id} className={'pcard' + (qOf(p) <= 0 ? ' soldout' : '')} style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}>
          <StockBadge q={qOf(p)} />
          <div onClick={() => setSel(p)} className="clickable">
            <Thumb p={p} color={colorOf(p)} />
            <div className="pname">{niceName(p.name)}</div>
          </div>
          <button className="pstore" onClick={() => setStore(p.store_slug)}>{p.store_name}</button>
          <Swatches p={p} value={colorOf(p)} onPick={(n) => setPick({ ...pick, [p.id]: n })} />
          <div className="pfoot">
            <span className="price">{Math.round(p.price).toLocaleString('en-US')}<small>{curLabel()}</small></span>
            <button className="primary btn-add" disabled={qOf(p) <= 0} onClick={(e) => add(p, e.currentTarget)}>{qOf(p) <= 0 ? t('خلص') : 'أضف للسلة'}</button>
          </div>
        </div>
  // KENZ-FIX-9: one continuous grid of every product, the way it was before the category sections.
  const cards = <div className="pgrid">{shown.map((p, i) => cardOf(p, i))}</div>
  // KENZ-FIX-43: a product link opens a page of its own; tapping a card still opens the quick window.
  const [prodPage] = useState(() => initialRoute?.screen === 'product' && !!initialRoute.id)
  // KENZ-FIX-43: a real order and real filters, above the grid, on the market and on a search
  const filtersBar = <div className="kz-filters">
    <label className="kz-f"><span>{t('الترتيب')}</span>
      <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t('الترتيب')}>
        <option value="">{t('الافتراضي')}</option>
        <option value="new">{t('الأحدث')}</option>
        <option value="cheap">{t('الأقل سعرًا')}</option>
        <option value="rich">{t('الأعلى سعرًا')}</option>
      </select>
    </label>
    {colorOpts.length > 1 ? <label className="kz-f"><span>{t('اللون')}</span>
      <select value={colorF} onChange={(e) => setColorF(e.target.value)} aria-label={t('اللون')}>
        <option value="">{t('كل الألوان')}</option>
        {colorOpts.map(([k, n]) => <option key={k} value={k}>{colorLabel(n)}</option>)}
      </select>
    </label> : null}
    <button type="button" className={'kz-f kz-fbtn' + (availOnly ? ' on' : '')} aria-pressed={availOnly} onClick={() => setAvailOnly((v) => !v)}>{t('المتوفر فقط')}</button>
    {(sort || colorF || availOnly) ? <button type="button" className="kz-f kz-fbtn kz-fclear" onClick={() => { setSort(''); setColorF(''); setAvailOnly(false) }}>{t('امسح الفلاتر')}</button> : null}
  </div>
  // KENZ-LOAD: past 200ms with no products yet, the cards' own shapes shimmer in; the moment the
  // list lands the real cards replace them. On a fast connection this never renders at all.
  const slowProducts = usePending('/public/products', 200)
  const cardsOrLoader = storePending || (shown.length === 0 && !loaded)
    ? (slowProducts ? <SkeletonCards n={6} /> : <div className="pgrid kz-sk-blank" aria-hidden="true" />)
    : cards
  return <div className="market" dir="rtl">
    <Hairline />
    <header className="mhead">
      <button className="mburger" aria-label="القائمة" aria-expanded={menu} onClick={() => setMenu(true)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
      </button>
      <button className="link logo dark" onClick={() => { setView('shop'); onHome() }}><Icon name="cart" size={18} /> Kenz Market</button>
      {!liveOk && <span className="liveoff" title="شاشة الباك إند لازم تتقفل وتتفتح تاني عشان التحديث اللحظي يشتغل">تحديث المخزون اللحظي واقف</span>}
      <div className="msearchwrap">
        <svg className="msearch-ic" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.6-3.6" /></svg>
        <input className="msearch" placeholder={t('ابحث عن منتج أو متجر...')} value={q} onChange={(e) => { setQ(e.target.value); setView('shop') }} />
        {q ? <button type="button" className="msearch-x" aria-label={t('امسح البحث')} onClick={() => { setQ(''); setView('shop') }}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button> : null}
      </div>
      <div className="macts"><HeaderTools />
        {buyer && <button type="button" className="mact" onClick={() => setView('orders')}><Icon name="list" size={16} /> طلباتي</button>}
        <button type="button" className="mact sq" title="الإعدادات" aria-label="الإعدادات" onClick={() => { if (view === 'settings') setView(setBack); else { setSetBack(view); setView('settings') } }}><Icon name="gear" size={18} /></button>
        <button type="button" className="mact sq cartbtn" title="السلة" aria-label="السلة" onClick={() => setView('cart')}><Icon name="cart" size={18} />{count > 0 && <b className="bubble">{count}</b>}</button>
        {buyer ? (isSeller ? <button type="button" className="mact" onClick={onHome}><Icon name="grid" size={16} /> لوحة التحكم</button> : <button type="button" className="mact" onClick={onLogout}>خروج</button>) : <button type="button" className="primary mact" onClick={onLogin}>دخول</button>}
      </div>
    </header>
    <div className={'mdrawer-bk' + (menu ? ' on' : '')} aria-hidden="true" onClick={() => setMenu(false)} />
    <div className={'mdrawer' + (menu ? ' on' : '')} role="dialog" aria-label="القائمة">
      <div className="mdrawer-head"><b><Icon name="cart" size={18} /> Kenz Market</b><button className="xbtn" aria-label="إغلاق القائمة" onClick={() => setMenu(false)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button></div>
      <button className="nav" onClick={() => { setMenu(false); setView('shop') }}><Icon name="shop" size={18} /> كل المتاجر</button>
      {buyer && <button className="nav" onClick={() => { setMenu(false); setView('orders') }}><Icon name="list" size={18} /> طلباتي</button>}
      <button className="nav" onClick={() => { setMenu(false); setSetBack('shop'); setView('settings') }}><Icon name="gear" size={18} /> الإعدادات</button>
      {isSeller ? <button className="nav" onClick={() => { setMenu(false); onHome() }}><Icon name="grid" size={18} /> لوحة التحكم</button>
        : buyer ? <button className="nav" onClick={() => { setMenu(false); onLogout() }}>خروج</button>
        : <button className="nav" onClick={() => { setMenu(false); onLogin() }}>دخول</button>}
      {!liveOk && <div className="muted" style={{ fontSize: '.8rem', padding: '8px 12px' }}>تحديث المخزون اللحظي واقف</div>}
    </div>
    {msg && <div className="toast">{msg}</div>}
    {need && <div className="modal" style={{ zIndex: 1000 }} onClick={() => setNeed(false)}><div className="sheet dlg" role="dialog" aria-modal="true" style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
      <div className="dlg-scroll">
      <h3>لازم حساب مشتري</h3>
      <p className="muted">{isSeller ? 'أنت داخل كبائع. اعمل خروج وبعدين سجّل حساب جديد بنوع "مشتري".' : 'سجّل دخول أو اعمل حساب جديد بنوع "مشتري" عشان تكمّل الطلب. السلة اللي جمعتها محفوظة وهتتحول لحسابك.'}</p>
      </div>
      <div className="dlg-foot">
        <button className="primary" onClick={() => { setNeed(false); if (isSeller) onLogout(); else onLogin() }}>{isSeller ? 'خروج' : 'دخول / حساب جديد'}</button>
        <button type="button" onClick={() => setNeed(false)}>إلغاء</button>
      </div>
    </div></div>}
    {under === 'shop' && !(prodPage && sel) && <div className="mbody page">
      <aside className={'cats' + (catsEdge ? ' ' + catsEdge : '')} ref={catsRef}><h3>التصنيفات</h3>
        <button className={!cat && browse === 'products' ? 'nav2 on' : 'nav2'} onClick={() => { setCat(''); setBrowse('products'); setStore('') }}>الكل{loaded ? <span>{all.length}</span> : null}</button>
        <button className={browse === 'stores' ? 'nav2 on' : 'nav2'} onClick={() => { setBrowse('stores'); setCat(''); setQ(''); setStore('') }}>متاجر<span>{allStores.length}</span></button>
        {cats.map(([key, label]) => <button key={key} className={cat === key && browse === 'products' ? 'nav2 on' : 'nav2'} onClick={() => { setCat(key); setBrowse('products') }}>{catAr(label)}<span>{all.filter((p) => catKey(p) === key).length}</span></button>)}
        {store && <button className="nav2" onClick={() => setStore('')}>✕ إلغاء فلتر المتجر</button>}
      </aside>
      <div>
        <div className="kick"><BrandLine /></div>{/* KENZ-BRANDLINE: above the banner, on every market view */}
        {info ? <div className="store-head">
          {info.logo_url ? <img className="logo-prev" src={info.logo_url} alt="" loading="lazy" decoding="async" /> : <div className="logo-prev"><Icon name="shop" size={30} /></div>}
          <div style={{ flex: 1 }}><h2>{info.name}</h2><p>{info.description || 'متجر على Kenz'}</p><p>{info.product_count} {t('منتج متاح')}</p>
            {info.contacts?.length ? <div className="kz-socials">{info.contacts.map((c) => <a key={c.p} className="kz-social" href={contactHref(c.p, c.v)} target="_blank" rel="noreferrer" title={CONTACT_LABEL[c.p] ?? c.p} aria-label={CONTACT_LABEL[c.p] ?? c.p}><Brand p={c.p} size={18} /></a>)}</div> : null}
            <StoreShare name={info.name} slug={store} />
          </div>
          <button onClick={() => setStore('')}>← كل المتاجر</button>
        </div> : (searching || browse === 'stores') ? null : <div className="hero">
          <div className="hero-copy">
            <h2>اكتشف منتجات حلوة</h2>
            <p>اشتري من متاجر موثوقة في مكان واحد، والطلب يوصلك لباب البيت.</p>
            <div className="hero-trust">
              <span><Icon name="shop" size={15} /> متاجر موثوقة</span>
              <span><Icon name="bag" size={15} /> دفع عند الاستلام</span>
              <span><Icon name="cart" size={15} /> شحن لكل المحافظات</span>
            </div>
          </div>
          <div className="hero-art">
            {all.filter((p) => p.image_url).slice(0, 3).map((p, i) => <img key={p.id} className={'ha ha' + i} src={imgSrc(p.image_url)} alt="" loading="lazy" />)}
          </div>
        </div>}
        {browse === 'stores' && !searching ? <>
          <div className="sec-head"><h3>المتاجر<span className="cnt">{allStores.length}</span></h3><span className="sec-note">دوس على متجر تشوف منتجاته</span></div>
          {allStores.length === 0
            ? <div className="xp-empty">
                <span className="xp-ring"><Icon name="shop" size={26} /></span>
                <b>مفيش متاجر لسه</b>
                <p>أول ما يفتح متجر على كنز هيظهر هنا.</p>
              </div>
            : storeGrid(allStores)}
        </> : searching ? <>
          <div className="sec-head"><h3>متاجر<span className="cnt">{storeHits.length}</span></h3>{cat ? <span className="sec-note">التصنيف بيخص المنتجات</span> : null}</div>
          {storeHits.length === 0
            ? <div className="xp-empty sm">
                <span className="xp-ring"><Icon name="shop" size={24} /></span>
                <b>مفيش متجر بالاسم ده</b>
                <p>جرّب اسم تاني، أو بصّ على المنتجات تحت.</p>
              </div>
            : storeGrid(storeHits)}
          <div className="sec-head"><h3>منتجات<span className="cnt">{shown.length}</span></h3></div>
          {filtersBar}
          {shown.length === 0
            ? <div className="xp-empty sm">
                <span className="xp-ring"><Icon name="bag" size={24} /></span>
                <b>مفيش منتج بالاسم ده</b>
                <p>{cat ? 'جرّب تصنيف تاني، أو امسح الفلتر.' : 'جرّب كلمة تانية.'}</p>
                <button className="primary" onClick={() => { setCat(''); setQ('') }}>امسح البحث</button>
              </div>
            : cards}
        </> : <>
          {/* KENZ-FIX-40: while the store's own list is still coming, neither a count nor "no products"
              is true yet, so neither is shown - the shimmering cards below are the whole answer. */}
          <div className="sec-head"><h3>{store ? 'منتجات المتجر' : 'منتجات مميزة'}{storePending || !loaded ? null : <span className="cnt">{shown.length}</span>}</h3></div>
          {loaded && all.length > 0 ? filtersBar : null}
          {!storePending && loaded && shown.length === 0 && <div className="xp-empty">
            <span className="xp-ring"><Icon name="bag" size={26} /></span>
            <b>مفيش منتجات مطابقة</b>
            <p>جرّب كلمة تانية أو اختر تصنيف مختلف.</p>
            {(cat || q) ? <button className="primary" onClick={() => { setCat(''); setQ('') }}>امسح الفلتر</button> : null}
          </div>}
          {cardsOrLoader}
        </>}
      </div>
    </div>}
    {under === 'cart' && (buyer
      ? <CartView cart={cart} reload={loadCart} setCart={setCart} onDone={() => setView('orders')} onShop={() => setView('shop')} />
      : <GuestCartView items={gcart.items} onRemove={(id) => setGcart(guestRemove(id))}
          onQty={(i, next) => setGcart(guestSetQty(i.product_id, i.color || '', next, stock[i.product_id] ?? 99, i.size || ''))}
          onShop={() => setView('shop')} onCheckout={() => setNeed(true)} />)}
    {under === 'orders' && <MyOrders />}
    {/* KENZ-FIX-43: the settings are a drawer that slides over the market, not a page you have to
        come back from. The address still says /settings, and the gear closes it again. */}
    {view === 'settings' && <div className="kz-set-bk" aria-hidden="true" onClick={() => setView(setBack)} />}
    {view === 'settings' && <aside className="kz-set-dr" role="dialog" aria-modal="true" aria-label={t('الإعدادات')}>
      <div className="kz-set-head">
        <h2>{t('الإعدادات')}</h2>
        <button type="button" className="xbtn" aria-label={t('إغلاق الإعدادات')} onClick={() => setView(setBack)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <div className="kz-set-body">
        {me ? <Profile me={me} onChange={setMe} /> : <div className="card"><ThemeSettings /><LangPill /></div>}
      </div>
    </aside>}
    {sel && <div className={prodPage ? 'kz-ppage' : 'modal'} onClick={prodPage ? undefined : () => closeSel()}><div className="sheet dlg kz-prod" role={prodPage ? 'region' : 'dialog'} aria-modal={prodPage ? undefined : true} aria-label={sel.name} onClick={(e) => e.stopPropagation()}>
      {prodPage ? <button type="button" className="kz-ppage-back" onClick={() => { setSelNow(null); setView('shop') }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
        {t('رجوع للسوق')}
      </button> : null}
      <button className="dlg-x" aria-label={t('إغلاق')} onClick={() => closeSel()}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
      <div className="dlg-scroll">
        {/* KENZ-FIX-41: the picture opens full size, and every colour's own photo is one tap away */}
        <button type="button" className="kz-prod-img" onClick={() => { const src = imgSrc(imgOf(sel, colorOf(sel))); if (src) setZoom(src) }} aria-label={t('كبّر الصورة')}>
          <Thumb p={sel} color={colorOf(sel)} />
        </button>
        {(() => {
          const shots = [{ key: 'main', url: sel.image_url, color: sel.colors?.[0]?.name ?? '' },
            ...(sel.colors ?? []).filter((c) => c.image_url).map((c) => ({ key: c.name, url: c.image_url, color: c.name }))]
            .filter((g) => g.url)
          const uniq = shots.filter((g, i) => shots.findIndex((x) => x.url === g.url) === i)
          if (uniq.length < 2) return null
          return <div className="kz-gal" role="group" aria-label={t('صور المنتج')}>
            {uniq.map((g) => <button type="button" key={g.key} className={'kz-gal-i' + (g.color === colorOf(sel) ? ' on' : '')}
              onClick={() => setPick({ ...pick, [sel.id]: g.color })} aria-label={g.color || t('الصورة')} aria-pressed={g.color === colorOf(sel)}>
              <img src={imgSrc(g.url)} alt="" loading="lazy" decoding="async" />
            </button>)}
          </div>
        })()}
        <h2 className="dlg-t">{sel.name}</h2>
        <Swatches p={sel} value={colorOf(sel)} onPick={(n) => setPick({ ...pick, [sel.id]: n })} />
        {/* KENZ-FIX-50: the sizes the seller offers, and what the product is, in her own words */}
        {/* KENZ-FIX-52: the buyer picks the size here, and it goes into the cart line with the colour */}
        {(sel.sizes ?? []).length > 0 && <div className="kz-prod-sizes" role="group" aria-label={t('المقاسات')}>
          <span>{t('المقاسات')}</span>
          {(sel.sizes ?? []).map((sz) => <button type="button" key={sz} aria-pressed={sizeOf(sel) === sz}
            className={'kz-psize' + (sizeOf(sel) === sz ? ' on' : '')}
            onClick={() => setPickedSize((m) => ({ ...m, [sel.id]: sz }))}>{sz}</button>)}
        </div>}
        <div className="muted">{catAr(sel.category)} · <button className="link small" onClick={() => { closeSel(); setStore(sel.store_slug) }}>{sel.store_name}</button></div>
        {sel.description ? <p className="kz-prod-desc">{sel.description}</p> : null}
        <div className="dlg-price">{egp(sel.price)}</div>
        <div className="muted">{qOf(sel) > 0 ? `${t('متاح')}: ${qOf(sel)} ${t('قطعة')}` : t('خلص')}</div>
        {qOf(sel) > 0 && <div className="kz-qty-row">
          <span>{t('الكمية')}</span>
          <div className="kz-qty" role="group" aria-label={t('الكمية')}>
            <button type="button" onClick={() => setQty((v) => Math.max(1, v - 1))} disabled={qty <= 1} aria-label={t('قلل الكمية')}><Icon name="minus" size={15} /></button>
            <span aria-live="polite">{qty}</span>
            <button type="button" onClick={() => setQty((v) => Math.min(qOf(sel), v + 1))} disabled={qty >= qOf(sel)} aria-label={t('زود الكمية')}><Icon name="plus" size={15} /></button>
          </div>
        </div>}
        {selInfo?.contacts?.some((c) => c.p === 'whatsapp') ? <div className="kz-cta-row">
          {selInfo.contacts.filter((c) => c.p === 'whatsapp').map((c) => <a key="wa" className="kz-cta-wa" href={contactHref('whatsapp', c.v, `أهلاً 👋 بخصوص "${sel.name}" (${Math.round(sel.price)} ${curLabel()}) من ${sel.store_name} على Kenz — لسه متاح؟`)} target="_blank" rel="noreferrer" title="واتساب" aria-label="اسأل البائع على واتساب"><Brand p="whatsapp" size={19} color="#ffffff" />اسأل البائع على واتساب</a>)}
        </div> : null}
        {selInfo?.contacts?.some((c) => c.p !== 'whatsapp') ? <div className="kz-socials">
          {selInfo.contacts.filter((c) => c.p !== 'whatsapp').map((c) => <a key={c.p} className="kz-social" href={contactHref(c.p, c.v)} target="_blank" rel="noreferrer" title={CONTACT_LABEL[c.p] ?? c.p} aria-label={CONTACT_LABEL[c.p] ?? c.p}><Brand p={c.p} size={18} /></a>)}
        </div> : null}
        {/* KENZ-FIX-41: what the buyer needs to know before paying, said from what the store really does -
            the delivery is priced by the governorate in the cart, the payment is the store's own choice,
            and a return is agreed with the store. */}
        <div className="kz-prod-policy">
          <b>{t('الشحن والاسترجاع')}</b>
          <ul>
            <li>{t('الشحن بيتحسب حسب المحافظة وبيظهر في السلة قبل الدفع.')}</li>
            <li>{t('طريقة الدفع اللي المتجر بيقبلها بتظهرلك في السلة (عند الاستلام، عربون، أو تحويل).')}</li>
            <li>{t('الاسترجاع بالاتفاق مع المتجر. كلّم البائع من الأزرار فوق لو فيه أي مشكلة.')}</li>
          </ul>
          <button type="button" className="kz-share-btn" onClick={async () => {
            const url = `${location.origin}/product/${sel.id}`
            const nav = navigator as Navigator & { share?: (d: { title: string; url: string }) => Promise<void> }
            if (typeof nav.share === 'function') { try { await nav.share({ title: sel.name, url }); return } catch (e) { if ((e as Error).name === 'AbortError') return } }
            try { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 1800) } catch { /* no clipboard: nothing to do */ }
          }}>
            <Icon name="share" size={15} />{copied ? t('اتنسخ اللينك') : t('شارك المنتج')}
          </button>
        </div>
      </div>
      <div className="dlg-foot">
        <button className="primary" disabled={qOf(sel) <= 0} onClick={(e) => add(sel, e.currentTarget, qty)}>{qOf(sel) <= 0 ? t('خلص') : `${t('أضف للسلة')}${qty > 1 ? ` · ${qty}` : ''}`}</button>
        <button type="button" onClick={() => closeSel()}>{t('إغلاق')}</button>
      </div>
    </div></div>}
    {zoom && <div className="kz-zoom" role="dialog" aria-modal="true" aria-label={t('الصورة')} onClick={() => setZoom('')}>
      <img src={zoom} alt="" onClick={(e) => e.stopPropagation()} />
      <button type="button" className="kz-zoom-x" onClick={() => setZoom('')}>{t('إغلاق')}</button>
    </div>}
  </div>
}

// KENZ-GUEST-CART: the cart a visitor sees before making an account. Same list, same remove button,
// same total on the screen; the account is asked for at the last press, on the checkout button, not
// on the way in. Delivery is priced by the server from the governorate, so that number arrives with
// the account at checkout.
// KENZ-FIX-41: the cart shows which store each line comes from, lets the pieces go up and down, and
// carries a way back to the market - the three things that were missing from it.
function CartQty({ n, max, onSet }: { n: number; max: number; onSet: (v: number) => void }) {
  return <div className="kz-qty" role="group" aria-label={t('الكمية')}>
    <button type="button" onClick={() => onSet(n - 1)} disabled={n <= 1} aria-label={t('قلل الكمية')}><Icon name="minus" size={15} /></button>
    <span aria-live="polite">{n}</span>
    <button type="button" onClick={() => onSet(n + 1)} disabled={n >= Math.max(1, max)} aria-label={t('زود الكمية')}><Icon name="plus" size={15} /></button>
  </div>
}

function GuestCartView({ items, onRemove, onQty, onShop, onCheckout }: { items: GuestLine[]; onRemove: (id: number) => void; onQty: (i: GuestLine, next: number) => void; onShop: () => void; onCheckout: () => void }) {
  const goods = items.reduce((a, i) => a + i.line_total, 0)
  // KENZ-FIX-43: the visitor's cart is grouped by store too, so two stores never look like one order.
  const groups = (() => {
    const m = new Map<string, GuestLine[]>()
    items.forEach((i) => { const k = i.store_name || ''; const a = m.get(k) ?? []; a.push(i); m.set(k, a) })
    return [...m.entries()]
  })()
  return <div className="mbody single page"><h2>السلة</h2>
    {items.length === 0 && <Empty icon="cart" title="السلة فاضية" text="اختر حاجة تعجبك من السوق، وارجع هنا تكمّل الطلب."
      action={<button className="primary" onClick={onShop}>روح للسوق</button>} />}
    {groups.map(([gname, lines]) => <div key={gname} className={'kz-cart-group' + (groups.length > 1 ? ' kz-cart-grouped' : '')}>
      {groups.length > 1 && <div className="kz-cart-ghead">
        <b><Icon name="shop" size={15} /> {gname || t('متجر')}</b>
        <span>{egp(lines.reduce((a, i) => a + i.line_total, 0))}</span>
      </div>}
    {lines.map((i) => <div key={i.id} className="card row kz-cart-row">
      <div className="row" style={{ gap: 10 }}>
        {i.image_url && <img className="mini" src={imgSrc(i.image_url)} alt="" loading="lazy" decoding="async" />}
        <div>
          <b>{i.name}</b>{(i.color || i.size) && <span className="muted"> · {[i.color ? colorLabel(i.color) : '', i.size || ''].filter(Boolean).join(' · ')}</span>}
          {i.store_name && <div className="muted kz-cart-store">{i.store_name}</div>}
          <div className="muted">{egp(i.price)}</div>
        </div>
      </div>
      <div className="kz-cart-end">
        <CartQty n={i.quantity} max={99} onSet={(v) => onQty(i, v)} />
        <b>{egp(i.line_total)}</b>
        <button type="button" className="danger" onClick={() => onRemove(i.id)}>مسح</button>
      </div>
    </div>)}
      {groups.length > 1 && <div className="kz-cart-ship">{t('الشحن يتحسب عند الدفع')}</div>}
    </div>)}
    {items.length > 0 && <div className="card">
      <div className="row"><h3>{t('الإجمالي')}</h3><b className="big sm">{egp(goods)}</b></div>
      <div className="muted kz-ship-note">{t('الشحن بيتحسب على حسب المحافظة بعد ما تسجّل الدخول.')}</div>
      <div className="kz-cart-acts">
        <button type="button" className="btn-sm" onClick={onShop}>{t('متابعة التسوق')}</button>
        <button className="primary" onClick={onCheckout}>{t('إتمام الطلب')}</button>
      </div>
    </div>}
  </div>
}

function CartView({ cart, reload, setCart, onDone, onShop }: { cart: Cart; reload: () => void; setCart: (c: Cart) => void; onDone: () => void; onShop: () => void }) {
  // KENZ-SHIPPING: the buyer now says which governorate and the full address, and the cart shows the
  // delivery price before paying. The server works the same number out again and keeps it on the order.
  const [f, setF] = useState({ customer_name: '', customer_phone: '', address: '', governorate: '' })
  const [err, setErr] = useState('')
  const [pm, setPm] = useState('cod')
  const [proof, setProof] = useState('')          // KENZ-PROOF: the transfer receipt, as a small JPEG data URL
  const [proofBusy, setProofBusy] = useState(false)
  const [note, setNote] = useState('')            // KENZ-NOTE: an optional note for the seller, next to the confirm button
  const [paying, setPaying] = useState(false)
  // KENZ-COUPON: the store's own code. The server owns the percent and applies it at checkout,
  // so what the cart shows and what the order records are the same number.
  const [cp, setCp] = useState('')
  const [cpInfo, setCpInfo] = useState<{ code: string; percent: number; store_id?: number; store_name?: string } | null>(null)
  const [cpErr, setCpErr] = useState('')
  const [cpBusy, setCpBusy] = useState(false)
  const [have,setHave]=useState<Record<number,number>>({});const lh=()=>api<{id:number;quantity:number}[]>('/public/products','GET',undefined,true)
  .then((rs)=>{const n:Record<number,number>={};rs.forEach((r)=>{n[r.id]=r.quantity});setHave(n)}).catch(()=>setHave({}))
  const ck=cart.items.map((i)=>i.product_id+':'+i.quantity).join(',');useEffect(()=>{lh()},[ck])
  // KENZ-FIX-41: one press moves a line up or down by one piece; the server still owns the limit.
  async function bump(i: { id: number; product_id: number; color?: string; size?: string; quantity: number }, d: number) {
    const next = i.quantity + d
    if (next < 1) return
    if (next > av(i)) { setErr(`${i.quantity > 0 ? '' : ''}الكمية المتاحة ${av(i)} بس`); return }
    try { setCart(await api<Cart>(`/cart/${i.id}`, 'DELETE')); setCart(await api<Cart>('/cart', 'POST', { product_id: i.product_id, quantity: next, color: i.color || '', size: i.size || '' })); lh() }
    catch (x) { setErr((x as Error).message); lh() }
  }
  const storeOf = (id?: number) => (cart.payment?.stores ?? []).find((s) => s.store_id === id)?.name || ''
  const av=(i:{product_id:number;quantity:number})=>(have[i.product_id]===undefined?i.quantity:have[i.product_id])
  const sh=cart.items.filter((i)=>i.quantity>av(i))
  async function tr(i:{id:number;product_id:number;color?:string;size?:string;quantity:number}){const t=Math.min(i.quantity,av(i))
    setCart(await api<Cart>(`/cart/${i.id}`,'DELETE'));if(t>0)setCart(await api<Cart>('/cart','POST',{product_id:i.product_id,quantity:t,color:i.color||'',size:i.size||''}));lh()}
  // KENZ-COUPON: a code belongs to one store, so it comes off that store's items only, never off the
  // whole cart. The delivery is not discounted either.
  // KENZ-SHIPPING-ZONES: the delivery price depends on the governorate, so the cart is asked again
  // when the buyer picks one. The server is the one that prices it; this only shows the answer.
  const [zoned, setZoned] = useState<{ rows: StoreShip[]; shipping: number; goods: number } | null>(null)
  useEffect(() => {
    const g = f.governorate
    if (!g) { setZoned(null); return }
    let live = true
    api<Cart>(`/cart?governorate=${encodeURIComponent(g)}`, 'GET', undefined, true)
      .then((c) => { if (live) setZoned({ rows: c.payment?.stores ?? [], shipping: c.shipping ?? 0, goods: c.subtotal ?? c.total }) })
      .catch(() => { if (live) setZoned(null) })
    return () => { live = false }
  }, [f.governorate, cart.items.length, cart.total])
  const cpStore = cpInfo?.store_id ?? 0
  const cpBase = cpStore ? cart.items.filter((i) => i.store_id === cpStore).reduce((a, i) => a + i.line_total, 0) : 0
  const disc = cpInfo && cpBase ? Math.round((cpBase * cpInfo.percent) / 100) : 0
  const shipRows = zoned?.rows ?? cart.payment?.stores ?? []
  const shipping = zoned ? zoned.shipping : (cart.shipping ?? shipRows.reduce((a, s) => a + (s.shipping ?? 0), 0))
  // KENZ-CART-TOTAL: the goods total is added up from the lines that are on the screen, not read from a
  // number the server sent earlier. Taking a line out changes this total on the same press, with no
  // reload, and no old subtotal can stay sitting under a shorter list.
  const goods = cart.items.reduce((a, i) => a + i.line_total, 0)
  const net = Math.max(0, goods - disc) + shipping
  async function applyCp() {
    const code = cp.trim()
    setCpErr('')
    if (!code) { setCpInfo(null); return }
    setCpBusy(true)
    try { setCpInfo(await api<{ code: string; percent: number; store_id: number; store_name: string }>(`/coupon/${encodeURIComponent(code)}`)) }
    catch (x) { setCpInfo(null); setCpErr((x as Error).message || 'الكوبون ده مش شغال') }
    setCpBusy(false)
  }
  const opts = cart.payment?.options?.length ? cart.payment.options : ['cod']
  useEffect(() => { if (!opts.includes(pm)) setPm(opts[0]) }, [opts.join(',')])
  // KENZ-PROOF: the buyer's transfer receipt, read here and sent with the order (deposit only)
  async function pickProof(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setProofBusy(true); setErr('')
    try { setProof(await resizeImage(file, 1000, 0.8)) } catch { setErr('الصورة مش مقروءة، جرّب صورة تانية') }
    setProofBusy(false)
  }
  // KENZ-FIX-10: the line leaves the cart on the press, and comes back only if the server refuses.
  async function rm(id: number) {
    const before = cart
    setCart({ ...cart, items: cart.items.filter((i) => i.id !== id), total: Math.max(0, cart.total - (cart.items.find((i) => i.id === id)?.line_total ?? 0)) })
    try { setCart(await api<Cart>(`/cart/${id}`, 'DELETE')); lh() } catch (x) { setErr((x as Error).message); setCart(before) }
  }
  async function order(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (sh.length) { setErr(`الكمية مش متاحة: ${sh.map((i) => `${i.name} — المتاح ${av(i)} وفي سلتك ${i.quantity}`).join(' · ')}`); return }
    if (!f.governorate) { setErr(t('اختار المحافظة اللي الطلب يروحها')); return }
    if (f.address.trim().length < 6) { setErr(t('اكتب العنوان بالتفصيل: الشارع ورقم العمارة وأقرب علامة')); return }
    try {
      setPaying(true)   // KENZ-FIX-10: every payment method shows it is working, not only the card
      const transfer = pm === 'instapay' || pm === 'vodafone'
      await api('/checkout', 'POST', { ...f, payment_method: pm, coupon: cpInfo ? cpInfo.code : '',
        proof_image: (pm === 'deposit' || transfer) ? proof : '', note }); setPaying(false)
      successCheck(t(transfer ? 'تم إرسال الطلب، والمتجر هيأكد المبلغ' : 'تم تأكيد طلبك'))
      window.dispatchEvent(new Event('order-confirmed')); reload(); onDone()
    } catch (x) { setPaying(false); setErr((x as Error).message) }
  }
  // KENZ-FIX-43: a cart with two stores in it is shown as two groups, each with its own subtotal and
  // its own delivery line, instead of one long list where the delivery is a single mystery number.
  const groups = (() => {
    const m = new Map<number, typeof cart.items>()
    cart.items.forEach((i) => { const k = i.store_id ?? 0; const a = m.get(k) ?? []; a.push(i); m.set(k, a) })
    return [...m.entries()]
  })()
  return <div className="mbody single page"><h2>السلة</h2>
    {cart.items.length === 0 && <Empty icon="cart" title="السلة فاضية" text="اختر حاجة تعجبك من السوق، وارجع هنا تكمّل الطلب."
      action={<button className="primary" onClick={onShop}>روح للسوق</button>} />}
    {groups.map(([sid, lines]) => <div key={sid} className={'kz-cart-group' + (groups.length > 1 ? ' kz-cart-grouped' : '')}>
      {groups.length > 1 && <div className="kz-cart-ghead">
        <b><Icon name="shop" size={15} /> {storeOf(sid) || t('متجر')}</b>
        <span>{egp(lines.reduce((a, i) => a + i.line_total, 0))}</span>
      </div>}
    {lines.map((i) => <div key={i.id}><div className="card row kz-cart-row">
      <div className="row" style={{ gap: 10 }}>
        {i.image_url && <img className="mini" src={imgSrc(i.image_url)} alt="" loading="lazy" decoding="async" />}
        <div>
          <b>{i.name}</b>{(i.color || i.size) && <span className="muted"> · {[i.color ? colorLabel(i.color) : '', i.size || ''].filter(Boolean).join(' · ')}</span>}
          {storeOf(i.store_id) && <div className="muted kz-cart-store">{storeOf(i.store_id)}</div>}
          <div className="muted">{egp(i.price)}</div>
        </div>
      </div>
      <div className="kz-cart-end">
        <CartQty n={i.quantity} max={Math.max(av(i), i.quantity)} onSet={(v) => bump(i, v - i.quantity)} />
        <b>{egp(i.line_total)}</b>
        <button type="button" className="danger" onClick={() => rm(i.id)}>مسح</button>
      </div>
    </div>{i.quantity > av(i) && <div className="card err"><b>{i.name}: المتاح {av(i)} · في سلتك {i.quantity}</b><br />المتجر مبقى فيه غير {av(i)} من {i.name}. قلّل الكمية أو امسحها عشان الطلب يعدي.<br /><span style={{ display: 'inline-flex', gap: 8, marginTop: 6 }}>{av(i) > 0 && <button type="button" className="btn-sm" onClick={() => tr(i)}>قلّل لـ {av(i)}</button>}<button type="button" className="btn-sm danger" onClick={() => rm(i.id)}>امسحها</button></span></div>}</div>)}
      {groups.length > 1 && (() => {
        const sh = shipRows.find((r) => r.store_id === sid)
        if (!sh) return null
        const fee = sh.shipping ?? 0
        return <div className="kz-cart-ship">{fee > 0 ? `${t('الشحن')}: ${egp(fee)}` : t('شحن مجاني')}</div>
      })()}
    </div>)}
    {cart.items.length > 0 && <form className="card" onSubmit={order}>
      <div className="kz-cp">
        <input placeholder="كود الخصم" value={cp} onChange={(e) => { setCp(e.target.value); setCpInfo(null); setCpErr('') }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyCp() } }} />
        <button type="button" className="btn-sm" onClick={applyCp} disabled={cpBusy}>{cpBusy ? '...' : 'تطبيق'}</button>
      </div>
      {cpErr && <div className="err">{cpErr}</div>}
      {cpInfo && <div className="ok-inline">{cpInfo.store_name
        ? `${t('كوبون')} ${cpInfo.code} · ${t('خصم')} ${cpInfo.percent}% ${t('على منتجات')} ${cpInfo.store_name}`
        : `${t('كوبون')} ${cpInfo.code} · ${t('خصم')} ${cpInfo.percent}%`}</div>}
      {cpInfo && <div className="row kz-disc"><span className="muted">{t('قبل الخصم')}</span><b>{egp(goods)}</b></div>}
      {cpInfo && <div className="row kz-disc"><span className="muted">{t('خصم')} {cpInfo.percent}%</span><b className="kz-minus">−{egp(disc)}</b></div>}
      {shipRows.map((s) => <div key={s.store_id} className="row kz-disc">
        <span className="muted">{t('الشحن')}{shipRows.length > 1 ? ` · ${s.name}` : ''}</span>
        <b>{(s.shipping ?? 0) === 0 ? t('مجاني') : egp(s.shipping ?? 0)}</b>
      </div>)}
      <div className="row"><h3>{t('الإجمالي')}</h3><b className="big sm">{egp(net)}</b></div>
      {!f.governorate && <div className="muted kz-ship-note">{t('اختار المحافظة تحت عشان يظهر سعر الشحن بالظبط.')}</div>}
      <div className="muted kz-ship-note">{t('الشحن بيتحسب حسب المحافظة، والفلوس بتتحصّل منك عند الاستلام مش من كنز.')}</div>
      <label>{t('الاسم')}<input required value={f.customer_name} onChange={(e) => setF({ ...f, customer_name: e.target.value })} /></label>
      <label>{t('التليفون')}<input required dir="ltr" value={f.customer_phone} onChange={(e) => setF({ ...f, customer_phone: e.target.value })} /></label>
      <label>{t('المحافظة')}
        <select required value={f.governorate} onChange={(e) => setF({ ...f, governorate: e.target.value })}>
          <option value="">{t('اختار المحافظة')}</option>
          {GOVERNORATES.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
      </label>
      <label>{t('العنوان بالتفصيل')}<input required minLength={6} placeholder={t('الشارع ورقم العمارة وأقرب علامة')} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></label>
      <div className="paybox"><h3 className="kz-pay-h">{t('طريقة الدفع')}</h3>
        <div className="kz-pay-list">
          {opts.map((k) => <label key={k} className={'check payopt' + (pm === k ? ' on' : '')}><input type="radio" name="pm" checked={pm === k} onChange={() => setPm(k)} />{PAYM[k]}</label>)}
        </div>
        {opts.length === 1 && cart.payment && cart.payment.stores.length > 1 && <div className="muted">دي الطريقة المتاحة عند كل المتاجر اللي في سلتك</div>}
        {pm === 'deposit' && cart.payment?.stores.map((s) => <div key={s.store_id} className="note">{`عربون ${s.deposit_percent}% لمتجر ${s.name}:`} <b dir="ltr">{s.deposit_info}</b><div className="muted">أرسل العربون وبعدين البائع يأكد استلامه.</div></div>)}
        {(pm === 'instapay' || pm === 'vodafone') && <div className="note kz-transfer">
          <b>{pm === 'instapay' ? t('حوّل على إنستاباي') : t('حوّل على فودافون كاش')}</b>
          <div className="muted">{t('حوّل المبلغ بالظبط وبعدين أكد الطلب. الطلب مايتعدّش مدفوع غير لما المتجر يشوف التحويل ويأكده، ولو حبيت ارفع صورة التحويل تحت.')}</div>
          {/* the amount is the one the server priced for the governorate she picked, not the one from
              before she picked it - a transfer for the wrong number is money out of her pocket */}
          {shipRows.map((s) => <div key={s.store_id} className="kz-tr-row">
            <span className="kz-tr-name">{s.name}</span>
            <b className="kz-tr-num" dir="ltr">{pm === 'instapay' ? s.instapay : s.vodafone_cash}</b>
            <b className="kz-tr-amt">{egp(s.total ?? (s.subtotal ?? 0) + (s.shipping ?? 0))}</b>
          </div>)}
          {shipRows.length > 1 && <div className="muted">{t('سلتك فيها أكتر من متجر: حوّل لكل متجر المبلغ اللي جنبه.')}</div>}
        </div>}
        {(pm === 'deposit' || pm === 'instapay' || pm === 'vodafone') && <div className="kz-proof">
          <b>{t('صورة التحويل (اختياري)')}</b>
          <div className="muted">{t('لو حبيت، ارفع صورة التحويل والمتجر هيشوفها مع الطلب. من غيرها الطلب بيعدي عادي، والمتجر بيأكد المبلغ لما يشوفه.')}</div>
          {proof
            ? <div className="kz-proof-prev">
                <img src={proof} alt={t('صورة التحويل')} />
                <div className="kz-proof-acts">
                  <label className="btn-sm kz-proof-pick"><input type="file" accept="image/*" onChange={pickProof} />{proofBusy ? '...' : t('تغيير الصورة')}</label>
                  <button type="button" className="btn-sm danger" onClick={() => setProof('')}>{t('امسح الصورة')}</button>
                </div>
              </div>
            : <label className="btn-sm kz-proof-pick"><input type="file" accept="image/*" onChange={pickProof} />{proofBusy ? '...' : t('ارفع صورة التحويل')}</label>}
        </div>}
      </div>
      <label className="kz-note"><span>{t('ملاحظات (اختياري)')}</span>
        <textarea dir="auto" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('أي حاجة تحب تقولها للبائع: المقاس، وقت التسليم، لون تاني...')} />
      </label>
      {err && <div className="err">{err}</div>}
      <div className="kz-cart-acts">
        {/* KENZ-FIX-41: a way back to the market without losing the cart */}
        <button type="button" className="btn-sm" onClick={onShop}>{t('متابعة التسوق')}</button>
        <button className="primary" disabled={paying || sh.length > 0}>
          {paying ? 'بنأكد الطلب...'
            : (pm === 'instapay' || pm === 'vodafone') ? t('أكدت إني حوّلت') : t('تأكيد الطلب')}</button>
      </div>
    </form>}
  </div>
}

function MyOrders() {
  useLang()
  const [orders, setOrders] = useState<OrderT[]>([])
  const [chat, setChat] = useState<number | null>(null)   // KENZ-ORDER-CHAT: the order being talked about
  // KENZ-FIX-54: the buyer's own copy of the invoice, opened from the order card
  const [invBusy, setInvBusy] = useState<number | null>(null)
  const [invErr, setInvErr] = useState('')
  useEffect(() => { api<OrderT[]>('/my-orders').then(setOrders) }, [])

  // KENZ-FIX-54: the same sheet the seller prints. The tab is opened inside the click itself, because
  // a browser only lets a fresh click open one, and the order is handed to it the moment it arrives.
  async function openInvoice(o: OrderT) {
    if (invBusy !== null) return
    const url = `/invoice.html?order=${o.id}&pub=1`
    let tab: Window | null = null
    try { tab = window.open(url, '_blank') } catch { tab = null }
    setInvErr(''); setInvBusy(o.id)
    try {
      const inv = await api(`/public/invoice?order=${o.id}&phone=${encodeURIComponent(o.customer_phone || '')}`, 'GET', undefined, true)
      try { localStorage.setItem('kz_invoice_' + o.id, JSON.stringify(inv)) } catch { /* private mode */ }
      if (!tab) location.href = url   // a browser that refused the tab gets the sheet in this one
    } catch (x) {
      try { tab?.close() } catch { /* it is already gone */ }
      setInvErr((x as Error).message || t('الفاتورة مش متاحة دلوقتي'))
    } finally { setInvBusy(null) }
  }
  return <div className="mbody single page orders-page">
    <h2 className="page-t">{t('طلباتي')}</h2>
    {orders.length === 0 && <Empty icon="list" title={t('لسه مفيش طلبات')} text={t('طلباتك من السوق بتظهر هنا، وتقدر تتابع حالتها.')} />}
    {orders.map((o) => <div key={o.id} className="card ord-card">
      <div className="card-head">
        <h3 className="ord-t">{t('طلب')} #{o.id}</h3>
        <span className={'badge ' + o.status}>{t(STATUS[o.status])}</span>
      </div>
      {/* KENZ-FIX-54: what is in the order, line by line, with the size the buyer picked */}
      {o.items && o.items.length > 0 && <div className="kz-myord-items">
        {o.items.map((i, k) => <div key={k} className="row line kz-myord-item">
          <span className="kz-myord-n">{i.name}{[i.color, i.size].filter(Boolean).map((x) => ` · ${x}`).join('')}</span>
          <span className="muted">× {i.quantity}</span>
          <b>{egp(i.unit_price * i.quantity)}</b>
        </div>)}
      </div>}
      <div className="ord-line"><span className="muted">{t('الإجمالي')}</span><b className="ord-total">{egp(o.total)}</b></div>
      <div className="ord-line"><span className="muted">{t('المتجر')}</span><span>{(o as any).store_name || '—'}</span></div>
      {o.address && <div className="ord-line"><span className="muted">{t('العنوان')}</span><span>{o.address}</span></div>}
      <div className="kz-myord-acts">
        <button type="button" className="btn-sm kz-th-open" onClick={() => setChat(o.id)}>{t('اتواصل مع المتجر')}</button>
        <button type="button" className="btn-sm kz-myord-inv" onClick={() => openInvoice(o)} disabled={invBusy === o.id}>
          {invBusy === o.id ? '...' : t('حمّل الفاتورة')}
        </button>
      </div>
      {invErr && <div className="err">{invErr}</div>}
      <div className="payline">
        <span className={'badge pay-' + (o.payment_status ?? 'unpaid')}>{t(PAYS[o.payment_status ?? 'unpaid'])}</span>
        <span className="muted">{t(PAYM[o.payment_method ?? 'cod'])}</span>
      </div>
      {o.payment_method === 'deposit' && o.payment_status === 'deposit_pending' && <div className="payinfo">
        <div className="payinfo-l">{t('العربون المطلوب')}: <b>{egp(o.deposit_due ?? 0)}</b></div>
        <div className="payinfo-v" dir="ltr">{o.deposit_info}</div>
        <div className="payinfo-h">{t('ابعت المبلغ على الرقم ده، وأول ما يوصل الطلب هيتأكد.')}</div>
      </div>}
    </div>)}
    {chat !== null && <OrderThread orderId={chat} onClose={() => setChat(null)} />}
  </div>
}
