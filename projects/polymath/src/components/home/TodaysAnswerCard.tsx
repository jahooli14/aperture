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

import { useEffect, useRef, useState } from 'react'
import { Mic } from 'lucide-react'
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
import { readThemes } from '../../lib/projectThemes'
import { projectShape, nextPart } from '../../lib/projectShape'
import { projectRhythm, rhythmMeta } from '../../lib/projectRhythm'
import { mayNag } from '../../lib/projectStage'
import { UpdateSheet } from '../projects/UpdateSheet'
import { useProjectPastel, projectPhoto } from '../../hooks/useProjectPastel'
import { useProjectCover } from '../../hooks/useProjectCover'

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
  // "Not this — change it" opens too big / wrong thing right here.
  const [tweaking, setTweaking] = useState(false)
  const [loadingSample, setLoadingSample] = useState(false)

  // A project with neither lines nor a move yet gets its first move written
  // as the card shows it, so there is never a button that has to go and make
  // one. (An answered fork or a note moves it on from there.)
  const loadMove = useMoveStore(s => s.loadMove)
  const askedFor = useRef<string | null>(null)
  useEffect(() => {
    if (!focusProject || askedFor.current === focusProject.id) return
    if (readThemes(focusProject.metadata).length > 0 || readStoredMove(focusProject.metadata)) return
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
            message="Nothing on your desk yet. Say what you’re making, or try a sample project."
            actionLabel="Say what you’re making"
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
        <StandingQuestion />
        <KeepGoingEmpty
          message="Nothing in motion right now. Capture a thought, or tap Suggest a project below."
          actionLabel="Capture a thought"
          onAction={() => window.dispatchEvent(new Event('openVoiceCapture'))}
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
  const storedMove = readStoredMove(focusProject.metadata)
  const nextMove = storedMove?.kind === 'move' ? splitDoneWhen(storedMove.text) : null
  const fork = storedMove?.kind === 'fork' ? storedMove.text : null

  const shape = projectShape(focusProject)
  // A big project's next row to tick ("Chapter 2"), never a count.
  const upNext = shape === 'big' ? nextPart(focusProject.metadata) : null

  const lastTouched = focusProject.last_active || focusProject.updated_at || null
  const dormancyDays = lastTouched
    ? Math.floor((Date.now() - new Date(lastTouched).getTime()) / 86_400_000)
    : 0
  const rhythm = projectRhythm(focusProject)
  const formattedLastTouched = lastTouched
    ? new Date(lastTouched).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
    : null
  const dormancyLabel = !mayNag(focusProject) || rhythm === 'slow_burn' ? null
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

  return (
    <div className="space-y-5">
      {!hideStandingQuestion && <StandingQuestion />}

      {/* MAKING NOW — Tactile folder-tab card with framed photo header or risograph Venn/wave print */}
      <div className="relative pt-3">
        <div
          className="riso-folder-tab on-pastel inline-flex items-center gap-2 px-3.5 py-1 rounded-t-xl border-[1.5px] border-b-0 border-[#11152a] font-mono text-[11px] font-bold uppercase tracking-[0.12em]"
          style={{ background: pastel.bg, color: '#11152a' }}
        >
          <span>making now</span>
          {dormancyLabel && (
            <span className="text-[10px] font-medium opacity-75">· {dormancyLabel}</span>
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
              <div className="relative z-10 pointer-events-none w-full h-48 sm:h-56 border-b-[1.5px] border-[#11152a] overflow-hidden bg-[#11152a]">
                <img
                  src={photoUrl}
                  alt={focusProject.title}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <div className="relative z-10 pointer-events-none w-full h-32 border-b-[1.5px] border-[#11152a] overflow-hidden bg-[#171e36]">
                <svg
                  viewBox="0 0 360 96"
                  preserveAspectRatio="none"
                  className="w-full h-full block"
                  aria-hidden="true"
                >
                  <rect width="360" height="96" fill="#171e36" />
                  <circle cx="284" cy="48" r="56" fill="#f7c9a3" opacity="0.88" />
                  <circle cx="212" cy="70" r="42" fill="#bde8cf" opacity="0.76" />
                  <circle cx="152" cy="34" r="24" fill="#d4c6f0" opacity="0.55" />
                  <path
                    d="M0 66 Q 90 36, 180 62 T 360 50"
                    fill="none"
                    stroke="#f4efe4"
                    strokeWidth="2"
                    opacity="0.7"
                  />
                  <text
                    x="16"
                    y="24"
                    fill="#f4efe4"
                    fontFamily="JetBrains Mono, monospace"
                    fontSize="10"
                    letterSpacing="1.2"
                    opacity="0.78"
                  >
                    IN PROGRESS
                  </text>
                </svg>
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
              <p className="font-mono text-[11px] mt-1 mb-3.5 text-[#343a63]">
                {formatRelativeTime(focusProject.last_active || focusProject.updated_at)}
                {` · ${rhythmMeta(rhythm).short}`}
              </p>

              {readout && <div className="mb-4">{readout}</div>}

              <div className="pointer-events-auto flex items-center justify-between gap-3">
                <button
                  onClick={() => { haptic.medium(); setUpdateOpen(true) }}
                  className="flex-shrink-0 px-5 min-h-[46px] rounded-[12px] font-bold text-[15px] flex items-center gap-2 bg-[#11152a] text-[#f1f2fa] border-[1.5px] border-[#11152a] shadow-[2px_2px_0_rgba(17,21,42,0.35)] transition-transform active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
                >
                  <Mic className="h-4 w-4" />
                  {!upNext && !nextMove && fork ? 'Answer it' : 'Update'}
                </button>
                {!upNext && nextMove && (
                  <button
                    onClick={() => setTweaking(t => !t)}
                    className="text-[13px] font-medium min-h-[44px] py-1.5 text-right text-[#343a63] hover:text-[#11152a]"
                  >
                    {tweaking ? 'Keep this one' : 'Not this — change it'}
                  </button>
                )}
              </div>
              {!upNext && nextMove && tweaking && (
                <div className="pointer-events-auto mt-2">
                  <MoveTweak projectId={focusProject.id} onClose={() => setTweaking(false)} />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      {updateOpen && <UpdateSheet project={focusProject} onClose={() => setUpdateOpen(false)} />}
    </div>
  )
}
