/// <reference lib="webworker" />
import { cleanupOutdatedCaches, precacheAndRoute, createHandlerBoundToURL } from 'workbox-precaching'
import { clientsClaim } from 'workbox-core'
import { NavigationRoute, registerRoute } from 'workbox-routing'

declare let self: ServiceWorkerGlobalScope

// Clean up old caches
cleanupOutdatedCaches()

const IMAGE_CACHE_NAME = 'theseus-img-v2'
const IMAGE_CACHE_MAX_ENTRIES = 250

const SUPABASE_STORAGE_IMG = /\/storage\/v1\/object\/(?:sign|public)\//i

/**
 * Only intercept Supabase Storage images in the SW:
 * 1. They have rotating `?token=...` query params that break browser HTTP cache,
 *    so keying canonically by `origin + pathname` gives instant disk hits all week.
 * 2. Supabase Storage sends CORS headers (`Access-Control-Allow-Origin: *`), so
 *    fetching with `mode: 'cors'` returns a real 200 response (never opaque).
 *
 * Third-party cover-art CDNs (TMDB, Open Library, Wikimedia, SoundCloud, etc.)
 * are intentionally NOT intercepted here: returning opaque `no-cors` responses
 * from `event.respondWith` can leave `<img>` tags stuck loading in Chromium/WebKit.
 * The browser's native HTTP cache handles them directly.
 */
function isCacheableImageRequest(request: Request, url: URL): boolean {
  if (request.method !== 'GET') return false
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
  if (!SUPABASE_STORAGE_IMG.test(url.pathname)) return false
  if (request.destination === 'image') return true
  return /\.(?:png|jpe?g|webp|gif|avif)$/i.test(url.pathname)
}

/** Strip rotating Supabase ?token=... so the same file stays a cache hit all week. */
function canonicalImageKey(url: URL): string {
  return `${url.origin}${url.pathname}`
}

async function trimImageCache(cache: Cache): Promise<void> {
  const keys = await cache.keys()
  if (keys.length <= IMAGE_CACHE_MAX_ENTRIES) return
  const excess = keys.length - IMAGE_CACHE_MAX_ENTRIES
  await Promise.all(keys.slice(0, excess).map(k => cache.delete(k)))
}

// Cleanup legacy image caches (including v1 which previously cached opaque third-party responses)
self.addEventListener('activate', (event) => {
  event.waitUntil(Promise.all([caches.delete('pm-images-v1'), caches.delete('theseus-img-v1')]))
})

// Allow the app to evict a specific image immediately when a cover or photo is replaced
self.addEventListener('message', (event) => {
  const data = event.data as { type?: string; url?: string } | null
  if (data?.type === 'evict-image' && typeof data.url === 'string') {
    try {
      const key = canonicalImageKey(new URL(data.url))
      event.waitUntil(caches.open(IMAGE_CACHE_NAME).then(c => c.delete(key)))
    } catch { /* ignore invalid URL */ }
  }
})

// Precache build assets (JS, CSS, HTML)
precacheAndRoute(self.__WB_MANIFEST)

// Take control immediately
self.skipWaiting()
clientsClaim()

