import { confetti, flyToCart } from './fx'
import { useEffect, useState } from 'react'
import { api, auth } from './api'
import { successCheck } from './fx'
import { egp, STATUS, PAYM, PAYS, type OrderT } from './shared'

type P = { id: number; name: string; category: string; price: number; quantity: number; image_url: string; colors: { name: string; hex: string; image_url: string }[]; store_name: string; store_slug: string }
type Cart = { items: { id: number; product_id: number; name: string; color?: string; image_url?: string; price: number; quantity: number; line_total: number }[]; total: number; payment?: { options: string[]; stores: { store_id: number; name: string; methods: string[]; deposit_info: string; deposit_percent: number }[] } }
type View = 'shop' | 'cart' | 'orders'
const ICONS: Record<string, string> = { 'ملابس': '👕', 'إكسسوارات': '💍', 'شنط': '👜' }

const LOW = 5
const StockBadge = ({ q }: { q: number }) => q <= 0 ? <span className="stock-badge out">خلص</span> : q <= LOW ? <span className="stock-badge low">{`فاضل ${q}`}</span> : null

const imgOf = (p: P, color?: string) => p.colors?.find((c) => c.name === color)?.image_url || p.image_url || p.colors?.find((c) => c.image_url)?.image_url || ''

function Swatches({ p, value, onPick }: { p: P; value: string; onPick: (n: string) => void }) {
  if (!p.colors?.length) return null
  return <div className="sw">{p.colors.map((c) => <button key={c.name} type="button" title={c.name} aria-label={c.name} className={'dot' + (c.name === value ? ' on' : '')} style={{ background: c.hex }} onClick={(e) => { e.stopPropagation(); onPick(c.name) }} />)}<span className="muted">{value}</span></div>
}

function Thumb({ p, color }: { p: P; color?: string }) {
  const src = imgOf(p, color)
  return src ? <img className="thumb" src={src} alt={p.name} />
    : <div className="thumb ph">{ICONS[p.category] ?? '🛍️'}</div>
}

