import { useEffect, useState } from 'react'
import './App.css'
import { api, auth, type Product } from './api'
import { Count, egp, STATUS, SOURCE, PAYM, PAYS, resizeImage, type ColorT, type OrderT, type SummaryT } from './shared'
import { Expenses, Analytics } from './seller2'
import { Market } from './market'
import { Profile, Avatar, type MeT } from './profile'
import { OtpLogin } from './otp'
import { t } from './i18n'
import { successCheck } from './fx'

type Page = 'profile' | 'products' | 'orders' | 'expenses' | 'dashboard' | 'analytics' | 'store'

export default function App() {
  const [loggedIn, setLoggedIn] = useState(!!auth.token)
  const [view, setView] = useState<'landing' | 'login' | 'market'>('landing')
  const out = () => { auth.clear(); setLoggedIn(false); setView('landing') }
  if (!loggedIn && view === 'landing') return <Landing onStart={() => setView('login')} onMarket={() => setView('market')} />
  if (!loggedIn && view === 'market') return <Market onLogin={() => setView('login')} onLogout={out} onHome={() => setView('landing')} />
  if (!loggedIn) return <Login onDone={() => setLoggedIn(true)} />
  if (auth.role !== 'seller') return <Market onLogin={() => {}} onLogout={out} onHome={() => {}} />
  return <Seller onLogout={out} />
}

function Shell({ children, onLogout }: { children: React.ReactNode; onLogout: () => void }) {
  return <div className="wrap" dir="rtl">
    <header><b>ShopPilot ✈️</b><span>{auth.name}</span><button className="link" onClick={onLogout}>خروج</button></header>
    {children}
  </div>
}

function Login({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [useCode, setUseCode] = useState(true)
  const [f, setF] = useState({ name: '', email: auth.lastEmail, password: '', role: 'seller' })
  const [err, setErr] = useState('')
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    try {
      const d = await api(mode === 'login' ? '/auth/login' : '/auth/register', 'POST', mode === 'login' ? { email: f.email, password: f.password } : f)
      auth.save(d); localStorage.setItem('last_email', f.email); onDone()
    } catch (x) { setErr((x as Error).message) }
  }
  if (useCode) return <OtpLogin onDone={onDone} onBack={() => setUseCode(false)} />
  return <div className="wrap narrow" dir="rtl">
    <h1>ShopPilot ✈️</h1>
    <p className="sub">Make Business Management Easier</p>
    <form onSubmit={submit} className="card">
      <h2>{mode === 'login' ? 'تسجيل الدخول' : 'إنشاء حساب'}</h2>
      {mode === 'register' && <>
        <label>الاسم<input value={f.name} onChange={set('name')} /></label>
        <label>نوع الحساب<select value={f.role} onChange={set('role')}><option value="seller">بائعة (صاحبة متجر)</option><option value="buyer">مشترية</option></select></label>
      </>}
      <label>الإيميل<input type="email" name="email" autoComplete="username" required value={f.email} onChange={set('email')} dir="ltr" /></label>
      <label>كلمة السر<input type="password" name="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={6} value={f.password} onChange={set('password')} dir="ltr" /></label>
      {err && <div className="err">{err}</div>}
      <button className="primary">{mode === 'login' ? 'دخول' : 'إنشاء الحساب'}</button>
      <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr('') }}>
        {mode === 'login' ? 'معنديش حساب' : 'عندي حساب'}
      </button>
      <button type="button" className="link" onClick={() => setUseCode(true)}>الدخول بكود (إيميل أو موبايل)</button>
    </form>
  </div>
}


