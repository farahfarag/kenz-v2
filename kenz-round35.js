/* =====================================================================================
   KENZ  -  ROUND 35: THE CAT STEPS OFF THE MENU (2026-12-28, thirty-fifth file)

   The floating cat sits in the bottom corner. On a 1280-wide laptop the menu's own last rows
   ("شوف السوق" and "خروج") run into that corner, so the cat was drawn on top of them and she could
   not see or press them. At a taller window the same menu rows sat higher and the problem did not
   show, which is why it only appeared on her screen.

   WHAT CHANGED
   The cat may sit in a corner, never on something that can be clicked. Every row of the sidebar and
   every link or button in the site footer is now off limits: when the cat's box touches one, it
   steps to the nearest free side of it - sideways out of the menu column, or up and down out of a
   row of footer links. It checks when the page opens, when a menu appears late (the dashboard
   arrives after the store is read), when the window changes size, when the page scrolls a footer
   under it, and when a dragged or remembered spot would land on a row.

   WHAT DID NOT CHANGE
   The cat itself: same drawing, same size, same corner, same drag, same chat, same everything. No
   other file is touched. On a screen where the corner is already free (1440 wide, or the phone) it
   does not move at all - the check only writes when the cat would really be in the way.

     put this file in the project folder, rename it to .js, then:   node kenz-round35-2026-12-28.js
     then:   cd web   and   npm run build

   It does not depend on round 34: this file is not one of the files round 34 changes, so the two can
   be installed in either order.
   ===================================================================================== */
