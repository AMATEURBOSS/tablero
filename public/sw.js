// Shows "your turn" notifications, also when the game is closed.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('push', e => {
  const n = e.data.json()
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    if (open.some(c => c.visibilityState === 'visible' && c.url === n.url)) return // already looking at it
    await self.registration.showNotification('Tablero', { body: n.body, tag: n.tag, renotify: true, icon: './icon.png', badge: './icon.png', data: n.url })
  })())
})
self.addEventListener('notificationclick', e => {
  e.notification.close()
  e.waitUntil((async () => {
    const url = e.notification.data
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    if (!open) return self.clients.openWindow(url)
    await open.focus()
    open.postMessage({ open: new URL(url).hash })
  })())
})