function Seller({ onLogout }: { onLogout: () => void }) {
  const [store, setStore] = useState<any>(undefined) // undefined = loading, null = none
  const [page, setPage] = useState<Page>('dashboard')
  const [peek, setPeek] = useState(false)
  const [peekStore, setPeekStore] = useState('')
  const [me, setMe] = useState<MeT | null>(null)
  useEffect(() => { api('/store').then(setStore).catch(() => setStore(null)); api<MeT>('/me').then(setMe).catch(() => {}) }, [])
  if (store === undefined) return <Shell onLogout={onLogout}><p>بيحمل...</p></Shell>
  if (store === null) return <Shell onLogout={onLogout}><CreateStore onDone={setStore} /></Shell>
  if (peek) return <Market onLogin={() => setPeek(false)} onLogout={onLogout} onHome={() => setPeek(false)} initialStore={peekStore} />
  const tabs: [Page, string, string][] = [['dashboard', 'لوحة التحكم', '▦'], ['products', 'المنتجات', '▣'], ['orders', 'الطلبات', '☰'], ['expenses', 'المصاريف', '▤'], ['analytics', 'التحليلات', '◔'], ['store', 'متجري', '🏪']]
  return <div className="app" dir="rtl">
    <aside>
      <div className="logo">🛒 ShopPilot</div>
      <nav>{tabs.map(([k, l, ic]) => <button key={k} className={page === k ? 'nav on' : 'nav'} onClick={() => setPage(k)}><span>{ic}</span>{l}</button>)}</nav>
      <button className="nav" onClick={() => { setPeekStore(''); setPeek(true) }}><span>🛍️</span>شوفي السوق</button>
      <button className="nav out" onClick={onLogout}>خروج</button>
    </aside>
    <main>
      <div className="top"><div><h1>{page === 'profile' ? 'الإعدادات' : tabs.find((t) => t[0] === page)![1]}</h1><div className="muted greet"><span className="wave">👋</span> {new Date().getHours() < 12 ? 'صباح الخير' : 'مساء الخير'} يا {me?.name || auth.name} · {store.name}</div></div><button className={page === 'profile' ? 'avatar-btn on' : 'avatar-btn'} onClick={() => setPage('profile')} title="الإعدادات" aria-label="الإعدادات"><Avatar me={me} name={me?.name || auth.name} /></button></div>
      <div key={page} className="page">{page === 'profile' ? (me ? <Profile me={me} onChange={setMe} /> : <p>بيحمل...</p>) : page === 'dashboard' ? <Dashboard go={setPage} /> : page === 'products' ? <Products /> : page === 'orders' ? <Orders /> : page === 'expenses' ? <Expenses /> : page === 'store' ? <StoreProfile store={store} onSaved={setStore} preview={() => { setPeekStore(store.slug); setPeek(true) }} /> : <Analytics />}</div>
    </main>
  </div>
}

