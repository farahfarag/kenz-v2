// KENZ-INVOICE: a printable invoice for one order. It opens in its own tab, reads the order with the
// seller's saved login, and prints to A4; "Save as PDF" in the print window is the PDF she sends on.
// KENZ-INVOICE-2: everything about the order on one sheet, spaced out - customer, phone, delivery
// address in its own box, every item, the payment and the deposit - instead of a squeezed table.
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './invoice.css'

const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'
const TOKEN = localStorage.getItem('token') || ''
const LANG = localStorage.getItem('sp_lang') === 'en' ? 'en' : 'ar'
// KENZ-THEME-ALL: the printed sheet follows the theme she picked in the app (Ocean, Warm or the default)
try {
  const th = localStorage.getItem('kz_theme'); const md = localStorage.getItem('kz_mode')
  if (th) document.documentElement.setAttribute('data-theme', th)
  if (md) document.documentElement.setAttribute('data-mode', md)
} catch { /* private mode */ }

type Inv = {
  store: { name: string; slug: string; logo_url: string; description: string; contacts: { p: string; v: string }[]; deposit_info: string; deposit_percent: number }
  order: { id: number; date: string; customer_name: string; customer_phone: string; address: string; status: string; source: string; payment_method: string; payment_status: string; note: string; has_proof: boolean; governorate?: string }
  items: { name: string; color: string; size?: string; quantity: number; unit_price: number; line_total: number }[]
  subtotal?: number
  shipping?: number
  total: number
  deposit_due: number
}

const AR: Record<string, string> = {
  invoice: 'فاتورة', order: 'طلب', date: 'التاريخ', customer: 'العميل', phone: 'التليفون', address: 'العنوان',
  item: 'المنتج', qty: 'الكمية', price: 'السعر', line: 'الإجمالي', total: 'الإجمالي',
  payment: 'طريقة الدفع', status: 'حالة الطلب', note: 'ملاحظات', deposit: 'العربون المطلوب', thanks: 'شكراً لتعاملك معنا',
  print: 'تحميل PDF', hint: 'هتفتح نافذة الطباعة: اختار «Save as PDF» وينزل الملف على جهازك.',
  none: 'مفيش', login: 'افتح الفاتورة من داخل حسابك على كنز.', loading: 'بجهز الفاتورة...', missing: 'الطلب مش موجود',
  details: 'بيانات الطلب', delivery: 'عنوان التوصيل', items_h: 'المنتجات', pay: 'الدفع', subtotal: 'الإجمالي الفرعي',
  shipping: 'الشحن', governorate: 'المحافظة',
  deposit_pct: 'نسبة العربون', deposit_to: 'العربون يتبعت على', proof: 'صورة التحويل', source: 'مصدر الطلب',
  empty_addr: 'مفيش عنوان مسجل على الطلب ده', updated: 'آخر تحديث', store_contacts: 'تواصل مع المتجر',
}
const EN: Record<string, string> = {
  invoice: 'Invoice', order: 'Order', date: 'Date', customer: 'Customer', phone: 'Phone', address: 'Address',
  item: 'Item', qty: 'Qty', price: 'Price', line: 'Amount', total: 'Total',
  payment: 'Payment', status: 'Order status', note: 'Notes', deposit: 'Deposit due', thanks: 'Thank you for your order',
  print: 'Download PDF', hint: 'The print window opens: choose "Save as PDF" and the file lands on your device.',
  none: 'None', login: 'Open the invoice from inside your Kenz account.', loading: 'Preparing the invoice...', missing: 'Order not found',
  details: 'Order details', delivery: 'Delivery address', items_h: 'Items', pay: 'Payment', subtotal: 'Subtotal',
  shipping: 'Delivery', governorate: 'Governorate',
  deposit_pct: 'Deposit percent', deposit_to: 'Send the deposit to', proof: 'Transfer receipt', source: 'Order source',
  empty_addr: 'No address recorded on this order', updated: 'Last update', store_contacts: 'Contact the store',
}
const T = LANG === 'en' ? EN : AR
// KENZ-FIX-53: every way of paying and every state it can be in, written out. A transfer order used to
// print «instapay» raw on the sheet because only cash and deposit were in these two maps.
const PAY_M: Record<string, string> = { cod: LANG === 'en' ? 'Cash on delivery' : 'الدفع عند الاستلام', deposit: LANG === 'en' ? 'Deposit' : 'عربون',
  instapay: LANG === 'en' ? 'InstaPay' : 'إنستاباي', vodafone: LANG === 'en' ? 'Vodafone Cash' : 'فودافون كاش' }
