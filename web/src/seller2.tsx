import { useEffect, useState } from 'react'
import { api } from './api'
import { Count, egp, curLabel, type SummaryT } from './shared'
import { Icon } from './theme'

type ExpenseT = { id: number; category: string; amount: number; note: string; spent_at: string }
const CATS = ['شحن', 'إعلانات', 'خامات', 'إيجار', 'تانية']
const HUE: Record<string, string> = { 'شحن': '#f59e0b', 'إعلانات': '#db2777', 'خامات': '#7c3aed', 'إيجار': '#2563eb', 'تانية': '#64748b' }
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
const dayOf = (s: string) => { const d = new Date(s); return isNaN(d.getTime()) ? s : `${d.getDate()} ${MONTHS[d.getMonth()]}` }

export function Expenses() {
  const [items, setItems] = useState<ExpenseT[]>([])
  const [all, setAll] = useState<ExpenseT[]>([])
  const [cat, setCat] = useState('')
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ category: 'شحن', amount: '', note: '' })
  // KENZ-EXP-EDIT: a recorded expense can be corrected or removed, not only added
  const [edit, setEdit] = useState<ExpenseT | null>(null)
  const [ef, setEf] = useState({ category: 'شحن', amount: '', note: '' })
  const [err, setErr] = useState('')
  const load = () => {
    api<ExpenseT[]>('/expenses' + (cat ? `?category=${encodeURIComponent(cat)}` : '')).then(setItems)
    api<ExpenseT[]>('/expenses').then(setAll)
  }
  useEffect(() => { load() }, [cat])
  async function add(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    try { await api('/expenses', 'POST', { category: f.category, amount: Number(f.amount), note: f.note }); setF({ ...f, amount: '', note: '' }); setOpen(false); load() }
    catch (x) { setErr((x as Error).message) }
  }
  async function saveEdit(ev: React.FormEvent) {
    ev.preventDefault(); setErr('')
    if (!edit) return
    try {
      await api(`/expenses/${edit.id}`, 'PATCH', { category: ef.category, amount: Number(ef.amount), note: ef.note, spent_at: edit.spent_at })
      setEdit(null); load()
    } catch (x) { setErr((x as Error).message) }
  }
  async function remove(e: ExpenseT) {
    if (!confirm(`تحذف مصروف «${e.category}» بمبلغ ${egp(e.amount)}؟`)) return
    setErr('')
    try { await api(`/expenses/${e.id}`, 'DELETE'); load() } catch (x) { setErr((x as Error).message) }
  }
  const total = all.reduce((a, e) => a + e.amount, 0)
  const sums = CATS.map((c) => ({ c, sum: all.filter((e) => e.category === c).reduce((a, e) => a + e.amount, 0) }))
  const top = sums.slice().sort((a, b) => b.sum - a.sum)[0]
  const countOf = (c: string) => (c ? all.filter((e) => e.category === c).length : all.length)
  return <section className="xp">
    <div className="xp-head">
      <div className="xp-chips">
        {['', ...CATS].map((c) => <button key={c} className={'xp-chip' + (cat === c ? ' on' : '')} onClick={() => setCat(c)}>{c || 'الكل'}<i>{countOf(c)}</i></button>)}
      </div>
      <button className="primary xp-add" onClick={() => setOpen((v) => !v)}>{open ? 'إلغاء' : '+ سجّل مصروف'}</button>
    </div>

    <div className="xp-kpis">
      <div className="xp-kpi"><span className="xp-ic"><Icon name="receipt" size={20} /></span><div><b><Count to={total} /> {curLabel()}</b><span>إجمالي المصاريف</span></div></div>
      <div className="xp-kpi"><span className="xp-ic"><Icon name="list" size={20} /></span><div><b>{all.length}</b><span>عدد المصاريف المسجّلة</span></div></div>
      <div className="xp-kpi"><span className="xp-ic"><Icon name="trend" size={20} /></span><div><b>{top && top.sum > 0 ? top.c : '—'}</b><span>أكبر بند في مصاريفك</span></div></div>
    </div>

    {open && <form onSubmit={add} className="card xp-form">
      <label>التصنيف<select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label>المبلغ (ج)<input required type="number" min="1" step="0.01" value={f.amount} placeholder="0" onChange={(e) => setF({ ...f, amount: e.target.value })} /></label>
      <label>ملاحظة<input value={f.note} placeholder="مثال: بوليصة أوردر #12" onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
      <button className="primary">حفظ المصروف</button>
      {err && <div className="err" style={{ gridColumn: '1 / -1' }}>{err}</div>}
    </form>}

    {edit && <form onSubmit={saveEdit} className="card xp-form">
      <label>التصنيف<select value={ef.category} onChange={(ev) => setEf({ ...ef, category: ev.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label>المبلغ (ج)<input required type="number" min="1" step="0.01" value={ef.amount} onChange={(ev) => setEf({ ...ef, amount: ev.target.value })} /></label>
      <label>ملاحظة<input value={ef.note} onChange={(ev) => setEf({ ...ef, note: ev.target.value })} /></label>
      <button className="primary">حفظ التعديل</button>
      <button type="button" className="btn-sm" onClick={() => setEdit(null)}>إلغاء</button>
      {err && <div className="err" style={{ gridColumn: '1 / -1' }}>{err}</div>}
    </form>}

    <div className="xp-table">
      {items.length > 0 && <div className="xp-th"><span>التصنيف</span><span>الملاحظة</span><span>التاريخ</span><span>المبلغ</span><span>إجراء</span></div>}
      {items.length === 0 && <div className="xp-empty">
        <span className="xp-ring"><Icon name="receipt" size={26} /></span>
        <b>{cat ? `مفيش مصاريف في «${cat}»` : 'لسه مفيش مصاريف متسجّلة'}</b>
        <p>{cat ? 'جرّب بند تاني، أو سجّل مصروف جديد.' : 'سجّل أول مصروف عشان تعرف صافي ربحك بالظبط، والتحليلات تطلع صح.'}</p>
        <button className="primary" onClick={() => { setCat(''); setOpen(true) }}>+ سجّل أول مصروف</button>
      </div>}
      {items.map((e) => <div key={e.id} className="xp-tr">
        <span className="xp-cat"><i style={{ background: HUE[e.category] || '#64748b' }} />{e.category}</span>
        <span className="xp-note">{e.note || '—'}</span>
        <span className="xp-date">{dayOf(e.spent_at)}</span>
        <span className="xp-amt">{egp(e.amount)}</span>
        <span className="xp-acts">
          <button type="button" className="btn-sm" onClick={() => { setEdit(e); setEf({ category: e.category, amount: String(e.amount), note: e.note || '' }) }}>تعديل</button>
          <button type="button" className="btn-sm" onClick={() => remove(e)}>حذف</button>
        </span>
      </div>)}
    </div>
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
      <div className="kpi"><div><b><Count to={sum.sales} suffix={' ' + curLabel()} /></b><span>إجمالي الإيرادات</span></div></div>
      <div className="kpi"><div><b><Count to={sum.expenses} suffix={' ' + curLabel()} /></b><span>إجمالي المصاريف</span></div></div>
      <div className="kpi"><div><b><Count to={sum.net_profit} suffix={' ' + curLabel()} /></b><span>صافي الربح</span></div></div>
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
