import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from './api'
import { useLang } from './i18n'
import { resizeImage } from './shared'

/** KENZ-ORDER-CHAT: the buyer and the store's owner about one order, inside the site.
 *  The thread belongs to the order, so both sides see the same conversation and nothing else: the
 *  server answers only the two people on that order, and a stranger gets "not found".
 *
 *  KENZ-CHAT-FILES: a message can also be a picture, a voice note or a short video. The bytes ride in
 *  the message row as a data URL and come back through the thread's own check, so a customer's photo
 *  has no public address. Voice is recorded in the page, a photo is taken with the camera and shrunk
 *  before it is sent, and a video is recorded here at 480p and capped at 8 seconds - a phone's own
 *  camera file is 20-40 MB and would never fit through the API. */
type Msg = { id: number; role: string; body: string; kind: string; has_file: boolean; created_at: string; mine: boolean }
type Thread = { order_id: number; me: string; store_name: string; messages: Msg[] }

const VOICE_MAX_MS = 60_000
const VIDEO_MAX_MS = 8_000
const IMG_MAX_CHARS = 1_200_000
const VIDEO_MAX_CHARS = 2_600_000

const when = (iso: string) => {
  const d = new Date(iso.endsWith('Z') ? iso : iso + 'Z')
  return d.toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}
const clock = (ms: number) => `${Math.floor(ms / 1000) ? Math.floor(ms / 60000) + ':' + String(Math.floor((ms % 60000) / 1000)).padStart(2, '0') : '0:' + String(Math.floor(ms / 1000)).padStart(2, '0')}`

const blobToData = (b: Blob) => new Promise<string>((res, rej) => {
  const r = new FileReader()
  r.onload = () => res(String(r.result || ''))
  r.onerror = () => rej(new Error('read failed'))
  r.readAsDataURL(b)
})

/** One attachment, fetched through the thread's guard, not from any public address. */
function Att({ orderId, msg, ar }: { orderId: number; msg: Msg; ar: boolean }) {
  const [src, setSrc] = useState('')
  const [err, setErr] = useState(false)
  useEffect(() => {
    let live = true
    api<{ file: string }>(`/orders/${orderId}/messages/${msg.id}/file`)
      .then((r) => { if (live) setSrc(r.file) })
      .catch(() => { if (live) setErr(true) })
    return () => { live = false }
  }, [orderId, msg.id])

  if (err) return <div className="kz-th-bad">{ar ? 'المرفق مش راضي يتحمل' : 'This attachment did not load'}</div>
  if (!src) return <div className="kz-th-load"><span className="kz-spin" aria-hidden="true" /></div>

  if (msg.kind === 'image') {
    return <a className="kz-th-img" href={src} target="_blank" rel="noreferrer">
      <img src={src} alt={ar ? 'صورة' : 'Photo'} loading="lazy" />
    </a>
  }
  if (msg.kind === 'voice') {
    return <div className="kz-th-voice">
      <audio controls preload="metadata" src={src} />
    </div>
  }
  return <video className="kz-th-vid" controls preload="metadata" playsInline src={src} />
}

