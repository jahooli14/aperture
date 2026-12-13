/**
 * Universal Action FAB
 *
 * TAP         Create menu (thought / project / list item)
 * DOUBLE-TAP  Voice capture modal (auto-starts recording) — no need to hold
 * HOLD        Push-to-talk voice capture; release to stop
 * HOLD   Slide-up option strip appears above FAB:
 *            Slide up slightly   Thought
 *            Slide up more       Project
 *            Slide up furthest   Article
 *         Release over an option to open it.
 *         Release back on the FAB (no slide)  dismisses, no action.
 */

import { useState, useRef, useCallback, useEffect, lazy, Suspense } from 'react'
import { createPortal } from 'react-dom'
import { X, Mic, Plus, Sun, LayoutPanelTop, FileText, Heart, Camera } from 'lucide-react'
import { VoiceInput } from './VoiceInput'
import { cn } from '../lib/utils'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { haptic } from '../utils/haptics'
import { CreateMenuModal } from './CreateMenuModal'
import { AnimatePresence, motion } from 'framer-motion'
import { useLocation, useNavigate } from 'react-router-dom'
import { useProjectStore } from '../stores/useProjectStore'
import { headerFor } from '../lib/navPlaces'
import { useNoteFinds } from '../hooks/useNoteFinds'
import { noteToOpen } from '../lib/noteFinds'

interface VoiceFABProps {
  onTranscript: (text: string, imageFile?: File) => void
  maxDuration?: number
  enablePressAndHold?: boolean
  hidden?: boolean
  onTap?: () => boolean | void
}

// The four create sheets are heavy (the thought sheet pulls in the whole
// rich-text editor) and used to be in the main bundle, mounted from the first
// frame. They load on their own, are warmed when the app is idle, and mount
// the first time they're asked for, so tapping + never waits on a download.
const loadMemoryDialog = () => import('./memories/CreateMemoryDialog')
const loadProjectDialog = () => import('./projects/CreateProjectDialog')
const loadListDialog = () => import('./lists/AddItemToListDialog')
const loadArticleDialog = () => import('./reading/SaveArticleDialog')
const CreateMemoryDialog = lazy(() => loadMemoryDialog().then(m => ({ default: m.CreateMemoryDialog })))
const CreateProjectDialog = lazy(() => loadProjectDialog().then(m => ({ default: m.CreateProjectDialog })))
const AddItemToListDialog = lazy(() => loadListDialog().then(m => ({ default: m.AddItemToListDialog })))
const SaveArticleDialog = lazy(() => loadArticleDialog().then(m => ({ default: m.SaveArticleDialog })))

const warmCreateSheets = () => {
  void loadMemoryDialog().catch(() => {})
  void loadProjectDialog().catch(() => {})
  void loadListDialog().catch(() => {})
  void loadArticleDialog().catch(() => {})
}

const LONG_PRESS_DELAY = 400 // ms
// Window to catch a second tap. A single tap opens the create menu, so we wait
// this long before committing to it — if a second tap lands, it's voice instead.
const DOUBLE_TAP_DELAY = 220 // ms

