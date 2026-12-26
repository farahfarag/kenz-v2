import { api } from './api'

/** KENZ-PUSH: the browser side of the notifications.
 *
 *  The rule this file protects: the button never asks twice. A browser that has been told no cannot be
 *  asked again by the page, so the state is read first and the page shows how to turn it back on in
 *  the browser's own settings instead of pressing the question again.
 *
 *  On an iPhone, push only exists inside a web app added to the Home Screen. A Safari tab cannot
 *  subscribe at all, so that case is a state of its own, with the two taps that fix it, not an error.
 */
export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window

export const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && (navigator as unknown as { maxTouchPoints: number }).maxTouchPoints > 1)

export const isStandalone = () =>
  (typeof window !== 'undefined' && window.matchMedia('(display-mode: standalone)').matches) ||
  (navigator as unknown as { standalone?: boolean }).standalone === true

const bytesOf = (s: string) => {
  const pad = '='.repeat((4 - (s.length % 4)) % 4)
  const b = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from([...b].map((c) => c.charCodeAt(0)))
}

export async function registerSW() {
  if (!('serviceWorker' in navigator)) return null
  try { return await navigator.serviceWorker.register('/sw.js') } catch { return null }
}

export type PushState = 'on' | 'off' | 'denied' | 'unsupported' | 'ios-install'

export async function pushState(): Promise<PushState> {
  if (!pushSupported()) return isIOS() && !isStandalone() ? 'ios-install' : 'unsupported'
  if (isIOS() && !isStandalone()) return 'ios-install'
  if (typeof Notification !== 'undefined' && Notification.permission === 'denied') return 'denied'
  try {
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = reg ? await reg.pushManager.getSubscription() : null
    return sub ? 'on' : 'off'
  } catch { return 'off' }
}

export async function enablePush(): Promise<PushState> {
  if (!pushSupported()) return isIOS() && !isStandalone() ? 'ios-install' : 'unsupported'
  if (isIOS() && !isStandalone()) return 'ios-install'
  if (typeof Notification !== 'undefined' && Notification.permission === 'denied') return 'denied'
  const reg = await registerSW()
  if (!reg) return 'unsupported'
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off'
  const { key } = await api<{ key: string }>('/push/key')
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytesOf(key) })
  const j = sub.toJSON() as { keys?: { p256dh?: string; auth?: string } }
  await api('/push/subscribe', 'POST', {
    endpoint: sub.endpoint, p256dh: j.keys?.p256dh || '', auth: j.keys?.auth || '',
  })
  return 'on'
}

export async function disablePush(): Promise<PushState> {
  try {
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = reg ? await reg.pushManager.getSubscription() : null
    if (sub) {
      await api('/push/unsubscribe', 'POST', { endpoint: sub.endpoint }).catch(() => {})
      await sub.unsubscribe()
    }
  } catch { /* the device is already gone */ }
  return 'off'
}