const PAY_S: Record<string, string> = { unpaid: LANG === 'en' ? 'Not paid yet' : 'لسه مدفوعش', deposit_pending: LANG === 'en' ? 'Deposit pending' : 'مستني العربون', deposit_received: LANG === 'en' ? 'Deposit received' : 'العربون وصل', transfer_pending: LANG === 'en' ? 'Waiting for the transfer to be confirmed' : 'مستني تأكيد المبلغ', paid: LANG === 'en' ? 'Paid' : 'مدفوع' }
const ST: Record<string, string> = { new: LANG === 'en' ? 'New' : 'جديد', shipped: LANG === 'en' ? 'Shipped' : 'اتشحن', delivered: LANG === 'en' ? 'Delivered' : 'اتسلم', canceled: LANG === 'en' ? 'Canceled' : 'اتلغى' }
const SRC: Record<string, string> = { website: LANG === 'en' ? 'The website' : 'الموقع', instagram: LANG === 'en' ? 'Instagram' : 'إنستجرام', whatsapp: LANG === 'en' ? 'WhatsApp' : 'واتساب', other: LANG === 'en' ? 'Other' : 'تانية' }
const money = (n: number) => `${Math.round(n).toLocaleString('en-US')} ${LANG === 'en' ? 'EGP' : 'ج.م'}`
const day = (iso: string) => {
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z')
  // the isolate marks keep "20 ديسمبر 2026" from flipping around inside the RTL page
  return isNaN(d.getTime()) ? iso.slice(0, 10) : '\u2068' + d.toLocaleDateString(LANG === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn', { year: 'numeric', month: 'long', day: 'numeric' }) + '\u2069'
}

function Field({ k, v, ltr }: { k: string; v: React.ReactNode; ltr?: boolean }) {
  return <div className="inv-field"><span>{k}</span><b dir={ltr ? 'ltr' : undefined}>{v}</b></div>
}

function Invoice() {
  const [d, setD] = useState<Inv | null>(null)
  const [err, setErr] = useState('')
  const id = new URLSearchParams(location.search).get('order') || ''
  // KENZ-FIX-52: the buyer opens the same sheet from the tracking page. Their copy is handed over in
  // sessionStorage (the phone that proves the order is theirs never goes into the address bar), and it
  // is printed exactly like the seller's copy.
  const pub = new URLSearchParams(location.search).get('pub') === '1'
  useEffect(() => {
    document.documentElement.lang = LANG
    document.documentElement.dir = LANG === 'en' ? 'ltr' : 'rtl'
    document.title = `${T.invoice} · Kenz`
    if (pub) {
      // KENZ-FIX-53: the tracking page opens this tab before it has the answer, so the sheet waits a
      // few seconds for it instead of giving up on the first look.
      let tries = 0
      let stop = false
      const look = () => {
        if (stop) return
        try {
          const raw = localStorage.getItem('kz_invoice_' + id)
          if (raw) { setD(JSON.parse(raw)); localStorage.removeItem('kz_invoice_' + id); return }
        } catch { /* private mode: fall through to the message */ }
        if (++tries > 75) { setErr(T.missing); return }
        setTimeout(look, 200)
      }
      look()
      return () => { stop = true }
    }
    if (!TOKEN) { setErr(T.login); return }
    if (!id) { setErr(T.missing); return }
    fetch(`${BASE}/orders/${id}/invoice`, { headers: { Authorization: `Bearer ${TOKEN}` } })
      .then(async (r) => { if (!r.ok) throw new Error(r.status === 404 ? T.missing : r.status === 401 ? T.login : `HTTP ${r.status}`); return r.json() })
      .then(setD).catch((x) => setErr(x.message))
  }, [])
  // KENZ-FIX-16: the page carries its language, so the phone-width table rules can fix English
  // (where "850 EGP" is wider than an Arabic "850 ج") without touching the Arabic sheet.
  return <div className={'inv-page inv-' + LANG}>
    <div className="inv-bar">
      <button className="inv-btn" onClick={() => window.print()} disabled={!d}>{T.print}</button>
      <span>{T.hint}</span>
    </div>
    {err && <div className="inv-err">{err}</div>}
    {!d && !err && <div className="inv-err">{T.loading}</div>}
    {d && <div className="inv-sheet">
      <header className="inv-head">
        <div className="inv-store">
          {d.store.logo_url ? <img src={d.store.logo_url} alt="" /> : <div className="inv-logo-ph">{d.store.name.slice(0, 1)}</div>}
          <div className="inv-store-t"><b>{d.store.name}</b>{d.store.description && <span>{d.store.description}</span>}</div>
        </div>
        <div className="inv-title">
          <h1>{T.invoice}</h1>
          <div className="inv-no">#{d.order.id}</div>
          <div className="inv-date">{day(d.order.date)}</div>
        </div>
      </header>

      <section className="inv-grid">
        <div className="inv-box">
          <h3>{T.customer}</h3>
          <Field k={LANG === 'en' ? 'Name' : 'الاسم'} v={d.order.customer_name || '—'} />
          <Field k={T.phone} v={d.order.customer_phone || '—'} ltr />
        </div>
        <div className="inv-box">
          <h3>{T.details}</h3>
          <Field k={T.status} v={ST[d.order.status] ?? d.order.status} />
          <Field k={T.source} v={SRC[d.order.source] ?? d.order.source} />
        </div>
      </section>

      <section className="inv-addr">
        <h3>{T.delivery}</h3>
        {d.order.governorate && <div className="inv-line"><span>{T.governorate}</span><b>{d.order.governorate}</b></div>}
        <p>{d.order.address || T.empty_addr}</p>
      </section>

      <section className="inv-pay">
        <h3>{T.pay}</h3>
        <div className="inv-pay-row">
          <Field k={T.payment} v={PAY_M[d.order.payment_method] ?? d.order.payment_method} />
          <Field k={LANG === 'en' ? 'Payment status' : 'حالة الدفع'}
            v={d.order.status === 'canceled' ? (LANG === 'en' ? 'Cancelled' : 'ملغي') : (PAY_S[d.order.payment_status] ?? d.order.payment_status)} />
          {d.deposit_due > 0 && <Field k={T.deposit} v={money(d.deposit_due)} />}
          {d.deposit_due > 0 && <Field k={T.deposit_pct} v={`${d.store.deposit_percent}%`} />}
        </div>
        {d.order.payment_method === 'deposit' && d.store.deposit_info && <div className="inv-line">
          <span>{T.deposit_to}</span><b dir="ltr">{d.store.deposit_info}</b></div>}
        {d.order.has_proof && <div className="inv-line"><span>{T.proof}</span><b>{LANG === 'en' ? 'Attached to the order' : 'مرفوعة مع الطلب'}</b></div>}
      </section>

      <section className="inv-items">
        <h3>{T.items_h}</h3>
        <table className="inv-table">
          <thead><tr><th>{T.item}</th><th>{T.qty}</th><th>{T.price}</th><th>{T.line}</th></tr></thead>
          <tbody>
            {d.items.map((i, k) => <tr key={k}>
              <td>{i.name}{i.color ? <span className="inv-color"> ({i.color})</span> : ''}{i.size ? <span className="inv-color"> · {i.size}</span> : ''}</td>
              <td>{i.quantity}</td>
              <td>{money(i.unit_price)}</td>
              <td>{money(i.line_total)}</td>
            </tr>)}
          </tbody>
        </table>
        {(d.shipping ?? 0) > 0 && <div className="inv-total inv-sub"><span>{T.shipping}</span><b>{money(d.shipping!)}</b></div>}
        <div className="inv-total"><span>{T.total}</span><b>{money(d.total)}</b></div>
      </section>

      {d.order.note && <section className="inv-note"><h3>{T.note}</h3><p>{d.order.note}</p></section>}

      <footer className="inv-foot">
        <div>
          <b>{T.thanks}</b>
          {d.store.contacts.length > 0 && <div className="inv-contacts">{T.store_contacts}: {d.store.contacts.map((c) => c.v).join(' · ')}</div>}
        </div>
        <div className="inv-brand">Kenz</div>
      </footer>
    </div>}
  </div>
}

createRoot(document.getElementById('root')!).render(<Invoice />)