// Handle Single Page App navigation (serve index.html for non-API routes)
try {
  // Try to use the precached index.html
  // Note: In dev mode, this might fail if index.html isn't in the virtual manifest
  const handler = createHandlerBoundToURL('index.html');
  registerRoute(
    new NavigationRoute(handler, {
      allowlist: [/^(?!\/api\/).*/],
      denylist: [/^\/api\//, /\.[a-z0-9]{2,4}$/i]
    })
  );
} catch (error) {
  console.warn('[ServiceWorker] specialized navigation route failed (likely index.html not precached). SW installed without SPA navigation fallback.', error);
  // We don't register a fallback NavigationRoute here because it might conflict or cause loops.
  // The app will function as a standard website (online-only for navigation) which is better than crashing.
}

// --- Custom Logic (Image Cache, Share Target & Sync) ---

// Fetch event - handle instant Supabase image caching, share target, and specific API overrides
self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)

  // Instant CacheFirst for Supabase Storage images (covers, piece photos, note photos),
  // keyed canonically so signed-token rotations still hit disk in < 5ms.
  if (isCacheableImageRequest(request, url)) {
    const cacheKey = canonicalImageKey(url)
    event.respondWith(
      (async () => {
        const cache = await caches.open(IMAGE_CACHE_NAME)
        const cached = await cache.match(cacheKey)
        if (cached) return cached
        const response = await fetch(url.href, { mode: 'cors', credentials: 'omit' })
        if (response && response.ok && response.type !== 'opaque') {
          void cache.put(cacheKey, response.clone()).then(() => trimImageCache(cache)).catch(() => {})
        }
        return response
      })(),
    )
    return
  }

  // Log POST requests and share-target for debugging
  if (request.method === 'POST' || url.pathname.includes('share')) {
    console.log('[ServiceWorker] Fetch:', request.method, url.pathname, url.href)
  }

  // Handle share target POST requests with robust multi-strategy approach
  if (url.pathname === '/share-target' && request.method === 'POST') {
    console.log('[ServiceWorker]  INTERCEPTING SHARE TARGET POST REQUEST ')
    console.log('[ServiceWorker] Request URL:', request.url)
    console.log('[ServiceWorker] Request method:', request.method)
    console.log('[ServiceWorker] Timestamp:', new Date().toISOString())
    event.respondWith(
      (async () => {
        try {
          const formData = await request.formData()

          // Extract shared data - Android puts URL in 'text', spec-compliant in 'url'
          const textParam = formData.get('text') || ''
          const urlParam = formData.get('url') || ''
          const titleParam = formData.get('title') || ''

          console.log('[ServiceWorker] FormData - text:', textParam)
          console.log('[ServiceWorker] FormData - url:', urlParam)
          console.log('[ServiceWorker] FormData - title:', titleParam)

          // Determine shared URL (prioritize URL param first, then text for Android compatibility)
          let shared = urlParam ? urlParam.toString().trim() : textParam.toString().trim()

          // If we got a title but no URL/text, check if title is actually a URL
          if (!shared && titleParam) {
            const titleStr = titleParam.toString().trim()
            if (titleStr.startsWith('http://') || titleStr.startsWith('https://')) {
              shared = titleStr
            }
          }

          console.log('[ServiceWorker] Final shared content:', shared)

          // Make sure we have something and it looks like a URL
          if (!shared) {
            console.warn('[ServiceWorker] No content shared')
            return new Response('<html><body><h1>Error</h1><p>No URL was shared</p></body></html>', {
              headers: { 'Content-Type': 'text/html' }
            })
          }

          // Validate it's a URL
          try {
            new URL(shared)
          } catch (e) {
            console.error('[ServiceWorker] Invalid URL:', shared)
            const escapedShared = shared
              .replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;')
              .replace(/"/g, '&quot;')
              .replace(/'/g, '&#39;')
            return new Response(`<html><body><h1>Error</h1><p>Invalid URL: ${escapedShared}</p></body></html>`, {
              headers: { 'Content-Type': 'text/html' }
            })
          }

          // Strategy 1: Try to find an existing window client and message it
          const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
          console.log('[ServiceWorker] Found', allClients.length, 'window clients')

          if (allClients && allClients.length > 0) {
            // Prefer focused client, fallback to first available
            const targetClient = allClients.find(c => c.focused) || allClients[0]
            console.log('[ServiceWorker] Attempting to message existing client:', targetClient.url)

            try {
              // Send message to existing client
              targetClient.postMessage({ type: 'web-share-target', shared })
              console.log('[ServiceWorker] Message sent to existing client')

              // Try to focus the client
              await targetClient.focus()
              console.log('[ServiceWorker] Client focused')

              // Return a simple response to close the share UI
              return new Response('<html><body><script>window.close?.()</script></body></html>', {
                headers: { 'Content-Type': 'text/html' }
              })
            } catch (messageError) {
              console.warn('[ServiceWorker] Failed to message client:', messageError)

              // Strategy 2: Try to navigate the client
              try {
                const navUrl = `/reading?shared=${encodeURIComponent(shared)}`
                console.log('[ServiceWorker] Attempting to navigate client to:', navUrl)
                await targetClient.navigate(navUrl)
                await targetClient.focus()
                console.log('[ServiceWorker] Client navigated successfully')

                return new Response('<html><body><script>window.close?.()</script></body></html>', {
                  headers: { 'Content-Type': 'text/html' }
                })
              } catch (navError) {
                console.warn('[ServiceWorker] Failed to navigate client:', navError)
                // Fall through to openWindow strategy
              }
            }
          }

          // Strategy 3: Try to open a new window
          try {
            const openUrl = `/reading?shared=${encodeURIComponent(shared)}`
            console.log('[ServiceWorker] Attempting to open new window:', openUrl)
            const opened = await self.clients.openWindow(openUrl)
            if (opened) {
              console.log('[ServiceWorker] New window opened successfully')
              return new Response('<html><body><script>/* opened */</script></body></html>', {
                headers: { 'Content-Type': 'text/html' }
              })
            }
          } catch (openError) {
            console.warn('[ServiceWorker] Failed to open window:', openError)
            // Fall through to HTML redirect
          }

          // Strategy 4: Fallback to HTML/JS redirect (most reliable for Android)
          const redirectUrl = `/reading?shared=${encodeURIComponent(shared)}`
          console.log('[ServiceWorker] Using HTML redirect fallback to:', redirectUrl)

          // Sanitize redirectUrl to prevent XSS - escape any potential HTML/JS chars
          const safeRedirectUrl = redirectUrl
            .replace(/[<>"']/g, (char) => {
              const escapeMap: Record<string, string> = {
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#x27;'
              }
              return escapeMap[char] || char
            })

          return new Response(`
            <html>
              <head>
                <meta name="viewport" content="width=device-width,initial-scale=1">
                <script>location.replace("${safeRedirectUrl}");</script>
              </head>
              <body></body>
            </html>`,
            {
              status: 200,
              headers: { "Content-Type": "text/html" }
            }
          )
        } catch (error) {
          console.error('[ServiceWorker] Error processing share target:', error)
          // Fallback to reading page on error with JS redirect
          return new Response(`
            <html>
              <head>
                <meta name="viewport" content="width=device-width,initial-scale=1">
                <script>location.replace('/reading');</script>
              </head>
              <body></body>
            </html>`,
            {
              status: 200,
              headers: { "Content-Type": "text/html" }
            }
          )
        }
      })()
    )
    return
  }

  // Cover-art requests (TMDB, Open Library, Wikimedia, Supabase storage) used
  // to go through a CacheFirst handler here. Removed because re-fetching the
  // original no-cors <img> request from inside the SW and returning the
  // resulting opaque Response via respondWith left the <img> element stuck in
  // the loading state on Chromium/WebKit — load/error never fired and the
  // lists grid showed dark placeholders. Let the browser handle these
  // directly; HTTP cache already covers most of the benefit.

  // Note: We don't need to handle other fetch requests here; Workbox handles caching.
  // API requests fall through to network (not in NavigationRoute allowlist).
})

