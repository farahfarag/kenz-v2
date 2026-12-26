/* KENZ-PUSH: the service worker. It exists for one thing - a notification arriving while the site is
   closed - and it carries nothing about the customer: the text comes from the server, and it is
   deliberately generic («رسالة جديدة على طلب #4»). Tapping it opens the app. */
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('push', (e) => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch (_) { d = { body: e.data ? e.data.text() : '' } }
  const title = d.title || 'Kenz'
  const body = d.body || ''
  e.waitUntil(self.registration.showNotification(title, {
    body,
    icon: '/kenz-icon-180.png',
    badge: '/kenz-icon-32.png',
    dir: 'rtl',
    lang: 'ar',
    data: { url: d.url || '/' },
  }))
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = (e.notification.data && e.notification.data.url) || '/'
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) return c.focus() }
    return self.clients.openWindow(url)
  }))
})
