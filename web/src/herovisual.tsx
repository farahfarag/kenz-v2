import { useEffect, useRef } from 'react'
import { useLang } from './i18n' // KENZ-LANG: the hero panel speaks the selected language

/* KENZ-HERO-ANIM: the approved hero animation, ported from the design's timeline.
   Same beats, same order: the panel rises, the three tiles fill one after another with their numbers
   counting up, the chart line draws itself, the peak dot lands, a ripple crosses the total and the
   total counts up. It runs once, then holds on the finished frame. If the device asks for reduced
   motion it starts already finished. */

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const seg = (t: number, s: number, d: number) => clamp((t - s) / d, 0, 1)
const out3 = (x: number) => 1 - Math.pow(1 - x, 3)
const out4 = (x: number) => 1 - Math.pow(1 - x, 4)
const inout = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
const fmt = (n: number) => Math.round(n).toLocaleString('en-US')

// [start, duration] in ms, relative to the moment the hero appears
const TL = {
  panel: [0, 520], ring: [0, 900],
  tile1: [120, 340], tile2: [200, 340], tile3: [280, 340],
  n1: [320, 380], n2: [700, 380], n3: [1080, 380], n4: [1460, 420],
  b1: [330, 400], b2: [710, 400], b3: [1090, 400],
  line: [1330, 1080], area: [1620, 860], peak: [2380, 230],
  ripple: [3040, 480],
}
const TOT = 4300