// --- Web Push (bedtime + daily voice-note reminder) ---

self.addEventListener('push', (event: PushEvent) => {
  let data: { title?: string; body?: string; url?: string } = {}
  try {
    data = event.data?.json() ?? {}
  } catch {
    data = { body: event.data?.text() }
  }

  event.waitUntil(
    self.registration.showNotification(data.title || 'Theseus', {
      body: data.body || '',
      // icon.png is opaque (solid white square, no alpha) — great for app icons,
      // but Android needs real transparency here or it renders as a plain white
      // square: notification-icon.png is the logo cut out on a transparent bg,
      // notification-badge.png is a white silhouette for the status-bar mono icon.
      icon: '/notification-icon.png',
      badge: '/notification-badge.png',
      data: { url: data.url || '/' },
    })
  )
})

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close()
  const rawUrl = (event.notification.data as { url?: string })?.url || '/'
  const targetUrl = new URL(rawUrl, self.location.origin).href

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      const existing = clients.find((c) => new URL(c.url).origin === self.location.origin)
      if (existing) {
        if (existing.url !== targetUrl && 'navigate' in existing) {
          await existing.navigate(targetUrl).catch(() => {})
        }
        return existing.focus()
      }
      return self.clients.openWindow(targetUrl)
    })
  )
})