export function Market({ onLogin, onLogout, onHome, initialStore = '' }: { onLogin: () => void; onLogout: () => void; onHome: () => void; initialStore?: string }) {
  const buyer = !!auth.token  // sellers can also shop with the same account
  const [view, setView] = useState<View>('shop')
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [store, setStore] = useState(initialStore)
  const [info, setInfo] = useState<{ name: string; description: string; logo_url: string; product_count: number } | null>(null)
  useEffect(() => { if (store) api<typeof info>(`/public/stores/${store}`).then(setInfo).catch(() => setInfo(null)); else setInfo(null) }, [store])
  const [items, setItems] = useState<P[]>([])
  const [all, setAll] = useState<P[]>([])
  const [sel, setSel] = useState<P | null>(null)
  const [cart, setCart] = useState<Cart>({ items: [], total: 0 })
  const [msg, setMsg] = useState('')
  const [need, setNeed] = useState(false)
  const [pick, setPick] = useState<Record<number, string>>({})
  const colorOf = (p: P) => pick[p.id] ?? p.colors?.[0]?.name ?? ''
  const isSeller = !!auth.token && auth.role === 'seller'
  useEffect(() => { api<P[]>('/public/products').then(setAll) }, [])
  useEffect(() => {
    const t = setTimeout(() => api<P[]>(`/public/products?q=${encodeURIComponent(q)}&category=${encodeURIComponent(cat)}&store=${store}`).then(setItems), 200)
    return () => clearTimeout(t)
  }, [q, cat, store])
  const loadCart = () => { if (buyer) api<Cart>('/cart').then(setCart) }
  useEffect(loadCart, [buyer])
  const cats = [...new Set(all.map((p) => p.category).filter(Boolean))]
  async function add(p: P, el?: HTMLElement) {
    if (!buyer) { setNeed(true); return }
    try { setCart(await api<Cart>('/cart', 'POST', { product_id: p.id, quantity: 1, color: colorOf(p) })); setMsg(`✓ اتضاف "${p.name}"${colorOf(p) ? ` (${colorOf(p)})` : ''} للسلة`); setSel(null); if (el) { const im = el.closest('.pcard')?.querySelector('img') as HTMLImageElement | null; const r = el.getBoundingClientRect(); confetti(r.left + r.width / 2, r.top, 18); flyToCart(el, im?.src) } } catch (x) { setMsg((x as Error).message) }
    setTimeout(() => setMsg(''), 2500)
  }
  const count = cart.items.reduce((a, i) => a + i.quantity, 0)
  return <div className="market" dir="rtl">
    <header className="mhead">
      <button className="link logo dark" onClick={() => { setView('shop'); onHome() }}>🛒 ShopPilot Market</button>
      <input className="msearch" placeholder="دوري على منتج..." value={q} onChange={(e) => { setQ(e.target.value); setView('shop') }} />
      <div className="macts">
        {buyer && <button className="link" onClick={() => setView('orders')}>طلباتي</button>}
        <button className="cartbtn" onClick={() => (buyer ? setView('cart') : setNeed(true))}>🛒 {count > 0 && <b className="bubble">{count}</b>}</button>
        {buyer ? (isSeller ? <button className="link" onClick={onHome}>← لوحة التحكم</button> : <button className="link" onClick={onLogout}>خروج</button>) : <button className="primary" onClick={onLogin}>دخول</button>}
      </div>
    </header>
    {msg && <div className="toast">{msg}</div>}
    {need && <div className="modal" style={{ zIndex: 1000 }} onClick={() => setNeed(false)}><div className="sheet" style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
      <h3>لازم حساب مشترية</h3>
      <p className="muted">{isSeller ? 'إنتي داخلة كبائعة. اعملي خروج وبعدين سجلي حساب جديد بنوع "مشترية".' : 'سجلي دخول أو اعملي حساب جديد بنوع "مشترية" عشان تضيفي للسلة.'}</p>
      <button className="primary" onClick={() => { setNeed(false); if (isSeller) onLogout(); else onLogin() }}>{isSeller ? 'خروج' : 'دخول / حساب جديد'}</button> <button onClick={() => setNeed(false)}>إلغاء</button>
    </div></div>}
    {view === 'shop' && <div className="mbody page">
      <aside className="cats"><h3>التصنيفات</h3>
        <button className={!cat ? 'nav2 on' : 'nav2'} onClick={() => setCat('')}>الكل</button>
        {cats.map((c) => <button key={c} className={cat === c ? 'nav2 on' : 'nav2'} onClick={() => setCat(c)}>{ICONS[c] ?? '•'} {c}</button>)}
        {store && <button className="nav2" onClick={() => setStore('')}>✕ إلغاء فلتر المتجر</button>}
      </aside>
      <div>
        {info ? <div className="store-head">
          {info.logo_url ? <img className="logo-prev" src={info.logo_url} alt="" /> : <div className="logo-prev">🏪</div>}
          <div style={{ flex: 1 }}><h2>{info.name}</h2><p>{info.description || 'متجر على ShopPilot'}</p><p>{info.product_count} منتج متاح</p></div>
          <button onClick={() => setStore('')}>← كل المتاجر</button>
        </div> : <div className="banner"><h2>اكتشفي منتجات حلوة</h2><p>اشتري من متاجر موثوقة في مكان واحد.</p></div>}
        <h3>{store ? 'منتجات المتجر' : 'منتجات مميزة'} ({items.length})</h3>
        {items.length === 0 && <p className="muted">مفيش منتجات مطابقة.</p>}
        <div className="pgrid">{items.map((p, i) => <div key={p.id} className={'pcard' + (p.quantity <= 0 ? ' soldout' : '')} style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}>
          <StockBadge q={p.quantity} />
          <div onClick={() => setSel(p)} className="clickable"><Thumb p={p} color={colorOf(p)} /><b>{p.name}</b></div>
          <Swatches p={p} value={colorOf(p)} onPick={(n) => setPick({ ...pick, [p.id]: n })} />
          <button className="link small" onClick={() => setStore(p.store_slug)}>{p.store_name}</button>
          <div className="row"><b>{egp(p.price)}</b><button className="primary sm" disabled={p.quantity <= 0} onClick={(e) => add(p, e.currentTarget)}>{p.quantity <= 0 ? 'خلص' : 'أضيفي للسلة'}</button></div>
        </div>)}</div>
      </div>
    </div>}
    {view === 'cart' && <CartView cart={cart} reload={loadCart} setCart={setCart} onDone={() => setView('orders')} />}
    {view === 'orders' && <MyOrders />}
    {sel && <div className="modal" onClick={() => setSel(null)}><div className="sheet" onClick={(e) => e.stopPropagation()}>
      <Thumb p={sel} color={colorOf(sel)} /><h2>{sel.name}</h2>
      <Swatches p={sel} value={colorOf(sel)} onPick={(n) => setPick({ ...pick, [sel.id]: n })} />
      <div className="muted">{sel.category} · <button className="link small" onClick={() => { setStore(sel.store_slug); setSel(null) }}>{sel.store_name}</button></div>
      <div className="big sm">{egp(sel.price)}</div><div className="muted">{sel.quantity > 0 ? `متاح: ${sel.quantity} قطعة` : 'خلص'}</div>
      <div className="row"><button className="primary" disabled={sel.quantity <= 0} onClick={(e) => add(sel, e.currentTarget)}>{sel.quantity <= 0 ? 'خلص' : 'أضيفي للسلة'}</button><button onClick={() => setSel(null)}>إغلاق</button></div>
    </div></div>}
  </div>
}

function CartView({ cart, reload, setCart, onDone }: { cart: Cart; reload: () => void; setCart: (c: Cart) => void; onDone: () => void }) {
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
    {cart.items.length === 0 && <p className="muted">السلة فاضية.</p>}
    {cart.items.map((i) => <div key={i.id} className="card row"><div className="row" style={{ gap: 10 }}>{i.image_url && <img className="mini" src={i.image_url} alt="" />}<div><b>{i.name}</b>{i.color && <span className="muted"> · {i.color}</span>}<div className="muted">{egp(i.price)} × {i.quantity}</div></div></div><div><b>{egp(i.line_total)}</b> <button className="danger" onClick={() => rm(i.id)}>مسح</button></div></div>)}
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
  const [orders, setOrders] = useState<OrderT[]>([])
  useEffect(() => { api<OrderT[]>('/my-orders').then(setOrders) }, [])
  return <div className="mbody single page"><h2>طلباتي</h2>
    {orders.length === 0 && <p className="muted">لسه مفيش طلبات.</p>}
    {orders.map((o) => <div key={o.id} className="card"><div className="row"><b>طلب #{o.id}</b><span className={'badge ' + o.status}>{STATUS[o.status]}</span></div>
      <div className="muted">{o.address}</div><b>{egp(o.total)}</b>
      <div className="payline"><span className={'badge pay-' + (o.payment_status ?? 'unpaid')}>{PAYS[o.payment_status ?? 'unpaid']}</span> <span className="muted">{PAYM[o.payment_method ?? 'cod']}</span></div>
      {o.payment_method === 'deposit' && o.payment_status === 'deposit_pending' && <div className="note">{`ابعتي عربون ${o.deposit_due} ج على:`} <b dir="ltr">{o.deposit_info}</b></div>}</div>)}
  </div>
}
