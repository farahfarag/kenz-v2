import { useEffect, useState } from 'react'
import { api, auth } from './api'

// Google sign-in. The button is ours, so it is always visible on the login screen; it opens Google's
// own account chooser. It only becomes active when the backend answers with a client id.
declare global { interface Window { google?: any } }

let loader: Promise<void> | null = null
function loadGis(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve()
  if (!loader) loader = new Promise<void>((res, rej) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.defer = true
    s.onload = () => res(); s.onerror = () => { loader = null; rej(new Error('gis')) }
    document.head.appendChild(s)
  })
  return loader
}

function GLogo() {
  return <svg className="gicon" viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.6 30.2.5 24 .5 14.6.5 6.5 5.9 2.6 13.7l7.8 6c1.9-5.6 7.1-9.7 13.6-9.7z" />
    <path fill="#4285F4" d="M46.5 24c0-1.6-.1-2.8-.4-4.1H24v8.1h12.7c-.3 2.1-1.6 5.2-4.6 7.3l7.5 5.8C44.2 37.2 46.5 31.3 46.5 24z" />
    <path fill="#FBBC05" d="M10.4 28.3A14.6 14.6 0 0 1 9.6 24c0-1.5.3-2.9.7-4.3l-7.8-6A23.9 23.9 0 0 0 0 24c0 3.9.9 7.5 2.6 10.7l7.8-6.4z" />
    <path fill="#34A853" d="M24 47.5c6.5 0 11.9-2.1 15.8-5.8l-7.5-5.8c-2 1.4-4.7 2.4-8.3 2.4-6.5 0-11.7-4.1-13.6-9.7l-7.8 6.4C6.5 42.1 14.6 47.5 24 47.5z" />
  </svg>
}

export function GoogleSignIn({ onDone }: { onDone: () => void }) {
  const [cid, setCid] = useState('')
  const [err, setErr] = useState('')
  const [hint, setHint] = useState('')
  const [pending, setPending] = useState<{ credential: string; name: string } | null>(null)
  const [role, setRole] = useState<'seller' | 'buyer'>('seller')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api<{ enabled: boolean; client_id: string }>('/auth/google/config')
      .then((d) => { if (d.enabled) setCid(d.client_id) }).catch(() => {})
  }, [])

  useEffect(() => {
    if (!cid) return
    let dead = false
    loadGis().then(() => {
      if (dead || !window.google?.accounts?.id) return
      window.google.accounts.id.initialize({ client_id: cid, callback: (r: any) => send(r.credential) })
    }).catch(() => setHint('ما قدرناش نوصل لجوجل. اتأكدي من النت وجربي تاني.'))
    return () => { dead = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cid])

  async function send(credential: string, r?: 'seller' | 'buyer', nm?: string) {
    setErr(''); setHint(''); setBusy(true)
    try {
      const d: any = await api('/auth/google', 'POST', { credential, role: r, name: nm ?? '' })
      if (d.needs_role) { setPending({ credential, name: d.name || '' }); setName(d.name || '') }
      else { auth.save(d); onDone() }
    } catch (x) { setErr((x as Error).message); setPending(null) }
    setBusy(false)
  }

  function openGoogle() {
    setErr(''); setHint('')
    if (!window.google?.accounts?.id) {
      loadGis().then(() => openGoogle()).catch(() => setHint('ما قدرناش نوصل لجوجل. اتأكدي من النت وجربي تاني.'))
      return
    }
    try {
      window.google.accounts.id.prompt()
    } catch { setHint('ما قدرناش نفتح جوجل. جربي تاني بعد شوية.') }
  }

  if (pending) return <div className="otp-new" dir="rtl">
    <p className="otp-sub">أهلاً! اختاري نوع الحساب عشان نكمل</p>
    <label>الاسم<input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></label>
    <label>نوع الحساب<select value={role} onChange={(e) => setRole(e.target.value as any)}><option value="seller">بائعة (صاحبة متجر)</option><option value="buyer">مشترية</option></select></label>
    {err && <div className="err">{err}</div>}
    <button type="button" className="primary" disabled={busy} onClick={() => send(pending.credential, role, name)}>{busy ? '...' : 'كملي'}</button>
    <button type="button" className="link" onClick={() => setPending(null)}>رجوع</button>
  </div>

  // nothing at all until the backend has a client id: no button, no divider, no helper line
  if (!cid) return null

  return <div className="gwrap" dir="rtl">
    <div className="gor">أو</div>
    <div className="gbtn-wrap">
      <button type="button" className="gbtn" onClick={openGoogle} disabled={!cid || busy}>
        <GLogo /><span>الدخول بحساب جوجل</span>
      </button>
    </div>
    {hint && <div className="ghint">{hint}</div>}
    {err && <div className="err">{err}</div>}
  </div>
}
