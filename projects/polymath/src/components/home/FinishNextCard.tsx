/**
 * Finish next — one small thing on the build list that could be called
 * finished in a sitting or a weekend (src/lib/finishNext.ts picks it).
 *
 * The live project above it is the long haul; this is the thing to finish
 * on a free evening. One-offs show their next move (written on first view
 * if there isn't one) or, before it lands, their own finish line. A list
 * project (five t-shirts) shows its next unticked row, and "Finished it"
 * ticks that row; the last row finishes the project.
 *
 * Two ways out: "Finished it" ("Did it" on something you keep at, which
 * logs the step and writes the next), or "Not this one": pick another to
 * finish (kept on that project as `finish_pick`, so it stays the pick on
 * the next open, gets its finish move overnight and is the Saturday push's
 * first choice), or skip this one for two weeks.
 * Something you keep at that makes pieces (the mixes) also gets "Made mix 8":
 * the piece goes on the shelf, which is the finish that project has.
 * No count, no streak, no date.
 */

import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check } from 'lucide-react'
import { useFocusProjectId, useProjectStore } from '../../stores/useProjectStore'
import { readStoredMove, patchCachedMove, type SessionMove } from '../../stores/useMoveStore'
import { useProjectPastel } from '../../hooks/useProjectPastel'
import { api } from '../../lib/apiClient'
import { splitDoneWhen } from '../../lib/moveText'
import { finishLine, isFreshPick, pickFinishCandidates, readSkips, saveSkip, wantsFinishMove, withPick, withoutPick, type Skips } from '../../lib/finishNext'
import { projectRhythm, rhythmMeta } from '../../lib/projectRhythm'
import { pieceUnit, nextPieceLabel } from '../../lib/pieceUnit'
import { listOutputs } from '../../lib/projectOutputs'
import { AddMadeSheet } from '../made/AddMadeSheet'
import { SaturdayOffer } from './SaturdayOffer'
import { haptic } from '../../utils/haptics'
import { useToast } from '../ui/toast'

// Asked for a finish move this app session (a failed write would re-ask).
const askedForFinish = new Set<string>()

