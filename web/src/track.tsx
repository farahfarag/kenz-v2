// KENZ-FIX-50: the customer's tracking page (/track).
//
// The buyer types the order number and the phone number they ordered with, and sees where the order
// is: اتسجل → اتشحن → اتسلم. Both are needed, and the server only answers when the two match the
// order, so nobody can walk the numbers and read other people's orders. Nothing private comes back:
// no address, no phone, only what the buyer already knows and the store's own name.
import { useState } from 'react'
import { api } from './api'
import { Icon } from './theme'
import { t, getLang } from './i18n'
import { egp } from './shared'

type Tracked = {
  id: number; status: string; created_at: string; status_updated_at: string
  store_name: string; store_slug: string; governorate: string; shipping_fee: number
  payment_method: string; payment_status: string
  items: { name: string; quantity: number; price: number; color: string; size?: string }[]
}

const STEPS: [string, string, string][] = [
  ['new', 'اتسجل', 'Placed'],
  ['shipped', 'اتشحن', 'Shipped'],
  ['delivered', 'اتسلم', 'Delivered'],
]

const day = (iso: string) => {
  if (!iso) return ''
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z')
  if (isNaN(d.getTime())) return iso.slice(0, 10)
  const loc = getLang() === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn'
  return '\u2068' + d.toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' }) + '\u2069'
}

export function Track({ onMarket }: { onMarket: () => void }) {
  const ar = getLang() !== 'en'
  const [id, setId] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [d, setD] = useState<Tracked | null>(null)
  const [invBusy, setInvBusy] = useState(false)
  // KENZ-FIX-53: what went wrong on the invoice itself, shown right under its button
  const [invErr, setInvErr] = useState('')

  async function look(e?: React.FormEvent) {
    e?.preventDefault()
    if (busy) return
    setErr(''); setInvErr(''); setD(null); setBusy(true)
    try {
      const got = await api<Tracked>(`/public/track?order=${encodeURIComponent(id.trim())}&phone=${encodeURIComponent(phone.trim())}`, 'GET', undefined, true)
      setD(got)
    } catch (x) {
      const m = (x as Error).message || ''
      setErr(/404/.test(m) ? t('مفيش طلب بالرقم والموبايل دول. راجع الرقم اللي طلبت بيه.') : (m || t('حصلت مشكلة، جرّب تاني')))
    } finally { setBusy(false) }
  }

  // KENZ-FIX-52: the buyer's copy of the invoice. It is fetched with the same order number and phone
  // that got this page its answer, and printed by the same sheet the seller uses.
  // KENZ-FIX-53: the tab is opened first, inside the click itself. A browser only lets a click open a
  // tab while the click is still fresh, and asking the server first spent that permission, so the tab
  // never opened at all. The invoice page now waits a few seconds for the answer to be handed to it.
  async function openInvoice() {
    if (!d || invBusy) return
    const url = `/invoice.html?order=${d.id}&pub=1`
    let tab: Window | null = null
    try { tab = window.open(url, '_blank') } catch { tab = null }
    setInvErr(''); setInvBusy(true)
    try {
      const inv = await api(`/public/invoice?order=${encodeURIComponent(id.trim())}&phone=${encodeURIComponent(phone.trim())}`, 'GET', undefined, true)
      // the copy is handed over in localStorage under this order's own key, and the invoice page clears it
      // as it reads it, so the phone that proves the order never goes into the address bar
      try { localStorage.setItem('kz_invoice_' + d.id, JSON.stringify(inv)) } catch { /* private mode */ }
      if (!tab) location.href = url   // a browser that refused the tab still gets the sheet, in this one
    } catch (x) {
      try { tab?.close() } catch { /* it is already gone */ }
      setInvErr((x as Error).message || t('الفاتورة مش متاحة دلوقتي'))
    } finally { setInvBusy(false) }
  }

  const step = d ? STEPS.findIndex(([k]) => k === d.status) : -1
  const canceled = d?.status === 'canceled'

  return <div className="kz-track" dir={ar ? 'rtl' : 'ltr'}>
    <header className="kz-track-top">
      <button type="button" className="link logo dark" onClick={onMarket}><Icon name="cart" size={18} /> Kenz Market</button>
    </header>
    <main className="kz-track-in">
      <h1>{t('تتبّع طلبك')}</h1>
      <p className="muted">{t('اكتب رقم الطلب ورقم الموبايل اللي طلبت بيه، وهتشوف الطلب وصل لفين.')}</p>
      <form className="card kz-track-form" onSubmit={look}>
        <label>{t('رقم الطلب')}<input dir="ltr" inputMode="numeric" value={id} onChange={(e) => setId(e.target.value)} placeholder="123" required /></label>
        <label>{t('رقم الموبايل')}<input dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01xxxxxxxxx" required /></label>
        {err && <div className="err">{err}</div>}
        <button className="primary" disabled={busy}>{busy ? '...' : t('اعرف حالة الطلب')}</button>
      </form>

      {d && <section className="card kz-track-res">
        <div className="kz-track-head">
          <div>
            <h2>{t('طلب')} #{d.id}</h2>
            <p className="muted">{d.store_name}{d.created_at ? ` · ${day(d.created_at)}` : ''}</p>
          </div>
          {canceled && <span className="kz-track-cancel">{t('ملغي')}</span>}
        </div>

        {!canceled && <ol className="kz-track-steps">
          {STEPS.map(([k, arName, enName], i) => <li key={k} className={'kz-track-step' + (i <= step ? ' on' : '') + (i === step ? ' now' : '')}>
            <span className="kz-track-dot" aria-hidden="true">{i < step ? '✓' : i + 1}</span>
            <b>{ar ? arName : enName}</b>
            {i === step ? <small>{day(d.status_updated_at || d.created_at)}</small> : null}
          </li>)}
        </ol>}

        <div className="kz-track-items">
          {d.items.map((i, k) => <div key={k} className="row line">
            <span>{i.name}{[i.color, i.size].filter(Boolean).map((x) => ` · ${x}`).join('')}</span>
            <span className="muted">× {i.quantity}</span>
            <b>{egp(i.price * i.quantity)}</b>
          </div>)}
        </div>
        {d.shipping_fee > 0 && <div className="row line"><span>{t('الشحن')}{d.governorate ? ` · ${d.governorate}` : ''}</span><b>{egp(d.shipping_fee)}</b></div>}
        <div className="kz-track-total"><span>{t('الإجمالي')}</span><b>{egp(d.items.reduce((a, i) => a + i.price * i.quantity, 0) + (d.shipping_fee || 0))}</b></div>
        <button type="button" className="primary kz-track-inv" onClick={openInvoice} disabled={invBusy}>
          {invBusy ? '...' : t('حمّل الفاتورة')}
        </button>
        {invErr && <div className="err kz-track-inv-err">{invErr}</div>}
        <p className="muted kz-track-note">{t('أي تعديل في الطلب بيتفق عليه مع المتجر نفسه.')}</p>
      </section>}
    </main>
  </div>
}
