import { lazy, Suspense, useEffect, useState } from 'react'
import './App.css'
import './kenz-addons.css'  // KENZ-ADDITIONS

import { HeaderTools, Icon } from './theme'
import { Empty, catAr, CAT_NAMES, PALETTE, colorDotStyle, colorKeys, colorShades } from './ui'
import { api, auth, prefetch, type Product } from './api'
import { ColdWordmark, Hairline } from './kz-load'
import { useBackState, navReset } from './nav'
import { readRoute, writeRoute, type Route } from './routes'   // KENZ-ROUTES
import { Track } from './track'   // KENZ-FIX-50: /track
import { Count, egp, curLabel, imgSrc, fmtDate, STATUS, SOURCE, PAYM, PAYS, GOVERNORATES, resizeImage, hasFancy, toPlain, type ColorT, type OrderT, type SummaryT } from './shared'
import type { ComponentType } from 'react'

// Market and the two analysis screens are split out of the first download: a phone
// only pays for them when they are opened.
const Market = lazy(() => import('./market').then((m) => ({ default: m.Market }))) as unknown as ComponentType<{ onLogin: () => void; onLogout: () => void; onHome: () => void; initialStore?: string; initialRoute?: Route }>
const Expenses = lazy(() => import('./seller2').then((m) => ({ default: m.Expenses })))
const Analytics = lazy(() => import('./seller2').then((m) => ({ default: m.Analytics })))
const Team = lazy(() => import('./team').then((m) => ({ default: m.Team })))
import { Profile, Avatar, type MeT } from './profile'
import { PlanStep, planName, PRICES, PLANS, planAllows, planFor, LockChip, LockedPage, type PlanId, type Feature } from './plan'
import { Coupons } from './coupons'  // KENZ-COUPON: the codes a store makes for itself
import { OtpLogin } from './otp'
import { t, useLang, getLang } from './i18n'
import { BrandLine } from './brandline' // KENZ-BRANDLINE
import { PlatformPage } from './platform' // KENZ-COMMISSION
import { Chats } from './chats' // KENZ-CHATS
import { HeroVisual } from './herovisual' // KENZ-HERO-ANIM
import { successCheck } from './fx'
import { OrderDetail } from './orderdetail' // KENZ-ORDER-VIEW
import { WeeklyCard, IntelligenceCard, StoreLinkCard } from './intel'
import { SavingsCard } from './savings'  // KENZ-SAVINGS: «وفّر أكتر»

type Page = 'profile' | 'products' | 'orders' | 'chats' | 'expenses' | 'dashboard' | 'analytics' | 'store' | 'team' | 'platform' | 'coupons'

// what each screen needs before it is worth opening (the server checks it again)
const PAGE_CAP: Record<string, string> = { dashboard: 'money', products: 'products', orders: 'orders', chats: 'orders', expenses: 'expenses', analytics: 'money', store: 'settings', coupons: 'settings' }
const ALL_CAPS = ['products', 'orders', 'expenses', 'money', 'settings', 'people']
const may = (p: string, caps: string[]) => !PAGE_CAP[p] || caps.includes(PAGE_CAP[p])

// KENZ-LOAD: a lazy screen that is still downloading gets nothing drawn - the hairline under the
// header is the only sign, which is what she asked for on the app's own pages.
const Sus = ({ children }: { children: React.ReactNode }) => <Suspense fallback={<div className="kz-boot" aria-busy="true" />}>{children}</Suspense>

export default function App() {
  const [loggedIn, setLoggedIn] = useState(!!auth.token)
  // KENZ-ROUTES: the address the visitor arrived on decides the first screen - /#/login is the login,
  // /#/store/roma is that store, /#/product/12 is that product - and the old printed ?store= link and
  // the code email's #otp= link keep working.
  const [start] = useState(readRoute)
  const [view, setView, setViewNow] = useBackState<'landing' | 'login' | 'market'>(
    start.screen === 'login' ? 'login' : start.screen === 'landing' ? 'landing' : 'market')
  // KENZ-FIX-41: the two policy pages open over whatever is on screen, and have their own address
  const [legal, setLegal] = useState<'privacy' | 'terms' | null>(
    start.screen === 'privacy' || start.screen === 'terms' ? start.screen : null)
  // the address bar follows the screen that is open, so a refresh, a share or a bookmark lands on it
  useEffect(() => { if (view !== 'market' && start.screen !== 'track') writeRoute({ screen: legal ?? view }) }, [view, legal, start.screen])
  // KENZ-TEAM: someone invited onto a store is a seller from their first second on it, whatever they
  // signed up as. The server decides that at login, so the role is read back once before routing.
  const [role, setRole] = useState<string | null>(auth.role)
  const [checked, setChecked] = useState(!auth.token)
  const out = () => { auth.clear(); navReset(); setLoggedIn(false); setViewNow('landing') }
  useEffect(() => {
    if (!loggedIn || !auth.token) { setChecked(true); return }
    let live = true
    api<{ role: string }>('/me').then((m) => { localStorage.setItem('role', m.role); if (live) setRole(m.role) })
      .catch(() => {}).finally(() => { if (live) setChecked(true) })
    return () => { live = false }
  }, [loggedIn])
  // the screen, then the two policy pages on top of it when one is open
  const body = (() => {
    // KENZ-FIX-50: anyone with an order number and the phone it was placed with can follow the order,
    // signed in or not.
    if (start.screen === 'track') return <Track onMarket={() => setViewNow('market')} />
    if (!loggedIn && view === 'landing') return <Landing onStart={() => setView('login')} onMarket={() => setView('market')} />
    if (!loggedIn && view === 'market') return <Sus><Market onLogin={() => setView('login')} onLogout={out} onHome={() => setView('landing')} initialRoute={start} /></Sus>
    if (!loggedIn) return <Login onDone={() => { navReset(); setChecked(false); setLoggedIn(true) }} onBack={() => setViewNow('landing')} onLegal={(k) => setLegal(k)} />
    if (!checked) return <><ColdWordmark /><div className="kz-boot" aria-busy="true" /></>
    if (role !== 'seller') return <Sus><Market onLogin={() => {}} onLogout={out} onHome={() => {}} initialRoute={start} /></Sus>
    return <Seller onLogout={out} start={start} />
  })()
  return <>{body}{legal && <Legal kind={legal} onClose={() => setLegal(null)} />}</>
}

/** KENZ-FIX-41: privacy and terms, in one short sheet each. Written from what the app actually does -
 *  what is stored, who sees it, what the seller owes the buyer, and the 5% - so nothing here promises
 *  something the code does not do. Her copy of it is worth a read before the site goes public. */
function Legal({ kind, onClose }: { kind: 'privacy' | 'terms'; onClose: () => void }) {
  const ar = useLang() !== 'en'
  const title = kind === 'privacy' ? (ar ? 'سياسة الخصوصية' : 'Privacy policy') : (ar ? 'الشروط والأحكام' : 'Terms of use')
  const privacy: [string, string[]][] = [
    [ar ? 'إيه اللي بنحفظه' : 'What is stored', ar ? [
      'بيانات الحساب: الإيميل أو رقم الموبايل، والاسم، ونوع الحساب.',
      'بيانات المتجر: الاسم والوصف واللوجو والمنتجات والأسعار والمخزون والمصروفات.',
      'الطلبات: المنتجات والكمية والعنوان ورقم الموبايل وطريقة الدفع وصورة التحويل لو اتبعتت.',
      'الشات: الرسائل بين العميل والمتجر على الطلب.',
    ] : [
      'Account: email or phone number, name, and account type.',
      'Store: name, description, logo, products, prices, stock and expenses.',
      'Orders: items, quantity, address, phone number, payment method, and the transfer receipt if one was sent.',
      'Chat: the messages between the customer and the store about an order.',
    ]],
    [ar ? 'مين بيشوفها' : 'Who sees it', ar ? [
      'المتجر اللي بتشتري منه بيشوف تفاصيل طلبك (الاسم والعنوان والموبايل) عشان يوصّله.',
      'إدارة كنز بتشوف بيانات المنصة على مستوى المتاجر (الطلبات والعمولة)، مش كلمات السر.',
      'كلمات السر متحفظة مشفّرة، ومش بتظهر لأي حد.',
    ] : [
      'The store you buy from sees your order details (name, address, phone) so it can deliver.',
      'Kenz sees platform-level data across stores (orders and commission), never passwords.',
      'Passwords are stored hashed and are never shown to anyone.',
    ]],
    [ar ? 'على جهازك' : 'On your device', ar ? [
      'بنحفظ في المتصفح: اللغة، والمظهر (فاتح أو غامق)، والسلة قبل تسجيل الدخول، ومكان القطة.',
      'مفيش تتبّع إعلانات ولا بيع بيانات لأي حد.',
    ] : [
      'The browser keeps your language, your theme, the cart before you sign in, and where you left the cat.',
      'No ad tracking and no selling of data to anyone.',
    ]],
    [ar ? 'حذف البيانات' : 'Deleting it', ar ? [
      'تقدر تمسح المتجر من صفحة «متجري»، والحساب من الإعدادات.',
      'لأي طلب تاني: kenz.eg.app@gmail.com',
    ] : [
      'You can delete the store from «متجري» and the account from settings.',
      'For anything else: kenz.eg.app@gmail.com',
    ]],
  ]
  const terms: [string, string[]][] = [
    [ar ? 'الحساب' : 'The account', ar ? [
      'حساب واحد لكل شخص، بائع أو مشتري. اللي بيسجّل بائع مسؤول عن صحة بيانات متجره.',
      'المنتجات والأسعار والمخزون مسؤولية البائع، ولازم تتحدّث عشان الطلب ما يتلغيش.',
    ] : [
      'One account per person, seller or buyer. A seller is responsible for the accuracy of their store.',
      'Products, prices and stock are the seller\'s responsibility, and have to stay up to date.',
    ]],
    [ar ? 'العمولة والدفع' : 'Commission and payment', ar ? [
      'كنز بتاخد 5% على سعر المنتجات في كل عملية بيع من السوق، من غير الشحن. مفيش أي رسوم تانية على البائع.',
      'الدفع عند الاستلام أو عربون أو تحويل، حسب اللي المتجر بيقبله، وبيظهر في السلة قبل التأكيد.',
    ] : [
      'Kenz takes 5% of the goods price on every marketplace sale, delivery excluded. No other seller fees.',
      'Payment is cash on delivery, a deposit, or a transfer, depending on what the store accepts, and it is shown in the cart before you confirm.',
    ]],
    [ar ? 'الاسترجاع والإلغاء' : 'Returns and cancellations', ar ? [
      'الإلغاء والاسترجاع بالاتفاق مع المتجر، وكلّم البائع من صفحة المنتج أو الطلب.',
      'كنز بتوصل العميل بالمتجر، ومش طرف في الاتفاق بينهم على الاسترجاع.',
    ] : [
      'Cancellations and returns are agreed with the store; message the seller from the product or the order.',
      'Kenz connects the customer with the store and is not a party to their return agreement.',
    ]],
    [ar ? 'الاستخدام' : 'Using the site', ar ? [
      'ممنوع رفع صور أو كلام مخالف، أو محاولة الدخول على حساب حد تاني.',
      'أي حساب بيخالف ده ممكن يتوقف.',
    ] : [
      'No unlawful pictures or text, and no trying to get into someone else\'s account.',
      'An account that does either can be stopped.',
    ]],
  ]
  const rows = kind === 'privacy' ? privacy : terms
  return <div className="kz-legal" role="dialog" aria-modal="true" aria-label={title}>
    <div className="kz-legal-card">
      <div className="kz-legal-head">
        <button type="button" className="kz-set-back" onClick={onClose}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
          {ar ? 'رجوع' : 'Back'}
        </button>
        <h2>{title}</h2>
      </div>
      <div className="kz-legal-body">
        {rows.map(([h, items]) => <section key={h}>
          <h3>{h}</h3>
          <ul>{items.map((i) => <li key={i}>{i}</li>)}</ul>
        </section>)}
        <p className="muted kz-legal-foot">{ar ? 'آخر تحديث: يناير 2027' : 'Last updated: January 2027'}</p>
      </div>
    </div>
  </div>
}

function Shell({ children, onLogout }: { children: React.ReactNode; onLogout: () => void }) {
  return <div className="wrap" dir="rtl">
    <header><b className="kz-brand"><Icon name="cart" size={18} /> Kenz</b><span>{auth.name}</span><button className="link" onClick={onLogout}>خروج</button></header>
    {children}
  </div>
}

