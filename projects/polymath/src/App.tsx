import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useEffect, lazy, Suspense } from 'react'
import { MotionConfig } from 'framer-motion'
import { ToastProvider } from './components/ui/toast'
import { OfflineIndicator } from './components/OfflineIndicator'
import { ErrorBoundary } from './components/ErrorBoundary'
import { FloatingNav } from './components/FloatingNav'
import { GlobalPodcastPlayer } from './components/podcast/GlobalPodcastPlayer'
import { AppHeader } from './components/nav/AppHeader'
import { isCaptureLaunch, requestCapture } from './lib/launchCapture'
import { PWAInstallBanner } from './components/PWAInstallBanner'
import { AuthProvider, useAuthContext } from './contexts/AuthContext'
import { ScrollToTop } from './components/ScrollToTop'
import { RouteTitle } from './components/RouteTitle'
import { AnimatedPage } from './components/AnimatedPage'
import { Loader2 } from 'lucide-react'
import { isNative } from './lib/platform'
import { supabase } from './lib/supabase'
import { useTheme } from './hooks/useTheme'
import { useScrollPerformance } from './hooks/useScrollPerformance'
import { setupAutoSync } from './lib/syncManager'
import { dataSynchronizer } from './lib/sync/DataSynchronizer'
import { useOfflineStore } from './stores/useOfflineStore'
import { isOnline as checkIsOnline, onNetworkChange } from './lib/network'
import './App.css'
import './styles/theme.css'
import './styles/design-tokens.css'
import { lazyRetry } from './lib/lazyRetry'

// Lazy load app-level overlays. These are conditional surfaces (post-action
// banners, the focus overlay, the context sidebar) that aren't
// needed for first paint — keeping them out of the main chunk speeds up startup.
const ExtractionSummary = lazy(lazyRetry(() => import('./components/memories/ExtractionSummary').then(m => ({ default: m.ExtractionSummary }))))

// Lazy load pages with retry logic for chunk loading failures after deployments
const HomePage = lazy(lazyRetry(() => import('./pages/HomePage').then(m => ({ default: m.HomePage }))))
const MemoriesPage = lazy(lazyRetry(() => import('./pages/MemoriesPage').then(m => ({ default: m.MemoriesPage }))))
const ReadingPage = lazy(lazyRetry(() => import('./pages/ReadingPage').then(m => ({ default: m.ReadingPage }))))
const ReaderPage = lazy(lazyRetry(() => import('./pages/ReaderPage').then(m => ({ default: m.ReaderPage }))))
const ProjectsPage = lazy(lazyRetry(() => import('./pages/ProjectsPage').then(m => ({ default: m.ProjectsPage }))))
const ProjectDetailPage = lazy(lazyRetry(() => import('./pages/ProjectDetailPage')))
const OnboardingPage = lazy(lazyRetry(() => import('./pages/OnboardingPage').then(m => ({ default: m.OnboardingPage }))))
const SettingsPage = lazy(lazyRetry(() => import('./pages/SettingsPage').then(m => ({ default: m.SettingsPage }))))
const WhatItKnowsPage = lazy(lazyRetry(() => import('./pages/WhatItKnowsPage').then(m => ({ default: m.WhatItKnowsPage }))))
const SearchPage = lazy(lazyRetry(() => import('./pages/SearchPage').then(m => ({ default: m.SearchPage }))))
const ListsPage = lazy(lazyRetry(() => import('./pages/ListsPage')))
const ListDetailPage = lazy(lazyRetry(() => import('./pages/ListDetailPage')))
const FavouritesPage = lazy(lazyRetry(() => import('./pages/FavouritesPage')))
const PodcastPage = lazy(lazyRetry(() => import('./pages/PodcastPage').then(m => ({ default: m.PodcastPage }))))
const LoginPage = lazy(lazyRetry(() => import('./pages/LoginPage').then(m => ({ default: m.LoginPage }))))
const ListenEpisodePage = lazy(lazyRetry(() => import('./pages/ListenEpisodePage').then(m => ({ default: m.ListenEpisodePage }))))
const SharedPiecePage = lazy(lazyRetry(() => import('./pages/SharedPiecePage').then(m => ({ default: m.SharedPiecePage }))))
const ThinkPage = lazy(lazyRetry(() => import('./pages/ThinkPage').then(m => ({ default: m.ThinkPage }))))

