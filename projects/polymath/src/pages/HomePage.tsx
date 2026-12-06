/**
 * Home Page — the creative harness.
 *
 * One page that drives you, top to bottom:
 *   1. The two-sided card (TodaysAnswerCard). Top: a question to think about
 *      while you're not working. Bottom: the project to pick up right now,
 *      its lines or its one next move, and Update.
 *   2. The attention slot (AttentionSlot): the monthly mirror, once a month.
 *      Silent otherwise.
 *   2b. Finish next (FinishNextCard): one small build-list thing that could
 *      be called finished this week, with "Finished it" on the card.
 *   3. Everything else (EverythingElseMini): one swipeable row of the other
 *      projects you're keeping warm, an arrow to put one on the card, ending in
 *      "Suggest a project".
 *   4. Thought of the day (ThoughtOfTheDay): something you said, back to you.
 *
 */

import { useEffect, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useProjectStore, useFocusProject } from '../stores/useProjectStore'
import { useMemoryStore } from '../stores/useMemoryStore'
import { useJourneyStore } from '../stores/useJourneyStore'
import { useHomeAnswerStore } from '../stores/useHomeAnswerStore'
import { useAuthContext } from '../contexts/AuthContext'
import { SubtleBackground } from '../components/SubtleBackground'
import { TodaysAnswerCard } from '../components/home/TodaysAnswerCard'
import { StandingQuestion } from '../components/home/StandingQuestion'
import { WelcomeStrip } from '../components/home/WelcomeStrip'
import { EverythingElseMini } from '../components/home/EverythingElseMini'
import { isOnboardingSkipped } from '../lib/breadcrumbs'
import { clearSampleStudio } from '../lib/sampleStudio'
import { pickFinishNext, readSkips, type Skips } from '../lib/finishNext'
import { FinishNextCard } from '../components/home/FinishNextCard'
import { ThoughtOfTheDay } from '../components/home/ThoughtOfTheDay'
import { AttentionSlot } from '../components/session/AttentionSlot'
import { DeferMount } from '../components/DeferMount'
import { UnauthHome } from '../components/onboarding/UnauthHome'
import { ease, stagger } from '../lib/motion'
import { AlertCircle } from 'lucide-react'

