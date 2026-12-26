import { getLang, t, useLang } from './i18n'
import { useEffect, useState as useState2 } from 'react'
import { pushState, enablePush, disablePush, isIOS, isStandalone, type PushState } from './push'
import { Icon, LangPill, ThemeSettings } from './theme'
import { useState } from 'react'
import { api } from './api'
import { resizeImage } from './shared'
import { Subscription } from './plan'

export type MeT = { id: number; email: string; name: string; role: string; avatar_url: string; created_at: string }

/** One avatar everywhere: a round box that crops the photo to fill it (never squashed), initials when
 *  there is no photo. The box alone sets the size, so a ring drawn around the box always closes. */
export function Avatar({ me, name, size = 38 }: { me: MeT | null; name: string; size?: number }) {
  const st = { '--av': `${size}px` } as React.CSSProperties
  return <span className={'avatar' + (me?.avatar_url ? ' has-photo' : '')} style={st}>
    {me?.avatar_url
      ? <img className="av-img" src={me.avatar_url} alt="" />
      : <span className="av-ini">{(name || 'S')[0].toUpperCase()}</span>}
  </span>
}

const fmtDate = (s: string) => s ? new Date(s).toLocaleDateString(getLang() === 'en' ? 'en-GB' : 'ar-EG', { year: 'numeric', month: 'long', day: 'numeric' }) : ''


/** KENZ-PUSH: the one place she turns notifications on. It reads the state first, so a browser that
 *  has already been told no is never asked again - it gets the way back instead. On an iPhone it says
 *  the two taps that make push possible at all: Share, then Add to Home Screen, then open it from there. */
function NotifyCard({ ar }: { ar: boolean }) {
  const [st, setSt] = useState2<PushState | null>(null)
  const [busy, setBusy] = useState2(false)
  const [msg, setMsg] = useState2('')
  useEffect(() => { pushState().then(setSt).catch(() => setSt('unsupported')) }, [])

  const t = (a: string, e: string) => (ar ? a : e)
  async function toggle() {
    if (busy) return
    setBusy(true); setMsg('')
    try {
      const next = st === 'on' ? await disablePush() : await enablePush()
      setSt(next)
      if (next === 'on') setMsg(t('التنبيهات شغالة على الجهاز ده.', 'Notifications are on for this device.'))
      if (next === 'denied') setMsg(t('المتصفح رافض التنبيهات. افتح إعدادات الموقع في المتصفح وسمح بالتنبيهات، وبعدين ارجع هنا.',
        'The browser is refusing notifications. Allow them in the site settings in your browser, then come back here.'))
    } catch (x) { setMsg((x as Error).message) } finally { setBusy(false) }
  }

  const label = st === 'on' ? t('التنبيهات شغالة', 'Notifications are on')
    : st === 'denied' ? t('التنبيهات مرفوضة', 'Notifications are blocked')
      : st === 'ios-install' ? t('التنبيهات محتاجة تضيف الموقع للشاشة الرئيسية', 'Notifications need the site on your Home Screen')
        : st === 'unsupported' ? t('المتصفح ده مش بيدعم التنبيهات', 'This browser does not support notifications')
          : t('مقفولة على الجهاز ده', 'Off on this device')

  return <div className="card kz-notify">
    <div className="card-head"><h3>{t('التنبيهات', 'Notifications')}</h3>
      <span className="muted">{t('على الموبايل والمتصفح', 'On your phone and browser')}</span></div>
    <p>{t('لما يجيلك طلب جديد أو رسالة على طلب، يوصلك تنبيه على الجهاز ده. التنبيه بيقول رقم الطلب وبس، من غير كلام العميل.',
      'When a new order comes in or someone writes about an order, this device tells you. The notification names the order and nothing else - never the customer’s words.')}</p>
    {st === 'ios-install' && <p className="kz-notify-how">{t('على الآيفون: زرار المشاركة تحت، بعدين «إضافة إلى الشاشة الرئيسية»، وبعدين افتح كنز من الأيقونة اللي على الشاشة وارجع هنا.',
      'On an iPhone: the Share button, then “Add to Home Screen”, then open Kenz from that icon and come back here.')}</p>}
    {st === 'denied' && <p className="kz-notify-how">{t('مش هنسألك تاني. عشان ترجعها: إعدادات الموقع في المتصفح ← الإشعارات ← السماح.',
      'We will not ask again. To bring it back: the site settings in your browser, then Notifications, then Allow.')}</p>}
    <div className="kz-notify-row">
      <b>{st === null ? '...' : label}</b>
      {(st === 'on' || st === 'off') && <button type="button" className={st === 'on' ? 'btn-sm' : 'primary'} disabled={busy} onClick={toggle}>
        {busy ? '...' : st === 'on' ? t('اقفل التنبيهات', 'Turn off') : t('شغّل التنبيهات', 'Turn on')}
      </button>}
      {st === 'unsupported' && isIOS() && !isStandalone() && <span className="muted">{t('افتح الموقع من أيقونته على الشاشة الرئيسية.', 'Open the site from its Home Screen icon.')}</span>}
    </div>
    {msg && <div className="ok kz-notify-msg">{msg}</div>}
  </div>
}

