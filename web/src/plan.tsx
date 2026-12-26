import { useEffect, useState } from 'react'
import { FOOTER_EMAIL } from './Assistant'
import { api } from './api'
import { t as tr } from './i18n' // KENZ-LANG-SWEEP: the plan cards and the subscribe sheet follow the language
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
          ? <span className="kz-plancur">{tr('الحالية')}</span>
          : value === p.id && <span className="kz-planon">{tr('مختارة')}</span>}
      </span>
      <span className="kz-planprice">{PRICES[p.id] ? <>{PRICES[p.id]} <small>{tr('ج.م / شهر')}</small></> : tr('مجاناً')}</span>
      <small className="kz-planline">{tr(p.line)}</small>
      <ul className="kz-planfeats">{p.feats.map((f) => <li key={f}><i aria-hidden="true">✓</i>{tr(f)}</li>)}</ul>
    </button>)}
    <div className="kz-planfee">
      <b>+ {rate ?? 5}%</b> {tr('عمولة كنز على كل عملية بيع في السوق. مفيش أي رسوم تانية، والعمولة على سعر المنتجات من غير الشحن.')}
    </div>
  </div>
}

// KENZ-SUBSCRIBE: paying for a plan for real. The money goes to the platform's own InstaPay address or
// Vodafone Cash number (they live in the API's environment, never in this page), and the merchant sends
// the transfer on WhatsApp. Nothing here claims a subscription is active: a person opens it by hand.
type SubInfo = { currency: string; prices: Record<string, number>; whatsapp: string; instapay: string; vodafone: string }

export function SubscribeBox({ plan }: { plan: PlanId }) {
  const [info, setInfo] = useState<SubInfo | null>(null)
  const [said, setSaid] = useState(false)
  useEffect(() => { api<SubInfo>('/platform/subscribe').then(setInfo).catch(() => setInfo(null)) }, [])
  if (!info || !PRICES[plan]) return null
  const price = info.prices?.[plan] ?? PRICES[plan]
  const name = planName(plan)
  // the message she sends carries the plan, its price, and where she transferred it
  const accts = [info.instapay && `إنستاباي ${info.instapay}`, info.vodafone && `فودافون كاش ${info.vodafone}`].filter(Boolean).join(' أو ')
  const text = `عايزة أشترك في باقة ${name} — ${price} ${curLabel()} في الشهر` + (accts ? `. هحوّل على ${accts}` : '')
  const wa = info.whatsapp ? `https://wa.me/${info.whatsapp.replace(/[^\d]/g, '')}?text=${encodeURIComponent(text)}` : ''
  const any = !!(info.instapay || info.vodafone || wa)
  return <div className="card kz-subl">
    <div className="kz-subl-h"><b>اشترك في باقة {name}</b><span>{price} {curLabel()} / شهر</span></div>
    {!any && <p className="muted">{`الحساب اللي بيتحوّل عليه لسه مش متظبط. كلّمنا على ${FOOTER_EMAIL} ونبعتلك بيانات التحويل، أو حوّل على حساب المتجر اللي في «متجري».`}</p>}
    {any && <>
      <p className="muted">حوّل {price} {curLabel()} على واحد من الحسابين دول، وبعدين ابعتلنا صورة التحويل على واتساب. الباقة بتتفتح بإيد أول ما نشوف التحويل.</p>
      {info.instapay && <div className="kz-subl-row"><span>{tr('إنستاباي')}</span><b dir="ltr">{info.instapay}</b><b>{price} {curLabel()}</b></div>}
      {info.vodafone && <div className="kz-subl-row"><span>{tr('فودافون كاش')}</span><b dir="ltr">{info.vodafone}</b><b>{price} {curLabel()}</b></div>}
      {wa && <a className="kz-subl-wa" href={wa} target="_blank" rel="noopener noreferrer" onClick={() => setSaid(true)}>
        <svg viewBox="0 0 24 24" width={17} height={17} fill="currentColor" aria-hidden="true"><path d="M12 2a9.9 9.9 0 0 0-8.5 15L2 22l5.2-1.4A10 10 0 1 0 12 2zm0 18a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 20zm4.5-5.7c-.2-.1-1.4-.7-1.6-.8-.2-.1-.4-.1-.5.1l-.7.9c-.1.2-.3.2-.5.1a6.6 6.6 0 0 1-1.9-1.2 7.2 7.2 0 0 1-1.3-1.7c-.1-.2 0-.3.1-.4l.4-.5.2-.4v-.4l-.7-1.7c-.2-.4-.4-.4-.5-.4h-.5a1 1 0 0 0-.7.3 2.9 2.9 0 0 0-.9 2.2 5 5 0 0 0 1 2.7 11 11 0 0 0 4.3 3.8c1.6.6 2.2.7 3 .6a2.6 2.6 0 0 0 1.7-1.2 2.1 2.1 0 0 0 .2-1.2z" /></svg> كلّمنا على واتساب — الرسالة جاهزة
      </a>}
      {said && <div className="muted kz-subl-note">{tr('لو الواتساب مفتحش، الرقم مكتوب فوق: ابعت عليه صورة التحويل.')}</div>}
      <div className="muted kz-subl-note">ولو مش عايز واتساب، ابعت صورة التحويل على {FOOTER_EMAIL} — نفس الحاجة.</div>
    </>}
  </div>
}

