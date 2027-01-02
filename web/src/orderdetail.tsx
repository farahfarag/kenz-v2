// KENZ-ORDER-VIEW: one order opened as a window of its own - customer, phone, address, items,
// payment, deposit and note in one place, instead of a row that only shows a summary.
import { useEffect, useState } from 'react'
import { t, getLang } from './i18n'
import { egp, STATUS, SOURCE, PAYM, PAYS, imgSrc, type OrderT } from './shared'
import { OrderThread } from './orderchat'  // KENZ-ORDER-CHAT

const day = (iso: string) => {
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z')
  if (isNaN(d.getTime())) return iso.slice(0, 10)
  const loc = getLang() === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn'
  // a written month cannot be read backwards, and the isolate marks keep the numbers in order
  const date = d.toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' })
  const time = d.toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' })
  return '\u2068' + date + '\u2069 · \u2068' + time + '\u2069'
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="kz-od-row"><span>{k}</span><b>{v}</b></div>
}

// KENZ-FIX-50: one press on the order writes the customer a WhatsApp message with the order number,
// what is in it, the total and the address, and asks them to confirm - the cheapest way to stop a
// fake cash-on-delivery order before it ships. The number is the one on the order; a local Egyptian
// number is turned into its international form, which is what wa.me needs.
function waConfirm(o: OrderT, pname: (id: number) => string): string {
  const phone = (o.customer_phone || '').replace(/\D/g, '').replace(/^0+/, '20')
  const items = (o.items ?? []).map((i) => {
    const nm = (i.name || '').trim() || pname(i.product_id)
    const bits = [i.color ? `لون ${i.color}` : '', i.size ? `مقاس ${i.size}` : ''].filter(Boolean).join('، ')
    return `${nm}${bits ? ` (${bits})` : ''} × ${i.quantity}`
  }).join('، ')
  const lines = [
    `أهلاً ${o.customer_name || ''}، طلبك #${o.id} من Kenz اتسجل.`.replace('  ', ' '),
    items ? `الطلب: ${items}.` : '',
    `الإجمالي: ${egp(o.total)}${(o.shipping_fee ?? 0) > 0 ? ` (منها شحن ${egp(o.shipping_fee!)})` : ''}.`,
    o.address ? `العنوان: ${o.address}.` : '',
    'ممكن تأكد الطلب بكلمة «تمام»؟ ولو حصل تغيير في العنوان قولّي.',
    `وتقدر تتابع حالة الطلب في أي وقت من ${location.origin}/track`,
  ].filter(Boolean)
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`
}

export function OrderDetail({ o, pname, onClose, onPay, onStatus, onInvoice, onZoom, onDelete }: {
  o: OrderT
  pname: (id: number) => string
  onClose: () => void
  onPay: (status: string) => void
  onStatus: (status: string) => void
  onInvoice: () => void
  onZoom: (src: string) => void
  onDelete: () => void
}) {
  const [copied, setCopied] = useState('')
  const [chat, setChat] = useState(false)   // KENZ-ORDER-CHAT: talking to the buyer about this order
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = before }
  }, [onClose])

  function copy(what: 'phone' | 'address') {
    const v = what === 'phone' ? o.customer_phone : o.address
    if (!v) return
    const done = () => { setCopied(what); window.setTimeout(() => setCopied(''), 1600) }
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(v).then(done).catch(() => {})
    else {
      const a = document.createElement('textarea'); a.value = v; document.body.appendChild(a); a.select()
      try { document.execCommand('copy'); done() } catch { /* nothing to do */ }
      document.body.removeChild(a)
    }
  }

  const pm = o.payment_method ?? 'cod'
  const ps = o.payment_status ?? 'unpaid'
  const open = o.status !== 'canceled'
  return <div className="kz-od-bg" role="dialog" aria-modal="true" aria-label={t('تفاصيل الطلب')} onClick={onClose}>
    <div className="kz-od" dir="rtl" onClick={(e) => e.stopPropagation()}>
      <header className="kz-od-head">
        <div>
          <h2>{t('طلب')} <span className="kz-od-no">#{o.id}</span></h2>
          <div className="kz-od-when">{day(o.created_at)}</div>
        </div>
        <button type="button" className="kz-od-x" onClick={onClose} aria-label={t('إغلاق')}>
          <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={2}
            strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </header>

      <div className="kz-od-badges">
        <span className={'badge ' + o.status}>{STATUS[o.status] ?? o.status}</span>
        <span className={'badge pay-' + ps}>{PAYS[ps] ?? ps}</span>
        <span className="kz-od-src">{SOURCE[o.source] ?? o.source}</span>
      </div>

      <section className="kz-od-sec">
        <h3>{t('بيانات العميل')}</h3>
        <Row k={t('الاسم')} v={o.customer_name || '—'} />
        <div className="kz-od-row">
          <span>{t('التليفون')}</span>
          <b>
            {o.customer_phone
              ? <a dir="ltr" href={`tel:${o.customer_phone.replace(/[^\d+]/g, '')}`}>{o.customer_phone}</a>
              : '—'}
            {o.customer_phone && <button type="button" className="kz-od-copy" onClick={() => copy('phone')}>{copied === 'phone' ? t('اتنسخ') : t('نسخ')}</button>}
          </b>
        </div>
        <div className="kz-od-addr">
          <div className="kz-od-addr-h">
            <span>{t('عنوان التوصيل')}</span>
            {o.address && <button type="button" className="kz-od-copy" onClick={() => copy('address')}>{copied === 'address' ? t('اتنسخ') : t('نسخ')}</button>}
          </div>
          {o.governorate && <div className="kz-od-gov">{t('المحافظة')}: <b>{o.governorate}</b></div>}
          <p>{o.address || t('مفيش عنوان مسجل على الطلب ده')}</p>
        </div>
      </section>

      <section className="kz-od-sec">
        <h3>{t('الدفع')}</h3>
        <Row k={t('طريقة الدفع')} v={PAYM[pm] ?? pm} />
        <Row k={t('حالة الدفع')} v={PAYS[ps] ?? ps} />
        {/* KENZ-FIX-40: the commission is hers alone (owner page /platform), so the seller's order
            window no longer shows it either. */}
        {!!o.deposit_due && o.deposit_due > 0 && <Row k={t('العربون المطلوب')} v={egp(o.deposit_due)} />}
        {pm === 'deposit' && o.deposit_info && <Row k={t('العربون يتبعت على')} v={<span dir="ltr">{o.deposit_info}</span>} />}
        {/* KENZ-TRANSFER: the buyer says they transferred; the money counts when she confirms it */}
        {ps === 'transfer_pending' && <div className="note kz-tr-wait">{o.has_proof
          ? t('العميل بيقول إنه حوّل. بص على صورة التحويل اللي تحت، ولو الفلوس وصلت اضغط «استلمت المبلغ» من قايمة الطلبات عشان الطلب يبقى مدفوع.')
          : t('العميل بيقول إنه حوّل من غير صورة تحويل. بص على الحساب، ولو الفلوس وصلت اضغط «استلمت المبلغ» من قايمة الطلبات عشان الطلب يبقى مدفوع.')}</div>}
        {o.has_proof && o.payment_proof && <div className="kz-od-proof">
          <button type="button" onClick={() => onZoom(imgSrc(o.payment_proof))}>
            <img src={imgSrc(o.payment_proof)} alt={t('صورة التحويل')} loading="lazy" />
            <span>{t('صورة التحويل')}</span>
          </button>
        </div>}
      </section>

      <section className="kz-od-sec">
        <h3>{t('المنتجات')}</h3>
        <table className="kz-od-tbl">
          <thead><tr><th>{t('المنتج')}</th><th>{t('الكمية')}</th><th>{t('السعر')}</th><th>{t('الإجمالي')}</th></tr></thead>
          <tbody>
            {o.items.map((i, k) => <tr key={k}>
              <td>{(i.name || '').trim() || pname(i.product_id)}{i.color ? <span className="kz-od-color"> ({i.color})</span> : ''}{i.size ? <span className="kz-od-color"> · {i.size}</span> : ''}</td>
              <td>{i.quantity}</td>
              <td>{egp(i.unit_price)}</td>
              <td>{egp(i.unit_price * i.quantity)}</td>
            </tr>)}
          </tbody>
        </table>
        {(o.shipping_fee ?? 0) > 0 && <div className="kz-od-total kz-od-sub"><span>{t('الشحن')}</span><b>{egp(o.shipping_fee!)}</b></div>}
        <div className="kz-od-total"><span>{t('الإجمالي')}</span><b>{egp(o.total)}</b></div>
      </section>

      {o.note && <section className="kz-od-sec">
        <h3>{t('ملاحظات')}</h3>
        <p className="kz-od-note">{o.note}</p>
      </section>}

      <footer className="kz-od-acts">
        {open && ps !== 'paid' && <>
          {pm === 'deposit' && ps === 'deposit_pending' && <button type="button" className="btn-sm" onClick={() => onPay('deposit_received')}>{t('وصل العربون')}</button>}
          <button type="button" className="btn-sm" onClick={() => onPay('paid')}>{t('اتدفع')}</button>
        </>}
        {o.status === 'new' && <button type="button" className="btn-sm" onClick={() => onStatus('shipped')}>{t('اتشحن')}</button>}
        {open && o.status !== 'delivered' && <button type="button" className="btn-sm" onClick={() => onStatus('delivered')}>{t('اتسلم')}</button>}
        {open && o.status !== 'delivered' && <button type="button" className="btn-sm danger" onClick={() => onStatus('canceled')}>{t('إلغاء')}</button>}
        {o.customer_phone && <a className="btn-sm kz-od-wa" href={waConfirm(o, pname)} target="_blank" rel="noreferrer"
          title={t('رسالة واتساب جاهزة بتأكيد الطلب')}>{t('تأكيد على واتساب')}</a>}
        <button type="button" className="btn-sm" onClick={() => setChat(true)}>{t('اتواصل مع العميل')}</button>
        <button type="button" className="btn-sm kz-od-inv" onClick={onInvoice}>{t('فاتورة PDF')}</button>
        <button type="button" className="btn-sm danger kz-od-del" onClick={onDelete}>{t('مسح الاوردر')}</button>
      </footer>
      {chat && <OrderThread orderId={o.id} withName={o.customer_name} onClose={() => setChat(false)} />}
    </div>
  </div>
}
