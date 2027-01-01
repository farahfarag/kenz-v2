#!/usr/bin/env node
/* =====================================================================================
   KENZ FIX 47  -  no "open Gmail" on the WhatsApp code (2026-01-01)

   WHAT IT CHANGES (one file, one line)

   The code screen offered «افتح Gmail» under the boxes whatever had just been sent. When the code goes
   to a phone number on WhatsApp there is no inbox to open, so that link is now drawn only when the code
   went to an email. Nothing else on the screen changes: the countdown, "أرسل كود جديد", "تغيير الإيميل
   أو الرقم", the boxes, the new-account fields and the language are exactly as they were.

   HOW IT RUNS
     1. put this file in the project folder (the one that has web and api inside it)
        - rename it to  install-kenz-fix-47.js  if your browser saved it with a .txt ending
     2. node install-kenz-fix-47.js
     3. it checks the file first. If it is not the version this fix was written for, it changes nothing
        at all and stops.
     4. if it matches, it copies the old file into .kenz-backup/fix47-<date>/ and writes the new one.

   THIS ONE EXPECTS FIX 45 TO BE INSTALLED ALREADY (fix 46 does not touch this file, so it works with
   or without it).
   ROLLBACK: copy the file back out of the backup folder it prints.
   ===================================================================================== */
