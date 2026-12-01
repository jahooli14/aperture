import { useEffect, useState, useRef, lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Settings, LogOut, Smartphone, Lock, ChevronRight } from 'lucide-react';
import { useAuthStore } from './stores/useAuthStore';
import { useSettingsStore } from './stores/useSettingsStore';
import { usePhotoStore } from './stores/usePhotoStore';
import { calculateAge, formatAge } from './lib/ageUtils';
import { getTodayLocalDateString } from './lib/dateUtils';
import { AuthForm } from './components/AuthForm';
import { UploadPhoto } from './components/UploadPhoto';
import { PhotoGallery } from './components/PhotoGallery';
import { Onboarding } from './components/Onboarding';
import { PasscodeLock } from './components/PasscodeLock';
import { PrivacySettings } from './components/PrivacySettings';
import { JoinCodePrompt } from './components/JoinCodePrompt';
import { PWAInstallGuide, type BeforeInstallPromptEvent } from './components/PWAInstallGuide';
import { MilestoneBanner } from './components/MilestoneBanner';
import { Toast } from './components/Toast';
import { useToast } from './hooks/useToast';
import { UpdateNotification } from './components/UpdateNotification';
import { QuickAddFAB } from './components/QuickAddFAB';
import { AddPlaceModal } from './components/AddPlaceModal';
import { isSupabaseConfigured } from './lib/supabase';
import { lazyRetry } from './lib/lazyRetry';

// Lazy load heavy components with retry logic for chunk loading failures after deployments
const CalendarView = lazy(lazyRetry(() => import('./components/CalendarView').then(m => ({ default: m.CalendarView }))));
const ComparisonView = lazy(lazyRetry(() => import('./components/ComparisonView').then(m => ({ default: m.ComparisonView }))));
const MilestonesView = lazy(lazyRetry(() => import('./components/MilestonesView').then(m => ({ default: m.MilestonesView }))));
const PlacesView = lazy(lazyRetry(() => import('./components/PlacesView').then(m => ({ default: m.default }))));

// Top-level navigation. Watch = capture + timelapse + recent photos.
// Browse = deeper exploration views with a sub-nav. More = account/app chrome.
type TopTab = 'watch' | 'browse' | 'more';
type BrowseSub = 'calendar' | 'compare' | 'milestones' | 'places';

const PASSCODE_KEY = 'wizard-passcode';

