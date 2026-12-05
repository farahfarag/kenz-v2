import { useEffect, useState } from 'react'
import { api } from './api'
import { Count, egp, type SummaryT } from './shared'

type ExpenseT = { id: number; category: string; amount: number; note: string; spent_at: string }
const CATS = ['شحن', 'إعلانات', 'خامات', 'إيجار', 'تانية']

export function Expenses() {
  const [items, setItems] = useState<ExpenseT[]>([])
  const [cat, setCat] = useState('')
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ category: 'شحن', amount: '', note: '' })
  const [err, setErr] = useState('')
  const load = () => api<ExpenseT[]>('/expenses' + (cat ? `?category=${encodeURIComponent(cat)}` : '')).then(setItems)
  useEffect(() => { load() }, [cat])
  async function add(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    try { await api('/expenses', 'POST', { category: f.category, amount: Number(f.amount), note: f.note }); setF({ ...f, amount: '', note: '' }); setOpen(false); load() }
    catch (x) { setErr((x as Error).message) }
  }
  const total = items.reduce((a, e) => a + e.amount, 0)
  return <section>
    <div className="row"><h3>المصاريف: <Count to={total} suffix=" ج" /></h3><button className="primary" onClick={() => setOpen(!open)}>+ مصروف</button></div>
    <nav>{['', ...CATS].map((c) => <button key={c} className={cat === c ? 'tab on' : 'tab'} onClick={() => setCat(c)}>{c || 'الكل'}</button>)}</nav>
    {open && <form onSubmit={add} className="card">
      <label>التصنيف<select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label>المبلغ (ج)<input required type="number" min="1" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></label>
      <label>ملاحظة<input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
      {err && <div className="err">{err}</div>}
      <button className="primary">إضافة</button>
    </form>}
    {items.length === 0 && <p className="muted">مفيش مصاريف.</p>}
    {items.map((e) => <div key={e.id} className="card row"><div><b>{e.category}</b> <span className="muted">{e.note}</span><div className="muted">{e.spent_at}</div></div><b>{egp(e.amount)}</b></div>)}
  </section>
}

type Day = { date: string; sales: number; expenses: number; profit: number }

export function Analytics() {
  const [days, setDays] = useState(30)
  const [sum, setSum] = useState<SummaryT | null>(null)
  const [daily, setDaily] = useState<Day[]>([])
  useEffect(() => { api<SummaryT>(`/summary?days=${days}`).then(setSum); api<Day[]>(`/summary/daily?days=${days}`).then(setDaily) }, [days])
  const max = Math.max(1, ...daily.map((d) => Math.max(d.sales, d.expenses)))
  const line = (k: 'sales' | 'expenses') => daily.map((d, i) => `${(i / Math.max(1, daily.length - 1)) * 300},${95 - (d[k] / max) * 85}`).join(' ')
  const margin = sum && sum.sales ? Math.round((sum.net_profit / sum.sales) * 100) : 0
  return <>
    <nav className="periods">{[[7, '7 أيام'], [30, '30 يوم'], [90, '3 شهور']].map(([d, l]) => <button key={d} className={days === d ? 'tab on' : 'tab'} onClick={() => setDays(d as number)}>{l}</button>)}</nav>
    {sum && <div className="kpis4">
      <div className="kpi"><div><b><Count to={sum.sales} suffix=" ج" /></b><span>إجمالي الإيرادات</span></div></div>
      <div className="kpi"><div><b><Count to={sum.expenses} suffix=" ج" /></b><span>إجمالي المصاريف</span></div></div>
      <div className="kpi"><div><b><Count to={sum.net_profit} suffix=" ج" /></b><span>صافي الربح</span></div></div>
      <div className="kpi"><div><b><Count to={margin} suffix="%" /></b><span>هامش الربح</span></div></div>
    </div>}
    <div className="two"><div className="card"><h3>الأداء</h3>
      <svg viewBox="0 0 300 100" className="chart tall" key={days}>
        <polyline pathLength="1" className="draw" points={line('sales')} fill="none" stroke="#7c3aed" strokeWidth="2.5" />
        <polyline pathLength="1" className="draw" points={line('expenses')} fill="none" stroke="#f59e0b" strokeWidth="2.5" />
      </svg>
      <div className="legend"><span className="dot blue" />الإيرادات <span className="dot amber" />المصاريف</div></div>
    <div className="card"><h3>الأكثر مبيعاً</h3>
      {sum && sum.top_products.length === 0 && <p className="muted">لسه مفيش مبيعات.</p>}
      {sum?.top_products.map((t) => <div key={t.name} className="row line"><span>{t.name}</span><b>{t.sold}</b></div>)}</div></div>
  </>
}