function Dashboard({ go }: { go: (p: Page) => void }) {
  const [sum, setSum] = useState<SummaryT | null>(null)
  const [daily, setDaily] = useState<{ date: string; sales: number; expenses: number; profit: number }[]>([])
  const [allOrders, setAllOrders] = useState<OrderT[]>([])
  const orders = allOrders.slice(0, 4)
  const [detail, setDetail] = useState<'sales' | 'profit' | null>(null)
  const [low, setLow] = useState<Product[]>([])
  useEffect(() => {
    api<SummaryT>('/summary').then(setSum); api('/summary/daily?days=14').then(setDaily)
    api<OrderT[]>('/orders').then(setAllOrders); api<Product[]>('/inventory/low').then(setLow)
  }, [])
  if (!sum) return <div className="skel-page" aria-busy="true"><div className="kpis"><div className="skel" /><div className="skel" /><div className="skel" /></div><div className="skel tall" /><div className="skel tall" /></div>
  const margin = sum.sales ? Math.round((sum.net_profit / sum.sales) * 100) : 0
  const max = Math.max(1, ...daily.map((d) => d.sales))
  const pts = daily.map((d, i) => `${(i / Math.max(1, daily.length - 1)) * 300},${90 - (d.sales / max) * 80}`).join(' ')
  return <>
    {detail && <div className="modal" onClick={() => setDetail(null)}><div className="sheet wide" onClick={(e) => e.stopPropagation()}>
      {detail === 'sales' ? <>
        <h3>تفاصيل المبيعات</h3>
        <div className="muted">إجمالي {egp(sum.sales)} من {sum.orders} طلب (من غير الملغي)</div>
        <div className="dlist">{allOrders.filter((o) => o.status !== 'canceled').length === 0 && <p className="muted">مفيش مبيعات لسه.</p>}
          {allOrders.filter((o) => o.status !== 'canceled').map((o) => <div key={o.id} className="row line"><span>#{o.id} {o.customer_name}</span><span className="muted">{SOURCE[o.source] ?? o.source} · {o.created_at.slice(0, 10)}</span><b>{egp(o.total)}</b></div>)}</div>
        <button className="link" onClick={() => { setDetail(null); go('orders') }}>فتح صفحة الطلبات ←</button>
      </> : <>
        <h3>تفاصيل صافي الربح</h3>
        <div className="row line"><span>إجمالي المبيعات</span><b>{egp(sum.sales)}</b></div>
        <div className="row line"><span>− تكلفة البضاعة</span><b>{egp(sum.cost_of_goods)}</b></div>
        <div className="row line"><span>− المصاريف</span><b>{egp(sum.expenses)}</b></div>
        <div className="row line"><span><b>= صافي الربح</b></span><b className="pos">{egp(sum.net_profit)}</b></div>
        <div className="muted">هامش الربح {margin}%</div>
        <h4>الربح يوم بيوم (آخر 14 يوم)</h4>
        <div className="dlist">{daily.filter((d) => d.sales || d.expenses).map((d) => <div key={d.date} className="row line"><span>{d.date}</span><span className="muted">مبيعات {egp(d.sales)} · مصاريف {egp(d.expenses)}</span><b>{egp(d.profit)}</b></div>)}
          {!daily.some((d) => d.sales || d.expenses) && <p className="muted">مفيش حركة لسه.</p>}</div>
        <button className="link" onClick={() => { setDetail(null); go('analytics') }}>فتح صفحة التحليلات ←</button>
      </>}
      <button onClick={() => setDetail(null)}>إغلاق</button>
    </div></div>}
    <div className="kpis">
      <div className="kpi click" role="button" tabIndex={0} onClick={() => setDetail('sales')}><i className="ic blue">🛒</i><div><b><Count to={sum.sales} suffix=" ج" /></b><span>إجمالي المبيعات</span></div></div>
      <div className="kpi click" role="button" tabIndex={0} onClick={() => go('orders')}><i className="ic purple">📦</i><div><b><Count to={sum.orders} /></b><span>عدد الطلبات</span></div></div>
      <div className="kpi click" role="button" tabIndex={0} onClick={() => setDetail('profit')}><i className="ic green">↗</i><div><b><Count to={sum.net_profit} suffix=" ج" /></b><span>صافي الربح</span></div></div>
    </div>
    <div className="two">
      <div className="card click" onClick={() => go('analytics')}><h3>المبيعات آخر 14 يوم ←</h3>
        <svg viewBox="0 0 300 100" className="chart"><polyline pathLength="1" className="draw" points={pts} fill="none" stroke="#7c3aed" strokeWidth="2.5" />
          {daily.length > 0 && <polygon points={`0,100 ${pts} 300,100`} fill="#7c3aed" opacity="0.08" />}</svg>
        {sum.orders === 0 && <p className="muted">لسه مفيش مبيعات. سجلي طلب من صفحة الطلبات.</p>}</div>
      <div className="card click" onClick={() => setDetail('profit')}><h3>هامش الربح ←</h3><div className="big"><Count to={margin} suffix="%" /></div>
        <div className="muted">تكلفة {egp(sum.cost_of_goods)} · مصاريف {egp(sum.expenses)}</div></div>
    </div>
    <div className="two">
      <div className="card click" onClick={() => go('orders')}><div className="row"><h3>آخر الطلبات</h3><button className="link" onClick={(e) => { e.stopPropagation(); go('orders') }}>عرض الكل</button></div>
        {orders.length === 0 && <p className="muted">مفيش طلبات.</p>}
        {orders.map((o) => <div key={o.id} className="row line"><span>#{o.id} {o.customer_name}</span><span>{egp(o.total)}</span><span className={'badge ' + o.status}>{STATUS[o.status]}</span></div>)}</div>
      <div className="card alert click" onClick={() => go('products')}><h3>⚠️ تنبيه المخزون ←</h3>
        {low.length === 0 ? <p className="muted">كل المنتجات كميتها كويسة.</p> : low.map((p) => <div key={p.id} className="row line"><span>{p.name}</span><span>باقي {p.quantity}</span></div>)}</div>
    </div>
    {sum.top_products.length > 0 && <div className="card click" onClick={() => go('analytics')}><h3>الأكثر مبيعاً ←</h3>{sum.top_products.map((t) => <div key={t.name} className="row line"><span>{t.name}</span><span>{t.sold} قطعة</span></div>)}</div>}
  </>
}

function StoreProfile({ store, onSaved, preview }: { store: any; onSaved: (s: any) => void; preview: () => void }) {
  const [f, setF] = useState({ name: store.name as string, description: (store.description ?? '') as string, logo_url: (store.logo_url ?? '') as string,
    payment_methods: (store.payment_methods ?? ['cod']) as string[], deposit_info: (store.deposit_info ?? '') as string, deposit_percent: (store.deposit_percent ?? 30) as number })
  const togglePay = (k: string) => setF((x) => ({ ...x, payment_methods: x.payment_methods.includes(k) ? x.payment_methods.filter((m) => m !== k) : [...x.payment_methods, k] }))
  const [msg, setMsg] = useState('')
  const pickLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    setF((x) => ({ ...x, logo_url: '' })); const data = await resizeImage(file); setF((x) => ({ ...x, logo_url: data }))
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); setMsg('')
    if (f.payment_methods.length === 0) { setMsg('اختاري طريقة دفع واحدة على الأقل'); return }
    try { onSaved(await api('/store', 'PUT', f)); setMsg('اتحفظ ✅') } catch (x) { setMsg((x as Error).message) }
  }
  return <section>
    <h3>متجري</h3>
    <form onSubmit={save} className="card">
      <div className="imgpick">
        {f.logo_url ? <img className="logo-prev" src={f.logo_url} alt="" /> : <div className="logo-prev ph">🏪</div>}
        <label className="btn">اختاري لوجو المتجر<input type="file" accept="image/*" hidden onChange={pickLogo} /></label>
        {f.logo_url && <button type="button" onClick={() => setF({ ...f, logo_url: '' })}>مسح اللوجو</button>}
      </div>
      <label>اسم المتجر<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <label>وصف المتجر (بيظهر للمشترين)<textarea rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
      <div className="paybox">
        <b>طرق الدفع اللي بتقبليها</b>
        {(['cod', 'deposit', 'online'] as const).map((k) => <label key={k} className="check"><input type="checkbox" checked={f.payment_methods.includes(k)} onChange={() => togglePay(k)} />{PAYM[k]}</label>)}
        {f.payment_methods.includes('deposit') && <>
          <label>بيانات استلام العربون (رقم إنستاباي أو فودافون كاش...)<input value={f.deposit_info} onChange={(e) => setF({ ...f, deposit_info: e.target.value })} maxLength={300} /></label>
          <label>نسبة العربون %<input type="number" min={5} max={90} value={f.deposit_percent} onChange={(e) => setF({ ...f, deposit_percent: Number(e.target.value) })} dir="ltr" /></label>
        </>}
        {f.payment_methods.length === 0 && <div className="err">اختاري طريقة دفع واحدة على الأقل</div>}
      </div>
      <div className="muted">رابط المتجر: <span dir="ltr">{store.slug}</span></div>
      {msg && <div className={msg.startsWith('اتحفظ') ? 'ok' : 'err'}>{msg}</div>}
      <div className="row"><button className="primary">حفظ</button><button type="button" onClick={preview}>شوفي صفحة المتجر للمشترين ←</button></div>
    </form>
  </section>
}

function CreateStore({ onDone }: { onDone: (s: any) => void }) {
  const [f, setF] = useState({ name: '', slug: '', description: '' })
  const [err, setErr] = useState('')
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    try { await api('/store', 'POST', f); onDone(await api('/store')) } catch (x) { setErr((x as Error).message) }
  }
  return <form onSubmit={submit} className="card">
    <h2>اعملي متجرك</h2>
    <label>اسم المتجر<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
    <label>الرابط (حروف إنجليزي صغيرة وأرقام وشرطة)<input required dir="ltr" pattern="[a-z0-9\-]{2,}" value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value })} /></label>
    <label>وصف قصير<input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
    {err && <div className="err">{err}</div>}
    <button className="primary">إنشاء المتجر</button>
  </form>
}