function studioGreeting(hour: number): string {
  if (hour < 12) return 'Morning · one thing to carry, one thing to make'
  if (hour < 17) return 'Afternoon · your threads are right where you left them'
  return 'Evening · quiet time to mull or make'
}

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
  const [clearingSample, setClearingSample] = useState(false)
  // The row used to be hidden when it had no projects, because a bare
  // "everything else" header over nothing reads as a bug. It always ends
  // with the "suggest a project" card now, so it is never empty — and a
  // shelf with nothing warm on it is exactly when that card earns its
  // place most.
  // The suggestions deck opens under the "everything else" row and is a
  // full surface of its own, so what sits BELOW it goes — the row itself
  // stays, because the deck is anchored to it.
  const [deckOpen, setDeckOpen] = useState(false)
  const focusProject = useFocusProject()
  const overrideProjectId = useHomeAnswerStore(s => s.overrideProjectId)
  const [finishSkips, setFinishSkips] = useState<Skips>(() => readSkips())
  const [makingTab, setMakingTab] = useState<'live' | 'finish'>(() => {
    const day = new Date().getDay()
    return day === 0 || day === 6 ? 'finish' : 'live'
  })

  useEffect(() => {
    if (overrideProjectId) setMakingTab('live')
  }, [overrideProjectId])

  const finishCandidate = useMemo(
    () => pickFinishNext((allProjects ?? []).filter(p => p.id !== focusProject?.id), finishSkips),
    [allProjects, focusProject?.id, finishSkips],
  )
  const showMakingToggle = Boolean(focusProject && finishCandidate)
  const activeMakingTab = showMakingToggle ? makingTab : 'live'

  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isAuthenticated) return
    if (onboardingCompletedAt) startSession()
  }, [isAuthenticated, onboardingCompletedAt, startSession])

  // Warm the chunks for the screens people open from home (a project, a
  // read, a list) while the browser is idle, so the first navigation doesn't
  // pay a lazy-load wait. Fire-and-forget; failures are harmless.
  useEffect(() => {
    if (!isAuthenticated) return
    const prefetch = () => {
      import('./ProjectDetailPage').catch(() => {})
      import('./ReaderPage').catch(() => {})
      import('./ListDetailPage').catch(() => {})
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

  const isBrandNewEmpty = allProjects.length === 0 && memories.length === 0
  const hasSample = allProjects.some(
    p => (p.metadata as Record<string, unknown> | undefined)?.source === 'sample'
  )

  if (error) {
    return (
      <div className="min-h-screen py-12 px-4 flex items-center justify-center" style={{ backgroundColor: 'var(--brand-bg)' }}>
        <div className="glass-card max-w-2xl w-full p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="h-12 w-12 rounded-xl bg-red-500/10 flex items-center justify-center text-red-400">
              <AlertCircle className="h-6 w-6" />
            </div>
            <h2 className="section-title text-2xl">Something went wrong</h2>
          </div>
          <p className="text-brand-text-secondary mb-8 font-mono text-sm p-4 bg-[var(--raised)] rounded-lg border border-red-500/10">{error}</p>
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

      <div className="min-h-screen page-bottom relative">
        {/* Vertical time-of-day wash — warm-top to cool-bottom. The trick
            that makes "now → later" feel like a real axis on the page. */}

        <div className="max-w-3xl mx-auto px-5 sm:px-6 lg:px-8 pt-2 relative space-y-6" style={{ zIndex: 1 }}>

          {/* Section 1 — Today's answer. One statement, one action, one
              redirect. */}
          <motion.div {...stackTransition(0)}>
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--mut)]">
                {isBrandNewEmpty
                  ? 'Welcome · start with one thing'
                  : studioGreeting(new Date().getHours())}
              </p>
              {hasSample && (
                <button
                  type="button"
                  disabled={clearingSample}
                  onClick={async () => {
                    setClearingSample(true)
                    try { await clearSampleStudio() } finally { setClearingSample(false) }
                  }}
                  className="font-mono text-[10px] uppercase tracking-[0.08em] px-2.5 py-1 rounded-full border border-[#11152a]/25 bg-[var(--raised)] text-[#343a63] hover:text-[#11152a] disabled:opacity-50"
                >
                  {clearingSample ? 'Clearing…' : 'Clear sample'}
                </button>
              )}
            </div>
            <div className="space-y-4">
              <WelcomeStrip />
              <StandingQuestion />
              {showMakingToggle && focusProject && (
                <div
                  role="tablist"
                  aria-label="What to make"
                  className="inline-flex items-center p-1 rounded-full border-[1.5px] border-[#11152a] bg-[var(--raised)] gap-1 max-w-full"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeMakingTab === 'live'}
                    onClick={() => setMakingTab('live')}
                    className={`min-h-[36px] px-3.5 py-1.5 rounded-full text-[12px] font-semibold transition-colors truncate max-w-[200px] ${
                      activeMakingTab === 'live'
                        ? 'bg-[#11152a] text-[#fdfaf3]'
                        : 'text-[#343a63] hover:text-[#11152a]'
                    }`}
                  >
                    {focusProject.title}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeMakingTab === 'finish'}
                    onClick={() => setMakingTab('finish')}
                    className={`min-h-[36px] px-3.5 py-1.5 rounded-full text-[12px] font-semibold transition-colors shrink-0 ${
                      activeMakingTab === 'finish'
                        ? 'bg-[#11152a] text-[#fdfaf3]'
                        : 'text-[#343a63] hover:text-[#11152a]'
                    }`}
                  >
                    Small finish
                  </button>
                </div>
              )}
              {activeMakingTab === 'finish' ? (
                <FinishNextCard hideHeader skips={finishSkips} onSkip={setFinishSkips} />
              ) : (
                <TodaysAnswerCard hideStandingQuestion />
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
                  ones, one swipeable row, ending in "suggest a project" —
                  which is why there's no emptiness gate here any more: the
                  row always has that last card, so the heading is never
                  stranded over nothing. */}
              <div className="section-seam" aria-hidden />
              <h2 className="section-header" style={{ margin: '0 0 10px' }}>everything <span>else</span></h2>
              <motion.div {...stackTransition(2)}>
                <EverythingElseMini onExpandedChange={setDeckOpen} />
              </motion.div>

              {/* "Worth a look" (ReviewRotation) removed by the execution
                  rebuild — resurfacing a forgotten project is the mull
                  channel's job now (sparks, and the composite proposals that
                  gate on exactly the same "stalled" condition the rotation was
                  approximating with time-since-touched). Two mechanisms
                  competing to resurface the same projects is what made the page
                  read as unrelated sections. The rotation's component and its
                  API resources are now deleted rather than left dormant —
                  a second resurfacing mechanism sitting unused is exactly the
                  fragmentation this rebuild is clearing out. */}

              {/* Everything below the row goes while the suggestions deck
                  is open — it's a full surface, and leaving two more
                  sections stacked under it is the menu this page exists to
                  avoid. */}
              {!deckOpen && (
                <>
              <div className="section-seam" aria-hidden />

              {/* Section 4 — Thought of the day. An earlier cut of the rebuild
                  removed this as "the spark channel already does quotes from
                  your past", which was wrong: a spark ASKS you something and
                  wants a voice answer back, this just shows you something you
                  said and asks nothing. Different job, and it's the page's
                  closer rather than a competing interruption. Component renders
                  its own section-header internally; deferred because it fetches
                  a batch of resurfaced memories on mount. */}
              <motion.div {...stackTransition(5)}>
                <DeferMount minHeight={160}>
                  <ThoughtOfTheDay />
                </DeferMount>
              </motion.div>
            </>
          )}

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
