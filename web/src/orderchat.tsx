import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { useLang } from './i18n'

/** KENZ-ORDER-CHAT: the buyer and the store's owner about one order, inside the site.
 *  The thread belongs to the order, so both sides see the same conversation and nothing else: the
 *  server answers only the two people on that order, and a stranger gets "not found". */
type Msg = { id: number; role: string; body: string; created_at: string; mine: boolean }
type Thread = { order_id: number; me: string; store_name: string; messages: Msg[] }

const when = (iso: string) => {
  const d = new Date(iso.endsWith('Z') ? iso : iso + 'Z')
  return d.toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export function OrderThread({ orderId, withName, onClose }: { orderId: number; withName?: string; onClose: () => void }) {
  const ar = useLang() !== 'en'
  const [t, setT] = useState<Thread | null>(null)
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement | null>(null)

  const load = () => api<Thread>(`/orders/${orderId}/messages`).then(setT).catch((x) => setErr((x as Error).message))
  useEffect(() => {
    load()
    const id = window.setInterval(load, 8000)   // the other side may answer while it is open
    return () => window.clearInterval(id)
  }, [orderId])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [t?.messages.length])

  async function send(e: React.FormEvent) {
    e.preventDefault()
    const body = text.trim()
    if (!body || busy) return
    setBusy(true); setErr('')
    try {
      await api(`/orders/${orderId}/messages`, 'POST', { body })
      setText('')
      await load()
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }

  return <div className="kz-th-bg" role="dialog" aria-modal="true" onClick={onClose}>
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
          {ar ? 'مفيش رسايل لسه. اسأل عن المقاس أو اللون أو ميعاد التوصيل.' : 'No messages yet. Ask about size, colour or delivery.'}
        </p>}
        {t?.messages.map((m) => <div key={m.id} className={'kz-th-m' + (m.mine ? ' mine' : '')}>
          <div className="kz-th-b">{m.body}</div>
          <div className="kz-th-w">{m.role === 'seller' ? (ar ? 'المتجر' : 'Store') : (ar ? 'العميل' : 'Buyer')} · {when(m.created_at)}</div>
        </div>)}
        <div ref={end} />
      </div>
      {err && <div className="err kz-th-err">{err}</div>}
      <form className="kz-th-form" onSubmit={send}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000}
          placeholder={ar ? 'اكتب رسالتك...' : 'Write a message...'} />
        <button type="submit" disabled={busy || !text.trim()}>{busy ? '...' : (ar ? 'ابعت' : 'Send')}</button>
      </form>
    </div>
  </div>
}
