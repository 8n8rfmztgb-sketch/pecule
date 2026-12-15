/// <reference lib="webworker" />
// Service worker de Pécule : mode hors connexion + notifications push.
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { clientsClaim } from 'workbox-core'

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: any }

self.skipWaiting()
clientsClaim()
cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)
try {
  registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/api\//, /^\/\.netlify\//] }))
} catch { /* index.html absent du précache en développement */ }

// Réception d'une notification push envoyée par la fonction planifiée
self.addEventListener('push', (event) => {
  let payload: { title?: string; body?: string; url?: string; tag?: string } = {}
  try { payload = event.data?.json() ?? {} } catch { payload = { body: event.data?.text() } }
  const title = payload.title || 'Pécule'
  event.waitUntil(
    self.registration.showNotification(title, {
      body: payload.body || '',
      tag: payload.tag,
      icon: 'icons/icon-192.png',
      badge: 'icons/badge-96.png',
      data: { url: payload.url || '/' },
    }),
  )
})

// Ouverture de l'application sur le bon écran au toucher de la notification
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const path = (event.notification.data?.url as string) || '/'
  const target = new URL(self.registration.scope).href + '#' + path
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const c of all) {
        if ('focus' in c) {
          await (c as WindowClient).navigate(target).catch(() => {})
          return (c as WindowClient).focus()
        }
      }
      return self.clients.openWindow(target)
    })(),
  )
})
