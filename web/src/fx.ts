import { getLang } from './i18n'

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const COLORS = ['#7c3aed', '#db2777', '#f472b6', '#c084fc', '#fbbf24', '#60a5fa']

export function confetti(x: number, y: number, n = 26) {
  if (calm()) return
  sweep()
  for (let i = 0; i < n; i++) {
    const el = document.createElement('i')
    const a = Math.random() * Math.PI * 2, d = 50 + Math.random() * 90
    el.className = 'confetti'
    el.style.cssText = `left:${x}px;top:${y}px;background:${COLORS[i % COLORS.length]};border-radius:${i % 3 ? '2px' : '50%'}`
    document.body.appendChild(el)
    el.animate([
      { transform: 'translate(0,0) scale(1) rotate(0)', opacity: 1 },
      { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d - 40}px) scale(1) rotate(${Math.random() * 360}deg)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${Math.cos(a) * d * 1.2}px,${Math.sin(a) * d + 90}px) scale(.6) rotate(${Math.random() * 720}deg)`, opacity: 0 },
    ], { duration: 900 + Math.random() * 400, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => el.remove()
    setTimeout(() => el.remove(), 1600)
  }
}

// a particle that missed its animationend must never stay on the page as a stray dot
export function sweep() {
  document.querySelectorAll('.confetti,.flydot').forEach((e) => e.remove())
}

export function flyToCart(from: HTMLElement, imgSrc?: string) {
  sweep()
  const cart = document.querySelector('.cartbtn') as HTMLElement | null
  if (!cart) return
  const bump = () => { cart.classList.remove('bump'); void cart.offsetWidth; cart.classList.add('bump') }
  if (calm()) { bump(); return }
  const a = from.getBoundingClientRect(), b = cart.getBoundingClientRect()
  const dot = document.createElement('div')
  dot.className = 'flydot'
  dot.style.pointerEvents = 'none'
  if (imgSrc) dot.style.backgroundImage = `url(${imgSrc})`; else dot.textContent = ''
  dot.style.left = `${a.left + a.width / 2 - 22}px`; dot.style.top = `${a.top + a.height / 2 - 22}px`
  document.body.appendChild(dot)
  const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2)
  dot.animate([
    { transform: 'translate(0,0) scale(1)', opacity: 1 },
    { transform: `translate(${dx * 0.5}px,${dy * 0.5 - 70}px) scale(.8)`, opacity: 1, offset: 0.5 },
    { transform: `translate(${dx}px,${dy}px) scale(.25)`, opacity: .4 },
  ], { duration: 750, easing: 'cubic-bezier(.5,0,.7,.6)' }).onfinish = () => { dot.remove(); bump(); const r = cart.getBoundingClientRect(); confetti(r.left + r.width / 2, r.top + r.height / 2, 14) }
  setTimeout(() => dot.remove(), 1100)
}

export function initRipple() {
  document.addEventListener('pointerdown', (e) => {
    if (calm()) return
    const btn = (e.target as HTMLElement).closest?.('button.primary,button.big-btn') as HTMLElement | null
    if (!btn) return
    const r = btn.getBoundingClientRect(), s = Math.max(r.width, r.height) * 2
    const sp = document.createElement('span'); sp.className = 'ripple'
    sp.style.cssText = `width:${s}px;height:${s}px;left:${e.clientX - r.left - s / 2}px;top:${e.clientY - r.top - s / 2}px`
    btn.appendChild(sp); setTimeout(() => sp.remove(), 650)
  })
}

// ---- batch 2 ----
// KENZ-OKTICK: the tick is drawn, never a font glyph: the emoji tick came out as an empty box on
// machines without the emoji font, right at the moment an order is confirmed.
export function successCheck(text = '✓') {
  const close = (el: HTMLElement) => { el.classList.add('out'); setTimeout(() => el.remove(), 400) }
  const o = document.createElement('div'); o.className = 'okpop'
  o.innerHTML = `<div class="okbox"><svg viewBox="0 0 52 52" width="96" height="96"><circle class="okc" cx="26" cy="26" r="23" fill="none"/><path class="okp" fill="none" d="M15 27l8 8 15-17"/></svg><b></b><small></small></div>`
  o.querySelector('b')!.textContent = text
  o.querySelector('small')!.textContent = getLang() === 'en' ? 'Tap anywhere to close' : 'دوس في أي مكان للإغلاق'
  o.onclick = () => close(o)
  document.body.appendChild(o)
  setTimeout(() => confetti(innerWidth / 2, innerHeight / 2 - 30, 40), 500)
  setTimeout(() => { if (o.isConnected) close(o) }, 3200)
  // lasting banner so it cannot be missed
  document.querySelectorAll('.okbanner').forEach((x) => x.remove())
  const b = document.createElement('div'); b.className = 'okbanner'
  b.innerHTML = '<svg class="oktick" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"/></svg><span></span>'
  b.querySelector('span')!.textContent = text
  b.onclick = () => close(b)
  document.body.appendChild(b)
  setTimeout(() => { if (b.isConnected) close(b) }, 9000)
}

export function initTilt() {
  if (calm()) return
  document.addEventListener('pointermove', (e) => {
    const c = (e.target as HTMLElement).closest?.('.pcard,.kpi') as HTMLElement | null
    document.querySelectorAll<HTMLElement>('.tilting').forEach((x) => { if (x !== c) { x.classList.remove('tilting'); x.style.transform = '' } })
    if (!c) return
    const r = c.getBoundingClientRect(), px = (e.clientX - r.left) / r.width - .5, py = (e.clientY - r.top) / r.height - .5
    c.classList.add('tilting')
    c.style.transform = `perspective(700px) rotateX(${(-py * 8).toFixed(1)}deg) rotateY(${(px * 8).toFixed(1)}deg) translateY(-3px)`
  })
}

export function initReveal() {
  if (calm()) return
  const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target) } }), { threshold: .12 })
  const scan = () => document.querySelectorAll('.card:not(.rv),.pcard:not(.rv)').forEach((el) => { el.classList.add('rv'); io.observe(el) })
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true }); scan()
}