'use strict'

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const PATCHED = [
 {
  "p": "web/src/otp.tsx",
  "sha": "6446012b1c398899812ea0a06933281f2b97978d9fb5e99e1b73adab2acdcbd7",
  "body": "import { useEffect, useRef, useState } from 'react'\nimport { api, auth, NetError } from './api'\nimport { Icon } from './theme'\n\ntype Req = { channel: 'email' | 'phone'; expires_in: number; is_new: boolean; via?: string }\n\nimport { GoogleSignIn } from './GoogleSignIn' // KENZ-GOOGLE\nimport { BrandLine } from './brandline' // KENZ-BRANDLINE\nimport { t as tr, useLang } from './i18n' // KENZ-LANG-SWEEP: this screen follows the language switch like the rest\nexport function OtpLogin({ onDone, onBack, onMenu }: { onDone: () => void; onBack: () => void; onMenu?: () => void }) {\n  const lang = useLang() // KENZ-LANG-SWEEP: a switch repaints this screen at once\n  const [step, setStep] = useState<'id' | 'code' | 'check' | 'ok'>('id')\n  const [tab, setTab] = useState<'email' | 'phone'>('email')\n  const [ident, setIdent] = useState(auth.lastEmail)\n  const [info, setInfo] = useState<Req | null>(null)\n  const [code, setCode] = useState('')\n  const [role, setRole] = useState<'seller' | 'buyer'>('seller')\n  const [name, setName] = useState('')\n  const [err, setErr] = useState('')\n  const [busy, setBusy] = useState(false)\n  const [left, setLeft] = useState(0)\n  const [shake, setShake] = useState(0)\n  const [phase, setPhase] = useState<'idle' | 'fan' | 'merge' | 'one'>('idle')\n  const inp = useRef<HTMLInputElement>(null)\n\n  useEffect(() => {\n    if (step !== 'code') return\n    const t = setInterval(() => setLeft((x) => Math.max(0, x - 1)), 1000)\n    return () => clearInterval(t)\n  }, [step])\n\n  // KENZ-OTP-LINK: the code email carries a link that brings the code here in the address bar, so the\n  // code is filled in and checked on arrival - nothing to copy, nothing to type.\n  useEffect(() => {\n    const h = new URLSearchParams(location.hash.replace(/^#/, ''))\n    const c = (h.get('otp') || '').replace(/\\D/g, '').slice(0, 6)\n    const who = (h.get('id') || '').trim()\n    if (c.length !== 6 || !who) return\n    try { history.replaceState(null, '', location.pathname + location.search) } catch { /* older browsers */ }\n    const channel: 'email' | 'phone' = who.includes('@') ? 'email' : 'phone'\n    setIdent(who); setTab(channel); setLeft(120)\n    setInfo({ channel, expires_in: 120, is_new: false })\n    setStep('code')\n    // KENZ-OTP-TYPE: the code from the link drops into the boxes one digit at a time, so it reads as\n    // being typed, and then the same check runs. Reduced motion fills it in one go; a typed code is untouched.\n    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {\n      setCode(c); void verify(c, who); return\n    }\n    let n = 0\n    const tick = window.setInterval(() => {\n      n += 1\n      setCode(c.slice(0, n))\n      if (n >= c.length) {\n        window.clearInterval(tick)\n        window.setTimeout(() => void verify(c, who), 90)\n      }\n    }, 60)\n    return () => window.clearInterval(tick)\n    // eslint-disable-next-line react-hooks/exhaustive-deps\n  }, [])\n\n  async function request(e?: React.FormEvent) {\n    e?.preventDefault(); setErr(''); setBusy(true)\n    try {\n      const d = await api<Req>('/auth/otp/request', 'POST', { identifier: ident, channel: tab })\n      setInfo(d); setLeft(d.expires_in); setCode(''); setStep('code')\n      setTimeout(() => inp.current?.focus(), 50)\n    } catch (x) { setErr((x as Error).message) }\n    setBusy(false)\n  }\n\n  async function verify(c: string, who?: string) {\n    const identifier = who ?? ident\n    setErr(''); setStep('check'); setPhase('fan')\n    const t0 = Date.now()\n    setTimeout(() => setPhase('merge'), 420); setTimeout(() => setPhase('one'), 950)\n    try {\n      const payload = { identifier, code: c, role: info?.is_new ? role : undefined, name }\n      let d: any\n      for (let k = 0; ; k++) {  // the server may be restarting for a second: retry network failures only\n        try { d = await api('/auth/otp/verify', 'POST', payload); break }\n        catch (x) { if (!(x instanceof NetError) || k >= 3) throw x; await new Promise((r) => setTimeout(r, 1500)) }\n      }\n      await new Promise((r) => setTimeout(r, Math.max(0, 1500 - (Date.now() - t0))))\n      auth.save(d); if (identifier.includes('@')) localStorage.setItem('last_email', identifier.trim().toLowerCase())\n      setPhase('idle'); setStep('ok'); setTimeout(onDone, 1400)\n    } catch (x) {\n      await new Promise((r) => setTimeout(r, Math.max(0, 1100 - (Date.now() - t0))))\n      setErr((x as Error).message); setShake((s) => s + 1); setCode(''); setPhase('idle'); setStep('code')\n      setTimeout(() => inp.current?.focus(), 50)\n    }\n  }\n\n  function typed(v: string) {\n    const c = v.replace(/\\D/g, '').slice(0, 6)\n    setCode(c)\n    if (c.length === 6) verify(c)\n  }\n\n  const mm = String(Math.floor(left / 60)) + ':' + String(left % 60).padStart(2, '0')\n  return <div className=\"login-shell\" dir={lang === 'ar' ? 'rtl' : 'ltr'}>{/* KENZ-LOGIN-BRAND: the approved two-column login */}\n    <aside className=\"login-brand\" aria-hidden=\"true\">\n      <div className=\"lb-mark\">Kenz</div>\n      <BrandLine className=\"lb-line\" />\n      <p className=\"lb-tag\">{tr('متجرك، سوقك، وأرقامك في مكان واحد.')}</p>\n      <ul className=\"lb-bullets\">\n        <li><Icon name=\"shop\" size={16} /> {tr('متجرك جاهز في دقايق')}</li>\n        <li><Icon name=\"cart\" size={16} /> {tr('عملاءك يشتروا من مكان واحد')}</li>\n        <li><Icon name=\"chart\" size={16} /> {tr('أرقامك وأرباحك قدامك على طول')}</li>\n      </ul>\n      <div className=\"lb-sep\" />\n    </aside>\n    <div className=\"wrap narrow\">\n    <h1 className=\"kz-brandh\"><Icon name=\"cart\" size={20} /> Kenz</h1>\n    <BrandLine className=\"login-bl\" />{/* KENZ-BRANDLINE: her line replaces the English tagline */}\n    <div className=\"card otp-card\">\n      {step === 'id' && <form onSubmit={request}>\n        <h2>{tr('دخول / إنشاء حساب')}</h2>\n        <p className=\"otp-sub\">{tr('اختر إيميل أو رقم موبايل وهنبعتلك كود من 6 أرقام. لو معندكش حساب هيتعمل لك تلقائي')}</p>\n        <div className=\"otp-tabs\" role=\"tablist\">\n          <button type=\"button\" role=\"tab\" aria-selected={tab === 'email'} className={tab === 'email' ? 'on' : ''} onClick={() => { setTab('email'); setIdent(auth.lastEmail); setErr('') }}>{tr('إيميل')}</button>\n          <button type=\"button\" role=\"tab\" aria-selected={tab === 'phone'} className={tab === 'phone' ? 'on' : ''} onClick={() => { setTab('phone'); setIdent(''); setErr('') }}>{tr('رقم')}</button>\n        </div>\n        {tab === 'email'\n          ? <label>{tr('الإيميل')}<input type=\"email\" value={ident} onChange={(e) => setIdent(e.target.value)} dir=\"ltr\" required autoFocus placeholder=\"name@email.com\" autoComplete=\"email\" /></label>\n          : <label>{tr('رقم الموبايل')}<input type=\"tel\" value={ident} onChange={(e) => setIdent(e.target.value)} dir=\"ltr\" required autoFocus placeholder=\"01xxxxxxxxx\" autoComplete=\"tel\" inputMode=\"tel\" /></label>}\n        {err && <div className=\"err\">{err}</div>}\n        <button className=\"primary\" disabled={busy}>{busy ? '...' : tr('أرسل الكود')}</button>\n        <GoogleSignIn onDone={onDone} />{/* KENZ-GOOGLE */}\n        <button type=\"button\" className=\"link\" onClick={onBack}>{tr('الدخول بكلمة السر')}</button>\n        {onMenu && <>\n          <div className=\"login-sep\" />\n          <button type=\"button\" className=\"login-back\" onClick={onMenu}>\n            <svg width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" strokeWidth=\"2.2\" strokeLinecap=\"round\" strokeLinejoin=\"round\"><path d=\"M15 18l-6-6 6-6\" /></svg>\n            {tr('الرجوع للرئيسية')}\n          </button>\n        </>}\n      </form>}\n      {(step === 'code' || step === 'check') && <div>\n        <h2>{tr('اكتب الكود')}</h2>\n        <p className=\"otp-sub\">{(info?.channel === 'email' ? tr('بعتنا كود من 6 أرقام على') : tr('بعتنا كود من 6 أرقام على واتساب رقم'))} <b dir=\"ltr\">{ident}</b></p>\n        {info?.is_new && <div className=\"otp-new\">\n          <label>{tr('الاسم')}<input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></label>\n          <label>{tr('نوع الحساب')}<select value={role} onChange={(e) => setRole(e.target.value as any)}><option value=\"seller\">{tr('بائع (صاحب متجر)')}</option><option value=\"buyer\">{tr('مشتري')}</option></select></label>\n        </div>}\n        <div className={'otp-boxes ph-' + phase} key={shake} data-shake={shake > 0 && !!err} onClick={() => inp.current?.focus()}>\n          {phase !== 'one' && [0, 1, 2, 3, 4, 5].map((i) => <div key={i} className={'otp-b' + (code[i] ? ' f' : '') + (i === code.length && step === 'code' ? ' on' : '') + (err && !code ? ' bad' : '')} style={{ ['--i' as any]: i, ['--d' as any]: i - 2.5 }}>{code[i] ?? ''}</div>)}\n          {phase === 'one' && <div className=\"otp-one\"><i /></div>}\n          <input ref={inp} className=\"otp-hidden\" inputMode=\"numeric\" autoComplete=\"one-time-code\" value={code} onChange={(e) => typed(e.target.value)} disabled={step === 'check'} aria-label={tr('الكود')} />\n        </div>\n        {step === 'check' && <div className=\"otp-chip\"><i /> {tr('بنتأكد من الكود...')}</div>}\n        {err && step === 'code' && <div className=\"err\">{err}</div>}\n        <div className=\"otp-meta\"><span>{left > 0 ? <>{tr('ينتهي خلال')} <b>{mm}</b></> : tr('الكود انتهى')}</span>\n          <button type=\"button\" className=\"link\" disabled={busy || step === 'check'} onClick={() => request()}>{tr('أرسل كود جديد')}</button></div>\n        <div className=\"otp-links\">\n          <button type=\"button\" className=\"link\" onClick={() => { setStep('id'); setErr('') }}>{tr('تغيير الإيميل أو الرقم')}</button>\n          {/* KENZ-FIX-47: «افتح Gmail» is only for the code that went to an inbox. On the WhatsApp\n              number there is no mail to open, so the link is not drawn at all. */}\n          {info?.channel === 'email' && <a className=\"link\" href=\"https://mail.google.com/mail/u/0/\" target=\"_blank\" rel=\"noreferrer\">{tr('افتح Gmail')}</a>}\n        </div>\n      </div>}\n      {step === 'ok' && <div className=\"otp-ok\">\n        <svg width=\"96\" height=\"96\" viewBox=\"0 0 60 60\" fill=\"none\" stroke=\"#16a34a\" strokeWidth=\"4\" strokeLinecap=\"round\"><circle cx=\"30\" cy=\"30\" r=\"26\" /><path d=\"M18 31l8 8 16-17\" /></svg>\n        <h2>{tr('تم تسجيل الدخول')}</h2><p className=\"otp-sub\">{tr('لحظة وهنفتحلك التطبيق...')}</p>\n      </div>}\n    </div>\n    </div>\n  </div>\n}\n"
 }
]