export function VoiceFAB({
  onTranscript,
  // 3 minutes — long enough to talk through a whole thought without getting
  // cut off mid-sentence. Recording auto-stops and still saves at the cap, so
  // nothing is lost. Stays well within the 25MB audio + Vercel-timeout margins.
  maxDuration = 180,
  hidden = false,
  onTap,
}: VoiceFABProps) {
  // On a project's page, Say it and Write it are about THAT project: they are
  // filed under it, not guessed at.
  const location = useLocation()
  const navigate = useNavigate()
  const activePlace = headerFor(location.pathname).place
  const pageProjectId = location.pathname.match(/^\/projects\/([^/]+)$/)?.[1] ?? null
  const pageProjectTitle = useProjectStore(s => (pageProjectId ? s.allProjects.find(p => p.id === pageProjectId)?.title ?? null : null))
  const [isVoiceOpen, setIsVoiceOpen] = useState(false)
  // A note's true thing landed and they haven't opened it (lib/noteFinds.ts).
  const landedFinds = useNoteFinds()
  const findLanded = landedFinds.length > 0
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [showProjectDialog, setShowProjectDialog] = useState(false)
  const [showThoughtDialog, setShowThoughtDialog] = useState(false)
  const [showListDialog, setShowListDialog] = useState(false)
  const [showArticleDialog, setShowArticleDialog] = useState(false)
  // A sheet mounts the first time it's opened and then stays (the thought
  // sheet keeps its draft state), so unused ones cost nothing.
  const [mounted, setMounted] = useState({ project: false, thought: false, list: false, article: false })
  useEffect(() => {
    if (showProjectDialog) setMounted(m => (m.project ? m : { ...m, project: true }))
  }, [showProjectDialog])
  useEffect(() => {
    if (showThoughtDialog) setMounted(m => (m.thought ? m : { ...m, thought: true }))
  }, [showThoughtDialog])
  useEffect(() => {
    if (showListDialog) setMounted(m => (m.list ? m : { ...m, list: true }))
  }, [showListDialog])
  useEffect(() => {
    if (showArticleDialog) setMounted(m => (m.article ? m : { ...m, article: true }))
  }, [showArticleDialog])
  // Download the sheets in the background once the app has settled.
  useEffect(() => {
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback
    if (ric) {
      const id = ric(warmCreateSheets, { timeout: 4000 })
      return () => (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id)
    }
    const t = setTimeout(warmCreateSheets, 2000)
    return () => clearTimeout(t)
  }, [])

  const [shouldStopRecording, setShouldStopRecording] = useState(false)
  const [isLongPressRecording, setIsLongPressRecording] = useState(false)
  const [isDoubleTapRecording, setIsDoubleTapRecording] = useState(false)
  const fabRef = useRef<HTMLButtonElement>(null)
  const { isOnline } = useOnlineStatus()
  const pressTimerRef = useRef<NodeJS.Timeout | null>(null)
  const pressStartTimeRef = useRef<number>(0)
  const pressStartPosRef = useRef<{ x: number; y: number } | null>(null)
  // Double-tap detection: a single tap defers the menu by DOUBLE_TAP_DELAY so a
  // second tap can claim the gesture for voice instead. Detected on the second
  // pointer-DOWN (gap between taps), so it doesn't matter how long that tap is held.
  const lastTapTimeRef = useRef<number>(0)
  const tapMenuTimerRef = useRef<NodeJS.Timeout | null>(null)
  const isDoubleTapRef = useRef<boolean>(false)

  useEffect(() => {
    const handleOpenVoiceCapture = () => {
      if (!hidden) {
        setIsVoiceOpen(true)
        setIsMenuOpen(false)
      }
    }
    const handleTooShort = () => setIsVoiceOpen(false)
    // When a recording is saved offline (no network), close the modal — the
    // audio is safe and FloatingNav shows the "saved offline" toast. Leaving
    // the modal open on "Tap to talk" reads as if nothing happened.
    const handleQueuedOffline = () => setIsVoiceOpen(false)
    window.addEventListener('openVoiceCapture', handleOpenVoiceCapture)
    window.addEventListener('voice-capture-too-short', handleTooShort)
    window.addEventListener('voice-capture-queued-offline', handleQueuedOffline)
    return () => {
      window.removeEventListener('openVoiceCapture', handleOpenVoiceCapture)
      window.removeEventListener('voice-capture-too-short', handleTooShort)
      window.removeEventListener('voice-capture-queued-offline', handleQueuedOffline)
    }
  }, [hidden])

  const [snapFile, setSnapFile] = useState<File | null>(null)
  const [snapPreviewUrl, setSnapPreviewUrl] = useState<string | null>(null)
  const snapInputRef = useRef<HTMLInputElement>(null)

  const clearSnap = useCallback(() => {
    if (snapPreviewUrl) URL.revokeObjectURL(snapPreviewUrl)
    setSnapFile(null)
    setSnapPreviewUrl(null)
  }, [snapPreviewUrl])

  const handleTranscript = (text: string) => {
    const fileToSave = snapFile ?? undefined
    if (snapFile) clearSnap()
    onTranscript(text, fileToSave)
    setIsVoiceOpen(false)
  }

  // Clear any pending timers when the FAB unmounts.
  useEffect(() => {
    return () => {
      if (pressTimerRef.current) clearTimeout(pressTimerRef.current)
      if (tapMenuTimerRef.current) clearTimeout(tapMenuTimerRef.current)
    }
  }, [])

  const closeVoice = useCallback(() => {
    setIsVoiceOpen(false)
    setShouldStopRecording(false)
    setIsLongPressRecording(false)
    setIsDoubleTapRecording(false)
  }, [])

  // Reset recording state whenever the voice modal closes (via any path).
  useEffect(() => {
    if (!isVoiceOpen) {
      setIsDoubleTapRecording(false)
      setIsLongPressRecording(false)
      setShouldStopRecording(false)
      clearSnap()
    }
  }, [isVoiceOpen, clearSnap])

  // --- Press handlers ---

  const onStart = useCallback((e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch { /* synthetic or unsupported pointer */ }
    setIsLongPressRecording(false)
    pressStartTimeRef.current = Date.now()
    pressStartPosRef.current = { x: e.clientX, y: e.clientY }
    if (pressTimerRef.current) clearTimeout(pressTimerRef.current)

    // Third tap: FAB tapped while double-tap recording is active → stop it.
    // Reuse isDoubleTapRef so onEnd bails out and doesn't re-open the menu.
    if (isDoubleTapRecording && isVoiceOpen) {
      isDoubleTapRef.current = true
      setIsDoubleTapRecording(false)
      haptic.light()
      setShouldStopRecording(true)
      return
    }

    // Second tap landed in time (a first tap deferred the menu) → record without
    // holding. Detected here on pointer-down so the second tap's length is
    // irrelevant. Don't arm a long-press; this press is spent on voice.
    if (tapMenuTimerRef.current && Date.now() - lastTapTimeRef.current < DOUBLE_TAP_DELAY) {
      clearTimeout(tapMenuTimerRef.current)
      tapMenuTimerRef.current = null
      lastTapTimeRef.current = 0
      isDoubleTapRef.current = true
      haptic.medium()
      setIsDoubleTapRecording(true)
      setIsVoiceOpen(true)
      return
    }

    isDoubleTapRef.current = false
    // A new press before the deferred menu fired — hold the menu so this press
    // can still resolve as a hold (voice).
    if (tapMenuTimerRef.current) {
      clearTimeout(tapMenuTimerRef.current)
      tapMenuTimerRef.current = null
    }

    pressTimerRef.current = setTimeout(() => {
      setIsLongPressRecording(true)
      setShouldStopRecording(false)
      haptic.medium()
      setIsVoiceOpen(true)
    }, LONG_PRESS_DELAY)
  }, [isDoubleTapRecording, isVoiceOpen])

  // Cancel the long-press timer if the finger moves far enough to be a scroll.
  // Prevents the FAB from hijacking vertical scrolls that start on top of it.
  const onMove = useCallback((e: React.PointerEvent) => {
    if (!pressTimerRef.current || !pressStartPosRef.current) return
    const dx = e.clientX - pressStartPosRef.current.x
    const dy = e.clientY - pressStartPosRef.current.y
    if (dx * dx + dy * dy > 144) { // >12px movement
      clearTimeout(pressTimerRef.current)
      pressTimerRef.current = null
      pressStartPosRef.current = null
    }
  }, [])

  const onEnd = useCallback((e: React.PointerEvent) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    } catch { /* ignore */ }
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current)
      pressTimerRef.current = null
    }
    pressStartPosRef.current = null

    // This press was the second tap — voice already opened on pointer-down.
    if (isDoubleTapRef.current) {
      isDoubleTapRef.current = false
      return
    }

    const duration = Date.now() - pressStartTimeRef.current

    if (isLongPressRecording) {
      haptic.light()
      setShouldStopRecording(true)
      // We don't close voice open here, it will close when transcript is ready
      return
    }

    // Short tap. Two paths:
    //  - single tap  → create menu (thought / project / list item)
    //  - double tap  → voice capture, so you don't have to hold the FAB down
    // Hold is still the push-to-talk voice path.
    if (duration < LONG_PRESS_DELAY) {
      // First tap — defer the menu so a second tap (caught in onStart) can
      // claim the gesture for voice instead.
      lastTapTimeRef.current = Date.now()
      if (tapMenuTimerRef.current) clearTimeout(tapMenuTimerRef.current)
      tapMenuTimerRef.current = setTimeout(() => {
        tapMenuTimerRef.current = null
        lastTapTimeRef.current = 0
        haptic.light()
        setIsMenuOpen(true)
      }, DOUBLE_TAP_DELAY)
    }
  }, [isLongPressRecording])

  const onLeave = useCallback(() => {
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current)
      pressTimerRef.current = null
    }
    pressStartPosRef.current = null
    // If they leave while long-press recording, we stop it
    if (isLongPressRecording) {
      setShouldStopRecording(true)
    }
  }, [isLongPressRecording])

  const onSystemCancel = useCallback(() => {
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current)
      pressTimerRef.current = null
    }
    if (tapMenuTimerRef.current) {
      clearTimeout(tapMenuTimerRef.current)
      tapMenuTimerRef.current = null
    }
    pressStartPosRef.current = null
    // A double tap opens voice on pointer-down; a trailing pointercancel from
    // that same tap must not slam it shut.
    if (isDoubleTapRef.current) {
      isDoubleTapRef.current = false
      return
    }
    setIsLongPressRecording(false)
    setIsVoiceOpen(false)
  }, [])

  const fabConcealed = hidden || isMenuOpen || (isVoiceOpen && !isLongPressRecording && !isDoubleTapRecording)

  const goTab = (path: string) => {
    haptic.light()
    navigate(path)
  }

  const bottomDock = createPortal(
    <div
      className="fixed inset-x-0 bottom-0 z-[25001] pointer-events-none flex justify-center px-5"
      style={{
        paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 10px)',
      }}
    >
      <motion.nav
        aria-label="Primary navigation"
        aria-hidden={fabConcealed || undefined}
        {...(fabConcealed ? ({ inert: '' } as any) : {})}
        initial={{ y: 80, opacity: 0 }}
        animate={{
          y: fabConcealed ? 96 : 0,
          opacity: fabConcealed ? 0 : 1,
          pointerEvents: fabConcealed ? 'none' : 'auto',
        }}
        transition={{ type: 'spring', damping: 24, stiffness: 320 }}
        className="bottom-dock-bar w-full max-w-md mx-auto"
      >
        <button
          type="button"
          onClick={() => goTab('/')}
          data-active={activePlace === 'today' ? 'true' : 'false'}
          aria-current={activePlace === 'today' ? 'page' : undefined}
          className="bottom-dock-tab"
        >
          <Sun className="h-[18px] w-[18px]" strokeWidth={2.1} aria-hidden />
          <span>Today</span>
        </button>

        <button
          type="button"
          onClick={() => goTab('/projects')}
          data-active={activePlace === 'projects' ? 'true' : 'false'}
          aria-current={activePlace === 'projects' ? 'page' : undefined}
          className="bottom-dock-tab"
        >
          <LayoutPanelTop className="h-[18px] w-[18px]" strokeWidth={2.1} aria-hidden />
          <span>Projects</span>
        </button>

        <button
          type="button"
          id="global-voice-fab"
          ref={fabRef}
          onPointerDown={onStart}
          onPointerMove={onMove}
          onPointerUp={onEnd}
          onPointerLeave={onLeave}
          onPointerCancel={onSystemCancel}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              haptic.light()
              setIsMenuOpen(true)
            }
          }}
          className={cn(
            'bottom-dock-mic floating-nav-capture touch-none',
            (isLongPressRecording || isDoubleTapRecording) && 'ring-2 ring-[var(--txt)]',
          )}
          aria-label="Add something — tap for menu, hold to record a voice note"
        >
          {isLongPressRecording || isDoubleTapRecording ? (
            <Mic
              className="h-6 w-6 relative z-10 animate-pulse"
              strokeWidth={2.3}
              style={{ color: 'var(--ink)' }}
            />
          ) : (
            <Plus
              className="h-6 w-6 relative z-10"
              strokeWidth={2.5}
              style={{ color: 'var(--ink)' }}
            />
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            // With a dot, Notes opens the note whose true thing just landed.
            const open = noteToOpen(landedFinds)
            goTab(open ? `/memories?id=${open}` : '/memories')
          }}
          data-active={activePlace === 'notes' ? 'true' : 'false'}
          aria-current={activePlace === 'notes' ? 'page' : undefined}
          className="bottom-dock-tab"
        >
          <span className="relative">
            <FileText className="h-[18px] w-[18px]" strokeWidth={2.1} aria-hidden />
            {findLanded && <span className="absolute -top-1 -right-1.5 h-2.5 w-2.5 rounded-full" style={{ background: 'var(--peach)', border: '1.5px solid var(--ink)' }} />}
          </span>
          <span>Notes{findLanded && <span className="sr-only"> (something came back on a note)</span>}</span>
        </button>

        <button
          type="button"
          onClick={() => goTab('/lists')}
          data-active={activePlace === 'taste' ? 'true' : 'false'}
          aria-current={activePlace === 'taste' ? 'page' : undefined}
          className="bottom-dock-tab"
        >
          <Heart className="h-[18px] w-[18px]" strokeWidth={2.1} aria-hidden />
          <span>Taste</span>
        </button>
      </motion.nav>
    </div>,
    document.body
  )

  return (
    <>
      {bottomDock}

      {/* Hold hint in CreateMenuModal footer */}
      <CreateMenuModal
        isOpen={isMenuOpen}
        onClose={() => setIsMenuOpen(false)}
        projectTitle={pageProjectTitle}
        onAction={(action) => {
          if (action === 'voice') setIsVoiceOpen(true)
          if (action === 'thought') setShowThoughtDialog(true)
          if (action === 'project') setShowProjectDialog(true)
          if (action === 'article') setShowArticleDialog(true)
          if (action === 'list') setShowListDialog(true)
        }}
      />

      {/* Voice modal  opened by short tap */}
      {createPortal(
        <AnimatePresence>
          {isVoiceOpen && (
            <div
              className="fixed inset-0 z-[21000] flex items-end md:items-center md:justify-center"
              role="dialog"
              aria-modal="true"
              aria-label="Capture a thought"
              onKeyDown={(e) => { if (e.key === 'Escape') setIsVoiceOpen(false) }}
            >
              <motion.div
                key="voice-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 modal-backdrop"
                onClick={() => setIsVoiceOpen(false)}
              />
              <motion.div
                key="voice-modal"
                initial={{ y: '100%', opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: '100%', opacity: 0 }}
                transition={{ type: 'spring', damping: 38, stiffness: 560, mass: 0.4 }}
                className="sheet-surface relative w-full md:w-[500px] md:!rounded-2xl md:!border border-[var(--edge)] z-10 overflow-hidden mb-0 md:mb-12"
              >
                <div style={{ paddingBottom: 'env(safe-area-inset-bottom, 20px)' }}>
                  <div className="flex justify-center pt-4 pb-2 md:hidden">
                    <div className="w-12 h-1.5 rounded-full bg-[var(--raised-2)]" />
                  </div>
                  <div className="flex items-center justify-between gap-3 px-5 sm:px-8 py-5 sm:py-8">
                    <div className="min-w-0 flex-1">
                      <h3 className="page-hero-sm flex items-center gap-2" style={{ fontSize: 'clamp(1.4rem, 4vw, 1.65rem)' }}>
                        <Mic className="h-5 w-5 sm:h-6 sm:w-6 text-brand-primary flex-shrink-0" />
                        <span className="truncate">Capture a thought.</span>
                      </h3>
                      <p className="meta-serif mt-1">
                        {isOnline ? 'Records your voice, then transcribes' : 'Offline — will sync later'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsVoiceOpen(false)}
                      aria-label="Close"
                      className="h-11 w-11 sm:h-12 sm:w-12 flex-shrink-0 rounded-full bg-[var(--glass-surface)] hover:bg-[var(--raised-2)] flex items-center justify-center transition-all border border-[var(--edge)]"
                    >
                      <X className="h-5 w-5 sm:h-6 sm:w-6 text-[var(--brand-text-primary)]" />
                    </button>
                  </div>
                  <div className="px-5 sm:px-8 pb-8 sm:pb-10 space-y-3">
                    {snapPreviewUrl ? (
                      <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[var(--raised)] border border-[var(--edge)]">
                        <img src={snapPreviewUrl} alt="Attached snapshot" className="w-12 h-12 rounded-lg object-cover shrink-0" />
                        <span className="text-[13px] flex-1 truncate text-[var(--brand-text-secondary)]">
                          Photo attached — talk over it
                        </span>
                        <button
                          type="button"
                          onClick={clearSnap}
                          aria-label="Remove attached photo"
                          className="p-1.5 rounded-full hover:bg-black/5 text-[var(--mut)]"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex justify-end">
                        <input
                          ref={snapInputRef}
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0]
                            e.target.value = ''
                            if (!f) return
                            if (snapPreviewUrl) URL.revokeObjectURL(snapPreviewUrl)
                            setSnapFile(f)
                            setSnapPreviewUrl(URL.createObjectURL(f))
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => snapInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium bg-[var(--raised)] border border-[var(--edge)] text-[var(--brand-text-secondary)] hover:text-[var(--txt)]"
                        >
                          <Camera className="w-3.5 h-3.5" aria-hidden />
                          <span>Snap a photo</span>
                        </button>
                      </div>
                    )}
                    <VoiceInput
                      onTranscript={handleTranscript}
                      maxDuration={maxDuration}
                      autoSubmit={true}
                      autoStart={true}
                      shouldStop={shouldStopRecording}
                    />
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      <Suspense fallback={null}>
        {(mounted.project || showProjectDialog) && (
          <CreateProjectDialog isOpen={showProjectDialog} onOpenChange={setShowProjectDialog} hideTrigger />
        )}
        {(mounted.thought || showThoughtDialog) && (
          <CreateMemoryDialog
            isOpen={showThoughtDialog}
            onOpenChange={setShowThoughtDialog}
            hideTrigger
            projectId={pageProjectId ?? undefined}
            onSwitchType={() => {
              // Let the user jump from thought sheet into the full-type menu
              // without losing what they typed (draft is auto-persisted).
              setShowThoughtDialog(false)
              requestAnimationFrame(() => setIsMenuOpen(true))
            }}
          />
        )}
        {(mounted.list || showListDialog) && (
          <AddItemToListDialog isOpen={showListDialog} onOpenChange={setShowListDialog} />
        )}
        {(mounted.article || showArticleDialog) && (
          <SaveArticleDialog isOpen={showArticleDialog} onOpenChange={setShowArticleDialog} />
        )}
      </Suspense>
    </>
  )
}
