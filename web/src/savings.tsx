// KENZ-SAVINGS: the «وفّر أكتر» card. The numbers come from /advisor/savings, which is the same code
// the cat answers a saving question with - one place computes the advice, so the card and the chat can
// never say two different things. Every line is the seller's own rows: her expenses, her costs, her
// prices, her stock. Nothing here is a made-up figure and nothing is a promise.
import { useEffect, useState } from 'react'
import { api } from './api'
import { egp } from './shared'
import { getLang } from './i18n'
import { Icon } from './theme'

type Bi = { ar: string; en: string }
export type Finding = { kind: string; title: Bi; detail: Bi; amount: number; save_monthly: number
  products?: { name: string; price?: number; target?: number; margin?: number; quantity?: number; money?: number }[] }
type Savings = { days: number; window: { sales: number; cost_of_goods: number; expenses: number; net_profit: number; orders: number }
  findings: Finding[]; save_monthly: number; dead_money: number; note: Bi }

export function SavingsCard({ onUpgrade, allowed }: { onUpgrade: () => void; allowed: boolean }) {
  const lang = getLang()
  const L = (b: Bi) => (b ? b[lang] : '')
  // the card's own words, in both languages, so English mode never shows an Arabic sentence
  const T = (ar: string, en: string) => (lang === 'en' ? en : ar)
  const [d, setD] = useState<Savings | null>(null)
  const [err, setErr] = useState('')
  const [open, setOpen] = useState(false)
  useEffect(() => { if (allowed) api<Savings>('/advisor/savings').then(setD).catch((x) => setErr((x as Error).message)) }, [allowed])
  if (!allowed) {
    return <div className="card kz-lockedcard kz-save" role="button" tabIndex={0} onClick={onUpgrade} aria-label={T('وفّر أكتر — متاح في PRO', 'Save more — PRO')}>
      <div className="card-head"><h3><Icon name="trend" size={16} /> {T('وفّر أكتر', 'Save more')}</h3></div>
      <div className="kz-lc-lock"><Icon name="lock" size={14} /> {T('متاح في PRO', 'On PRO')}</div>
      <p className="muted">{T('من مصاريفك وتكاليفك وأسعارك، نقولك فين الفلوس بتروح وإيه اللي ينفع يتوفر.', 'From your expenses, costs and prices: where the money goes, and what can be kept.')}</p>
    </div>
  }
  const top = d ? d.findings.slice(0, 2) : []
  return <>
    <div className="card kz-save">
      <div className="card-head"><h3><Icon name="trend" size={16} /> {T('وفّر أكتر', 'Save more')}</h3><span className="muted">{d ? T(`آخر ${d.days} يوم`, `last ${d.days} days`) : ''}</span></div>
      {err && <div className="err">{err}</div>}
      {!d && !err && <p className="muted">{T('بحسب...', 'Working it out...')}</p>}
      {d && <>
        <div className="kz-save-top">
          <b>{egp(d.save_monthly)}</b>
          <span>{T('ممكن يفضلوا في جيبك كل شهر', 'could stay in your pocket every month')}</span>
        </div>
        {d.findings.length === 0 && <p className="muted">{T('مفيش حاجة مالية واضحة في الفترة دي. سجّل مصاريفك وتكلفة منتجاتك، وأول ما يبقى في رقم هنقولك.', 'Nothing clear to save on in this window. Log your expenses and product costs, and the moment there is a number we will tell you.')}</p>}
        <div className="kz-save-list">
          {top.map((f) => <div key={f.kind} className="kz-save-row">
            <b>{L(f.title)}</b>
            <span>{L(f.detail)}</span>
          </div>)}
        </div>
        {d.findings.length > 0 && <button type="button" className="link" onClick={() => setOpen(true)}>
          {T('شوف كل حاجة', 'See everything')} ({d.findings.length}) ←
        </button>}
        <div className="muted kz-save-note">{L(d.note)}</div>
      </>}
    </div>
    {open && d && <div className="modal" onClick={() => setOpen(false)}>
      <div className="sheet dlg wide" role="dialog" aria-modal="true" aria-label={T('وفّر أكتر', 'Save more')} onClick={(e) => e.stopPropagation()}>
        <button className="dlg-x" aria-label={T('إغلاق', 'Close')} onClick={() => setOpen(false)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        <div className="dlg-scroll">
          <h3>{T('وفّر أكتر', 'Save more')}</h3>
          <p className="muted">{T(`من أرقام متجرك في آخر ${d.days} يوم: مبيعات`, `Your last ${d.days} days: sales`)} {egp(d.window.sales)} · {T('مصاريف', 'expenses')} {egp(d.window.expenses)} · {T('صافي ربح', 'net profit')} {egp(d.window.net_profit)}</p>
          {d.findings.map((f) => <div key={f.kind} className="kz-save-item">
            <div className="kz-save-item-h"><b>{L(f.title)}</b>{f.save_monthly > 0 && <span className="kz-save-chip">{egp(f.save_monthly)} / {T('شهر', 'month')}</span>}</div>
            <p>{L(f.detail)}</p>
            {f.products?.length ? <div className="kz-save-prods">
              {f.products.map((p, i) => <span key={i}>{p.name}{p.quantity !== undefined ? ` · ${p.quantity} ${T('قطعة', 'pcs')} · ${egp(p.money ?? 0)}` : ''}{p.target ? ` · ${egp(p.price ?? 0)} → ${egp(p.target)}` : ''}</span>)}
            </div> : null}
          </div>)}
          <div className="row kz-save-total"><span>{T('الإجمالي الممكن توفيره', 'Total you could keep')}</span><b>{egp(d.save_monthly)}</b></div>
          <div className="muted kz-save-note">{L(d.note)}</div>
        </div>
        <div className="dlg-foot"><button type="button" onClick={() => setOpen(false)}>{T('إغلاق', 'Close')}</button></div>
      </div>
    </div>}
  </>
}