const empty = { name: '', category: '', price: '', cost: '', quantity: '', min_quantity: '', image_url: '', colors: [] as ColorT[] }

function Products() {
  const [items, setItems] = useState<Product[]>([])
  const [form, setForm] = useState<typeof empty & { id?: number }>(empty)
  const [open, setOpen] = useState(false)
  const [err, setErr] = useState('')
  const load = () => api<Product[]>('/products').then(setItems)
  useEffect(() => { load() }, [])
  const num = (v: string) => (v === '' ? 0 : Number(v))
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    const body = { name: form.name, category: form.category, price: num(form.price), cost: num(form.cost), quantity: num(form.quantity), min_quantity: num(form.min_quantity), image_url: form.image_url.trim(), colors: form.colors.filter((c) => c.name.trim()) }
    try {
      if (form.id) await api(`/products/${form.id}`, 'PUT', body); else await api('/products', 'POST', body)
      setForm(empty); setOpen(false); load()
    } catch (x) { setErr((x as Error).message) }
  }
  function edit(p: Product) {
    setForm({ id: p.id, name: p.name, category: p.category, price: String(p.price), cost: String(p.cost), quantity: String(p.quantity), min_quantity: String(p.min_quantity), image_url: p.image_url, colors: p.colors ?? [] })
    setOpen(true)
  }
  async function del(p: Product) {
    if (confirm(t(`تمسحي "${p.name}"؟`))) { await api(`/products/${p.id}`, 'DELETE'); load() }
  }
  async function stock(p: Product, change: number) {
    try { await api(`/products/${p.id}/stock`, 'POST', { change, reason: 'manual' }); load() } catch (x) { setErr((x as Error).message) }
  }
  const lowCount = items.filter((p) => p.low_stock).length
  const f = (k: Exclude<keyof typeof empty, 'colors'>) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value })
  const pickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    const data = await resizeImage(file); setForm((fm) => ({ ...fm, image_url: data }))
  }
  const setColor = (i: number, patch: Partial<ColorT>) => setForm((fm) => ({ ...fm, colors: fm.colors.map((c, k) => (k === i ? { ...c, ...patch } : c)) }))
  const pickColorImage = async (i: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    setColor(i, { image_url: await resizeImage(file) })
  }
  return <section>
    <div className="row"><h3>المنتجات ({items.length})</h3>
      <button className="primary" onClick={() => { setForm(empty); setOpen(!open) }}>+ منتج جديد</button></div>
    {open && <form onSubmit={save} className="card">
      <label>الاسم<input required value={form.name} onChange={f('name')} /></label>
      <label>التصنيف<input value={form.category} onChange={f('category')} /></label>
      <div className="imgpick">
        {form.image_url ? <img className="mini" src={form.image_url} alt="" /> : <div className="mini ph">📷</div>}
        <label className="btn">اختاري صورة من جهازك<input type="file" accept="image/*" hidden onChange={pickImage} /></label>
        {form.image_url && <button type="button" onClick={() => setForm({ ...form, image_url: '' })}>مسح الصورة</button>}
      </div>
      <div className="colors">
        <div className="row"><b>الألوان (اختياري)</b><button type="button" onClick={() => setForm({ ...form, colors: [...form.colors, { name: '', hex: ['#ef4444', '#2563eb', '#16a34a', '#f59e0b', '#8b5cf6', '#111827'][form.colors.length % 6], image_url: '' }] })}>+ لون جديد</button></div>
        {form.colors.length === 0 && <div className="muted">لو المنتج بأكتر من لون، ضيفي كل لون بصورته، والمشترية تختار اللون وتشوف صورته.</div>}
        {form.colors.map((c, i) => <div key={i} className="crow">
          <input type="color" value={c.hex} onChange={(e) => setColor(i, { hex: e.target.value })} aria-label="اللون" />
          <input placeholder="اسم اللون (مثلاً أحمر)" value={c.name} onChange={(e) => setColor(i, { name: e.target.value })} />
          {c.image_url ? <img className="mini" src={c.image_url} alt="" /> : <div className="mini ph">📷</div>}
          <label className="btn">صورة اللون<input type="file" accept="image/*" hidden onChange={(e) => pickColorImage(i, e)} /></label>
          <button type="button" className="danger" onClick={() => setForm({ ...form, colors: form.colors.filter((_, k) => k !== i) })}>مسح</button>
        </div>)}
      </div>
      <div className="grid">
        <label>سعر البيع<input required type="number" min="0" step="0.01" value={form.price} onChange={f('price')} /></label>
        <label>التكلفة<input type="number" min="0" step="0.01" value={form.cost} onChange={f('cost')} /></label>
        <label>الكمية<input type="number" min="0" value={form.quantity} onChange={f('quantity')} /></label>
        <label>حد التنبيه<input type="number" min="0" value={form.min_quantity} onChange={f('min_quantity')} /></label>
      </div>
      {err && <div className="err">{err}</div>}
      <button className="primary">{form.id ? 'حفظ التعديل' : 'إضافة'}</button>
    </form>}
    {lowCount > 0 && <div className="warn">⚠️ {lowCount} منتج كميته قليلة</div>}
    {items.length === 0 && <p className="muted">لسه مفيش منتجات. دوسي "منتج جديد".</p>}
    {items.map((p) => <div key={p.id} className="card item">
      {(p.image_url || p.colors?.[0]?.image_url) && <img className="mini" src={p.image_url || p.colors[0].image_url} alt="" />}<div><b>{p.name}</b> <span className="muted">{p.category}</span>
        <div>{p.price} ج · تكلفة {p.cost} ج</div>
        {p.colors?.length > 0 && <div className="sw">{p.colors.map((c) => <span key={c.name} className="dot" title={c.name} style={{ background: c.hex }} />)}<span className="muted">{p.colors.length} ألوان</span></div>}
        <div className={p.low_stock ? 'low' : ''}>الكمية: {p.quantity}{p.low_stock ? ' ⚠️ قربت تخلص' : ''}</div></div>
      <div className="acts"><button onClick={() => stock(p, 1)}>+1 مخزون</button><button onClick={() => stock(p, -1)}>-1 مخزون</button><button onClick={() => edit(p)}>تعديل</button><button className="danger" onClick={() => del(p)}>مسح</button></div>
    </div>)}
  </section>
}


