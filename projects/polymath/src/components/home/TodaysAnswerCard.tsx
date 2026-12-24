/**
 * TodaysAnswerCard — the home page's two-sided card.
 *
 * Top half: something to think about while you're NOT working — the standing
 * question (StandingQuestion). Bottom half: the project in play, what it
 * keeps in mind (or its one next move), your last note in your own words, and
 * one button: Update. Say where you got to; it is kept on the project and
 * the lines or the move follow it. There is no timer and no session screen:
 * a long project (the book) is read off its lines, a one-off (a coaster) off
 * its next move, and both are moved on the same way.
 *
 * Changing project is the "everything else" row underneath (tap a project
 * to look; the arrow puts it on this card). "Suggest a project" lives once,
 * at the end of that row.
 */

import { CoverImg } from '../projects/CoverImg'
import { useEffect, useRef, useState } from 'react'
import { Headphones, Leaf, Loader2, Mic, Plus, Sparkles, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { loadSampleStudio } from '../../lib/sampleStudio'
import {
  useProjectStore,
  usePriorityProject,
  useFocusProject,
} from '../../stores/useProjectStore'
import { useHomeAnswerStore } from '../../stores/useHomeAnswerStore'
import { formatRelativeTime, KeepGoingEmpty } from './KeepGoingEmpty'
import { StandingQuestion } from './StandingQuestion'
import { MoveTweak } from './MoveTweak'
import { useMoveStore, readStoredMove } from '../../stores/useMoveStore'
import { splitDoneWhen } from '../../lib/moveText'
import { haptic } from '../../utils/haptics'
import { projectShape, nextPart } from '../../lib/projectShape'
import { projectRhythm } from '../../lib/projectRhythm'
import { mayNag } from '../../lib/projectStage'
import { noticedFor } from '../../lib/projectBrief'
import { UpdateSheet } from '../projects/UpdateSheet'
import { AddMadeSheet } from '../made/AddMadeSheet'
import { unitOf } from '../made/MadeShelf'
import { ProjectDossierSheet, type DossierSheetMode, type ProjectDossier } from '../projects/ProjectDossierSheet'
import { useProjectPastel, projectPhoto } from '../../hooks/useProjectPastel'
import { useProjectCover } from '../../hooks/useProjectCover'
import { MediumRisographMotif } from '../ui/MediumRisographMotif'
import { api } from '../../lib/apiClient'

interface HomeBenchSummary {
  walkNotes: number
  fuelCount: number
}

interface HomeSpark {
  prompt: string
  minutes: number
  material: string
}

const benchCache = new Map<string, { at: number; data: HomeBenchSummary }>()

export function TodaysAnswerCard({ hideStandingQuestion = false }: { hideStandingQuestion?: boolean } = {}) {
  const navigate = useNavigate()
  const projects = useProjectStore(s => s.projects)
  const projectsLoading = useProjectStore(s => s.loading)
  const projectsInitialized = useProjectStore(s => s.initialized)
  const priorityProject = usePriorityProject()

  const focusProject = useFocusProject()
  const noteThumb = projectPhoto(focusProject ?? null)
  const coverUrl = useProjectCover(focusProject, noteThumb)
  const pastel = useProjectPastel(focusProject ?? { title: '' }, coverUrl)

  // Drop the override the moment the REAL priority changes to something
  // else — without this, a chip pick from earlier in the session would
  // keep winning forever even after starring a different project
  // elsewhere in the app, since the override always took precedence.
  const priorityProjectId = priorityProject?.id ?? null
  const prevPriorityIdRef = useRef<string | null>(priorityProjectId)
  useEffect(() => {
    if (prevPriorityIdRef.current !== null && prevPriorityIdRef.current !== priorityProjectId) {
      useHomeAnswerStore.getState().clearOverride()
    }
    prevPriorityIdRef.current = priorityProjectId
  }, [priorityProjectId])

  const [updateOpen, setUpdateOpen] = useState(false)
  const [addingMade, setAddingMade] = useState(false)
  const [dossierSheet, setDossierSheet] = useState<DossierSheetMode | null>(null)
  // "Not this — change it" opens too big / wrong thing right here.
  const [tweaking, setTweaking] = useState(false)
  const [loadingSample, setLoadingSample] = useState(false)
  const [bench, setBench] = useState<HomeBenchSummary | null>(null)
  const [spark, setSpark] = useState<HomeSpark | null>(null)
  const [sparkLoading, setSparkLoading] = useState(false)

  // Quietly load studio bench count (zero LLM cost, 2-min cache) so walk notes waiting meet you on Home.
  const focusId = focusProject?.id ?? null
  useEffect(() => {
    setSpark(null)
    setTweaking(false)
    if (!focusId) { setBench(null); return }
    const hit = benchCache.get(focusId)
    if (hit && Date.now() - hit.at < 120_000) {
      setBench(hit.data)
      return
    }
    let live = true
    api.get(`utilities?resource=studio-bench&project_id=${encodeURIComponent(focusId)}`)
      .then((res) => {
        if (!live) return
        const r = res as { sinceLast?: unknown[]; fuel?: unknown[] } | null
        const summary: HomeBenchSummary = {
          walkNotes: Array.isArray(r?.sinceLast) ? r.sinceLast.length : 0,
          fuelCount: Array.isArray(r?.fuel) ? r.fuel.length : 0,
        }
        benchCache.set(focusId, { at: Date.now(), data: summary })
        setBench(summary)
      })
      .catch(() => { if (live) setBench(null) })
    return () => { live = false }
  }, [focusId])

  const requestSpark = async () => {
    if (!focusId || sparkLoading) return
    setSparkLoading(true)
    try {
      const res = await api.post('utilities?resource=studio-spark', { project_id: focusId }, { timeout: 15_000 }) as { spark?: HomeSpark }
      if (res?.spark) setSpark(res.spark)
    } catch {
      // Non-fatal; user can retry
    } finally {
      setSparkLoading(false)
    }
  }

  // A project with neither lines nor a move yet gets its first move written
  // as the card shows it, so there is never a button that has to go and make
  // one. (An answered fork or a note moves it on from there.)
  const loadMove = useMoveStore(s => s.loadMove)
  const askedFor = useRef<string | null>(null)
  useEffect(() => {
    if (!focusProject || askedFor.current === focusProject.id) return
    if (readStoredMove(focusProject.metadata, focusProject.last_closeout_text)) return
    askedFor.current = focusProject.id
    void loadMove(focusProject.id)
  }, [focusProject, loadMove])

  // Nothing starred, nothing recently touched. Genuinely brand new (no
  // projects at all) points at capture instead of an empty projects list;
  // otherwise the generic "nothing active" empty state.
  if (!focusProject) {
    // Mid-first-load there are no projects yet because none have arrived,
    // not because none exist — a returning user opening on a new device
    // was told "nothing here yet" for as long as the fetch took. Say
    // nothing until it lands.
    if (projects.length === 0 && (projectsLoading || !projectsInitialized)) {
      return (
        <div
          className="glass-card-subtle p-5 h-[132px]"
          aria-hidden
        />
      )
    }
    if (projects.length === 0) {
      return (
        <div className="space-y-5">
          {!hideStandingQuestion && <StandingQuestion />}
          <KeepGoingEmpty
            message="No project needed. Drop a thought from your day — or start something small whenever the mood hits."
            actionLabel="Drop a thought"
            onAction={() => window.dispatchEvent(new Event('openVoiceCapture'))}
            secondaryLabel={loadingSample ? 'Loading sample…' : 'Load a sample project'}
            secondaryDisabled={loadingSample}
            onSecondaryAction={async () => {
              setLoadingSample(true)
              try { await loadSampleStudio() } finally { setLoadingSample(false) }
            }}
          />
        </div>
      )
    }
    // Projects exist, but none is in motion (all finished or put away).
    // Nothing to press Go on, so say so plainly and point at the way in.
    return (
      <div className="space-y-5">
        {!hideStandingQuestion && <StandingQuestion />}
        <KeepGoingEmpty
          message="Nothing in motion right now. Capture a thought, or pick something from Projects."
          actionLabel="Capture a thought"
          onAction={() => window.dispatchEvent(new Event('openVoiceCapture'))}
          secondaryLabel="Open Projects"
          onSecondaryAction={() => navigate('/projects')}
        />
      </div>
    )
  }

  // Re-entry playback — the user's own words from the end of the last
  // session. This is the line that makes a cold project cheap to restart,
  // so it outranks any generated plan text when it exists.
  //
  // Only when it's actually a path, though. "Done." and "good session" are
  // acknowledgements, and showing one as the whole answer meant a project
  // with a real next step on its list said nothing about it. Same 25-char
  // floor the briefing uses to decide an exit note is worth planning from
  // (MIN_USEFUL_EXIT_NOTE in api/_lib/session-briefing.ts — repeated
  // rather than imported, since shipped src/ never reaches into api/_lib).
  const MIN_USEFUL_CLOSEOUT = 15
  const closeout = focusProject.last_closeout_text?.trim() || null
  const reEntry = closeout && closeout.length >= MIN_USEFUL_CLOSEOUT ? closeout : null

  // The one next move, written when the last session ended
  // (api/_lib/next-move.ts) and cached on the project, so it's on the card
  // the instant the app opens. The same move the session opens with --
  // home never promises one thing and the session another.
  const studioMode = (focusProject.metadata as { studio_mode?: string } | null | undefined)?.studio_mode === 'composting'
    ? 'composting'
    : 'studio'
  const isComposting = studioMode === 'composting'
  const unit = unitOf(focusProject)

  const storedMove = isComposting ? null : readStoredMove(focusProject.metadata, focusProject.last_closeout_text)
  const nextMove = storedMove?.kind === 'move' ? splitDoneWhen(storedMove.text) : null
  const fork = storedMove?.kind === 'fork' ? storedMove.text : null

  const shape = projectShape(focusProject)
  // A big project's next row to tick ("Chapter 2"), never a count.
  const upNext = !isComposting && shape === 'big' ? nextPart(focusProject.metadata) : null

  const lastTouched = focusProject.last_active || focusProject.updated_at || null
  const dormancyDays = lastTouched
    ? Math.floor((Date.now() - new Date(lastTouched).getTime()) / 86_400_000)
    : 0
  const rhythm = projectRhythm(focusProject)
  const formattedLastTouched = lastTouched
    ? new Date(lastTouched).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
    : null
  const dormancyLabel = isComposting || !mayNag(focusProject) || rhythm === 'slow_burn' ? null
    : dormancyDays >= 28
    ? 'Pick back up'
    : dormancyDays >= 7 && formattedLastTouched
    ? `Last touched ${formattedLastTouched}`
    : null

  // One focused readout under the title: up next, next move, fork, or where you left off.
  const label = 'text-[11px] font-medium uppercase tracking-[0.14em] mb-1.5'
  const muted = { color: 'var(--brand-text-muted)' }
  const readout = upNext ? (
    <>
      <p className={label} style={muted}>up next</p>
      <p className="type-lead">{upNext}</p>
      {reEntry && <p className="text-[13px] mt-2 line-clamp-2 leading-snug text-[#343a63]">You stopped with “{reEntry}”</p>}
    </>
  ) : nextMove ? (
    <>
      <p className={label} style={muted}>next move</p>
      <p className="type-lead">{nextMove.move}</p>
      {nextMove.doneWhen && <p className="text-[13px] mt-1" style={muted}>{nextMove.doneWhen}</p>}
    </>
  ) : fork ? (
    <>
      <p className={label} style={muted}>first, decide</p>
      <p className="type-lead">{fork}</p>
    </>
  ) : reEntry ? (
    <>
      <p className={label} style={muted}>where you left off</p>
      <p className="type-lead line-clamp-3">“{reEntry}”</p>
    </>
  ) : null

  const photoUrl = coverUrl

  // Show the Update "Noticed" line as a quiet footnote on Home when written within the last 3 days.
  const noticedText = noticedFor(focusProject.metadata, focusProject.last_closeout_text)
  const noticedAt = (focusProject.metadata as { update_insight?: { at?: unknown } } | null | undefined)?.update_insight?.at
  const noticedMs = typeof noticedAt === 'string' ? Date.parse(noticedAt) : NaN
  const freshNoticed =
    noticedText && !Number.isNaN(noticedMs) && Date.now() - noticedMs <= 3 * 86_400_000
      ? noticedText
      : null

  const benchLine = bench && (bench.walkNotes > 0 || bench.fuelCount > 0)
    ? [
        bench.walkNotes > 0 ? `${bench.walkNotes} walk ${bench.walkNotes === 1 ? 'note' : 'notes'}` : null,
        bench.fuelCount > 0 ? `${bench.fuelCount} ${bench.fuelCount === 1 ? 'reference' : 'references'}` : null,
      ].filter(Boolean).join(' · ') + ' waiting on the bench'
    : null

  return (
    <div className="space-y-5">
      {!hideStandingQuestion && <StandingQuestion />}

      {/* MAKING NOW — Tactile folder-tab card with framed photo header or risograph Venn/wave print */}
      <div className="relative pt-3">
        <div
          className="riso-folder-tab on-pastel inline-flex items-center gap-1.5 px-3.5 py-1 rounded-t-xl border-[1.5px] border-b-0 border-[#11152a] font-mono text-[11px] font-bold uppercase tracking-[0.12em]"
          style={{ background: pastel.bg, color: '#11152a' }}
        >
          {isComposting ? (
            <>
              <Leaf size={11} aria-hidden="true" />
              <span>composting</span>
            </>
          ) : (
            <span>in the studio</span>
          )}
          {dormancyLabel && (
            <span className="text-[11px] font-medium" style={{ color: 'var(--mut)' }}>· {dormancyLabel}</span>
          )}
        </div>

        <div
          className="on-pastel rounded-b-[16px] rounded-tr-[16px] border-[1.5px] border-[#11152a] overflow-hidden"
          style={{
            background: pastel.bg,
            boxShadow: '3px 3px 0 #11152a',
          }}
        >
          <div className="relative">
            <button
              type="button"
              aria-label={`Open ${focusProject.title}`}
              onClick={() => navigate(`/projects/${focusProject!.id}`)}
              className="absolute inset-0 z-0 rounded-[14px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#11152a]"
            />
            {/* Framed photo header or risograph Venn/wave SVG print */}
            {photoUrl ? (
              <div className="relative z-10 pointer-events-none w-full border-b-[1.5px] border-[#11152a] overflow-hidden">
                <CoverImg src={photoUrl} alt={focusProject.title} frame={16 / 9} />
              </div>
            ) : (
              <div className="relative z-10 pointer-events-none w-full h-32 sm:h-36 border-b-[1.5px] border-[#11152a]/20 overflow-hidden">
                <MediumRisographMotif project={focusProject} />
              </div>
            )}

            <div className="relative z-10 pointer-events-none p-4 sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-display text-[26px] leading-[1.15] line-clamp-2 flex-1 text-[#11152a]" style={{ fontWeight: 600 }}>
                  {focusProject.title}
                </h3>
                <span
                  aria-hidden="true"
                  className="w-7 h-7 rounded-full border-[1.5px] border-[#11152a] bg-white/50 flex items-center justify-center text-[13px] font-bold text-[#11152a] shrink-0 mt-0.5"
                >
                  →
                </span>
              </div>
              {/* Only fresh work gets a day; "3 weeks ago" read as a nag (Katie, 18 Dec 2026). */}
              {(() => {
                const when = formatRelativeTime(focusProject.last_active || focusProject.updated_at)
                return when === 'today' || when === 'yesterday'
                  ? <p className="font-mono text-[11px] mt-1 mb-3.5 text-[#343a63]">{when}</p>
                  : <div className="mb-3.5" />
              })()}

              {readout && <div className={freshNoticed || benchLine ? 'mb-2.5' : 'mb-4'}>{readout}</div>}
              {freshNoticed && (
                <p
                  className="text-[12px] leading-snug mb-3 line-clamp-2"
                  style={{ color: 'var(--mut)' }}
                >
                  <span className="font-mono text-[11px] uppercase tracking-[0.08em] font-semibold mr-1.5">Noticed:</span>
                  {freshNoticed}
                </p>
              )}
              {benchLine && (
                <p className="text-[12px] font-medium mb-4 text-[#11152a]/80">
                  {benchLine} →
                </p>
              )}

              {(() => {
                const rawDossier = (focusProject.metadata as { dossier?: ProjectDossier } | null | undefined)?.dossier ?? null
                const hostQ = typeof rawDossier?.host_question === 'string' && rawDossier.host_question.trim() ? rawDossier.host_question.trim() : null
                if (!hostQ) return null
                return (
                  <button
                    type="button"
                    onClick={() => { haptic.light(); setDossierSheet('reply') }}
                    className="pointer-events-auto w-full text-left rounded-xl p-3 mb-4 space-y-1 transition-colors hover:bg-white/85"
                    style={{ background: 'rgba(255, 255, 255, 0.72)', border: '1px solid #11152a', color: '#11152a' }}
                  >
                    <span className="block text-[11px] font-mono font-bold uppercase tracking-wider inline-flex items-center gap-1.5">
                      <Headphones size={11} aria-hidden="true" /> Ana &amp; Cal asked
                    </span>
                    <span className="block text-[14px] font-medium leading-snug">“{hostQ}”</span>
                    <span className="block text-[12px] font-bold underline underline-offset-4">Reply in 15s →</span>
                  </button>
                )
              })()}

              {spark && (
                <div
                  className="pointer-events-auto rounded-xl p-3 mb-4 space-y-1.5"
                  style={{ background: 'rgba(255, 255, 255, 0.72)', border: '1px solid #11152a', color: '#11152a' }}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono font-bold uppercase tracking-wider">
                    <span>{spark.minutes}-min warm-up · {spark.material}</span>
                    <button
                      type="button"
                      aria-label="Dismiss warm-up"
                      onClick={() => setSpark(null)}
                      className="p-1 -m-1 opacity-70 hover:opacity-100"
                    >
                      <X size={13} />
                    </button>
                  </div>
                  <p className="text-[14px] font-medium leading-snug">{spark.prompt}</p>
                  <button
                    type="button"
                    onClick={() => { haptic.light(); setAddingMade(true) }}
                    className="text-[12px] font-bold underline underline-offset-4 min-h-[32px]"
                  >
                    Did it — drop {unit ? `a ${unit}` : 'it'} onto the timeline →
                  </button>
                </div>
              )}

              <div className="pointer-events-auto flex flex-wrap items-center gap-2">
                <button
                  onClick={() => { haptic.medium(); setUpdateOpen(true) }}
                  className="flex-shrink-0 px-4 min-h-[44px] rounded-[12px] font-bold text-[14px] flex items-center gap-2 bg-[#11152a] text-[#f1f2fa] border-[1.5px] border-[#11152a] shadow-[2px_2px_0_rgba(17,21,42,0.35)] transition-transform active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
                >
                  <Mic className="h-4 w-4" />
                  {!upNext && !nextMove && fork ? 'Answer it' : 'Say how it went'}
                </button>
                <button
                  type="button"
                  onClick={() => { haptic.light(); setAddingMade(true) }}
                  className="flex-shrink-0 px-3.5 min-h-[44px] rounded-[12px] font-semibold text-[13px] flex items-center gap-1.5 bg-white/60 text-[#11152a] border-[1.5px] border-[#11152a] transition-transform active:translate-x-[1px] active:translate-y-[1px]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Drop {unit ? `a ${unit}` : 'a piece'}
                </button>
                <button
                  type="button"
                  onClick={() => { haptic.light(); void requestSpark() }}
                  disabled={sparkLoading}
                  className="flex-shrink-0 px-3 min-h-[44px] rounded-[12px] font-medium text-[13px] flex items-center gap-1.5 text-[#11152a]/80 hover:text-[#11152a] disabled:opacity-50"
                >
                  {sparkLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
                  5-min spark
                </button>
                {!((focusProject.metadata as { dossier?: ProjectDossier } | null | undefined)?.dossier?.vision) && (
                  <button
                    type="button"
                    onClick={() => { haptic.light(); setDossierSheet('brief') }}
                    className="flex-shrink-0 px-3 min-h-[44px] rounded-[12px] font-medium text-[13px] flex items-center gap-1.5 text-[#11152a]/80 hover:text-[#11152a]"
                  >
                    <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
                    Brief the hosts
                  </button>
                )}
              </div>
              {!upNext && nextMove && (
                <div className="pointer-events-auto mt-1">
                  <button
                    onClick={() => setTweaking(t => !t)}
                    className="text-[12px] font-medium min-h-[36px] text-[#343a63] underline underline-offset-2 hover:text-[#11152a]"
                  >
                    {tweaking ? 'Keep this one' : 'Not this — change it'}
                  </button>
                  {tweaking && (
                    <div className="mt-2">
                      <MoveTweak projectId={focusProject.id} onClose={() => setTweaking(false)} />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      {updateOpen && <UpdateSheet project={focusProject} onClose={() => setUpdateOpen(false)} onAddMade={() => setAddingMade(true)} />}
      {addingMade && (
        <AddMadeSheet
          projectId={focusProject.id}
          projectTitle={focusProject.title}
          unit={unit}
          onAdded={() => {
            window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId: focusProject.id } }))
          }}
          onClose={() => setAddingMade(false)}
        />
      )}
      {dossierSheet && (
        <ProjectDossierSheet
          project={focusProject}
          mode={dossierSheet}
          existing={((focusProject.metadata as { dossier?: ProjectDossier } | null | undefined)?.dossier) ?? null}
          onSaved={() => {}}
          onClose={() => setDossierSheet(null)}
        />
      )}
    </div>
  )
}
