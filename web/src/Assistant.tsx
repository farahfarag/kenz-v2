import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { auth } from './api'
import { useLang } from './i18n'

// ---- site footer: the three things that get filled in once the accounts exist -----------
// The site's name. She decided on Kenz; the footer does not read it from the logo any more.
export const FOOTER_BRAND = 'Kenz'
// The address the footer shows. Replace this one string when Farah gives the address.
export const FOOTER_EMAIL = 'kenz.eg.app@gmail.com'
// The social accounts. All three icons are in the footer; an account with no URL shows its icon
// unlinked, and putting the profile URL in turns that icon into a real link. One line per account.
// KENZ-FIX-45: the footer carries the three accounts again, as it did before fix 44 - email, Instagram,
// Facebook and TikTok, same icons, same place, same hover. The two lines to change are facebook and
// tiktok below: swap the address after the colon and nothing else needs touching.
export const FOOTER_SOCIAL: Record<'instagram' | 'facebook' | 'tiktok', string> = {
  instagram: 'https://www.instagram.com/kenz.eg.app',
  // KENZ-FB: the Kenz page. This is the address the share link resolves to (facebook.com/people/Kenz/61597690395599),
  // not the share link itself, which expires. No handle is shown beside it because the page has no @username yet.
  facebook: 'https://www.facebook.com/people/Kenz/61597690395599/',
  // KENZ-TIKTOK: the account she opened on 26 December. Same handle as the Instagram one, opened in a
  // new tab like the other two, and no handle is written beside it - the footer stays three bare icons.
  tiktok: 'https://www.tiktok.com/@kenz.eg.app',
}
// the handle shown as text beside the icon in the footer's contact column
export const FOOTER_HANDLE: Record<'instagram' | 'facebook' | 'tiktok', string> = {
  instagram: '',
  facebook: '',
  tiktok: '',
}
// ----------------------------------------------------------------------------------------

// Added by install-kenz-assistant. The existing corner cat (.sp-cat, from Mascot.tsx) becomes the launcher:
// click it and a chat panel opens above it. Everyone sees the welcome (also on the landing page, logged out).
// Store numbers come from POST /assistant/chat and only for a logged-in seller; guests and buyers never reach it.
const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'
type Msg = { role: 'user' | 'assistant'; text: string; bad?: boolean; order?: OrdNote }
// KENZ-ORDER-STATUS: one order card inside the chat, drawn from the customer's own order
type OrdNote = { id: number; store: string; status: string; total: number; at: string }