function App() {
  const { user, loading, initialize, signOut } = useAuthStore();
  const { settings, fetchSettings, updateSettings } = useSettingsStore();
  const { fetchPhotos } = usePhotoStore();
  const [topTab, setTopTab] = useState<TopTab>('watch');
  const [browseSub, setBrowseSub] = useState<BrowseSub>('calendar');
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showJoinCodePrompt, setShowJoinCodePrompt] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showPWAGuide, setShowPWAGuide] = useState(false);
  const [showAddPlace, setShowAddPlace] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [passcode, setPasscode] = useState<string | null>(null);
  const [loadingTooLong, setLoadingTooLong] = useState(false);
  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false);
  const [showIosInstallBanner, setShowIosInstallBanner] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [comparePair, setComparePair] = useState<{ photo1Id: string; photo2Id: string } | null>(null);
  const [initialUploadDate, setInitialUploadDate] = useState<string | null>(null);
  const loadingRef = useRef(loading);
  const unlockedThisSession = useRef(false); // Track if user unlocked passcode this session
  const { toast, showToast, hideToast } = useToast();

  // iOS PWA install banner — compute once on mount instead of recomputing the
  // userAgent regex + localStorage read on every render (was inside an IIFE in
  // the JSX, ran 10-20ms each render).
  useEffect(() => {
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const isPWA = window.matchMedia('(display-mode: standalone)').matches ||
                  (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    const dismissed = localStorage.getItem('pwa-install-banner-dismissed');
    setShowIosInstallBanner(isIOS && !isPWA && !dismissed);
  }, []);

  // Capture Android/Desktop PWA install prompt event
  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setDeferredInstallPrompt(null);
      setShowPWAGuide(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  // Auto-refresh photos when returning to the app so partner uploads stay in sync
  useEffect(() => {
    if (!user) return;
    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        void usePhotoStore.getState().refreshIfStale(60_000);
      }
    };
    const handleFocus = () => {
      void usePhotoStore.getState().refreshIfStale(60_000);
    };

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleFocus);
    };
  }, [user]);

  // Show configuration error if Supabase is not configured (but only as a warning, don't block the app)
  useEffect(() => {
    if (!isSupabaseConfigured) {
      console.error('[App] Supabase is not configured correctly. Environment variables may be missing.');
    }
  }, []);

  // Keep ref in sync with loading state
  useEffect(() => {
    loadingRef.current = loading;
  }, [loading]);

  // Check for passcode on mount - but only lock if not already unlocked this session
  useEffect(() => {
    if (user) {
      const savedPasscode = localStorage.getItem(PASSCODE_KEY);
      if (savedPasscode) {
        setPasscode(savedPasscode);
        // Only lock if user hasn't unlocked in this session
        if (!unlockedThisSession.current) {
          setIsLocked(true);
        }
      } else {
        // No passcode set, ensure not locked
        setIsLocked(false);
        setPasscode(null);
      }
    } else {
      // User logged out, reset lock state
      setIsLocked(false);
      setPasscode(null);
      unlockedThisSession.current = false;
    }
  }, [user]);

  // Fetch settings when user is authenticated
  useEffect(() => {
    if (user) {
      console.log('[App] User authenticated, fetching settings...', user.id);
      fetchSettings();
    }
  }, [user, fetchSettings]);

  // Check if user has completed onboarding & join code prompt & fetch photos
  useEffect(() => {
    console.log('[App] Settings effect - user:', !!user, 'settings:', !!settings);
    if (user && settings) {
      console.log('[App] User and settings loaded, settings:', {
        join_code_prompted: settings.join_code_prompted,
        onboarding_completed: settings.onboarding_completed
      });
      // Show Onboarding BEFORE JoinCodePrompt so new parents understand Pupils first
      if (settings.onboarding_completed === false) {
        setShowOnboarding(true);
      } else if (settings.join_code_prompted === false) {
        setShowJoinCodePrompt(true);
      }

      // Fetch photos once on login
      console.log('[App] Fetching photos...');
      fetchPhotos();
    }
  }, [user, settings, fetchPhotos]);

  const handleOnboardingComplete = async () => {
    // Always dismiss the onboarding first so user isn't stuck
    setShowOnboarding(false);

    // Show partner join code prompt next if not yet prompted
    if (settings && settings.join_code_prompted === false) {
      setShowJoinCodePrompt(true);
    }

    // Try to save the setting (but don't block dismissal on failure)
    try {
      await updateSettings({ onboarding_completed: true });
    } catch (error) {
      console.error('Failed to update onboarding:', error);
      // Don't show error toast - user can proceed, they may just see onboarding again next time
    }
  };

  const handleJoinCodeComplete = async () => {
    // Always dismiss the prompt first so user isn't stuck
    setShowJoinCodePrompt(false);

    // Try to save the setting (but don't block dismissal on failure)
    try {
      await updateSettings({ join_code_prompted: true });
    } catch (error) {
      console.error('Failed to update join code prompt:', error);
      // Don't show error toast - user can proceed, they may just see the prompt again next time
    }
  };

  const handlePromptInstall = async () => {
    if (!deferredInstallPrompt) return;
    await deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    setDeferredInstallPrompt(null);
    if (choice.outcome === 'accepted') {
      setShowPWAGuide(false);
      showToast('Pupils installed!', 'success');
    }
  };

  const handleComparePair = (photo1Id: string, photo2Id: string) => {
    setComparePair({ photo1Id, photo2Id });
    setTopTab('browse');
    setBrowseSub('compare');
  };

  const handleUploadForDate = (date: string) => {
    setInitialUploadDate(date);
    setTopTab('watch');
  };

  // Check if online
  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      showToast('Back online!', 'success');
    };
    const handleOffline = () => {
      setIsOffline(true);
      showToast('You are offline. Some features may not work.', 'error');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [showToast]);

  useEffect(() => {
    console.log('[App] Initializing auth - Version 2.0 with loading fix');
    initialize();
  }, [initialize]);

  // Separate effect for safety timeout - only runs once on mount
  useEffect(() => {
    // Safety timeout - if loading takes more than 8 seconds, show recovery option
    const safetyTimer = setTimeout(() => {
      if (loadingRef.current) {
        setLoadingTooLong(true);
      }
    }, 8000);

    // Nuclear option - if still loading after 30 seconds, force clear app cache (preserve auth) and reload
    const nuclearTimer = setTimeout(() => {
      if (loadingRef.current) {
        console.error('[App] Force reloading after 30 seconds of loading');
        try {
          // Clear app-specific localStorage but PRESERVE auth session
          const keysToRemove: string[] = [];
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && !key.startsWith('sb-') && !key.includes('supabase') && !key.includes('auth')) {
              keysToRemove.push(key);
            }
          }
          keysToRemove.forEach(key => localStorage.removeItem(key));
          sessionStorage.clear();
        } catch (e) {
          console.error('[App] Failed to clear storage:', e);
        }
        window.location.reload();
      }
    }, 30000);

    return () => {
      clearTimeout(safetyTimer);
      clearTimeout(nuclearTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Empty deps - only run once on mount

  if (loading) {
    const handleClearCache = () => {
      try {
        // Clear app-specific localStorage but PRESERVE auth session
        // This prevents users from being logged out when clearing cache
        const authKeys: string[] = [];
        const keysToRemove: string[] = [];

        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key) {
            // Preserve Supabase auth keys
            if (key.startsWith('sb-') || key.includes('supabase') || key.includes('auth')) {
              authKeys.push(key);
            } else {
              keysToRemove.push(key);
            }
          }
        }

        // Only remove non-auth keys
        keysToRemove.forEach(key => localStorage.removeItem(key));
        console.log('[App] Cleared cache, preserved auth keys:', authKeys);

        // Clear sessionStorage (doesn't contain auth)
        sessionStorage.clear();

        // Reload the page
        window.location.reload();
      } catch (error) {
        console.error('Failed to clear cache:', error);
        alert('Failed to clear cache. Please try clearing your browser data manually.');
      }
    };

    return (
      <div className="min-h-screen bg-linen-50 flex items-center justify-center p-4">
        <div className="text-center max-w-md">
          <div className="inline-block animate-spin rounded-full h-11 w-11 border-[3px] border-primary-600 border-t-transparent mb-4"></div>
          <p className="text-ink-500 text-sm mb-4">
            {isOffline ? 'Offline — loading from cache…' : 'Loading…'}
          </p>

          {loadingTooLong && (
            <div className="mt-6 p-5 bg-gold-50 border border-gold-200 rounded-2xl shadow-soft">
              <p className="text-sm text-ink-700 mb-3.5 leading-relaxed">
                {isOffline
                  ? "You're offline. If this screen sticks around, your cached session may have expired — clear cache to sign in fresh."
                  : 'Loading is taking longer than usual. This might be due to a network issue or cached data.'}
              </p>
              <button
                onClick={handleClearCache}
                className="bg-primary-600 text-white px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-primary-700 shadow-warm transition-colors"
              >
                Clear Cache & Reload
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-linen-50 flex items-center justify-center p-4">
        <AuthForm />
      </div>
    );
  }

  // Show passcode lock
  if (isLocked && passcode) {
    return (
      <PasscodeLock
        expectedPasscode={passcode}
        onUnlock={() => {
          setIsLocked(false);
          unlockedThisSession.current = true; // Mark as unlocked for this session
        }}
      />
    );
  }

  // Show onboarding for first-time users BEFORE partner join code prompt
  if (showOnboarding) {
    return <Onboarding onComplete={handleOnboardingComplete} />;
  }

  // Show join code prompt for new users
  if (showJoinCodePrompt) {
    return <JoinCodePrompt onComplete={handleJoinCodeComplete} />;
  }

  const topTabs: { id: TopTab; label: string; emoji: string }[] = [
    { id: 'watch', label: 'Watch', emoji: '🎬' },
    { id: 'browse', label: 'Browse', emoji: '🗂️' },
    { id: 'more', label: 'More', emoji: '⋯' },
  ];

  const browseTabs: { id: BrowseSub; label: string; emoji: string }[] = [
    { id: 'calendar', label: 'Calendar', emoji: '📅' },
    { id: 'compare', label: 'Compare', emoji: '↔️' },
    { id: 'milestones', label: 'Milestones', emoji: '🌱' },
    { id: 'places', label: 'Places', emoji: '📍' },
  ];

  const babyAgePill = settings?.baby_birthdate
    ? formatAge(calculateAge(settings.baby_birthdate, getTodayLocalDateString()))
    : null;

  return (
    <div className="min-h-screen bg-linen-50">
      {/* Frosted Editorial Top Header */}
      <header className="bg-linen-50/85 backdrop-blur-xl border-b border-linen-200/70 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center justify-between sm:justify-start gap-3">
              <div className="flex items-center gap-2.5">
                {/* Warm terracotta & gold iris mark */}
                <span
                  aria-hidden="true"
                  className="relative inline-flex items-center justify-center w-8 h-8 rounded-full bg-gradient-to-br from-primary-500 via-primary-600 to-gold-500 shadow-soft"
                >
                  <span className="w-3.5 h-3.5 rounded-full bg-linen-50 flex items-center justify-center">
                    <span className="w-1.5 h-1.5 rounded-full bg-ink-900" />
                  </span>
                </span>
                <h1 className="font-serif text-xl sm:text-2xl font-semibold text-ink-900 tracking-tight">
                  Pupils
                </h1>
              </div>

              {babyAgePill && (
                <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-linen-100/90 border border-linen-200/80 text-xs font-medium text-ink-500 tabular-nums">
                  {settings?.baby_name?.trim() ? `${settings.baby_name.trim()} · ` : ''}
                  {babyAgePill}
                </span>
              )}
            </div>

            {/* Segmented Pill Navigation */}
            <div
              role="tablist"
              aria-label="Main navigation"
              className="grid grid-cols-3 sm:inline-flex rounded-2xl bg-linen-100/90 p-1 border border-linen-200/70 gap-1"
            >
              {topTabs.map((tab) => (
                <motion.button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={topTab === tab.id}
                  onClick={() => setTopTab(tab.id)}
                  whileTap={{ scale: 0.98 }}
                  transition={{ type: 'spring', stiffness: 450, damping: 24 }}
                  className={`
                    px-4 py-2 rounded-xl text-sm font-semibold transition-all min-h-[40px] touch-manipulation whitespace-nowrap flex items-center justify-center gap-1.5
                    ${topTab === tab.id
                      ? 'bg-white text-ink-900 shadow-soft'
                      : 'text-ink-500 hover:text-ink-900'
                    }
                  `}
                >
                  <span className="text-sm leading-none">{tab.emoji}</span>
                  <span>{tab.label}</span>
                </motion.button>
              ))}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {/* Milestone Banner — only on Watch (where the photo-a-day flow lives) */}
        {topTab === 'watch' && <MilestoneBanner />}

        {/* Browse sub-nav */}
        {topTab === 'browse' && (
          <div className="flex justify-center mb-6 sm:mb-8">
            <div
              role="tablist"
              aria-label="Browse sections"
              className="inline-flex items-center overflow-x-auto no-scrollbar max-w-full bg-white/80 backdrop-blur-md border border-linen-200/70 rounded-2xl p-1.5 shadow-soft gap-1"
            >
              {browseTabs.map((tab) => (
                <motion.button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={browseSub === tab.id}
                  onClick={() => setBrowseSub(tab.id)}
                  whileTap={{ scale: 0.98 }}
                  transition={{ type: 'spring', stiffness: 450, damping: 24 }}
                  className={`
                    px-3.5 sm:px-4 py-2 rounded-xl text-sm font-medium transition-all min-h-[40px] touch-manipulation whitespace-nowrap flex items-center justify-center gap-1.5
                    ${browseSub === tab.id
                      ? 'bg-primary-600 text-white shadow-soft'
                      : 'text-ink-500 hover:text-ink-900 hover:bg-linen-50'
                    }
                  `}
                >
                  <span className="text-sm leading-none">{tab.emoji}</span>
                  <span>{tab.label}</span>
                </motion.button>
              ))}
            </div>
          </div>
        )}

        <AnimatePresence mode="wait">
          <motion.div
            key={`${topTab}:${topTab === 'browse' ? browseSub : ''}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            // Snappier tab swap: was 200ms with a 20px slide, which felt laggy
            // on every nav. 110ms + a 6px lift reads as "instant with polish".
            transition={{ duration: 0.11, ease: 'easeOut' }}
            className="space-y-8"
          >
            {topTab === 'watch' && (
              <>
                <UploadPhoto
                  showToast={showToast}
                  initialDate={initialUploadDate}
                  onInitialDateConsumed={() => setInitialUploadDate(null)}
                />
                <Suspense fallback={
                  <div className="text-center py-12">
                    <div className="inline-block animate-spin rounded-full h-8 w-8 border-[3px] border-primary-600 border-t-transparent"></div>
                    <p className="mt-4 text-sm text-ink-500">Loading…</p>
                  </div>
                }>
                  <PhotoGallery
                    showToast={showToast}
                    onComparePair={handleComparePair}
                  />
                </Suspense>
              </>
            )}

            {topTab === 'browse' && (
              <Suspense fallback={
                <div className="text-center py-12">
                  <div className="inline-block animate-spin rounded-full h-8 w-8 border-[3px] border-primary-600 border-t-transparent"></div>
                  <p className="mt-4 text-sm text-ink-500">Loading…</p>
                </div>
              }>
                {browseSub === 'calendar' && (
                  <CalendarView
                    onUploadClick={() => setTopTab('watch')}
                    onUploadForDate={handleUploadForDate}
                  />
                )}
                {browseSub === 'compare' && (
                  <ComparisonView
                    initialPhoto1Id={comparePair?.photo1Id}
                    initialPhoto2Id={comparePair?.photo2Id}
                  />
                )}
                {browseSub === 'milestones' && <MilestonesView />}
                {browseSub === 'places' && <PlacesView />}
              </Suspense>
            )}

            {topTab === 'more' && (
              <div className="max-w-lg mx-auto space-y-4">
                <div className="px-1">
                  <h2 className="font-serif text-2xl font-semibold text-ink-900">
                    Keepsake Settings
                  </h2>
                  <p className="text-sm text-ink-500 mt-0.5">
                    Manage your private album, app preferences, and account.
                  </p>
                </div>

                <div className="bg-white rounded-2xl border border-linen-200/80 shadow-soft divide-y divide-linen-200/60 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowSettings(true)}
                    className="w-full flex items-center gap-4 px-5 py-4 text-left hover:bg-linen-50/70 active:bg-linen-100/70 transition-colors min-h-[64px]"
                  >
                    <div className="w-10 h-10 rounded-xl bg-linen-100 border border-linen-200/70 flex items-center justify-center shrink-0">
                      <Settings className="w-5 h-5 text-ink-700" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-ink-900 text-sm">Privacy &amp; Settings</p>
                      <p className="text-xs text-ink-500 mt-0.5">Passcode, sharing, baby details</p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-ink-400 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowPWAGuide(true)}
                    className="w-full flex items-center gap-4 px-5 py-4 text-left hover:bg-linen-50/70 active:bg-linen-100/70 transition-colors min-h-[64px]"
                  >
                    <div className="w-10 h-10 rounded-xl bg-primary-50 border border-primary-100 flex items-center justify-center shrink-0">
                      <Smartphone className="w-5 h-5 text-primary-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-ink-900 text-sm">Install as app</p>
                      <p className="text-xs text-ink-500 mt-0.5">Add Pupils to your home screen</p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-ink-400 shrink-0" />
                  </button>

                  {passcode && (
                    <div className="flex items-center gap-4 px-5 py-4 min-h-[64px]">
                      <div className="w-10 h-10 rounded-xl bg-sage-50 border border-sage-200/70 flex items-center justify-center shrink-0">
                        <Lock className="w-5 h-5 text-sage-600" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-ink-900 text-sm">Passcode active</p>
                        <p className="text-xs text-ink-500 mt-0.5">Change in Privacy &amp; Settings</p>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={signOut}
                    className="w-full flex items-center gap-4 px-5 py-4 text-left hover:bg-rose-50/70 active:bg-rose-100/70 transition-colors min-h-[64px] text-rose-700"
                  >
                    <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200/70 flex items-center justify-center shrink-0">
                      <LogOut className="w-5 h-5 text-rose-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-sm">Sign out</p>
                      <p className="text-xs text-rose-600/80 mt-0.5 truncate">{user.email}</p>
                    </div>
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Install PWA Banner for iOS Safari users */}
      {showIosInstallBanner && (
        <div className="fixed bottom-0 left-0 right-0 bg-ink-900/95 backdrop-blur-xl text-linen-50 border-t border-linen-200/15 px-4 pt-3.5 pb-safe shadow-elevated z-40">
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-serif font-semibold text-linen-50">
                Install Pupils on your home screen
              </p>
              <p className="text-xs text-linen-300 mt-0.5">
                Get the full keepsake app experience
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => {
                  localStorage.setItem('pwa-install-banner-dismissed', 'true');
                  setShowIosInstallBanner(false);
                }}
                className="text-xs font-medium text-linen-300 hover:text-linen-50 px-2.5 py-2 transition-colors"
              >
                Later
              </button>
              <button
                onClick={() => setShowPWAGuide(true)}
                className="bg-primary-500 hover:bg-primary-600 text-white px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold shadow-warm transition-colors"
              >
                Show me how
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="border-t border-linen-200/70 mt-16 mb-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 text-center">
          <p className="font-serif italic text-sm text-ink-400">
            Capturing precious moments, one day at a time
          </p>
        </div>
      </footer>

      {/* Privacy Settings Modal */}
      {showSettings && (
        <PrivacySettings onClose={() => setShowSettings(false)} />
      )}

      {/* PWA Install Guide */}
      {showPWAGuide && (
        <PWAInstallGuide
          onDismiss={() => setShowPWAGuide(false)}
          deferredPrompt={deferredInstallPrompt}
          onPromptInstall={handlePromptInstall}
        />
      )}

      {/* Toast Notifications */}
      <Toast
        message={toast.message}
        type={toast.type}
        isVisible={toast.isVisible}
        onClose={hideToast}
        actionLabel={toast.actionLabel}
        onAction={toast.onAction}
      />

      {/* PWA Update Notification */}
      <UpdateNotification />

      {/* Quick Add FAB — hidden on Watch tab where UploadPhoto is already front & center */}
      {topTab !== 'watch' && (
        <QuickAddFAB
          onAddPhoto={() => setTopTab('watch')}
          onAddPlace={() => setShowAddPlace(true)}
          onAddMilestone={() => { setTopTab('browse'); setBrowseSub('milestones'); }}
          bottomOffsetClass={showIosInstallBanner ? 'bottom-24' : 'bottom-6'}
        />
      )}

      {/* Add Place Modal */}
      <AddPlaceModal
        isOpen={showAddPlace}
        onClose={() => setShowAddPlace(false)}
        onSuccess={() => {
          setShowAddPlace(false);
          showToast('Place added successfully!', 'success');
        }}
      />
    </div>
  );
}

export default App;