export function Profile({ me, onChange, onPlanChanged, highlight, onOpenPanel }: { me: MeT; onChange: (m: MeT) => void; onPlanChanged?: () => void; highlight?: boolean; onOpenPanel?: () => void }) {
  const [name, setName] = useState(me.name)
  const [photo, setPhoto] = useState(me.avatar_url)
  const [m1, setM1] = useState(''); const [m2, setM2] = useState(''); const [m3, setM3] = useState('')
  const [email, setEmail] = useState(''); const [ep, setEp] = useState('')
  const [cur, setCur] = useState(''); const [nw, setNw] = useState(''); const [nw2, setNw2] = useState('')
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (!f) return
    setPhoto(await resizeImage(f))
  }
  async function saveInfo(e: React.FormEvent) {
    e.preventDefault(); setM1('')
    try { const r = await api<MeT>('/me', 'PUT', { name, avatar_url: photo }); localStorage.setItem('name', r.name); onChange(r); setM1('اتحفظ') } catch (x) { setM1((x as Error).message) }
  }
  async function saveEmail(e: React.FormEvent) {
    e.preventDefault(); setM2('')
    try { const r = await api<MeT>('/me/email', 'POST', { email, current_password: ep }); localStorage.setItem('last_email', r.email); onChange(r); setEmail(''); setEp(''); setM2('اتغير الإيميل') } catch (x) { setM2(errAr((x as Error).message)) }
  }
  async function savePw(e: React.FormEvent) {
    e.preventDefault(); setM3('')
    if (nw !== nw2) { setM3('كلمتين السر مش زي بعض'); return }
    try { await api('/me/password', 'POST', { current_password: cur, new_password: nw }); setCur(''); setNw(''); setNw2(''); setM3('اتغيرت كلمة السر') } catch (x) { setM3(errAr((x as Error).message)) }
  }
  const role = me.role === 'seller' ? 'بائع (صاحب متجر)' : 'مشتري'
  return <section className="profile">
    <NotifyCard ar={useLang() !== 'en'} />
    <div className="card prof-head">
      <Avatar me={{ ...me, avatar_url: photo }} name={name} size={84} />
      <div><h2>{me.name}</h2><div className="muted" dir="ltr">{me.email}</div><div className="muted">{role} · معانا من {fmtDate(me.created_at)}</div></div>
    </div>
    {/* KENZ-OWNER-GATE: the panel lives behind this button, inside her own account, and asks for her
        password before it opens. Nobody else sees the button, and the server refuses them anyway. */}
    {onOpenPanel && <div className="card kz-owner-entry">
      <div>
        <h3>{t('لوحة المالكة')}</h3>
        <p className="muted">{t('كل المتاجر، كل الطلبات، وعمولة كنز لكل طلب، والتسويات. بتفتح بكلمة سر بتاعتك انتي بس.')}</p>
      </div>
      <button type="button" className="primary" onClick={onOpenPanel}>{t('افتح لوحة المالكة')}</button>
    </div>}
    <Subscription highlight={highlight} onChanged={onPlanChanged} />
    <div className="card"><ThemeSettings /></div>
    <div className="card">
      <h3>اللغة</h3>
      <LangPill />
    </div>
    <form onSubmit={saveInfo} className="card">
      <h3>معلوماتي</h3>
      <div className="imgpick">
        <label className="btn"><Icon name="camera" size={16} /> {photo ? 'غيّر الصورة' : 'ضيف صورة'}<input type="file" accept="image/*" hidden onChange={pick} /></label>
        {photo && <button type="button" onClick={() => setPhoto('')}>مسح الصورة</button>}
      </div>
      <label>الاسم<input required value={name} onChange={(e) => setName(e.target.value)} /></label>
      {m1 && <div className={m1.startsWith('اتحفظ') ? 'ok' : 'err'}>{m1}</div>}
      <button className="primary">حفظ</button>
    </form>
    <form onSubmit={saveEmail} className="card">
      <h3>تغيير الإيميل</h3>
      <label>الإيميل الجديد<input type="email" required dir="ltr" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label>كلمة السر الحالية (للتأكيد)<input type="password" required dir="ltr" autoComplete="current-password" value={ep} onChange={(e) => setEp(e.target.value)} /></label>
      {m2 && <div className={m2.startsWith('اتغير') ? 'ok' : 'err'}>{m2}</div>}
      <button className="primary">تغيير الإيميل</button>
    </form>
    <form onSubmit={savePw} className="card">
      <h3>تغيير كلمة السر</h3>
      <label>كلمة السر الحالية<input type="password" required dir="ltr" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></label>
      <label>كلمة السر الجديدة (6 حروف على الأقل)<input type="password" required minLength={6} dir="ltr" autoComplete="new-password" value={nw} onChange={(e) => setNw(e.target.value)} /></label>
      <label>أكد كلمة السر الجديدة<input type="password" required minLength={6} dir="ltr" autoComplete="new-password" value={nw2} onChange={(e) => setNw2(e.target.value)} /></label>
      {m3 && <div className={m3.startsWith('اتغيرت') ? 'ok' : 'err'}>{m3}</div>}
      <button className="primary">تغيير كلمة السر</button>
    </form>
  </section>
}

function errAr(m: string) {
  if (m === 'Wrong password') return 'كلمة السر الحالية غلط'
  if (m === 'Email already used') return 'الإيميل ده مستخدم قبل كده'
  return m
}
