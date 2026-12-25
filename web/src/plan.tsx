import { useEffect, useState } from 'react'
import { api } from './api'
import { Icon } from './theme'
import { curLabel } from './shared'

/** The subscription: which plan the store is on, and the one place it gets chosen.
 *  It shows up twice: as a step in signing up (before the store exists) and in the settings afterwards.
 *  The server is what actually holds the plan (api/team.py), and it enforces what each one allows. */

export type PlanId = 'free' | 'pro' | 'business'

export const PRICES: Record<PlanId, number> = { free: 0, pro: 199, business: 399 }

export const PLANS: { id: PlanId; name: string; line: string; feats: string[] }[] = [
  { id: 'free', name: 'FREE', line: 'تبدأ من غير ما تدفع حاجة', feats: ['متجر واحد', 'المنتجات والطلبات والمخزون', 'شخص واحد على المتجر'] },
  { id: 'pro', name: 'PRO', line: 'لما المتجر يبدأ يمشي', feats: ['كل حاجة في FREE', 'التقارير والأرباح يوم بيوم', 'تحليلات أعمق للمتجر'] },
  { id: 'business', name: 'BUSINESS', line: 'أكتر من شخص على المتجر', feats: ['كل حاجة في PRO', 'مدير يشتغل معاك', 'حد للطلبات بس', 'الصلاحيات متحسبة على السيرفر'] },
]

export const METHODS: { id: string; ar: string; hint: string }[] = [
  { id: 'instapay', ar: 'إنستاباي', hint: 'تحويل من تطبيق البنك' },
  { id: 'wallet', ar: 'فودافون كاش', hint: 'من محفظة الموبايل' },
  { id: 'online', ar: 'دفع أونلاين (تجريبي)', hint: 'بطاقة أو محفظة' },
]

const METHOD_AR: Record<string, string> = Object.fromEntries(METHODS.map((m) => [m.id, m.ar]))

// ---------- what a plan unlocks ----------
// One list, used by the sidebar, the pages and the cards inside them, so a plan means the same thing
// everywhere. The server keeps its own rules: this only decides what is shown, and what is shown locked.
export type Feature = 'reports' | 'team'
export const FEATURE_PLAN: Record<Feature, PlanId> = { reports: 'pro', team: 'business' }
export const FEATURE_AR: Record<Feature, { name: string; why: string }> = {
  reports: { name: 'التقارير والأرباح', why: 'الأرباح يوم بيوم، هامش الربح، والتحليلات' },
  team: { name: 'أكتر من شخص على المتجر', why: 'مدير يشتغل معاك أو حد للطلبات بس، بصلاحيات متحسبة على السيرفر' },
}
const RANK: Record<string, number> = { free: 0, pro: 1, business: 2 }
export const planAllows = (plan: string, f: Feature) => (RANK[plan] ?? 0) >= RANK[FEATURE_PLAN[f]]
/** The plan a store has to be on to use a feature. */
export const planFor = (f: Feature) => planName(FEATURE_PLAN[f])

/** A small "locked · PRO" pill, for the sidebar and the corner of a card. */
export function LockChip({ feature, bare }: { feature: Feature; bare?: boolean }) {
  // in the sidebar there is no room for the plan name: the icon carries it, the page names the plan
  return <span className={'kz-lockchip' + (bare ? ' bare' : '')} title={bare ? `متاح في ${planFor(feature)}` : undefined}>
    <Icon name="lock" size={12} />{!bare && <> {planFor(feature)}</>}
  </span>
}

/** A whole page the plan does not include: it says what the page does and which plan turns it on. */
export function LockedPage({ feature, onGo }: { feature: Feature; onGo?: () => void }) {
  const f = FEATURE_AR[feature]
  return <div className="card kz-lockedpage">
    <span className="kz-lockbig"><Icon name="lock" size={26} /></span>
    <h2>{f.name}</h2>
    <p className="muted">{f.why}</p>
    <p className="muted">الصفحة دي بتتفتح على باقة <b>{planFor(feature)}</b>. باقي المتجر شغال عادي على باقتك الحالية.</p>
    <button className="primary" onClick={onGo}>افتحها مع {planFor(feature)}</button>
  </div>
}


