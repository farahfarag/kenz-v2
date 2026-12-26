import { useEffect, useState } from 'react'
import { api } from './api'
import { Icon } from './theme'
import { t } from './i18n'

/** KENZ-COUPON: the seller's own discount codes.
 *  Until now the cart had a code box and the only working code was written in the server's code, so a
 *  customer could find a field that no seller could fill. This is the screen that fills it.
 *  A code belongs to one store, comes off that store's goods only (never the delivery), and its
 *  percent is read when the order is placed, so changing a code never rewrites an order already made. */

type CouponT = { id: number; code: string; percent: number; active: boolean; uses: number; created_at: string }

export function Coupons() {
  const [rows, setRows] = useState<CouponT[] | null>(null)
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState('')
  const [percent, setPercent] = useState('10')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const load = () => api<CouponT[]>('/coupons').then(setRows).catch((x) => setErr((x as Error).message))
  useEffect(() => { load() }, [])

  async function add(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      await api('/coupons', 'POST', { code: code.trim(), percent: Number(percent) })
      setCode(''); setPercent('10'); setOpen(false); await load()
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }

  async function toggle(c: CouponT) {
    setErr('')
    try { await api(`/coupons/${c.id}`, 'PATCH', { active: !c.active }); await load() }
    catch (x) { setErr((x as Error).message) }
  }

  async function drop(c: CouponT) {
    setErr('')
    try { await api(`/coupons/${c.id}`, 'DELETE'); await load() }
    catch (x) { setErr((x as Error).message) }
  }

  const on = (rows ?? []).filter((c) => c.active).length

  return <section className="kz-cps">
    <div className="kz-cps-head">
      <div>
        <p className="kz-cps-lead">{t('كود بتعمله بنفسك، والعميل بيكتبه في السلة فياخد خصم. الخصم على منتجات متجرك بس، وبيتحسب قبل الشحن.')}</p>
      </div>
      <button className="primary" onClick={() => setOpen((v) => !v)}>{open ? t('إلغاء') : `+ ${t('كوبون جديد')}`}</button>
    </div>

    {open && <form onSubmit={add} className="card kz-cp-form">
      <label>{t('الكود')}
        <input required value={code} dir="ltr" placeholder="مثال SALE20" maxLength={20}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))} />
      </label>
      <label>{t('نسبة الخصم')}
        <input required type="number" min={1} max={90} value={percent} dir="ltr" onChange={(e) => setPercent(e.target.value)} />
      </label>
      <button className="primary" disabled={busy || code.trim().length < 2}>{busy ? '...' : t('اعمل الكود')}</button>
      <div className="muted kz-cp-hint">{t('حروف وأرقام إنجليزي، من غير مسافات. الكود لازم يكون جديد على كنز كله.')}</div>
      {err && <div className="err kz-cp-err">{err}</div>}
    </form>}

    {!open && err && <div className="err">{err}</div>}

    {rows && rows.length === 0 && <div className="card kz-cp-empty">
      <span className="xp-ring"><Icon name="tag" size={26} /></span>
      <b>{t('لسه مفيش كوبونات')}</b>
      <p>{t('اعمل كود لأول عرض: خصم ١٠٪ على أول طلب، أو كود لأصحابك على انستجرام.')}</p>
      <button className="primary" onClick={() => setOpen(true)}>+ {t('أول كوبون')}</button>
    </div>}

    {rows && rows.length > 0 && <>
      <div className="kz-cps-sum">{on} {t('كود شغال من')} {rows.length}</div>
      <div className="card kz-cps-list">
        {rows.map((c) => <div key={c.id} className={'kz-cp-row' + (c.active ? '' : ' off')}>
          <div className="kz-cp-code"><span dir="ltr">{c.code}</span></div>
          <div className="kz-cp-pct"><b>{c.percent}%</b><span>{t('خصم')}</span></div>
          <div className="kz-cp-uses"><b>{c.uses}</b><span>{t('مرة مستخدم')}</span></div>
          <div className="kz-cp-acts">
            <button type="button" className={'btn-sm' + (c.active ? '' : ' primary')} onClick={() => toggle(c)}>
              {c.active ? t('وقّفه') : t('شغّله')}
            </button>
            <button type="button" className="btn-sm danger" onClick={() => drop(c)}>{t('امسح')}</button>
          </div>
        </div>)}
      </div>
    </>}
  </section>
}
