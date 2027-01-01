import { useEffect, useState } from 'react'
import { api } from './api'
import { useLang } from './i18n'
import { OrderThread } from './orderchat'

/** KENZ-CHATS: the store's inbox. Every order that has a thread, newest activity first, with the
 *  order number and the customer on the row and this person's own unread count. Opening a row opens
 *  the same thread the order screen opens - one conversation, two doors.
 *  Nothing on this screen carries money: the row is the order number, the customer, the last message
 *  and how many are waiting, so a person on orders only sees exactly what their role allows. */
type Row = { order_id: number; customer_name: string; last_body: string; last_at: string
  last_role: string; last_kind: string; count: number; unread: number }

const when = (iso: string) => {
  if (!iso) return ''
  const d = new Date(iso.endsWith('Z') ? iso : iso + 'Z')
  const now = new Date()
  const same = d.toDateString() === now.toDateString()
  if (same) return d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
  return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' })
}

export function Chats() {
  const ar = useLang() !== 'en'
  const [rows, setRows] = useState<Row[] | null>(null)
  const [err, setErr] = useState('')
  // KENZ-FIX-41: a store with a hundred threads needs a way to find one, and a way to see only the
  // ones still waiting for an answer.
  const [q, setQ] = useState('')
  const [onlyUnread, setOnlyUnread] = useState(false)
  const [open, setOpen] = useState<{ id: number; name: string } | null>(null)

  const load = () => api<Row[]>('/chats').then(setRows).catch((x) => setErr((x as Error).message))
  useEffect(() => { load() }, [])
  // the other side can write while this screen is open, and the badge should not lie
  useEffect(() => {
    const id = window.setInterval(load, 20000)
    return () => window.clearInterval(id)
  }, [])

  const unreadAll = (rows || []).reduce((n, r) => n + (r.unread || 0), 0)
  const shown = (rows || []).filter((r) => {
    if (onlyUnread && !r.unread) return false
    const term = q.trim().toLowerCase()
    if (!term) return true
    return (r.customer_name || '').toLowerCase().includes(term) || String(r.order_id).includes(term) || (r.last_body || '').toLowerCase().includes(term)
  })

  return <div className="card kz-chats">
    <div className="card-head">
      <h3>{ar ? 'الشاتات' : 'Chats'} <span className="cnt">{rows ? rows.length : ''}</span></h3>
      <div className="kz-chats-tools">
        {unreadAll > 0 && <span className="kz-chat-badge">{unreadAll}</span>}
        {/* KENZ-FIX-41: the list refreshes itself every 20 seconds; the button is only for impatience */}
        <button type="button" className="btn-sm" onClick={() => { setErr(''); load() }} title={ar ? 'الشاتات بتتحدث لوحدها، الزرار ده لو مستعجل' : 'The list refreshes itself; this is for when you are in a hurry'}>{ar ? 'تحديث' : 'Refresh'}</button>
      </div>
    </div>
    {rows !== null && rows.length > 0 && <div className="kz-chat-tools">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={ar ? 'ابحث باسم العميل أو رقم الطلب' : 'Search by customer or order number'} aria-label={ar ? 'بحث في الشاتات' : 'Search chats'} />
      <button type="button" className={'btn-sm' + (onlyUnread ? ' on' : '')} aria-pressed={onlyUnread} onClick={() => setOnlyUnread((v) => !v)}>
        {ar ? 'غير المقروء بس' : 'Unread only'} {unreadAll > 0 ? `(${unreadAll})` : ''}
      </button>
    </div>}
    {err && <div className="err">{err}</div>}
    {rows === null ? <p className="muted">{ar ? 'بيحمل...' : 'Loading...'}</p>
      : rows.length === 0 ? <p className="muted kz-chat-none">{ar
        ? 'مفيش شاتات لسه. أي عميل يفتح شات على طلب، المحادثة بتظهر هنا لوحدها من غير ما تعمل حاجة.'
        : 'No chats yet. When a customer writes about an order, the conversation appears here by itself.'}</p>
      : shown.length === 0 ? <p className="muted kz-chat-none">{ar ? 'مفيش محادثة بالاسم ده.' : 'No conversation matches that.'}</p>
        : <div className="kz-chat-list">
          {shown.map((r) => <button type="button" key={r.order_id}
            className={'kz-chat-row' + (r.unread > 0 ? ' unread' : '')}
            onClick={() => setOpen({ id: r.order_id, name: r.customer_name })}>
            <span className="kz-chat-av" aria-hidden="true">{(r.customer_name || '?').trim().charAt(0)}</span>
            <span className="kz-chat-mid">
              <span className="kz-chat-top">
                <b>{r.customer_name || (ar ? 'عميل' : 'Customer')}</b>
                <span className="kz-chat-no" dir="ltr">#{r.order_id}</span>
              </span>
              <span className="kz-chat-last">
                {r.last_role === 'seller' && <span className="kz-chat-you">{ar ? 'انت: ' : 'You: '}</span>}
                {/* KENZ-CHAT-FILES: a row whose last message is a file says what the file is, not its bytes */}
                {r.last_kind === 'image' ? (ar ? '📷 صورة' : '📷 Photo')
                  : r.last_kind === 'voice' ? (ar ? '🎤 رسالة صوتية' : '🎤 Voice note')
                    : r.last_kind === 'video' ? (ar ? '🎬 فيديو' : '🎬 Video') : r.last_body}
              </span>
            </span>
            <span className="kz-chat-end">
              <span className="kz-chat-when">{when(r.last_at)}</span>
              {r.unread > 0 && <span className="kz-chat-badge">{r.unread}</span>}
            </span>
          </button>)}
        </div>}
    {open && <OrderThread orderId={open.id} withName={open.name} onClose={() => { setOpen(null); load() }} />}
  </div>
}
