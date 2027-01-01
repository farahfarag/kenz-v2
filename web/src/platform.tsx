import { useEffect, useState } from 'react'
import { api, ownerKey } from './api'
import { egp2, imgSrc, fmtDate, DaysPicker, daysLabel } from './shared'
import { createPortal } from 'react-dom'
import { useLang } from './i18n'
import { Icon } from './theme'

/** KENZ-COMMISSION: the platform's own page - what Kenz earns from the market, and nothing else.
 *  KENZ-OWNER-GATE: it opens only from the button inside the owner's own account, and only after her
 *  password. The server answers "not found" to everyone else and to a locked panel, so the screen is
 *  never the lock - the server is.
 *  KENZ-SETTLEMENT: three settlement points a month per merchant, what each one came to, and whether
 *  the money has arrived. Money never moves through the site: this page is the record. */

type StoreRow = { id: number; name: string; slug: string; plan: string; owner_email: string
  orders: number; orders_counted: number; sales: number; commission: number; due: number
  owed: number; paid: number; blocked: boolean; days: string; next_due_at: string; last_order_at: string }
type Row = { id: number; store_id: number; store_name: string; customer_name: string; created_at: string; status: string
  source: string; goods: number; shipping: number; total: number; percent: number; commission: number
  market: boolean; counted: boolean; confirmed: boolean; has_proof: boolean; payment_method: string }
type Summary = { percent: number; currency: string; total: number; today: number; this_month: number
  orders_count: number; stores_count: number; rows: Row[] }
type Point = { id: number; store_id: number; store_name: string; due_at: string; amount: number; carried: number
  total: number; orders_count: number; status: string; claimed_at: string; paid_at: string }
type Settings = { mode: string; days: string; per_store: Record<string, string> }

const STATUS_AR: Record<string, string> = { new: 'جديد', shipped: 'اتشحن', delivered: 'اتسلّم', canceled: 'ملغي' }
const STATUS_EN: Record<string, string> = { new: 'New', shipped: 'Shipped', delivered: 'Delivered', canceled: 'Canceled' }
const ST_AR: Record<string, string> = { due: 'مستحق', claimed: 'التاجر بيقول حوّل', paid: 'اتسلم' }
const ST_EN: Record<string, string> = { due: 'Due', claimed: 'Merchant says sent', paid: 'Received' }

export function PlatformPage({ onExit }: { onExit?: () => void }) {
  const [open, setOpen] = useState(!!ownerKey.get())
  const lock = () => { ownerKey.clear(); setOpen(false) }
  if (!open) return <OwnerGate onOpen={() => setOpen(true)} onBack={onExit} />
  return <OwnerPanel onLock={lock} onExit={onExit} />
}

/** The password screen. The first time it asks her to choose the password (stored on the server as a
 *  hash, never in the page); after that it only asks for it. */
