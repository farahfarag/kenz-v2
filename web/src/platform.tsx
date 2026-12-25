import { useEffect, useState } from 'react'
import { api } from './api'
import { egp } from './shared'
import { useLang } from './i18n'
import { Icon } from './theme'

/** KENZ-COMMISSION: the platform's own page - what Kenz earns from the market, and nothing else.
 *  It is for the owner's accounts only (the list lives in api/.env as PLATFORM_OWNER_EMAILS). The
 *  server answers "not found" to everyone else, so a seller cannot open it even with the address,
 *  and the commission never appears on a seller's screen. */

type Row = { id: number; store_name: string; customer_name: string; created_at: string; status: string
  source: string; total: number; percent: number; commission: number; market: boolean; counted: boolean }
type Summary = { percent: number; currency: string; total: number; this_month: number
  orders_count: number; stores_count: number; rows: Row[] }

const STATUS_AR: Record<string, string> = { new: 'جديد', shipped: 'اتشحن', delivered: 'اتسلّم', canceled: 'ملغي' }
const STATUS_EN: Record<string, string> = { new: 'New', shipped: 'Shipped', delivered: 'Delivered', canceled: 'Canceled' }

export function PlatformPage() {
  const ar = useLang() !== 'en'
  const [d, setD] = useState<Summary | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    api<Summary>('/platform/summary').then(setD).catch((x) => setErr((x as Error).message))
  }, [])
  const t = (a: string, e: string) => (ar ? a : e)
  // KENZ-DEMO-MARKET: four Damietta shops so a first merchant does not land on an empty market
  const [demoBusy, setDemoBusy] = useState(false)
  const [demoMsg, setDemoMsg] = useState('')
  async function demo(method: 'POST' | 'DELETE') {
    if (demoBusy) return
    if (method === 'DELETE' && !confirm(t('تمسح المتاجر التجريبية كلها؟', 'Remove all the demo shops?'))) return
    setDemoBusy(true); setDemoMsg('')
    try {
      const r = await api<{ stores: number; products?: number }>('/platform/demo-market', method)
      setDemoMsg(method === 'POST'
        ? t(`تم: ${r.stores} متجر جديد و${r.products ?? 0} منتج.`, `Done: ${r.stores} new shops and ${r.products ?? 0} products.`)
        : t(`اتمسح ${r.stores} متجر تجريبي.`, `${r.stores} demo shops removed.`))
    } catch (x) { setDemoMsg((x as Error).message) } finally { setDemoBusy(false) }
  }

  if (err) return <section><div className="card"><div className="err">{err}</div></div></section>
  if (!d) return <div className="kz-boot" aria-busy="true" />

  return <section className="kz-platform">
    <div className="card kz-plat-hero">
      <div>
        <div className="muted kz-plat-kicker">{t('عمولة كنز على السوق', 'Kenz commission on the market')}</div>
        <div className="kz-plat-total">{egp(d.total)}</div>
        <div className="muted">{t(`من ${d.orders_count} طلب سوق عند ${d.stores_count} متجر`, `from ${d.orders_count} market orders across ${d.stores_count} stores`)}</div>
      </div>
      <div className="kz-plat-rate"><b>{d.percent}%</b><span>{t('النسبة الحالية', 'Current rate')}</span></div>
    </div>

    <div className="card kz-demo-market">
      <div>
        <b>{t('السوق التجريبي', 'The demo market')}</b>
        <p className="muted">{t('أربع متاجر دمياط (أثاث، كتان، هدوم، حلويات) بمنتجات وأسعار وصور، عشان أول تاجر يفتح السوق يلاقي حاجة. كلهم مكتوب عليهم «متجر تجريبي» وبيتمسحوا بزرار واحد.', 'Four Damietta shops (furniture, linen, clothes, sweets) with products, prices and pictures, so the first merchant finds a market that is not empty. Each one says it is a demo, and one button takes them all away.')}</p>
      </div>
      <div className="kz-demo-acts">
        <button className="primary" disabled={demoBusy} onClick={() => demo('POST')}>{demoBusy ? '...' : t('املا السوق', 'Fill the market')}</button>
        <button className="btn-sm danger" disabled={demoBusy} onClick={() => demo('DELETE')}>{t('امسح التجريبي', 'Remove the demo')}</button>
      </div>
      {demoMsg && <div className="muted kz-demo-msg">{demoMsg}</div>}
    </div>

    <div className="kpis kz-plat-kpis">
      <div className="kpi"><i className="ic green"><Icon name="trend" size={22} /></i><div><b>{egp(d.this_month)}</b><span>{t('الشهر ده', 'This month')}</span></div></div>
      <div className="kpi"><i className="ic blue"><Icon name="list" size={22} /></i><div><b>{d.orders_count}</b><span>{t('طلبات السوق', 'Market orders')}</span></div></div>
      <div className="kpi"><i className="ic purple"><Icon name="shop" size={22} /></i><div><b>{d.stores_count}</b><span>{t('متاجر عليها عمولة', 'Stores with commission')}</span></div></div>
    </div>

    <div className="card">
      <div className="card-head">
        <h3>{t('الطلبات وعمولة كل طلب', 'Orders and each order’s commission')}</h3>
        <span className="muted">{t('الصفحة دي ليك لوحدك', 'This page is yours only')}</span>
      </div>
      {d.rows.length === 0
        ? <p className="muted">{t('مفيش طلبات لسه.', 'No orders yet.')}</p>
        : <div className="tbl tbl-plat">
          <div className="tbl-h"><span>{t('الطلب', 'Order')}</span><span>{t('الإجمالي', 'Total')}</span><span>{t('النسبة', 'Rate')}</span><span>{t('العمولة', 'Commission')}</span></div>
          {d.rows.map((r) => <div key={r.id} className={'tbl-r' + (r.counted ? '' : ' kz-plat-off')}>
            <span className="kz-plat-who">
              <b>#{r.id} {r.customer_name}</b>
              <small>{r.store_name} · {r.created_at.slice(0, 10)}</small>
            </span>
            <span className="num">{egp(r.total)}</span>
            <span className="num kz-plat-pct">{r.market ? `${r.percent}%` : '—'}</span>
            <span className="num">
              {r.market ? egp(r.commission) : <span className="muted">{t('مش طلب سوق', 'not a market order')}</span>}
              {r.market && !r.counted && <small className="muted"> · {ar ? STATUS_AR[r.status] : STATUS_EN[r.status]}</small>}
            </span>
          </div>)}
        </div>}
      <p className="muted kz-plat-note">{t('العمولة بتتحسب على طلبات السوق بس، وبتتسجل بنسبة اليوم اللي الطلب اتعمل فيه، فلو النسبة اتغيرت بعدين الطلبات القديمة بتفضل زي ما هي. الطلبات اللي التاجر بيسجلها بنفسه من انستجرام أو واتساب مش عليها عمولة، والطلب الملغي مش بيدخل في الإجمالي.',
        'Commission is on market orders only, recorded at the rate of the day the order was placed, so changing the rate later leaves old orders as they are. Orders the seller records themselves from Instagram or WhatsApp carry none, and a canceled order is not counted in the total.')}</p>
    </div>
  </section>
}