const CSS = `
.kz-panel,.kz-panel *{color-scheme:inherit}
.kz-panel{position:fixed;z-index:2600;max-width:calc(100vw - 20px);display:flex;flex-direction:column;
  background:var(--surface,#fff) !important;color:var(--ink,#0f1b3d) !important;border-radius:18px;box-shadow:0 18px 50px #0006;overflow:hidden;font-size:.95rem;
  will-change:transform;animation:kzpanel .22s cubic-bezier(.2,.9,.3,1) both}
@keyframes kzpanel{from{opacity:0;transform:translateY(6px) scale(.98)}to{opacity:1;transform:none}}
.kz-head{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;color:#fff;font-weight:800;background:linear-gradient(90deg,var(--c1,#7c3aed),var(--c2,#db2777))}
.kz-head button{background:none;border:0;color:#fff;font-size:1.3rem;cursor:pointer;line-height:1}
.kz-msgs{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px;background:var(--surface2,#faf5ff)}
.kz-b{max-width:86%;padding:8px 12px;border-radius:14px;white-space:pre-wrap;word-break:break-word;line-height:1.5}
.kz-b.user{align-self:flex-end;background:var(--c1,#7c3aed);color:#fff}
.kz-b.assistant{align-self:flex-start;background:var(--surface,#fff);color:var(--ink,#0f1b3d);border:1px solid var(--line,#e9d5ff)}
.kz-b.bad{background:#fee2e2;border-color:#fecaca;color:#991b1b}
.kz-ord{align-self:flex-start;max-width:88%;padding:9px 12px;border-radius:14px;background:var(--surface,#fff);
  border:1px solid var(--line,#e9d5ff);box-shadow:0 1px 4px #7c3aed1a;font-size:.85rem}
.kz-ord-h{display:flex;align-items:center;justify-content:space-between;gap:10px;font-weight:800}
.kz-ord-h b{font-size:.86rem}
.kz-st{font-size:.71rem;font-weight:800;border-radius:999px;padding:2px 9px;white-space:nowrap}
.kz-st.new{background:#e0e7ff;color:#3730a3}
.kz-st.shipped{background:#dbeafe;color:#1d4ed8}
.kz-st.delivered{background:#dcfce7;color:#166534}
.kz-st.canceled{background:#fee2e2;color:#991b1b}
.kz-ord-s{color:var(--muted,#64748b);font-size:.78rem;margin-top:2px}
.kz-ord-f{display:flex;justify-content:space-between;gap:10px;margin-top:6px;padding-top:6px;font-size:.74rem;color:var(--muted,#64748b);border-top:1px dashed var(--line,#e9d5ff)}
html[data-mode=dark] .kz-ord{background:#241d33;border-color:#3d3358}
html[data-mode=dark] .kz-st.new{background:#312e81;color:#c7d2fe}
html[data-mode=dark] .kz-st.shipped{background:#1e3a8a;color:#bfdbfe}
html[data-mode=dark] .kz-st.delivered{background:#14532d;color:#bbf7d0}
html[data-mode=dark] .kz-st.canceled{background:#4c1d1d;color:#fecaca}
.kz-form{display:flex;gap:5px;padding:8px;border-top:1px solid var(--line,#e9d5ff);background:var(--surface,#fff)}
.kz-form input{flex:1;min-width:92px;padding:9px 12px;border-radius:999px;border:1px solid var(--line,#d8b4fe);font:inherit;color:var(--ink,#0f1b3d);background:var(--surface2,#fff)}
.kz-form button{border:0;border-radius:999px;padding:0 12px;color:#fff;font-weight:800;font-size:.9rem;cursor:pointer;background:linear-gradient(90deg,var(--c1,#7c3aed),var(--c2,#db2777))}
.kz-form button:disabled{opacity:.5;cursor:default}
/* KENZ-SHOPCAT: the microphone and the camera sit beside the box, quiet until she needs them */
.kz-form .kz-mic,.kz-form .kz-cam{flex:none;width:34px;height:34px;padding:0;display:inline-grid;place-items:center;
  border-radius:50%;background:var(--surface2,#fff) !important;color:var(--c1,#7c3aed) !important;border:1px solid var(--line,#d8b4fe) !important}
.kz-form .kz-mic:hover,.kz-form .kz-cam:hover{background:color-mix(in srgb,var(--c1,#7c3aed) 10%,var(--surface2,#fff)) !important}
.kz-form .kz-mic.on{background:linear-gradient(90deg,var(--c1,#7c3aed),var(--c2,#db2777)) !important;color:#fff !important;
  border-color:transparent !important;animation:kzPulse 1.4s ease-in-out infinite}
@keyframes kzPulse{0%,100%{box-shadow:0 0 0 0 rgba(219,39,119,.45)}50%{box-shadow:0 0 0 8px rgba(219,39,119,0)}}
@media (prefers-reduced-motion:reduce){.kz-form .kz-mic.on{animation:none}}
.kz-hi{position:fixed;z-index:2600;max-width:min(230px,calc(100vw - 24px));will-change:transform;display:flex;flex-direction:column;gap:2px;font-size:.88rem;padding:9px 28px 9px 14px;border-radius:16px;background:var(--surface,#fff) !important;box-shadow:0 10px 30px #0005;cursor:pointer;animation:kzpop .35s ease-out}
.kz-hi b{color:var(--ink,#1e1b4b) !important;font-weight:800}
.kz-hi span{color:var(--muted2,#374151) !important;font-weight:500;opacity:1 !important}
.kz-hi button{position:absolute;top:2px;inset-inline-end:6px;width:22px;height:22px;padding:0 !important;border:0 !important;background:transparent !important;box-shadow:none !important;font-size:1.1rem;line-height:1;cursor:pointer;color:var(--muted2,#475569) !important}
@keyframes kzpop{from{opacity:0;transform:translateY(8px) scale(.95)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.kz-panel,.kz-hi{animation:none !important}}
.kz-chips{display:flex;flex-wrap:wrap;gap:6px}
.kz-chips button{border:1px solid var(--line,#d8b4fe);background:var(--surface2,#fff);color:var(--c1,#6d28d9);border-radius:999px;padding:5px 10px;font:inherit;font-size:.85rem;cursor:pointer}
@media (max-width:700px){.sp-cat{display:block !important;width:96px;height:56px;bottom:12px}}
@media (max-width:420px){.sp-cat{width:84px;height:49px}}
/* while the page is loading, nothing of the assistant is on screen: no cat, no bubble, no panel */
html.kz-busy .sp-cat,html.kz-busy .kz-hi,html.kz-busy .kz-panel{display:none !important}
/* site footer: three quiet columns on a darker surface, in the page flow at the bottom of the public pages,
   clear of the cat's fixed corner at every width */
.kz-foot{margin:32px 0 0;padding:44px 28px 132px;background:linear-gradient(160deg,var(--d1,#2a1152),var(--d2,#4c1d95));color:var(--foot-ink,#f4eeff);font-size:13px;line-height:1.7;transition:background .25s ease,color .25s ease}
.kz-foot-in{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:34px 44px;max-width:1080px;margin:0 auto;text-align:start;align-items:start;direction:inherit}
/* the brand stays on the left in both languages: that is the shape she asked for, and it keeps the footer clear
   of the cat, which sits in the inline-start corner (the right in Arabic) */
.kz-foot[dir="rtl"] .kz-foot-in>*{direction:rtl;text-align:right}
/* KENZ-FOOT-DIR: the columns follow the page. In Arabic the brand sits on the right, the way every
   other line on the page reads; the contact column ends at the left edge. */
.kz-fname{display:flex;align-items:center;gap:8px;font-weight:800;font-size:18px;letter-spacing:.2px}
.kz-ftag{margin:10px 0 0;max-width:30ch;color:var(--foot-ink,#f4eeff);opacity:.66;font-size:13px}
.kz-fcol h4{margin:0 0 10px;font-size:11px;font-weight:800;letter-spacing:.7px;text-transform:uppercase;color:var(--foot-ink,#f4eeff);opacity:.55}
.kz-fcol a,.kz-fcol button.kz-flink{display:block;margin:0 0 7px;padding:0 !important;background:none !important;background-image:none !important;border:0 !important;box-shadow:none !important;border-radius:0 !important;font:inherit;font-size:13px;color:var(--foot-ink,#f4eeff);opacity:.82;cursor:pointer;text-align:start;text-decoration:none;min-height:0}
.kz-fcol a[dir="ltr"]{text-align:inherit}
.kz-fcol a:hover,.kz-fcol button.kz-flink:hover{background:none !important;color:var(--foot-ink,#fff);opacity:1;text-decoration:underline}
.kz-fcol a:focus-visible,.kz-fcol button.kz-flink:focus-visible{outline:1px solid rgba(255,255,255,.55);outline-offset:3px;border-radius:2px}
.kz-fsoc{display:flex;gap:10px;margin-top:14px}
.kz-fsoc a,.kz-fsoc span{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:50%;border:1px solid rgba(255,255,255,.28);color:var(--foot-ink,#f4eeff);opacity:.85}
.kz-fsoc a:hover{color:var(--foot-ink,#fff);opacity:1;border-color:rgba(255,255,255,.62)}
.kz-fsoc svg{width:16px;height:16px;display:block}
.kz-fcopy{max-width:1080px;margin:30px auto 0;padding-top:14px;border-top:1px solid rgba(255,255,255,.16);text-align:center;color:var(--foot-ink,#f4eeff);opacity:.62;font-size:12px}
@media (max-width:820px){.kz-foot-in{grid-template-columns:1fr 1fr;gap:26px 30px}}
@media (max-width:560px){.kz-foot-in{grid-template-columns:1fr;gap:24px}.kz-foot{padding:32px 18px 96px}}
@media (max-width:560px){.kz-foot{padding-bottom:176px}}
.kz-panel .kz-head{color:#fff !important}
.kz-panel .kz-head button{background:transparent !important;color:#fff !important;border:0 !important;padding:0 6px !important;box-shadow:none !important}
.kz-panel .kz-msgs{background:var(--surface2,#faf5ff) !important}
.kz-panel .kz-b.assistant{background:var(--surface,#fff) !important;color:var(--ink,#0f1b3d) !important;border:1px solid var(--line,#e9d5ff) !important}
.kz-panel .kz-b.user{background:var(--c1,#7c3aed) !important;color:#fff !important}
.kz-panel .kz-b.bad{background:#fee2e2 !important;color:#991b1b !important;border-color:#fecaca !important}
.kz-panel .kz-form{background:var(--surface,#fff) !important}
.kz-panel .kz-form input{background:var(--surface2,#fff) !important;color:var(--ink,#0f1b3d) !important;border:1px solid var(--line,#a78bfa) !important}
.kz-panel .kz-form input::placeholder{color:var(--muted2,#6b7280) !important;opacity:1}
.kz-panel .kz-form button{background:linear-gradient(90deg,var(--c1,#6d28d9),var(--c2,#be185d)) !important;color:#fff !important;border:0 !important}
.kz-panel .kz-form button:disabled{opacity:1 !important;background:var(--soft,#e5e7eb) !important;color:var(--muted2,#4b5563) !important}
.kz-panel .kz-chips button{background:var(--surface2,#fff) !important;color:var(--c1,#5b21b6) !important;border:1px solid var(--line,#a78bfa) !important}
.kz-panel.kz-full{inset:10px !important;width:auto !important;height:auto !important;max-width:none !important;max-height:none !important;z-index:2700 !important;animation:kzpop .18s ease-out}
.kz-panel.kz-full .kz-msgs{padding:18px}
.kz-panel.kz-full .kz-b{max-width:min(86%,760px)}
.kz-panel.kz-full .kz-form{padding:10px 14px}
.kz-head .kz-btns{display:flex;align-items:center;gap:2px}
.kz-head .kz-btns .kz-exp{padding:0 7px !important;border-radius:8px !important;display:inline-flex;align-items:center}
.kz-head .kz-btns .kz-exp svg{display:block;stroke:#fff !important}
.kz-head .kz-btns .kz-exp:hover,.kz-head .kz-btns .kz-exp:focus-visible{background:#ffffff2e !important}
`
// Language: always the language the app itself is displaying (i18n's own state, which the toggle switches live).
// The device locale is only a last resort, used if the app language cannot be read at all.
// Only the cat's paw waves: the body (the <svg> element and the #head group) is never touched.
// The free paw is the one on the outer side of the screen, so it reads the same in LTR and RTL.
function wavePaw() {
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const cat = document.querySelector('.sp-cat')
  const svg = cat && cat.querySelector('svg')
  if (!svg) return
  const r = svg.getBoundingClientRect()
  const outer = r.left + r.width / 2 < document.documentElement.clientWidth / 2 ? 'pawR' : 'pawL'
  const paw = svg.querySelector('#' + outer) as SVGGElement | null
  if (!paw) return
  paw.style.transformBox = 'view-box'
  paw.style.transformOrigin = outer === 'pawR' ? '178px 128px' : '82px 128px'  // the shoulder, just above the paw
  paw.animate([
    { transform: 'translateY(0) rotate(0deg)' },
    { transform: 'translateY(-22px) rotate(-30deg)', offset: 0.18 },
    { transform: 'translateY(-22px) rotate(18deg)', offset: 0.34 },
    { transform: 'translateY(-22px) rotate(-30deg)', offset: 0.5 },
    { transform: 'translateY(-22px) rotate(18deg)', offset: 0.66 },
    { transform: 'translateY(-22px) rotate(-30deg)', offset: 0.82 },
    { transform: 'translateY(0) rotate(0deg)' },
  ], { duration: 1500, easing: 'ease-in-out' })
}