const DATA = {
  files: [
    { rel: "web/src/Mascot.tsx", olds: ["359c9d2c75a94aee252d6a3388d90a0b8931dfe073710d3d8133b0d1cd8e1a82", "58197f64423902ada25d06119008a0891c901d90c7b1758f763217f35d1a8e6d", "6854e34dbf3a209b9c6fa901370363cc35cd9b93a0a1d75a1a1bf3ae39129687", "e3f3bbb01552e64a200c4e5232a6461974ee1454d4a0742512fe456d7c3c1169"], new: "import { useEffect, useRef } from 'react'\n\nconst SVG = `<svg viewBox=\"0 0 260 150\" xmlns=\"http://www.w3.org/2000/svg\">\n <defs>\n  <radialGradient id=\"fur\" cx=\"50%\" cy=\"30%\" r=\"80%\"><stop offset=\"0\" stop-color=\"#b57bff\"/><stop offset=\".6\" stop-color=\"#8b46f0\"/><stop offset=\"1\" stop-color=\"#6a2fd0\"/></radialGradient>\n  <linearGradient id=\"ear\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#ff8cc6\"/><stop offset=\"1\" stop-color=\"#e0449a\"/></linearGradient>\n  <radialGradient id=\"cheek\" cx=\"50%\" cy=\"50%\" r=\"50%\"><stop offset=\"0\" stop-color=\"#ff9fd0\" stop-opacity=\".75\"/><stop offset=\"1\" stop-color=\"#ff9fd0\" stop-opacity=\"0\"/></radialGradient>\n  <radialGradient id=\"eye\" cx=\"50%\" cy=\"40%\" r=\"60%\"><stop offset=\"0\" stop-color=\"#fff\"/><stop offset=\"1\" stop-color=\"#ece4ff\"/></radialGradient>\n  <radialGradient id=\"pup\" cx=\"40%\" cy=\"35%\" r=\"70%\"><stop offset=\"0\" stop-color=\"#3b1a78\"/><stop offset=\"1\" stop-color=\"#150833\"/></radialGradient>\n  <filter id=\"sh\" x=\"-20%\" y=\"-20%\" width=\"140%\" height=\"150%\"><feDropShadow dx=\"0\" dy=\"3\" stdDeviation=\"4\" flood-color=\"#3b0a7a\" flood-opacity=\".35\"/></filter>\n </defs>\n <g id=\"hop\" style=\"transform-origin:130px 150px\"><g id=\"head\" style=\"transform-origin:130px 150px\">\n  <!-- ears -->\n  <g id=\"earL\" style=\"transform-origin:78px 80px\"><path d=\"M44 92 L52 22 Q54 14 62 19 L106 48 Z\" fill=\"url(#fur)\" filter=\"url(#sh)\"/><path d=\"M56 78 L60 34 L92 54 Z\" fill=\"url(#ear)\" opacity=\".95\"/></g>\n  <g id=\"earR\" style=\"transform-origin:182px 80px\"><path d=\"M216 92 L208 22 Q206 14 198 19 L154 48 Z\" fill=\"url(#fur)\" filter=\"url(#sh)\"/><path d=\"M204 78 L200 34 L168 54 Z\" fill=\"url(#ear)\" opacity=\".95\"/></g>\n  <!-- head -->\n  <ellipse cx=\"130\" cy=\"118\" rx=\"84\" ry=\"74\" fill=\"url(#fur)\" filter=\"url(#sh)\"/>\n  <path d=\"M130 50 q-8 12 0 22 M114 53 q-5 9 0 17 M146 53 q5 9 0 17\" stroke=\"#5a25b8\" stroke-width=\"3.2\" stroke-linecap=\"round\" fill=\"none\" opacity=\".4\"/>\n  <ellipse cx=\"130\" cy=\"70\" rx=\"56\" ry=\"18\" fill=\"#fff\" opacity=\".14\"/>\n  <!-- muzzle -->\n  <ellipse cx=\"130\" cy=\"128\" rx=\"26\" ry=\"18\" fill=\"#f6edff\"/>\n  <ellipse cx=\"78\" cy=\"122\" rx=\"28\" ry=\"19\" fill=\"url(#cheek)\"/><ellipse cx=\"182\" cy=\"122\" rx=\"28\" ry=\"19\" fill=\"url(#cheek)\"/>\n  <!-- eyes -->\n  <g id=\"eyeL\"><ellipse cx=\"93\" cy=\"98\" rx=\"26\" ry=\"29\" fill=\"url(#eye)\" stroke=\"#4b1fa3\" stroke-width=\"2.5\"/><g class=\"pupil\"><ellipse cx=\"93\" cy=\"101\" rx=\"16\" ry=\"19\" fill=\"url(#pup)\"/><circle cx=\"87\" cy=\"93\" r=\"5.5\" fill=\"#fff\"/><circle cx=\"99\" cy=\"107\" r=\"2.6\" fill=\"#fff\" opacity=\".85\"/></g><rect class=\"lid\" x=\"65\" y=\"67\" width=\"56\" height=\"62\" rx=\"28\" fill=\"#8b46f0\" style=\"transform-origin:93px 67px;transform:scaleY(0)\"/></g>\n  <g id=\"eyeR\"><ellipse cx=\"167\" cy=\"98\" rx=\"26\" ry=\"29\" fill=\"url(#eye)\" stroke=\"#4b1fa3\" stroke-width=\"2.5\"/><g class=\"pupil\"><ellipse cx=\"167\" cy=\"101\" rx=\"16\" ry=\"19\" fill=\"url(#pup)\"/><circle cx=\"161\" cy=\"93\" r=\"5.5\" fill=\"#fff\"/><circle cx=\"173\" cy=\"107\" r=\"2.6\" fill=\"#fff\" opacity=\".85\"/></g><rect class=\"lid\" x=\"139\" y=\"67\" width=\"56\" height=\"62\" rx=\"28\" fill=\"#8b46f0\" style=\"transform-origin:167px 67px;transform:scaleY(0)\"/></g>\n  <!-- nose + mouth -->\n  <path d=\"M124 121 Q130 117 136 121 Q134 127 130 129 Q126 127 124 121Z\" fill=\"#ff6fb5\"/>\n  <path d=\"M130 129 Q130 135 124 136 M130 129 Q130 135 136 136\" stroke=\"#5a25b8\" stroke-width=\"2.2\" stroke-linecap=\"round\" fill=\"none\"/>\n  <!-- whiskers -->\n  <g stroke=\"#f3e8ff\" stroke-width=\"2\" stroke-linecap=\"round\" opacity=\".85\"><path d=\"M82 128 L48 122\"/><path d=\"M82 135 L50 140\"/><path d=\"M178 128 L212 122\"/><path d=\"M178 135 L210 140\"/></g>\n </g>\n <!-- paws on the edge -->\n <g id=\"pawL\"><g filter=\"url(#sh)\"><ellipse cx=\"82\" cy=\"146\" rx=\"26\" ry=\"16\" fill=\"url(#fur)\"/></g><g stroke=\"#5a25b8\" stroke-width=\"2.4\" stroke-linecap=\"round\" opacity=\".6\"><path d=\"M72 140 v8 M82 138 v10 M92 140 v8\"/></g></g>\n <g id=\"pawR\"><g filter=\"url(#sh)\"><ellipse cx=\"178\" cy=\"146\" rx=\"26\" ry=\"16\" fill=\"url(#fur)\"/></g><g stroke=\"#5a25b8\" stroke-width=\"2.4\" stroke-linecap=\"round\" opacity=\".6\"><path d=\"M168 140 v8 M178 138 v10 M188 140 v8\"/></g></g>\n <g id=\"spark\" opacity=\"0\" fill=\"#ff6fb5\"><path d=\"M30 40 l4 10 10 4 -10 4 -4 10 -4 -10 -10 -4 10 -4z\"/><path d=\"M226 30 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z\" fill=\"#c4a1ff\"/><path d=\"M130 6 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3z\"/></g>\n</g></svg>`\n\n// Small decorative cat in the bottom corner. Pure inline SVG, no assets.\n// Fire window.dispatchEvent(new Event('order-confirmed')) to make it celebrate.\nexport function Mascot() {\n  const root = useRef<HTMLDivElement>(null)\n  useEffect(() => {\n    const el = root.current!\n    const q = <T extends Element>(s: string) => el.querySelector(s) as T\n    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches\n    if (calm) return\n    const head = q<SVGGElement>('#head'), hop = q<SVGGElement>('#hop')\n    const pupils = [...el.querySelectorAll<SVGGElement>('.pupil')]\n    const lids = [...el.querySelectorAll<SVGRectElement>('.lid')]\n    const ears = [q<SVGGElement>('#earL'), q<SVGGElement>('#earR')]\n    const pawL = q<SVGGElement>('#pawL'), pawR = q<SVGGElement>('#pawR'), spark = q<SVGGElement>('#spark')\n    let tx = 0, ty = 0, x = 0, y = 0, tilt = 0, busy = false, party = false, raf = 0\n    const timers: number[] = []\n    const later = (f: () => void, ms: number) => { timers.push(window.setTimeout(f, ms)) }\n    const dragging = () => el.dataset.drag === '1'\n    function write() {\n      pupils.forEach((p) => { p.style.transform = `translate(${x * 8}px,${y * 8}px)` })\n      head.style.transform = `translate(${x * 10}px,${y * 6}px) rotate(${x * 4 + tilt}deg)`\n    }\n    function aim(e: PointerEvent) {\n      if (dragging()) return   // no measuring or drawing while a finger is moving the cat\n      const r = el.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height * 0.6\n      const dx = e.clientX - cx, dy = e.clientY - cy; const d = Math.hypot(dx, dy) || 1; const k = Math.min(1, d / 320)\n      tx = (dx / d) * k; ty = (dy / d) * k\n      kick()\n    }\n    // The eyes only move while they are actually catching up with the pointer, then the loop stops.\n    // A loop that ran forever at 60fps redrawing the SVG was the heaviest thing on the page, and it was\n    // running on top of a drag that also asked for a layout on every finger move.\n    function loop() {\n      raf = 0\n      if (dragging()) return\n      x += (tx - x) * 0.18; y += (ty - y) * 0.18\n      if (Math.abs(tx - x) < 0.002 && Math.abs(ty - y) < 0.002) { x = tx; y = ty; write(); return }\n      write()\n      raf = requestAnimationFrame(loop)\n    }\n    function kick() { if (!raf) raf = requestAnimationFrame(loop) }\n    function blinkNow() {\n      lids.forEach((l) => { l.style.transition = 'transform .09s'; l.style.transform = 'scaleY(1)' })\n      later(() => lids.forEach((l) => { l.style.transform = 'scaleY(0)' }), 140)\n    }\n    function twitch(i?: number) {\n      const k = i ?? (Math.random() < 0.5 ? 0 : 1)\n      ears[k].animate([{ transform: 'rotate(0)' }, { transform: `rotate(${k === 1 ? 9 : -9}deg)` }, { transform: 'rotate(0)' }], { duration: 260, easing: 'ease-in-out' })\n    }\n    function hopNow() {\n      if (busy || party) return; busy = true\n      hop.animate([{ transform: 'translateY(0) scale(1,1)' }, { transform: 'translateY(0) scale(1.06,.92)', offset: 0.18 }, { transform: 'translateY(-26px) scale(.96,1.05)', offset: 0.5 }, { transform: 'translateY(0) scale(1.05,.94)', offset: 0.85 }, { transform: 'translateY(0) scale(1,1)' }], { duration: 400, easing: 'ease-in-out' }).onfinish = () => { busy = false }\n    }\n    function celebrate() {\n      if (party) return; party = true\n      const clap = (p: SVGGElement, s: number) => p.animate([\n        { transform: 'translate(0,0)' }, { transform: `translate(${s * 34}px,-46px)` }, { transform: `translate(${s * 50}px,-46px)` },\n        { transform: `translate(${s * 34}px,-46px)` }, { transform: `translate(${s * 50}px,-46px)` }, { transform: `translate(${s * 34}px,-46px)` }, { transform: 'translate(0,0)' }], { duration: 1500, easing: 'ease-in-out' })\n      clap(pawL, 1); clap(pawR, -1)\n      hop.animate([{ transform: 'translateY(0) scale(1,1)' }, { transform: 'translateY(0) scale(1.08,.88)', offset: 0.08 }, { transform: 'translateY(-66px) scale(.94,1.1)', offset: 0.22 }, { transform: 'translateY(0) scale(1.08,.88)', offset: 0.36 }, { transform: 'translateY(0) scale(1,1)', offset: 0.42 }, { transform: 'translateY(0) scale(1.08,.88)', offset: 0.48 }, { transform: 'translateY(-66px) scale(.94,1.1)', offset: 0.62 }, { transform: 'translateY(0) scale(1.08,.88)', offset: 0.76 }, { transform: 'translateY(0) scale(1,1)', offset: 0.84 }, { transform: 'translateY(0) scale(1,1)' }], { duration: 1500, easing: 'ease-in-out' })\n      spark.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)', offset: 0.2 }, { opacity: 1, offset: 0.7 }, { opacity: 0, transform: 'translateY(-8px)' }], { duration: 1500 }).onfinish = () => { party = false }\n      lids.forEach((l) => { l.style.transform = 'scaleY(1)' }); later(() => lids.forEach((l) => { l.style.transform = 'scaleY(0)' }), 500)\n    }\n    const onDown = (e: PointerEvent) => {\n      blinkNow(); hopNow(); tilt = (Math.random() < 0.5 ? -1 : 1) * 5; kick(); later(() => { tilt = 0; kick() }, 450)\n      if ((e.target as Element | null)?.closest?.('button,a')) twitch()\n    }\n    const onFocus = (e: FocusEvent) => { if ((e.target as Element | null)?.matches?.('input,textarea,select')) blinkNow() }\n    let alive = true\n    ;(function blink() { later(() => { if (!alive) return; blinkNow(); blink() }, 2500 + Math.random() * 3000) })()\n    ;(function ear() { later(() => { if (!alive) return; twitch(); ear() }, 5000 + Math.random() * 5000) })()\n    addEventListener('pointermove', aim); addEventListener('pointerdown', onDown); addEventListener('focusin', onFocus)\n    addEventListener('order-confirmed', celebrate)\n    return () => {\n      alive = false; cancelAnimationFrame(raf); timers.forEach(clearTimeout)\n      removeEventListener('pointermove', aim); removeEventListener('pointerdown', onDown); removeEventListener('focusin', onFocus)\n      removeEventListener('order-confirmed', celebrate)\n    }\n  }, [])\n  // KENZ-CAT-MOVE: she can drag the cat anywhere on the screen and it stays there, so it never\n  // sits on a button or a line of text again. A tap still opens the assistant; a drag never does.\n  useEffect(() => {\n    const el = root.current!\n    const KEY = 'kz_cat_pos'\n    // the cat rises once, when the site opens. Later page loads hide and show it again, which would\n    // replay that rise every time and read as a fresh hello: freeze it after the first one.\n    const svg = el.querySelector('svg')\n    if (svg) {\n      const freeze = () => { svg.style.animation = 'none'; svg.style.transform = 'none' }\n      svg.addEventListener('animationend', freeze, { once: true })\n      setTimeout(freeze, 2600)\n    }\n    el.style.touchAction = 'none'\n    // KENZ-CAT-CLEAR: the cat may sit in a corner, never on something that can be clicked. On a\n    // 1280-wide laptop the menu's own rows (شوف السوق, خروج) run right under the corner, so the old\n    // rule that kept clear of one row was not enough. Every clickable row of the sidebar and every\n    // link or button in the site footer is now off limits: if the cat's box touches one, it steps to\n    // the nearest side of it that is free. Nothing else about the page or the cat changes.\n    const CLICKABLE = 'aside .nav, aside a, aside button, footer a, footer button, .kz-foot a, .kz-foot button'\n    const M = 8\n    const boxes = () => {\n      const H = document.documentElement.clientHeight\n      const out: DOMRect[] = []\n      for (const el of document.querySelectorAll(CLICKABLE)) {\n        const r = el.getBoundingClientRect()\n        if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= H) continue\n        out.push(r)\n      }\n      return out\n    }\n    const touches = (r: DOMRect, x: number, y: number, w: number, h: number) =>\n      x < r.right + M && x + w > r.left - M && y < r.bottom + M && y + h > r.top - M\n    const clamp = (x: number, y: number) => {\n      const w = el.offsetWidth || 96, h = el.offsetHeight || 56\n      const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight\n      return { x: Math.min(Math.max(4, x), Math.max(4, W - w - 4)), y: Math.min(Math.max(4, y), Math.max(4, H - h - 4)) }\n    }\n    // the free spot nearest to where the cat already is: sideways first (that is the way out of the\n    // menu's column), then up or down (that is the way out of a row of footer links)\n    const freeSpot = (x: number, y: number) => {\n      const w = el.offsetWidth || 96, h = el.offsetHeight || 56\n      const list = boxes()\n      let p = clamp(x, y)\n      if (!list.some((r) => touches(r, p.x, p.y, w, h))) return p\n      for (let i = 0; i < 4; i++) {\n        const near = list.filter((r) => touches(r, p.x, p.y, w, h))\n        if (!near.length) return p\n        const left = Math.min(...near.map((r) => r.left)) - w - M\n        const right = Math.max(...near.map((r) => r.right)) + M\n        const top = Math.min(...near.map((r) => r.top)) - h - M\n        const bottom = Math.max(...near.map((r) => r.bottom)) + M\n        const tries = [{ x: left, y: p.y }, { x: right, y: p.y }, { x: p.x, y: top }, { x: p.x, y: bottom }]\n        let moved = false\n        for (const t of tries) {\n          const q = clamp(t.x, t.y)\n          if (q.x === p.x && q.y === p.y) continue\n          if (!list.some((r) => touches(r, q.x, q.y, w, h))) { p = q; moved = true; break }\n        }\n        if (!moved) return p\n      }\n      return p\n    }\n    const put = (x: number, y: number) => {\n      const p = freeSpot(x, y)\n      el.style.insetInlineStart = 'auto'; el.style.insetInlineEnd = 'auto'\n      el.style.left = p.x + 'px'; el.style.top = p.y + 'px'; el.style.bottom = 'auto'\n      return p\n    }\n    // where the cat is now, made safe. Used when the page opens, when the window changes size and when\n    // the page scrolls a footer under it. It only writes when the cat would really be in the way, so\n    // an ordinary screen never sees it move.\n    const settle = () => {\n      const w = el.offsetWidth || 0, h = el.offsetHeight || 0\n      if (!w || !h) return\n      const r = el.getBoundingClientRect()\n      const p = freeSpot(r.left, r.top)\n      if (Math.abs(p.x - r.left) > 1 || Math.abs(p.y - r.top) > 1) put(p.x, p.y)\n    }\n    try {\n      const saved = localStorage.getItem(KEY)\n      if (saved) { const p = JSON.parse(saved); if (typeof p.x === 'number' && typeof p.y === 'number') put(p.x, p.y) }\n    } catch { /* a broken saved spot just means the corner */ }\n    let sx = 0, sy = 0, ox = 0, oy = 0, dx = 0, dy = 0, frame = 0, down = false, moved = false\n    let cw = 0, ch = 0, cwid = 0, chei = 0   // read once on the way down: reading a size mid-drag forces a layout\n    const onDown = (e: PointerEvent) => {\n      if (e.button > 0) return\n      const r = el.getBoundingClientRect()\n      down = true; moved = false; sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top; dx = 0; dy = 0\n      cw = document.documentElement.clientWidth; ch = document.documentElement.clientHeight\n      cwid = el.offsetWidth || 96; chei = el.offsetHeight || 56\n      el.style.transform = ''\n      put(ox, oy)   // pinned to left/top first, so the drag is one clean offset from here\n      try { el.setPointerCapture(e.pointerId) } catch { /* older browser */ }\n    }\n    // One write per frame, and the write is a composited transform: the browser slides the cat instead of\n    // laying the whole page out again for every finger movement, which is what made the drag feel stuck.\n    const paint = () => { frame = 0; el.style.transform = `translate3d(${dx}px,${dy}px,0)` }\n    const onMove = (e: PointerEvent) => {\n      if (!down) return\n      const ndx = e.clientX - sx, ndy = e.clientY - sy\n      if (!moved && Math.hypot(ndx, ndy) < 8) return\n      if (!moved) {\n        moved = true\n        el.dataset.drag = '1'        // the eyes stand still while the cat is being carried\n        el.style.willChange = 'transform'\n        el.style.cursor = 'grabbing'\n      }\n      dx = Math.min(Math.max(4 - ox, ndx), Math.max(4 - ox, cw - cwid - 4 - ox))\n      dy = Math.min(Math.max(4 - oy, ndy), Math.max(4 - oy, ch - chei - 4 - oy))\n      if (!frame) frame = requestAnimationFrame(paint)\n    }\n    const onUp = () => {\n      if (!down) return\n      down = false\n      if (!moved) return\n      if (frame) { cancelAnimationFrame(frame); frame = 0 }\n      el.style.transform = ''\n      const p = put(ox + dx, oy + dy)   // the spot it was dropped on becomes its real place\n      el.style.willChange = ''\n      el.style.cursor = ''\n      delete el.dataset.drag\n      try { localStorage.setItem(KEY, JSON.stringify(p)) } catch { /* private mode: the spot just does not stick */ }\n      // the chat is glued to the cat, so it moves to the new side straight away\n      window.dispatchEvent(new CustomEvent('kz-cat-moved', { detail: p }))\n      // the finger that dragged must not also open the chat\n      const kill = (ev: Event) => { ev.stopPropagation(); ev.preventDefault() }\n      window.addEventListener('click', kill, true)\n      setTimeout(() => window.removeEventListener('click', kill, true), 400)\n    }\n    const onResize = () => settle()\n    // the corner is only safe once the menu has been drawn: the first check waits for it, and the\n    // screen that follows (the dashboard, which arrives after the store is read) is caught by the\n    // observer, so a menu that appears late still cannot land under the cat.\n    const firstLook = window.setTimeout(settle, 400)\n    let obsTimer = 0\n    const onDom = () => {\n      if (obsTimer || down) return\n      obsTimer = window.setTimeout(() => { obsTimer = 0; settle() }, 200)\n    }\n    const mo = new MutationObserver(onDom)\n    mo.observe(document.body, { childList: true, subtree: true })\n    let scrollTimer = 0\n    const onScroll = () => {\n      if (scrollTimer || down) return\n      scrollTimer = window.setTimeout(() => { scrollTimer = 0; settle() }, 150)\n    }\n    window.addEventListener('scroll', onScroll, { passive: true })\n    el.addEventListener('pointerdown', onDown)\n    window.addEventListener('pointermove', onMove)\n    window.addEventListener('pointerup', onUp)\n    window.addEventListener('pointercancel', onUp)\n    window.addEventListener('resize', onResize)\n    return () => {\n      window.clearTimeout(firstLook)\n      if (obsTimer) window.clearTimeout(obsTimer)\n      mo.disconnect()\n      if (scrollTimer) window.clearTimeout(scrollTimer)\n      window.removeEventListener('scroll', onScroll)\n      el.removeEventListener('pointerdown', onDown)\n      window.removeEventListener('pointermove', onMove)\n      window.removeEventListener('pointerup', onUp)\n      window.removeEventListener('pointercancel', onUp)\n      window.removeEventListener('resize', onResize)\n    }\n  }, [])\n\n  return <div ref={root} className=\"sp-cat\" aria-hidden=\"true\" data-i18n-skip dangerouslySetInnerHTML={{ __html: SVG }} />\n}\n" },
  ],
  creates: {
  },
}

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