function OwnerGate({ onOpen, onBack }: { onOpen: () => void; onBack?: () => void }) {
  const ar = useLang() !== 'en'
  const t = (a: string, e: string) => (ar ? a : e)
  const [isSet, setIsSet] = useState<boolean | null>(null)
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('')
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  useEffect(() => {
    api<{ set: boolean }>('/platform/gate').then((r) => setIsSet(r.set)).catch((x) => setErr((x as Error).message))
  }, [])
  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (busy) return
    if (!isSet && pw !== pw2) { setErr(t('كلمتين السر مش زي بعض', 'The two passwords are not the same')); return }
    setBusy(true)
    try {
      const r = isSet
        ? await api<{ key: string }>('/platform/gate/open', 'POST', { password: pw })
        : await api<{ key: string }>('/platform/gate/set', 'POST', { password: pw })
      ownerKey.set(r.key); onOpen()
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  return <section className="kz-gate-wrap">
    <form className="card kz-gate" onSubmit={go}>
      <div className="kz-gate-ic"><Icon name="lock" size={22} /></div>
      <h2>{isSet === false ? t('لوحة المالكة — أول مرة', 'Owner panel — first time') : t('لوحة المالكة', 'Owner panel')}</h2>
      <p className="muted">{isSet === false
        ? t('اختار كلمة سر للوحة. بتتحفظ على السيرفر مشفّرة، ومش بتظهر في أي مكان تاني.', 'Choose the panel password. It is kept on the server as a hash and never shown anywhere.')
        : t('اكتب كلمة سر اللوحة عشان تفتح.', 'Enter the panel password to open it.')}</p>
      <label>{isSet === false ? t('كلمة السر الجديدة (6 حروف على الأقل)', 'New password (6 characters or more)') : t('كلمة السر', 'Password')}
        <input type="password" autoFocus required minLength={isSet === false ? 6 : 1} dir="ltr" autoComplete="current-password"
          value={pw} onChange={(e) => setPw(e.target.value)} />
      </label>
      {isSet === false && <label>{t('أكد كلمة السر', 'Confirm the password')}
        <input type="password" required minLength={6} dir="ltr" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
      </label>}
      {err && <div className="err">{err}</div>}
      <div className="kz-gate-acts">
        <button className="primary" disabled={busy || isSet === null}>{busy ? '...' : t('افتح', 'Open')}</button>
        {onBack && <button type="button" className="btn-sm" onClick={onBack}>{t('رجوع', 'Back')}</button>}
      </div>
    </form>
  </section>
}

function OwnerPanel({ onLock, onExit }: { onLock: () => void; onExit?: () => void }) {
  const ar = useLang() !== 'en'
  const t = (a: string, e: string) => (ar ? a : e)
  const [d, setD] = useState<Summary | null>(null)
  const [err, setErr] = useState('')
  const [shops, setShops] = useState<StoreRow[]>([])
  const [pick, setPick] = useState<number | null>(null)
  const [pts, setPts] = useState<Point[]>([])
  const [, setCfg] = useState<Settings | null>(null)
  const [days, setDays] = useState('')
  const [editStore, setEditStore] = useState<number | null>(null)
  const [mode, setMode] = useState('per_store')
  const [cfgMsg, setCfgMsg] = useState('')
  const [proof, setProof] = useState<{ id: number; image: string } | null>(null)
  // KENZ-WIPE-MARKET: the one button that empties the market of test data
  const [wipeWord, setWipeWord] = useState(''); const [wipeBusy, setWipeBusy] = useState(false)
  // KENZ-STORE-DELETE: one store at a time, behind that store's own name
  const [del, setDel] = useState<{ id: number; name: string } | null>(null)
  const [delWord, setDelWord] = useState(''); const [delBusy, setDelBusy] = useState(false)
  // KENZ-UNDO: the copies of what was deleted, and the way back
  type Snap = { id: number; kind: string; label: string; created_at: string; rows: number; bytes: number }
  const [snaps, setSnaps] = useState<Snap[]>([])
  const [snapAsk, setSnapAsk] = useState<number | null>(null)
  const [snapMsg, setSnapMsg] = useState(''); const [snapBusy, setSnapBusy] = useState(0)
  const [delMsg, setDelMsg] = useState('')
  const [wipeMsg, setWipeMsg] = useState(''); const [wipeOk, setWipeOk] = useState(false)
  const [busy, setBusy] = useState('')
  // KENZ-SETTLE-ACCOUNT: where the merchants send the commission - her own number, saved on the server
  const [pay, setPay] = useState<{ instapay: string; vodafone: string; whatsapp: string; set: boolean } | null>(null)
  const [payMsg, setPayMsg] = useState('')
  // KENZ-PW-CHANGE: her own password for this panel, changed from inside the panel
  const [pwOpen, setPwOpen] = useState(false)
  const [pwCur, setPwCur] = useState(''); const [pwNew, setPwNew] = useState(''); const [pwNew2, setPwNew2] = useState('')
  const [pwMsg, setPwMsg] = useState(''); const [pwOk, setPwOk] = useState(false); const [pwBusy, setPwBusy] = useState(false)

  async function changePw(e: React.FormEvent) {
    e.preventDefault(); setPwMsg(''); setPwOk(false)
    if (pwNew !== pwNew2) { setPwMsg(t('كلمتين السر الجداد مش زي بعض', 'The two new passwords are not the same')); return }
    setPwBusy(true)
    try {
      const r = await api<{ ok: boolean; key: string }>('/platform/gate/set', 'POST', { password: pwNew, current: pwCur })
      ownerKey.set(r.key)
      setPwCur(''); setPwNew(''); setPwNew2(''); setPwOk(true)
      setPwMsg(t('اتغيرت كلمة سر اللوحة. أي لوحة مفتوحة على جهاز تاني اتقفلت.', 'The panel password was changed. Any panel open elsewhere is locked.'))
    } catch (x) { setPwMsg((x as Error).message) } finally { setPwBusy(false) }
  }

  // KENZ-UNDO: what is waiting to be brought back, and bringing it back
  const loadSnaps = () => api<Snap[]>('/platform/snapshots').then(setSnaps).catch(() => {})
  useEffect(() => { loadSnaps() }, [])
  async function restoreSnap(id: number) {
    setSnapMsg(''); setSnapBusy(id)
    try {
      const r = await api<{ rows: number }>(`/platform/snapshots/${id}/restore`, 'POST')
      setSnapAsk(null)
      setSnapMsg(t(`اترجعت ${r.rows} صف. المتاجر والمنتجات والطلبات رجعوا زي ما كانوا.`,
        `${r.rows} rows are back. The stores, products and orders are as they were.`))
      loadSnaps(); load()
    } catch (e) { setSnapMsg((e as Error).message) } finally { setSnapBusy(0) }
  }

  // KENZ-STORE-DELETE: the name is checked again on the server; this only keeps the button honest
  async function doDeleteStore() {
    if (!del) return
    setDelMsg('')
    if (delWord.trim() !== del.name.trim()) { setDelMsg(t('اكتب اسم المتجر بالظبط', 'Type the store name exactly')); return }
    setDelBusy(true)
    try {
      const r = await api<{ deleted: Record<string, number> }>(`/platform/stores/${del.id}/delete`, 'POST', { confirm: delWord.trim() })
      const n = Object.values(r.deleted || {}).reduce((a, b) => a + b, 0)
      setDel(null); setDelWord(''); setPick(null); setEditStore(null)
      setDelMsg(''); setCfgMsg(t(`اتمسح ${n} صف. المتجر خرج من السوق.`, `${n} rows deleted. The store is gone.`))
      load()
    } catch (e) { setDelMsg((e as Error).message) } finally { setDelBusy(false) }
  }

  // KENZ-WIPE-MARKET: the typed word is checked again on the server; this only keeps the button honest
  async function doWipe() {
    setWipeMsg(''); setWipeOk(false)
    const word = wipeWord.trim()
    if (word !== 'امسح السوق') { setWipeMsg(t('اكتب «امسح السوق» بالظبط', 'Type “امسح السوق” exactly')); return }
    setWipeBusy(true)
    try {
      const r = await api<{ deleted: Record<string, number> }>('/platform/wipe-market', 'POST', { confirm: word })
      const n = Object.values(r.deleted || {}).reduce((a, b) => a + b, 0)
      setWipeOk(true); setWipeWord('')
      setWipeMsg(t(`اتمسح ${n} صف. السوق رجع زي ما بدأ.`, `${n} rows deleted. The market is back to empty.`))
      setShops([]); setPick(null); setPts([]); setProof(null)
      load()
    } catch (e) { setWipeMsg((e as Error).message) }
    setWipeBusy(false)
  }

  const load = () => {
    api<{ stores: StoreRow[] }>('/platform/stores', 'GET', undefined, true).then((r) => setShops(r.stores)).catch(() => setShops([]))
    api<Summary>('/platform/summary', 'GET', undefined, true).then(setD).catch((x) => setErr((x as Error).message))
    api<{ rows: Point[] }>('/platform/settlements', 'GET', undefined, true).then((r) => setPts(r.rows)).catch(() => setPts([]))
    api<{ instapay: string; vodafone: string; whatsapp: string; set: boolean }>('/platform/pay-accounts', 'GET', undefined, true).then(setPay).catch(() => {})
    api<Settings>('/platform/settlement-settings', 'GET', undefined, true)
      .then((r) => { setCfg(r); setMode(r.mode); setDays(r.days) }).catch(() => {})
  }
  useEffect(load, [])

  async function saveCfg(next: { mode?: string; days?: string; store_id?: number }) {
    setCfgMsg('')
    try {
      const r = await api<Settings>('/platform/settlement-settings', 'POST', { mode: next.mode ?? mode, days: next.days ?? '', store_id: next.store_id ?? null })
      setCfg(r); setMode(r.mode); setDays(r.days); setCfgMsg(t('اتحفظ', 'Saved')); load()
    } catch (x) { setCfgMsg((x as Error).message) }
  }
  async function savePay() {
    if (!pay) return
    setPayMsg('')
    try { const r = await api<{ instapay: string; vodafone: string; whatsapp: string; set: boolean }>('/platform/pay-accounts', 'POST',
      { instapay: pay.instapay, vodafone: pay.vodafone, whatsapp: pay.whatsapp }); setPay(r); setPayMsg(t('اتحفظ', 'Saved')) }
    catch (x) { setPayMsg((x as Error).message) }
  }
  async function paid(p: Point) {
    if (busy) return
    if (!confirm(t(`تأكدي إن ${egp2(p.total)} وصلوا من ${p.store_name}؟ هيتسجلوا مدفوعين والنقطة دي تتقفل.`,
      `Confirm ${egp2(p.total)} arrived from ${p.store_name}? It is logged as received and this point closes.`))) return
    setBusy('p' + p.id)
    try { await api(`/platform/settlements/${p.id}/paid`, 'POST', {}); load() }
    catch (x) { setErr((x as Error).message) } finally { setBusy('') }
  }
  async function undo(p: Point) {
    if (busy) return
    setBusy('u' + p.id)
    try { await api(`/platform/settlements/${p.id}/undo`, 'POST', {}); load() }
    catch (x) { setErr((x as Error).message) } finally { setBusy('') }
  }
  async function showProof(r: Row) {
    try {
      const got = await api<{ image: string }>(`/platform/orders/${r.id}/proof`, 'GET', undefined, true)
      if (got.image) setProof({ id: r.id, image: got.image })
    } catch (x) { setErr((x as Error).message) }
  }
  if (err) return <section><div className="card"><div className="err">{err}</div><button className="btn-sm" onClick={onLock}>{t('اقفل اللوحة', 'Lock the panel')}</button></div></section>
  if (!d) return <div className="kz-boot" aria-busy="true" />

  const rows = pick === null ? d.rows : d.rows.filter((r) => r.store_id === pick)
  const owedAll = shops.reduce((n, s) => n + s.owed, 0)
  const paidAll = shops.reduce((n, s) => n + s.paid, 0)
  const stopped = shops.filter((s) => s.blocked)
  const openPts = pts.filter((p) => p.status !== 'paid')

  return <section className="kz-platform">
    <div className="card kz-plat-hero">
      <div>
        <div className="muted kz-plat-kicker">{t('إجمالي عمولة كنز', 'Kenz commission, all time')}</div>
        <div className="kz-plat-total">{egp2(d.total)}</div>
        <div className="muted">{t(`من ${d.orders_count} طلب عند ${d.stores_count} متجر`, `from ${d.orders_count} orders across ${d.stores_count} stores`)}</div>
        <div className="kz-plat-today">{t('النهاردة', 'Today')} <b>{egp2(d.today)}</b> · {t('الشهر ده', 'This month')} <b>{egp2(d.this_month)}</b></div>
      </div>
      <div className="kz-plat-side">
        <div className="kz-plat-rate"><b>{d.percent}%</b><span>{t('النسبة الحالية', 'Current rate')}</span></div>
        <div className="kz-plat-lock">
          <button type="button" className="btn-sm" onClick={() => { setPwOpen(!pwOpen); setPwMsg('') }}>{t('غيّر كلمة سر اللوحة', 'Change panel password')}</button>
          <button type="button" className="btn-sm" onClick={onLock}>{t('اقفل اللوحة', 'Lock')}</button>
          {onExit && <button type="button" className="btn-sm" onClick={onExit}>{t('رجوع', 'Back')}</button>}
        </div>
      </div>
    </div>

    {/* KENZ-PW-CHANGE: the same three fields she saw the first time, kept inside the panel */}
    {pwOpen && <form className="card kz-pwcard" onSubmit={changePw}>
      <div className="card-head">
        <h3>{t('تغيير كلمة سر اللوحة', 'Change the panel password')}</h3>
        <button type="button" className="btn-sm" onClick={() => { setPwOpen(false); setPwMsg(''); setPwCur(''); setPwNew(''); setPwNew2('') }}>{t('إلغاء', 'Cancel')}</button>
      </div>
      <p className="muted">{t('اكتب كلمة السر الحالية، وبعدين الجديدة مرتين. كلمة السر دي للوحة بس، ومش هي كلمة سر حسابك في كنز.',
        'Enter the current password, then the new one twice. This password is for the panel only, not your Kenz account password.')}</p>
      <div className="kz-pwrow">
        <label>{t('كلمة السر الحالية', 'Current password')}
          <input type="password" dir="ltr" required autoComplete="current-password" value={pwCur} onChange={(e) => setPwCur(e.target.value)} />
        </label>
        <label>{t('كلمة السر الجديدة (6 حروف على الأقل)', 'New password (6 characters or more)')}
          <input type="password" dir="ltr" required minLength={6} autoComplete="new-password" value={pwNew} onChange={(e) => setPwNew(e.target.value)} />
        </label>
        <label>{t('تأكيد كلمة السر الجديدة', 'Confirm the new password')}
          <input type="password" dir="ltr" required minLength={6} autoComplete="new-password" value={pwNew2} onChange={(e) => setPwNew2(e.target.value)} />
        </label>
      </div>
      {pwMsg && <div className={pwOk ? 'ok' : 'err'}>{pwMsg}</div>}
      <button className="primary" disabled={pwBusy}>{pwBusy ? '...' : t('حفظ كلمة السر الجديدة', 'Save the new password')}</button>
    </form>}

    {/* KENZ-SETTLEMENT: the money the merchants owe, what has arrived, and who is stopped */}
    <div className="card kz-settle">
      <div className="card-head">
        <h3>{t('التسويات', 'Settlements')} <span className="cnt">{openPts.length}</span></h3>
        <span className="muted">{t('تلات مرات في الشهر لكل تاجر', 'Three times a month, per merchant')}</span>
      </div>
      <div className="kz-set-tiles">
        <div className="kz-set-tile"><b>{egp2(owedAll)}</b><span>{t('مستحق عند التجار', 'Owed by merchants')}</span></div>
        <div className="kz-set-tile"><b>{egp2(paidAll)}</b><span>{t('اتسلم', 'Received')}</span></div>
        <div className={'kz-set-tile' + (stopped.length ? ' warn' : '')}><b>{stopped.length}</b><span>{t('متاجر واقفة لحد السداد', 'Shops stopped until paid')}</span></div>
      </div>
      <div className="kz-set-cfg">
        <div className="kz-set-cfg-days">
          <b>{mode === 'global' ? t('أيام التسوية للكل', 'Settlement days for everyone') : t('أيام التسوية الافتراضية', 'Default settlement days')}</b>
          <DaysPicker value={days} onChange={(v) => { setDays(v); saveCfg({ days: v, mode }) }} />
        </div>
        <label>{t('كل تاجر يحدد أيامه؟', 'Each merchant picks their own?')}
          <select value={mode} onChange={(e) => { setMode(e.target.value); saveCfg({ mode: e.target.value, days }) }}>
            <option value="per_store">{t('أيوه', 'Yes')}</option>
            <option value="global">{t('لأ', 'No')}</option>
          </select>
        </label>
        {cfgMsg && <span className={cfgMsg.startsWith('اتحفظ') || cfgMsg.startsWith('Saved') ? 'ok' : 'err'}>{cfgMsg}</span>}
      </div>
      {/* KENZ-SETTLE-ACCOUNT: the number a merchant transfers the commission to. It lives here, on the
          server, and shows up on one screen only: the merchant's own settlement screen. */}
      <div className="kz-set-acc">
        <div>
          <b>{t('حساب استلام العمولة', 'Where the commission is received')}</b>
          <p className="muted">{t('ده الرقم اللي التجار بيحوّلوا عليه الـ5%. مش مكتوب في الكود، وبيتغير من هنا في أي وقت، والتاجر بيشوفه على شاشة السداد بتاعته بس.',
            'This is the number merchants transfer the 5% to. It is not in the code, it can be changed here at any time, and a merchant only sees it on their own payment screen.')}</p>
        </div>
        <div className="kz-set-acc-fields">
          <label>{t('فودافون كاش', 'Vodafone Cash')}
            <input dir="ltr" value={pay?.vodafone ?? ''} placeholder={t('مثال 0100…', 'e.g. 0100…')}
              onChange={(e) => setPay({ instapay: pay?.instapay ?? '', vodafone: e.target.value, whatsapp: pay?.whatsapp ?? '', set: true })} />
          </label>
          <label>{t('إنستاباي', 'InstaPay')}
            <input dir="ltr" value={pay?.instapay ?? ''} placeholder={t('العنوان أو الرقم', 'Address or number')}
              onChange={(e) => setPay({ vodafone: pay?.vodafone ?? '', instapay: e.target.value, whatsapp: pay?.whatsapp ?? '', set: true })} />
          </label>
          <label>{t('واتساب الاشتراك', 'Subscription WhatsApp')}
            <input dir="ltr" value={pay?.whatsapp ?? ''} placeholder={t('مثال 2010…', 'e.g. 2010…')}
              onChange={(e) => setPay({ instapay: pay?.instapay ?? '', vodafone: pay?.vodafone ?? '', whatsapp: e.target.value, set: true })} />
          </label>
          <button type="button" className="btn-sm primary" onClick={savePay}>{t('حفظ الرقم', 'Save')}</button>
          {payMsg && <span className={payMsg.startsWith('اتحفظ') || payMsg.startsWith('Saved') ? 'ok' : 'err'}>{payMsg}</span>}
          {pay && !pay.set && <span className="err">{t('لسه مش متحدد — التاجر بيتقاله إنه مش متحدد.', 'Not set yet — the merchant is told so.')}</span>}
        </div>
      </div>
      <p className="muted kz-set-hint">{t('التسوية تلات مرات في الشهر. كل نقطة بتاخد المستحق من آخر تسوية، واليوم نفسه بيتحسب في النقطة اللي بعده. المتجر اللي ما دفعش بيتوقف عن استقبال طلبات جديدة لحد ما الفلوس تتأكد، والمبلغ يفضل مستحق.',
        'Settled three times a month. Each point takes everything owed since the last one, and the day itself is counted in the next point. A shop that has not paid stops taking new orders until the money is confirmed, and the amount stays owed.')}</p>
      {openPts.length === 0 ? <p className="muted">{t('مفيش نقط تسوية مستحقة دلوقتي.', 'No settlement point is due right now.')}</p>
        : <div className="tbl kz-set-tbl">
            <div className="tbl-h"><span>{t('المتجر', 'Store')}</span><span>{t('اليوم', 'Day')}</span><span>{t('الفترة دي', 'This period')}</span><span>{t('مترحّل', 'Carried')}</span><span>{t('المطلوب', 'Due')}</span><span>{t('الحالة', 'State')}</span><span>{t('إجراء', 'Action')}</span></div>
            {openPts.map((p) => <div key={p.id} className="tbl-r">
              <span className="kz-plat-who"><b>{p.store_name}</b><small>{p.orders_count ? t(`${p.orders_count} طلب`, `${p.orders_count} orders`) : t('مفيش طلبات', 'no orders')}</small></span>
              <span className="num" dir="ltr">{p.due_at}</span>
              <span className="num">{egp2(p.amount)}</span>
              <span className="num">{p.carried ? egp2(p.carried) : '—'}</span>
              <span className="num"><b>{egp2(p.total)}</b></span>
              <span><span className={'badge st-' + p.status}>{ar ? ST_AR[p.status] : ST_EN[p.status]}</span></span>
              <span className="acts">
                <button type="button" className="btn-sm primary" disabled={busy === 'p' + p.id} onClick={() => paid(p)}>
                  {busy === 'p' + p.id ? '...' : t('استلمت الفلوس', 'Money received')}
                </button>
              </span>
            </div>)}
          </div>}
      {pts.some((p) => p.status === 'paid') && <>
        <div className="kz-set-paid-h">{t('اتسلم قبل كده', 'Received before')}</div>
        <div className="tbl kz-set-tbl kz-set-done">
          <div className="tbl-h"><span>{t('المتجر', 'Store')}</span><span>{t('اليوم', 'Day')}</span><span>{t('الفترة دي', 'This period')}</span><span>{t('مترحّل', 'Carried')}</span><span>{t('اتسلم', 'Received')}</span><span>{t('الحالة', 'State')}</span><span>{t('إجراء', 'Action')}</span></div>
          {pts.filter((p) => p.status === 'paid').map((p) => <div key={p.id} className="tbl-r">
            <span className="kz-plat-who"><b>{p.store_name}</b><small>{p.paid_at ? fmtDate(p.paid_at, false) : ''}</small></span>
            <span className="num" dir="ltr">{p.due_at}</span>
            <span className="num">{egp2(p.amount)}</span>
            <span className="num">—</span>
            <span className="num"><b>{egp2(p.amount)}</b></span>
            <span><span className="badge st-paid">{ar ? ST_AR.paid : ST_EN.paid}</span></span>
            <span className="acts"><button type="button" className="btn-sm" disabled={busy === 'u' + p.id} onClick={() => undo(p)}>{t('تراجع', 'Undo')}</button></span>
          </div>)}
        </div>
      </>}
    </div>

    {/* every store: what it sold, what it owes, what it has paid, and its own days */}
    <div className="card kz-shops">
      <div className="card-head">
        <h3>{t('المتاجر على كنز', 'Stores on Kenz')} <span className="cnt">{shops.length}</span></h3>
        <button type="button" className="btn-sm" onClick={() => setPick(null)}>{t('كل المتاجر', 'All stores')}</button>
      </div>
      {shops.length === 0 ? <p className="muted">{t('مفيش متاجر لسه.', 'No stores yet.')}</p>
        : <div className="tbl kz-shops-tbl">
            <div className="tbl-h"><span>{t('المتجر', 'Store')}</span><span>{t('الطلبات', 'Orders')}</span><span>{t('المبيعات', 'Sales')}</span><span>{t('عمولة كنز', 'Commission')}</span><span>{t('مستحق', 'Owed')}</span><span>{t('اتسلم', 'Paid')}</span><span>{t('أيام التسوية', 'Settlement days')}</span></div>
            {shops.map((s) => <div key={s.id} className={'tbl-r kz-shop-row' + (pick === s.id ? ' on' : '') + (s.blocked ? ' stopped' : '')}>
              <span className="kz-plat-who">
                <button type="button" className="kz-shop-pick" onClick={() => setPick(pick === s.id ? null : s.id)}>
                  <b>{s.name}</b>
                </button>
                <small>{s.owner_email} · {s.plan}{s.blocked ? ' · ' + t('واقف لحد السداد', 'stopped until paid') : ''}</small>
                <button type="button" className="kz-store-del" title={t('مسح المتجر', 'Delete this store')}
                  aria-label={t('مسح المتجر', 'Delete this store')}
                  onClick={(e) => { e.stopPropagation(); setDel({ id: s.id, name: s.name }); setDelWord(''); setDelMsg('') }}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v6M14 11v6" /></svg>
                </button>
              </span>
              <span className="num"><span className="kz-mlbl">{t('الطلبات', 'Orders')}</span>{s.orders_counted}</span>
              <span className="num"><span className="kz-mlbl">{t('المبيعات', 'Sales')}</span>{egp2(s.sales)}</span>
              <span className="num"><span className="kz-mlbl">{t('عمولة كنز', 'Commission')}</span>{egp2(s.commission)}</span>
              <span className="num"><span className="kz-mlbl">{t('مستحق', 'Owed')}</span><b>{s.owed ? egp2(s.owed) : '—'}</b></span>
              <span className="num"><span className="kz-mlbl">{t('اتسلم', 'Paid')}</span>{s.paid ? egp2(s.paid) : '—'}</span>
              <span className="num kz-days-cell"><span className="kz-mlbl">{t('أيام التسوية', 'Settlement days')}</span>
                <button type="button" className="kz-days-btn" onClick={() => setEditStore(editStore === s.id ? null : s.id)}>
                  {daysLabel(s.days)} <span aria-hidden="true">✎</span>
                </button>
              </span>
            </div>)}
          </div>}
      {editStore !== null && <div className="kz-days-edit">
        <b>{t('أيام التسوية لـ ', 'Settlement days for ')}{shops.find((s) => s.id === editStore)?.name}</b>
        <DaysPicker value={shops.find((s) => s.id === editStore)?.days ?? ''}
          onChange={(v) => saveCfg({ days: v, store_id: editStore })} />
        <button type="button" className="btn-sm" onClick={() => setEditStore(null)}>{t('تم', 'Done')}</button>
      </div>}
      {pick !== null && <p className="muted kz-shops-hint">{t('تحت: سجل العمولة بتاع المتجر ده لوحده. اضغط «كل المتاجر» ترجع للكل.', 'Below: this one store’s commission log. Press “All stores” to go back.')}</p>}
    </div>

    <div className="card">
      <div className="card-head">
        <h3>{pick === null ? t('الطلبات وعمولة كل طلب', 'Orders and each order’s commission')
          : t(`سجل عمولة ${shops.find((s) => s.id === pick)?.name ?? ''}`, `Commission log: ${shops.find((s) => s.id === pick)?.name ?? ''}`)}</h3>
        <span className="muted">{t('الصفحة دي ليك لوحدك', 'This page is yours only')}</span>
      </div>
      {rows.length === 0 ? <p className="muted">{t('مفيش طلبات لسه.', 'No orders yet.')}</p>
        : <div className="tbl tbl-plat">
          <div className="tbl-h"><span>{t('الطلب', 'Order')}</span><span>{t('المنتجات', 'Goods')}</span><span>{t('التوصيل', 'Delivery')}</span><span>{t('الإجمالي', 'Total')}</span><span>{t('النسبة', 'Rate')}</span><span>{t('العمولة', 'Commission')}</span><span>{t('التحويل', 'Receipt')}</span></div>
          {rows.map((r) => <div key={r.id} className={'tbl-r' + (r.counted ? '' : ' kz-plat-off')}>
            <span className="kz-plat-who">
              <b><span className="kz-oid" dir="ltr">#{r.id}</span> {r.customer_name}</b>
              <small>{r.store_name} · {fmtDate(r.created_at, false)}{!r.counted ? ` · ${ar ? STATUS_AR[r.status] : STATUS_EN[r.status]}` : ''}</small>
            </span>
            <span className="num"><span className="kz-mlbl">{t('المنتجات', 'Goods')}</span>{egp2(r.goods)}</span>
            <span className="num"><span className="kz-mlbl">{t('التوصيل', 'Delivery')}</span>{r.shipping ? egp2(r.shipping) : '—'}</span>
            <span className="num"><span className="kz-mlbl">{t('الإجمالي', 'Total')}</span>{egp2(r.total)}</span>
            <span className="num kz-plat-pct"><span className="kz-mlbl">{t('النسبة', 'Rate')}</span>{r.percent ? `${r.percent}%` : '—'}</span>
            <span className="num"><span className="kz-mlbl">{t('العمولة', 'Commission')}</span>{!r.counted ? <span className="muted">—</span>
              : r.confirmed ? <b>{egp2(r.commission)}</b>
                : <span className="muted kz-wait">{t('مستنية تأكيد المبلغ', 'not confirmed yet')}</span>}</span>
            <span className="num"><span className="kz-mlbl">{t('التحويل', 'Receipt')}</span>{r.has_proof
              ? <button type="button" className="btn-sm kz-proof-btn" onClick={() => showProof(r)}>{t('صورة التحويل', 'Receipt')}</button>
              : <span className="muted">—</span>}</span>
          </div>)}
        </div>}
      <p className="muted kz-plat-note">{t('العمولة 5% من سعر المنتجات من غير التوصيل، وبتتسجل على كل طلب وقت ما يتأكد استلام المبلغ، بنسبة اليوم ده، فلو النسبة اتغيرت بعدين الطلبات اللي بعدها بتتسجل بالنسبة الجديدة. الطلب الملغي مش بيدخل في الإجمالي. الأرقام مكتوبة بالقروش عشان مجموع الصفوف يساوي الإجمالي بالظبط.',
        'Commission is 5% of the goods without the delivery, recorded on every order when its money is confirmed at that day’s rate, so a later change of rate only affects the orders after it. A canceled order is not counted. Amounts are written to the piastre so a column adds up to its total exactly.')}</p>
    </div>

    {/* KENZ-UNDO: the last few deletes, and the way back. It sits above the two buttons that delete,
        because it is the thing she should see first when she opens this part of the panel. */}
    <div className="card kz-snaps">
      <div className="card-head">
        <h3>{t('رجّع آخر مسح', 'Restore the last delete')} <span className="cnt">{snaps.length}</span></h3>
        <span className="muted">{t('آخر 3 مسحات محفوظة', 'The last 3 deletes are kept')}</span>
      </div>
      <p>{t('قبل أي مسح، نسخة من اللي هيتمسح بتتحفظ هنا: المتاجر ومنتجاتها وطلباتها وشاتاتها ومصاريفها وكوبوناتها وتسوياتها. الزرار بيرجّعها كلها زي ما كانت، بنفس الأرقام.',
        'Before any delete, a copy of exactly what is about to go is kept here: the stores, their products, orders, chats, expenses, coupons and settlements. The button puts it all back as it was, with the same ids.')}</p>
      {snaps.length === 0 ? <p className="muted">{t('مفيش حاجة متمسحة لسه.', 'Nothing has been deleted yet.')}</p>
        : <div className="kz-snap-list">
          {snaps.map((s) => <div className="kz-snap-row" key={s.id}>
            <span className="kz-snap-what">
              <b>{s.kind === 'wipe' ? t('السوق كله', 'The whole market') : s.label}</b>
              <small>{new Date(s.created_at + 'Z').toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                {' · '}{s.rows}{t(' صف', ' rows')}{' · '}{s.bytes > 1048576 ? (s.bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(s.bytes / 1024)) + ' KB'}</small>
            </span>
            <button type="button" className={'kz-snap-btn' + (snapAsk === s.id ? ' ask' : '')} disabled={snapBusy === s.id}
              onClick={() => (snapAsk === s.id ? restoreSnap(s.id) : setSnapAsk(s.id))}>
              {snapBusy === s.id ? t('بيرجّع…', 'Restoring…') : snapAsk === s.id ? t('أكيد رجّع؟', 'Restore it?') : t('رجّع', 'Restore')}
            </button>
          </div>)}
        </div>}
      {snapMsg && <div className={snapMsg.startsWith('اترجعت') || snapMsg.startsWith('rows') ? 'ok' : 'err'}>{snapMsg}</div>}
    </div>

    {/* KENZ-WIPE-MARKET: test stores and products leave the live market from here, behind a typed word */}
    <div className="card kz-wipe">
      <div className="card-head">
        <h3>{t('مسح السوق', 'Wipe the market')}</h3>
        <span className="muted">{t('بيمسح كل حاجة، ومش بيرجع', 'Everything goes, and it does not come back')}</span>
      </div>
      <p>{t('ده بيمسح كل المتاجر والمنتجات والطلبات وعناصر الطلبات والمصاريف والكوبونات والتسويات على المنصة كلها، والشاتات اللي على الطلبات. بيتمسح عشان تفضي السوق من بيانات التجربة وتسيبيه زي ما بدأتي.',
        'This deletes every store, product, order, order item, expense, coupon and settlement on the whole platform, and the chats on those orders. It is here so the market can be emptied of test data and left the way you started it.')}</p>
      <p className="muted">{t('الحسابات والباقات وإعدادات المنصة وحسابك انتي مش بيتلمسوا. صاحب المتجر بيفضل داخل بحسابه وباقته، ويقدر يفتح متجر جديد في أي وقت.',
        'Accounts, plans, the platform settings and your own account are not touched. A seller stays signed in with their plan and can open a new store whenever they want.')}</p>
      <p className="kz-safe-note">{t('قبل ما يتمسح، نسخة بتتحفظ، وتقدر ترجّعها من «رجّع آخر مسح» اللي فوق.',
        'A copy is kept before anything goes, and you can bring it back from «Restore the last delete» above.')}</p>
      <label className="kz-wipe-ask">{t('اكتب «امسح السوق» عشان الزرار يفتح', 'Type “امسح السوق” to unlock the button')}
        <input value={wipeWord} onChange={(e) => setWipeWord(e.target.value)} dir="auto" placeholder={t('امسح السوق', 'امسح السوق')} />
      </label>
      <button type="button" className="kz-wipe-btn" disabled={wipeBusy || wipeWord.trim() !== 'امسح السوق'} onClick={doWipe}>
        {wipeBusy ? <><span className="kz-spin" aria-hidden="true" />{t('بيتمسح…', 'Wiping…')}</> : t('امسح السوق خالص', 'Wipe the market for good')}
      </button>
      {wipeMsg && <div className={wipeOk ? 'ok' : 'err'}>{wipeMsg}</div>}
    </div>

    {del && createPortal(<div className="modal" onClick={() => setDel(null)}>
      <div className="sheet dlg kz-del-store" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h3>{t('مسح متجر', 'Delete a store')}: {del.name}</h3>
        <p>{t('ده بيمسح المتجر وكل حاجة عليه: منتجاته، طلباته، شاتاته، مصاريفه، كوبوناته، وتسوياته. المتاجر التانية مش بتتأثر، وحساب صاحب المتجر وباقته بيفضلوا زي ما هما.',
          'This deletes the store and everything on it: its products, orders, chats, expenses, coupons and settlements. The other stores are not touched, and the owner’s account and plan stay as they are.')}</p>
        <p className="kz-safe-note">{t('قبل ما يتمسح، نسخة من المتجر بتتحفظ، وتقدر ترجّعه من «رجّع آخر مسح».',
          'A copy of the store is kept before it goes, and you can bring it back from «Restore the last delete».')}</p>
        <label className="kz-wipe-ask">{t('اكتب اسم المتجر عشان الزرار يفتح', 'Type the store name to unlock the button')}
          <input value={delWord} onChange={(e) => setDelWord(e.target.value)} dir="auto" placeholder={del.name} />
        </label>
        <div className="kz-cf-acts">
          <button type="button" className="kz-cf-no" onClick={() => setDel(null)}>{t('إلغاء', 'Cancel')}</button>
          <button type="button" className="kz-cf-yes" disabled={delBusy || delWord.trim() !== del.name.trim()} onClick={doDeleteStore}>
            {delBusy ? t('بيتمسح…', 'Deleting…') : t('امسح المتجر', 'Delete the store')}
          </button>
        </div>
        {delMsg && <div className="err">{delMsg}</div>}
      </div>
    </div>, document.body)}

    {proof && <div className="kz-zoom" role="dialog" aria-modal="true" onClick={() => setProof(null)}>
      <img src={imgSrc(proof.image)} alt={t('صورة التحويل', 'Transfer receipt')} onClick={(e) => e.stopPropagation()} />
      <button type="button" className="kz-zoom-x" onClick={() => setProof(null)}>{t('إغلاق', 'Close')}</button>
    </div>}
  </section>
}