// Loading fallback component with skeleton

function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: 'var(--brand-bg)' }}>
      <div className="w-full max-w-7xl px-4">
        <div className="shimmer h-12 w-64 mx-auto rounded-lg mb-8"></div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="glass-card p-6 space-y-4">
              <div className="shimmer h-6 w-3/4 rounded-xl"></div>
              <div className="shimmer h-4 w-full rounded-xl"></div>
              <div className="shimmer h-4 w-5/6 rounded-xl"></div>
              <div className="flex gap-2">
                <div className="shimmer h-6 w-16 rounded-full"></div>
                <div className="shimmer h-6 w-20 rounded-full"></div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// Share Target Fallback - Handles cases where SW doesn't catch the share request
function ShareTargetFallback() {
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    console.log('[ShareTargetFallback] Activated with search:', location.search)

    // Extract params
    const params = new URLSearchParams(location.search)
    const text = params.get('text')
    const url = params.get('url')
    const title = params.get('title')

    // Determine URL (Android puts it in text sometimes)
    let sharedUrl = url

    // If text looks like a URL and url param is missing/empty, use text
    if (!sharedUrl && text && (text.startsWith('http://') || text.startsWith('https://'))) {
      sharedUrl = text
    }

    if (sharedUrl) {
      console.log('[ShareTargetFallback] Redirecting to reading with URL:', sharedUrl)
      // Redirect to reading page with params
      const redirectParams = new URLSearchParams()
      redirectParams.set('url', sharedUrl)
      // Also set 'text' because ReadingPage might look for it
      redirectParams.set('text', sharedUrl)
      if (title) redirectParams.set('title', title)

      navigate(`/reading?${redirectParams.toString()}`, { replace: true })
    } else {
      console.warn('[ShareTargetFallback] No URL found, redirecting to root')
      // No URL found, go to reading page anyway
      navigate('/reading', { replace: true })
    }
  }, [navigate, location])

  return (
    <div className="flex items-center justify-center min-h-screen bg-brand-bg">
      <div className="text-center">
        <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4 text-[var(--brand-primary)]" />
        <p className="text-[var(--brand-text-secondary)] font-medium">Saving article...</p>
      </div>
    </div>
  )
}

// Share target handling is now done via shareHandler.ts (runs before React)
// which captures params in sessionStorage for ReadingPage to consume

// Track route changes for context-aware sync
function RouteTracker() {
  const location = useLocation()
  useEffect(() => {
    dataSynchronizer.setCurrentRoute(location.pathname)
  }, [location.pathname])
  return null
}

// Warm the chunks for the main nav destinations once the browser is idle, so
// tapping a tab navigates instantly instead of waiting on a fresh download.
function useIdleRoutePrefetch() {
  useEffect(() => {
    const prefetch = () => {
      void import('./pages/MemoriesPage')
      void import('./pages/ProjectsPage')
      void import('./pages/ListsPage')
      void import('./pages/ReadingPage')
      void import('./pages/PodcastPage')
    }
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(prefetch, { timeout: 4000 })
      return () => w.cancelIdleCallback?.(id)
    }
    const t = setTimeout(prefetch, 3000)
    return () => clearTimeout(t)
  }, [])
}

function ReadingRoute() {
  const { search } = useLocation()
  const params = new URLSearchParams(search)
  // Keep ReadingPage for Android PWA share-target intake (?url/?text/?title)
  if (params.has('url') || params.has('text') || params.has('title')) {
    return <AnimatedPage page="reading"><ReadingPage /></AnimatedPage>
  }
  return <Navigate to="/lists?tab=reading" replace />
}

// Navigation component removed - replaced with FloatingNav