// ---- where the chat sits: it hangs off the cat ------------------------------------------
// The panel used to be a fixed 440px tall box pinned above the cat, so the moment the cat was dragged
// up the screen the chat ran off the top of it and the greeting and the header were cut. Now the panel
// is measured against the cat every time anything moves: it opens on the side of the cat that has room,
// it never covers the cat, and it is never taller than the space it has.
const EDGE = 10    // margin kept from the edges of the screen
const GAP = 10     // space kept between the cat and the chat
const MIN_H = 240  // under this a chat is unreadable: use the other side of the cat instead

type Box = { left: number; top: number; right: number; bottom: number; width: number; height: number }
type Spot = { left: number; top?: number; bottom?: number; width: number }

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi))

// the cat as it is on screen right now (its rect already accounts for wherever she dragged it)
function catBox(): Box | null {
  const el = document.querySelector('.sp-cat') as HTMLElement | null
  if (!el) return null
  if (getComputedStyle(el).display === 'none') return null
  const r = el.getBoundingClientRect()
  if (!r.width || !r.height) return null
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
}

// KENZ-FIX-40: the seller app keeps its own column on one side (الفريق، شوف السوق، خروج). The chat
// opens on the side the cat is on, which is the same side, so it covered that menu. When the column is
// really on screen, the panel opens on the other side of it.
function sideBox(): Box | null {
  const el = document.querySelector('.app > aside') as HTMLElement | null
  if (!el) return null
  if (getComputedStyle(el).position === 'fixed') return null   // a phone: that column is a drawer, not a column
  const r = el.getBoundingClientRect()
  if (r.width < 60 || r.width > 360 || r.height < 200) return null
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
}

function panelBox(cat: Box | null, W: number, H: number) {
  const width = Math.min(340, W - EDGE * 2)
  const tall = Math.min(460, H - EDGE * 2)
  if (!cat) return { left: EDGE, top: H - EDGE - tall, width, height: tall, origin: '50% 100%' }
  const above = cat.top - GAP - EDGE      // room over the cat
  const below = H - cat.bottom - GAP - EDGE // room under it
  let up = above >= below                 // the bigger side wins, so the chat is as tall as it can be
  if (up && above < MIN_H && below > above) up = false
  else if (!up && below < MIN_H && above > below) up = true
  const room = Math.max(up ? above : below, 0)
  // never taller than the room beside the cat, so the panel can never end up on top of it
  const height = Math.max(96, Math.min(tall, room))
  const top = clamp(up ? cat.top - GAP - height : cat.bottom + GAP, EDGE, H - height - EDGE)
  // the panel keeps to the side of the screen the cat is on, so the two read as one thing
  const mid = cat.left + cat.width / 2
  let left = clamp(mid < W / 2 ? cat.left : cat.right - width, EDGE, W - width - EDGE)
  const side = sideBox()
  if (side) {
    const sideOnRight = side.left + side.width / 2 > W / 2
    const clear = sideOnRight ? side.left - width - 12 : side.right + 12
    if (sideOnRight ? left + width > side.left - 6 : left < side.right + 6) left = clamp(clear, EDGE, W - width - EDGE)
  }
  return { left, top, width, height, origin: up ? '50% 100%' : '50% 0%' }
}

function bubbleBox(cat: Box | null, W: number, H: number): Spot {
  const width = Math.min(230, W - EDGE * 2)
  if (!cat) return { left: EDGE, bottom: 96, width }
  const mid = cat.left + cat.width / 2
  const left = clamp(mid < W / 2 ? cat.right + 6 : cat.left - width - 6, EDGE, W - width - EDGE)
  // over the cat, or under it when the cat is near the top: either way it stays on the screen
  return cat.top < 140 ? { left, top: cat.bottom + 8, width } : { left, bottom: H - cat.top + 6, width }
}

