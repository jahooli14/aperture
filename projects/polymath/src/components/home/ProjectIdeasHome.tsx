/**
 * ProjectIdeasHome — quiet "suggest a project" pill that expands into the
 * full editorial idea card on click.
 *
 * Sits BELOW Up Next on the homepage. This is the on-demand surface — the
 * user explicitly asks for an idea here. Nothing surfaces uninvited.
 *
 * Click flow:
 *   - Queue has any pending idea → expand inline, no LLM call.
 *   - Queue empty → generate one fresh on the FAST path (Flash-Lite,
 *     crossover-only, ~10s). The wow (Read mode) only comes from the
 *     cron-baked queue.
 *
 * After save / dismiss / build, the card collapses back to the pill.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { BookmarkPlus, X } from 'lucide-react'
import { haptic } from '../../utils/haptics'
import { api } from '../../lib/apiClient'
import { useProjectStore } from '../../stores/useProjectStore'
import { useProjectIdeasStore, type ProjectIdea } from '../../stores/useProjectIdeasStore'
import { createProjectFromIdea } from '../../lib/createProjectFromIdea'
import { useToast } from '../ui/toast'

interface GenerateResponse {
  ideas: ProjectIdea[]
  reason?: string
  signal_count?: number
  attempts?: number
  took_ms?: number
  retry_after_ms?: number
  message?: string
}

type IdeaMode = 'read' | 'new_idea' | 'forgotten' | 'reshape' | 'extend' | 'hour'

// Derive the visual mode. The DB-backed `mode` wins for 'read' and 'hour' —
// both are distinct kinds of correspondence that get their own treatment
// regardless of evidence shape. Falling through to evidence-based derivation
// gives crossover its mode-specific glyph as before.
function deriveMode(idea: ProjectIdea): IdeaMode {
  if (idea.mode === 'hour') return 'hour'
  if (idea.mode === 'read') return 'read'
  const kinds = (idea.evidence ?? []).map(e => e.kind)
  if (kinds.includes('project_dormant')) {
    // Try to determine dormancy depth from the evidence date
    const dormantEvidence = idea.evidence.find(e => e.kind === 'project_dormant')
    if (dormantEvidence?.date) {
      const weeks = (Date.now() - new Date(dormantEvidence.date).getTime()) / (7 * 24 * 3600 * 1000)
      return weeks >= 16 ? 'reshape' : 'forgotten'
    }
    return 'forgotten'
  }
  if (kinds.includes('project')) return 'extend'
  return 'new_idea'
}


// Each mode gets a glyph + accent so the card reads as correspondence FROM
// the harness, not a generic note. The glyphs are typographic ornaments
// (fleurons, dingbats); the accents are non-brand colours so the card
// feels distinct from the rest of the cyan UI without breaking the system.
//
// Read uses warm rose — distinct from the other modes (which trend cool),
// and signals "this is the wow line" before the user reads anything.
// One accent, the app's own. Each mode used to get its own colour — rose,
// amber, slate, violet, cyan, emerald — but the colour wasn't carrying the
// meaning: the glyph and the eyebrow already say which mode this is, in
// words. All it did was make a card turn up in a colour the rest of the app
// never uses, which reads as random rather than significant.
const BRAND_ACCENT_RGB = 'var(--brand-primary-rgb)'

const MODE_VISUAL: Record<IdeaMode, { glyph: string; accentRgb: string; eyebrow: string }> = {
  read:      { glyph: '◉', accentRgb: BRAND_ACCENT_RGB, eyebrow: 'what i see across your work' },
  new_idea:  { glyph: '✦', accentRgb: BRAND_ACCENT_RGB, eyebrow: 'a new idea taking shape' },
  forgotten: { glyph: '❋', accentRgb: BRAND_ACCENT_RGB, eyebrow: 'you set this down' },
  reshape:   { glyph: '◈', accentRgb: BRAND_ACCENT_RGB, eyebrow: 'a new angle' },
  extend:    { glyph: '→', accentRgb: BRAND_ACCENT_RGB, eyebrow: 'pick this up' },
  hour:      { glyph: '◷', accentRgb: BRAND_ACCENT_RGB, eyebrow: 'one hour, start to finish' },
}

const KIND_LABEL: Record<string, string> = {
  memory: 'voice note',
  list_item: 'list',
  project: 'project',
  project_dormant: 'dormant project',
  reading: 'article',
  highlight: 'highlight',
  suggestion: 'idea',
  idea_engine: 'frontier idea',
}

// Staged loading copy for the on-demand fast path (~5–10s). The thresholds
// stretch beyond 10s so a slow tail doesn't hit the last stage suspiciously
// early. Each stage names what the model is roughly doing.
const LOADING_STAGES: Array<{ at_ms: number; line: string }> = [
  { at_ms: 0,      line: 'reading your captures' },
  { at_ms: 3_000,  line: 'pairing what you started with what you kept' },
  { at_ms: 7_000,  line: 'picking the one that fits today' },
  { at_ms: 12_000, line: 'almost there' },
]

// A baked resurrection (reshape / recent-forgotten Read idea) surfaces
// assertively at a slightly lower confidence bar than the generic teaser —
// it's the harness's rarest, most valuable move, so it earns a louder door.
const RESURRECTION_MIN_CONFIDENCE = 60

export function ProjectIdeasHome({ startExpanded = false, onClose }: { startExpanded?: boolean; onClose?: () => void } = {}) {
  const createProject = useProjectStore(s => s.createProject)
  const { addToast } = useToast()
  // Shared with TodaysAnswerCard's "already noticed" chips — one fetch,
  // one cache, so resolving an idea from either surface is instantly
  // reflected in the other instead of leaving a stale copy behind.
  const ideas = useProjectIdeasStore(s => s.ideas)
  const loading = useProjectIdeasStore(s => s.loading)
  const [insufficientSignals, setInsufficientSignals] = useState<number | null>(null)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showEvidence, setShowEvidence] = useState(false)
  const [pendingFeedback, setPendingFeedback] = useState<string | null>(null)
  // When set, the reason chips are showing for this idea id. One tap on a
  // chip rejects with that reason (fed into the next prompt so the same
  // shape doesn't come back); "just not for me" rejects with no reason.
  const [reasonFor, setReasonFor] = useState<string | null>(null)
  const [loadingStage, setLoadingStage] = useState(0)
  const [activeIndex, setActiveIndex] = useState(0)
  // Default state is collapsed — the surface is a quiet button. The user
  // expands it explicitly by clicking "unlock" or "suggest a project."
  // Each save / dismiss / build collapses back so the user always lands
  // on the choice "do I want another?" rather than a chained reveal.
  // TodaysAnswerCard's "or browse the full deck" passes startExpanded so
  // that door opens straight to the deck itself — otherwise it's a button
  // that reveals a second button, not the content it promised.
  const [expanded, setExpanded] = useState(startExpanded)

  useEffect(() => {
    // Idempotent — if TodaysAnswerCard's redirect already triggered this
    // fetch first, this just reads the cached result instead of firing a
    // second request.
    void useProjectIdeasStore.getState().load()
  }, [])

  // Advance the loading-stage copy while a generation is in flight. Stages
  // are time-anchored to the start of `generating`; on completion the
  // stage resets so the next run starts fresh.
  useEffect(() => {
    if (!generating) {
      setLoadingStage(0)
      return
    }
    const startedAt = Date.now()
    setLoadingStage(0)
    const tick = () => {
      const elapsed = Date.now() - startedAt
      let idx = 0
      for (let i = 0; i < LOADING_STAGES.length; i++) {
        if (elapsed >= LOADING_STAGES[i].at_ms) idx = i
      }
      setLoadingStage(idx)
    }
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [generating])

  // Reset the evidence drawer whenever the active idea changes — without
  // this, switching slides while evidence is open animates two layouts at
  // once and looks janky on slow devices (notably Capacitor Android).
  useEffect(() => { setShowEvidence(false); setReasonFor(null) }, [ideas])
  // Close the reason picker when the user flips to another stacked idea.
  useEffect(() => { setReasonFor(null) }, [activeIndex])

  const generate = useCallback(async (scope: 'project' | 'hour' = 'project') => {
    if (generating) return
    setGenerating(true)
    setError(null)
    haptic.medium()
    try {
      // Server short-circuits to the queue when one exists (instant); only
      // hits the LLM when the queue is empty. Fast path is ~10s; allow 40s
      // so a slightly slow tail doesn't abort. The hour scope never
      // short-circuits — it always generates a fresh one-hour thing.
      const res = await api.post(
        'utilities?resource=generate-project-ideas',
        { ...(scope === 'hour' ? { scope } : {}) },
        // Full-history corpus on a thinking model is genuinely slow on a
        // cold press; the server budget is ~66s. Paid once — the next
        // press is instant from the pending queue.
        { timeout: 75_000 },
      ) as GenerateResponse
      if (!res.ideas || res.ideas.length === 0) {
        if (res.reason === 'insufficient_data') {
          const have = typeof res.signal_count === 'number' ? res.signal_count : 0
          setInsufficientSignals(have)
        } else {
          setError('Nothing ripe right now. Capture a thought and try again.')
        }
        return
      }
      setInsufficientSignals(null)
      // POST already returns the inserted rows — use them directly to
      // skip the GET round-trip and expand the card immediately. Full
      // replace, shared with TodaysAnswerCard's chips.
      useProjectIdeasStore.getState().setIdeas(res.ideas.slice(0, 3))
      setActiveIndex(0)
      setExpanded(true)
    } catch (err) {
      // The apiClient throws ApiError with .status === 429 on cooldown.
      const e = err as { status?: number; message?: string; details?: { retry_after_ms?: number; message?: string } }
      if (e?.status === 429) {
        const retryS = Math.ceil((e.details?.retry_after_ms ?? 60_000) / 1000)
        setError(e.details?.message ?? `Just generated — try again in ~${retryS}s.`)
      } else {
        // Don't leak raw DB / stack messages into the UI. Anything we can't
        // classify reads as a generic "try again" line.
        setError("Couldn't suggest one right now — try again in a moment.")
      }
    } finally {
      setGenerating(false)
    }
  }, [generating])

  const dismissIdea = useCallback(async (idea: ProjectIdea, reason?: string) => {
    if (pendingFeedback === idea.id) return
    setPendingFeedback(idea.id)
    setReasonFor(null)
    haptic.medium()
    try {
      await api.post('utilities?resource=project-ideas-feedback', {
        id: idea.id,
        status: 'rejected',
        // The reason is fed straight into the next idea prompt, so the
        // same shape doesn't come back. Omitted when they just tap "not
        // for me" without picking one.
        ...(reason ? { feedback: reason } : {}),
      })
      // Drop the rejected idea from the shared deck (TodaysAnswerCard's
      // chips lose it too) and collapse back to the button. If the queue
      // still has more, the button will show "unlock" again; if not,
      // it'll show "suggest a project."
      useProjectIdeasStore.getState().removeIdea(idea.id)
      setActiveIndex(0)
      setExpanded(false)
      setShowEvidence(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save feedback')
    } finally {
      setPendingFeedback(null)
    }
  }, [pendingFeedback])

  // Plain-English reasons. Each one is useful as feedback the model can
  // act on next time — no jargon, no analyst voice.
  const REJECT_REASONS = [
    'Not my thing',
    'Too vague',
    'Already doing this',
    'Bad timing',
  ]

  // Save = commit. The idea becomes a real active project (so it lands at
  // the top of the projects section — new projects sort by last_active),
  // is marked 'built' server-side so it leaves the pending queue and is
  // never suggested again, and drops out of the local deck.
  const saveIdea = useCallback(async (idea: ProjectIdea, asIdea = false) => {
    if (pendingFeedback === idea.id) return
    setPendingFeedback(idea.id)
    haptic.medium()
    try {
      await createProjectFromIdea(idea, createProject, { asIdea })
      setActiveIndex(0)
      setExpanded(false)
      setShowEvidence(false)
      addToast(
        asIdea
          ? {
              title: 'Kept as an idea',
              description: `"${idea.title}" is in Ideas — no pressure.`,
              variant: 'success',
            }
          : {
              title: 'Saved to projects',
              description: `"${idea.title}" is at the top of your projects.`,
              variant: 'success',
            },
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this idea')
    } finally {
      setPendingFeedback(null)
    }
  }, [pendingFeedback, createProject, addToast])

  const active = ideas[activeIndex] ?? null
  const evidenceCount = useMemo(() => active?.evidence?.length ?? 0, [active])
  const mode = useMemo(() => active ? deriveMode(active) : null, [active])

  // A baked resurrection sitting in the queue. When present we replace the
  // quiet "suggest a project" pill with an assertive teaser, and open
  // straight to it instead of the rank-0 idea.
  const resurrectionIndex = useMemo(
    () => ideas.findIndex(
      i => i.mode === 'read' &&
        (i.shape === 'reshape' || i.shape === 'recent_forgotten') &&
        (i.confidence ?? 0) >= RESURRECTION_MIN_CONFIDENCE,
    ),
    [ideas],
  )
  const resurrection = resurrectionIndex >= 0 ? ideas[resurrectionIndex] : null

  // Click handler for the collapsed button. Either reveals a queued idea
  // (instant, no API call) or kicks off generation (~10s) when the queue
  // is empty. The post above already short-circuits on the server when a
  // pending row exists, so calling generate() always does the right thing
  // — but we can avoid even the round-trip when the deck is already
  // populated client-side.
  const reveal = useCallback(async () => {
    if (generating) return
    haptic.medium()
    if (ideas.length > 0) {
      setExpanded(true)
      // Open straight to a baked resurrection when one's waiting; otherwise
      // the rank-0 idea.
      setActiveIndex(resurrectionIndex >= 0 ? resurrectionIndex : 0)
      return
    }
    await generate()
  }, [generating, ideas.length, generate, resurrectionIndex])

  // `startExpanded` opens the deck without going through the button, so
  // nothing was ever asking for an idea: `expanded` flipped true, the
  // queue was empty, `active` stayed null, and every render branch below
  // was false — a dead button and 260px of nothing. It runs the same
  // reveal the button does now.
  //
  // Gated on `loaded` rather than firing at mount, because the queue fetch
  // is still in flight then: revealing early would read an empty deck and
  // burn an LLM call generating an idea that was already baked and waiting.
  const ideasLoaded = useProjectIdeasStore(s => s.loaded)
  const autoRevealed = useRef(false)
  useEffect(() => {
    if (!startExpanded || autoRevealed.current || !ideasLoaded) return
    autoRevealed.current = true
    if (ideas.length > 0) {
      setActiveIndex(resurrectionIndex >= 0 ? resurrectionIndex : 0)
      return
    }
    void generate()
  }, [startExpanded, ideasLoaded, ideas.length, generate, resurrectionIndex])

  // The hour door. Unlike reveal(), it never opens the queued deck — the
  // user asked for a fresh one-hour thing, so it always generates one
  // (the server skips the queue short-circuit for scope='hour').
  const revealHour = useCallback(async () => {
    if (generating) return
    await generate('hour')
  }, [generating, generate])

  return (
    <section className="relative">
      {/* Container collapses tight when the user hasn't asked for an idea
          yet — the surface is a button, not a hero. Expands when an idea
          is being viewed or generated. */}
      <div className={`relative px-2 sm:px-6 ${expanded || generating ? 'py-8 sm:py-10 min-h-[260px]' : 'py-1'}`}>
        {loading && (
          <div className="flex items-center justify-center py-1">
            <span
              className="text-[11px] uppercase tracking-[0.14em] italic"
              style={{ color: 'var(--mut)' }}
            >
              checking your queue…
            </span>
          </div>
        )}

        {/* Collapsed state. Normally a quiet "suggest a project" pill —
            nothing surfaces uninvited. The ONE exception is a baked
            resurrection (a dormant project worth waking up): that earns a
            louder, rose-tinted door because it's the rarest thing the
            harness does and the easiest to miss behind a generic pill. */}
        {!loading && !expanded && !generating && resurrection && (
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={reveal}
              className="group inline-flex items-center gap-2.5 px-4 py-2.5 rounded-full transition-all"
              style={{
                background: 'rgba(244, 114, 182, 0.12)',
                color: 'var(--brand-text-primary)',
                border: '1px solid rgba(244, 114, 182, 0.32)',
              }}
            >
              <span aria-hidden className="text-[13px] leading-none" style={{ color: 'rgb(244, 114, 182)' }}>◈</span>
              <span className="text-[11.5px] tracking-wide">there's a project worth picking back up</span>
            </button>
          </div>
        )}

        {!loading && !expanded && !generating && !resurrection && (
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={reveal}
              className="group inline-flex items-center gap-2.5 px-4 py-2 rounded-full transition-all"
              style={{
                background: 'rgba(var(--brand-primary-rgb), 0.08)',
                color: 'var(--brand-text-secondary)',
                border: '1px solid rgba(var(--brand-primary-rgb), 0.18)',
              }}
            >
              <span
                aria-hidden
                className="text-[12px] leading-none opacity-80"
                style={{ fontFamily: 'var(--brand-font-body)' }}
              >
                ✦
              </span>
              <span className="text-[11.5px] tracking-wide">
                suggest a project
              </span>
            </button>
            {/* The low-commitment door. Some nights a suggested project is
                too big an ask — this hands back ONE thing done start to
                finish in a single hour, nothing owed tomorrow. */}
            <button
              type="button"
              onClick={revealHour}
              className="group inline-flex items-center gap-2 px-3 py-1.5 rounded-full transition-colors hover:text-[var(--txt)]"
              style={{ color: 'var(--mut)' }}
            >
              <span aria-hidden className="text-[11px] leading-none">◷</span>
              <span className="text-[11px] tracking-wide">or do a self-contained hour</span>
            </button>
            {insufficientSignals !== null ? (
              <p className="text-[11px] italic" style={{ color: 'var(--mut)' }}>
                {insufficientSignals} signal{insufficientSignals === 1 ? '' : 's'} captured — needs 8 to find patterns
              </p>
            ) : error ? (
              <p className="text-[11px] italic" style={{ color: 'var(--mut)' }}>{error}</p>
            ) : null}
          </div>
        )}

        {generating && (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            {/* Slow shimmer rule — visual anchor while we wait. The
                background gradient cycles ~3s and the rule itself is
                offset to feel like a wave rolling across the surface. */}
            <div
              className="relative w-48 h-[2px] overflow-hidden mb-8"
              style={{ background: 'rgba(var(--brand-primary-rgb), 0.12)' }}
            >
              <motion.div
                className="absolute top-0 left-0 h-full w-1/3"
                style={{
                  background: 'linear-gradient(90deg, transparent, rgb(var(--brand-primary-rgb)), transparent)',
                }}
                animate={{ x: ['-100%', '300%'] }}
                transition={{ duration: 2.4, ease: 'easeInOut', repeat: Infinity }}
              />
            </div>

            {/* Cross-fade the staged copy as elapsed time crosses each
                threshold. The list of stages is defined alongside the
                component so it's easy to tune. */}
            <div className="relative h-6 mb-2 w-full max-w-xs">
              <AnimatePresence mode="wait">
                <motion.p
                  key={loadingStage}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.5, ease: 'easeOut' }}
                  className="absolute inset-0 text-[12px] uppercase tracking-[0.14em] italic"
                  style={{ color: 'var(--brand-text-muted)' }}
                >
                  {LOADING_STAGES[loadingStage]?.line ?? LOADING_STAGES[0].line}…
                </motion.p>
              </AnimatePresence>
            </div>

            <p
              className="text-[11px] tracking-[0.1em] uppercase mt-1"
              style={{ color: 'var(--mut)' }}
            >
              A few seconds.
            </p>
          </div>
        )}

        {/* Expanded, done loading, and still nothing to show. Every branch
            above was false here, so the panel rendered an empty 260px box
            — the "suggest a project button doesn't do anything" bug. Say
            which of the three real reasons it is, and give a way on. */}
        {!loading && !generating && expanded && !active && (
          <div className="flex flex-col items-center gap-3 text-center">
            <p className="text-[13px] leading-snug" style={{ color: 'var(--brand-text-secondary)' }}>
              {insufficientSignals !== null
                ? `Not enough to go on yet — ${insufficientSignals} thing${insufficientSignals === 1 ? '' : 's'} captured, it needs 8 to find a pattern.`
                : error
                  ? error
                  : "Nothing came back this time."}
            </p>
            {insufficientSignals !== null ? (
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event('openVoiceCapture'))}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full transition-all"
                style={{
                  background: 'var(--peach)',
                  color: '#11152a',
                  border: '1.5px solid #11152a',
                }}
              >
                <span className="text-[12.5px] font-semibold">Capture a thought</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => { void generate() }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full transition-all"
                style={{
                  background: 'rgba(var(--brand-primary-rgb), 0.08)',
                  color: 'var(--brand-text-secondary)',
                  border: '1px solid rgba(var(--brand-primary-rgb), 0.18)',
                }}
              >
                <span className="text-[11.5px] tracking-wide">Try again</span>
              </button>
            )}
          </div>
        )}

        {!loading && !generating && expanded && active && (() => {
          // Mode-specific visual identity. Falls back to brand cyan if mode
          // can't be derived (rare — only on legacy ideas without evidence).
          const visual = mode ? MODE_VISUAL[mode] : { glyph: '✦', accentRgb: 'var(--brand-primary-rgb)', eyebrow: 'for you' }
          const accent = visual.accentRgb
          const glyph = visual.glyph
          return (
          <div className="max-w-2xl mx-auto">
            <AnimatePresence mode="wait">
              <motion.article
                key={active.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.45, ease: 'easeOut' }}
                className="relative"
              >
                {/* Eyebrow — one quiet line naming what kind of note this is
                    ("you set this down", "a new idea taking shape", …).
                    Mode-tinted so each idea still reads as a distinct kind of
                    correspondence, but without a heavy masthead. */}
                <div className="relative flex items-center gap-2 mb-5">
                  <span
                    aria-hidden
                    className="text-[13px] leading-none flex-shrink-0"
                    style={{ color: `rgb(${accent})`, fontFamily: 'var(--brand-font-body)' }}
                  >
                    {glyph}
                  </span>
                  <span
                    className="text-[11px] uppercase tracking-[0.14em] font-semibold flex-1 truncate"
                    style={{ color: `rgb(${accent})`, opacity: 0.85 }}
                  >
                    {visual.eyebrow}
                  </span>
                  {ideas.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setActiveIndex(i => (i + 1) % ideas.length)}
                      aria-label={`Next idea (${activeIndex + 1} of ${ideas.length})`}
                      className="text-[11px] font-mono tabular-nums tracking-[0.08em] px-2 py-0.5 rounded-full flex-shrink-0 transition-opacity opacity-70 hover:opacity-100"
                      style={{
                        color: `rgb(${accent})`,
                        background: `rgba(${accent}, 0.1)`,
                        border: `1px solid rgba(${accent}, 0.25)`,
                      }}
                    >
                      {activeIndex + 1} / {ideas.length}
                    </button>
                  )}
                  {(active.status === 'saved' || active.status === 'rejected' || active.status === 'built') && (
                    <span
                      className="text-[11px] tracking-[0.14em] uppercase font-medium px-2 py-1 rounded-full flex-shrink-0"
                      style={{
                        color: `rgb(${accent})`,
                        background: `rgba(${accent}, 0.1)`,
                        border: `1px solid rgba(${accent}, 0.25)`,
                      }}
                    >
                      {active.status}
                    </span>
                  )}
                  {onClose && (
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label="Close"
                      className="flex-shrink-0 opacity-40 hover:opacity-90 transition-opacity"
                      style={{ color: 'var(--brand-text-muted)' }}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* Read mode — the pattern is the hero insight. The project
                    title right below is the natural "so do this". */}
                {mode === 'read' && active.pattern && (
                  <p
                    className="relative text-[21px] sm:text-[26px] leading-[1.28] italic mb-5"
                    style={{
                      color: 'var(--brand-text-primary)',
                      fontFamily: 'var(--brand-font-body)',
                      fontWeight: 400,
                      letterSpacing: '-0.015em',
                      textWrap: 'balance',
                    }}
                  >
                    {active.pattern}
                  </p>
                )}

                {/* Title — the project. */}
                <h3
                  className={`relative leading-[1.1] mb-4 ${mode === 'read' ? 'text-[20px] sm:text-[24px]' : 'text-[26px] sm:text-[34px]'}`}
                  style={{
                    color: 'var(--brand-text-primary)',
                    fontFamily: 'var(--brand-font-body)',
                    fontWeight: 500,
                    letterSpacing: '-0.02em',
                    textWrap: 'balance',
                  }}
                >
                  {active.title}
                </h3>

                {/* Pitch — what it is, plain prose. */}
                <p
                  className="relative text-[15.5px] sm:text-[16.5px] leading-[1.65] mb-6"
                  style={{
                    color: 'var(--brand-text-primary)',
                    fontFamily: 'var(--brand-font-body)',
                    fontWeight: 400,
                    opacity: 0.92,
                    textWrap: 'pretty',
                  }}
                >
                  {active.pitch}
                </p>

                {/* Why now — one quiet line, not a monument. text-wrap:
                    pretty (same fix as the reader, ReaderPage.tsx) keeps
                    the last line from stranding a single hanging word. */}
                <p
                  className="relative text-[14px] sm:text-[15px] leading-[1.6] mb-7 italic"
                  style={{
                    color: 'var(--brand-text-secondary)',
                    fontFamily: 'var(--brand-font-body)',
                    textWrap: 'pretty',
                  }}
                >
                  {/* On its own line. Inline, the tracked-out label ate the
                      first line and left the italic sentence wrapping around
                      it with a word stranded on the last line. */}
                  <span
                    className="not-italic block mb-1 text-[11px] uppercase tracking-[0.14em] font-semibold"
                    style={{ color: 'var(--mut)' }}
                  >
                    why now
                  </span>
                  {active.why_now}
                </p>

                {/* The ingredients, up front. A collision is only a revelation
                    if you can see what was put next to what -- "Oscar's first
                    birthday" beside "willow carving" -- so the two or three
                    things it was made from sit on the card, not behind a link. */}
                {(() => {
                  const parts = Array.from(new Set((active.evidence ?? []).map(e => e.label).filter(Boolean))).slice(0, 3)
                  if (parts.length < 2) return null
                  return (
                    <p className="relative mb-5 text-[13px] leading-snug" style={{ color: 'var(--brand-text-secondary)' }}>
                      <span className="text-[11px] uppercase tracking-[0.14em] font-semibold mr-2" style={{ color: `rgb(${accent})` }}>
                        made from
                      </span>
                      {parts.join(' + ')}
                    </p>
                  )
                })()}

                {/* Your move — the one emphasised block, because it's the
                    concrete first action. Flat fill, no gradient — the
                    accent still marks it as "the" block without the card
                    reading as a stack of separately-lit panels. */}
                <div
                  className="relative mb-8 p-4 sm:p-5 rounded-2xl"
                  style={{
                    background: `rgba(${accent}, 0.06)`,
                    border: `1px solid rgba(${accent}, 0.18)`,
                  }}
                >
                  <span
                    className="block text-[11px] uppercase tracking-[0.14em] mb-2 font-semibold"
                    style={{ color: `rgb(${accent})` }}
                  >
                    {/* Craft ideas are asked for a first step under ten minutes (craft-subject.ts). */}
                    {active.why_now?.startsWith('A one-off') ? 'first ten minutes' : 'your move'}
                  </span>
                  <p
                    className="text-[15.5px] sm:text-[17px] leading-[1.45] font-medium"
                    style={{
                      color: 'var(--brand-text-primary)',
                      fontFamily: 'var(--brand-font-body)',
                    }}
                  >
                    {active.next_step}
                  </p>
                </div>

                {evidenceCount > 0 && (
                  <div className="relative flex justify-center mb-2">
                    <button
                      type="button"
                      onClick={() => setShowEvidence(s => !s)}
                      className="text-[11px] tracking-[0.14em] uppercase transition-colors hover:text-[var(--txt)]"
                      style={{ color: 'var(--mut)' }}
                    >
                      {showEvidence
                        ? '— hide signals —'
                        : `— ${evidenceCount === 1 ? 'see the signal' : `see all ${evidenceCount} signals`} —`}
                    </button>
                  </div>
                )}

                <AnimatePresence>
                  {showEvidence && (
                    <motion.ul
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.3 }}
                      className="relative mt-5 space-y-3 overflow-hidden"
                    >
                      {(active.evidence ?? []).map((e, i) => {
                        const isProjectLink = (e.kind === 'project' || e.kind === 'project_dormant') && Boolean(e.source_id)
                        const content = (
                          <>
                            <span className="block text-[11px] uppercase tracking-[0.14em] mb-0.5" style={{ color: 'var(--mut)' }}>
                              {KIND_LABEL[e.kind] ?? e.kind} · {e.label}{e.date ? ` · ${e.date}` : ''}
                            </span>
                            {e.excerpt && (
                              <span
                                className="block italic"
                                style={{ fontFamily: 'var(--brand-font-body)', color: 'var(--brand-text-secondary)' }}
                              >
                                “{e.excerpt}”
                              </span>
                            )}
                          </>
                        )
                        return (
                          <li
                            key={`${e.source_id}-${i}`}
                            className="text-[12.5px] leading-[1.55]"
                            style={{ color: 'var(--mut)' }}
                          >
                            {isProjectLink ? (
                              <Link
                                to={`/projects/${e.source_id}`}
                                className="block rounded-lg -mx-2 px-2 py-1 transition-colors hover:bg-[var(--raised)]"
                              >
                                {content}
                              </Link>
                            ) : content}
                          </li>
                        )
                      })}
                    </motion.ul>
                  )}
                </AnimatePresence>

                {/* Action row — two choices only: dismiss (ghost) and save
                    (filled, mode-tinted CTA). Save commits the idea to the
                    projects section; there's no separate "building it". */}
                <div
                  className="relative mt-10 pt-5 flex items-center gap-2 flex-wrap"
                  style={{ borderTop: `1px solid rgba(${accent}, 0.12)` }}
                >
                  {reasonFor === active.id ? (
                    // One-tap reason picker. Tapping a chip rejects with
                    // that reason; "just not for me" rejects with none.
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {REJECT_REASONS.map(reason => (
                        <button
                          key={reason}
                          type="button"
                          onClick={() => dismissIdea(active, reason)}
                          disabled={pendingFeedback === active.id}
                          className="px-3 py-1.5 rounded-full text-[11px] tracking-wide transition-colors hover:text-[var(--txt)] disabled:opacity-30"
                          style={{ color: 'var(--mut)', border: `1px solid rgba(${accent}, 0.25)` }}
                        >
                          {reason}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => dismissIdea(active)}
                        disabled={pendingFeedback === active.id}
                        className="px-3 py-1.5 rounded-full text-[11px] tracking-wide transition-colors hover:text-[var(--txt)] disabled:opacity-30"
                        style={{ color: 'var(--mut)' }}
                      >
                        just not for me
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setReasonFor(active.id)}
                      disabled={pendingFeedback === active.id}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-[11px] tracking-wide transition-colors hover:text-[var(--txt)] disabled:opacity-30"
                      style={{ color: 'var(--mut)' }}
                      title="Not for me"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>not for me</span>
                    </button>
                  )}

                  <span className="flex-1" aria-hidden />

                  <button
                    type="button"
                    onClick={() => saveIdea(active, true)}
                    disabled={pendingFeedback === active.id}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[12px] font-medium tracking-wide transition-all disabled:opacity-60"
                    style={{
                      color: 'var(--brand-text-primary)',
                      border: `1px solid rgba(${accent}, 0.35)`,
                    }}
                    title="Keep in Ideas as a building block — no pressure"
                  >
                    <span>keep as idea</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => saveIdea(active, false)}
                    disabled={pendingFeedback === active.id}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[12px] font-bold tracking-wide transition-all disabled:opacity-60"
                    style={{
                      color: 'var(--brand-bg)',
                      background: `rgb(${accent})`,
                    }}
                    title="Start as an active project"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    <span>{pendingFeedback === active.id ? 'saving…' : 'start'}</span>
                  </button>
                </div>

                {error && (
                  <p className="relative text-xs mt-4 italic text-center" style={{ color: 'var(--brand-text-secondary)' }}>{error}</p>
                )}
              </motion.article>
            </AnimatePresence>
          </div>
          )
        })()}
      </div>
    </section>
  )
}