function AuthenticatedSync() {
  const { isAuthenticated } = useAuthContext()
  useEffect(() => {
    const { setOnlineStatus, setSyncResult, updateQueueSize } = useOfflineStore.getState()

    let initialSyncTimer: ReturnType<typeof setTimeout> | undefined
    let reconnectSyncTimer: ReturnType<typeof setTimeout> | null = null

    checkIsOnline().then((online) => {
      setOnlineStatus(online)
      if (online && isAuthenticated) {
        initialSyncTimer = setTimeout(() => {
          console.log('[App] Triggering initial background sync...')
          dataSynchronizer.sync().catch(err => {
            console.warn('[App] Initial sync failed, app will use cached data:', err)
          })
        }, 5000)
      }
    })
    updateQueueSize()

    if (isAuthenticated) {
      dataSynchronizer.startPeriodicSync()
    } else {
      dataSynchronizer.stopPeriodicSync()
    }

    const unsubscribeNetwork = onNetworkChange((online) => {
      if (online) {
        console.log('[App] Connection restored')
        setOnlineStatus(true)
        if (!isAuthenticated) return
        if (reconnectSyncTimer) clearTimeout(reconnectSyncTimer)
        reconnectSyncTimer = setTimeout(() => {
          reconnectSyncTimer = null
          dataSynchronizer.sync().catch(err => {
            console.warn('[App] Sync after reconnection failed:', err)
          })
        }, 3000)
      } else {
        console.log('[App] Connection lost')
        if (reconnectSyncTimer) { clearTimeout(reconnectSyncTimer); reconnectSyncTimer = null }
        setOnlineStatus(false)
      }
    })

    if (isAuthenticated) {
      setupAutoSync((result) => {
        console.log('[App] Sync complete:', result)
        setSyncResult(result)
        updateQueueSize()
      })
    }

    const handleMemoriesSynced = () => {
      console.log('[App] Memories synced event received, refreshing store...')
      import('./stores/useMemoryStore').then(({ useMemoryStore }) => {
        useMemoryStore.getState().fetchMemories(true)
      })
    }
    window.addEventListener('memories-synced', handleMemoriesSynced)

    return () => {
      if (initialSyncTimer) clearTimeout(initialSyncTimer)
      if (reconnectSyncTimer) clearTimeout(reconnectSyncTimer)
      unsubscribeNetwork()
      window.removeEventListener('memories-synced', handleMemoriesSynced)
      dataSynchronizer.stopPeriodicSync()
    }
  }, [isAuthenticated])

  return null
}