const CREATED = []

function findRoot() {
  const looks = (d) => fs.existsSync(path.join(d, 'web', 'src', 'App.tsx')) && fs.existsSync(path.join(d, 'api'))
  const tries = [process.cwd(), __dirname, path.join(process.cwd(), 'kenz-v2'), path.join(process.cwd(), 'shoppilot instinct'), path.join(process.cwd(), 'kenz')]
  for (const d of tries) if (looks(d)) return d
  let d = process.cwd()
  for (let i = 0; i < 5; i++) { d = path.dirname(d); if (looks(d)) return d }
  return ''
}

const norm = (s) => s.replace(/\r\n/g, '\n')
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex')

const root = findRoot()
if (!root) {
  console.log('I cannot find the Kenz project folder from here.')
  console.log('Put this file inside the project folder (the one that has web and api in it) and run it again.')
  process.exit(1)
}
console.log('Project folder: ' + root)
console.log('')

const todo = []
const problems = []

for (const f of PATCHED) {
  const abs = path.join(root, f.p)
  if (!fs.existsSync(abs)) { problems.push(f.p + '  -  not found'); continue }
  const raw = fs.readFileSync(abs, 'utf8')
  const cur = norm(raw)
  if (cur === f.body) { todo.push({ p: f.p, abs, state: 'same' }); continue }
  if (sha(cur) !== f.sha) { problems.push(f.p + '  -  this file is not the version this fix was written for'); continue }
  todo.push({ p: f.p, abs, state: 'patch', crlf: raw.indexOf('\r\n') !== -1 })
}

