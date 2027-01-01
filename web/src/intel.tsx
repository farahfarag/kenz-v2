// KENZ-WEEKLY + KENZ-INTEL + KENZ-QR: the three blocks that turn the store's own numbers into answers,
// plus the store's link as a printable QR code. Everything on this page comes from the server's real data.
import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { egp } from './shared'
import { t, useLang, getLang } from './i18n'
import { Icon } from './theme'
import { qrMatrix } from './qr'

type Intel = {
  month: { name: string; sales: number; cost_of_goods: number; expenses: number; net_profit: number; orders: number }
  last_month: { name: string; sales: number; expenses: number; orders: number; net_profit: number }
  best_product: { name: string; units: number; profit: number; sales: number } | null
  losing_product: { name: string; units: number; profit: number; sales: number } | null
  expenses: { this_month: number; last_month: number; change_percent: number | null; went_up: boolean | null }
  forecast: { next_month_sales: number; this_month_projected: number; basis: string }
  days_elapsed: number
  days_in_month: number
}

/** The cat's weekly summary: sales, best product, one tip. Gemini writes it; the server falls back to plain
 *  sentences from the same numbers when the free key is busy, so the card is never empty. */
export function WeeklyCard() {
  const lang = useLang()   // the card follows the language switch, and the summary is written in that language
  const [d, setD] = useState<{ text: string; source: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const load = async (refresh = false) => {
    setBusy(true); setErr('')
    try { setD(await api(`/assistant/weekly?lang=${lang}${refresh ? '&refresh=1' : ''}`)) }
    catch (x) { setErr((x as Error).message) }
    setBusy(false)
  }
  useEffect(() => { load() }, [lang])
  return <div className="card kz-weekly">
    <div className="card-head">
      <h3><Icon name="chat" size={16} /> {t('ملخص الأسبوع من كنز')}</h3>
      <button type="button" className="link" onClick={() => load(true)} disabled={busy}>{busy ? '...' : t('تحديث')}</button>
    </div>
    {err && <div className="err">{err}</div>}
    {!d && !err && <p className="muted">{t('بجهز ملخص الأسبوع...')}</p>}
    {d && <div className="kz-weekly-body">{d.text.split('\n').filter(Boolean).map((line, i) => <p key={i}>{line}</p>)}</div>}
    {d && <div className="muted kz-weekly-note">{d.source === 'ai' ? t('مكتوب من كنز على أرقام متجرك') : t('من أرقام متجرك مباشرة')}</div>}
  </div>
}

/** The Intelligence block: net profit this month, the product that earns most and the one that loses,
 *  whether expenses went up, and a simple forecast. The server does the arithmetic; nothing here is invented. */
export function IntelligenceCard({ onUpgrade, allowed }: { onUpgrade: () => void; allowed: boolean }) {
  useLang()
  const [d, setD] = useState<Intel | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { if (allowed) api<Intel>('/summary/intelligence').then(setD).catch((x) => setErr((x as Error).message)) }, [allowed])
  if (!allowed) {
    return <div className="card kz-lockedcard kz-intel" role="button" tabIndex={0} onClick={onUpgrade} aria-label={t('Kenz Intelligence — متاح في PRO')}>
      <div className="card-head"><h3><Icon name="trend" size={16} /> Kenz Intelligence</h3></div>
      <div className="kz-lc-lock"><Icon name="lock" size={14} /> {t('متاح في PRO')}</div>
      <p className="muted">{t('أرقام متجرك تتحول لإجابات: مين بيكسب، مين بيخسر، والمصاريف، وتوقع الشهر الجاي.')}</p>
    </div>
  }
  return <div className="card kz-intel">
    <div className="card-head"><h3><Icon name="trend" size={16} /> Kenz Intelligence</h3><span className="muted">{t('من أرقام متجرك')}</span></div>
    {err && <div className="err">{err}</div>}
    {!d && !err && <p className="muted">{t('بحسب...')}</p>}
    {d && <>
      <div className="kz-intel-rows">
        <div className="row line"><span>{t('صافي ربح الشهر')}</span><b className={d.month.net_profit >= 0 ? 'pos' : 'neg'}>{egp(d.month.net_profit)}</b></div>
        <div className="row line"><span>{t('أكتر منتج بيكسب')}</span><b>{d.best_product ? `${d.best_product.name} · ${egp(d.best_product.profit)}` : t('مفيش مبيعات لسه')}</b></div>
        <div className="row line"><span>{t('منتج بيخسر')}</span><b>{d.losing_product ? `${d.losing_product.name} · ${egp(d.losing_product.profit)}` : t('مفيش')}</b></div>
        <div className="row line"><span>{t('المصاريف')}</span><b>{d.expenses.change_percent === null ? egp(d.expenses.this_month)
          : <>{d.expenses.went_up ? '↑' : '↓'} {Math.abs(d.expenses.change_percent)}% <span className="muted">{t('عن الشهر اللي فات')}</span></>}</b></div>
        <div className="row line"><span>{t('توقع الشهر الجاي')}</span><b>{egp(d.forecast.next_month_sales)}</b></div>
      </div>
      <div className="muted kz-intel-note">{t('التوقع تقدير من أرقام الشهر ده والشهر اللي فات، مش وعد.')}</div>
    </>}
  </div>
}