export const planName = (p: string) => (PLANS.find((x) => x.id === p) ?? PLANS[0]).name

/** The three cards. Used by the sign-up step and by the settings. */
export function PlanCards({ value, onPick, busy, current }: { value: PlanId | null; onPick: (p: PlanId) => void; busy?: boolean; current?: PlanId | null }) {
  // KENZ-PLANS-VISIBLE: the commission is part of the price, so it is said next to the cards, once,
  // with the real rate from the server rather than a number written into the page.
  const [rate, setRate] = useState<number | null>(null)
  useEffect(() => { api<{ percent: number }>('/platform/rate').then((d) => setRate(d.percent)).catch(() => setRate(5)) }, [])
  return <div className="kz-plans">
    {PLANS.map((p) => <button key={p.id} type="button" disabled={busy} aria-pressed={value === p.id}
      className={'kz-plan' + (value === p.id ? ' on' : '') + (p.id === 'business' ? ' top' : '')} onClick={() => onPick(p.id)}>
      <span className="kz-planhead">
        <span className="kz-planname">{p.name}</span>
        {p.id === current
          ? <span className="kz-plancur">الحالية</span>
          : value === p.id && <span className="kz-planon">مختارة</span>}
      </span>
      <span className="kz-planprice">{PRICES[p.id] ? <>{PRICES[p.id]} <small>ج / شهر</small></> : 'مجاناً'}</span>
      <small className="kz-planline">{p.line}</small>
      <ul className="kz-planfeats">{p.feats.map((f) => <li key={f}><i aria-hidden="true">✓</i>{f}</li>)}</ul>
    </button>)}
    <div className="kz-planfee">
      <b>+ {rate ?? 5}%</b> عمولة كنز على كل عملية بيع في السوق. مفيش أي رسوم تانية، والعمولة على سعر المنتجات من غير الشحن.
    </div>
  </div>
}

/** Choosing a payment method and saying she paid. The gateway is still a demo, and it says so. */
export function PayStep({ plan, busy, onPay, onBack }: { plan: PlanId; busy?: boolean; onPay: (method: string) => void; onBack?: () => void }) {
  const [method, setMethod] = useState('instapay')
  const price = PRICES[plan]
  return <div className="kz-pay">
    <h3>الدفع</h3>
    <div className="kz-bill">
      <span>باقة <b>{planName(plan)}</b> · شهري</span>
      <b>{price} {curLabel()}</b>
    </div>
    <div className="kz-payms" role="radiogroup" aria-label="طريقة الدفع">
      {METHODS.map((m) => <button key={m.id} type="button" role="radio" aria-checked={method === m.id} disabled={busy}
        className={'kz-paym' + (method === m.id ? ' on' : '')} onClick={() => setMethod(m.id)}>
        <span className="kz-radio" aria-hidden="true" />
        <b>{m.ar}</b>
        <small>{m.hint}</small>
      </button>)}
    </div>
    <p className="kz-demo"><Icon name="warn" size={15} /> <b>الدفع هنا تجريبي.</b> مفيش فلوس بتتخصم ومفيش بوابة دفع متوصلة: الزرار بيسجل إنك دفعت وبأي طريقة، وبس. الباقة بتتفتح على طول عشان تجرب المتجر.</p>
    <div className="row kz-payact">
      {/* KENZ-DEMO-PAY: the button stays so the flow can be judged end to end, and it says on its face
          that no money moves. The note above it says the same thing in a sentence. */}
      <button className="primary" disabled={busy} onClick={() => onPay(method)}>{busy ? '...' : `سجّل إنك دفعت ${price} ${curLabel()} · تجريبي`}</button>
      {onBack && <button type="button" disabled={busy} onClick={onBack}>رجوع</button>}
    </div>
  </div>
}

/** The sign-up step: pick a plan, pay if it costs something, and hand the choice back to the caller.
 *  FREE goes straight through: nothing to pay, so nothing to confirm. */