function Login({ onDone, onBack, onLegal }: { onDone: () => void; onBack: () => void; onLegal: (k: 'privacy' | 'terms') => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [useCode, setUseCode] = useState(true)
  const [f, setF] = useState({ name: '', email: auth.lastEmail, password: '', role: 'seller' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)   // KENZ-FIX-10: the button says it is working
  const [show, setShow] = useState(false)   // KENZ-FIX-41: see what was typed before sending it
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (busy) return
    setBusy(true)
    try {
      const d = await api(mode === 'login' ? '/auth/login' : '/auth/register', 'POST', mode === 'login' ? { email: f.email, password: f.password } : f)
      auth.save(d); localStorage.setItem('last_email', f.email); onDone()
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  if (useCode) return <OtpLogin onDone={onDone} onBack={() => setUseCode(false)} onMenu={onBack} />
  return <div className="wrap narrow login-pw" dir="rtl">
    <h1 className="kz-brand"><Icon name="cart" size={22} /> Kenz</h1>
    <p className="sub">Make Business Management Easier</p>
    <form onSubmit={submit} className="card">
      <h2>{mode === 'login' ? 'تسجيل الدخول' : 'إنشاء حساب'}</h2>
      {mode === 'register' && <>
        <label>الاسم<input value={f.name} onChange={set('name')} /></label>
        <label>نوع الحساب<select value={f.role} onChange={set('role')}><option value="seller">بائع (صاحب متجر)</option><option value="buyer">مشتري</option></select></label>
      </>}
      <label>الإيميل<input type="email" name="email" autoComplete="username" required value={f.email} onChange={set('email')} dir="ltr" /></label>
      <label>كلمة السر
        <span className="kz-pw">
          <input type={show ? 'text' : 'password'} name="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={6} value={f.password} onChange={set('password')} dir="ltr" />
          <button type="button" className="kz-pw-eye" onClick={() => setShow((v) => !v)} aria-label={show ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'} aria-pressed={show}>
            {show ? <Icon name="eyeoff" size={17} /> : <Icon name="eye" size={17} />}
          </button>
        </span>
      </label>
      {err && <div className="err">{err}</div>}
      <button className="primary" disabled={busy}>{busy ? '...' : mode === 'login' ? 'دخول' : 'إنشاء الحساب'}</button>
      <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr('') }}>
        {mode === 'login' ? 'معنديش حساب' : 'عندي حساب'}
      </button>
      <button type="button" className="link" onClick={() => setUseCode(true)}>الدخول بكود (إيميل أو موبايل)</button>
      {/* KENZ-FIX-41: a forgotten password is not a dead end any more - the code screen is the way back in */}
      {mode === 'login' && <button type="button" className="link kz-forgot" onClick={() => setUseCode(true)}>نسيت كلمة السر؟</button>}
      <div className="kz-legal-links">
        <a href="/privacy" onClick={(e) => { e.preventDefault(); onLegal('privacy') }}>سياسة الخصوصية</a>
        <span aria-hidden="true">·</span>
        <a href="/terms" onClick={(e) => { e.preventDefault(); onLegal('terms') }}>الشروط والأحكام</a>
      </div>
      <div className="login-sep" />
      <button type="button" className="login-back" onClick={onBack}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
        {t('الرجوع للرئيسية')}
      </button>
    </form>
  </div>
}


// KENZ-DASH-URL: the seller's screens and their addresses. One table, used both ways: the address she
// arrives on picks the screen, and the screen she opens writes the address.
const PAGE_OF: Record<string, Page> = { dashboard: 'dashboard', products: 'products', orders: 'orders', chats: 'chats', expenses: 'expenses', coupons: 'coupons', analytics: 'analytics', store: 'store', team: 'team', platform: 'platform' }

function Seller({ onLogout, start }: { onLogout: () => void; start: Route }) {
  const [store, setStore] = useState<any>(undefined) // undefined = loading, null = none
  const firstPage: Page = start.screen === 'settings' ? 'profile'
    : start.screen === 'dashboard' && start.section && PAGE_OF[start.section] ? PAGE_OF[start.section] : 'dashboard'
  const [page, setPage, setPageNow] = useBackState<Page>(firstPage)
  const [peek, setPeek] = useBackState(false)
  const [peekStore, setPeekStore] = useState('')
  const [me, setMe] = useState<MeT | null>(null)
  const [navOpen, setNavOpen] = useState(false)
  const lang = useLang() // KENZ-LANG-SWEEP: the whole app follows the language's direction, not a fixed right-to-left
  const [who, setWho] = useState<{ plan: string; role: string; caps: string[]; platform_owner?: boolean } | null>(null)
  const [flash, setFlash] = useState(false)
  const loadWho = () => api<{ plan: string; role: string; caps: string[]; platform_owner?: boolean }>('/team/whoami').then(setWho).catch(() => {})
  useEffect(() => { api('/store').then(setStore).catch(() => setStore(null)); api<MeT>('/me').then(setMe).catch(() => {}) }, [])
  useEffect(() => { loadWho() }, [])
  // KENZ-FAST: once the first screen is up, the screens this person may open are loaded quietly in
  // the background, so opening one shows its content at once instead of a spinner.
  useEffect(() => {
    if (!who) return
    const open = (p: Page) => may(p, who.caps)
    const paths: string[] = []
    if (open('dashboard')) paths.push('/summary', '/summary/daily?days=14', '/inventory/low')
    if (open('orders')) paths.push('/orders')
    if (open('products')) paths.push('/products')
    if (open('expenses')) paths.push('/expenses')
    if (open('analytics')) paths.push('/summary?days=30', '/summary/daily?days=30')
    if (open('team')) paths.push('/team')
    if (open('store')) paths.push('/store')
    // KENZ-FAST: the market is one tap away from here, and its first screen is three reads
    paths.push('/public/products', '/public/stores', '/cart')
    const t = window.setTimeout(() => prefetch(paths), 600)
    return () => window.clearTimeout(t)
  }, [who])
  // KENZ-FAST: the two screens that arrive as separate files are fetched while the page is idle, so
  // the tap that opens them does not wait for a download.
  useEffect(() => {
    const t = window.setTimeout(() => { void import('./seller2'); void import('./team') }, 2500)
    return () => window.clearTimeout(t)
  }, [])
  // until the plan is read, nothing is locked: a flash of locks on load would look like a bug
  const plan = who ? who.plan : 'business'
  // one tap from a locked thing to the subscription, and the card she lands on says "you are here"
  const goUpgrade = () => { setPage('profile'); setFlash(true); window.setTimeout(() => setFlash(false), 2600) }
  // a person on orders only does not land on a screen that will refuse them
  useEffect(() => { if (who && !may(page, who.caps)) setPageNow(who.caps.includes('money') ? 'dashboard' : 'orders') }, [who])
  useEffect(() => { document.body.style.overflow = navOpen ? 'hidden' : ''; return () => { document.body.style.overflow = '' } }, [navOpen])
  // KENZ-DASH-URL: the address bar follows the screen that is open. Settings has its own address; the
  // owner panel only has one for the owner - anyone else is looking at the dashboard under it.
  useEffect(() => {
    if (page === 'profile') { writeRoute({ screen: 'settings' }); return }
    if (page === 'platform' && !who?.platform_owner) { writeRoute({ screen: 'dashboard', section: 'dashboard' }); return }
    writeRoute({ screen: 'dashboard', section: page })
  }, [page, who?.platform_owner])
  if (store === undefined) return <Shell onLogout={onLogout}><p>بيحمل...</p></Shell>
  if (store === null) return <Shell onLogout={onLogout}><Onboarding onDone={setStore} /></Shell>
  if (peek) return <Sus><Market onLogin={() => setPeek(false)} onLogout={onLogout} onHome={() => setPeek(false)} initialStore={peekStore} /></Sus>
  // KENZ-OWNER-GATE: the owner panel is not a tab any more. It opens from the button inside her own
  // account, and then asks for the password - the server refuses it to everyone else either way.
  const ALL_TABS: [Page, string, string, Feature?][] = [['dashboard', 'لوحة التحكم', 'grid'], ['products', 'المنتجات', 'box'], ['orders', 'الطلبات', 'list'], ['chats', 'الشاتات', 'chat'], ['expenses', 'المصاريف', 'receipt'], ['coupons', 'الكوبونات', 'tag'], ['analytics', 'التحليلات', 'chart', 'reports'], ['store', 'متجري', 'shop'], ['team', 'الفريق', 'users', 'team']]
  // a person's permissions hide a screen; a plan shows it locked. Those are different things.
  const tabs = ALL_TABS.filter(([k]) => may(k, who ? who.caps : ALL_CAPS))
  const isLocked = (k: Page) => { const t = ALL_TABS.find((x) => x[0] === k); return !!t?.[3] && !planAllows(plan, t[3]!) }
  // KENZ-FIX-40: on a store named after its owner the greeting read "مساء الخير يا farah · farah".
  // The store name is only added when it is a different word.
  const whoName = me?.name || auth.name
  const shopName = (store && store.name) || ''
  const greetName = shopName.trim() && shopName.trim().toLowerCase() !== whoName.trim().toLowerCase()
    ? `${whoName} · ${shopName}` : whoName
  return <div className={'app' + (navOpen ? ' nav-open' : '')} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
    <div className="mbar">
      <button className="mburger" aria-label="القائمة" aria-expanded={navOpen} onClick={() => setNavOpen(true)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
      </button>
      <b className="kz-brand"><Icon name="cart" size={18} /> Kenz</b>
      <button className={page === 'profile' ? 'avatar-btn on mbar-av' : 'avatar-btn mbar-av'} onClick={() => { setPage('profile'); setNavOpen(false) }} aria-label="الإعدادات"><Avatar me={me} name={me?.name || auth.name} /></button>
    </div>
    <div className="nav-bk" aria-hidden="true" onClick={() => setNavOpen(false)} />
    <aside>
      <div className="drawer-head"><b><Icon name="cart" size={18} /> Kenz</b><button className="xbtn" aria-label="إغلاق القائمة" onClick={() => setNavOpen(false)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button></div>
      <div className="logo"><Icon name="cart" size={20} /> Kenz</div>
      <BrandLine className="side-bl" />{/* KENZ-BRANDLINE */}
      <nav>{tabs.map(([k, l, ic, feat]) => {
        const locked = !!feat && !planAllows(plan, feat)
        return <button type="button" key={k} className={'nav' + (page === k ? ' on' : '') + (locked ? ' locked' : '')}
          onClick={() => { setPage(k); setNavOpen(false) }}
          aria-label={locked ? `${l} — متاح في ${planFor(feat!)}` : undefined}>
          <span><Icon name={ic} /></span><b className="kz-navlabel">{l}</b>{locked && <LockChip feature={feat!} bare />}
        </button>
      })}</nav>
      <button type="button" className="nav" onClick={() => { setNavOpen(false); setPeekStore(''); setPeek(true) }}><span><Icon name="bag" /></span>شوف السوق</button>
      <button type="button" className="nav out" onClick={onLogout}>خروج</button>
    </aside>
    <main>
      <Hairline />
      <div className="top"><div><h1>{page === 'profile' ? 'الإعدادات' : (tabs.find((t) => t[0] === page) ?? [page, 'المتجر'])[1]}</h1><div className="muted greet"><span className="wave"><Icon name="sun" size={16} /></span> {new Date().getHours() < 12 ? 'صباح الخير' : 'مساء الخير'} يا {greetName}</div></div><div className="kz-top-end"><HeaderTools /><button className={page === 'profile' ? 'avatar-btn on' : 'avatar-btn'} onClick={() => setPage('profile')} title="الإعدادات" aria-label="الإعدادات"><Avatar me={me} name={me?.name || auth.name} /></button></div></div>
      <div key={page} className="page"><Sus>
        {isLocked(page)
          ? <LockedPage feature={ALL_TABS.find((x) => x[0] === page)![3]!} onGo={goUpgrade} />
          : page === 'profile' ? (me ? <Profile me={me} onChange={setMe} onPlanChanged={loadWho} highlight={flash}
              onOpenPanel={who?.platform_owner ? () => setPage('platform') : undefined} /> : <p>بيحمل...</p>)
            : page === 'dashboard' ? <Dashboard go={setPage} plan={plan} onGo={goUpgrade} />
              : page === 'products' ? <Products />
                : page === 'orders' ? <Orders canCreate={!who || who.caps.includes('products')} />
                  : page === 'chats' ? <Chats />
                  : page === 'expenses' ? <Expenses />
                    : page === 'coupons' ? <Coupons />
                      : page === 'store' ? <StoreProfile store={store} onSaved={setStore} onDeleted={() => setStore(null)} preview={() => { setPeekStore(store.slug); setPeek(true) }} />
                      : page === 'team' ? <Team />
                        : page === 'platform' ? (who?.platform_owner ? <PlatformPage onExit={() => setPage('profile')} /> : <Dashboard go={setPage} plan={plan} onGo={goUpgrade} />)
                          : <Analytics />}
      </Sus></div>
    </main>
  </div>
}

function Dashboard({ go, plan, onGo }: { go: (p: Page) => void; plan: string; onGo: () => void }) {
  const [sum, setSum] = useState<SummaryT | null>(null)
  const [daily, setDaily] = useState<{ date: string; sales: number; expenses: number; profit: number }[]>([])
  const [allOrders, setAllOrders] = useState<OrderT[]>([])
  const orders = allOrders.slice(0, 4)
  const [detail, setDetail] = useState<'sales' | 'profit' | null>(null)
  const [low, setLow] = useState<Product[]>([])
  // KENZ-FIX-40: an empty store used to be told "المخزون كله تمام", which reads as if it had stock.
  // The count decides which of the two empty states is the true one.
  const [prodCount, setProdCount] = useState<number | null>(null)
  useEffect(() => {
    // KENZ-DASH-FRESH: these four are read fresh every time the dashboard opens. A cached copy is fine
    // for a screen you come back to unchanged, but not for the numbers: an order deleted a minute ago
    // must not still be counted in sales, orders or profit.
    api<SummaryT>('/summary', 'GET', undefined, true).then(setSum)
    api('/summary/daily?days=14', 'GET', undefined, true).then(setDaily)
    api<OrderT[]>('/orders', 'GET', undefined, true).then(setAllOrders)
    api<Product[]>('/inventory/low', 'GET', undefined, true).then(setLow)
    api<Product[]>('/products', 'GET', undefined, true).then((d) => setProdCount(d.length)).catch(() => setProdCount(null))
  }, [])
  if (!sum) return <div className="kz-boot" aria-busy="true" />
  const margin = sum.sales ? Math.round((sum.net_profit / sum.sales) * 100) : 0
  // the money half of this screen is the PRO plan; the orders half is on every plan
  const money = planAllows(plan, 'reports')
  const max = Math.max(1, ...daily.map((d) => d.sales))
  const pts = daily.map((d, i) => `${(i / Math.max(1, daily.length - 1)) * 300},${90 - (d.sales / max) * 80}`).join(' ')
  return <>
    {detail && <div className="modal" onClick={() => setDetail(null)}><div className="sheet dlg wide" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
      <button className="dlg-x" aria-label="إغلاق" onClick={() => setDetail(null)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
      <div className="dlg-scroll">
      {detail === 'sales' ? <>
        <h3>تفاصيل المبيعات</h3>
        <div className="muted">إجمالي {egp(sum.sales)} من {sum.orders} طلب (من غير الملغي)</div>
        <div className="dlist">{allOrders.filter((o) => o.status !== 'canceled').length === 0 && <p className="muted">مفيش مبيعات لسه.</p>}
          {allOrders.filter((o) => o.status !== 'canceled').map((o) => <div key={o.id} className="row line"><span>#{o.id} {o.customer_name}</span><span className="muted">{SOURCE[o.source] ?? o.source} · {fmtDate(o.created_at, false)}</span><b>{egp(o.total)}</b></div>)}</div>
        <button className="link" onClick={() => { setDetail(null); go('orders') }}>فتح صفحة الطلبات ←</button>
      </> : <>
        <h3>تفاصيل صافي الربح</h3>
        <div className="row line"><span>إجمالي المبيعات</span><b>{egp(sum.sales)}</b></div>
        <div className="row line"><span>− تكلفة البضاعة</span><b>{egp(sum.cost_of_goods)}</b></div>
        <div className="row line"><span>− المصاريف</span><b>{egp(sum.expenses)}</b></div>
        <div className="row line"><span><b>= صافي الربح</b></span><b className="pos">{egp(sum.net_profit)}</b></div>
        <div className="muted">هامش الربح {margin}%</div>
        {money ? <>
          <h4>الربح يوم بيوم (آخر 14 يوم)</h4>
          <div className="dlist">{daily.filter((d) => d.sales || d.expenses).map((d) => <div key={d.date} className="row line"><span>{d.date}</span><span className="muted">مبيعات {egp(d.sales)} · مصاريف {egp(d.expenses)}</span><b>{egp(d.profit)}</b></div>)}
            {!daily.some((d) => d.sales || d.expenses) && <p className="muted">مفيش حركة لسه.</p>}</div>
          <button className="link" onClick={() => { setDetail(null); go('analytics') }}>فتح صفحة التحليلات ←</button>
        </> : <>
          <div className="kz-basic-note"><Icon name="lock" size={14} /> <span>التفصيل يوم بيوم، هامش الربح، والتحليلات المتقدمة في <b>{planFor('reports')}</b>. الرقم اللي فوق متاح على كل الباقات.</span></div>
          <button className="primary" onClick={() => { setDetail(null); onGo() }}>افتح التقارير مع {planFor('reports')}</button>
        </>}
      </>}
      </div>
      <div className="dlg-foot"><button type="button" onClick={() => setDetail(null)}>إغلاق</button></div>
    </div></div>}
    <div className="kpis">
      <div className="kpi click" role="button" tabIndex={0} onClick={() => setDetail('sales')}><i className="ic blue"><Icon name="cart" size={22} /></i><div><b><Count to={sum.sales} suffix={' ' + curLabel()} /></b><span>إجمالي المبيعات</span></div></div>
      <div className="kpi click" role="button" tabIndex={0} onClick={() => go('orders')}><i className="ic purple"><Icon name="box" size={22} /></i><div><b><Count to={sum.orders} /></b><span>عدد الطلبات</span></div></div>
      {/* KENZ-PROFIT-BASIC: the number itself is on every plan now. What stays on PRO is the day by day
          breakdown, the margin card, the 14 day chart and Kenz Intelligence. */}
      <div className="kpi click" role="button" tabIndex={0} onClick={() => setDetail('profit')}><i className="ic green"><Icon name="trend" size={22} /></i><div><b><Count to={sum.net_profit} suffix={' ' + curLabel()} /></b><span>صافي الربح</span></div></div>
    </div>
    <div className="two kz-two">
      <WeeklyCard />
      <IntelligenceCard allowed={money} onUpgrade={onGo} />
    </div>
    {/* KENZ-SAVINGS: the advisor's card, on every plan - it is advice about her own numbers, not a report */}
    <SavingsCard allowed onUpgrade={onGo} />
    <div className="two">
      {money
        ? <div className="card click" onClick={() => go('analytics')}><h3>المبيعات آخر 14 يوم ←</h3>
          <svg viewBox="0 0 300 100" className="chart" preserveAspectRatio="none">{/* KENZ-CHART: grid, gradient fill, the line on top */}
            <g stroke="rgba(255,255,255,.07)" strokeWidth="1"><line x1="0" y1="25" x2="300" y2="25" /><line x1="0" y1="50" x2="300" y2="50" /><line x1="0" y1="75" x2="300" y2="75" /></g>
            <defs><linearGradient id="kzchart" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--c1)" stopOpacity="0.38" /><stop offset="100%" stopColor="var(--c1)" stopOpacity="0" /></linearGradient></defs>
            {daily.length > 0 && <polygon points={`0,100 ${pts} 300,100`} fill="url(#kzchart)" />}
            <polyline pathLength="1" className="draw" points={pts} fill="none" stroke="var(--c1)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div className="kz-legend"><span><i />المبيعات</span><span><i className="avg" />متوسط الأسبوع</span></div>
          {sum.orders === 0 && <p className="muted">لسه مفيش مبيعات. سجّل طلب من صفحة الطلبات.</p>}</div>
        : <div className="card click kz-lockedcard" role="button" tabIndex={0} onClick={onGo} aria-label="المبيعات آخر 14 يوم — متاح في PRO">
          <h3>المبيعات آخر 14 يوم ←</h3>
          <div className="kz-lc-ph"><Icon name="lock" size={15} /> متاح في {planFor('reports')}</div>
        </div>}
      {money
        ? <div className="card click" onClick={() => setDetail('profit')}><h3>هامش الربح ←</h3><div className={"big " + (margin < 0 ? 'neg' : 'pos')}><Count to={margin} suffix="%" /></div>
          <div className="muted">تكلفة {egp(sum.cost_of_goods)} · مصاريف {egp(sum.expenses)}</div></div>
        : <div className="card click kz-lockedcard" role="button" tabIndex={0} onClick={onGo} aria-label="هامش الربح — متاح في PRO">
          <h3>هامش الربح ←</h3>
          <div className="big kz-lc-dim">—</div>
          <div className="muted">متاح في {planFor('reports')}</div>
        </div>}
    </div>
    <div className="two">
      <div className="card click" onClick={() => go('orders')}><div className="card-head"><h3>آخر الطلبات</h3><button className="link" onClick={(e) => { e.stopPropagation(); go('orders') }}>عرض الكل ←</button></div>
        {orders.length === 0
          ? <Empty icon="list" title="لسه مفيش طلبات" text="أول طلب هيظهر هنا." />
          : <div className="tbl tbl-min"><div className="tbl-h"><span>الطلب</span><span>الإجمالي</span><span>الحالة</span></div>
            {orders.map((o) => <div key={o.id} className="tbl-r"><span>#{o.id} {o.customer_name}</span><span className="num">{egp(o.total)}</span><span><span className={'badge ' + o.status}>{STATUS[o.status]}</span></span></div>)}</div>}</div>
      <div className="card alert click" onClick={() => go('products')}><div className="card-head"><h3><Icon name="warn" size={16} /> تنبيه المخزون</h3><span className="link">عرض الكل ←</span></div>
        {low.length === 0
          ? (prodCount === 0
              ? <Empty icon="box" title="لسه مفيش منتجات" text="ضيف أول منتج في متجرك، وبعد كده الكارت ده هيقولك أي حاجة قربت تخلص."
                  action={<button className="primary" onClick={(e) => { e.stopPropagation(); go('products') }}>ضيف أول منتج</button>} />
              : <Empty icon="box" title="المخزون كله تمام" text="مفيش منتج قرب يخلص." />)
          : <div className="tbl tbl-min tbl-2"><div className="tbl-h"><span>المنتج</span><span>المتبقي</span></div>
            {low.map((p) => <div key={p.id} className="tbl-r"><span>{p.name}</span><span className="num low">{p.quantity}</span></div>)}</div>}</div>
    </div>
    {sum.top_products.length > 0 && (money
      ? <div className="card click" onClick={() => go('analytics')}><div className="card-head"><h3>الأكثر مبيعاً</h3><span className="link">التحليلات ←</span></div>
        <div className="tbl tbl-min tbl-2"><div className="tbl-h"><span>المنتج</span><span>اتباع</span></div>
          {sum.top_products.map((t) => <div key={t.name} className="tbl-r"><span>{t.name}</span><span className="num">{t.sold} قطعة</span></div>)}</div></div>
      : <div className="card click kz-lockedcard" role="button" tabIndex={0} onClick={onGo} aria-label="الأكثر مبيعاً — متاح في PRO">
        <h3>الأكثر مبيعاً ←</h3>
        <div className="kz-lc-lock"><Icon name="lock" size={14} /> متاح في {planFor('reports')}</div>
      </div>)}
  </>
}

// KENZ-ADDITIONS: what a store can show buyers to reach it on
const CONTACT_FIELDS: { k: string; label: string; ph: string }[] = [
  { k: 'whatsapp', label: 'واتساب', ph: '01xxxxxxxxx' },
  { k: 'instagram', label: 'إنستجرام', ph: 'اسم المستخدم بدون @' },
  { k: 'facebook', label: 'فيسبوك', ph: 'اسم الصفحة' },
  { k: 'telegram', label: 'تيليجرام', ph: 'اسم المستخدم' },
  { k: 'tiktok', label: 'تيك توك', ph: 'اسم المستخدم' },
]

function StoreProfile({ store, onSaved, preview, onDeleted }: { store: any; onSaved: (s: any) => void; preview: () => void; onDeleted: () => void }) {
  // KENZ-STORE-DELETE: the seller can remove her own store. It asks for the store's name typed exactly,
  // because everything on the store goes with it. The server keeps a copy first, so it can be put back.
  const [delOpen, setDelOpen] = useState(false)
  const [delWord, setDelWord] = useState('')
  const [delBusy, setDelBusy] = useState(false)
  const [delErr, setDelErr] = useState('')
  // the two languages of this card, written here so the screen never shows Arabic inside the English site
  const L = (ar: string, en: string) => (getLang() === 'en' ? en : ar)
  async function removeStore() {
    if (delBusy) return
    setDelBusy(true); setDelErr('')
    try {
      await api('/store', 'DELETE', { confirm: delWord })
      successCheck(t('تم مسح المتجر'))
      onDeleted()
    } catch (x) { setDelErr((x as Error).message) } finally { setDelBusy(false) }
  }
  const [f, setF] = useState({ name: store.name as string, description: (store.description ?? '') as string, logo_url: (store.logo_url ?? '') as string,
    payment_methods: (store.payment_methods ?? ['cod']) as string[], deposit_info: (store.deposit_info ?? '') as string, deposit_percent: (store.deposit_percent ?? 30) as number,
    // KENZ-SHIPPING: what delivery costs, and when it is free
    shipping_fee: Number(store.shipping_fee ?? 0), free_shipping_over: Number(store.free_shipping_over ?? 0),
    // KENZ-TRANSFER: where a buyer sends an InstaPay or Vodafone Cash transfer
    instapay: (store.instapay ?? '') as string, vodafone_cash: (store.vodafone_cash ?? '') as string })
  // KENZ-SHIPPING-ZONES: one price per governorate. An empty box means "this one costs the flat fee".
  const [zones, setZones] = useState<Record<string, string>>(() => {
    const m: Record<string, string> = {}
    for (const [k, v] of Object.entries((store.shipping_zones ?? {}) as Record<string, number>)) m[k] = String(v)
    return m
  })
  const [zonesOpen, setZonesOpen] = useState(false)
  const togglePay = (k: string) => setF((x) => ({ ...x, payment_methods: x.payment_methods.includes(k) ? x.payment_methods.filter((m) => m !== k) : [...x.payment_methods, k] }))
  // KENZ-ADDITIONS: the accounts buyers can reach her on, one box per platform, empty = hidden
  const [ct, setCt] = useState<Record<string, string>>(() => {
    const m: Record<string, string> = {}
    for (const c of ((store.contacts ?? []) as { p: string; v: string }[])) m[c.p] = c.v
    return m
  })
  const [msg, setMsg] = useState('')
  const pickLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    setF((x) => ({ ...x, logo_url: '' })); const data = await resizeImage(file); setF((x) => ({ ...x, logo_url: data }))
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); setMsg('')
    if (f.payment_methods.length === 0) { setMsg('اختر طريقة دفع واحدة على الأقل'); return }
    if (f.payment_methods.includes('instapay') && f.instapay.trim().length < 3) { setMsg('اكتب حساب إنستاباي اللي العميل يحوّل عليه'); return }
    if (f.payment_methods.includes('vodafone') && f.vodafone_cash.replace(/\D/g, '').length < 9) { setMsg('اكتب رقم فودافون كاش اللي العميل يحوّل عليه'); return }
    const zoneNums: Record<string, number> = {}
    for (const [k, v] of Object.entries(zones)) { const n = Number(v); if (v.trim() !== '' && n >= 0) zoneNums[k] = n }
    try { onSaved(await api('/store', 'PUT', { ...f, shipping_zones: zoneNums, contacts: Object.entries(ct).map(([p, v]) => ({ p, v: v.trim() })).filter((c) => c.v) })); setMsg('اتحفظ') } catch (x) { setMsg((x as Error).message) }
  }
  return <section>
    <div className="bar"><h3 className="bar-t">متجري</h3>
      <div className="acts"><button onClick={preview}>شوف المتجر زي ما العميل بيشوفه ←</button></div></div>
    <form onSubmit={save} className="store-2">
      <StoreLinkCard slug={store.slug} name={f.name || store.name} />
      <div className="card">
        <div className="card-head"><h4 className="card-t">بيانات المتجر</h4></div>
        <div className="imgpick">
          {f.logo_url ? <img className="logo-prev" src={f.logo_url} alt="" /> : <div className="logo-prev ph"><Icon name="shop" size={30} /></div>}
          <div className="imgpick-txt">
            <b>لوجو المتجر</b>
            <span className="muted">صورة مربعة بخلفية سادة بتطلع أحلى.</span>
            <div className="acts">
              <label className="btn">اختر صورة<input type="file" accept="image/*" hidden onChange={pickLogo} /></label>
              {f.logo_url && <button type="button" className="btn-sm" onClick={() => setF({ ...f, logo_url: '' })}>مسح اللوجو</button>}
            </div>
          </div>
        </div>
        <label htmlFor="kz-store-name">اسم المتجر<input id="kz-store-name" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        {/* KENZ-FIX-43: the store name is what buyers search for. Fancy Unicode letters look pretty and
            break that search, so the field says so and offers to put the plain letters back. */}
        {hasFancy(f.name) && <div className="kz-fancy">
          <b>{L('حروف مزخرفة في الاسم', 'Fancy letters in the name')}</b>
          <span>{L('الحروف المزخرفة بتكسر البحث ومش بتظهر على كل الأجهزة.', 'Fancy letters break search and do not show on every device.')}</span>
          <button type="button" className="btn-sm" onClick={() => setF({ ...f, name: toPlain(f.name) })}>{L('نظّف الاسم', 'Clean the name')}</button>
        </div>}
        <label htmlFor="kz-store-desc">وصف المتجر (بيظهر للمشترين)<textarea id="kz-store-desc" rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
        <div className="muted store-slug">رابط المتجر: <span dir="ltr">{`${location.origin}/store/${store.slug}`}</span></div>
      </div>
      <div className="card">
        <div className="card-head"><h4 className="card-t">طرق الدفع</h4></div>
        <div className="pay-tiles">
          {(['cod', 'deposit', 'instapay', 'vodafone'] as const).map((k) => <label key={k} className={'pay-tile' + (f.payment_methods.includes(k) ? ' on' : '')}>
            <input type="checkbox" checked={f.payment_methods.includes(k)} onChange={() => togglePay(k)} />{PAYM[k]}</label>)}
        </div>
        {f.payment_methods.includes('deposit') && <>
          <label htmlFor="kz-store-deposit">{t('بيانات استلام العربون (إنستاباي أو فودافون كاش)')}<input id="kz-store-deposit" value={f.deposit_info} onChange={(e) => setF({ ...f, deposit_info: e.target.value })} maxLength={300} /></label>
          <label htmlFor="kz-store-depositpct">{t('نسبة العربون %')}<input id="kz-store-depositpct" type="number" min={5} max={90} value={f.deposit_percent} onChange={(e) => setF({ ...f, deposit_percent: Number(e.target.value) })} dir="ltr" /></label>
        </>}
        {/* KENZ-TRANSFER: the buyer sends the money here, then uploads the receipt */}
        {f.payment_methods.includes('instapay') && <label htmlFor="kz-store-instapay">{t('حساب إنستاباي اللي العميل يحوّل عليه (الرقم أو الـ IPA)')}
          <input id="kz-store-instapay" value={f.instapay} onChange={(e) => setF({ ...f, instapay: e.target.value })} maxLength={120} dir="ltr" placeholder="01012345678" /></label>}
        {f.payment_methods.includes('vodafone') && <label htmlFor="kz-store-vodafone">{t('رقم فودافون كاش اللي العميل يحوّل عليه')}
          <input id="kz-store-vodafone" value={f.vodafone_cash} onChange={(e) => setF({ ...f, vodafone_cash: e.target.value })} maxLength={40} dir="ltr" placeholder="01012345678" /></label>}
        {(f.payment_methods.includes('instapay') || f.payment_methods.includes('vodafone')) && <div className="muted">{t('العميل بيشوف الرقم ده والمبلغ بالظبط في السلة، بيحوّل، وبيرفع صورة التحويل. الطلب بيفضل «مستني تأكيد المبلغ» لحد ما تأكدي انتي إن الفلوس وصلت.')}</div>}
        {f.payment_methods.length === 0 && <div className="err">{t('اختر طريقة دفع واحدة على الأقل')}</div>}
      </div>
      {/* KENZ-SHIPPING: the seller prices delivery here, and the buyer sees the same number in the cart */}
      <div className="card">
        <div className="card-head"><h4 className="card-t">{t('الشحن والتوصيل')}</h4></div>
        <p className="muted">{t('سعر الشحن بيظهر للعميل في السلة قبل ما يدفع، وبيتسجل على الطلب نفسه. الفلوس بتتحصّل من العميل عند الاستلام، مش من كنز.')}</p>
        <label>{t('سعر الشحن للطلب (ج)')}<input type="number" min={0} max={2000} step="0.5" dir="ltr" value={f.shipping_fee}
          onChange={(e) => setF({ ...f, shipping_fee: Number(e.target.value) })} /></label>
        <label>{t('شحن مجاني للطلبات فوق (ج) — سيبها 0 لو مش عايز')}
          <input type="number" min={0} step="10" dir="ltr" value={f.free_shipping_over}
            onChange={(e) => setF({ ...f, free_shipping_over: Number(e.target.value) })} /></label>
        <div className="muted">{t('العميل بيختار المحافظة ويكتب العنوان بالتفصيل في السلة، والاتنين بيتسجلوا على الطلب. والفلوس بتتحصل من العميل عند الاستلام، مش من كنز.')}</div>
        <button type="button" className="btn-sm kz-zones-toggle" onClick={() => setZonesOpen((v) => !v)}>
          {zonesOpen ? t('إخفاء أسعار المحافظات') : `${t('سعر لكل محافظة')} (${Object.keys(zones).filter((k) => zones[k].trim() !== '').length || t('كلهم بنفس السعر')})`}
        </button>
        {zonesOpen && <div className="kz-zones">
          <p className="muted">{t('حط سعر للمحافظات اللي بتختلف عندك، وسيب الباقي فاضي عشان ياخد سعر الشحن اللي فوق. الفاضي = السعر اللي فوق.')}</p>
          <div className="kz-zone-grid">
            {GOVERNORATES.map((g) => <label key={g} className={'kz-zone' + (zones[g]?.trim() ? ' on' : '')}>
              <span>{g}</span>
              <input type="number" min={0} max={2000} step="0.5" dir="ltr" placeholder={String(f.shipping_fee)}
                value={zones[g] ?? ''} onChange={(e) => setZones((z) => ({ ...z, [g]: e.target.value }))} />
            </label>)}
          </div>
        </div>}
      </div>
      <div className="card">
        <div className="card-head"><h4 className="card-t">{t('حسابات التواصل')}</h4></div>
        <p className="muted">{t('اللي تكتبه هنا بيظهر للمشتري في صفحة متجرك، ورقم الواتساب بيبان كزرار في صفحة المنتج. سيبه فاضي لو مش عايز تظهره.')}</p>
        <div className="kz-ct-list">
          {CONTACT_FIELDS.map((x) => <label key={x.k} className={'kz-ct' + ((ct[x.k] ?? '').trim() ? ' on' : '')}>
            <b>{x.label}</b>
            <input dir="ltr" placeholder={x.ph} value={ct[x.k] ?? ''} onChange={(e) => setCt((old) => ({ ...old, [x.k]: e.target.value }))} />
          </label>)}
        </div>
      </div>
      <div className="store-save">
        {msg && <div className={msg.startsWith('اتحفظ') ? 'ok' : 'err'}>{msg}</div>}
        <button className="primary">حفظ التغييرات</button>
      </div>
      <div className="card">
        <div className="card-head"><h4 className="card-t">{L('مسح المتجر', 'Delete the store')}</h4></div>
        <p className="muted">{L('مسح المتجر بيشيل معاه كل حاجة عليه: المنتجات، الطلبات، الكوبونات، والمصاريف. حسابك بيفضل زي ما هو، وتقدر تفتح متجر جديد بعدها.', 'Deleting the store removes everything on it: products, orders, coupons and expenses. Your account stays, and you can open a new store afterwards.')}</p>
        <button type="button" className="danger" onClick={() => { setDelWord(''); setDelErr(''); setDelOpen(true) }}>{L('مسح المتجر', 'Delete the store')}</button>
      </div>
    </form>
    {delOpen && <div className="modal" onClick={() => { if (!delBusy) setDelOpen(false) }}>
      <div className="sheet dlg kz-confirm" role="dialog" aria-modal="true" aria-label={L('مسح المتجر', 'Delete the store')} onClick={(e) => e.stopPropagation()}>
        <h3>{L('متأكدة من مسح المتجر؟', 'Delete the store for good?')}</h3>
        <p>{L('هيتشال كل حاجة على المتجر ده: المنتجات، الطلبات، الكوبونات، والمصاريف. مفيش رجوع من هنا.', 'Everything on this store goes with it: products, orders, coupons and expenses. There is no undo here.')}</p>
        <label>{L('اكتبي اسم المتجر عشان تتأكدي', 'Type the store name to confirm')}
          <input value={delWord} onChange={(e) => setDelWord(e.target.value)} placeholder={store.name} />
        </label>
        {delErr && <div className="err">{delErr}</div>}
        <div className="kz-cf-acts">
          <button type="button" className="kz-cf-no" disabled={delBusy} onClick={() => setDelOpen(false)}>{L('إلغاء', 'Cancel')}</button>
          <button type="button" className="kz-cf-yes" disabled={delBusy || delWord.trim() !== (store.name || '').trim()} onClick={removeStore}>
            {delBusy ? L('بيتمسح…', 'Deleting…') : L('امسح المتجر', 'Delete the store')}
          </button>
        </div>
      </div>
    </div>}
  </section>
}

/** What a seller sees once, right after signing up: choose the plan, pay if it costs something,
 *  then fill the store the way she wants buyers to see it: name, link, logo, description, how
 *  buyers pay her, and the accounts they can reach her on. */
function Onboarding({ onDone }: { onDone: (s: any) => void }) {
  const L = (ar: string, en: string) => (getLang() === 'en' ? en : ar)
  const [step, setStep] = useState<'plan' | 'store'>('plan')
  const [plan, setPlan] = useState<PlanId>('free')
  const [method, setMethod] = useState<string | null>(null)
  const [f, setF] = useState({ name: '', slug: '', description: '', logo_url: '', payment_methods: ['cod'] as string[], deposit_info: '', deposit_percent: 30, instapay: '', vodafone_cash: '' })
  const [ct, setCt] = useState<Record<string, string>>({})
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const togglePay = (k: string) => setF((x) => ({ ...x, payment_methods: x.payment_methods.includes(k) ? x.payment_methods.filter((m) => m !== k) : [...x.payment_methods, k] }))
  const pickLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    setF((x) => ({ ...x, logo_url: '' })); const data = await resizeImage(file); setF((x) => ({ ...x, logo_url: data }))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (f.payment_methods.length === 0) { setErr('اختر طريقة دفع واحدة على الأقل'); return }
    if (f.payment_methods.includes('deposit') && !f.deposit_info.trim()) { setErr('اكتب بيانات استلام العربون (رقم أو حساب)'); return }
    if (f.payment_methods.includes('instapay') && f.instapay.trim().length < 3) { setErr('اكتب حساب إنستاباي اللي العميل يحوّل عليه'); return }
    if (f.payment_methods.includes('vodafone') && f.vodafone_cash.replace(/\D/g, '').length < 9) { setErr('اكتب رقم فودافون كاش اللي العميل يحوّل عليه'); return }
    setBusy(true)
    try {
      await api('/store', 'POST', { name: f.name, slug: f.slug, description: f.description, logo_url: f.logo_url })
      // the rest of the store is saved the same way the settings page saves it: the store exists
      // either way, so a slip here never costs her the signup
      try {
        await api('/store', 'PUT', { name: f.name, description: f.description, logo_url: f.logo_url, payment_methods: f.payment_methods,
          deposit_info: f.deposit_info, deposit_percent: f.deposit_percent,
          instapay: f.instapay, vodafone_cash: f.vodafone_cash,
          contacts: Object.entries(ct).map(([p, v]) => ({ p, v: v.trim() })).filter((c) => c.v) })
      } catch { /* the store is made either way; the details can be fixed in the settings */ }
      if (plan !== 'free') {
        try { await api('/plan', 'POST', { plan, method }) }
        catch { /* the store is made either way; the plan can be set from the settings */ }
      }
      onDone(await api('/store'))
    } catch (x) { setErr((x as Error).message); setBusy(false) }
  }

  if (step === 'plan') return <div className="kz-flow">
    <div className="kz-steps"><span className="on">1 الباقة</span><span>2 بيانات المتجر</span></div>
    <PlanStep onDone={(p, m) => { setPlan(p); setMethod(m); setStep('store') }} />
  </div>

  return <div className="kz-flow">
    <div className="kz-steps"><span className="done">1 الباقة</span><span className="on">2 بيانات المتجر</span></div>
    <form onSubmit={submit} className="store-2">
      <div className="card">
        <h2>اعمل متجرك</h2>
        <p className="muted">باقة <b>{planName(plan)}</b>{PRICES[plan] ? ` · ${PRICES[plan]} ${curLabel()} في الشهر` : ' · مجاناً'}
          <button type="button" className="link kz-change" onClick={() => setStep('plan')}>تغيير الباقة</button></p>
        <div className="imgpick">
          {f.logo_url ? <img className="logo-prev" src={f.logo_url} alt="" /> : <div className="logo-prev ph"><Icon name="shop" size={30} /></div>}
          <div className="imgpick-txt">
            <b>لوجو المتجر</b>
            <span className="muted">صورة مربعة بخلفية سادة بتطلع أحلى.</span>
            <div className="acts">
              <label className="btn">اختر صورة<input type="file" accept="image/*" hidden onChange={pickLogo} /></label>
              {f.logo_url && <button type="button" className="btn-sm" onClick={() => setF({ ...f, logo_url: '' })}>مسح اللوجو</button>}
            </div>
          </div>
        </div>
        <label>اسم المتجر<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        {hasFancy(f.name) && <div className="kz-fancy">
          <b>{L('حروف مزخرفة في الاسم', 'Fancy letters in the name')}</b>
          <span>{L('الحروف المزخرفة بتكسر البحث ومش بتظهر على كل الأجهزة.', 'Fancy letters break search and do not show on every device.')}</span>
          <button type="button" className="btn-sm" onClick={() => setF({ ...f, name: toPlain(f.name) })}>{L('نظّف الاسم', 'Clean the name')}</button>
        </div>}
        <label>الرابط (حروف إنجليزي صغيرة وأرقام وشرطة)<input required dir="ltr" pattern="[a-z0-9\-]{2,}" value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value })} /></label>
        <label>وصف المتجر (بيظهر للمشترين)<textarea rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
      </div>
      <div className="card">
        <div className="card-head"><h4 className="card-t">طرق الدفع</h4></div>
        <div className="pay-tiles">
          {(['cod', 'deposit', 'instapay', 'vodafone'] as const).map((k) => <label key={k} className={'pay-tile' + (f.payment_methods.includes(k) ? ' on' : '')}>
            <input type="checkbox" checked={f.payment_methods.includes(k)} onChange={() => togglePay(k)} />{PAYM[k]}</label>)}
        </div>
        {f.payment_methods.includes('deposit') && <>
          <label>{t('بيانات استلام العربون (إنستاباي أو فودافون كاش)')}<input value={f.deposit_info} onChange={(e) => setF({ ...f, deposit_info: e.target.value })} maxLength={300} /></label>
          <label>{t('نسبة العربون %')}<input type="number" min={5} max={90} value={f.deposit_percent} onChange={(e) => setF({ ...f, deposit_percent: Number(e.target.value) })} dir="ltr" /></label>
        </>}
        {f.payment_methods.includes('instapay') && <label>{t('حساب إنستاباي اللي العميل يحوّل عليه')}
          <input value={f.instapay} onChange={(e) => setF({ ...f, instapay: e.target.value })} maxLength={120} dir="ltr" placeholder="01012345678" /></label>}
        {f.payment_methods.includes('vodafone') && <label>{t('رقم فودافون كاش اللي العميل يحوّل عليه')}
          <input value={f.vodafone_cash} onChange={(e) => setF({ ...f, vodafone_cash: e.target.value })} maxLength={40} dir="ltr" placeholder="01012345678" /></label>}
        {f.payment_methods.length === 0 && <div className="err">{t('اختر طريقة دفع واحدة على الأقل')}</div>}
      </div>
      <div className="card">
        <div className="card-head"><h4 className="card-t">{t('حسابات التواصل')}</h4></div>
        <p className="muted">{t('اللي تكتبه هنا بيظهر للمشتري في صفحة متجرك، ورقم الواتساب بيبان كزرار في صفحة المنتج. سيبه فاضي لو مش عايز تظهره.')}</p>
        <div className="kz-ct-list">
          {CONTACT_FIELDS.map((x) => <label key={x.k} className={'kz-ct' + ((ct[x.k] ?? '').trim() ? ' on' : '')}>
            <b>{x.label}</b>
            <input dir="ltr" placeholder={x.ph} value={ct[x.k] ?? ''} onChange={(e) => setCt((old) => ({ ...old, [x.k]: e.target.value }))} />
          </label>)}
        </div>
      </div>
      {err && <div className="err">{err}</div>}
      <div className="store-save"><button className="primary" disabled={busy}>{busy ? '...' : 'إنشاء المتجر'}</button></div>
    </form>
  </div>
}

const SIZE_CHOICES = ['XS', 'S', 'M', 'L', 'XL', 'XXL']
const empty = { name: '', category: '', price: '', cost: '', quantity: '', min_quantity: '', image_url: '', description: '', sizes: [] as string[], colors: [] as ColorT[] }

// KENZ-STOCK-ALERTS: what is not moving (with the money paid for it) and what is about to run out,
// from the store's own orders - see advisor.dead_stock / advisor.restock on the server
type DeadT = { days: number; count: number; money: number; note: { ar: string; en: string }
  items: { product_id: number; name: string; quantity: number; money: number; last_sold_days: number | null }[] }
type RestockT = { days: number; count: number; note: { ar: string; en: string }
  items: { product_id: number; name: string; quantity: number; min_quantity: number; sold: number; per_day: number; days_left: number | null; suggested_qty: number; out: boolean }[] }
type PriceT = { suggested: number; target_margin: number; suggested_margin_pct: number; market_median: number; market_n: number; market_same_category: boolean; margin_pct: number }

function Products() {
  const [items, setItems] = useState<Product[]>([])
  const [form, setForm] = useState<typeof empty & { id?: number }>(empty)
  const [open, setOpen] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)   // KENZ-FIX-10: saving shows it is working
  const lang = getLang()
  const L = (ar: string, en: string) => (lang === 'en' ? en : ar)
  // KENZ-STOCK-ALERTS
  const [dead, setDead] = useState<DeadT | null>(null)
  const [restock, setRestock] = useState<RestockT | null>(null)
  const [stockOpen, setStockOpen] = useState<'' | 'dead' | 'restock'>('')
  const [deadDays, setDeadDays] = useState(60)   // 30 or 60: how long a product has sat without selling
  // KENZ-PRICING: the suggestion beside the price box
  const [pr, setPr] = useState<PriceT | null>(null)
  const [costFrom, setCostFrom] = useState('')
  const load = () => api<Product[]>('/products').then(setItems)
  useEffect(() => { load() }, [])
  const loadStock = () => {
    api<DeadT>(`/inventory/dead?days=${deadDays}`).then(setDead).catch(() => setDead(null))
    api<RestockT>('/inventory/restock?days=30').then(setRestock).catch(() => setRestock(null))
  }
  useEffect(() => { loadStock() }, [items.length, deadDays])
  useEffect(() => {
    const cost = Number(form.cost || 0)
    if (!open || !(cost > 0)) { setPr(null); return }
    const t = setTimeout(() => {
      api<PriceT>(`/pricing/suggest?cost=${cost}&price=${Number(form.price || 0)}&category=${encodeURIComponent(form.category || '')}`)
        .then(setPr).catch(() => setPr(null))
    }, 350)
    return () => clearTimeout(t)
  }, [open, form.cost, form.price, form.category])
  // KENZ-COST: the one number she types is the cost, and the cost of the last purchase of the same
  // product comes with the name - she types "بلوزة ساتان" and the cost she paid last time is filled in.
  useEffect(() => {
    if (form.id || !open || form.cost !== '' || !form.name.trim()) return
    const name = form.name.trim().toLowerCase()
    const same = items.find((p) => p.name.trim().toLowerCase() === name)
    if (same) { setForm((fm) => ({ ...fm, cost: String(same.cost), category: fm.category || same.category })); setCostFrom(same.name) }
  }, [form.name, open])
  const num = (v: string) => (v === '' ? 0 : Number(v))
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (busy) return
    const body = { name: form.name, category: form.category, price: num(form.price), cost: num(form.cost), quantity: num(form.quantity), min_quantity: num(form.min_quantity), image_url: form.image_url.trim(), colors: form.colors.filter((c) => c.name.trim()), description: form.description.trim(), sizes: form.sizes }
    setBusy(true)
    try {
      if (form.id) await api(`/products/${form.id}`, 'PUT', body); else await api('/products', 'POST', body)
      setForm(empty); setOpen(false); setCostFrom(''); load(); loadStock()
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  function edit(p: Product) {
    setForm({ id: p.id, name: p.name, category: p.category, price: String(p.price), cost: String(p.cost), quantity: String(p.quantity), min_quantity: String(p.min_quantity), image_url: p.image_url, description: p.description ?? '', sizes: p.sizes ?? [], colors: p.colors ?? [] })
    setOpen(true)
  }
  // KENZ-FIX-10: the row answers the press at once and the server confirms a moment later, so a press
  // never looks dead and never needs a second one. A real error puts the row back from the server.
  function bumped(p: Product, change: number): Product {
    const quantity = Math.max(0, p.quantity + change)
    return { ...p, quantity, low_stock: quantity <= p.min_quantity }
  }
  async function del(p: Product) {
    if (!confirm(t(`تمسح "${p.name}"؟`))) return
    const before = items
    setErr('')
    setItems((list) => list.filter((x) => x.id !== p.id))
    try { await api(`/products/${p.id}`, 'DELETE') } catch (x) { setErr((x as Error).message); setItems(before) }
  }
  async function stock(p: Product, change: number) {
    setErr('')
    setItems((list) => list.map((x) => (x.id === p.id ? bumped(x, change) : x)))
    try {
      const fresh = await api<Product>(`/products/${p.id}/stock`, 'POST', { change, reason: 'manual' })
      if (fresh && typeof fresh.quantity === 'number') setItems((list) => list.map((x) => (x.id === p.id ? { ...x, ...fresh } : x)))
    } catch (x) { setErr((x as Error).message); load() }
  }
  const lowCount = items.filter((p) => p.low_stock).length
  const f = (k: Exclude<keyof typeof empty, 'colors'>) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value })
  const pickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    const data = await resizeImage(file); setForm((fm) => ({ ...fm, image_url: data }))
  }
  // KENZ-SCAN: fill the form from a product page or from a photo. Both only fill it - she still presses save.
  const [scanOpen, setScanOpen] = useState(false)
  const [scanUrl, setScanUrl] = useState('')
  const [scanBusy, setScanBusy] = useState(false)
  const [scanMsg, setScanMsg] = useState('')
  function fillFrom(d: { name?: string; price?: number | null; category?: string; image_url?: string }) {
    setForm((fm) => ({ ...fm, name: d.name || fm.name, category: d.category || fm.category,
      price: d.price ? String(d.price) : fm.price, image_url: d.image_url || fm.image_url }))
    setOpen(true)
  }
  async function scanLink() {
    const url = scanUrl.trim(); setScanMsg('')
    if (!url) return
    setScanBusy(true)
    try {
      const d = await api<{ name: string; price: number | null; category: string; image_url: string; found: { price: boolean; image: boolean } }>('/products/scan-link', 'POST', { url })
      fillFrom(d); setScanUrl('')
      setScanMsg(d.found.price ? 'جبت الاسم والسعر والصورة - راجعهم واحفظ' : 'جبت الاسم والصورة، والسعر مش مكتوب في الصفحة - اكتبه')
    } catch (x) { setScanMsg((x as Error).message) } finally { setScanBusy(false) }
  }
  async function scanPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; e.target.value = ''
    if (!file) return
    setScanMsg(''); setScanBusy(true)
    try {
      const data = await resizeImage(file, 900, 0.8)
      const d = await api<{ name: string; price: number | null; category: string; image_url: string }>('/products/scan-image', 'POST', { image: data })
      fillFrom(d); setScanMsg(d.price ? 'دي قراءة للصورة - راجع الاسم والسعر قبل الحفظ' : 'جبت الاسم والصورة، والسعر مش واضح - اكتبه')
    } catch (x) { setScanMsg((x as Error).message) } finally { setScanBusy(false) }
  }
  const setColor = (i: number, patch: Partial<ColorT>) => setForm((fm) => ({ ...fm, colors: fm.colors.map((c, k) => (k === i ? { ...c, ...patch } : c)) }))
  // KENZ-FIX-48: the colour is picked from the palette, never typed. The name that gets saved is the
  // palette's own word (two words joined with «و» for a two-tone piece), and the shades live in the
  // same hex field they always did - two of them, separated by "|", for a two-tone piece.
  const palHex = (k: string) => PALETTE.find((c) => c.key === k)?.hex || '#999999'
  const palName = (k1: string, k2: string) => {
    const ar = (k: string) => PALETTE.find((c) => c.key === k)?.ar || ''
    return [ar(k1), ar(k2)].filter(Boolean).join(' و ')
  }
  const setColorSlot = (i: number, slot: 0 | 1, key: string) => setForm((fm) => ({
    ...fm,
    colors: fm.colors.map((c, k) => {
      if (k !== i) return c
      const keys = colorKeys(c.name)
      const shades = colorShades(c.hex)
      const k1 = slot === 0 ? key : (keys[0] || '')
      const k2 = slot === 1 ? key : (keys[1] || '')
      const h1 = slot === 0 ? palHex(key) : (shades[0] || '#999999')
      const h2 = slot === 1 ? palHex(key) : (shades[1] || '')
      const name = palName(k1, k2)
      return { ...c, name: name || c.name, hex: k2 ? `${h1}|${h2 || '#f8fafc'}` : h1 }
    }),
  }))
  const setColorShade = (i: number, slot: 0 | 1, hex: string) => setForm((fm) => ({
    ...fm,
    colors: fm.colors.map((c, k) => {
      if (k !== i) return c
      const sh = colorShades(c.hex)
      if (slot === 0) return { ...c, hex: sh.length > 1 ? `${hex}|${sh[1]}` : hex }
      return { ...c, hex: `${sh[0] || '#999999'}|${hex}` }
    }),
  }))
  const dropSecond = (i: number) => setForm((fm) => ({
    ...fm,
    colors: fm.colors.map((c, k) => {
      if (k !== i) return c
      const keys = colorKeys(c.name)
      return { ...c, name: palName(keys[0] || '', ''), hex: colorShades(c.hex)[0] || '#999999' }
    }),
  }))
  const pickColorImage = async (i: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    setColor(i, { image_url: await resizeImage(file) })
  }
  return <section>
    <div className="bar"><h3 className="bar-t">المنتجات <span className="cnt">{items.length}</span></h3>
      <div className="acts">
        <button className="btn-sm" onClick={() => setScanOpen((v) => !v)}>{scanOpen ? t('إلغاء الاستيراد') : t('استورد من لينك أو صورة')}</button>
        <button className="primary" onClick={() => { setForm(empty); setOpen(!open) }}>{open ? 'إلغاء' : '+ منتج جديد'}</button>
      </div></div>
    {scanOpen && <div className="card kz-scan">
      <div className="kz-scan-head"><b>املأ المنتج من غير ما تكتبه</b><span className="muted">اللي هيتقرا بيتحط في الفورم، ومفيش حاجة بتتحفظ غير لما تدوس إضافة.</span></div>
      <div className="kz-scan-row">
        <input dir="ltr" placeholder="https://..." value={scanUrl} onChange={(e) => setScanUrl(e.target.value)} />
        <button type="button" className="btn-sm" disabled={scanBusy || !scanUrl.trim()} onClick={scanLink}>{scanBusy ? '...' : 'اقرا اللينك'}</button>
        <label className="btn-sm kz-scan-photo">
          <input type="file" accept="image/*" hidden onChange={scanPhoto} disabled={scanBusy} />
          أو صوّر المنتج
        </label>
      </div>
      {scanMsg && <div className="muted kz-scan-msg">{scanMsg}</div>}
    </div>}
    {open && <form onSubmit={save} className="card">
      <label>الاسم<input required value={form.name} onChange={f('name')} /></label>
      {/* KENZ-FIX-50: what the product is, in the seller's own words, and the sizes it comes in. The
          sizes are a fixed row of chips so a buyer never reads «L» on one card and «large» on another. */}
      <label>الوصف (اختياري)<textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="مثلاً: قماش قطن، مقاسه واسع، ومريح في اللبس" /></label>
      <div className="kz-sizes">
        <b>المقاسات (اختياري)</b>
        <div className="kz-size-row">
          {SIZE_CHOICES.map((sz) => <button type="button" key={sz} className={'kz-size' + (form.sizes.includes(sz) ? ' on' : '')}
            aria-pressed={form.sizes.includes(sz)}
            onClick={() => setForm({ ...form, sizes: form.sizes.includes(sz) ? form.sizes.filter((x) => x !== sz) : [...form.sizes, sz] })}>{sz}</button>)}
        </div>
      </div>
      {/* KENZ-FIX-48: the category is picked from the same list the market groups by, so a typo cannot
          create a second chip and nothing lands in «أخرى» just because it was written differently. */}
      <label>التصنيف<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
        <option value="">بدون تصنيف</option>
        {CAT_NAMES.map((c) => <option key={c} value={c}>{c}</option>)}
        {form.category && !CAT_NAMES.includes(form.category) ? <option value={form.category}>{form.category}</option> : null}
      </select></label>
      <div className="imgpick">
        {form.image_url ? <img className="mini" src={imgSrc(form.image_url)} alt="" /> : <div className="mini ph"><Icon name="camera" size={20} /></div>}
        <label className="btn">اختر صورة من جهازك<input type="file" accept="image/*" hidden onChange={pickImage} /></label>
        {form.image_url && <button type="button" onClick={() => setForm({ ...form, image_url: '' })}>مسح الصورة</button>}
      </div>
      <div className="colors">
        <div className="row"><b>الألوان (اختياري)</b><button type="button" onClick={() => setForm({ ...form, colors: [...form.colors, { name: '', hex: PALETTE[form.colors.length % PALETTE.length].hex, image_url: '' }] })}>+ لون جديد</button></div>
        {form.colors.length === 0 && <div className="muted">لو المنتج بأكتر من لون، ضيف كل لون بصورته، والمشتري يختار اللون ويشوف صورته.</div>}
        {form.colors.map((c, i) => {
          const keys = colorKeys(c.name)
          const shades = colorShades(c.hex)
          const two = keys.length > 1 || shades.length > 1
          return <div key={i} className="crow kz-crow">
            <span className="kz-cdot" style={colorDotStyle(c.hex)} aria-hidden="true" />
            <select value={keys[0] || ''} onChange={(e) => setColorSlot(i, 0, e.target.value)} aria-label="اللون">
              <option value="">اختر اللون</option>
              {PALETTE.map((p) => <option key={p.key} value={p.key}>{p.ar}</option>)}
            </select>
            {two
              ? <select value={keys[1] || ''} onChange={(e) => setColorSlot(i, 1, e.target.value)} aria-label="اللون التاني">
                  <option value="">اللون التاني</option>
                  {PALETTE.map((p) => <option key={p.key} value={p.key}>{p.ar}</option>)}
                </select>
              : <button type="button" className="kz-two" onClick={() => setColorSlot(i, 1, 'white')}>+ لونين</button>}
            {two
              ? <button type="button" className="kz-two on" onClick={() => dropSecond(i)}>لون واحد</button>
              : null}
            <input type="color" value={shades[0] || '#999999'} onChange={(e) => setColorShade(i, 0, e.target.value)} aria-label="درجة اللون" />
            {two ? <input type="color" value={shades[1] || '#f8fafc'} onChange={(e) => setColorShade(i, 1, e.target.value)} aria-label="درجة اللون التاني" /> : null}
            {c.image_url ? <img className="mini" src={imgSrc(c.image_url)} alt="" /> : <div className="mini ph"><Icon name="camera" size={20} /></div>}
            <label className="btn">صورة اللون<input type="file" accept="image/*" hidden onChange={(e) => pickColorImage(i, e)} /></label>
            <button type="button" className="danger" onClick={() => setForm({ ...form, colors: form.colors.filter((_, k) => k !== i) })}>مسح</button>
          </div>
        })}
      </div>
      <div className="grid">
        <label>سعر البيع<input required type="number" min="0" step="0.01" value={form.price} onChange={f('price')} /></label>
        <label>التكلفة<input type="number" min="0" step="0.01" value={form.cost} onChange={f('cost')} /></label>
        <label>الكمية<input type="number" min="0" value={form.quantity} onChange={f('quantity')} /></label>
        <label>حد التنبيه<input type="number" min="0" value={form.min_quantity} onChange={f('min_quantity')} /></label>
      </div>
      {costFrom && <div className="muted kz-cost-from">{L('التكلفة دي من آخر شراء لـ', 'That cost is from your last purchase of')} «{costFrom}»</div>}
      {/* KENZ-PRICING: the price to aim at, from the cost and what the market charges for the same thing */}
      {pr && pr.suggested > 0 && <div className="kz-price-hint">
        <div>
          <b>{L('السعر المقترح', 'Suggested price')}: {egp(pr.suggested)}</b>
          <span>{L(`هامش ${pr.target_margin}% على التكلفة`, `${pr.target_margin}% margin on the cost`)}
            {pr.market_n > 0 ? ` · ${L('متوسط السوق', 'market median')}: ${egp(pr.market_median)} (${pr.market_n} ${L('منتج', 'items')})` : ''}</span>
        </div>
        {Math.abs(pr.suggested - Number(form.price || 0)) >= 1 && <button type="button" className="btn-sm" onClick={() => setForm({ ...form, price: String(pr.suggested) })}>{L('استخدمه', 'Use it')}</button>}
      </div>}
      {err && <div className="err">{err}</div>}
      <button className="primary" disabled={busy}>{busy ? '...' : form.id ? 'حفظ التعديل' : 'إضافة'}</button>
    </form>}
    {lowCount > 0 && <div className="notice"><span className="notice-i"><Icon name="warn" size={16} /></span><b>{lowCount} منتج كميته قليلة</b><span className="muted">المخزون قرب يخلص، من الأفضل تزوّد الكمية</span></div>}
    {restock && restock.count > 0 && <div className="notice kz-alert" role="button" tabIndex={0} onClick={() => setStockOpen('restock')}>
      <span className="notice-i"><Icon name="box" size={16} /></span>
      <b>{restock.count} {L('منتج هيخلص قريب', 'product(s) running out')}</b>
      <span className="muted">{L('حسب سرعة البيع في آخر', 'From how fast they sell over the last')} {restock.days} {L('يوم', 'days')}</span>
      <span className="link">{L('شوف', 'See')} ←</span>
    </div>}
    {dead && dead.count > 0 && <div className="notice kz-alert" role="button" tabIndex={0} onClick={() => setStockOpen('dead')}>
      <span className="notice-i"><Icon name="warn" size={16} /></span>
      <b>{dead.count} {L('منتج ماباعش من', 'product(s) unsold for')} {dead.days} {L('يوم', 'days')}</b>
      <span className="muted">{L('وفيهم', 'with')} {egp(dead.money)} {L('مدفوعين في المخزون', 'paid into stock')}</span>
      <span className="link">{L('شوف', 'See')} ←</span>
    </div>}
    {items.length === 0
      ? <Empty icon="box" title="لسه مفيش منتجات" text="أول منتج بتضيفه هو اللي هيظهر في السوق لعملائك، ومعه الكمية والسعر."
          action={<button className="primary" onClick={() => { setForm(empty); setOpen(true) }}>+ ضيف أول منتج</button>} />
      : <div className="tbl tbl-prod">
        <div className="tbl-h"><span>{t('المنتج')}</span><span>{t('سعر البيع')}</span><span>{t('التكلفة')}</span><span>{t('المخزون')}</span><span>{t('إجراءات')}</span></div>
        {items.map((p) => {
          const src = p.image_url || p.colors?.[0]?.image_url || ''
          return <div key={p.id} className="tbl-r">
            <div className="cell-name">
              {src ? <img className="mini" src={imgSrc(src)} alt="" loading="lazy" decoding="async" /> : <div className="mini ph"><Icon name="camera" size={18} /></div>}
              <div className="cell-txt"><b>{p.name}</b><span>{p.category ? catAr(p.category) : 'بدون تصنيف'}{p.colors?.length ? ` · ${p.colors.length} ألوان` : ''}</span></div>
            </div>
            <span className="num"><i className="lbl">سعر البيع</i>{egp(p.price)}</span>
            <span className="num muted"><i className="lbl">التكلفة</i>{egp(p.cost)}</span>
            <span className="cell-stock"><i className="lbl">المخزون</i>{p.quantity}{p.quantity <= 0
              ? <i className="chip-out">{t('خلص')}</i>
              : p.low_stock && <i className="chip-low">{t('قربت تخلص')}</i>}</span>
            <div className="acts">
              <button className="btn-sm" onClick={() => stock(p, 1)}>+1</button>
              <button className="btn-sm" onClick={() => stock(p, -1)}>-1</button>
              <button className="btn-sm" onClick={() => edit(p)}>تعديل</button>
              <button className="btn-sm danger" onClick={() => del(p)}>مسح</button>
            </div>
          </div>
        })}
      </div>}
    {stockOpen === 'dead' && dead && <div className="modal" onClick={() => setStockOpen('')}>
      <div className="sheet dlg wide" role="dialog" aria-modal="true" aria-label={L('بضاعة واقفة', 'Unsold stock')} onClick={(e) => e.stopPropagation()}>
        <button className="dlg-x" aria-label={L('إغلاق', 'Close')} onClick={() => setStockOpen('')}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        <div className="dlg-scroll">
          <h3>{L(`ماباعش من ${dead.days} يوم`, `Nothing sold in ${dead.days} days`)}</h3>
          <div className="kz-days-pick" role="group" aria-label={L('المدة', 'Window')}>
            {[30, 60].map((n) => <button key={n} type="button" className={'btn-sm' + (deadDays === n ? ' on' : '')} onClick={() => setDeadDays(n)}>{n} {L('يوم', 'days')}</button>)}
          </div>
          <p className="muted">{dead.note[lang]}</p>
          <div className="kz-alert-sum"><b>{egp(dead.money)}</b><span>{L('مدفوعين في المخزون', 'paid into this stock')}</span></div>
          <div className="kz-alert-list">
            {dead.items.map((x) => <div key={x.product_id} className="kz-alert-row">
              <b>{x.name}</b>
              <span>{x.quantity} {L('قطعة', 'pcs')} · {egp(x.money)}</span>
              <span className="muted">{x.last_sold_days === null ? L('ماباعش ولا مرة', 'never sold') : L(`آخر بيعة من ${x.last_sold_days} يوم`, `last sold ${x.last_sold_days} days ago`)}</span>
            </div>)}
          </div>
        </div>
        <div className="dlg-foot"><button type="button" onClick={() => setStockOpen('')}>{L('إغلاق', 'Close')}</button></div>
      </div>
    </div>}
    {stockOpen === 'restock' && restock && <div className="modal" onClick={() => setStockOpen('')}>
      <div className="sheet dlg wide" role="dialog" aria-modal="true" aria-label={L('هيخلص قريب', 'Running out')} onClick={(e) => e.stopPropagation()}>
        <button className="dlg-x" aria-label={L('إغلاق', 'Close')} onClick={() => setStockOpen('')}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        <div className="dlg-scroll">
          <h3>{L('هيخلص قريب', 'Running out soon')}</h3>
          <p className="muted">{restock.note[lang]}</p>
          <div className="kz-alert-list">
            {restock.items.map((x) => <div key={x.product_id} className="kz-alert-row">
              <b>{x.name}</b>
              <span>{x.quantity <= 0 ? L('خلص', 'out') : `${x.quantity} ${L('قطعة', 'pcs')}`}
                {x.days_left !== null && x.days_left <= 14 ? ` · ${L('يكفي', 'about')} ${x.days_left} ${L('يوم', 'days')}`
                  : x.quantity <= x.min_quantity ? ` · ${L('المخزون عند حد التنبيه', 'at your low-stock level')}` : ''}</span>
              <span className="muted">{L(`بيتباع ${x.per_day} في اليوم · اطلب ${x.suggested_qty}`, `sells ${x.per_day}/day · order ${x.suggested_qty}`)}</span>
            </div>)}
          </div>
        </div>
        <div className="dlg-foot"><button type="button" onClick={() => setStockOpen('')}>{L('إغلاق', 'Close')}</button></div>
      </div>
    </div>}
  </section>
}


