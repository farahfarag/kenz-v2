import './kenz-header.css'
// Themes for Kenz: the default purple-pink, Ocean, and the warm beige one, each in light and dark.
// The choice is remembered in the browser, so the site opens the way she left it.
import { useEffect, useState, type ReactNode } from 'react'
import { setLang, useLang } from './i18n'

export type ThemeId = 'kenz' | 'ocean' | 'warm'
export type ModeId = 'auto' | 'light' | 'dark'

const TKEY = 'kz_theme'
const MKEY = 'kz_mode'

export const THEMES: { id: ThemeId; ar: string; en: string; dot: string }[] = [
  { id: 'kenz', ar: 'كنز البنفسجي', en: 'Kenz purple', dot: 'linear-gradient(135deg,#7c3aed,#db2777)' },
  { id: 'ocean', ar: 'أوشن أزرق', en: 'Ocean blue', dot: 'linear-gradient(135deg,#2563eb,#06b6d4)' },
  { id: 'warm', ar: 'دافي بيج', en: 'Warm beige', dot: 'linear-gradient(135deg,#8a5a3b,#c9996b)' },
]

const subs = new Set<() => void>()
const emit = () => { subs.forEach((f) => f()) }

export function getTheme(): ThemeId {
  try { const v = localStorage.getItem(TKEY); if (v === 'ocean' || v === 'warm') return v } catch { /* private mode */ }
  return 'kenz'
}
export function getMode(): ModeId {
  try { const v = localStorage.getItem(MKEY); if (v === 'light' || v === 'dark') return v } catch { /* private mode */ }
  return 'auto'
}
function deviceDark() {
  try { return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) } catch { return false }
}
function apply() {
  if (typeof document === 'undefined') return
  const html = document.documentElement
  const mode = getMode()
  const dark = mode === 'dark' || (mode === 'auto' && deviceDark())
  html.setAttribute('data-theme', getTheme())
  html.setAttribute('data-mode', dark ? 'dark' : 'light')
  html.style.colorScheme = dark ? 'dark' : 'light'
}
apply()
if (typeof window !== 'undefined') {
  try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (getMode() === 'auto') apply() }) } catch { /* older browser */ }
}
export function setTheme(t: ThemeId) { try { localStorage.setItem(TKEY, t) } catch { /* private mode */ } apply(); emit() }
export function setMode(m: ModeId) { try { localStorage.setItem(MKEY, m) } catch { /* private mode */ } apply(); emit() }

export function useTheme() {
  const [, force] = useState(0)
  useEffect(() => { const f = () => force((n) => n + 1); subs.add(f); return () => { subs.delete(f) } }, [])
  return { theme: getTheme(), mode: getMode() }
}

/** Arabic / English, the same two buttons that have always been in Settings. */
export function LangPill() {
  const lang = useLang()
  return <div className="langpick" data-i18n-skip>
    <button type="button" className={lang === 'ar' ? 'on' : ''} onClick={() => setLang('ar')}>العربية</button>
    <button type="button" className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>English</button>
  </div>
}

/** The theme chooser: three looks, and light / dark / follow the device. */
export function ThemeSettings() {
  const { theme, mode } = useTheme()
  const ar = useLang() !== 'en'
  const modes: { id: ModeId; ar: string; en: string }[] = [
    { id: 'auto', ar: 'زي الجهاز', en: 'Auto' },
    { id: 'light', ar: 'فاتح', en: 'Light' },
    { id: 'dark', ar: 'غامق', en: 'Dark' },
  ]
  return <div className="kz-theme">
    <h3>{ar ? 'المظهر' : 'Theme'}</h3>
    <div className="theme-row">
      {THEMES.map((t) => <button key={t.id} type="button" className={'theme-pick' + (theme === t.id ? ' on' : '')}
        aria-pressed={theme === t.id} onClick={() => setTheme(t.id)}>
        <i style={{ background: t.dot }} /><span>{ar ? t.ar : t.en}</span>
      </button>)}
    </div>
    <h3 className="kz-h3b">{ar ? 'الوضع' : 'Light or dark'}</h3>
    <div className="theme-row">
      {modes.map((m) => <button key={m.id} type="button" className={'mode-pick' + (mode === m.id ? ' on' : '')}
        aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>{ar ? m.ar : m.en}</button>)}
    </div>
  </div>
}

/** Font-safe icons. Emoji glyphs come out as empty boxes on some Windows machines, so every icon in
 *  the chrome is a small inline SVG that inherits the text colour and never depends on a font. */
