import ReactDOM from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from './lib/queryClient'
import { setupAuthFetch } from './lib/authFetch'
import App from './App'

// Patch global fetch to auto-attach auth tokens to /api/ requests
setupAuthFetch()

// Import Inter font (Latin subset only — the app is English, so shipping the
// cyrillic/greek/vietnamese subsets just bloats the PWA precache and CSS).
import '@fontsource/inter/latin-400.css' // Regular
import '@fontsource/inter/latin-500.css' // Medium
import '@fontsource/inter/latin-600.css' // Semibold
import '@fontsource/inter/latin-700.css' // Bold

// Import Playfair Display serif font (for typography contrast)
import '@fontsource/playfair-display/latin-400.css'
import '@fontsource/playfair-display/latin-400-italic.css'
import '@fontsource/playfair-display/latin-600.css'
import '@fontsource/playfair-display/latin-700.css'

// Literata — the READING face, used for article body text in the reader.
// Playfair is a display serif: gorgeous at 44px on a headline, and the
// wrong tool for 3000 words on a dark screen, where its hairline strokes
// thin out to nothing. Literata was drawn for e-readers — even weight,
// low stroke contrast, tall x-height — so it holds up at body size.
import '@fontsource/literata/latin-400.css'
import '@fontsource/literata/latin-400-italic.css'
import '@fontsource/literata/latin-600.css'
import '@fontsource/literata/latin-700.css'

import './styles/premium-dark.css'
import './styles/ripple.css'
import './styles/ink-pastel.css'

// Register service worker for PWA support
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then((registration) => {
        console.log('[Main] Service Worker registered:', registration.scope)

        // Check for updates every hour
        setInterval(() => {
          registration.update()
        }, 60 * 60 * 1000)
      })
      .catch((error) => {
        console.error('[Main] Service Worker registration failed:', error)
      })
  })

  // Listen for messages from service worker (share-target handling)
  navigator.serviceWorker.addEventListener('message', (evt) => {
    console.log('[Main] Service Worker message received:', evt.data)
    const d = evt.data
    if (d && d.type === 'web-share-target' && d.shared) {
      console.log('[Main] Processing shared content from SW message:', d.shared)
      handleSharedUrl(d.shared)
    }
  })
}

// BroadcastChannel fallback for share-target (optional, supports older browsers)
try {
  const bc = new BroadcastChannel('pwa-share-channel')
  bc.onmessage = (e) => {
    console.log('[Main] BroadcastChannel message received:', e.data)
    if (e.data?.type === 'web-share-target') {
      console.log('[Main] Processing shared content from BroadcastChannel:', e.data.shared)
      handleSharedUrl(e.data.shared)
    }
  }
} catch (e) {
  console.log('[Main] BroadcastChannel not available')
}

// Handle shared URLs (from postMessage or query params)
function handleSharedUrl(sharedUrl: string) {
  if (!sharedUrl) return

  const currentPath = window.location.pathname

  // If already on reading page or article list, dispatch event for in-page handling
  if (currentPath === '/reading' || currentPath.startsWith('/lists/')) {
    window.dispatchEvent(new CustomEvent('pwa-share', { detail: { shared: sharedUrl } }))
  } else {
    // Navigate to reading page which will process the share and redirect to article list
    window.location.href = `/reading?shared=${encodeURIComponent(sharedUrl)}`
  }
}

// Global error handlers for debugging mobile crashes
window.addEventListener('error', (event) => {
  console.error('[GLOBAL ERROR]', {
    message: event.message,
    filename: event.filename,
    lineno: event.lineno,
    colno: event.colno,
    error: event.error,
    stack: event.error?.stack
  })

  // Store error in localStorage for mobile debugging
  try {
    const errors = JSON.parse(localStorage.getItem('app_errors') || '[]')
    errors.push({
      timestamp: new Date().toISOString(),
      type: 'error',
      message: event.message,
      filename: event.filename,
      lineno: event.lineno,
      colno: event.colno,
      stack: event.error?.stack
    })
    // Keep last 10 errors
    localStorage.setItem('app_errors', JSON.stringify(errors.slice(-10)))
  } catch (e) {
    console.error('[Main] Failed to store error:', e)
  }
})

window.addEventListener('unhandledrejection', (event) => {
  console.error('[UNHANDLED PROMISE REJECTION]', {
    reason: event.reason,
    promise: event.promise
  })

  // Store rejection in localStorage for mobile debugging
  try {
    const errors = JSON.parse(localStorage.getItem('app_errors') || '[]')
    errors.push({
      timestamp: new Date().toISOString(),
      type: 'unhandledrejection',
      reason: event.reason?.toString(),
      stack: event.reason?.stack
    })
    // Keep last 10 errors
    localStorage.setItem('app_errors', JSON.stringify(errors.slice(-10)))
  } catch (e) {
    console.error('[Main] Failed to store rejection:', e)
  }
})

console.log('[Main] Global error handlers installed')

// Emergency fallback - show something if React fails to render
try {
  console.log('[Main] Starting React render...')
  // Tell the index.html cold-start watchdog the app code loaded and is booting,
  // so it won't swap in the "trouble loading" retry screen.
  ;(window as unknown as { __APP_BOOTED?: boolean }).__APP_BOOTED = true
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  )
  console.log('[Main] React render initiated successfully')
} catch (error) {
  console.error('[Main] FATAL: Failed to render React app:', error)
  // Show emergency fallback UI
  const root = document.getElementById('root')
  if (root) {
    root.innerHTML = `
      <div style="min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #0a0a0a; color: #fff; font-family: system-ui, sans-serif; padding: 20px;">
        <div style="max-width: 600px; text-align: center;">
          <h1 style="color: rgb(var(--color-error-rgb)); margin-bottom: 20px;">App Failed to Load</h1>
          <p style="color: #9ca3af; margin-bottom: 20px;">The app encountered a fatal error during initialization.</p>
          <pre style="background: #1a1a1a; padding: 20px; borderRadius: 8px; text-align: left; overflow-x: auto; font-size: 12px;">${error instanceof Error ? error.stack : String(error)}</pre>
          <button onclick="localStorage.clear(); window.location.reload();" style="margin-top: 20px; padding: 12px 24px; background: rgb(var(--brand-primary-rgb)); color: white; borderRadius: 8px; cursor: pointer;">Clear Cache & Reload</button>
        </div>
      </div>
    `
  }
}