function fail(msg) {
  console.log('')
  console.log('PATCH FAILED: ' + msg)
  console.log('Nothing was changed. Send me this whole window.')
  process.exit(1)
}

function findRoot() {
  const looks = (d) => fs.existsSync(path.join(d, 'web', 'src', 'App.tsx')) && fs.existsSync(path.join(d, 'api', 'main.py'))
  const tries = [process.cwd(), __dirname, path.join(process.cwd(), 'shoppilot instinct'), path.join(process.cwd(), 'kenz-v2'), path.join(process.cwd(), 'kenz')]
  for (const d of tries) if (looks(d)) return d
  let d = process.cwd()
  for (let i = 0; i < 5; i++) { d = path.dirname(d); if (looks(d)) return d }
  return ''
}

const root = findRoot()
if (!root) {
  console.log('PATCH FAILED: I cannot find the Kenz project folder from here.')
  console.log('Put this file inside the project folder (the one that has web and api in it) and run it again.')
  process.exit(1)
}

const norm = (s) => s.split('\r\n').join('\n')
const sha = (s) => crypto.createHash('sha256').update(norm(s), 'utf8').digest('hex')

console.log('')
console.log('Kenz round 35  -  the cat steps off the menu')
console.log('project: ' + root)
console.log('')

// ---------- 1. work out every change in memory; write nothing yet ----------
const plans = []
const creates = []
const problems = []

