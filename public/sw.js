/**
 * Ray Service Worker
 * Secure, privacy-preserving Progressive Web App Service Worker.
 *
 * CRITICAL PRIVACY & SECURITY RULES:
 * 1. NEVER cache private API responses (/api/*).
 * 2. NEVER cache authentication tokens or credentials.
 * 3. NEVER cache dynamic messages or private media in public SW cache.
 * 4. Only cache app shell, static assets, and offline fallback.
 */

const CACHE_NAME = 'ray-sanctuary-shell-v5';
const OFFLINE_URL = '/offline';

const PRECACHE_ASSETS = [
  OFFLINE_URL,
  '/manifest.json',
  '/icons/app-icon-web.png?v=2',
  '/icons/ray-desh-img.jpeg',
  '/icons/icon-192.png?v=2',
  '/icons/icon-512.png?v=2',
  '/icons/icon-maskable.png?v=2',
  '/icons/apple-touch-icon.png?v=2',
];

// Install: Pre-cache static shell & offline fallback (wait for user Update Now click)
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS);
    })
  );
});

// Activate: Clean up obsolete caches and claim clients immediately
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch: Strategy depending on request type
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // 1. Completely bypass caching for non-GET requests
  if (request.method !== 'GET') {
    return;
  }

  // 2. NEVER cache API requests, Socket.IO, auth endpoints, uploads, manifest, or version.json
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/socket.io/') ||
    url.pathname.startsWith('/uploads/') ||
    url.pathname === '/version.json' ||
    url.pathname === '/manifest.json' ||
    url.searchParams.has('socket')
  ) {
    return; // Pass through to network directly
  }

  // 3. Navigation requests (HTML pages): Network-first with /offline fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          const cachedOffline = await cache.match(OFFLINE_URL);
          if (cachedOffline) {
            return cachedOffline;
          }
          return new Response(
            '<html><body style="background:#050505;color:#fff;font-family:sans-serif;padding:2rem;text-align:center;"><h2>Ray</h2><p>You are currently offline. Please reconnect to access your private sanctuary.</p></body></html>',
            { headers: { 'Content-Type': 'text/html' } }
          );
        })
    );
    return;
  }

  // 4. Static assets (_next/static, icons, fonts): Cache-first or Stale-while-revalidate
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.woff2')
  ) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        if (cachedResponse) {
          // Revalidate in background
          fetch(request).then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              caches.open(CACHE_NAME).then((cache) => cache.put(request, networkResponse));
            }
          }).catch(() => {
            // Ignore background revalidation failure
          });
          return cachedResponse;
        }

        return fetch(request).then((networkResponse) => {
          if (!networkResponse || networkResponse.status !== 200) {
            return networkResponse;
          }
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, responseToCache));
          return networkResponse;
        });
      })
    );
  }
});

// Listen for message from client to activate immediately upon update
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Genuine Background Web Push Notification handler
self.addEventListener('push', (event) => {
  let data = { title: 'Ray', body: 'New notification in your sanctuary', url: '/chat' };
  try {
    if (event.data) {
      data = event.data.json();
    }
  } catch (e) {
    if (event.data) {
      data.body = event.data.text();
    }
  }

  // 1. Update Native App Badge in Background/ServiceWorker scope
  const unreadCount = data.data && typeof data.data.unreadCount === 'number' ? data.data.unreadCount : undefined;
  if (typeof unreadCount === 'number' && 'setAppBadge' in self.navigator) {
    if (unreadCount > 0) {
      self.navigator.setAppBadge(unreadCount).catch(() => {});
    } else {
      self.navigator.clearAppBadge().catch(() => {});
    }
  }

  // 2. Check open windows to prevent duplicate notification only for active live chat messages
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      const notifType = data.data && data.data.type;
      const isBroadcastOrWish = notifType === 'broadcast' || notifType === 'wish_message';
      const isChatFocused =
        !isBroadcastOrWish &&
        clientList.some(
          (client) => client.visibilityState === 'visible' && client.focused && client.url.includes('/chat')
        );

      if (isChatFocused) {
        return;
      }

      const messageId = data.data && data.data.messageId;
      const resolvedTag = data.tag || (messageId ? `msg-${messageId}` : `ray-notif-${Date.now()}`);
      const baseOptions = {
        body: data.body,
        icon: data.icon || '/icons/icon-192.png',
        badge: data.badge || '/icons/icon-192.png',
        data: {
          url: data.url || '/chat',
          ...data.data,
        },
        vibrate: [100, 50, 100],
        tag: resolvedTag,
        renotify: true,
      };

      const options = data.image ? { ...baseOptions, image: data.image } : baseOptions;

      return self.registration
        .showNotification(data.title || 'Ray', options)
        .catch(() => self.registration.showNotification(data.title || 'Ray', baseOptions));
    })
  );
});

// Handle tap / click on native system notification
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/chat';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(targetUrl) && 'focus' in client) {
          return client.focus();
        }
      }
      for (const client of clientList) {
        if ('focus' in client && 'navigate' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