export function PlanStep({ onDone }: { onDone: (plan: PlanId, method: string | null) => void }) {
  const [picked, setPicked] = useState<PlanId | null>(null)
  const [paying, setPaying] = useState(false)
  const free = picked === 'free'
  return <div className="card kz-onboard">
    <h2>اختر باقتك</h2>
    <p className="muted">الباقة هي اللي بتحدد المتجر بيشتغل إزاي. تقدر تغيرها في أي وقت من الإعدادات.</p>
    <PlanCards value={picked} onPick={(p) => { setPicked(p); setPaying(false) }} />
    {!picked && <p className="muted kz-hint">اختر باقة الأول عشان نكمل.</p>}
    {picked && !paying && <div className="row kz-payact">
      <button className="primary" onClick={() => (free ? onDone('free', null) : setPaying(true))}>
        {free ? 'كمّل من غير دفع' : `كمّل للدفع · ${PRICES[picked]} ${curLabel()}`}
      </button>
    </div>}
    {picked && paying && <PayStep plan={picked} onPay={(m) => onDone(picked, m)} onBack={() => setPaying(false)} />}
  </div>
}

type PlanT = { plan: PlanId; is_owner: boolean; last_payment: { plan: string; method: string; amount: number; at: string } | null }

/** The subscription card in the settings: where the plan is changed after sign-up. */
export function Subscription({ highlight, onChanged }: { highlight?: boolean; onChanged?: () => void }) {
  const [t, setT] = useState<PlanT | null>(null)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState<PlanId | null>(null)
  const [paying, setPaying] = useState(false)

  const load = () => api<PlanT>('/plan').then((d) => { setT(d); setPicked(d.plan) }).catch((x) => setErr((x as Error).message))
  useEffect(() => { load() }, [])

  async function commit(plan: PlanId, method: string | null) {
    setErr(''); setMsg(''); setBusy(true)
    try {
      const r = await api<{ plan: string; amount: number }>('/plan', 'POST', { plan, method })
      await load(); setPaying(false); onChanged?.()
      setMsg(plan === 'free' ? 'الباقة بقت FREE.' : `الباقة بقت ${planName(plan)}، وسجلنا إنك دفعت ${r.amount} ${curLabel()}.`)
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }

  function pick(p: PlanId) {
    setMsg(''); setErr('')
    if (t && p === t.plan) { setPicked(p); setPaying(false); return }
    setPicked(p)
    if (p === 'free') { setPaying(false); void commit('free', null) } else setPaying(true)
  }

  if (!t) return <div className="card"><h3>الاشتراك</h3>{err ? <div className="err">{err}</div> : <p className="muted">بيحمل...</p>}</div>

  return <div className={'card kz-sub' + (highlight ? ' kz-flash' : '')}>
    <div className="kz-subhead">
      <div>
        <h3>الاشتراك</h3>
        <p className="muted">أنت على باقة <b>{planName(t.plan)}</b>{PRICES[t.plan] ? ` · ${PRICES[t.plan]} ${curLabel()} في الشهر` : ' · مجاناً'}.</p>
      </div>
      <span className="kz-chip">{planName(t.plan)}</span>
    </div>

    {!t.is_owner
      ? <p className="muted">الباقة دي صاحب المتجر بس اللي تغيّرها. أنت شغال على المتجر ده بصلاحياتك.</p>
      : <>
        <PlanCards value={picked} onPick={pick} busy={busy} current={t.plan} />
        {!paying && <p className="muted kz-hint">دوس على أي باقة تانية لتغيير الاشتراك. التغيير بيسري على المتجر على طول.</p>}
        {picked && paying && <PayStep plan={picked} busy={busy} onPay={(m) => commit(picked, m)} onBack={() => { setPaying(false); setPicked(t.plan) }} />}
        {t.last_payment && <p className="muted kz-last">آخر دفعة: {planName(t.last_payment.plan)} · {t.last_payment.amount} {curLabel()} · {METHOD_AR[t.last_payment.method] ?? t.last_payment.method} · {t.last_payment.at.slice(0, 10)}</p>}
      </>}

    {msg && <div className="ok-inline">{msg}</div>}
    {err && <div className="err">{err}</div>}
  </div>
}
