import { confetti, flyToCart } from './fx'
import { useEffect, useRef, useState } from 'react'
import { api, auth } from './api'
import { successCheck } from './fx'
import { egp, STATUS, PAYM, PAYS, type OrderT } from './shared'
import { Icon, LangPill, ThemeSettings } from './theme'
import { Empty, catAr, useBodyLock } from './ui'
import { t, useLang } from './i18n'
import { Profile, type MeT } from './profile'

type P = { id: number; name: string; category: string; price: number; quantity: number; image_url: string; colors: { name: string; hex: string; image_url: string }[]; store_name: string; store_slug: string }
type Cart = { items: { id: number; product_id: number; name: string; color?: string; image_url?: string; price: number; quantity: number; line_total: number }[]; total: number; payment?: { options: string[]; stores: { store_id: number; name: string; methods: string[]; deposit_info: string; deposit_percent: number }[] } }
type View = 'shop' | 'cart' | 'orders' | 'settings'
const CAT_ICON: Record<string, string> = { 'ملابس': 'shirt', 'إكسسوارات': 'ring', 'شنط': 'bag' }

const niceName = (n: string) => (/^[\x20-\x7e]+$/.test(n) ? n.replace(/\b[a-z]/g, (m) => m.toUpperCase()) : n)

const LOW = 5
const StockBadge = ({ q }: { q: number }) => q <= 0 ? <span className="stock-badge out">خلص</span> : q <= LOW ? <span className="stock-badge low">{`فاضل ${q}`}</span> : null

const imgOf = (p: P, color?: string) => p.colors?.find((c) => c.name === color)?.image_url || p.image_url || p.colors?.find((c) => c.image_url)?.image_url || ''

function Swatches({ p, value, onPick }: { p: P; value: string; onPick: (n: string) => void }) {
  // the row is always there, even with one colour: that is what keeps every card the same height
  if (!p.colors?.length) return <div className="sw"><span className="sw-none">لون واحد</span></div>
  return <div className="sw">{p.colors.map((c) => <button key={c.name} type="button" title={c.name} aria-label={c.name} className={'dot' + (c.name === value ? ' on' : '')} style={{ background: c.hex }} onClick={(e) => { e.stopPropagation(); onPick(c.name) }} />)}<span className="sw-val">{value}</span></div>
}

function Thumb({ p, color }: { p: P; color?: string }) {
  const src = imgOf(p, color)
  return src ? <img className="thumb" src={src} alt={p.name} loading="lazy" decoding="async" />
    : <div className="thumb ph"><Icon name={CAT_ICON[p.category] ?? 'bag'} size={40} /></div>
}