const ICONS: Record<string, ReactNode> = {
  grid: <><rect x="3" y="3" width="7.2" height="7.2" rx="1.6" /><rect x="13.8" y="3" width="7.2" height="7.2" rx="1.6" /><rect x="3" y="13.8" width="7.2" height="7.2" rx="1.6" /><rect x="13.8" y="13.8" width="7.2" height="7.2" rx="1.6" /></>,
  box: <><path d="M3.6 7.6 12 3.2l8.4 4.4v8.8L12 20.8 3.6 16.4z" /><path d="M3.6 7.6 12 12l8.4-4.4M12 12v8.8" /></>,
  chat: <><path d="M20.5 12.2c0 3.9-3.8 7-8.5 7-1 0-2-.1-2.9-.4L4.5 20l1.2-3.4A6.6 6.6 0 0 1 3.5 12.2c0-3.9 3.8-7 8.5-7s8.5 3.1 8.5 7z" /></>,
  list: <><path d="M8.5 6h12M8.5 12h12M8.5 18h12" /><circle cx="4" cy="6" r="1.3" /><circle cx="4" cy="12" r="1.3" /><circle cx="4" cy="18" r="1.3" /></>,
  receipt: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8.5h6M9 12.5h6" /></>,
  chart: <><path d="M4.5 20V11M10 20V4.5M15.5 20v-6M21 20V8" /><path d="M2.5 20h19" /></>,
  shop: <><path d="M4 9.5h16V20H4z" /><path d="M3 9.5 4.6 4h14.8L21 9.5" /><path d="M9.5 20v-5.5h5V20" /></>,
  bag: <><path d="M5 8h14l-1.2 12H6.2z" /><path d="M9 8V6.2a3 3 0 0 1 6 0V8" /></>,
  cart: <><circle cx="9.5" cy="19.5" r="1.5" /><circle cx="18" cy="19.5" r="1.5" /><path d="M2.5 3.5h3l2.5 10.5h10.5L21 7H6" /></>,
  trend: <><path d="M4 17 10 11l4 3 6-7" /><path d="M15 7h5v5" /></>,
  warn: <><path d="M12 3.5 2.8 20h18.4z" /><path d="M12 9.5v4.2M12 16.6v.2" /></>,
  sun: <><circle cx="12" cy="12" r="4.2" /><path d="M12 2.2v2.4M12 19.4v2.4M2.2 12h2.4M19.4 12h2.4M5 5l1.7 1.7M17.3 17.3 19 19M19 5l-1.7 1.7M6.7 17.3 5 19" /></>,
  gear: <><circle cx="12" cy="12" r="3.2" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
  camera: <><path d="M3.5 8.5h3l1.5-2.5h8L17.5 8.5h3v11h-17z" /><circle cx="12" cy="14" r="3.4" /></>,
  shirt: <><path d="M8.5 4 5 6 3 10l3 2v8h12v-8l3-2-2-4-3.5-2-2 2.2a3.2 3.2 0 0 1-4 0z" /></>,
  ring: <><circle cx="12" cy="15.5" r="5" /><path d="M9 8.5h6L13.5 5h-3z" /></>,
  users: <><circle cx="9" cy="8" r="3.4" /><path d="M3 20c0-3.3 2.7-5.6 6-5.6s6 2.3 6 5.6" /><path d="M16.2 4.9a3.2 3.2 0 0 1 0 6.2M17.6 14.7c2.1.6 3.4 2.3 3.4 4.6" /></>,
  lock: <><rect x="4.5" y="10.5" width="15" height="10" rx="2.6" /><path d="M8.2 10.5V7.8a3.8 3.8 0 0 1 7.6 0v2.7" /><path d="M12 14.6v2.2" /></>,
  // KENZ-FIX-41: the small marks the new controls need - show a password, a tick on a plan, the two
  // ends of a quantity, and share.
  eye: <><path d="M2.6 12S6.1 5.6 12 5.6 21.4 12 21.4 12 17.9 18.4 12 18.4 2.6 12 2.6 12z" /><circle cx="12" cy="12" r="3.1" /></>,
  eyeoff: <><path d="M4 4l16 16" /><path d="M9.8 5.8A9.4 9.4 0 0 1 12 5.6c5.9 0 9.4 6.4 9.4 6.4a17.6 17.6 0 0 1-2.7 3.4" /><path d="M6.4 7.9A17 17 0 0 0 2.6 12S6.1 18.4 12 18.4c1.2 0 2.3-.2 3.3-.6" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>,
  check: <path d="M4.6 12.6l4.9 4.9L19.4 6.6" />,
  plus: <path d="M12 5.2v13.6M5.2 12h13.6" />,
  minus: <path d="M5.2 12h13.6" />,
  share: <><circle cx="18" cy="5.2" r="2.9" /><circle cx="6" cy="12" r="2.9" /><circle cx="18" cy="18.8" r="2.9" /><path d="M8.6 13.5l6.8 3.9M15.4 6.6l-6.8 3.9" /></>,
  // KENZ-COUPON: a ticket for the discount codes page
  tag: <><path d="M3.6 12.4V5.2a1.6 1.6 0 0 1 1.6-1.6h7.2l8 8-8.8 8.8z" /><circle cx="8.4" cy="8.4" r="1.5" /></>,
}
export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return <svg className="kzic" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
    strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{ICONS[name] ?? ICONS.box}</svg>
}

/** An older main.tsx calls initTheme() before it renders. The theme is already applied when this file
 * loads, so this only keeps that call working instead of crashing the page. */
export function initTheme() { apply() }

/* KENZ-HEADER: the two switches that sit in every header. They call the same setLang / setMode the
 * Settings page uses, so the app still has one language and one theme, not a second pair. */
export function HeaderTools() {
  const lang = useLang()
  const { mode } = useTheme()
  const ar = lang !== 'en'
  const dark = mode === 'dark' || (mode === 'auto' && deviceDark())
  const langLabel = ar ? 'Switch to English' : 'التبديل إلى العربية'
  const modeLabel = dark ? (ar ? 'الوضع الفاتح' : 'Light mode') : (ar ? 'الوضع الغامق' : 'Dark mode')
  return <div className="kz-htools" data-i18n-skip>
    <button type="button" className="kz-hlang" onClick={() => setLang(ar ? 'en' : 'ar')} title={langLabel} aria-label={langLabel}>
      {ar ? 'English' : 'العربية'}
    </button>
    <button type="button" className="kz-hmode" onClick={() => setMode(dark ? 'light' : 'dark')} title={modeLabel} aria-label={modeLabel} aria-pressed={dark}>
      {dark
        ? <Icon name="sun" size={17} />
        : <svg className="kzic" viewBox="0 0 24 24" width={17} height={17} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M20.6 14.4A8.7 8.7 0 0 1 9.6 3.4a8.7 8.7 0 1 0 11 11z" /></svg>}
    </button>
  </div>
}