for (const f of DATA.files) {
  const full = path.join(root, f.rel)
  if (!fs.existsSync(full)) { problems.push('missing file: ' + f.rel); continue }
  const raw = fs.readFileSync(full, 'utf8')
  const crlf = raw.indexOf('\r\n') !== -1
  const h = sha(raw)
  if (h === sha(f.new)) { plans.push({ rel: f.rel, full, skip: true }); continue }
  if (f.olds.indexOf(h) === -1) {
    problems.push(f.rel + ' is not a version this round knows (it may have been edited by hand)')
    continue
  }
  plans.push({ rel: f.rel, full, out: f.new, crlf, skip: false })
}

for (const rel of Object.keys(DATA.creates || {})) {
  const full = path.join(root, rel)
  const body = DATA.creates[rel]
  if (fs.existsSync(full)) {
    const cur = fs.readFileSync(full, 'utf8')
    if (norm(cur) === norm(body)) continue
    creates.push({ rel, full, body, replace: true })
  } else creates.push({ rel, full, body, replace: false })
}

if (problems.length) {
  fail(problems.join('\n     '))
}

const changed = plans.filter((p) => !p.skip)
if (!changed.length && !creates.length) {
  console.log('Already patched - nothing changed.')
  console.log('')
  process.exit(0)
}