const deviceLang = (): 'ar' | 'en' => ((navigator.languages && navigator.languages[0]) || navigator.language || 'en').toLowerCase().startsWith('ar') ? 'ar' : 'en'
const TAR = {
  title: 'كنز · مساعد المحل', close: 'قفل', cat: 'مساعد كنز',
  hello: 'أهلاً، أنا كنز، مساعد المحل. تقدر تسألني عن مبيعاتك وأوردراتك والمخزون والمصروفات.',
  hi1: 'أهلاً، أنا كنز، مساعد المتجر', hi2: 'أي سؤال عن المنتجات أو استخدام التطبيق، أنا هنا',
  startersGuest: ['إيه المنتجات المتوفرة؟', 'إزاي أعمل أوردر؟', 'الدفع والشحن إزاي؟'],
  startersBuyer: ['إيه المنتجات الجديدة؟', 'أوردراتي فين؟', 'إيه اللي في سلتي؟'],
  // KENZ-FIX-41: a store with nothing in it yet cannot answer "how much did I sell today", so the
  // first two questions are the ones a new seller needs.
  starters: ['إزاي أضيف أول منتج؟', 'إزاي أظبط المخزون؟', 'بعت كام النهاردة؟', 'إيه المنتجات اللي قربت تخلص؟', 'صافي ربح الشهر ده كام؟'],
  guestHello: 'أهلاً، أنا كنز، مساعد المتجر. تقدر تسألني عن أي منتج أو سعر، أو إزاي تعمل أوردر. ولو مسجل دخول أقدر أساعدك في أوردراتك كمان.',
  buyerHello: 'أهلاً، أنا كنز، مساعد المتجر. تقدر تسألني عن المنتجات والأسعار، أو عن أوردراتك وسلتك.',
  login: 'تسجيل الدخول',
  back1: 'أهلاً تاني، الدخول اتسجل', back2: (st: string) => st ? `على متجر ${st}. تقدر تسألني أي حاجة` : 'على متجرك. تقدر تسألني أي حاجة',
 helloStore: (st: string) => st ? `أهلاً تاني! مسجل دخول على متجر ${st}. تقدر تسألني عن مبيعاتك وأوردراتك والمخزون والمصروفات.` : 'أهلاً تاني! الدخول اتسجل. تقدر تسألني عن مبيعاتك وأوردراتك والمخزون والمصروفات.',
  thinking: 'بفكر...', stillThinking: 'لسه بجهز الرد، السؤال ده بياخد وقت شوية...', placeholder: 'اكتب سؤالك هنا...', send: 'إرسال',
  expand: 'تكبير الشات', shrink: 'تصغير الشات',
  iconOut: 'M9 4H4v5M15 4h5v5M15 20h5v-5M9 20H4v-5', iconIn: 'M4 9h5V4M20 9h-5V4M20 15h-5v5M4 15h5v5',
  e503: 'مش قادر أجاوب دلوقتي، جرّب تاني بعد شوية',
  e429: 'الأسئلة كترت على المفتاح المجاني. جرّب تاني بعد دقيقة', eAny: 'حصل خطأ. جرّب تاني بعد شوية',
  eNet: 'مش قادر أوصل دلوقتي، جرّب تاني بعد شوية',
  // KENZ-SHOPCAT: talking and photographing
  mic: 'اتكلم بدل ما تكتب', recStop: 'وقّف التسجيل', recOn: 'بسمعك... اتكلم وقول اللي عايزه',
  cam: 'ابعت صورة حاجة عجبتك', heard: (t: string) => `🎙 ${t}`,
  noMic: 'المتصفح مش سامح بالميكروفون. اسمح له من إعدادات الموقع وجرّب تاني.',
  tooLong: 'التسجيل طال، خليته 20 ثانية. جرّب تقول الحاجة في جملة قصيرة.',
  photo: '📷 صورة',
  eMedia: 'مش قادر أقرا الملف ده، جرّب تاني.',
  // KENZ-ORDER-STATUS: the order card the cat puts in the chat when an order's status changes
  ordTitle: (id: number) => `طلب #${id}`,
  ordStatus: { new: 'جديد، بيتجهز', shipped: 'اتشحن', delivered: 'اتسلم', canceled: 'اتلغى' } as Record<string, string>,
  ordUpdated: 'آخر تحديث', ordTotal: 'الإجمالي',
  ordN: (n: number) => (n === 1 ? 'في تحديث جديد على طلبك:' : `في ${n} تحديثات جديدة على طلباتك:`),
}
const TEN = {
  title: 'Kenz · Store assistant', close: 'Close', cat: 'Ask Kenz',
  hello: "Hi, I'm Kenz, the store assistant. Ask me about your sales, orders, stock and expenses.",
  hi1: "Hi, I'm Kenz, the store assistant", hi2: 'Ask me anything about products or how to use the app',
  startersGuest: ['What products do you have?', 'How do I place an order?', 'How do payment and delivery work?'],
  startersBuyer: ['What is new in the market?', 'Where are my orders?', 'What is in my cart?'],
  starters: ['How do I add my first product?', 'How do I set up stock?', 'How much did I sell today?', 'Which products are running low?', 'What is my net profit this month?'],
  guestHello: "Hi, I'm Kenz, the store assistant. Ask me about any product or price, or how to place an order. If you're logged in I can help with your own orders too.",
  buyerHello: "Hi, I'm Kenz, the store assistant. Ask me about products and prices, or about your own orders and cart.",
  login: 'Log in',
  back1: "Welcome back. You're signed in", back2: (st: string) => st ? `to ${st}. Tap me and ask anything` : 'to your store. Tap me and ask anything',
  helloStore: (st: string) => st ? `Welcome back! You're signed in to ${st}. Ask me about your sales, orders, stock and expenses.` : "Welcome back! You're signed in. Ask me about your sales, orders, stock and expenses.",
  thinking: 'Thinking...', stillThinking: 'Still getting the answer, this one is taking a little longer...', placeholder: 'Ask me anything...', send: 'Send',
  expand: 'Expand chat', shrink: 'Shrink chat',
  iconOut: 'M9 4H4v5M15 4h5v5M15 20h5v-5M9 20H4v-5', iconIn: 'M4 9h5V4M20 9h-5V4M20 15h-5v5M4 15h5v5',
  e503: "I can't answer that right now, try again in a moment.",
  e429: 'Too many questions on the free key. Wait a minute and try again.', eAny: 'The assistant is unavailable right now. Try again shortly.',
  eNet: "I can't reach it right now, try again in a moment.",
  mic: 'Speak instead of typing', recStop: 'Stop recording', recOn: "I'm listening... say what you want",
  cam: 'Send a picture of something you liked', heard: (t: string) => `🎙 ${t}`,
  noMic: "The browser did not allow the microphone. Allow it in the site settings and try again.",
  tooLong: 'That recording ran long, I kept 20 seconds. Try saying it in one short sentence.',
  photo: '📷 Picture',
  eMedia: "I couldn't read that file, try again.",
  ordTitle: (id: number) => `Order #${id}`,
  ordStatus: { new: 'New, being prepared', shipped: 'Shipped', delivered: 'Delivered', canceled: 'Canceled' } as Record<string, string>,
  ordUpdated: 'Updated', ordTotal: 'Total',
  ordN: (n: number) => (n === 1 ? 'One of your orders was updated:' : `${n} of your orders were updated:`),
}

// The page counts as loading while it shows only a bare loading word ("يحمل..." / "بيحمل..." / "Loading...").
// While that is true nothing of the assistant renders, so the cat never floats over an empty page; it appears
// once the page has content, in the same place it would have been, so there is no shift when it shows.
const LOADING_WORD = /^(بيحمل|يحمل|جار التحميل|جارٍ التحميل|Loading|loading)\.{0,3}$/i

function pageIsLoading(): boolean {
  const els = document.querySelectorAll('p,span,div,h1,h2,h3,section,main,strong,em,b')
  for (let i = 0; i < els.length; i++) {
    const el = els[i] as HTMLElement
    if (el.childElementCount) continue
    const t = (el.textContent || '').trim()
    if (!t || t.length > 24 || !LOADING_WORD.test(t)) continue
    if (el.closest('.kz-panel,.kz-hi,.lang-fixed')) continue
    return true
  }
  return false
}

function usePageLoading(): boolean {
  const [busy, setBusy] = useState(true)   // starts hidden: no flash of the cat before the first paint settles
  useEffect(() => {
    const started = Date.now()
    let deb = 0
    let settled = false
    const check = () => {
      const v = Date.now() - started < 25000 && pageIsLoading()   // a stuck spinner must not hide the cat forever
      setBusy((b) => (b === v ? b : v))
      return v
    }
    // Once the page has shown its content the answer cannot change back, so stop watching: scanning every
    // element on the page for a loading word on each change is heavy on a long page, and the chat streams text.
    const run = () => {
      if (settled) return
      if (!check()) { settled = true; obs.disconnect(); window.clearTimeout(deb) }
    }
    const obs = new MutationObserver(() => {
      if (settled) return
      window.clearTimeout(deb); deb = window.setTimeout(run, 150)
    })
    obs.observe(document.body, { childList: true, subtree: true, characterData: true })
    const t1 = window.setTimeout(run, 50), t2 = window.setTimeout(run, 700), t3 = window.setTimeout(run, 2500)
    return () => { settled = true; obs.disconnect(); window.clearTimeout(deb); window.clearTimeout(t1); window.clearTimeout(t2); window.clearTimeout(t3) }
  }, [])
  return busy
}

