/**
 * Home Page — the creative harness.
 *
 * One page that drives you, top to bottom:
 *   1. The two-sided card (TodaysAnswerCard). Top: a question to think about
 *      while you're not working. Bottom: the project to pick up right now,
 *      its lines or its one next move, and Update.
 *   2. The attention slot (AttentionSlot): the monthly mirror, once a month.
 *      Silent otherwise.
 *   3. Everything else (EverythingElseMini): one swipeable row of all other
 *      "Making now" and "Up next" projects, with an arrow to put one on the card.
 *   4. Thought of the day (ThoughtOfTheDay): something you said, back to you.
 *
 */

import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useProjectStore } from '../stores/useProjectStore'
import { useMemoryStore } from '../stores/useMemoryStore'
import { useJourneyStore } from '../stores/useJourneyStore'
import { usePodcastPlayerStore } from '../stores/usePodcastPlayerStore'
import { useAuthContext } from '../contexts/AuthContext'
import { SubtleBackground } from '../components/SubtleBackground'
import { TodaysAnswerCard } from '../components/home/TodaysAnswerCard'
import { StandingQuestion } from '../components/home/StandingQuestion'
import { EverythingElseMini } from '../components/home/EverythingElseMini'
import { isOnboardingSkipped } from '../lib/breadcrumbs'
import { clearSampleStudio } from '../lib/sampleStudio'
import { ThoughtOfTheDay } from '../components/home/ThoughtOfTheDay'
import { AttentionSlot } from '../components/session/AttentionSlot'
import { DeferMount } from '../components/DeferMount'
import { UnauthHome } from '../components/onboarding/UnauthHome'
import { getActiveMakingId } from '../lib/vennPodcast'
import { ease, stagger } from '../lib/motion'
import { AlertCircle, Play, Radio } from 'lucide-react'