// Background sync for offline voice notes
self.addEventListener('sync', (event: Event) => {
  const syncEvent = event as SyncEvent
  if (syncEvent.tag === 'sync-captures') {
    syncEvent.waitUntil(syncCaptures())
  }
})

interface SyncEvent extends Event {
  tag: string
  waitUntil(promise: Promise<unknown>): void
}

async function syncCaptures() {
  console.log('[ServiceWorker] Starting background sync for captures...')
  let db: IDBDatabase | null = null

  try {
    // If a window client is open, delegate to the foreground where Supabase
    // auto-refresh and the full capture sync pipeline are live.
    const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    if (windowClients.length > 0) {
      const target = windowClients.find((c) => c.focused) || windowClients[0]
      target.postMessage({ type: 'SYNC_CAPTURES' })
      console.log('[ServiceWorker] Delegated capture sync to foreground client')
      return
    }

    const database = await openRosetteDB()
    db = database

    // Read mirrored { access_token, expires_at } from RosetteDB auth store
    let accessToken: string | null = null
    if (database.objectStoreNames.contains('auth')) {
      const authRecord = await new Promise<{ access_token?: string; expires_at?: number | null } | undefined>((resolve, reject) => {
        const transaction = database.transaction('auth', 'readonly')
        const store = transaction.objectStore('auth')
        const request = store.get('current')
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      if (authRecord?.access_token) {
        const isExpired = authRecord.expires_at != null && authRecord.expires_at * 1000 <= Date.now()
        if (!isExpired) {
          accessToken = authRecord.access_token
        } else {
          console.warn('[ServiceWorker] Mirrored auth token is expired; skipping background capture sync')
          return
        }
      }
    }

    if (!accessToken) {
      console.warn('[ServiceWorker] No valid auth token mirrored; skipping background capture sync')
      return
    }

    const pendingCaptures = await new Promise<any[]>((resolve, reject) => {
      const transaction = database.transaction('pendingCaptures', 'readonly')
      const store = transaction.objectStore('pendingCaptures')
      const request = store.getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })

    console.log(`[ServiceWorker] Found ${pendingCaptures.length} pending captures.`)

    for (const capture of pendingCaptures) {
      // Blob captures (audio_blob, no transcript) are owned by the
      // 'capture_media' queue op, which transcribes the audio first. Posting
      // them here would create an empty memory and delete the blob before it's
      // ever transcribed — permanent loss of the voice note.
      if (capture.audio_blob || !capture.transcript) continue
      try {
        console.log(`[ServiceWorker] Attempting to sync capture with ID: ${capture.id}`)
        const response = await fetch('/api/memories?capture=true', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            transcript: capture.transcript,
            source_reference: capture.source_reference ?? null,
          })
        })

        // Only delete on a confirmed success — a 4xx/5xx must not drop the capture.
        if (!response.ok) {
          console.error(`[ServiceWorker] Capture ${capture.id} failed: HTTP ${response.status}`)
          continue
        }

        // Remove from pending queue on success
        await new Promise<void>((resolve, reject) => {
          const transaction = database.transaction('pendingCaptures', 'readwrite')
          const store = transaction.objectStore('pendingCaptures')
          const request = store.delete(capture.id)
          request.onsuccess = () => resolve()
          request.onerror = () => reject(request.error)
        })

        console.log(`[ServiceWorker] Successfully synced and removed capture with ID: ${capture.id}`)
      } catch (error) {
        console.error(`[ServiceWorker] Failed to sync capture with ID: ${capture.id}. Error:`, error)
      }
    }
  } catch (err) {
    console.error('[ServiceWorker] Error accessing IndexedDB:', err)
  } finally {
    db?.close()
  }

  console.log('[ServiceWorker] Background sync for captures finished.')
}

// Helper: Open the same RosetteDB that the app uses (Dexie-created)
function openRosetteDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('RosetteDB')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const database = request.result
      database.onversionchange = () => database.close()
      resolve(database)
    }
  })
}
