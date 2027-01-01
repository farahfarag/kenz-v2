import { useEffect, useRef, useState } from 'react'
import { api, auth, NetError } from './api'
import { Icon } from './theme'

type Req = { channel: 'email' | 'phone'; expires_in: number; is_new: boolean; via?: string }

import { GoogleSignIn } from './GoogleSignIn' // KENZ-GOOGLE
import { BrandLine } from './brandline' // KENZ-BRANDLINE
import { t as tr, useLang } from './i18n' // KENZ-LANG-SWEEP: this screen follows the language switch like the rest
export function OtpLogin({ onDone, onBack, onMenu }: { onDone: () => void; onBack: () => void; onMenu?: () => void }) {
  const lang = useLang() // KENZ-LANG-SWEEP: a switch repaints this screen at once
  const [step, setStep] = useState<'id' | 'code' | 'check' | 'ok'>('id')
  const [tab, setTab] = useState<'email' | 'phone'>('email')
  const [ident, setIdent] = useState(auth.lastEmail)
  const [info, setInfo] = useState<Req | null>(null)
  const [code, setCode] = useState('')
  const [role, setRole] = useState<'seller' | 'buyer'>('seller')
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [left, setLeft] = useState(0)
  const [shake, setShake] = useState(0)
  const [phase, setPhase] = useState<'idle' | 'fan' | 'merge' | 'one'>('idle')
  const inp = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (step !== 'code') return
    const t = setInterval(() => setLeft((x) => Math.max(0, x - 1)), 1000)
    return () => clearInterval(t)
  }, [step])

  // KENZ-OTP-LINK: the code email carries a link that brings the code here in the address bar, so the
  // code is filled in and checked on arrival - nothing to copy, nothing to type.
  useEffect(() => {
    const h = new URLSearchParams(location.hash.replace(/^#/, ''))
    const c = (h.get('otp') || '').replace(/\D/g, '').slice(0, 6)
    const who = (h.get('id') || '').trim()
    if (c.length !== 6 || !who) return
    try { history.replaceState(null, '', location.pathname + location.search) } catch { /* older browsers */ }
    const channel: 'email' | 'phone' = who.includes('@') ? 'email' : 'phone'
    setIdent(who); setTab(channel); setLeft(120)
    setInfo({ channel, expires_in: 120, is_new: false })
    setStep('code')
    // KENZ-OTP-TYPE: the code from the link drops into the boxes one digit at a time, so it reads as
    // being typed, and then the same check runs. Reduced motion fills it in one go; a typed code is untouched.
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setCode(c); void verify(c, who); return
    }
    let n = 0
    const tick = window.setInterval(() => {
      n += 1
      setCode(c.slice(0, n))
      if (n >= c.length) {
        window.clearInterval(tick)
        window.setTimeout(() => void verify(c, who), 90)
      }
    }, 60)
    return () => window.clearInterval(tick)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function request(e?: React.FormEvent) {
    e?.preventDefault(); setErr(''); setBusy(true)
    try {
      const d = await api<Req>('/auth/otp/request', 'POST', { identifier: ident, channel: tab })
      setInfo(d); setLeft(d.expires_in); setCode(''); setStep('code')
      setTimeout(() => inp.current?.focus(), 50)
    } catch (x) { setErr((x as Error).message) }
    setBusy(false)
  }

  async function verify(c: string, who?: string) {
    const identifier = who ?? ident
    setErr(''); setStep('check'); setPhase('fan')
    const t0 = Date.now()
    setTimeout(() => setPhase('merge'), 420); setTimeout(() => setPhase('one'), 950)
    try {
      const payload = { identifier, code: c, role: info?.is_new ? role : undefined, name }
      let d: any
      for (let k = 0; ; k++) {  // the server may be restarting for a second: retry network failures only
        try { d = await api('/auth/otp/verify', 'POST', payload); break }
        catch (x) { if (!(x instanceof NetError) || k >= 3) throw x; await new Promise((r) => setTimeout(r, 1500)) }
      }
      await new Promise((r) => setTimeout(r, Math.max(0, 1500 - (Date.now() - t0))))
      auth.save(d); if (identifier.includes('@')) localStorage.setItem('last_email', identifier.trim().toLowerCase())
      setPhase('idle'); setStep('ok'); setTimeout(onDone, 1400)
    } catch (x) {
      await new Promise((r) => setTimeout(r, Math.max(0, 1100 - (Date.now() - t0))))
      setErr((x as Error).message); setShake((s) => s + 1); setCode(''); setPhase('idle'); setStep('code')
      setTimeout(() => inp.current?.focus(), 50)
    }
  }

  function typed(v: string) {
    const c = v.replace(/\D/g, '').slice(0, 6)
    setCode(c)
    if (c.length === 6) verify(c)
  }

  const mm = String(Math.floor(left / 60)) + ':' + String(left % 60).padStart(2, '0')
  return <div className="login-shell" dir={lang === 'ar' ? 'rtl' : 'ltr'}>{/* KENZ-LOGIN-BRAND: the approved two-column login */}
    <aside className="login-brand" aria-hidden="true">
      <div className="lb-mark">Kenz</div>
      <BrandLine className="lb-line" />
      <p className="lb-tag">{tr('متجرك، سوقك، وأرقامك في مكان واحد.')}</p>
      <ul className="lb-bullets">
        <li><Icon name="shop" size={16} /> {tr('متجرك جاهز في دقايق')}</li>
        <li><Icon name="cart" size={16} /> {tr('عملاءك يشتروا من مكان واحد')}</li>
        <li><Icon name="chart" size={16} /> {tr('أرقامك وأرباحك قدامك على طول')}</li>
      </ul>
      <div className="lb-sep" />
    </aside>
    <div className="wrap narrow">
    <h1 className="kz-brandh"><Icon name="cart" size={20} /> Kenz</h1>
    <BrandLine className="login-bl" />{/* KENZ-BRANDLINE: her line replaces the English tagline */}
    <div className="card otp-card">
      {step === 'id' && <form onSubmit={request}>
        <h2>{tr('دخول / إنشاء حساب')}</h2>
        <p className="otp-sub">{tr('اختر إيميل أو رقم موبايل وهنبعتلك كود من 6 أرقام. لو معندكش حساب هيتعمل لك تلقائي')}</p>
        <div className="otp-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'email'} className={tab === 'email' ? 'on' : ''} onClick={() => { setTab('email'); setIdent(auth.lastEmail); setErr('') }}>{tr('إيميل')}</button>
          <button type="button" role="tab" aria-selected={tab === 'phone'} className={tab === 'phone' ? 'on' : ''} onClick={() => { setTab('phone'); setIdent(''); setErr('') }}>{tr('رقم')}</button>
        </div>
        {tab === 'email'
          ? <label>{tr('الإيميل')}<input type="email" value={ident} onChange={(e) => setIdent(e.target.value)} dir="ltr" required autoFocus placeholder="name@email.com" autoComplete="email" /></label>
          : <label>{tr('رقم الموبايل')}<input type="tel" value={ident} onChange={(e) => setIdent(e.target.value)} dir="ltr" required autoFocus placeholder="01xxxxxxxxx" autoComplete="tel" inputMode="tel" /></label>}
        {err && <div className="err">{err}</div>}
        <button className="primary" disabled={busy}>{busy ? '...' : tr('أرسل الكود')}</button>
        <GoogleSignIn onDone={onDone} />{/* KENZ-GOOGLE */}
        <button type="button" className="link" onClick={onBack}>{tr('الدخول بكلمة السر')}</button>
        {onMenu && <>
          <div className="login-sep" />
          <button type="button" className="login-back" onClick={onMenu}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
            {tr('الرجوع للرئيسية')}
          </button>
        </>}
      </form>}
      {(step === 'code' || step === 'check') && <div>
        <h2>{tr('اكتب الكود')}</h2>
        <p className="otp-sub">{(info?.channel === 'email' ? tr('بعتنا كود من 6 أرقام على') : tr('بعتنا كود من 6 أرقام على واتساب رقم'))} <b dir="ltr">{ident}</b></p>
        {info?.is_new && <div className="otp-new">
          <label>{tr('الاسم')}<input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></label>
          <label>{tr('نوع الحساب')}<select value={role} onChange={(e) => setRole(e.target.value as any)}><option value="seller">{tr('بائع (صاحب متجر)')}</option><option value="buyer">{tr('مشتري')}</option></select></label>
        </div>}
        <div className={'otp-boxes ph-' + phase} key={shake} data-shake={shake > 0 && !!err} onClick={() => inp.current?.focus()}>
          {phase !== 'one' && [0, 1, 2, 3, 4, 5].map((i) => <div key={i} className={'otp-b' + (code[i] ? ' f' : '') + (i === code.length && step === 'code' ? ' on' : '') + (err && !code ? ' bad' : '')} style={{ ['--i' as any]: i, ['--d' as any]: i - 2.5 }}>{code[i] ?? ''}</div>)}
          {phase === 'one' && <div className="otp-one"><i /></div>}
          <input ref={inp} className="otp-hidden" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => typed(e.target.value)} disabled={step === 'check'} aria-label={tr('الكود')} />
        </div>
        {step === 'check' && <div className="otp-chip"><i /> {tr('بنتأكد من الكود...')}</div>}
        {err && step === 'code' && <div className="err">{err}</div>}
        <div className="otp-meta"><span>{left > 0 ? <>{tr('ينتهي خلال')} <b>{mm}</b></> : tr('الكود انتهى')}</span>
          <button type="button" className="link" disabled={busy || step === 'check'} onClick={() => request()}>{tr('أرسل كود جديد')}</button></div>
        <div className="otp-links">
          <button type="button" className="link" onClick={() => { setStep('id'); setErr('') }}>{tr('تغيير الإيميل أو الرقم')}</button>
          {/* KENZ-FIX-47: «افتح Gmail» is only for the code that went to an inbox. On the WhatsApp
              number there is no mail to open, so the link is not drawn at all. */}
          {info?.channel === 'email' && <a className="link" href="https://mail.google.com/mail/u/0/" target="_blank" rel="noreferrer">{tr('افتح Gmail')}</a>}
        </div>
      </div>}
      {step === 'ok' && <div className="otp-ok">
        <svg width="96" height="96" viewBox="0 0 60 60" fill="none" stroke="#16a34a" strokeWidth="4" strokeLinecap="round"><circle cx="30" cy="30" r="26" /><path d="M18 31l8 8 16-17" /></svg>
        <h2>{tr('تم تسجيل الدخول')}</h2><p className="otp-sub">{tr('لحظة وهنفتحلك التطبيق...')}</p>
      </div>}
    </div>
    </div>
  </div>
}