// The public site's footer. It is rendered by the assistant because that is the one component mounted on
// every page: it shows itself only on the public pages (landing and market) and never on the seller dashboard.
function isPublicPage(): boolean {
  if (document.querySelector('.app aside, .app')) return false   // the seller dashboard
  return !!document.querySelector('.landing, .market, .wrap, .auth, .login')
}

function usePublicPage(): boolean {
  const [pub, setPub] = useState(() => isPublicPage())
  useEffect(() => {
    let deb = 0
    const check = () => { const v = isPublicPage(); setPub((b) => (b === v ? b : v)) }
    const obs = new MutationObserver(() => { window.clearTimeout(deb); deb = window.setTimeout(check, 150) })
    obs.observe(document.body, { childList: true, subtree: true })
    const t1 = window.setTimeout(check, 120)
    return () => { obs.disconnect(); window.clearTimeout(deb); window.clearTimeout(t1) }
  }, [])
  return pub
}

function clickSiteControl(words: string[]): boolean {
  const els = Array.from(document.querySelectorAll('button, a')) as HTMLElement[]
  const hit = els.find((x) => {
    if (x.closest('.kz-panel, .kz-foot, .kz-hi')) return false
    const txt = (x.textContent || '').replace(/[^\p{L}\p{N} ]+/gu, ' ').trim().toLowerCase()
    return words.some((w) => txt === w || txt.includes(w))
  })
  if (!hit) return false
  hit.click()
  return true
}

const SOCIAL_ICON: Record<string, string> = {
  instagram: '<rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="4.1" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="17.3" cy="6.7" r="1.25" fill="currentColor"/>',
  facebook: '<path d="M13.6 21v-7.4h2.6l.4-3h-3V8.7c0-.9.3-1.5 1.6-1.5H17V4.5c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1v2.1H8v3h2.6V21z" fill="currentColor"/>',
  tiktok: '<path d="M13.9 4.2v9.1a3.1 3.1 0 1 1-3.1-3.1" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M13.9 4.2c.4 2.2 1.9 3.6 4.2 3.9" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
}