export function OrderThread({ orderId, withName, onClose }: { orderId: number; withName?: string; onClose: () => void }) {
  const ar = useLang() !== 'en'
  const [t, setT] = useState<Thread | null>(null)
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [pend, setPend] = useState<{ kind: string; label: string } | null>(null)
  const [retry, setRetry] = useState<{ kind: string; file: string; body: string } | null>(null)
  const [rec, setRec] = useState<{ kind: 'voice' | 'video'; ms: number } | null>(null)
  const end = useRef<HTMLDivElement | null>(null)
  const photoIn = useRef<HTMLInputElement | null>(null)
  const recRef = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const stopAt = useRef(0)
  const tick = useRef(0)

  const load = () => api<Thread>(`/orders/${orderId}/messages`)
    .then((th) => { setT(th); void api(`/orders/${orderId}/read`, 'POST').catch(() => {}) })
    .catch((x) => setErr((x as Error).message))
  useEffect(() => {
    load()
    const id = window.setInterval(load, 8000)   // the other side may answer while it is open
    return () => window.clearInterval(id)
  }, [orderId])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [t?.messages.length])
  useEffect(() => () => { try { recRef.current?.stop() } catch { /* already stopped */ } }, [])

  async function send(e: React.FormEvent) {
    e.preventDefault()
    const body = text.trim()
    if (!body || busy) return
    setBusy(true); setErr('')
    try {
      await api(`/orders/${orderId}/messages`, 'POST', { body, kind: 'text' })
      setText('')
      await load()
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }

  /** One path for a file of any kind: show it going, keep it if it fails, and let the person resend
   *  the same bytes instead of recording the voice note again. */
  async function pushFile(kind: string, file: string, body = '') {
    setErr(''); setRetry(null)
    setPend({ kind, label: ar ? 'بيبعت...' : 'Sending...' })
    try {
      await api(`/orders/${orderId}/messages`, 'POST', { body, kind, file })
      await load()
    } catch (x) {
      setErr((x as Error).message)
      setRetry({ kind, file, body })
    } finally { setPend(null) }
  }

  async function pickPhoto(f: File | null) {
    if (!f) return
    try {
      const data = await resizeImage(f, 1280, 0.72)
      if (data.length > IMG_MAX_CHARS) { setErr(ar ? 'الصورة كبيرة، جرّب واحدة تانية' : 'That photo is too big, try another'); return }
      await pushFile('image', data)
    } catch { setErr(ar ? 'الصورة مش مقروءة' : 'That photo did not load') }
  }

  async function startRec(kind: 'voice' | 'video') {
    if (rec || busy) return
    setErr('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia(kind === 'voice'
        ? { audio: true }
        : { audio: true, video: { width: { ideal: 854 }, height: { ideal: 480 }, frameRate: { ideal: 24 } } })
      const mime = kind === 'voice'
        ? (MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '')
        : (MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus') ? 'video/webm;codecs=vp8,opus' : '')
      const mr = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: kind === 'video' ? 800_000 : undefined } : undefined)
      recRef.current = mr; chunks.current = []
      mr.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.current.push(ev.data) }
      mr.onstop = async () => {
        stream.getTracks().forEach((x) => x.stop())
        window.clearInterval(tick.current)
        setRec(null)
        const blob = new Blob(chunks.current, { type: mr.mimeType || (kind === 'voice' ? 'audio/webm' : 'video/webm') })
        if (!blob.size) return
        const data = await blobToData(blob)
        if (kind === 'video' && data.length > VIDEO_MAX_CHARS) {
          setErr(ar ? 'الفيديو طويل. خليه ٨ ثواني' : 'That video is too long. Keep it to 8 seconds'); return
        }
        await pushFile(kind, data)
      }
      const started = Date.now()
      stopAt.current = started + (kind === 'voice' ? VOICE_MAX_MS : VIDEO_MAX_MS)
      setRec({ kind, ms: 0 })
      tick.current = window.setInterval(() => {
        const ms = Date.now() - started
        setRec({ kind, ms })
        if (Date.now() >= stopAt.current) stopRec()
      }, 250)
      mr.start()
    } catch {
      setErr(kind === 'voice'
        ? (ar ? 'مش قادر أفتح الميكروفون. اتأكد إن المتصفح مسموح له.' : 'Could not open the microphone. Check the browser permission.')
        : (ar ? 'مش قادر أفتح الكاميرا. اتأكد إن المتصفح مسموح له.' : 'Could not open the camera. Check the browser permission.'))
    }
  }
  function stopRec() { try { recRef.current?.stop() } catch { /* already stopped */ } }

  // a tap on a media button must not steal the keyboard or close it: the input keeps its focus
  const hold = (e: React.MouseEvent) => e.preventDefault()

  // KENZ-CHAT-PORTAL: a card carries backdrop-filter, and that makes it the containing block
  // for a fixed child, so the thread opened from the inbox was clipped inside the card. The dialog
  // goes to the body instead, where it belongs.
  return createPortal(<div className="kz-th-bg" role="dialog" aria-modal="true" onClick={onClose}>
    <div className="kz-th" dir={ar ? 'rtl' : 'ltr'} onClick={(e) => e.stopPropagation()}>
      <header className="kz-th-h">
        <div className="kz-th-who">
          <b>{withName || (t ? t.store_name : '...')}</b>
          <span className="muted">{ar ? `طلب #${orderId}` : `Order #${orderId}`}</span>
        </div>
        <button type="button" className="kz-th-x" onClick={onClose} aria-label={ar ? 'إغلاق' : 'Close'}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </header>
      <div className="kz-th-msgs">
        {t && t.messages.length === 0 && <p className="muted kz-th-empty">
          {ar ? 'مفيش رسايل لسه. اسأل عن المقاس أو اللون أو ميعاد التوصيل، أو ابعت صورة.' : 'No messages yet. Ask about size, colour or delivery, or send a photo.'}
        </p>}
        {t?.messages.map((m) => <div key={m.id} className={'kz-th-m' + (m.mine ? ' mine' : '') + (m.kind !== 'text' ? ' has-att' : '')}>
          {m.kind !== 'text' && <Att orderId={orderId} msg={m} ar={ar} />}
          {m.body && <div className="kz-th-b">{m.body}</div>}
          <div className="kz-th-w">{m.role === 'seller' ? (ar ? 'المتجر' : 'Store') : (ar ? 'العميل' : 'Buyer')} · {when(m.created_at)}</div>
        </div>)}
        {pend && <div className="kz-th-m mine kz-th-pend">
          <div className="kz-th-b"><span className="kz-spin" aria-hidden="true" /> {pend.label}</div>
        </div>}
        <div ref={end} />
      </div>
      {rec && <div className="kz-th-rec">
        <span className="kz-th-dot" aria-hidden="true" />
        <b>{rec.kind === 'voice' ? (ar ? 'بيسجل صوت' : 'Recording voice') : (ar ? 'بيسجل فيديو' : 'Recording video')}</b>
        <span className="kz-th-timer">{clock(rec.ms)}</span>
        <span className="muted">{rec.kind === 'voice' ? `/ ${clock(VOICE_MAX_MS)}` : `/ ${clock(VIDEO_MAX_MS)}`}</span>
        <button type="button" className="kz-th-stop" onClick={stopRec}>{ar ? 'وقف وابعت' : 'Stop and send'}</button>
      </div>}
      {err && <div className="err kz-th-err">{err}</div>}
      {retry && <div className="kz-th-retry">
        <span>{ar ? 'المرفق ما اتبعتش.' : 'The attachment did not send.'}</span>
        <button type="button" onClick={() => pushFile(retry.kind, retry.file, retry.body)}>{ar ? 'جرّب تاني' : 'Try again'}</button>
        <button type="button" className="kz-th-drop" onClick={() => { setRetry(null); setErr('') }}>{ar ? 'امسح' : 'Discard'}</button>
      </div>}
      <form className="kz-th-form" onSubmit={send}>
        <input ref={photoIn} type="file" accept="image/*" capture="environment" hidden
          onChange={(e) => { const f = e.target.files?.[0] || null; e.target.value = ''; void pickPhoto(f) }} />
        <button type="button" className="kz-th-att-btn" onMouseDown={hold} onClick={() => photoIn.current?.click()}
          disabled={!!rec || !!pend} aria-label={ar ? 'صورة' : 'Photo'} title={ar ? 'صورة' : 'Photo'}>
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 8.5h3l1.6-2.2h7.8L17.5 8.5h3v10h-17z" /><circle cx="12" cy="13" r="3.4" /></svg>
        </button>
        <button type="button" className={'kz-th-att-btn' + (rec?.kind === 'video' ? ' on' : '')} onMouseDown={hold}
          onClick={() => (rec?.kind === 'video' ? stopRec() : startRec('video'))} disabled={!!pend || rec?.kind === 'voice'}
          aria-label={ar ? 'فيديو' : 'Video'} title={ar ? 'فيديو' : 'Video'}>
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="6.5" width="12.5" height="11" rx="2" /><path d="M15.5 11l5.5-3v8l-5.5-3z" /></svg>
        </button>
        <button type="button" className={'kz-th-att-btn' + (rec?.kind === 'voice' ? ' on' : '')} onMouseDown={hold}
          onClick={() => (rec?.kind === 'voice' ? stopRec() : startRec('voice'))} disabled={!!pend || rec?.kind === 'video'}
          aria-label={ar ? 'تسجيل صوتي' : 'Voice note'} title={ar ? 'تسجيل صوتي' : 'Voice note'}>
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></svg>
        </button>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000}
          placeholder={ar ? 'اكتب رسالتك...' : 'Write a message...'} />
        <button type="submit" disabled={busy || !text.trim()}>{busy ? '...' : (ar ? 'ابعت' : 'Send')}</button>
      </form>
    </div>
  </div>, document.body)
}