/** Choosing a payment method and saying she paid. The gateway is still a demo, and it says so. */
export function PayStep({ plan, busy, onPay, onBack }: { plan: PlanId; busy?: boolean; onPay: (method: string) => void; onBack?: () => void }) {
  const [method, setMethod] = useState('instapay')
  const price = PRICES[plan]
  return <div className="kz-pay">
    <h3>{tr('الدفع')}</h3>
    {/* KENZ-SUBSCRIBE: the real way to subscribe, above the demo that only records a choice */}
    <SubscribeBox plan={plan} />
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
    <p className="kz-demo"><Icon name="warn" size={15} /> <b>{tr('الدفع هنا تجريبي.')}</b> مفيش فلوس بتتخصم ومفيش بوابة دفع متوصلة: الزرار بيسجل إنك دفعت وبأي طريقة، وبس. الباقة بتتفتح على طول عشان تجرب المتجر.</p>
    <div className="row kz-payact">
      {/* KENZ-DEMO-PAY: the button stays so the flow can be judged end to end, and it says on its face
          that no money moves. The note above it says the same thing in a sentence. */}
      <button className="primary" disabled={busy} onClick={() => onPay(method)}>{busy ? '...' : `سجّل إنك دفعت ${price} ${curLabel()} · تجريبي`}</button>
      {onBack && <button type="button" disabled={busy} onClick={onBack}>{tr('رجوع')}</button>}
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
    <h2>{tr('اختر باقتك')}</h2>
    <p className="muted">{tr('الباقة هي اللي بتحدد المتجر بيشتغل إزاي. تقدر تغيرها في أي وقت من الإعدادات.')}</p>
    <PlanCards value={picked} onPick={(p) => { setPicked(p); setPaying(false) }} />
    {!picked && <p className="muted kz-hint">{tr('اختر باقة الأول عشان نكمل.')}</p>}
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
      // KENZ-PLAN-PAID: the payment step opens a pending record and completing it is what moves the
      // store. The upgrade call itself never sets a paid plan.
      let r: { plan: string; amount: number }
      if (plan === 'free') {
        r = await api<{ plan: string; amount: number }>('/plan', 'POST', { plan, method: null })
      } else {
        const pay = await api<{ payment_id: number; plan: string; amount: number }>('/plan/pay', 'POST', { plan, method })
        r = await api<{ plan: string; amount: number }>(`/plan/pay/${pay.payment_id}/complete`, 'POST', {})
      }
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

  if (!t) return <div className="card"><h3>{tr('الاشتراك')}</h3>{err ? <div className="err">{err}</div> : <p className="muted">{tr('بيحمل...')}</p>}</div>

  return <div className={'card kz-sub' + (highlight ? ' kz-flash' : '')}>
    <div className="kz-subhead">
      <div>
        <h3>{tr('الاشتراك')}</h3>
        <p className="muted">أنت على باقة <b>{planName(t.plan)}</b>{PRICES[t.plan] ? ` · ${PRICES[t.plan]} ${curLabel()} في الشهر` : ' · مجاناً'}.</p>
      </div>
      <span className="kz-chip">{planName(t.plan)}</span>
    </div>

    {!t.is_owner
      ? <p className="muted">{tr('الباقة دي صاحب المتجر بس اللي تغيّرها. أنت شغال على المتجر ده بصلاحياتك.')}</p>
      : <>
        <PlanCards value={picked} onPick={pick} busy={busy} current={t.plan} />
        {!paying && <p className="muted kz-hint">{tr('دوس على أي باقة تانية لتغيير الاشتراك. التغيير بيسري على المتجر على طول.')}</p>}
        {picked && paying && <PayStep plan={picked} busy={busy} onPay={(m) => commit(picked, m)} onBack={() => { setPaying(false); setPicked(t.plan) }} />}
        {t.last_payment && <p className="muted kz-last">آخر دفعة: {planName(t.last_payment.plan)} · {t.last_payment.amount} {curLabel()} · {METHOD_AR[t.last_payment.method] ?? t.last_payment.method} · {t.last_payment.at.slice(0, 10)}</p>}
      </>}

    {msg && <div className="ok-inline">{msg}</div>}
    {err && <div className="err">{err}</div>}
  </div>
}