function Orders() {
  const [orders, setOrders] = useState<OrderT[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [filter, setFilter] = useState('')
  const [open, setOpen] = useState(false)
  const [err, setErr] = useState('')
  const [f, setF] = useState({ customer_name: '', customer_phone: '', address: '', source: 'instagram', product_id: '', quantity: '1' })
  const load = () => api<OrderT[]>('/orders' + (filter ? `?status=${filter}` : '')).then(setOrders)
  useEffect(() => { load() }, [filter])
  useEffect(() => { api<Product[]>('/products').then(setProducts) }, [open])
  const pname = (id: number) => products.find((p) => p.id === id)?.name ?? `منتج ${id}`
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    try {
      await api('/orders/manual', 'POST', { customer_name: f.customer_name, customer_phone: f.customer_phone, address: f.address, source: f.source, items: [{ product_id: Number(f.product_id), quantity: Number(f.quantity) }] })
      setOpen(false); setF({ ...f, customer_name: '', customer_phone: '', address: '', quantity: '1' }); successCheck('تم تسجيل الطلب'); load()
    } catch (x) { setErr((x as Error).message) }
  }
  async function setPay(o: OrderT, status: string) {
    try { await api(`/orders/${o.id}/payment`, 'PATCH', { status }); load() } catch (x) { setErr((x as Error).message) }
  }
  async function setStatus(o: OrderT, status: string) {
    if (status === 'canceled' && !confirm(t('تلغي الطلب؟ المخزون هيرجع.'))) return
    try { await api(`/orders/${o.id}/status`, 'PATCH', { status }); load() } catch (x) { setErr((x as Error).message) }
  }
  return <section>
    <div className="row"><h3>الطلبات ({orders.length})</h3><button className="primary" onClick={() => setOpen(!open)}>+ طلب من إنستجرام / واتساب</button></div>
    <nav>{['', 'new', 'shipped', 'delivered', 'canceled'].map((s) => <button key={s} className={filter === s ? 'tab on' : 'tab'} onClick={() => setFilter(s)}>{s ? STATUS[s] : 'الكل'}</button>)}</nav>
    {open && <form onSubmit={submit} className="card">
      <label>اسم العميلة<input required value={f.customer_name} onChange={(e) => setF({ ...f, customer_name: e.target.value })} /></label>
      <label>التليفون<input value={f.customer_phone} onChange={(e) => setF({ ...f, customer_phone: e.target.value })} dir="ltr" /></label>
      <label>العنوان<input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></label>
      <label>جه منين<select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}><option value="instagram">إنستجرام</option><option value="whatsapp">واتساب</option><option value="other">تانية</option></select></label>
      <div className="grid">
        <label>المنتج<select required value={f.product_id} onChange={(e) => setF({ ...f, product_id: e.target.value })}><option value="">اختاري</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.quantity})</option>)}</select></label>
        <label>الكمية<input type="number" min="1" required value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></label>
      </div>
      {err && <div className="err">{err}</div>}
      <button className="primary">تسجيل الطلب</button>
    </form>}
    {!open && err && <div className="err">{err}</div>}
    {orders.length === 0 && <p className="muted">مفيش طلبات.</p>}
    {orders.map((o) => <div key={o.id} className="card">
      <div className="row"><b>#{o.id} {o.customer_name}</b><span className={'badge ' + o.status}>{STATUS[o.status]}</span></div>
      <div className="muted">{SOURCE[o.source]} · {o.customer_phone} · {o.address}</div>
      <div>{o.items.map((i) => `${pname(i.product_id)}${i.color ? ` (${i.color})` : ''} × ${i.quantity}`).join('، ')}</div>
      <div><b>الإجمالي: {o.total} ج</b></div>
      <div className="payline"><span className={'badge pay-' + (o.payment_status ?? 'unpaid')}>{PAYS[o.payment_status ?? 'unpaid']}</span> <span className="muted">{PAYM[o.payment_method ?? 'cod']}{o.payment_method === 'deposit' && o.deposit_due ? ` · ${o.deposit_due} ج` : ''}</span>
        {o.status !== 'canceled' && o.payment_status !== 'paid' && <span className="acts-row">
          {o.payment_method === 'deposit' && o.payment_status === 'deposit_pending' && <button onClick={() => setPay(o, 'deposit_received')}>وصل العربون</button>}
          <button onClick={() => setPay(o, 'paid')}>اتدفع كامل</button>
        </span>}</div>
      {o.status !== 'canceled' && o.status !== 'delivered' && <div className="acts-row">
        {o.status === 'new' && <button onClick={() => setStatus(o, 'shipped')}>اتشحن</button>}
        <button onClick={() => setStatus(o, 'delivered')}>اتسلم</button>
        <button className="danger" onClick={() => setStatus(o, 'canceled')}>إلغاء</button>
      </div>}
    </div>)}
  </section>
}