if (problems.length) {
  console.log('NOTHING WAS CHANGED. These files do not match the version this fix expects:')
  for (const p of problems) console.log('   ' + p)
  console.log('')
  console.log('That usually means fix 45 is not installed on this laptop yet. Install fix 45 first,')
  console.log('then run this one again. If fix 45 is already installed, send this screen back.')
  process.exit(1)
}

const changes = todo.filter((x) => x.state !== 'same')
if (!changes.length) {
  console.log('Everything here is already in place. Nothing to do.')
  process.exit(0)
}

const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
const backup = path.join(root, '.kenz-backup', 'fix47-' + stamp)
fs.mkdirSync(backup, { recursive: true })

for (const f of changes) {
  const dest = path.join(backup, f.p)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.copyFileSync(f.abs, dest)
}

let wrote = 0
for (const f of changes) {
  const src = PATCHED.find((x) => x.p === f.p).body
  const text = f.crlf ? src.replace(/\n/g, '\r\n') : src
  fs.writeFileSync(f.abs, text, 'utf8')
  console.log('PATCHED  ' + f.p)
  wrote++
}

console.log('')
console.log(wrote + ' files written. The old copies are in:')
console.log('   ' + backup)
console.log('')
console.log('NEXT, ON THIS LAPTOP ONLY (the live site is untouched until you push):')
console.log('   1. run  powershell -ExecutionPolicy Bypass -File .\\start-both.ps1')
console.log('   2. open http://localhost:5173 in Chrome')
console.log('')
console.log('WHAT TO LOOK AT:')
console.log('   - open /login and choose «رقم», send the code: under the boxes there is only')
console.log('     «تغيير الإيميل أو الرقم» - no «افتح Gmail»')
console.log('   - choose «إيميل», send the code: «افتح Gmail» is there beside it, as before')
console.log('')
console.log('TO UNDO: copy the files from the backup folder above back over the same paths.')