function downloadQrPng(text: string, name: string) {
  const m = qrMatrix(text)
  const quiet = 4, scale = 10
  const n = (m.length + quiet * 2) * scale
  const c = document.createElement('canvas')
  c.width = n; c.height = n
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, n, n)
  ctx.fillStyle = '#0f1b3d'
  for (let r = 0; r < m.length; r++) for (let col = 0; col < m.length; col++) {
    if (m[r][col]) ctx.fillRect((col + quiet) * scale, (r + quiet) * scale, scale, scale)
  }
  const a = document.createElement('a')
  a.href = c.toDataURL('image/png')
  a.download = name
  a.click()
}

/** The QR of any link, drawn in the page: no picture request, no service, works offline. */
function QrSvg({ text, px }: { text: string; px: number }) {
  let m: boolean[][] = []
  try { m = qrMatrix(text) } catch { m = [] }
  const size = m.length + 8   // four modules of quiet zone on each side, as a scanner expects
  const path = m.map((row, r) => row.map((on, c) => (on ? `M${c + 4} ${r + 4}h1v1h-1z` : '')).join('')).join('')
  return <svg viewBox={`0 0 ${size} ${size}`} width={px} height={px} role="img" shapeRendering="crispEdges" aria-label={t('كود QR لصفحة المتجر')}>
    <rect width={size} height={size} fill="#fff" />
    <path d={path} fill="#0f1b3d" />
  </svg>
}

/** Customer side of the store page: share the store through the phone's own share sheet, copy the link,
 *  or show the QR. Three small buttons, so it stays out of the way of the products. */
export function StoreShare({ name, slug }: { name: string; slug: string }) {
  useLang()
  const [copied, setCopied] = useState(false)
  const [qr, setQr] = useState(false)
  const link = `${location.origin}/store/${encodeURIComponent(slug)}`   // KENZ-ROUTES: the store's own address
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800) }
    catch { setCopied(false) }
  }
  const share = async () => {
    const text = getLang() === 'en' ? `Have a look at ${name} on Kenz` : `شوف متجر ${name} على كنز`
    const nav = navigator as Navigator & { share?: (d: { title: string; text: string; url: string }) => Promise<void> }
    if (typeof nav.share === 'function') {
      try { await nav.share({ title: name, text, url: link }); return }
      catch (e) { if ((e as Error).name === 'AbortError') return }   // she closed the sheet: not a failure
    }
    await copy()   // a desktop browser has no share sheet: the link on the clipboard is the next best thing
  }
  return <div className="kz-share">
    <button type="button" className="kz-share-b" onClick={share}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" /></svg>
      {t('شارك المتجر')}
    </button>
    <button type="button" className="kz-share-b" onClick={copy}>{copied ? t('اتنسخ') : t('انسخ اللينك')}</button>
    <button type="button" className={'kz-share-b kz-share-qrb' + (qr ? ' on' : '')} onClick={() => setQr((v) => !v)} aria-expanded={qr} aria-label={t('كود QR لصفحة المتجر')}>QR</button>
    {qr && <div className="kz-share-box"><QrSvg text={link} px={132} /><span className="kz-share-url" dir="ltr">{link}</span></div>}
  </div>
}

/** The store's own link, with a QR code she can print and put in the shop. */
export function StoreLinkCard({ slug, name }: { slug: string; name: string }) {
  useLang()
  const [copied, setCopied] = useState(false)
  const link = `${location.origin}/store/${encodeURIComponent(slug)}`   // KENZ-ROUTES: the store's own address
  const box = useRef<HTMLDivElement>(null)
  let matrix: boolean[][] = []
  try { matrix = qrMatrix(link) } catch { matrix = [] }
  const size = matrix.length + 8   // four modules of quiet zone on each side, as a scanner expects
  const path = matrix.map((row, r) => row.map((on, c) => on ? `M${c + 4} ${r + 4}h1v1h-1z` : '').join('')).join('')
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800) }
    catch { setCopied(false) }
  }
  return <div className="card kz-link">
    <div className="card-head"><h4 className="card-t">{t('لينك المتجر والـ QR')}</h4></div>
    <p className="muted">{t('ده لينك متجرك. اطبعه أو حطه في المحل، وأي حد يصوّره بكاميرا الموبايل يفتح صفحة متجرك على كنز.')}</p>
    <div className="kz-link-row">
      <div className="kz-link-txt">
        <span className="kz-link-url" dir="ltr">{link}</span>
        <div className="acts">
          <button type="button" className="btn-sm" onClick={copy}>{copied ? t('اتنسخ') : t('انسخ اللينك')}</button>
          <button type="button" className="btn-sm" onClick={() => downloadQrPng(link, `kenz-qr-${slug}.png`)}>{t('نزّل صورة الـ QR')}</button>
        </div>
      </div>
      <div className="kz-qr" ref={box} aria-label={t('كود QR لصفحة المتجر')}>
        <svg viewBox={`0 0 ${size} ${size}`} role="img" shapeRendering="crispEdges">
          <rect width={size} height={size} fill="#fff" />
          <path d={path} fill="#0f1b3d" />
        </svg>
      </div>
    </div>
    <div className="muted kz-link-note">{t('الاسم على الكود')}: <b>{name}</b></div>
  </div>
}