function Orders({ canCreate = true }: { canCreate?: boolean }) {
  const [orders, setOrders] = useState<OrderT[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [filter, setFilter] = useState('')
  const [open, setOpen] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)   // KENZ-FIX-10: registering an order shows it is working
  const [zoom, setZoom] = useState('')      // KENZ-PROOF: the transfer receipt opened full size
  const [detail, setDetail] = useState<OrderT | null>(null)  // KENZ-ORDER-VIEW: the order opened as a window
  const [del, setDel] = useState<OrderT | null>(null)  // KENZ-DELETE: the order waiting for a yes
  const [delBusy, setDelBusy] = useState(false)        // KENZ-DELETE-FEEDBACK: one delete at a time, and it says so
  const [f, setF] = useState({ customer_name: '', customer_phone: '', address: '', source: 'instagram', product_id: '', quantity: '1' })
  // KENZ-FIX-40: the 5% commission and its settlement belong to Kenz alone, on the owner's own page
  // (/platform). The seller's Orders page used to carry two cards of it - her own numbers, her own
  // settlement days - against the decision that the seller never sees the commission. They are gone
  // from here, and nothing is read for them any more.
  const load = () => api<OrderT[]>('/orders' + (filter ? `?status=${filter}` : '')).then(setOrders)
  // KENZ-BULK-CONFIRM: how many transfers are waiting today, and how much money they are
  const [tr, setTr] = useState<{ count: number; total: number }>({ count: 0, total: 0 })
  const [trBusy, setTrBusy] = useState(false)
  const loadTr = () => api<{ count: number; total: number }>('/orders/transfers/today').then(setTr).catch(() => setTr({ count: 0, total: 0 }))
  useEffect(() => { load(); loadTr() }, [filter])
  async function confirmToday() {
    if (trBusy || tr.count === 0) return
    const ask = t(`هتأكد استلام المبلغ في ${tr.count} طلب، بإجمالي ${egp(tr.total)}. متأكدة إن الفلوس وصلت كلها؟`)
    if (!confirm(ask)) return
    setTrBusy(true)
    try {
      const r = await api<{ confirmed: number; total: number }>('/orders/transfers/today/confirm', 'POST')
      successCheck(t(`تم تأكيد ${r.confirmed} طلب`))
      load(); loadTr()
    } catch (x) { setErr((x as Error).message) } finally { setTrBusy(false) }
  }
  useEffect(() => { api<Product[]>('/products').then(setProducts) }, [])
  const pname = (id: number) => products.find((p) => p.id === id)?.name ?? `منتج ${id}`
  // KENZ-ITEM-NAME: the order carries the name it was placed with. A product that was deleted is only
  // marked inactive, so its name is still there - and an old order reads as its own product instead of
  // "منتج 19". The old fallback stays for orders placed before this build.
  const iname = (i: { product_id: number; name?: string }) => (i.name || '').trim() || pname(i.product_id)
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (busy) return
    setBusy(true)
    try {
      await api('/orders/manual', 'POST', { customer_name: f.customer_name, customer_phone: f.customer_phone, address: f.address, source: f.source, items: [{ product_id: Number(f.product_id), quantity: Number(f.quantity) }] })
      setOpen(false); setF({ ...f, customer_name: '', customer_phone: '', address: '', quantity: '1' }); successCheck(t('تم تسجيل الطلب')); load()
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  async function setPay(o: OrderT, status: string) {
    try { await api(`/orders/${o.id}/payment`, 'PATCH', { status }); load() } catch (x) { setErr((x as Error).message) }
  }
  // the same actions the row used to show as buttons, in the order they were in
  function orderActions(o: OrderT) {
    const out: { k: string; label: string; danger?: boolean; run: () => void }[] = []
    if (o.status !== 'canceled' && o.payment_status !== 'paid') {
      if (o.payment_method === 'deposit' && o.payment_status === 'deposit_pending') out.push({ k: 'dep', label: t('وصل العربون'), run: () => setPay(o, 'deposit_received') })
      // KENZ-TRANSFER: the money is only counted when she has seen the transfer and says it arrived
      if ((o.payment_method === 'instapay' || o.payment_method === 'vodafone') && o.payment_status === 'transfer_pending')
        out.push({ k: 'tr', label: t('استلمت المبلغ'), run: () => setPay(o, 'paid') })
      out.push({ k: 'paid', label: t('اتدفع'), run: () => setPay(o, 'paid') })
    }
    if (o.status === 'new') out.push({ k: 'ship', label: t('اتشحن'), run: () => setStatus(o, 'shipped') })
    if (o.status !== 'canceled' && o.status !== 'delivered') {
      out.push({ k: 'del', label: t('اتسلم'), run: () => setStatus(o, 'delivered') })
      out.push({ k: 'can', label: t('إلغاء'), danger: true, run: () => setStatus(o, 'canceled') })
    }
    return out
  }
  async function setStatus(o: OrderT, status: string) {
    if (status === 'canceled' && !confirm(t('تلغي الطلب؟ المخزون هيرجع.'))) return
    try { await api(`/orders/${o.id}/status`, 'PATCH', { status }); load() } catch (x) { setErr((x as Error).message) }
  }
  // KENZ-DELETE: the order is gone for good - the server drops the row, returns its items to stock,
  // and the table loses it without a reload.
  async function removeOrder(o: OrderT) {
    if (delBusy) return                       // a second tap does nothing while the first is working
    setDelBusy(true); setErr('')
    try {
      await api(`/orders/${o.id}`, 'DELETE')
      setDel(null); setDetail(null)
      setOrders((list) => list.filter((x) => x.id !== o.id))
      successCheck(t('تم مسح الطلب'))
      load()
    } catch {
      // whatever the server said, the one thing she needs to know is that it is still there
      setErr(getLang() === 'en' ? 'The order was not deleted. Please try again.' : 'الاوردر ماتمسحش. جرّب تاني.')
      setDel(null)
    } finally { setDelBusy(false) }
  }
  return <section>
    <div className="bar"><h3 className="bar-t">الطلبات <span className="cnt">{orders.length}</span></h3>
      <div className="acts">
        {tr.count > 0 && <button className="kz-bulk" disabled={trBusy} onClick={confirmToday}>
          {trBusy ? '...' : <>{t('تأكيد كل تحويلات النهاردة')} <span className="kz-bulk-n">{tr.count}</span> · <b>{egp(tr.total)}</b></>}
        </button>}
        {canCreate && <button className="primary" onClick={() => setOpen(!open)}>{open ? 'إلغاء' : '+ طلب من إنستجرام / واتساب'}</button>}
      </div>
    </div>
    <div className="xp-chips" style={{ marginBottom: 'var(--sp-3)' }}>{['', 'new', 'shipped', 'delivered', 'canceled'].map((s) => <button key={s} className={'xp-chip' + (filter === s ? ' on' : '')} onClick={() => setFilter(s)}>{s ? STATUS[s] : 'الكل'}</button>)}</div>
    {open && <form onSubmit={submit} className="card">
      <label>اسم العميل<input required value={f.customer_name} onChange={(e) => setF({ ...f, customer_name: e.target.value })} /></label>
      <label>التليفون<input value={f.customer_phone} onChange={(e) => setF({ ...f, customer_phone: e.target.value })} dir="ltr" /></label>
      <label>العنوان<input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></label>
      <label>جه منين<select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}><option value="instagram">إنستجرام</option><option value="whatsapp">واتساب</option><option value="other">تانية</option></select></label>
      <div className="grid">
        <label>المنتج<select required value={f.product_id} onChange={(e) => setF({ ...f, product_id: e.target.value })}><option value="">اختر</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.quantity})</option>)}</select></label>
        <label>الكمية<input type="number" min="1" required value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></label>
      </div>
      {err && <div className="err">{err}</div>}
      <button className="primary" disabled={busy}>{busy ? '...' : 'تسجيل الطلب'}</button>
    </form>}
    {!open && err && <div className="err">{err}</div>}
    {orders.length === 0
      ? <Empty icon="list" title={filter ? `مفيش طلبات ${STATUS[filter]}` : 'لسه مفيش طلبات'} text="الطلبات اللي بتجيلك من السوق، أو اللي بتسجّلها بنفسك، بتظهر هنا بكل تفاصيلها."
          action={canCreate ? <button className="primary" onClick={() => setOpen(true)}>+ سجّل طلب</button> : undefined} />
      : <div className="tbl tbl-ord">
        <div className="tbl-h"><span>{t('الطلب')}</span><span>{t('العميل')}</span><span>{t('المصدر')}</span><span>{t('الإجمالي')}</span><span>{t('الحالة')}</span><span>{t('الدفع')}</span><span>{t('إجراءات')}</span></div>
        {orders.map((o) => <div key={o.id} className="tbl-r kz-ord-row" role="button" tabIndex={0}
          onClick={() => setDetail(o)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDetail(o) } }}>
          <span className="num">#{o.id}</span>
          <div className="cell-txt"><b>{o.customer_name}</b><span>{o.items.map((i) => `${iname(i)}${i.color && i.color.trim() ? ` (${i.color.trim()})` : ''} × ${i.quantity}`).join(getLang() === 'en' ? ', ' : '، ')}</span>
            {o.address && <span className="kz-ord-addr">{o.address}</span>}
            {o.note && <span className="kz-ord-note" title={o.note}><b>{t('ملاحظات')}:</b> {o.note}</span>}
            {o.payment_proof && <button type="button" className="kz-proof-pill" onClick={(e) => { e.stopPropagation(); setZoom(o.payment_proof!) }} title={t('صورة التحويل')}>
              <img src={o.payment_proof} alt="" /><span>{t('صورة التحويل')}</span>
            </button>}
          </div>
          <span className="muted">{SOURCE[o.source]}</span>
          <span className="num">{egp(o.total)}</span>
          <span><span className={'badge ' + o.status}>{STATUS[o.status]}</span></span>
          <span>{o.status === 'canceled'
            ? <span className="badge canceled">{t('ملغي')}</span>
            : <span className={'badge pay-' + (o.payment_status ?? 'unpaid')}>{PAYS[o.payment_status ?? 'unpaid']}</span>}</span>
          <div className="acts" onClick={(e) => e.stopPropagation()}>
            <button className="btn-sm" onClick={() => setDetail(o)} title={t('تفاصيل الطلب')}>{t('تفاصيل')}</button>
            {/* KENZ-ROW-ACTIONS: the status changes are small square buttons again, one row at 1280 and
                a two-column grid on a phone, and they stay quieter than Details and Invoice. */}
            {orderActions(o).length > 0 && <div className="kz-stbtns">
              {orderActions(o).map((a) => <button key={a.k} type="button" className={'kz-stbtn' + (a.danger ? ' danger' : '')}
                onClick={() => a.run()}>{a.k === 'dep' && getLang() === 'en' ? 'Deposit' : a.label}</button>)}
            </div>}
            <button className="btn-sm" onClick={() => window.open(`${location.origin}/invoice.html?order=${o.id}`, '_blank')} title={t('فاتورة للعميل (PDF)')}>{t('فاتورة')}</button>
            <button type="button" className="kz-stbtn kz-delbtn" title={t('مسح الاوردر')} aria-label={t('مسح الاوردر')}
              disabled={delBusy} onClick={() => setDel(o)}><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v6M14 11v6" /></svg></button>
          </div>
        </div>)}
      </div>}
    {zoom && <div className="kz-zoom" role="dialog" aria-modal="true" onClick={() => setZoom('')}>
      <img src={zoom} alt={t('صورة التحويل')} onClick={(e) => e.stopPropagation()} />
      <button type="button" className="kz-zoom-x" onClick={() => setZoom('')}>{t('إغلاق')}</button>
    </div>}
    {detail && <OrderDetail o={detail} pname={pname} onClose={() => setDetail(null)}
      onPay={(st) => { setDetail(null); setPay(detail, st) }}
      onStatus={(st) => { setDetail(null); setStatus(detail, st) }}
      onDelete={() => { setDel(detail) }}
      onInvoice={() => window.open(`${location.origin}/invoice.html?order=${detail.id}`, '_blank')}
      onZoom={(src) => { setDetail(null); setZoom(src) }} />}
    {del && <div className="modal" onClick={() => setDel(null)}>
      <div className="sheet dlg kz-confirm" role="dialog" aria-modal="true" aria-label={t('مسح الاوردر')} onClick={(e) => e.stopPropagation()}>
        <h3>{getLang() === 'en' ? `Delete order #${del.id} for good?` : `مسح الاوردر #${del.id} خالص؟`}</h3>
        <p>{getLang() === 'en' ? 'This cannot be undone. Its items go back to stock.' : 'مفيش رجوع بعد كده. المنتجات هترجع للمخزون.'}</p>
        <div className="kz-cf-acts">
          <button type="button" className="kz-cf-no" onClick={() => setDel(null)}>{t('إلغاء')}</button>
          <button type="button" className="kz-cf-yes" disabled={delBusy} onClick={() => removeOrder(del)}>
            {delBusy ? <><span className="kz-spin" aria-hidden="true" />{getLang() === 'en' ? 'Deleting…' : 'بيتمسح…'}</> : t('امسح خالص')}
          </button>
        </div>
      </div>
    </div>}
  </section>
}

