import { useEffect, useRef } from 'react'

const SVG = `<svg viewBox="0 0 260 150" xmlns="http://www.w3.org/2000/svg">
 <defs>
  <radialGradient id="fur" cx="50%" cy="30%" r="80%"><stop offset="0" stop-color="#b57bff"/><stop offset=".6" stop-color="#8b46f0"/><stop offset="1" stop-color="#6a2fd0"/></radialGradient>
  <linearGradient id="ear" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8cc6"/><stop offset="1" stop-color="#e0449a"/></linearGradient>
  <radialGradient id="cheek" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ff9fd0" stop-opacity=".75"/><stop offset="1" stop-color="#ff9fd0" stop-opacity="0"/></radialGradient>
  <radialGradient id="eye" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#ece4ff"/></radialGradient>
  <radialGradient id="pup" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#3b1a78"/><stop offset="1" stop-color="#150833"/></radialGradient>
  <filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#3b0a7a" flood-opacity=".35"/></filter>
 </defs>
 <g id="hop" style="transform-origin:130px 150px"><g id="head" style="transform-origin:130px 150px">
  <!-- ears -->
  <g id="earL" style="transform-origin:78px 80px"><path d="M44 92 L52 22 Q54 14 62 19 L106 48 Z" fill="url(#fur)" filter="url(#sh)"/><path d="M56 78 L60 34 L92 54 Z" fill="url(#ear)" opacity=".95"/></g>
  <g id="earR" style="transform-origin:182px 80px"><path d="M216 92 L208 22 Q206 14 198 19 L154 48 Z" fill="url(#fur)" filter="url(#sh)"/><path d="M204 78 L200 34 L168 54 Z" fill="url(#ear)" opacity=".95"/></g>
  <!-- head -->
  <ellipse cx="130" cy="118" rx="84" ry="74" fill="url(#fur)" filter="url(#sh)"/>
  <path d="M130 50 q-8 12 0 22 M114 53 q-5 9 0 17 M146 53 q5 9 0 17" stroke="#5a25b8" stroke-width="3.2" stroke-linecap="round" fill="none" opacity=".4"/>
  <ellipse cx="130" cy="70" rx="56" ry="18" fill="#fff" opacity=".14"/>
  <!-- muzzle -->
  <ellipse cx="130" cy="128" rx="26" ry="18" fill="#f6edff"/>
  <ellipse cx="78" cy="122" rx="28" ry="19" fill="url(#cheek)"/><ellipse cx="182" cy="122" rx="28" ry="19" fill="url(#cheek)"/>
  <!-- eyes -->
  <g id="eyeL"><ellipse cx="93" cy="98" rx="26" ry="29" fill="url(#eye)" stroke="#4b1fa3" stroke-width="2.5"/><g class="pupil"><ellipse cx="93" cy="101" rx="16" ry="19" fill="url(#pup)"/><circle cx="87" cy="93" r="5.5" fill="#fff"/><circle cx="99" cy="107" r="2.6" fill="#fff" opacity=".85"/></g><rect class="lid" x="65" y="67" width="56" height="62" rx="28" fill="#8b46f0" style="transform-origin:93px 67px;transform:scaleY(0)"/></g>
  <g id="eyeR"><ellipse cx="167" cy="98" rx="26" ry="29" fill="url(#eye)" stroke="#4b1fa3" stroke-width="2.5"/><g class="pupil"><ellipse cx="167" cy="101" rx="16" ry="19" fill="url(#pup)"/><circle cx="161" cy="93" r="5.5" fill="#fff"/><circle cx="173" cy="107" r="2.6" fill="#fff" opacity=".85"/></g><rect class="lid" x="139" y="67" width="56" height="62" rx="28" fill="#8b46f0" style="transform-origin:167px 67px;transform:scaleY(0)"/></g>
  <!-- nose + mouth -->
  <path d="M124 121 Q130 117 136 121 Q134 127 130 129 Q126 127 124 121Z" fill="#ff6fb5"/>
  <path d="M130 129 Q130 135 124 136 M130 129 Q130 135 136 136" stroke="#5a25b8" stroke-width="2.2" stroke-linecap="round" fill="none"/>
  <!-- whiskers -->
  <g stroke="#f3e8ff" stroke-width="2" stroke-linecap="round" opacity=".85"><path d="M82 128 L48 122"/><path d="M82 135 L50 140"/><path d="M178 128 L212 122"/><path d="M178 135 L210 140"/></g>
 </g>
 <!-- paws on the edge -->
 <g id="pawL"><g filter="url(#sh)"><ellipse cx="82" cy="146" rx="26" ry="16" fill="url(#fur)"/></g><g stroke="#5a25b8" stroke-width="2.4" stroke-linecap="round" opacity=".6"><path d="M72 140 v8 M82 138 v10 M92 140 v8"/></g></g>
 <g id="pawR"><g filter="url(#sh)"><ellipse cx="178" cy="146" rx="26" ry="16" fill="url(#fur)"/></g><g stroke="#5a25b8" stroke-width="2.4" stroke-linecap="round" opacity=".6"><path d="M168 140 v8 M178 138 v10 M188 140 v8"/></g></g>
 <g id="spark" opacity="0" fill="#ff6fb5"><path d="M30 40 l4 10 10 4 -10 4 -4 10 -4 -10 -10 -4 10 -4z"/><path d="M226 30 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z" fill="#c4a1ff"/><path d="M130 6 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3z"/></g>
</g></svg>`