export function FinishNextCard({
  hideHeader = false,
  skips: externalSkips,
  onSkip,
  onDismiss,
}: {
  hideHeader?: boolean
  skips?: Skips
  onSkip?: (next: Skips) => void
  onDismiss?: () => void
} = {}) {
  const projects = useProjectStore(s => s.allProjects)
  const updateProject = useProjectStore(s => s.updateProject)
  const navigate = useNavigate()
  const { addToast } = useToast()
  const [internalSkips, setInternalSkips] = useState<Skips>(() => readSkips())
  const skips = externalSkips ?? internalSkips
  const [saving, setSaving] = useState(false)
  const [onShelf, setOnShelf] = useState<number | null>(null)
  const [addingPiece, setAddingPiece] = useState(false)
  const [pickingOther, setPickingOther] = useState(false)

  // Never the project already on the card above (the live one, or one put
  // there with a mini card's arrow).
  const focusId = useFocusProjectId()
  const candidates = useMemo(
    () => pickFinishCandidates((projects ?? []).filter(p => p.id !== focusId), skips, new Date(), 6),
    [projects, skips, focusId],
  )
  // A pick made on this card is stored on the project, so it ranks first.
  const target = candidates[0] ?? null
  const project = target?.project
  const part = target?.part ?? null
  const keepAt = target?.keepAt ?? false
  const move = project && !part ? readStoredMove(project.metadata) : null
  const pastel = useProjectPastel({ title: project?.title ?? '' }, null)

  // A one-off gets a move that finishes it in a sitting, written once and
  // stored on the project (from: 'finish'), so this runs once per project.
  // A move from their own words is never replaced.
  const needsMove = Boolean(project && !part && !keepAt && wantsFinishMove(move))
  const projectId = project?.id
  useEffect(() => {
    if (!needsMove || !projectId || askedForFinish.has(projectId)) return
    askedForFinish.add(projectId)
    let live = true
    api.post('utilities?resource=move', { project_id: projectId, action: 'get', aim: 'finish' }, { timeout: 25_000 })
      .then((d: { move?: SessionMove }) => { if (live && d?.move?.text && d.move.from === 'finish') patchCachedMove(projectId, d.move) })
      .catch(() => { /* the finish line stands in */ })
    return () => { live = false }
  }, [needsMove, projectId])

  // Something you keep at that makes pieces: count the shelf so the card
  // can say which one is next ("Mix 8"). No count, no number shown.
  const unit = keepAt && project ? pieceUnit(project.metadata) : undefined
  useEffect(() => {
    setOnShelf(null)
    if (!unit || !projectId) return
    let live = true
    listOutputs(projectId)
      .then(({ items, available }) => { if (live && available) setOnShelf(items.filter(i => i.project_id === projectId).length) })
      .catch(() => { /* the button just says "Made a mix" */ })
    return () => { live = false }
  }, [unit, projectId])

  if (!project) return null
  const pieceLabel = unit ? nextPieceLabel(unit, onShelf, project.metadata) : null
  const pieceName = pieceLabel ? pieceLabel.toLowerCase() : unit ? `a ${unit}` : ''

  // The piece is on the shelf: that's this round finished. The sheet moves
  // the move on to the next one (pieceMovesOn.ts), as it does everywhere.
  const pieceAdded = (count: number) => {
    if (!count) return
    setOnShelf(n => (n ?? 0) + count)
    addToast({ title: `${pieceLabel ?? 'It'} is on the shelf.`, description: `Kept on ${project.title}.`, variant: 'success' })
  }

  const heading = part ? part.label : project.title
  // An app-written first step ("squeeze out the paint") is the wrong thing
  // on a finish card: until the finish move lands, show the finish line.
  const shown = move && (!needsMove || !finishLine(project)) ? move : null
  const step = shown && shown.kind === 'move' ? splitDoneWhen(shown.text) : null
  const line = part ? project.title : step ? step.move : shown?.text ?? finishLine(project)

  // Their pick: stored on the chosen project, cleared from any earlier one.
  const choose = async (id: string) => {
    haptic.light()
    const all = projects ?? []
    try {
      await Promise.all(all.filter(p => p.id === id || isFreshPick(p)).map(p =>
        updateProject(p.id, { metadata: p.id === id ? withPick(p.metadata) : withoutPick(p.metadata) })))
    } catch {
      addToast({ title: "Couldn't save that", description: 'Try again in a moment.', variant: 'destructive' })
    }
  }

  const finish = async () => {
    setSaving(true)
    haptic.light()
    try {
      if (keepAt) {
        // Something you keep at never finishes: log this step as done and
        // let the server write the next one (move-say.ts).
        const d = await api.post('utilities?resource=move', { project_id: project.id, action: 'say', text: 'Did it.' }, { timeout: 30_000 }) as { move?: SessionMove }
        if (d?.move?.text) patchCachedMove(project.id, d.move)
        addToast({ title: 'Logged.', description: d?.move?.text ? `Next on ${project.title}: ${splitDoneWhen(d.move.text).move}` : `Kept on ${project.title}.`, variant: 'success' })
        return
      }
      if (part) {
        await api.post('utilities?resource=project-parts', { project_id: project.id, action: 'tick', id: part.id, done: true }, { timeout: 20_000 })
        if (part.last) await updateProject(project.id, { status: 'completed' })
        await useProjectStore.getState().fetchProjects()
      } else {
        await updateProject(project.id, { status: 'completed' })
      }
      addToast({
        title: 'Done.',
        description: part && !part.last ? `Ticked off on ${project.title}.` : `${project.title} is on your shelf.`,
        variant: 'success',
      })
    } catch {
      addToast({ title: "Couldn't save that", description: 'Try again in a moment.', variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className={hideHeader ? '' : 'my-2'}>
      {!hideHeader && <h2 className="section-header" style={{ margin: '0 0 10px' }}>finish <span>next</span></h2>}
      <div
        className="on-pastel rounded-[16px] border-[1.5px] border-[#11152a] overflow-hidden"
        style={{ background: pastel.bg, boxShadow: '3px 3px 0 #11152a' }}
      >
        <button
          type="button"
          onClick={() => navigate(`/projects/${project.id}`)}
          className="w-full text-left p-4 pb-3 flex items-start justify-between gap-3"
          aria-label={`Open ${project.title}`}
        >
          <div className="min-w-0 flex-1">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#343a63] block mb-1">
              {part ? 'next one to make' : keepAt ? (pieceLabel ? `up next: ${pieceLabel}` : 'keep it going') : isFreshPick(project) ? 'your pick to finish' : 'could be done this week'}
              {` · ${rhythmMeta(projectRhythm(project)).short}`}
            </span>
            <span className="font-display text-[22px] leading-tight block text-[#11152a]" style={{ fontWeight: 600 }}>
              {heading}
            </span>
            {step && (
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#343a63] block mt-3">{shown?.from === 'finish' ? 'to finish it' : 'next step'}</span>
            )}
            {line && (
              <span className={`block text-[15px] leading-snug ${step ? 'mt-0.5' : 'mt-1.5'} line-clamp-4 text-[#1d2243]`}>{line}</span>
            )}
            {step?.doneWhen && (
              <span className="block text-[13px] leading-snug mt-1 text-[#343a63]">{step.doneWhen}</span>
            )}
          </div>
          <span
            aria-hidden="true"
            className="w-8 h-8 rounded-full border-[1.5px] border-[#11152a] bg-white/55 flex items-center justify-center text-[14px] font-bold text-[#11152a] shrink-0 mt-1"
          >
            →
          </span>
        </button>
        <div className="px-4 pb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
          <button
            type="button"
            onClick={() => { void finish() }}
            disabled={saving}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full text-[15px] font-semibold disabled:opacity-60"
            style={{ background: '#11152a', color: '#fdfaf3' }}
          >
            <Check className="h-4 w-4" />
            {saving ? 'Saving…' : keepAt ? 'Did it' : 'Finished it'}
          </button>
          {unit && (
            <button
              type="button"
              onClick={() => setAddingPiece(true)}
              disabled={saving}
              className="min-h-[44px] px-4 rounded-full text-[15px] font-semibold border-[1.5px] border-[#11152a] text-[#11152a] disabled:opacity-60"
            >
              Made {pieceName}
            </button>
          )}
          <button
            type="button"
            onClick={() => setPickingOther(v => !v)}
            disabled={saving}
            className="min-h-[44px] px-2 text-[13px] font-medium text-[#343a63] disabled:opacity-60"
          >
            {pickingOther ? 'Cancel' : 'Not this one'}
          </button>
        </div>
        {pickingOther && (
          <div className="px-4 pb-4 pt-2 border-t border-[#11152a]/15 space-y-2.5">
            {candidates.length > 1 && (
              <>
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#343a63]">
                  Pick one to finish instead
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {candidates
                    .filter(c => c.project.id !== project.id)
                    .slice(0, 4)
                    .map(c => (
                      <button
                        key={c.project.id}
                        type="button"
                        onClick={() => { setPickingOther(false); void choose(c.project.id) }}
                        className="min-h-[40px] px-3 py-1.5 rounded-full text-[13px] font-semibold bg-white/70 border border-[#11152a]/30 text-[#11152a] hover:bg-white transition-colors"
                      >
                        {c.project.title}
                      </button>
                    ))}
                </div>
              </>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  const next = saveSkip(project.id)
                  if (isFreshPick(project)) void updateProject(project.id, { metadata: withoutPick(project.metadata) }).catch(() => {})
                  setPickingOther(false)
                  if (onSkip) onSkip(next)
                  else setInternalSkips(next)
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-full text-[12px] font-medium bg-white/45 border border-[#11152a]/20 text-[#343a63] hover:text-[#11152a]"
              >
                Skip {project.title}
              </button>
              {onDismiss && (
                <button
                  type="button"
                  onClick={() => { setPickingOther(false); onDismiss() }}
                  className="min-h-[40px] px-3 py-1.5 rounded-full text-[12px] font-semibold text-[#11152a] underline underline-offset-2"
                >
                  Nothing to finish right now
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      <SaturdayOffer />
      {addingPiece && unit && (
        <AddMadeSheet
          projectId={project.id}
          projectTitle={project.title}
          unit={unit}
          pieceName={pieceName || undefined}
          onAdded={items => pieceAdded(items.length)}
          onClose={() => setAddingPiece(false)}
        />
      )}
    </section>
  )
}
