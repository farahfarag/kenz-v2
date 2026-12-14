// KENZ-BACK: the phone's back button walks back through the app's own screens, and only
// leaves the site from the first one. Every screen change is remembered as "how to put the
// previous value back"; the browser keeps one spare entry so a back press lands here
// instead of on whatever page the visitor was on before Kenz.
import { useCallback, useRef, useState } from 'react'

type Step = { undo: () => void; tag?: string }

const stack: Step[] = []
let spare = false
let queued = false
let waiting: Step[] = []

function arm() {
  if (!spare && stack.length) { history.pushState({ kenz: 1 }, ''); spare = true }
}

function flush() {
  queued = false
  if (!waiting.length) return
  const steps = waiting
  waiting = []
  // one screen change can touch two values (a tab and a drawer, a store and its list):
  // they are remembered together, so one back press undoes all of them
  stack.push({ undo: () => { for (let i = steps.length - 1; i >= 0; i--) steps[i].undo() }, tag: steps[steps.length - 1].tag })
  arm()
}

export function navStep(undo: () => void, tag?: string) {
  waiting.push({ undo, tag })
  if (!queued) { queued = true; Promise.resolve().then(flush) }
}

// a fresh start (just signed in, or signed out): the pages before it are not part of the app
// any more, so the spare entry goes too and the next back press leaves the site in one go.
export function navReset() { stack.length = 0; waiting = []; if (spare) { spare = false; history.back() } }

export function navBack() {
  const step = stack.pop()
  if (!step) return false
  step.undo()
  if (stack.length) arm()
  return true
}

export function navBackTag(tag: string) {
  const top = stack[stack.length - 1]
  if (!top || top.tag !== tag) return false
  return navBack()
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => { spare = false; navBack() })
  window.addEventListener('pageshow', () => { if (stack.length) arm() })
}

// a screen state that the back button can undo. `put` is the normal setter (it remembers the
// step); `setNow` changes the value without leaving a step, for corrections nobody made.
export function useBackState<T>(init: T, tag?: string): [T, (v: T | ((p: T) => T)) => void, (v: T | ((p: T) => T)) => void] {
  const [v, setV] = useState<T>(init)
  const now = useRef(v)
  now.current = v
  const put = useCallback((next: T | ((p: T) => T)) => {
    const prev = now.current
    const value = typeof next === 'function' ? (next as (p: T) => T)(prev) : next
    if (Object.is(value, prev)) return
    navStep(() => setV(prev), tag)
    setV(value)
  }, [tag])
  const setNow = useCallback((next: T | ((p: T) => T)) => { setV(next) }, [])
  return [v, put, setNow]
}
