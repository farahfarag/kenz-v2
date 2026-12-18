// KENZ-INVOICE: a printable invoice for one order. It opens in its own tab, reads the order with the
// seller's saved login, and prints to A4; "Save as PDF" in the print window is the PDF she sends on.
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './invoice.css'

const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'
const TOKEN = localStorage.getItem('token') || ''
const LANG = localStorage.getItem('sp_lang') === 'en' ? 'en' : 'ar'

type Inv = {
  store: { name: string; slug: string; logo_url: string; description: string; contacts: { p: string; v: string }[]; deposit_info: string; deposit_percent: number }
  order: { id: number; date: string; customer_name: string; customer_phone: string; address: string; status: string; source: string; payment_method: string; payment_status: string; note: string; has_proof: boolean }
  items: { name: string; color: string; quantity: number; unit_price: number; line_total: number }[]
  total: number
  deposit_due: number
}

const AR: Record<string, string> = {
  invoice: 'فاتورة', order: 'طلب', date: 'التاريخ', customer: 'العميلة', phone: 'التليفون', address: 'العنوان',
  item: 'المنتج', qty: 'الكمية', price: 'السعر', line: 'الإجمالي', total: 'الإجمالي',
  payment: 'طريقة الدفع', status: 'حالة الطلب', note: 'ملاحظات', deposit: 'العربون المطلوب', thanks: 'شكراً لتعاملك معنا',
  print: 'طباعة / حفظ PDF', hint: 'من نافذة الطباعة اختاري «Save as PDF» عشان تنزّلي الفاتورة وتبعتيها للعميلة.',
  none: 'مفيش', login: 'افتحي الفاتورة من داخل حسابك على كنز.', loading: 'بجهز الفاتورة...', missing: 'الطلب مش موجود',
}
const EN: Record<string, string> = {
  invoice: 'Invoice', order: 'Order', date: 'Date', customer: 'Customer', phone: 'Phone', address: 'Address',
  item: 'Item', qty: 'Qty', price: 'Price', line: 'Amount', total: 'Total',
  payment: 'Payment', status: 'Order status', note: 'Notes', deposit: 'Deposit due', thanks: 'Thank you for your order',
  print: 'Print / Save PDF', hint: 'In the print window choose "Save as PDF" to download the invoice and send it to the customer.',
  none: 'None', login: 'Open the invoice from inside your Kenz account.', loading: 'Preparing the invoice...', missing: 'Order not found',
}
const T = LANG === 'en' ? EN : AR
const PAY_M: Record<string, string> = { cod: LANG === 'en' ? 'Cash on delivery' : 'الدفع عند الاستلام', deposit: LANG === 'en' ? 'Deposit' : 'عربون', online: LANG === 'en' ? 'Online (demo)' : 'دفع أونلاين (تجريبي)' }
const PAY_S: Record<string, string> = { unpaid: LANG === 'en' ? 'Not paid yet' : 'لسه مدفوعش', deposit_pending: LANG === 'en' ? 'Deposit pending' : 'مستني العربون', deposit_received: LANG === 'en' ? 'Deposit received' : 'العربون وصل', paid: LANG === 'en' ? 'Paid' : 'مدفوع' }
const ST: Record<string, string> = { new: LANG === 'en' ? 'New' : 'جديد', shipped: LANG === 'en' ? 'Shipped' : 'اتشحن', delivered: LANG === 'en' ? 'Delivered' : 'اتسلم', canceled: LANG === 'en' ? 'Canceled' : 'اتلغى' }
const money = (n: number) => `${Math.round(n).toLocaleString('en-US')} ${LANG === 'en' ? 'EGP' : 'ج'}`
const day = (iso: string) => {
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z')
  return isNaN(d.getTime()) ? iso.slice(0, 10) : d.toLocaleDateString(LANG === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn', { year: 'numeric', month: 'long', day: 'numeric' })
}

function Invoice() {
  const [d, setD] = useState<Inv | null>(null)
  const [err, setErr] = useState('')
  const id = new URLSearchParams(location.search).get('order') || ''
  useEffect(() => {
    document.documentElement.lang = LANG
    document.documentElement.dir = LANG === 'en' ? 'ltr' : 'rtl'
    if (!TOKEN) { setErr(T.login); return }
    if (!id) { setErr(T.missing); return }
    fetch(`${BASE}/orders/${id}/invoice`, { headers: { Authorization: `Bearer ${TOKEN}` } })
      .then(async (r) => { if (!r.ok) throw new Error(r.status === 404 ? T.missing : r.status === 401 ? T.login : `HTTP ${r.status}`); return r.json() })
      .then(setD).catch((x) => setErr(x.message))
  }, [])
  return <div className="inv-page">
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
          <div><b>{d.store.name}</b>{d.store.description && <span>{d.store.description}</span>}</div>
        </div>
        <div className="inv-title">
          <h1>{T.invoice}</h1>
          <div className="inv-no">#{d.order.id}</div>
          <div className="inv-date">{T.date}: {day(d.order.date)}</div>
        </div>
      </header>
      <section className="inv-two">
        <div>
          <h3>{T.customer}</h3>
          <div>{d.order.customer_name}</div>
          <div dir="ltr">{d.order.customer_phone}</div>
          <div>{d.order.address}</div>
        </div>
        <div>
          <h3>{T.payment}</h3>
          <div>{PAY_M[d.order.payment_method] ?? d.order.payment_method} · {PAY_S[d.order.payment_status] ?? d.order.payment_status}</div>
          <div>{T.status}: {ST[d.order.status] ?? d.order.status}</div>
          {d.deposit_due > 0 && <div className="inv-dep">{T.deposit}: <b>{money(d.deposit_due)}</b></div>}
        </div>
      </section>
      <table className="inv-table">
        <thead><tr><th>{T.item}</th><th>{T.qty}</th><th>{T.price}</th><th>{T.line}</th></tr></thead>
        <tbody>
          {d.items.map((i, k) => <tr key={k}>
            <td>{i.name}{i.color ? ` · ${i.color}` : ''}</td>
            <td>{i.quantity}</td>
            <td>{money(i.unit_price)}</td>
            <td>{money(i.line_total)}</td>
          </tr>)}
        </tbody>
        <tfoot><tr><td colSpan={3}>{T.total}</td><td>{money(d.total)}</td></tr></tfoot>
      </table>
      {d.order.note && <section className="inv-note"><h3>{T.note}</h3><p>{d.order.note}</p></section>}
      <footer className="inv-foot">
        <span>{T.thanks}</span>
        <span>{d.store.name}{d.store.contacts.length ? ` · ${d.store.contacts.map((c) => c.v).join(' · ')}` : ''}</span>
      </footer>
    </div>}
  </div>
}

createRoot(document.getElementById('root')!).render(<Invoice />)