// The public site's footer: three quiet columns (brand, the three parts of the product, contact and the social
// icons), then a small copyright line. It is rendered by the assistant because that is the one component on every
// page; it shows itself only on the public pages and never on the seller dashboard.
function KenzFooter({ lang }: { lang: 'ar' | 'en' }) {
  const ar = lang === 'ar'
  const name = FOOTER_BRAND
  const tagline = ar ? 'منصة واحدة لمتجرك وطلباتك وأرقامك.' : 'One place for your store, your orders and your numbers.'
  // every link does something real: Market opens the market, Store and Intelligence scroll to their own section
  const goPart = (needle: string) => {
    const find = () => (Array.from(document.querySelectorAll('.part')) as HTMLElement[])
      .find((el) => (el.textContent || '').toLowerCase().includes(needle))
    const card = find()
    if (card) { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); return }
    const logo = document.querySelector('.mhead .logo') as HTMLElement | null
    if (logo) {   // we are on the market page: go back to the landing, then to the section
      logo.click()
      window.setTimeout(() => {
        const c = find()
        if (c) c.scrollIntoView({ behavior: 'smooth', block: 'center' })
        else window.scrollTo({ top: 0, behavior: 'smooth' })
      }, 650)
      return
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const goMarket = () => { if (!clickSiteControl(['السوق', 'market'])) goPart('market') }
  const accounts: Array<['instagram' | 'facebook' | 'tiktok', string]> = [
    ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['tiktok', 'TikTok'],
  ]
  return (
    <footer className="kz-foot" dir={ar ? 'rtl' : 'ltr'}>
      <div className="kz-foot-in">
        <div className="kz-fbrand">
          <div className="kz-fname">{name}</div>
          <p className="kz-ftag">{tagline}</p>
        </div>
        <nav className="kz-fcol" aria-label={ar ? 'روابط سريعة' : 'Quick links'}>
          <h4>{ar ? 'روابط سريعة' : 'Quick links'}</h4>
          {/* KENZ-FIX-43: real links, not buttons: a search engine can follow them and a phone can
              long-press them, while the click still moves the app the way it did before */}
          <a className="kz-flink" href="/market" onClick={(e) => { e.preventDefault(); goMarket() }}>{ar ? 'السوق' : 'Market'}</a>
          <a className="kz-flink" href="#store" onClick={(e) => { e.preventDefault(); goPart('store') }}>{ar ? 'المتجر' : 'Store'}</a>
          <a className="kz-flink" href="#intelligence" onClick={(e) => { e.preventDefault(); goPart('intelligence') }}>{ar ? 'التحليلات' : 'Intelligence'}</a>
        </nav>
        <div className="kz-fcol">
          <h4>{ar ? 'تواصل' : 'Contact'}</h4>
          <a href={`mailto:${FOOTER_EMAIL}`} dir="ltr">{FOOTER_EMAIL}</a>
          <div className="kz-fsoc">
            {accounts.map(([key, label]) => {
              const url = FOOTER_SOCIAL[key]
              const icon = <span className="kz-ficon" dangerouslySetInnerHTML={{ __html: `<svg viewBox="0 0 24 24" aria-hidden="true">${SOCIAL_ICON[key]}</svg>` }} />
              const handle = FOOTER_HANDLE[key]
              // icon and handle are one link, opening the profile in a new tab; with no URL the icon shows unlinked
              return url
                ? <a key={key} className="kz-fsoc-link" href={url} target="_blank" rel="noopener noreferrer" aria-label={handle ? `${label} ${handle}` : label} title={handle ? `${label} ${handle}` : label}>{icon}{handle ? <span className="kz-fhandle">{handle}</span> : null}</a>
                : <span key={key} role="img" aria-label={label} title={label}>{icon}</span>
            })}
          </div>
        </div>
      </div>
      <div className="kz-fcopy">
        <span>© {name} {new Date().getFullYear()}. {ar ? 'كل الحقوق محفوظة.' : 'All rights reserved.'}</span>
        {/* KENZ-FIX-41: real links, so they can be opened, shared and found by a search engine */}
        <span className="kz-flegal">
          <a href="/privacy">{ar ? 'سياسة الخصوصية' : 'Privacy'}</a>
          <span aria-hidden="true">·</span>
          <a href="/terms">{ar ? 'الشروط والأحكام' : 'Terms'}</a>
        </span>
      </div>
    </footer>
  )
}

// KENZ-ORDER-STATUS: a short date for the order card. The server writes UTC without a zone,
// so it is marked as UTC before it is shown in the reader's own time.
function ordWhen(iso: string, lang: 'ar' | 'en'): string {
  if (!iso) return ''
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z')
  if (isNaN(d.getTime())) return ''
  try {
    return d.toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short' })
  } catch { return d.toISOString().slice(0, 10) }
}

export function Assistant() {
  const appLang = useLang()  // re-renders this component the moment the toggle changes
  // Follow whatever the app is showing, including before anyone has used the toggle, so the two can never disagree.
  let LANG: 'ar' | 'en' = appLang === 'ar' || appLang === 'en' ? appLang : 'ar'
  try { if (appLang !== 'ar' && appLang !== 'en') LANG = deviceLang() } catch { LANG = deviceLang() }
  const T: typeof TAR = (LANG === 'ar' ? TAR : TEN) as typeof TAR
  const loading = usePageLoading()
  const loadingRef = useRef(loading)
  loadingRef.current = loading
  const [mode, setMode] = useState<'guest' | 'buyer' | 'seller'>('guest')
  const [open, setOpen] = useState(false)
  const [full, setFull] = useState(false)  // the chat opened as a full page instead of the small bubble
  const [hi, setHi] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [slow, setSlow] = useState(false)      // no first word yet after a few seconds: say so
  const [gotText, setGotText] = useState(false) // the answer has started to arrive
  // KENZ-SHOPCAT: the microphone and the camera in the composer
  const [rec, setRec] = useState(false)
  const [mediaBusy, setMediaBusy] = useState(false)
  const recRef = useRef<any>(null)
  const chunksRef = useRef<any[]>([])
  const stopT = useRef<number | null>(null)
  const camRef = useRef<HTMLInputElement | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const greeted = useRef(false)
  // KENZ-HELLO-ONCE: one hello per visit, kept in the tab session so a page change cannot bring it back
  const seenHi = () => { try { return !!sessionStorage.getItem('kz_hi_seen') } catch { return false } }
  const markHi = () => { try { sessionStorage.setItem('kz_hi_seen', '1') } catch { /* private mode */ } }
  const modeRef = useRef<string | null>(null)
  const [store, setStore] = useState('')
  const [hiKind, setHiKind] = useState<'welcome' | 'back'>('welcome')
  const toggle = useRef<() => void>(() => {})
  toggle.current = () => { setHi(false); setOpen((o) => !o) }

  useEffect(() => { setMsgs([]) }, [LANG])

  // KENZ-ORDER-STATUS: the cat tells the customer, inside this chat, when one of their orders changed
  // status. The last status seen is kept per account on this device, so an update is announced once.
  // The question "فين طلبي" itself is answered by the server from the live order.
  useEffect(() => {
    if (mode !== 'buyer' || !auth.token) return
    let stop = false
    let key = ''
    const headers = { Authorization: `Bearer ${auth.token}` }
    const check = async () => {
      try {
        if (!key) {
          const me = await fetch(BASE + '/me', { headers }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})) as { id?: number }
          key = 'kz_ord_seen_' + (me && me.id ? me.id : 'me')
        }
        const rows = await fetch(BASE + '/my-orders', { headers }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
        if (stop || !Array.isArray(rows)) return
        let seen: Record<string, string> = {}
        try { seen = JSON.parse(localStorage.getItem(key) || '{}') || {} } catch { seen = {} }
        const first = !Object.keys(seen).length   // the first look at this account only records what is there now
        const next: Record<string, string> = {}
        const fresh: OrdNote[] = []
        for (const o of rows as any[]) {
          next[String(o.id)] = o.status
          if (seen[String(o.id)] && seen[String(o.id)] !== o.status) {
            fresh.push({ id: o.id, store: o.store_name || '', status: o.status, total: Number(o.total) || 0, at: o.status_updated_at || o.created_at || '' })
          }
        }
        try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* private mode */ }
        if (first || !fresh.length) return
        setMsgs((m) => [...m, { role: 'assistant' as const, text: T.ordN(fresh.length) },
          ...fresh.map((f) => ({ role: 'assistant' as const, text: '', order: f }))])
      } catch { /* offline or signed out: the next tick tries again */ }
    }
    check()
    const timer = window.setInterval(check, 20000)
    return () => { stop = true; window.clearInterval(timer) }
  }, [mode, LANG])

  // the page's loading word controls the class that hides the cat, so the rule works even before this renders
  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('kz-busy', loading)
    return () => { root.classList.remove('kz-busy') }
  }, [loading])

  // once the page has finished loading, the welcome arrives straight away (the polling below only sees it late)
  useEffect(() => {
    if (loading || greeted.current) return
    if (!document.querySelector('.sp-cat')) return
    // KENZ-HELLO-ONCE: the welcome is for the first entry into the site. Moving between pages,
    // switching language or reloading inside the same visit must not greet her again.
    try { if (sessionStorage.getItem('kz_hi_seen')) { greeted.current = true; return } } catch { /* private mode */ }
    greeted.current = true
    try { sessionStorage.setItem('kz_hi_seen', '1') } catch { /* private mode */ }
    const t1 = window.setTimeout(() => { place(); setHi(true); wavePaw() }, 400)
    const t2 = window.setTimeout(() => setHi(false), 15400)
    return () => { window.clearTimeout(t1); window.clearTimeout(t2) }
  }, [loading])

  const panelEl = useRef<HTMLDivElement>(null)
  const hiEl = useRef<HTMLDivElement>(null)
  const fullRef = useRef(false)
  fullRef.current = full
  const lastSpot = useRef('')

  // Put the panel and the bubble where the cat is, right now. The styles are written straight onto the
  // elements instead of going through React, so the chat can follow the cat without re-rendering the
  // component (and the open conversation) for every pixel.
  function place() {
    const W = window.innerWidth, H = window.innerHeight
    const cat = catBox()
    const key = W + 'x' + H + ':' + (cat ? [cat.left, cat.top, cat.right, cat.bottom].map(Math.round).join(',') : 'none')
      + (fullRef.current ? ':full' : '') + (panelEl.current ? ':p' : '') + (hiEl.current ? ':h' : '')
    if (key === lastSpot.current) return
    lastSpot.current = key
    const p = panelEl.current
    if (p && !fullRef.current) {
      const b = panelBox(cat, W, H)
      p.style.left = b.left + 'px'; p.style.top = b.top + 'px'
      p.style.width = b.width + 'px'; p.style.height = b.height + 'px'
      p.style.right = 'auto'; p.style.bottom = 'auto'
      p.style.transformOrigin = b.origin
    }
    const h = hiEl.current
    if (h) {
      const s = bubbleBox(cat, W, H)
      // Written as important because an older phone rule in App.css pinned the bubble to a corner; the
      // bubble has to follow the cat now. The logical insets are cleared first: a logical property beats
      // a physical one when it comes later in the block, so the physical values have to be written last.
      h.style.setProperty('inset-inline-start', 'auto', 'important')
      h.style.setProperty('inset-inline-end', 'auto', 'important')
      h.style.setProperty('left', s.left + 'px', 'important')
      h.style.setProperty('right', 'auto', 'important')
      h.style.setProperty('top', s.bottom != null ? 'auto' : (s.top ?? 0) + 'px', 'important')
      h.style.setProperty('bottom', s.bottom != null ? s.bottom + 'px' : 'auto', 'important')
    }
  }

  // before the panel's first paint, so it never flashes in the wrong corner
  useLayoutEffect(() => { lastSpot.current = ''; place() }, [open, full, LANG])

  // keep the bubble and the panel glued to the cat while they are on screen: the cat being dropped
  // somewhere new, a resize, a rotation, or the phone keyboard opening and closing under the input
  useLayoutEffect(() => {
    if (!hi && !open) return
    place()
    const tick = () => place()
    const t = window.setInterval(tick, 300)   // safety net: writes nothing unless something moved
    window.addEventListener('resize', tick)
    window.addEventListener('orientationchange', tick)
    window.addEventListener('kz-cat-moved', tick)
    const vv = window.visualViewport
    vv?.addEventListener('resize', tick)
    vv?.addEventListener('scroll', tick)
    return () => {
      window.clearInterval(t)
      window.removeEventListener('resize', tick)
      window.removeEventListener('orientationchange', tick)
      window.removeEventListener('kz-cat-moved', tick)
      vv?.removeEventListener('resize', tick)
      vv?.removeEventListener('scroll', tick)
    }
  }, [hi, open, LANG, full])

  useEffect(() => {
    const t0 = Date.now()
    const t = setInterval(() => {
      const mm = !auth.token ? 'guest' : auth.role === 'seller' ? 'seller' : 'buyer'
      const el = document.querySelector('.sp-cat') as HTMLElement | null
      if (mm !== modeRef.current) {
        const prev = modeRef.current; modeRef.current = mm; setMode(mm); setMsgs([]); setStore('')
        if (mm === 'seller') {
          const justSignedIn = prev !== null  // not the first look at the page: the person just logged in
          fetch(BASE + '/assistant/hello', { headers: { Authorization: `Bearer ${auth.token}` } })
            .then((r) => (r.ok ? r.json() : {})).then((d: any) => setStore(d.store || '')).catch(() => {})
            .finally(() => {
              if (!justSignedIn) return
              setHiKind('back'); place(); setHi(true); setTimeout(() => setHi(false), 12000)
              const c = document.querySelector('.sp-cat') as HTMLElement | null
              if (c) wavePaw()
            })
        }
      }
      if (el) {
        el.style.pointerEvents = 'auto'; el.style.cursor = 'pointer'; el.title = T.cat
        if (!el.dataset.kz) { el.dataset.kz = '1'; el.addEventListener('click', () => toggle.current()) }
        if (!greeted.current && !loadingRef.current && !seenHi()) {  // the moment the page has loaded: welcome bubble + a short wave
          greeted.current = true; markHi()
          setTimeout(() => { place(); setHi(true) }, 400); setTimeout(() => setHi(false), 15000)
          wavePaw()
        }
      } else if (!greeted.current && document.readyState === 'complete' && Date.now() - t0 > 2500 && !seenHi()) {
        greeted.current = true; markHi(); setTimeout(() => { place(); setHi(true) }, 0); setTimeout(() => setHi(false), 15000)  // no cat on the page: the greeting bubble is the way in
      }
    }, 300)
    return () => clearInterval(t)
  }, [])

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs, busy, open, full])

  useEffect(() => {  // Esc shrinks the full page back to the bubble
    if (!full) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false) }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [full])

  function goLogin() {  // press the page's own Log in button if there is one
    const want = ['log in', 'login', 'تسجيل الدخول', 'دخول', 'تسجيل دخول']
    const b = [...document.querySelectorAll('button, a')].find((x) => !x.closest('.kz-panel') && want.includes((x.textContent || '').trim().toLowerCase()))
    if (b) { setOpen(false); (b as HTMLElement).click() }
  }

  // KENZ-SHOPCAT: what comes back from the voice and the photo endpoints is a sentence plus the rows it
  // acted on. The sentence goes in the chat exactly as the server wrote it; nothing is re-worded here.
  async function media(url: string, body: any, said?: string) {
    setMediaBusy(true)
    if (said) setMsgs((m) => [...m, { role: 'user', text: said }])
    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(auth.token ? { Authorization: `Bearer ${auth.token}` } : {}) }
    try {
      const res = await fetch(BASE + url, { method: 'POST', headers, body: JSON.stringify(body) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) {
        const det = d && d.detail
        const raw = det && typeof det === 'object' ? (det[LANG] || det.ar || det.en || '') : typeof det === 'string' ? det : ''
        if (raw) console.warn('[kenz assistant]', res.status, raw)
        setMsgs((m) => [...m, { role: 'assistant', bad: true, text: res.status === 503 ? T.e503 : (raw || T.eMedia) }])
      } else {
        const reply = String(d.reply || '').trim()
        // what she said comes back from the server as words: show it as her line, then the answer
        const heard = typeof d.heard === 'string' ? d.heard.trim() : ''
        setMsgs((m) => heard
          ? [...m, { role: 'user', text: T.heard(heard) }, { role: 'assistant', text: reply || T.eMedia }]
          : [...m, { role: 'assistant', text: reply || T.eMedia }])
        // the cart in the market reloads when it is opened; this tells it there is something new
        if (Array.isArray(d.added) && d.added.length) window.dispatchEvent(new Event('cart-changed'))
      }
    } catch {
      setMsgs((m) => [...m, { role: 'assistant', bad: true, text: T.eNet }])
    } finally { setMediaBusy(false) }
  }

  async function stopRec() {
    if (stopT.current) { window.clearTimeout(stopT.current); stopT.current = null }
    const mr = recRef.current
    if (mr && mr.state !== 'inactive') mr.stop()
  }

  async function startRec() {
    if (rec || mediaBusy || busy) return
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMsgs((m) => [...m, { role: 'assistant', bad: true, text: T.noMic }]); return
    }
    let stream: MediaStream
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }) }
    catch { setMsgs((m) => [...m, { role: 'assistant', bad: true, text: T.noMic }]); return }
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((x) => MediaRecorder.isTypeSupported(x)) || ''
    let mr: MediaRecorder
    try { mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream) }
    catch { stream.getTracks().forEach((t) => t.stop()); setMsgs((m) => [...m, { role: 'assistant', bad: true, text: T.noMic }]); return }
    chunksRef.current = []
    mr.ondataavailable = (e) => { if (e.data && e.data.size) chunksRef.current.push(e.data) }
    mr.onstop = () => {
      stream.getTracks().forEach((t) => t.stop())
      setRec(false)
      const type = (mr.mimeType || mime || 'audio/webm').split(';')[0]
      const blob = new Blob(chunksRef.current, { type })
      if (!blob.size) return
      const fr = new FileReader()
      fr.onload = () => { const url = String(fr.result || ''); if (url) media('/assistant/voice', { audio: url, lang: LANG }) }
      fr.readAsDataURL(blob)
    }
    recRef.current = mr
    mr.start()
    setRec(true)
    stopT.current = window.setTimeout(() => {
      setMsgs((m) => [...m, { role: 'assistant', text: T.tooLong }])
      stopRec()
    }, 20000)
  }

  async function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; e.target.value = ''
    if (!file || mediaBusy) return
    const { resizeImage } = await import('./shared')
    try {
      const data = await resizeImage(file, 720, 0.8)
      media('/assistant/photo', { image: data, lang: LANG }, T.photo)
    } catch { setMsgs((m) => [...m, { role: 'assistant', bad: true, text: T.eMedia }]) }
  }

  async function send(q: string) {
    q = q.trim(); if (!q || busy) return
    // seller, buyer and guest all get a real answer: the server decides what data each one may see
    const history = msgs.filter((m) => !m.bad).slice(-6).map((m) => ({ role: m.role, text: m.text }))
    setMsgs((m) => [...m, { role: 'user', text: q }]); setText(''); setBusy(true); setSlow(false); setGotText(false)
    // four seconds with nothing on screen is where a person gives up: say the answer is on its way
    const slowT = window.setTimeout(() => setSlow(true), 4000)
    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(auth.token ? { Authorization: `Bearer ${auth.token}` } : {}) }
    const payload = JSON.stringify({ message: q, history, lang: LANG })
    const showError = (status: number, d: any) => {
      const det = d && d.detail
      const raw = det && typeof det === 'object' ? (det[LANG] || det.ar || det.en || '') : typeof det === 'string' ? det : ''
      // KENZ-ASSIST-CALM: a missing key or a dead endpoint is our problem, not hers. The reason goes to the
      // console; she gets one calm sentence in her language.
      if (raw) console.warn('[kenz assistant]', status, raw)
      const friendly = status === 503 ? T.e503 : status === 429 ? T.e429 : status >= 500 ? T.eAny : String(raw).trim()
      const text = friendly || T.eAny
      setMsgs((m) => [...m, { role: 'assistant', bad: true, text }])
    }
    let added = false
    const put = (text: string) => {
      if (!added) { added = true; setMsgs((m) => [...m, { role: 'assistant', text }]) }
      else setMsgs((m) => { const c = m.slice(); c[c.length - 1] = { role: 'assistant', text }; return c })
    }
    try {
      // streamed, so the words appear as they come instead of a blank panel; the whole chain is capped on the server
      let res = await fetch(BASE + '/assistant/chat/stream', { method: 'POST', headers, body: payload })
      if (res.status === 404 || res.status === 405) {   // an older backend: ask for the whole answer instead
        res = await fetch(BASE + '/assistant/chat', { method: 'POST', headers, body: payload })
        const d = await res.json().catch(() => ({}))
        if (res.ok && d.reply) { window.clearTimeout(slowT); setSlow(false); setGotText(true); put(d.reply) }
        else showError(res.status, d)
      } else if (!res.ok) {
        showError(res.status, await res.json().catch(() => ({})))
      } else if (!res.body) {
        const t = await res.text()
        if (t.trim()) { window.clearTimeout(slowT); setSlow(false); setGotText(true); put(t) } else showError(res.status, {})
      } else {
        const rd = res.body.getReader(); const dec = new TextDecoder(); let out = ''
        for (;;) {
          const { done, value } = await rd.read()
          if (done) break
          const piece = dec.decode(value, { stream: true })
          if (!piece) continue
          if (!out) { window.clearTimeout(slowT); setSlow(false); setGotText(true) }
          out += piece
          put(out)
        }
        if (!out.trim()) showError(res.status, {})
      }
    } catch {
      setMsgs((m) => [...m, { role: 'assistant', bad: true, text: T.eNet }])
    }
    window.clearTimeout(slowT); setSlow(false); setGotText(false); setBusy(false)
  }

  const pub = usePublicPage()
  if (loading) return <div data-i18n-skip><style>{CSS}</style></div>  // nothing but the hide rule while the page loads

  return <div data-i18n-skip>
    <style>{CSS}</style>
    {pub && <KenzFooter lang={LANG} />}
    {hi && !open && <div ref={hiEl} className="kz-hi" onClick={() => { setHi(false); setOpen(true) }} style={{ direction: LANG === 'ar' ? 'rtl' : 'ltr' }}><b>{hiKind === 'back' ? T.back1 : T.hi1}</b><span>{hiKind === 'back' ? T.back2(store) : T.hi2}</span><button aria-label={T.close} onClick={(e) => { e.stopPropagation(); setHi(false) }}><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button></div>}
    {open && <div ref={panelEl} className={'kz-panel' + (full ? ' kz-full' : '')} style={{ direction: LANG === 'ar' ? 'rtl' : 'ltr' }}>
      <div className="kz-head"><span>{T.title}</span>
        <span className="kz-btns">
          <button className="kz-exp" onClick={() => setFull((f) => !f)} aria-label={full ? T.shrink : T.expand} title={full ? T.shrink : T.expand}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={full ? T.iconIn : T.iconOut} /></svg></button>
          <button onClick={() => { setOpen(false); setFull(false) }} aria-label={T.close} title={T.close}><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        </span>
      </div>
      <div className="kz-msgs">
        {msgs.length === 0 && <>
          <div className="kz-b assistant" dir="auto">{mode === 'seller' ? (hiKind === 'back' || store ? T.helloStore(store) : T.hello) : mode === 'buyer' ? T.buyerHello : T.guestHello}</div>
          {mode === 'seller' && <div className="kz-chips">{T.starters.map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}</div>}
          {mode === 'buyer' && <div className="kz-chips">{T.startersBuyer.map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}</div>}
          {mode === 'guest' && <div className="kz-chips">{T.startersGuest.map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}<button onClick={goLogin}>{T.login}</button></div>}
        </>}
        {msgs.map((m, i) => m.order
          ? <div key={i} className="kz-ord" dir={LANG === 'ar' ? 'rtl' : 'ltr'}>
              <div className="kz-ord-h"><b>{T.ordTitle(m.order.id)}</b><span className={'kz-st ' + m.order.status}>{T.ordStatus[m.order.status] || m.order.status}</span></div>
              {m.order.store && <div className="kz-ord-s">{m.order.store}</div>}
              <div className="kz-ord-f"><span>{T.ordTotal} {Math.round(m.order.total).toLocaleString('en-US')}{LANG === 'ar' ? ' ج.م' : ' EGP'}</span><span>{T.ordUpdated} {ordWhen(m.order.at, LANG)}</span></div>
            </div>
          : <div key={i} className={'kz-b ' + m.role + (m.bad ? ' bad' : '')} dir="auto">{m.text}</div>)}
        {busy && !gotText && <div className="kz-b assistant" dir="auto">{slow ? T.stillThinking : T.thinking}</div>}
        <div ref={end} />
      </div>
      <form className="kz-form" onSubmit={(e) => { e.preventDefault(); send(text) }}>
        {/* KENZ-SHOPCAT: say it, or send a picture of it */}
        <button type="button" className={'kz-mic' + (rec ? ' on' : '')} onClick={() => (rec ? stopRec() : startRec())}
          disabled={mediaBusy || busy} aria-label={rec ? T.recStop : T.mic} title={rec ? T.recStop : T.mic}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
            {rec ? <rect x="7" y="7" width="10" height="10" rx="2" /> : <><path d="M12 3.5a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0v-5a3 3 0 0 1 3-3z" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" /></>}
          </svg>
        </button>
        <button type="button" className="kz-cam" onClick={() => camRef.current?.click()} disabled={mediaBusy || busy}
          aria-label={T.cam} title={T.cam}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 8.5h3l1.5-2h7L17 8.5h3v10H4z" /><circle cx="12" cy="13" r="3.2" />
          </svg>
        </button>
        <input ref={camRef} type="file" accept="image/*" hidden onChange={pickPhoto} />
        <input dir="auto" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder={rec ? T.recOn : T.placeholder} />
        <button disabled={busy || mediaBusy || !text.trim()}>{T.send}</button>
      </form>
    </div>}
  </div>
}