export function HomePage() {
  const { isAuthenticated } = useAuthContext()
  const fetchProjects = useProjectStore(s => s.fetchProjects)
  const allProjects = useProjectStore(s => s.allProjects)
  const projectsLoading = useProjectStore(s => s.loading)
  const projectsInitialized = useProjectStore(s => s.initialized)
  const fetchMemories = useMemoryStore(s => s.fetchMemories)
  const memories = useMemoryStore(s => s.memories)
  const memoriesLoading = useMemoryStore(s => s.loading)
  const memoriesLastFetched = useMemoryStore(s => s.lastFetched)
  const onboardingCompletedAt = useJourneyStore(s => s.onboardingCompletedAt)
  const startSession = useJourneyStore(s => s.startSession)
  const latestUnlistened = usePodcastPlayerStore(s => s.latestUnlistened)
  const activeEpisode = usePodcastPlayerStore(s => s.episode)
  const isPlaying = usePodcastPlayerStore(s => s.isPlaying)
  const playEpisode = usePodcastPlayerStore(s => s.playEpisode)
  const [clearingSample, setClearingSample] = useState(false)
  const [isBrewingEpisode, setIsBrewingEpisode] = useState(() => Boolean(getActiveMakingId()))

  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const sync = () => setIsBrewingEpisode(Boolean(getActiveMakingId()))
    sync()
    window.addEventListener('venn-making', sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('venn-making', sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  useEffect(() => {
    if (!isAuthenticated) return
    if (onboardingCompletedAt) startSession()
  }, [isAuthenticated, onboardingCompletedAt, startSession])

  // Warm the chunks for the screens people open from home (a project, a
  // read, a list, the podcast) while the browser is idle, so the first
  // navigation doesn't pay a lazy-load wait. Fire-and-forget; failures are harmless.
  useEffect(() => {
    if (!isAuthenticated) return
    const prefetch = () => {
      import('./ProjectDetailPage').catch(() => {})
      import('./ReaderPage').catch(() => {})
      import('./ListDetailPage').catch(() => {})
      import('./PodcastPage').catch(() => {})
    }
    const ric = (window as any).requestIdleCallback as
      | ((cb: () => void, opts?: { timeout: number }) => number)
      | undefined
    const cancel = (window as any).cancelIdleCallback as ((id: number) => void) | undefined
    const id = ric ? ric(prefetch, { timeout: 2500 }) : window.setTimeout(prefetch, 1500)
    return () => {
      if (ric && cancel) cancel(id as number)
      else clearTimeout(id as number)
    }
  }, [isAuthenticated])

  useEffect(() => {
    if (!isAuthenticated) return
    const loadData = async () => {
      try {
        await Promise.all([fetchProjects(), fetchMemories()])
      } catch (err) {
        console.error('Failed to load data on mount:', err)
        setError(err instanceof Error ? err.message : 'Failed to load')
      }
    }
    loadData()
  }, [isAuthenticated])

  // Show landing page for unauthenticated users instead of empty black screen
  if (!isAuthenticated) {
    return <UnauthHome />
  }

  // Brand-new signed-in account (even if they entered via /login without ?next=/onboarding):
  // send them to the 2-beat welcome once data has loaded, unless they already skipped it.
  if (
    projectsInitialized &&
    !projectsLoading &&
    memoriesLastFetched !== null &&
    memoriesLastFetched > 0 &&
    !memoriesLoading &&
    allProjects.length === 0 &&
    memories.length === 0 &&
    !isOnboardingSkipped() &&
    !onboardingCompletedAt
  ) {
    return <Navigate to="/onboarding" replace />
  }

  const hasSample = allProjects.some(
    p => (p.metadata as Record<string, unknown> | undefined)?.source === 'sample'
  )
  const showWalkAudioSlip = Boolean(
    latestUnlistened && !(activeEpisode?.id === latestUnlistened.id && isPlaying)
  )
  const walkDurationLabel = latestUnlistened?.seconds
    ? `${Math.max(1, Math.round(latestUnlistened.seconds / 60))}m`
    : null

  if (error) {
    return (
      <div className="min-h-screen py-12 px-5 flex items-center justify-center" style={{ backgroundColor: 'var(--brand-bg)' }}>
        <div
          className="max-w-2xl w-full p-8 rounded-2xl"
          style={{
            background: 'var(--raised)',
            border: '1.5px solid var(--edge-bold)',
            boxShadow: 'var(--shadow-offset)',
          }}
        >
          <div className="flex items-center gap-3 mb-6">
            <div
              className="h-12 w-12 rounded-xl flex items-center justify-center"
              style={{
                background: 'rgba(var(--color-error-rgb), 0.12)',
                color: 'rgb(var(--color-error-rgb))',
                border: '1.5px solid rgba(var(--color-error-rgb), 0.35)',
              }}
            >
              <AlertCircle className="h-6 w-6" />
            </div>
            <h2 className="section-title text-2xl">Something went wrong</h2>
          </div>
          <p
            className="text-brand-text-secondary mb-8 font-mono text-sm p-4 rounded-lg"
            style={{
              background: 'var(--raised-2)',
              border: '1.5px solid rgba(var(--color-error-rgb), 0.25)',
            }}
          >
            {error}
          </p>
          <button onClick={() => window.location.reload()} className="neon-button px-6 py-2.5 rounded-xl font-semibold">
            Try again
          </button>
        </div>
      </div>
    )
  }

  // Stagger sections in as the page mounts so the home doesn't snap into
  // existence. Uses the shared editorial ease so every page entrance
  // feels like the same hand dealt them.
  const stackTransition = (i: number) => ({
    initial: { opacity: 0, y: 14 },
    animate: { opacity: 1, y: 0 },
    transition: { ...ease.editorial, delay: 0.04 + i * stagger.list },
  })

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <SubtleBackground />

      <div className="relative">
        {/* Vertical time-of-day wash — warm-top to cool-bottom. The trick
            that makes "now → later" feel like a real axis on the page. */}

        <div className="max-w-2xl mx-auto px-5 pt-2 relative space-y-6" style={{ zIndex: 1 }}>

          {/* Section 1 — Today's answer. One statement, one action, one
              redirect. */}
          <motion.div {...stackTransition(0)}>
            {/* No greeting line and no "how this works" card (8 Dec 2026):
                both were words between opening the app and the take. */}
            {hasSample && (
            <div className="flex items-center justify-end gap-2 mb-2.5">
              {(
                <button
                  type="button"
                  disabled={clearingSample}
                  onClick={async () => {
                    setClearingSample(true)
                    try { await clearSampleStudio() } finally { setClearingSample(false) }
                  }}
                  className="font-mono text-[11px] uppercase tracking-[0.08em] px-2.5 py-1 rounded-full border border-[var(--edge)] bg-[var(--raised)] text-[var(--mut)] hover:text-[var(--txt)] transition-colors disabled:opacity-50"
                >
                  {clearingSample ? 'Clearing…' : 'Clear sample'}
                </button>
              )}
            </div>
            )}
            <div className="space-y-4">
              {isBrewingEpisode ? (
                <Link
                  to="/podcast"
                  className="riso-slip p-3.5 pr-5 flex items-center gap-3 transition-transform active:translate-x-[1px] active:translate-y-[1px]"
                  style={{
                    border: '1.5px solid var(--edge-bold)',
                    boxShadow: 'var(--shadow-offset)',
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="on-pastel w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center flex-shrink-0"
                    style={{
                      background: 'var(--butter)',
                      color: 'var(--ink)',
                      border: '1.5px solid var(--ink)',
                      boxShadow: 'var(--shadow-offset)',
                    }}
                  >
                    <Radio size={17} className="animate-pulse motion-reduce:animate-none" />
                  </span>
                  <span className="min-w-0 flex-1 text-left">
                    <span
                      className="block font-mono text-[11px] uppercase tracking-[0.12em] leading-snug whitespace-nowrap truncate"
                      style={{ color: 'var(--mut)' }}
                    >
                      In the booth
                    </span>
                    <span
                      className="block text-[15px] font-semibold leading-snug truncate"
                      style={{ color: 'var(--txt)' }}
                    >
                      Brewing your episode…
                    </span>
                  </span>
                  <span
                    className="min-h-[40px] px-1.5 inline-flex items-center text-[12px] font-medium underline underline-offset-2 flex-shrink-0"
                    style={{ color: 'var(--mut)' }}
                  >
                    Studio
                  </span>
                </Link>
              ) : showWalkAudioSlip && latestUnlistened ? (
                <div
                  className="riso-slip p-3.5 pr-5 flex items-center gap-3"
                  style={{
                    border: '1.5px solid var(--edge-bold)',
                    boxShadow: 'var(--shadow-offset)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => playEpisode(latestUnlistened)}
                    aria-label={`Play ${latestUnlistened.title ?? 'ready episode'}`}
                    className="on-pastel w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center flex-shrink-0 transition-transform active:scale-95"
                    style={{
                      background: 'var(--peach)',
                      color: 'var(--ink)',
                      border: '1.5px solid var(--ink)',
                      boxShadow: 'var(--shadow-offset)',
                    }}
                  >
                    <Play size={16} fill="currentColor" className="ml-0.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => playEpisode(latestUnlistened)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span
                      className="block font-mono text-[11px] uppercase tracking-[0.12em] leading-snug whitespace-nowrap truncate"
                      style={{ color: 'var(--mut)' }}
                    >
                      For your walk{walkDurationLabel ? ` · ${walkDurationLabel}` : ''}
                    </span>
                    <span
                      className="block text-[15px] font-semibold leading-snug truncate"
                      style={{ color: 'var(--txt)' }}
                    >
                      {latestUnlistened.title ?? 'Your latest episode'}
                    </span>
                  </button>
                  <Link
                    to="/podcast"
                    className="min-h-[40px] px-1.5 inline-flex items-center text-[12px] font-medium underline underline-offset-2 flex-shrink-0 transition-colors hover:opacity-80"
                    style={{ color: 'var(--mut)' }}
                  >
                    Episodes
                  </Link>
                </div>
              ) : (
                <Link
                  to="/podcast"
                  state={{ make: { mode: 'venn' } }}
                  className="riso-slip p-3.5 pr-5 flex items-center gap-3 transition-transform active:translate-x-[1px] active:translate-y-[1px]"
                  style={{
                    border: '1.5px solid var(--edge-bold)',
                    boxShadow: 'var(--shadow-offset)',
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="on-pastel w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center flex-shrink-0"
                    style={{
                      background: 'var(--butter)',
                      color: 'var(--ink)',
                      border: '1.5px solid var(--ink)',
                      boxShadow: 'var(--shadow-offset)',
                    }}
                  >
                    <Radio size={17} />
                  </span>
                  <span className="min-w-0 flex-1 text-left">
                    <span
                      className="block font-mono text-[11px] uppercase tracking-[0.12em] leading-snug whitespace-nowrap truncate"
                      style={{ color: 'var(--mut)' }}
                    >
                      For your walk · 5 min
                    </span>
                    <span
                      className="block text-[15px] font-semibold leading-snug truncate"
                      style={{ color: 'var(--txt)' }}
                    >
                      Make a walk episode
                    </span>
                  </span>
                  <span
                    className="min-h-[40px] px-1.5 inline-flex items-center text-[12px] font-medium underline underline-offset-2 flex-shrink-0"
                    style={{ color: 'var(--mut)' }}
                  >
                    Start →
                  </span>
                </Link>
              )}
              {allProjects.length === 0 ? (
                <>
                  {/* Zero-guilt home: lead with today's question above the fold when no projects exist yet. */}
                  <StandingQuestion />
                  <TodaysAnswerCard hideStandingQuestion />
                </>
              ) : (
                <>
                  {/* Their own thing first, the app's thought second (20 Dec 2026:
                      twenty-odd testers wanted to see their own work, or a way to
                      say something, before a fact about ships). */}
                  <TodaysAnswerCard hideStandingQuestion />
                  <StandingQuestion />
                </>
              )}
            </div>
          </motion.div>

          {/* Everything below is other projects and other things to look at. */}
              {/* The attention budget (SPEC.md) — at most ONE of: a deferred
                  close-out, the monthly mirror, the live-project re-ask, a
                  composite/morph proposal, today's spark, or the different-thing
                  nudge. Renders nothing on most opens.

                  It sits directly under the answer box, not above the masthead
                  where the first cut put it (which read as broken chrome), and
                  never as a competing hero — the answer box is the one thing
                  you act on; this is the one thing the app gets to say back. */}
              <motion.div {...stackTransition(2)}>
                <AttentionSlot />
              </motion.div>

              {/* Section 2 — Everything else. Still warm projects then queued
                  ones, one swipeable row. Renders its own seam + heading only
                  when it has projects to show. */}
              <motion.div {...stackTransition(2)}>
                <EverythingElseMini />
              </motion.div>

              {/* Section 4 — Thought of the day. Component renders its own
                  seam + section-header internally only when it has a card;
                  deferred because it fetches a batch of resurfaced memories on mount. */}
              <motion.div {...stackTransition(5)}>
                <DeferMount minHeight={160}>
                  <ThoughtOfTheDay />
                </DeferMount>
              </motion.div>

        </div>

        {/* The floating "or capture something new" caption + chevron that
            used to sit here is gone. It was position:fixed at ~85% of the
            viewport height, so at rest it landed on top of whatever content
            happened to be there — a section header, a project card, the
            review card — on every screen and at every scroll position. A
            translucent pill laid over live text is a large part of what made
            this page read as cluttered.

            Nothing is lost: the ⊕ in the nav below is a glowing primary
            button in the centre of the bar, and the answer box's own
            "Say what you're actually after…" field already carries the
            capture-vs-steer pairing this caption was spelling out. */}
      </div>
    </motion.div>
  )
}
