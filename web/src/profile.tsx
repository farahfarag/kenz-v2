import { getLang, setLang, useLang } from './i18n'
import { useState } from 'react'
import { api } from './api'
import { resizeImage } from './shared'

export type MeT = { id: number; email: string; name: string; role: string; avatar_url: string; created_at: string }

export function Avatar({ me, name, size = 40 }: { me: MeT | null; name: string; size?: number }) {
  const st = { width: size, height: size, fontSize: size * 0.42 }
  return me?.avatar_url ? <img className="avatar" style={{ ...st, objectFit: 'cover' }} src={me.avatar_url} alt="" /> : <div className="avatar" style={st}>{(name || 'S')[0].toUpperCase()}</div>
}

const fmtDate = (s: string) => s ? new Date(s).toLocaleDateString(getLang() === 'en' ? 'en-GB' : 'ar-EG', { year: 'numeric', month: 'long', day: 'numeric' }) : ''

export function Profile({ me, onChange }: { me: MeT; onChange: (m: MeT) => void }) {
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
    try { const r = await api<MeT>('/me', 'PUT', { name, avatar_url: photo }); localStorage.setItem('name', r.name); onChange(r); setM1('اتحفظ ✅') } catch (x) { setM1((x as Error).message) }
  }
  async function saveEmail(e: React.FormEvent) {
    e.preventDefault(); setM2('')
    try { const r = await api<MeT>('/me/email', 'POST', { email, current_password: ep }); localStorage.setItem('last_email', r.email); onChange(r); setEmail(''); setEp(''); setM2('اتغير الإيميل ✅') } catch (x) { setM2(errAr((x as Error).message)) }
  }
  async function savePw(e: React.FormEvent) {
    e.preventDefault(); setM3('')
    if (nw !== nw2) { setM3('كلمتين السر مش زي بعض'); return }
    try { await api('/me/password', 'POST', { current_password: cur, new_password: nw }); setCur(''); setNw(''); setNw2(''); setM3('اتغيرت كلمة السر ✅') } catch (x) { setM3(errAr((x as Error).message)) }
  }
  const role = me.role === 'seller' ? 'بائعة (صاحبة متجر)' : 'مشترية'
  const lang = useLang()
  return <section className="profile">
    <div className="card prof-head">
      {photo ? <img className="prof-photo" src={photo} alt="" /> : <div className="prof-photo ph">{(name || 'S')[0].toUpperCase()}</div>}
      <div><h2>{me.name}</h2><div className="muted" dir="ltr">{me.email}</div><div className="muted">{role} · معانا من {fmtDate(me.created_at)}</div></div>
    </div>
    <div className="card">
      <h3>اللغة</h3>
      <div className="langpick" data-i18n-skip>
        <button type="button" className={lang === 'ar' ? 'on' : ''} onClick={() => setLang('ar')}>🇪🇬 العربية</button>
        <button type="button" className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>🇬🇧 English</button>
      </div>
    </div>
    <form onSubmit={saveInfo} className="card">
      <h3>معلوماتي</h3>
      <div className="imgpick">
        <label className="btn">📷 {photo ? 'غيري الصورة' : 'ضيفي صورة'}<input type="file" accept="image/*" hidden onChange={pick} /></label>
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
      {m2 && <div className={m2.includes('✅') ? 'ok' : 'err'}>{m2}</div>}
      <button className="primary">تغيير الإيميل</button>
    </form>
    <form onSubmit={savePw} className="card">
      <h3>تغيير كلمة السر</h3>
      <label>كلمة السر الحالية<input type="password" required dir="ltr" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></label>
      <label>كلمة السر الجديدة (6 حروف على الأقل)<input type="password" required minLength={6} dir="ltr" autoComplete="new-password" value={nw} onChange={(e) => setNw(e.target.value)} /></label>
      <label>أكدي كلمة السر الجديدة<input type="password" required minLength={6} dir="ltr" autoComplete="new-password" value={nw2} onChange={(e) => setNw2(e.target.value)} /></label>
      {m3 && <div className={m3.includes('✅') ? 'ok' : 'err'}>{m3}</div>}
      <button className="primary">تغيير كلمة السر</button>
    </form>
  </section>
}

function errAr(m: string) {
  if (m === 'Wrong password') return 'كلمة السر الحالية غلط'
  if (m === 'Email already used') return 'الإيميل ده مستخدم قبل كده'
  return m
}
