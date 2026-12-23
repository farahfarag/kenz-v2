// KENZ-LOAD: the three loading states she picked, built so they never cost anything.
// Nothing here makes a request, loads an image or a font: it is CSS over the tokens the page
// already has. Every state is mounted behind a 200ms delay, so on a fast connection (her laptop)
// the data lands first and nothing is ever drawn; and the real content always wins the moment it
// arrives, because the state is driven by "is a read still running", not by a timer of its own.
import { useEffect, useState } from 'react'
import { onPending, pendingFor } from './api'

/** true only when a read under `prefix` has been running for longer than `ms`. */
export function usePending(prefix = '', ms = 200) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    let timer: number | undefined
    const check = () => {
      if (pendingFor(prefix) > 0) {
        if (timer === undefined) timer = window.setTimeout(() => setSlow(true), ms)
      } else {
        if (timer !== undefined) { window.clearTimeout(timer); timer = undefined }
        setSlow(false)
      }
    }
    check()
    const off = onPending(check)
    return () => { off(); if (timer !== undefined) window.clearTimeout(timer) }
  }, [prefix, ms])
  return slow
}

/** 1. the hairline under the header, for a page load that has no grid to skeleton */
export function Hairline() {
  const slow = usePending('', 200)
  if (!slow) return null
  return <div className="kz-hairline" aria-hidden="true"><i /></div>
}

/** 2. content skeletons: the shape of the cards that are coming, one shimmer, then the real ones */
export function SkeletonCards({ n = 6 }: { n?: number }) {
  return <div className="pgrid kz-sk" aria-hidden="true">
    {Array.from({ length: n }).map((_, i) => <div key={i} className="pcard">
      <div className="kzb thumb" />
      <div className="kzb l1" />
      <div className="kzb l2" />
      <div className="kzb price" />
      <div className="kzb btn" />
    </div>)}
  </div>
}

export function SkeletonRows({ n = 5 }: { n?: number }) {
  return <div className="kz-sk kz-sk-rows" aria-hidden="true">
    {Array.from({ length: n }).map((_, i) => <div key={i} className="kz-sk-row">
      <span className="kzb" /><span className="kzb" /><span className="kzb" /><span className="kzb" />
    </div>)}
  </div>
}

/** 3. the wordmark, once per session, on a cold open only - never on navigation */
export function ColdWordmark() {
  const [on, setOn] = useState(() => {
    try { if (sessionStorage.getItem('kz-cold')) return false; sessionStorage.setItem('kz-cold', '1') } catch { /* private mode */ }
    return true
  })
  useEffect(() => {
    if (!on) return
    const t = window.setTimeout(() => setOn(false), 950)
    return () => window.clearTimeout(t)
  }, [on])
  if (!on) return null
  return <div className="kz-cold" aria-hidden="true"><b>Kenz</b></div>
}