// KENZ-PLANS-VISIBLE: the plans belong on the public site, not only inside the account.
// KENZ-FIX-49: the commission line that used to sit under them is gone, on her instruction (WhatsApp,
// 2 January 2027). The 5% is still written on the Terms page, which is where a seller reads it before
// signing up, and it stays the platform's own number on the owner's page.
// the plan features in English, the same three lists the seller sees at sign-up
const PLAN_FEATS_EN: Record<string, string[]> = {
  free: ['One store', 'Products, orders and stock', 'One person on the store'],
  pro: ['Everything in FREE', 'Reports and profit day by day', 'Deeper analytics for the store'],
  business: ['Everything in PRO', 'A manager working with you', 'An orders-only role', 'Permissions checked on the server'],
}

function PricingStrip({ ar, onStart }: { ar: boolean; onStart: () => void }) {
  return <section className="kz-pricing">
    <h2>{ar ? 'باقات كنز' : 'Kenz plans'}</h2>
    <p className="kz-price-lead">{ar ? 'ابدأ مجاناً، وطلّع الباقة لما المتجر يكبر.' : 'Start free, move up when the store grows.'}</p>
    <div className="kz-price-row">
      {PLANS.map((p) => <div key={p.id} className={'kz-price-card' + (p.id === 'pro' ? ' top' : '')}>
        {/* KENZ-FIX-41: the card says what the plan gives, and carries its own button. The badge is on PRO
            because that is the plan the store page and her own screen call «الأكثر اختيارًا». */}
        {p.id === 'pro' && <span className="kz-price-badge">{ar ? 'الأكثر طلباً' : 'Most chosen'}</span>}
        <b className="kz-price-name">{p.name}</b>
        <span className="kz-price-num">{PRICES[p.id] ? <>{PRICES[p.id]} <small>{ar ? 'ج.م / شهر' : 'EGP / month'}</small></> : (ar ? 'مجاناً' : 'Free')}</span>
        <span className="kz-price-line">{ar ? p.line : ({ free: 'Start without paying anything', pro: 'When the store starts moving', business: 'More than one person on the store' } as Record<string, string>)[p.id]}</span>
        <ul className="kz-price-feats">
          {(ar ? p.feats : PLAN_FEATS_EN[p.id]).map((f) => <li key={f}><Icon name="check" size={14} />{f}</li>)}
        </ul>
        <button type="button" className={'kz-price-pick' + (p.id === 'pro' ? ' on' : '')} onClick={onStart}>
          {PRICES[p.id] ? (ar ? `اشترك في ${p.name}` : `Choose ${p.name}`) : (ar ? 'ابدأ مجاناً' : 'Start free')}
        </button>
      </div>)}
    </div>
    <button className="primary kz-price-cta" onClick={onStart}>{ar ? 'ابدأ دلوقتي ←' : 'Get started →'}</button>
  </section>
}