function Landing({ onStart, onMarket }: { onStart: () => void; onMarket: () => void }) {
  return <div className="landing" dir="rtl"><div className="blobs" aria-hidden="true"><i className="blob b1" /><i className="blob b2" /><i className="blob b3" /></div>
    <header className="lhead"><div className="logo dark">🛒 ShopPilot</div><div><button className="link" onClick={onMarket}>السوق</button> <button className="primary" onClick={onStart}>دخول</button></div></header>
    <section className="hero">
      <div className="hero-text">
        <h1>مشروعك، <span>تحت السيطرة.</span></h1>
        <p>أدّي منتجاتك وطلباتك ومخزونك وأرباحك في منصة واحدة ذكية، وخلّي عملاءك يشتروا منك من مكان واحد.</p>
        <div className="cta"><button className="primary big-btn" onClick={onStart}>ابدأ دلوقتي ←</button> <button className="big-btn ghost" onClick={onMarket}>تصفحي السوق</button></div>
      </div>
      <div className="hero-art" aria-hidden="true">
        <div className="mock"><div className="mk-side" /><div className="mk-main">
          <div className="mk-kpis"><i /><i /><i /></div>
          <svg viewBox="0 0 300 100"><polyline pathLength="1" className="draw loop" points="0,80 40,60 80,70 120,40 160,50 200,25 240,30 300,8" fill="none" stroke="#7c3aed" strokeWidth="3" /></svg>
        </div></div>
      </div>
    </section>
    <section className="parts">
      {[['🏪', 'ShopPilot Store', 'إدارة متجرك بسهولة'], ['🛍️', 'ShopPilot Market', 'اكتشفي واشتري'], ['📊', 'ShopPilot Intelligence', 'تابعي أداءك وأرباحك']].map(([i, t, d], n) =>
        <div key={t} className="part" style={{ animationDelay: `${n * 120}ms` }}><span>{i}</span><b>{t}</b><small>{d}</small></div>)}
    </section>
  </div>
}