export function HeroVisual() {
  const panel = useRef<HTMLDivElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const tiles = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)]
  const nums = [useRef<HTMLSpanElement>(null), useRef<HTMLSpanElement>(null), useRef<HTMLSpanElement>(null), useRef<HTMLSpanElement>(null)]
  const bars = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)]
  const line = useRef<SVGPathElement>(null)
  const area = useRef<SVGPathElement>(null)
  const peak = useRef<SVGCircleElement>(null)
  const ar = useLang() === 'ar' // KENZ-LANG: re-renders on the toggle, like the rest of the site
  const L = {
    title: ar ? 'لوحة التحكم' : 'Dashboard',
    sub: ar ? 'ملخص المتجر' : 'Store summary',
    live: ar ? 'مباشر' : 'Live',
    orders: ar ? 'عدد الطلبات' : 'Orders',
    profit: ar ? 'صافي الربح' : 'Net profit',
    avg: ar ? 'متوسط الطلب' : 'Avg. order',
    week: ar ? 'أداء الأسبوع' : 'This week',
    total: ar ? 'إجمالي المبيعات' : 'Total sales',
    delta: ar ? '↑ 12% عن الشهر اللي فات' : '↑ 12% vs last month',
    cur: ar ? 'ج' : 'EGP',
  }
  const ripple = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const L = line.current
    if (!L) return
    const LEN = L.getTotalLength()
    L.style.strokeDasharray = LEN + ' ' + LEN

    const setT = (t: number) => {
      const pn = out3(seg(t, TL.panel[0], TL.panel[1]))
      if (panel.current) { panel.current.style.opacity = String(pn); panel.current.style.transform = `translateY(${22 * (1 - pn)}px) scale(${0.972 + 0.028 * pn})` }
      const rg = out3(seg(t, TL.ring[0], TL.ring[1]))
      if (ring.current) { ring.current.style.opacity = String(0.55 * rg); ring.current.style.transform = `scale(${0.9 + 0.1 * rg})` }

      const tv = [TL.tile1, TL.tile2, TL.tile3].map(([s, d]) => out3(seg(t, s, d)))
      tiles.forEach((r, i) => { if (r.current) { r.current.style.opacity = String(tv[i]); r.current.style.transform = `translateY(${10 * (1 - tv[i])}px)` } })

      const vals = [38 * out4(seg(t, TL.n1[0], TL.n1[1])), 4120 * out4(seg(t, TL.n2[0], TL.n2[1])),
        328 * out4(seg(t, TL.n3[0], TL.n3[1])), 12450 * out4(seg(t, TL.n4[0], TL.n4[1]))]
      nums.forEach((r, i) => { if (r.current) r.current.textContent = fmt(vals[i]) })

      const bw = [56, 68, 44].map((w, i) => w * out3(seg(t, [TL.b1, TL.b2, TL.b3][i][0], [TL.b1, TL.b2, TL.b3][i][1])))
      bars.forEach((r, i) => { if (r.current) r.current.style.width = bw[i] + '%' })

      const ln = inout(seg(t, TL.line[0], TL.line[1]))
      L.style.strokeDashoffset = String(LEN * (1 - ln))
      if (area.current) area.current.style.opacity = String(out3(seg(t, TL.area[0], TL.area[1])))
      const pk = out3(seg(t, TL.peak[0], TL.peak[1]))
      if (peak.current) { peak.current.style.opacity = String(pk); peak.current.style.transform = `scale(${pk})` }

      const rp = seg(t, TL.ripple[0], TL.ripple[1])
      if (ripple.current) {
        ripple.current.style.opacity = String(t < TL.ripple[0] ? 0 : 0.8 * Math.min(1, rp * 6) * (1 - rp))
        ripple.current.style.transform = `translateY(-50%) scale(${0.55 + 0.75 * out3(rp)})`
      }
    }

    const reduce = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) { setT(TOT); return }

    let raf = 0
    let start = 0
    const step = (ts: number) => {
      if (!start) start = ts
      const t = ts - start
      setT(Math.min(t, TOT))
      if (t < TOT) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [])

  return <div className="kz-visual" aria-hidden="true">
    <div className="kz-ring" ref={ring} />
    <div className="kz-hpanel" ref={panel}>
      <div className="kz-top">
        <div><h3>{L.title}</h3><div className="kz-cap">{L.sub}</div></div>
        <div className="kz-live"><b />{L.live}</div>
      </div>
      <div className="kz-tiles">
        <div className="kz-tile" ref={tiles[0]}><div className="kz-tl">{L.orders}</div><div className="kz-tv"><span ref={nums[0]}>0</span></div><div className="kz-barw"><div className="kz-barfill" ref={bars[0]} /></div></div>
        <div className="kz-tile" ref={tiles[1]}><div className="kz-tl">{L.profit}</div><div className="kz-tv"><span ref={nums[1]}>0</span><span className="kz-cur">{L.cur}</span></div><div className="kz-barw"><div className="kz-barfill" ref={bars[1]} /></div></div>
        <div className="kz-tile" ref={tiles[2]}><div className="kz-tl">{L.avg}</div><div className="kz-tv"><span ref={nums[2]}>0</span><span className="kz-cur">{L.cur}</span></div><div className="kz-barw"><div className="kz-barfill" ref={bars[2]} /></div></div>
      </div>
      <div className="kz-chart">
        <div className="kz-lbl">{L.week}</div>
        <svg viewBox="0 0 478 196" preserveAspectRatio="none">
          <defs>
            <linearGradient id="kzfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: 'var(--c1,#ff8ec2)' }} stopOpacity="0.45" /><stop offset="1" style={{ stopColor: 'var(--c2,#8b5cf6)' }} stopOpacity="0" /></linearGradient>
            <linearGradient id="kzline" x1="0" y1="0" x2="1" y2="0"><stop offset="0" style={{ stopColor: 'var(--c1,#ff8ec2)' }} /><stop offset="1" style={{ stopColor: 'var(--c2,#a78bfa)' }} /></linearGradient>
          </defs>
          <g stroke="rgba(255,255,255,.09)" strokeWidth="1"><line x1="0" y1="62" x2="478" y2="62" /><line x1="0" y1="114" x2="478" y2="114" /><line x1="0" y1="166" x2="478" y2="166" /></g>
          <path ref={area} d="M0 156 L62 132 L124 142 L186 102 L248 116 L310 76 L372 88 L434 50 L478 60 L478 196 L0 196 Z" fill="url(#kzfill)" style={{ opacity: 0 }} />
          <path ref={line} d="M0 156 L62 132 L124 142 L186 102 L248 116 L310 76 L372 88 L434 50 L478 60" fill="none" stroke="url(#kzline)" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle ref={peak} cx="434" cy="50" r="6" strokeWidth="3" style={{ transformOrigin: '434px 50px', opacity: 0, fill: 'var(--bg,#0a0614)', stroke: 'var(--c1,#ff8ec2)' }} />
        </svg>
      </div>
      <div className="kz-sum">
        <div><div className="kz-sl">{L.total}</div><div className="kz-tr">{L.delta}</div></div>
        <div className="kz-sv"><span ref={nums[3]}>0</span><span className="kz-cur">{L.cur}</span></div>
        <div className="kz-ripple" ref={ripple} />
      </div>
    </div>
  </div>
}