// ---------- 2. back up every file that is about to change ----------
const stamp = new Date().toISOString().slice(0, 19).replace('T', '-').replace(/:/g, '-')
const backup = path.join(root, '.assistant-backup', 'kenz-round35-' + stamp)
fs.mkdirSync(backup, { recursive: true })
for (const p of changed.concat(creates.filter((c) => c.replace))) {
  fs.copyFileSync(p.full, path.join(backup, p.rel.split('/').join('__')))
}
console.log('backup: ' + backup)
console.log('')

// ---------- 3. write ----------
for (const p of changed) {
  fs.writeFileSync(p.full, p.crlf ? p.out.split('\n').join('\r\n') : p.out, 'utf8')
  console.log('  patched  ' + p.rel)
}
for (const c of creates) {
  fs.writeFileSync(c.full, c.body, 'utf8')
  console.log('  ' + (c.replace ? 'patched  ' : 'added    ') + c.rel)
}
for (const p of plans.filter((x) => x.skip)) console.log('  already  ' + p.rel)

console.log('')
console.log('DONE. SETUP VERSION: round35-2026-12-28')
console.log('')
console.log('Then:')
console.log('  1.  cd web')
console.log('  2.  npm run build')
console.log('  3.  restart the two windows the way you always do (start-both.ps1), then Ctrl+Shift+R')
console.log('  4.  to put it live:  git add -A  then  git commit -m "round 35: the cat never sits on a menu row"  then  git push')
console.log('')
console.log('What changed, in her words:')
console.log('  - القطة مبقتش تقعد على «شوف السوق» و«خروج» في القايمة، ولا على أي لينك في الفوتر.')
console.log('  - بتتحرك لوحدها جنب القايمة لما تلاقي مكانها واقف على زرار، وباقي الشكل زي ما هو.')
console.log('  - على الشاشات الكبيرة اللي مكانها فيها فاضي، مبتتحركش خالص.')