export function Market({ onLogin, onLogout, onHome, initialStore = '' }: { onLogin: () => void; onLogout: () => void; onHome: () => void; initialStore?: string }) {
  const buyer = !!auth.token  // sellers can also shop with the same account
  const [view, setView] = useState<View>('shop')
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [store, setStore] = useState(initialStore)
  type StoreHit = { name: string; slug: string; description: string; logo_url: string; product_count: number }
  const [info, setInfo] = useState<StoreHit | null>(null)
  const [stores, setStores] = useState<StoreHit[]>([])
  const [allStores, setAllStores] = useState<StoreHit[]>([])
  const [browse, setBrowse] = useState<'products' | 'stores'>('products')
  useEffect(() => { if (store) api<typeof info>(`/public/stores/${store}`).then(setInfo).catch(() => setInfo(null)); else setInfo(null) }, [store])
  const [items, setItems] = useState<P[]>([])
  const [all, setAll] = useState<P[]>([])
  const [stock, setStock] = useState<Record<number, number>>({})
  const [liveOk, setLiveOk] = useState(true)
  const [sel, setSel] = useState<P | null>(null)
  const [cart, setCart] = useState<Cart>({ items: [], total: 0 })
  const [msg, setMsg] = useState('')
  const [need, setNeed] = useState(false)
  const [menu, setMenu] = useState(false)
  const [pick, setPick] = useState<Record<number, string>>({})
  const [me, setMe] = useState<MeT | null>(null)
  useEffect(() => { if (view === 'settings' && auth.token) api<MeT>('/me').then(setMe).catch(() => setMe(null)) }, [view])
  const colorOf = (p: P) => pick[p.id] ?? p.colors?.[0]?.name ?? ''
  const isSeller = !!auth.token && auth.role === 'seller'
  useEffect(() => { api<P[]>('/public/products').then(setAll) }, [])
  // KENZ-STORES-TAB: the متاجر entry in the categories needs the whole store list, not a search.
  useEffect(() => { api<StoreHit[]>('/public/stores').then(setAllStores).catch(() => setAllStores([])) }, [])
  // KENZ-LIVE-STOCK: the number on a card is "how many you can still add right now", asked again
  // every few seconds: stock, minus what other buyers hold in their carts, minus what is already in
  // your own cart. So it moves when you add, when you take something out, and when someone else
  // takes the last piece. If the live endpoint does not answer, the card falls back to the quantity
  // in the product list, which is fetched again on the same beat, so a stale number never sticks.
  const listUrl = () => `/public/products?q=${encodeURIComponent(q)}&category=${encodeURIComponent(cat)}&store=${store}`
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
  const qOf = (p: P) => (stock[p.id] === undefined ? p.quantity : stock[p.id])
  useEffect(() => {
    const t = setTimeout(() => api<P[]>(`/public/products?q=${encodeURIComponent(q)}&category=${encodeURIComponent(cat)}&store=${store}`).then(setItems), 200)
    return () => clearTimeout(t)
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
  const cats = [...new Set(all.map((p) => p.category).filter(Boolean))]
  async function add(p: P, el?: HTMLElement) {
    if (!buyer) { setNeed(true); return }
    try { setCart(await api<Cart>('/cart', 'POST', { product_id: p.id, quantity: 1, color: colorOf(p) })); setMsg(`✓ اتضاف "${p.name}"${colorOf(p) ? ` (${colorOf(p)})` : ''} للسلة`); setSel(null); sync(); if (el) { const im = el.closest('.pcard')?.querySelector('img') as HTMLImageElement | null; const r = el.getBoundingClientRect(); confetti(r.left + r.width / 2, r.top, 18); flyToCart(el, im?.src) } } catch (x) { setMsg((x as Error).message); sync() }
    setTimeout(() => setMsg(''), 2500)
  }
  useBodyLock(!!sel || need || menu)   // the menu is a drawer too: nothing behind it scrolls
  const count = cart.items.reduce((a, i) => a + i.quantity, 0)
  const searching = q.trim().length > 0
  const storeCard = (st: StoreHit) => <button key={st.slug} type="button" className="scard" onClick={() => { setQ(''); setBrowse('products'); setStore(st.slug) }}>
    {st.logo_url ? <img className="logo-prev" src={st.logo_url} alt="" loading="lazy" decoding="async" /> : <span className="logo-prev"><Icon name="shop" size={22} /></span>}
    <span className="scard-t"><b>{st.name}</b><span>{st.product_count} منتج متاح</span></span>
  </button>
  const storeGrid = (list: StoreHit[]) => <div className="sgrid">{list.map(storeCard)}</div>
  const cards = <div className="pgrid">{items.map((p, i) => <div key={p.id} className={'pcard' + (qOf(p) <= 0 ? ' soldout' : '')} style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}>
          <StockBadge q={qOf(p)} />
          <div onClick={() => setSel(p)} className="clickable">
            <Thumb p={p} color={colorOf(p)} />
            <div className="pname">{niceName(p.name)}</div>
          </div>
          <button className="pstore" onClick={() => setStore(p.store_slug)}>{p.store_name}</button>
          <Swatches p={p} value={colorOf(p)} onPick={(n) => setPick({ ...pick, [p.id]: n })} />
          <div className="pfoot">
            <span className="price">{Math.round(p.price).toLocaleString('en-US')}<small>ج</small></span>
            <button className="primary btn-add" disabled={qOf(p) <= 0} onClick={(e) => add(p, e.currentTarget)}>{qOf(p) <= 0 ? 'خلص' : 'أضيفي للسلة'}</button>
          </div>
        </div>)}</div>
  return <div className="market" dir="rtl">
    <header className="mhead">
      <button className="mburger" aria-label="القائمة" aria-expanded={menu} onClick={() => setMenu(true)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
      </button>
      <button className="link logo dark" onClick={() => { setView('shop'); onHome() }}><Icon name="cart" size={18} /> Kenz Market</button>
      {!liveOk && <span className="liveoff" title="شاشة الباك إند لازم تتقفل وتتفتح تاني عشان التحديث اللحظي يشتغل">تحديث المخزون اللحظي واقف</span>}
      <div className="msearchwrap">
        <svg className="msearch-ic" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.6-3.6" /></svg>
        <input className="msearch" placeholder="دوري على منتج أو متجر..." value={q} onChange={(e) => { setQ(e.target.value); setView('shop') }} />
      </div>
      <div className="macts">
        {buyer && <button type="button" className="mact" onClick={() => setView('orders')}><Icon name="list" size={16} /> طلباتي</button>}
        <button type="button" className="mact sq" title="الإعدادات" aria-label="الإعدادات" onClick={() => setView('settings')}><Icon name="gear" size={18} /></button>
        <button type="button" className="mact sq cartbtn" title="السلة" aria-label="السلة" onClick={() => (buyer ? setView('cart') : setNeed(true))}><Icon name="cart" size={18} />{count > 0 && <b className="bubble">{count}</b>}</button>
        {buyer ? (isSeller ? <button type="button" className="mact" onClick={onHome}><Icon name="grid" size={16} /> لوحة التحكم</button> : <button type="button" className="mact" onClick={onLogout}>خروج</button>) : <button type="button" className="primary mact" onClick={onLogin}>دخول</button>}
      </div>
    </header>
    <div className={'mdrawer-bk' + (menu ? ' on' : '')} aria-hidden="true" onClick={() => setMenu(false)} />
    <div className={'mdrawer' + (menu ? ' on' : '')} role="dialog" aria-label="القائمة">
      <div className="mdrawer-head"><b><Icon name="cart" size={18} /> Kenz Market</b><button className="xbtn" aria-label="إغلاق القائمة" onClick={() => setMenu(false)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button></div>
      <button className="nav" onClick={() => { setMenu(false); setView('shop') }}><Icon name="shop" size={18} /> كل المتاجر</button>
      {buyer && <button className="nav" onClick={() => { setMenu(false); setView('orders') }}><Icon name="list" size={18} /> طلباتي</button>}
      <button className="nav" onClick={() => { setMenu(false); setView('settings') }}><Icon name="gear" size={18} /> الإعدادات</button>
      {isSeller ? <button className="nav" onClick={() => { setMenu(false); onHome() }}><Icon name="grid" size={18} /> لوحة التحكم</button>
        : buyer ? <button className="nav" onClick={() => { setMenu(false); onLogout() }}>خروج</button>
        : <button className="nav" onClick={() => { setMenu(false); onLogin() }}>دخول</button>}
      {!liveOk && <div className="muted" style={{ fontSize: '.8rem', padding: '8px 12px' }}>تحديث المخزون اللحظي واقف</div>}
    </div>
    {msg && <div className="toast">{msg}</div>}
    {need && <div className="modal" style={{ zIndex: 1000 }} onClick={() => setNeed(false)}><div className="sheet dlg" role="dialog" aria-modal="true" style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
      <div className="dlg-scroll">
      <h3>لازم حساب مشترية</h3>
      <p className="muted">{isSeller ? 'إنتي داخلة كبائعة. اعملي خروج وبعدين سجلي حساب جديد بنوع "مشترية".' : 'سجلي دخول أو اعملي حساب جديد بنوع "مشترية" عشان تضيفي للسلة.'}</p>
      </div>
      <div className="dlg-foot">
        <button className="primary" onClick={() => { setNeed(false); if (isSeller) onLogout(); else onLogin() }}>{isSeller ? 'خروج' : 'دخول / حساب جديد'}</button>
        <button type="button" onClick={() => setNeed(false)}>إلغاء</button>
      </div>
    </div></div>}
    {view === 'shop' && <div className="mbody page">
      <aside className="cats"><h3>التصنيفات</h3>
        <button className={!cat && browse === 'products' ? 'nav2 on' : 'nav2'} onClick={() => { setCat(''); setBrowse('products'); setStore('') }}>الكل<span>{all.length}</span></button>
        <button className={browse === 'stores' ? 'nav2 on' : 'nav2'} onClick={() => { setBrowse('stores'); setCat(''); setQ(''); setStore('') }}>متاجر<span>{allStores.length}</span></button>
        {cats.map((c) => <button key={c} className={cat === c && browse === 'products' ? 'nav2 on' : 'nav2'} onClick={() => { setCat(c); setBrowse('products') }}>{catAr(c)}<span>{all.filter((p) => p.category === c).length}</span></button>)}
        {store && <button className="nav2" onClick={() => setStore('')}>✕ إلغاء فلتر المتجر</button>}
      </aside>
      <div>
        {info ? <div className="store-head">
          {info.logo_url ? <img className="logo-prev" src={info.logo_url} alt="" loading="lazy" decoding="async" /> : <div className="logo-prev"><Icon name="shop" size={30} /></div>}
          <div style={{ flex: 1 }}><h2>{info.name}</h2><p>{info.description || 'متجر على Kenz'}</p><p>{info.product_count} منتج متاح</p></div>
          <button onClick={() => setStore('')}>← كل المتاجر</button>
        </div> : (searching || browse === 'stores') ? null : <div className="hero">
          <div className="hero-copy">
            <h2>اكتشفي منتجات حلوة</h2>
            <p>اشتري من متاجر موثوقة في مكان واحد، والطلب يوصلك لباب البيت.</p>
            <div className="hero-trust">
              <span><Icon name="shop" size={15} /> متاجر موثوقة</span>
              <span><Icon name="bag" size={15} /> دفع عند الاستلام</span>
              <span><Icon name="cart" size={15} /> شحن لكل المحافظات</span>
            </div>
          </div>
          <div className="hero-art">
            {all.filter((p) => p.image_url).slice(0, 3).map((p, i) => <img key={p.id} className={'ha ha' + i} src={p.image_url} alt="" loading="lazy" />)}
          </div>
        </div>}
        {browse === 'stores' && !searching ? <>
          <div className="sec-head"><h3>المتاجر<span className="cnt">{allStores.length}</span></h3><span className="sec-note">دوسي على متجر تشوفي منتجاته</span></div>
          {allStores.length === 0
            ? <div className="xp-empty">
                <span className="xp-ring"><Icon name="shop" size={26} /></span>
                <b>مفيش متاجر لسه</b>
                <p>أول ما يفتح متجر على كنز هيظهر هنا.</p>
              </div>
            : storeGrid(allStores)}
        </> : searching ? <>
          <div className="sec-head"><h3>متاجر<span className="cnt">{stores.length}</span></h3>{cat ? <span className="sec-note">التصنيف بيخص المنتجات</span> : null}</div>
          {stores.length === 0
            ? <div className="xp-empty sm">
                <span className="xp-ring"><Icon name="shop" size={24} /></span>
                <b>مفيش متجر بالاسم ده</b>
                <p>جرّبي اسم تاني، أو بصّي على المنتجات تحت.</p>
              </div>
            : storeGrid(stores)}
          <div className="sec-head"><h3>منتجات<span className="cnt">{items.length}</span></h3></div>
          {items.length === 0
            ? <div className="xp-empty sm">
                <span className="xp-ring"><Icon name="bag" size={24} /></span>
                <b>مفيش منتج بالاسم ده</b>
                <p>{cat ? 'جرّبي تصنيف تاني، أو امسحي الفلتر.' : 'جرّبي كلمة تانية.'}</p>
                <button className="primary" onClick={() => { setCat(''); setQ('') }}>امسحي البحث</button>
              </div>
            : cards}
        </> : <>
          <div className="sec-head"><h3>{store ? 'منتجات المتجر' : 'منتجات مميزة'}<span className="cnt">{items.length}</span></h3></div>
          {items.length === 0 && <div className="xp-empty">
            <span className="xp-ring"><Icon name="bag" size={26} /></span>
            <b>مفيش منتجات مطابقة</b>
            <p>جرّبي كلمة تانية أو اختاري تصنيف مختلف.</p>
            {(cat || q) ? <button className="primary" onClick={() => { setCat(''); setQ('') }}>امسحي الفلتر</button> : null}
          </div>}
          {cards}
        </>}
      </div>
    </div>}
    {view === 'cart' && <CartView cart={cart} reload={loadCart} setCart={setCart} onDone={() => setView('orders')} onShop={() => setView('shop')} />}
    {view === 'orders' && <MyOrders />}
    {view === 'settings' && <div className="mbody single page">{me ? <Profile me={me} onChange={setMe} /> : <div className="card"><ThemeSettings /><LangPill /></div>}</div>}
    {sel && <div className="modal" onClick={() => setSel(null)}><div className="sheet dlg" role="dialog" aria-modal="true" aria-label={sel.name} onClick={(e) => e.stopPropagation()}>
      <button className="dlg-x" aria-label={t('إغلاق')} onClick={() => setSel(null)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
      <div className="dlg-scroll">
        <Thumb p={sel} color={colorOf(sel)} /><h2 className="dlg-t">{sel.name}</h2>
        <Swatches p={sel} value={colorOf(sel)} onPick={(n) => setPick({ ...pick, [sel.id]: n })} />
        <div className="muted">{catAr(sel.category)} · <button className="link small" onClick={() => { setStore(sel.store_slug); setSel(null) }}>{sel.store_name}</button></div>
        <div className="dlg-price">{egp(sel.price)}</div>
        <div className="muted">{qOf(sel) > 0 ? `${t('متاح')}: ${qOf(sel)} ${t('قطعة')}` : t('خلص')}</div>
      </div>
      <div className="dlg-foot">
        <button className="primary" disabled={qOf(sel) <= 0} onClick={(e) => add(sel, e.currentTarget)}>{qOf(sel) <= 0 ? t('خلص') : t('أضيفي للسلة')}</button>
        <button type="button" onClick={() => setSel(null)}>{t('إغلاق')}</button>
      </div>
    </div></div>}
  </div>
}

function CartView({ cart, reload, setCart, onDone, onShop }: { cart: Cart; reload: () => void; setCart: (c: Cart) => void; onDone: () => void; onShop: () => void }) {
  const [f, setF] = useState({ customer_name: '', customer_phone: '', address: '' })
  const [err, setErr] = useState('')
  const [pm, setPm] = useState('cod')
  const [card, setCard] = useState({ num: '', exp: '', cvc: '' })
  const [paying, setPaying] = useState(false)
  const opts = cart.payment?.options?.length ? cart.payment.options : ['cod']
  useEffect(() => { if (!opts.includes(pm)) setPm(opts[0]) }, [opts.join(',')])
  async function rm(id: number) { setCart(await api<Cart>(`/cart/${id}`, 'DELETE')) }
  async function order(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (pm === 'online' && (card.num.replace(/\D/g, '').length < 12 || !/^\d{2}\/\d{2}$/.test(card.exp) || card.cvc.length < 3)) { setErr('اكتبي بيانات الكارت كاملة (ده دفع تجريبي)'); return }
    try {
      if (pm === 'online') { setPaying(true); await new Promise((r) => setTimeout(r, 1600)) }  // demo only: card data never leaves this page
      await api('/checkout', 'POST', { ...f, payment_method: pm }); setPaying(false)
      successCheck(pm === 'online' ? 'تم الدفع وتأكيد طلبك' : 'تم تأكيد طلبك'); window.dispatchEvent(new Event('order-confirmed')); reload(); onDone()
    } catch (x) { setPaying(false); setErr((x as Error).message) }
  }
  return <div className="mbody single page"><h2>السلة</h2>
    {cart.items.length === 0 && <Empty icon="cart" title="السلة فاضية" text="اختاري حاجة تعجبك من السوق، وارجعي هنا تكمّلي الطلب."
      action={<button className="primary" onClick={onShop}>روحي للسوق</button>} />}
    {cart.items.map((i) => <div key={i.id} className="card row"><div className="row" style={{ gap: 10 }}>{i.image_url && <img className="mini" src={i.image_url} alt="" loading="lazy" decoding="async" />}<div><b>{i.name}</b>{i.color && <span className="muted"> · {i.color}</span>}<div className="muted">{egp(i.price)} × {i.quantity}</div></div></div><div><b>{egp(i.line_total)}</b> <button className="danger" onClick={() => rm(i.id)}>مسح</button></div></div>)}
    {cart.items.length > 0 && <form className="card" onSubmit={order}>
      <div className="row"><h3>الإجمالي</h3><b className="big sm">{egp(cart.total)}</b></div>
      <label>الاسم<input required value={f.customer_name} onChange={(e) => setF({ ...f, customer_name: e.target.value })} /></label>
      <label>التليفون<input required dir="ltr" value={f.customer_phone} onChange={(e) => setF({ ...f, customer_phone: e.target.value })} /></label>
      <label>العنوان<input required value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></label>
      <div className="paybox"><b>طريقة الدفع</b>
        {opts.map((k) => <label key={k} className={'check payopt' + (pm === k ? ' on' : '')}><input type="radio" name="pm" checked={pm === k} onChange={() => setPm(k)} />{PAYM[k]}</label>)}
        {opts.length === 1 && cart.payment && cart.payment.stores.length > 1 && <div className="muted">دي الطريقة المتاحة عند كل المتاجر اللي في سلتك</div>}
        {pm === 'deposit' && cart.payment?.stores.map((s) => <div key={s.store_id} className="note">{`عربون ${s.deposit_percent}% لمتجر ${s.name}:`} <b dir="ltr">{s.deposit_info}</b><div className="muted">ابعتي العربون وبعدين البائعة هتأكد استلامه.</div></div>)}
        {pm === 'online' && <div className="demo-card"><div className="muted">دفع تجريبي: مفيش فلوس بتتخصم والبيانات متتبعتش لأي مكان.</div>
          <input dir="ltr" inputMode="numeric" placeholder="4242 4242 4242 4242" maxLength={19} value={card.num} onChange={(e) => setCard({ ...card, num: e.target.value.replace(/[^\d ]/g, '') })} />
          <div className="row"><input dir="ltr" placeholder="MM/YY" maxLength={5} value={card.exp} onChange={(e) => setCard({ ...card, exp: e.target.value.replace(/[^\d/]/g, '') })} /><input dir="ltr" inputMode="numeric" placeholder="CVC" maxLength={4} value={card.cvc} onChange={(e) => setCard({ ...card, cvc: e.target.value.replace(/\D/g, '') })} /></div></div>}
      </div>
      {err && <div className="err">{err}</div>}
      <button className="primary" disabled={paying}>{paying ? 'بنعالج الدفع...' : pm === 'online' ? `ادفعي ${egp(cart.total)}` : 'تأكيد الطلب'}</button>
    </form>}
  </div>
}

function MyOrders() {
  useLang()
  const [orders, setOrders] = useState<OrderT[]>([])
  useEffect(() => { api<OrderT[]>('/my-orders').then(setOrders) }, [])
  return <div className="mbody single page orders-page">
    <h2 className="page-t">{t('طلباتي')}</h2>
    {orders.length === 0 && <Empty icon="list" title={t('لسه مفيش طلبات')} text={t('طلباتك من السوق بتظهر هنا، وتقدري تتابعي حالتها.')} />}
    {orders.map((o) => <div key={o.id} className="card ord-card">
      <div className="card-head">
        <h3 className="ord-t">{t('طلب')} #{o.id}</h3>
        <span className={'badge ' + o.status}>{t(STATUS[o.status])}</span>
      </div>
      <div className="ord-line"><span className="muted">{t('الإجمالي')}</span><b className="ord-total">{egp(o.total)}</b></div>
      {o.address && <div className="ord-line"><span className="muted">{t('العنوان')}</span><span>{o.address}</span></div>}
      <div className="payline">
        <span className={'badge pay-' + (o.payment_status ?? 'unpaid')}>{t(PAYS[o.payment_status ?? 'unpaid'])}</span>
        <span className="muted">{t(PAYM[o.payment_method ?? 'cod'])}</span>
      </div>
      {o.payment_method === 'deposit' && o.payment_status === 'deposit_pending' && <div className="payinfo">
        <div className="payinfo-l">{t('العربون المطلوب')}: <b>{egp(o.deposit_due ?? 0)}</b></div>
        <div className="payinfo-v" dir="ltr">{o.deposit_info}</div>
        <div className="payinfo-h">{t('ابعتـي المبلغ على الرقم ده، وأول ما يوصل الطلب هيتأكد.')}</div>
      </div>}
    </div>)}
  </div>
}