function AppShell() {
  const location = useLocation()
  const isPublicShare =
    location.pathname.startsWith('/listen/') || location.pathname.startsWith('/piece/')

  if (isPublicShare) {
    return (
      <div className="min-h-[100dvh] flex flex-col overflow-x-clip">
        <main className="flex-1">
          <ErrorBoundary>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/listen/:token" element={<ListenEpisodePage />} />
                <Route path="/piece/:token" element={<SharedPiecePage />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    )
  }

  return (
    <>
      <ScrollToTop />
      <RouteTitle />
      <RouteTracker />

      {/* Floating Navigation - Placed high in DOM for robust fixed positioning */}
      <ErrorBoundary fallback={null}>
        <FloatingNav />
      </ErrorBoundary>

      {/* Persistent global podcast audio element & floating mini-player */}
      <ErrorBoundary fallback={null}>
        <GlobalPodcastPlayer />
      </ErrorBoundary>

      {/* Extraction Summary - Shows AI processing results after memory creation */}
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <ExtractionSummary />
        </Suspense>
      </ErrorBoundary>

      <div className="min-h-[100dvh] flex flex-col overflow-x-clip">
        {/* In the page flow (sticky), so it pushes content down instead of covering headers */}
        <OfflineIndicator />
        <PWAInstallBanner />
        <AppHeader />

        <main className="flex-1 pb-floating-nav">
          <ErrorBoundary>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/" element={<AnimatedPage page="home"><HomePage /></AnimatedPage>} />
                <Route path="/onboarding" element={<OnboardingPage />} />
                <Route path="/memories" element={<AnimatedPage page="thoughts"><MemoriesPage /></AnimatedPage>} />
                <Route path="/reading" element={<ReadingRoute />} />
                <Route path="/reading/:id" element={<AnimatedPage page="reading"><ReaderPage /></AnimatedPage>} />
                {/* /suggestions route removed — content folded into home page carousel */}
                <Route path="/projects" element={<AnimatedPage page="projects"><ProjectsPage /></AnimatedPage>} />
                <Route path="/projects/:id" element={<AnimatedPage page="projects"><ProjectDetailPage /></AnimatedPage>} />
                <Route path="/settings" element={<AnimatedPage page="settings"><SettingsPage /></AnimatedPage>} />
                <Route path="/made" element={<Navigate to="/memories?tab=made" replace />} />
                <Route path="/you" element={<AnimatedPage page="settings"><WhatItKnowsPage /></AnimatedPage>} />
                <Route path="/search" element={<AnimatedPage page="search"><SearchPage /></AnimatedPage>} />
                <Route path="/lists" element={<AnimatedPage page="lists"><ListsPage /></AnimatedPage>} />
                <Route path="/lists/:id" element={<AnimatedPage page="lists"><ListDetailPage /></AnimatedPage>} />
                <Route path="/favourites" element={<AnimatedPage page="lists"><FavouritesPage /></AnimatedPage>} />
                <Route path="/podcast" element={<AnimatedPage page="home"><PodcastPage /></AnimatedPage>} />
                <Route path="/think" element={<AnimatedPage page="home"><ThinkPage /></AnimatedPage>} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/share-target" element={<ShareTargetFallback />} />
                <Route path="/listen/:token" element={<ListenEpisodePage />} />
                <Route path="/piece/:token" element={<SharedPiecePage />} />
                {/* Old bookmarks (/timeline, /replay, /fixes, /session, /projects/drawer) */}
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </>
  )
}

export default function App() {
  // Apply theme on mount and when preferences change
  useTheme()

  // Drop backdrop-filter blur on glass cards while the page is actively
  // scrolling — see the hook for why. This is what makes scroll smooth on
  // card-heavy pages (notes, projects); see theme.css for the CSS side.
  useScrollPerformance()

  // Warm nav-destination chunks during idle for instant tab switches
  useIdleRoutePrefetch()

  // Configure status bar for native platforms
  useEffect(() => {
    if (!isNative()) return

    // Draw the app behind the status bar (edge-to-edge), with a transparent
    // bar so the dark gradient shows through and only the system icons sit on
    // top — no solid black band. Style.Dark = light icons for our dark theme.
    import('@capacitor/status-bar').then(({ StatusBar, Style }) => {
      StatusBar.setOverlaysWebView({ overlay: true }).catch(console.error)
      StatusBar.setStyle({ style: Style.Dark }).catch(console.error)
      StatusBar.setBackgroundColor({ color: '#00000000' }).catch(console.error)
    }).catch(console.error)
  }, [])

  // Setup deep linking for Supabase OAuth on native platforms
  useEffect(() => {
    if (!isNative()) return

    let listenerHandle: any
    let cancelled = false

    // Handle deep links for OAuth callbacks
    const setupListener = async () => {
      const { App: CapacitorApp } = await import('@capacitor/app')
      if (cancelled) return

      // Opened from the app shortcut or home-screen widget: start recording.
      // A cold start delivers the URL as the launch URL, not as an event.
      const launch = await CapacitorApp.getLaunchUrl().catch(() => undefined)
      if (launch?.url && isCaptureLaunch(launch.url)) requestCapture()
      if (cancelled) return

      listenerHandle = await CapacitorApp.addListener('appUrlOpen', async (event) => {
        if (isCaptureLaunch(event.url)) {
          requestCapture()
          return
        }
        try {
          const url = new URL(event.url)

          // Check if this is a Supabase auth callback
          if (url.pathname.includes('/auth/callback') || url.hash.includes('access_token')) {
            console.log('Handling auth callback:', url.toString())

            // Extract tokens from URL hash (Supabase uses hash-based auth)
            const hashParams = new URLSearchParams(url.hash.substring(1))
            const access_token = hashParams.get('access_token')
            const refresh_token = hashParams.get('refresh_token')

            if (access_token && refresh_token) {
              await supabase.auth.setSession({
                access_token,
                refresh_token
              })
              console.log(' Auth session set successfully')
            }
          }
        } catch (error) {
          console.error('Error handling deep link:', error)
        }
      })
      if (cancelled && listenerHandle) {
        listenerHandle.remove()
      }
    }

    setupListener()

    return () => {
      cancelled = true
      if (listenerHandle) {
        listenerHandle.remove()
      }
    }
  }, [])

  return (
    // Motion library animations follow the phone's reduced-motion setting too.
    <MotionConfig reducedMotion="user">
    <AuthProvider>
      <AuthenticatedSync />
      <ToastProvider>
          <Router future={{
            v7_startTransition: true,
            v7_relativeSplatPath: true,
          }}>
            <AppShell />
          </Router>
        </ToastProvider>
    </AuthProvider>
    </MotionConfig>
  )
}
// Force redeploy Wed 29 Oct 2025 13:24:27 GMT