function Landing({ onStart, onMarket }: { onStart: () => void; onMarket: () => void }) {
  const ar = useLang() === 'ar' // KENZ-LANG: the whole landing follows the language switch
  return <div className="landing" dir={ar ? 'rtl' : 'ltr'}><div className="blobs" aria-hidden="true"><i className="blob b1" /><i className="blob b2" /><i className="blob b3" /></div>
    <header className="lhead"><div className="logo dark"><Icon name="cart" size={20} /> Kenz</div><div><HeaderTools /> <button className="link" onClick={onMarket}>{ar ? 'السوق' : 'Market'}</button> <button className="primary" onClick={onStart}>{ar ? 'دخول' : 'Log in'}</button></div></header>
    <section className="hero">
      <div className="hero-text">
        <BrandLine hero />{/* KENZ-BRANDLINE: her line is the headline now */}
        <p>{ar ? 'أدِر منتجاتك وطلباتك ومخزونك وأرباحك في منصة واحدة ذكية، وخلّي عملاءك يشتروا منك من مكان واحد.' : 'Your products, orders, stock and profit in one smart place, and your customers buy from you in one place too.'}</p>
        <div className="cta"><button className="primary big-btn" onClick={onStart}>{ar ? 'ابدأ دلوقتي ←' : 'Get started →'}</button> <button className="big-btn ghost" onClick={onMarket}>{ar ? 'تصفح السوق' : 'Browse the market'}</button></div>
      </div>
      <HeroVisual />{/* KENZ-HERO-ANIM: the approved timeline, ported */}
    </section>
    <section className="parts">
      {[['shop', 'Kenz Store', ar ? 'إدارة متجرك بسهولة' : 'Run your store with ease'], ['bag', 'Kenz Market', ar ? 'اكتشف واشتري' : 'Discover and buy'], ['chart', 'Kenz Intelligence', ar ? 'تابع أداءك وأرباحك' : 'Track how you are doing']].map(([i, t, d], n) =>
        <div key={t} className="part" style={{ animationDelay: `${n * 120}ms` }}><span><Icon name={i} size={24} /></span><b>{t}</b><small>{d}</small></div>)}
    </section>
    <PricingStrip ar={ar} onStart={onStart} />
  </div>
}