// Small decorative cat in the bottom corner. Pure inline SVG, no assets.
// Fire window.dispatchEvent(new Event('order-confirmed')) to make it celebrate.
export function Mascot() {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = root.current!
    const q = <T extends Element>(s: string) => el.querySelector(s) as T
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (calm) return
    const head = q<SVGGElement>('#head'), hop = q<SVGGElement>('#hop')
    const pupils = [...el.querySelectorAll<SVGGElement>('.pupil')]
    const lids = [...el.querySelectorAll<SVGRectElement>('.lid')]
    const ears = [q<SVGGElement>('#earL'), q<SVGGElement>('#earR')]
    const pawL = q<SVGGElement>('#pawL'), pawR = q<SVGGElement>('#pawR'), spark = q<SVGGElement>('#spark')
    let tx = 0, ty = 0, x = 0, y = 0, tilt = 0, busy = false, party = false, raf = 0
    const timers: number[] = []
    const later = (f: () => void, ms: number) => { timers.push(window.setTimeout(f, ms)) }
    const dragging = () => el.dataset.drag === '1'
    function write() {
      pupils.forEach((p) => { p.style.transform = `translate(${x * 8}px,${y * 8}px)` })
      head.style.transform = `translate(${x * 10}px,${y * 6}px) rotate(${x * 4 + tilt}deg)`
    }
    function aim(e: PointerEvent) {
      if (dragging()) return   // no measuring or drawing while a finger is moving the cat
      const r = el.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height * 0.6
      const dx = e.clientX - cx, dy = e.clientY - cy; const d = Math.hypot(dx, dy) || 1; const k = Math.min(1, d / 320)
      tx = (dx / d) * k; ty = (dy / d) * k
      kick()
    }
    // The eyes only move while they are actually catching up with the pointer, then the loop stops.
    // A loop that ran forever at 60fps redrawing the SVG was the heaviest thing on the page, and it was
    // running on top of a drag that also asked for a layout on every finger move.
    function loop() {
      raf = 0
      if (dragging()) return
      x += (tx - x) * 0.18; y += (ty - y) * 0.18
      if (Math.abs(tx - x) < 0.002 && Math.abs(ty - y) < 0.002) { x = tx; y = ty; write(); return }
      write()
      raf = requestAnimationFrame(loop)
    }
    function kick() { if (!raf) raf = requestAnimationFrame(loop) }
    function blinkNow() {
      lids.forEach((l) => { l.style.transition = 'transform .09s'; l.style.transform = 'scaleY(1)' })
      later(() => lids.forEach((l) => { l.style.transform = 'scaleY(0)' }), 140)
    }
    function twitch(i?: number) {
      const k = i ?? (Math.random() < 0.5 ? 0 : 1)
      ears[k].animate([{ transform: 'rotate(0)' }, { transform: `rotate(${k === 1 ? 9 : -9}deg)` }, { transform: 'rotate(0)' }], { duration: 260, easing: 'ease-in-out' })
    }
    function hopNow() {
      if (busy || party) return; busy = true
      hop.animate([{ transform: 'translateY(0) scale(1,1)' }, { transform: 'translateY(0) scale(1.06,.92)', offset: 0.18 }, { transform: 'translateY(-26px) scale(.96,1.05)', offset: 0.5 }, { transform: 'translateY(0) scale(1.05,.94)', offset: 0.85 }, { transform: 'translateY(0) scale(1,1)' }], { duration: 400, easing: 'ease-in-out' }).onfinish = () => { busy = false }
    }
    function celebrate() {
      if (party) return; party = true
      const clap = (p: SVGGElement, s: number) => p.animate([
        { transform: 'translate(0,0)' }, { transform: `translate(${s * 34}px,-46px)` }, { transform: `translate(${s * 50}px,-46px)` },
        { transform: `translate(${s * 34}px,-46px)` }, { transform: `translate(${s * 50}px,-46px)` }, { transform: `translate(${s * 34}px,-46px)` }, { transform: 'translate(0,0)' }], { duration: 1500, easing: 'ease-in-out' })
      clap(pawL, 1); clap(pawR, -1)
      hop.animate([{ transform: 'translateY(0) scale(1,1)' }, { transform: 'translateY(0) scale(1.08,.88)', offset: 0.08 }, { transform: 'translateY(-66px) scale(.94,1.1)', offset: 0.22 }, { transform: 'translateY(0) scale(1.08,.88)', offset: 0.36 }, { transform: 'translateY(0) scale(1,1)', offset: 0.42 }, { transform: 'translateY(0) scale(1.08,.88)', offset: 0.48 }, { transform: 'translateY(-66px) scale(.94,1.1)', offset: 0.62 }, { transform: 'translateY(0) scale(1.08,.88)', offset: 0.76 }, { transform: 'translateY(0) scale(1,1)', offset: 0.84 }, { transform: 'translateY(0) scale(1,1)' }], { duration: 1500, easing: 'ease-in-out' })
      spark.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)', offset: 0.2 }, { opacity: 1, offset: 0.7 }, { opacity: 0, transform: 'translateY(-8px)' }], { duration: 1500 }).onfinish = () => { party = false }
      lids.forEach((l) => { l.style.transform = 'scaleY(1)' }); later(() => lids.forEach((l) => { l.style.transform = 'scaleY(0)' }), 500)
    }
    const onDown = (e: PointerEvent) => {
      blinkNow(); hopNow(); tilt = (Math.random() < 0.5 ? -1 : 1) * 5; kick(); later(() => { tilt = 0; kick() }, 450)
      if ((e.target as Element | null)?.closest?.('button,a')) twitch()
    }
    const onFocus = (e: FocusEvent) => { if ((e.target as Element | null)?.matches?.('input,textarea,select')) blinkNow() }
    let alive = true
    ;(function blink() { later(() => { if (!alive) return; blinkNow(); blink() }, 2500 + Math.random() * 3000) })()
    ;(function ear() { later(() => { if (!alive) return; twitch(); ear() }, 5000 + Math.random() * 5000) })()
    addEventListener('pointermove', aim); addEventListener('pointerdown', onDown); addEventListener('focusin', onFocus)
    addEventListener('order-confirmed', celebrate)
    return () => {
      alive = false; cancelAnimationFrame(raf); timers.forEach(clearTimeout)
      removeEventListener('pointermove', aim); removeEventListener('pointerdown', onDown); removeEventListener('focusin', onFocus)
      removeEventListener('order-confirmed', celebrate)
    }
  }, [])
  // KENZ-CAT-MOVE: she can drag the cat anywhere on the screen and it stays there, so it never
  // sits on a button or a line of text again. A tap still opens the assistant; a drag never does.
  useEffect(() => {
    const el = root.current!
    const KEY = 'kz_cat_pos'
    // the cat rises once, when the site opens. Later page loads hide and show it again, which would
    // replay that rise every time and read as a fresh hello: freeze it after the first one.
    const svg = el.querySelector('svg')
    if (svg) {
      const freeze = () => { svg.style.animation = 'none'; svg.style.transform = 'none' }
      svg.addEventListener('animationend', freeze, { once: true })
      setTimeout(freeze, 2600)
    }
    el.style.touchAction = 'none'
    // KENZ-CAT-CLEAR: the cat may sit in a corner, never on something that can be clicked. On a
    // 1280-wide laptop the menu's own rows (شوف السوق, خروج) run right under the corner, so the old
    // rule that kept clear of one row was not enough. Every clickable row of the sidebar and every
    // link or button in the site footer is now off limits: if the cat's box touches one, it steps to
    // the nearest side of it that is free. Nothing else about the page or the cat changes.
    // KENZ-CAT-CLEAR-2: the «وفّر أكتر» card's own link sits at the bottom of the dashboard, in the same
    // corner the cat rests in, so the card's controls are in the keep-out set too - not every card on the
    // page, or the cat would have nowhere left to stand.
    const CLICKABLE = 'aside .nav, aside a, aside button, footer a, footer button, .kz-foot a, .kz-foot button, .kz-fname, .kz-fcopy, .kz-save button, .kz-save a'
    const M = 8
    const boxes = () => {
      const H = document.documentElement.clientHeight
      const out: DOMRect[] = []
      for (const el of document.querySelectorAll(CLICKABLE)) {
        const r = el.getBoundingClientRect()
        if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= H) continue
        out.push(r)
      }
      return out
    }
    const touches = (r: DOMRect, x: number, y: number, w: number, h: number) =>
      x < r.right + M && x + w > r.left - M && y < r.bottom + M && y + h > r.top - M
    const clamp = (x: number, y: number) => {
      const w = el.offsetWidth || 96, h = el.offsetHeight || 56
      const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight
      return { x: Math.min(Math.max(4, x), Math.max(4, W - w - 4)), y: Math.min(Math.max(4, y), Math.max(4, H - h - 4)) }
    }
    // the free spot nearest to where the cat already is: sideways first (that is the way out of the
    // menu's column), then up or down (that is the way out of a row of footer links)
    const freeSpot = (x: number, y: number) => {
      const w = el.offsetWidth || 96, h = el.offsetHeight || 56
      const list = boxes()
      let p = clamp(x, y)
      if (!list.some((r) => touches(r, p.x, p.y, w, h))) return p
      for (let i = 0; i < 4; i++) {
        const near = list.filter((r) => touches(r, p.x, p.y, w, h))
        if (!near.length) return p
        const left = Math.min(...near.map((r) => r.left)) - w - M
        const right = Math.max(...near.map((r) => r.right)) + M
        const top = Math.min(...near.map((r) => r.top)) - h - M
        const bottom = Math.max(...near.map((r) => r.bottom)) + M
        const tries = [{ x: left, y: p.y }, { x: right, y: p.y }, { x: p.x, y: top }, { x: p.x, y: bottom }]
        let moved = false
        for (const t of tries) {
          const q = clamp(t.x, t.y)
          if (q.x === p.x && q.y === p.y) continue
          if (!list.some((r) => touches(r, q.x, q.y, w, h))) { p = q; moved = true; break }
        }
        if (!moved) return p
      }
      // last resort: the four corners of the screen, nearest first, so the cat always has somewhere to be
      const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight
      const corners = [{ x: 4, y: H - h - 4 }, { x: W - w - 4, y: H - h - 4 }, { x: 4, y: 4 }, { x: W - w - 4, y: 4 }]
      for (const c of corners) if (!list.some((r) => touches(r, c.x, c.y, w, h))) return c
      return p
    }
    const put = (x: number, y: number) => {
      const p = freeSpot(x, y)
      el.style.insetInlineStart = 'auto'; el.style.insetInlineEnd = 'auto'
      el.style.left = p.x + 'px'; el.style.top = p.y + 'px'; el.style.bottom = 'auto'
      return p
    }
    // KENZ-FIX-46: the footer is the one place the cat may not sit on, and on a phone the footer fills
    // the bottom of the screen while it scrolls past, so there is no free corner to step to. There the
    // cat steps off the page instead: it fades out while any line of footer text is under it, and
    // fades back the moment it is clear. Nothing about its place or the drag changes.
    const clearOfFooter = () => {
      if (el.dataset.drag === '1') return      // mid-drag it follows the finger; it is checked again on release
      const w = el.offsetWidth || 0, h = el.offsetHeight || 0
      if (!w || !h) return
      const f = document.querySelector('.kz-foot')
      if (!f) { el.classList.remove('is-away'); return }
      // the lines of text themselves, not the whole footer: its side margins and its bottom padding
      // are empty, and the cat is welcome there
      const zones = [...document.querySelectorAll('.kz-foot-in, .kz-fcopy')].map((e) => e.getBoundingClientRect())
      if (!zones.length) { el.classList.remove('is-away'); return }
      const onText = (x: number, y: number) => zones.some((r) => x < r.right + 4 && x + w > r.left - 4 && y < r.bottom + 4 && y + h > r.top - 4)
      const c = el.getBoundingClientRect()
      if (!onText(c.left, c.top)) { el.classList.remove('is-away'); return }
      // it is over a line of footer text. Its own corner at the bottom of the screen is free whenever
      // the page is scrolled to the end, so step there first; only when there is no free corner at all
      // (a phone, with the footer filling the screen) does it step off the page.
      const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight
      const near = boxes()
      const freeAt = (x: number, y: number) => !onText(x, y) && !near.some((q) => touches(q, x, y, w, h))
      for (const t of [{ x: W - w - 4, y: H - h - 4 }, { x: 4, y: H - h - 4 }]) {
        const p = clamp(t.x, t.y)
        if (freeAt(p.x, p.y)) { put(p.x, p.y); el.classList.remove('is-away'); return }
      }
      el.classList.add('is-away')
    }
    // where the cat is now, made safe. Used when the page opens, when the window changes size and when
    // the page scrolls a footer under it. It only writes when the cat would really be in the way, so
    // an ordinary screen never sees it move.
    const settle = () => {
      const w = el.offsetWidth || 0, h = el.offsetHeight || 0
      if (!w || !h) return
      const r = el.getBoundingClientRect()
      const p = freeSpot(r.left, r.top)
      if (Math.abs(p.x - r.left) > 1 || Math.abs(p.y - r.top) > 1) put(p.x, p.y)
      clearOfFooter()
    }
    try {
      const saved = localStorage.getItem(KEY)
      if (saved) { const p = JSON.parse(saved); if (typeof p.x === 'number' && typeof p.y === 'number') put(p.x, p.y) }
    } catch { /* a broken saved spot just means the corner */ }
    clearOfFooter()
    let sx = 0, sy = 0, ox = 0, oy = 0, dx = 0, dy = 0, frame = 0, down = false, moved = false
    let cw = 0, ch = 0, cwid = 0, chei = 0   // read once on the way down: reading a size mid-drag forces a layout
    const onDown = (e: PointerEvent) => {
      if (e.button > 0) return
      const r = el.getBoundingClientRect()
      down = true; moved = false; sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top; dx = 0; dy = 0
      cw = document.documentElement.clientWidth; ch = document.documentElement.clientHeight
      cwid = el.offsetWidth || 96; chei = el.offsetHeight || 56
      el.style.transform = ''
      put(ox, oy)   // pinned to left/top first, so the drag is one clean offset from here
      try { el.setPointerCapture(e.pointerId) } catch { /* older browser */ }
    }
    // One write per frame, and the write is a composited transform: the browser slides the cat instead of
    // laying the whole page out again for every finger movement, which is what made the drag feel stuck.
    const paint = () => { frame = 0; el.style.transform = `translate3d(${dx}px,${dy}px,0)` }
    const onMove = (e: PointerEvent) => {
      if (!down) return
      const ndx = e.clientX - sx, ndy = e.clientY - sy
      if (!moved && Math.hypot(ndx, ndy) < 8) return
      if (!moved) {
        moved = true
        el.dataset.drag = '1'        // the eyes stand still while the cat is being carried
        el.style.willChange = 'transform'
        el.style.cursor = 'grabbing'
      }
      dx = Math.min(Math.max(4 - ox, ndx), Math.max(4 - ox, cw - cwid - 4 - ox))
      dy = Math.min(Math.max(4 - oy, ndy), Math.max(4 - oy, ch - chei - 4 - oy))
      if (!frame) frame = requestAnimationFrame(paint)
    }
    const onUp = () => {
      if (!down) return
      down = false
      if (!moved) return
      if (frame) { cancelAnimationFrame(frame); frame = 0 }
      el.style.transform = ''
      const p = put(ox + dx, oy + dy)   // the spot it was dropped on becomes its real place
      el.style.willChange = ''
      el.style.cursor = ''
      delete el.dataset.drag
      clearOfFooter()
      // if that spot was over a line of footer text the cat stepped out of it, so the spot to remember
      // is the one it ended on, not the one the finger let go of
      const fin = { x: parseFloat(el.style.left) || p.x, y: parseFloat(el.style.top) || p.y }
      try { localStorage.setItem(KEY, JSON.stringify(fin)) } catch { /* private mode: the spot just does not stick */ }
      // the chat is glued to the cat, so it moves to the new side straight away
      window.dispatchEvent(new CustomEvent('kz-cat-moved', { detail: fin }))
      // the finger that dragged must not also open the chat
      const kill = (ev: Event) => { ev.stopPropagation(); ev.preventDefault() }
      window.addEventListener('click', kill, true)
      setTimeout(() => window.removeEventListener('click', kill, true), 400)
    }
    const onResize = () => settle()
    // the corner is only safe once the menu has been drawn: the first check waits for it, and the
    // screen that follows (the dashboard, which arrives after the store is read) is caught by the
    // observer, so a menu that appears late still cannot land under the cat.
    const firstLook = window.setTimeout(settle, 400)
    let obsTimer = 0
    const onDom = () => {
      if (obsTimer || down) return
      obsTimer = window.setTimeout(() => { obsTimer = 0; settle() }, 200)
    }
    const mo = new MutationObserver(onDom)
    mo.observe(document.body, { childList: true, subtree: true })
    let scrollTimer = 0
    const onScroll = () => {
      if (scrollTimer || down) return
      scrollTimer = window.setTimeout(() => { scrollTimer = 0; settle() }, 150)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    el.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    window.addEventListener('resize', onResize)
    return () => {
      window.clearTimeout(firstLook)
      if (obsTimer) window.clearTimeout(obsTimer)
      mo.disconnect()
      if (scrollTimer) window.clearTimeout(scrollTimer)
      window.removeEventListener('scroll', onScroll)
      el.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  return <div ref={root} className="sp-cat" aria-hidden="true" data-i18n-skip dangerouslySetInnerHTML={{ __html: SVG }} />
}
