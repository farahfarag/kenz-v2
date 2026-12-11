import { useEffect, useState } from 'react'
import { api } from './api'
import { planName } from './plan'

/** The team screen: who is on this store, what each of them can do, and the invite row.
 *  Everything here is enforced again on the server (see api/team.py); this screen only shows it. */

type Person = { id: number; name: string; email: string; role: string; status: string; you: boolean }
type TeamT = { plan: string; role: string; is_owner: boolean; can_manage: boolean; people: Person[]; caps: string[] }

const ROLE_AR: Record<string, string> = { owner: 'صاحبة المتجر', manager: 'مديرة', orders: 'طلبات بس' }
const ROLE_WHAT: Record<string, string> = {
  owner: 'كل حاجة، وهي الوحيدة اللي تضيف أو تشيل حد',
  manager: 'تعدل المنتجات والطلبات والمصاريف وإعدادات المتجر',
  orders: 'تشوف الطلبات وتغيّر حالتها، من غير أرباح ولا مصاريف',
}
const CAPS: [string, string][] = [
  ['products', 'المنتجات'],
  ['orders', 'الطلبات'],
  ['expenses', 'المصاريف'],
  ['money', 'الأرباح والتقارير'],
  ['settings', 'إعدادات المتجر'],
  ['people', 'الناس على المتجر'],
]
const CAN: Record<string, string[]> = {
  owner: ['products', 'orders', 'expenses', 'money', 'settings', 'people'],
  manager: ['products', 'orders', 'expenses', 'money', 'settings'],
  orders: ['orders'],
}
export function Team() {
  const [team, setTeam] = useState<TeamT | null>(null)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [role, setRolePick] = useState('orders')

  const load = () => api<TeamT>('/team').then(setTeam).catch((x) => setErr((x as Error).message))
  useEffect(() => { load() }, [])

  async function run(fn: () => Promise<unknown>, ok = '') {
    setErr(''); setMsg(''); setBusy(true)
    try { await fn(); if (ok) setMsg(ok) } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }

  if (err && !team) return <section><div className="card"><div className="err">{err}</div></div></section>
  if (!team) return <div className="skel-page" aria-busy="true"><div className="skel tall" /><div className="skel tall" /></div>

  const owner = team.is_owner
  const business = team.plan === 'business'

  const invite = (e: React.FormEvent) => { e.preventDefault(); return run(async () => {
    await api('/team/invite', 'POST', { email: email.trim(), role })
    setEmail('')
    await load()
  }, 'الدعوة جاهزة. أول ما تدخل بالإيميل ده هتلاقي المتجر عندها.') }

  const changeRole = (p: Person, r: string) => run(async () => { await api(`/team/people/${p.id}`, 'PATCH', { role: r }); await load() },
    `${p.name || p.email} بقت ${ROLE_AR[r]}.`)

  const remove = (p: Person) => {
    if (!confirm(`نشيل ${p.name || p.email} من المتجر؟ هتخرج ومش هتشوف حاجة تانية.`)) return
    run(async () => { await api(`/team/people/${p.id}`, 'DELETE'); await load() }, 'اتشالت من المتجر.')
  }

  return <section className="kz-team">
    <div className="card kz-team-head">
      <div>
        <h3>أكتر من شخص على المتجر</h3>
        <p className="muted">المتجر الكبير مش شخص واحد. حددي كل واحد بيعمل إيه، والصلاحيات بتتنفذ على السيرفر مش على الشاشة بس.</p>
      </div>
      <span className={'kz-chip' + (business ? '' : ' dim')}>{planName(team.plan)}</span>
    </div>

    {msg && <div className="okbanner">{msg}</div>}
    {err && <div className="err">{err}</div>}


        <div className="card">
          <h3>الناس على المتجر</h3>
          <div className="kz-people">
            {team.people.map((p) => <div key={p.role + p.email + p.id} className={'kz-person' + (p.status === 'invited' ? ' invited' : '')}>
              <span className="kz-av">{(p.name || p.email || '؟')[0].toUpperCase()}</span>
              <div className="kz-who">
                <b>{p.name || p.email.split('@')[0]} {p.you && <span className="kz-you">إنتي</span>}
                  {p.status === 'invited' && <span className="kz-pending">دعوة مستنية</span>}</b>
                <small dir="ltr">{p.email}</small>
                <small className="muted">{ROLE_WHAT[p.role]}</small>
              </div>
              {owner && p.role !== 'owner'
                ? <div className="kz-tools">
                  <select className={'kz-rolepick ' + p.role} value={p.role} disabled={busy}
                    onChange={(e) => changeRole(p, e.target.value)} aria-label={'دور ' + (p.name || p.email)}>
                    <option value="manager">مديرة</option>
                    <option value="orders">طلبات بس</option>
                  </select>
                  <button type="button" className="kz-del" disabled={busy} onClick={() => remove(p)}>شيلها</button>
                </div>
                : <span className={'kz-role ' + p.role}>{ROLE_AR[p.role]}</span>}
            </div>)}
          </div>
        </div>

        <div className="card">
          <h3>إيه اللي كل حد يقدر يعمله</h3>
          <div className="kz-matrix" role="table">
            <div className="kz-mrow kz-mhead" role="row">
              <span role="columnheader" />
              <span role="columnheader">صاحبة المتجر</span>
              <span role="columnheader">مديرة</span>
              <span role="columnheader">طلبات بس</span>
            </div>
            {CAPS.map(([cap, label]) => <div key={cap} className="kz-mrow" role="row">
              <span role="cell">{label}</span>
              {['owner', 'manager', 'orders'].map((r) => <span key={r} role="cell" className={CAN[r].includes(cap) ? 'yes' : 'no'}
                aria-label={CAN[r].includes(cap) ? 'مسموح' : 'مش مسموح'}>{CAN[r].includes(cap) ? '✓' : '–'}</span>)}
            </div>)}
          </div>
        </div>

        {owner && <form className="card" onSubmit={invite}>
          <h3>ضيفي حد للمتجر</h3>
          <div className="grid">
            <label>إيميلها<input type="email" required dir="ltr" autoComplete="off" placeholder="name@example.com"
              value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label>دورها<select value={role} onChange={(e) => setRolePick(e.target.value)}>
              <option value="manager">مديرة</option>
              <option value="orders">طلبات بس</option>
            </select></label>
          </div>
          <p className="muted">بتاخد دعوة على إيميلها. أول ما تدخل على كنز بنفس الإيميل ده، المتجر بيفتح عندها بدل ما تعمل متجر فاضي. الدعوة بتنتهي بعد 7 أيام.</p>
          <button className="primary" disabled={busy || !email.trim()}>ابعت الدعوة</button>
        </form>}
    {!owner && <div className="card kz-leave">
      <div>
        <h3>إنتي على المتجر ده</h3>
        <p className="muted">دورك: {ROLE_AR[team.role]}. لو خرجتي مش هتشوفي المتجر تاني غير لو صاحبته ضافتك من جديد.</p>
      </div>
      <button type="button" className="danger" disabled={busy} onClick={() => {
        if (!confirm('تخرجي من المتجر؟')) return
        run(async () => { await api('/team/leave', 'POST'); location.reload() })
      }}>اخرجي من المتجر</button>
    </div>}
  </section>
}
