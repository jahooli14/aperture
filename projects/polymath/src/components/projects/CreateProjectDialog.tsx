/**
 * Making a project: say it, then confirm what came back.
 *
 * Two screens, not three. The old flow was a six-topic interview, then an
 * extraction, then a form with six fields (title, description, finish
 * line, first step, type, finish-or-habit) and a separately-generated
 * task list -- and a "quick add" escape hatch beside it because the main
 * path was too long to face. Most of those fields changed nothing about
 * the first session; the type pills labelled nothing (`type` is legacy,
 * labels are the grouping axis); and the finish-line question was asked
 * of people describing an ongoing craft that has no "done".
 *
 * Now:
 *   1. SAY IT — voice by default, listening on open. The assistant asks
 *      at most one question, and only when it genuinely can't plan a
 *      step from what's been said. Two turns is a normal project.
 *   2. HERE IT IS — one call comes back with the title, what it is, the
 *      labels, and the first steps in the order they'd be done. Every
 *      part is editable in place. One button.
 *
 * The whole conversation is saved onto the project, so every later
 * session cites what was actually said here rather than asking again.
 */

import { SHAPES, shapeMetadata, projectShape, type ProjectShape } from '../../lib/projectShape'
import { useState, useEffect, useRef, useMemo } from 'react'
import { Plus, ArrowUp, ArrowLeft, Loader2, X, Mic, Keyboard, GripVertical, Sparkles, RefreshCw } from 'lucide-react'
import { handleInputFocus } from '../../utils/keyboard'
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetHeader,
  BottomSheetTitle,
} from '../ui/bottom-sheet'
import { motion, AnimatePresence } from 'framer-motion'
import { useToast } from '../ui/toast'
import { useProjectStore } from '../../stores/useProjectStore'
import { api } from '../../lib/apiClient'
import { VoiceInput } from '../VoiceInput'
import { useVoicePreference } from '../../stores/useVoicePreference'
import type { ChatTurn } from '../../types'
import { QuickIdeaForm } from './QuickIdeaForm'

interface ConversationMessage {
  role: 'user' | 'model'
  content: string
  /** Versions of the idea this turn offered, as tappable replies. Each is
   *  built from things in their own notes (api/_lib/shaping-seeds.ts). */
  offers?: string[]
}

interface DraftTask {
  id: string
  text: string
  estimated_minutes?: number
  estimate_set?: boolean
  source?: string | null
}

interface ShapedProject {
  title: string
  summary: string
  end_goal: string | null
  tags: string[]
  tasks: DraftTask[]
  question: string | null
  /** Set only when they said this finishes the same thing over and over
   *  (see api/_lib/project-cycles.ts). end_goal is then ONE of them. */
  cycle: { unit: string; done: number; history: [] } | null
}

type DialogMode = 'chat' | 'shaping' | 'commit' | 'idea'

export interface CreateProjectDialogProps {
  isOpen?: boolean
  onOpenChange?: (open: boolean) => void
  hideTrigger?: boolean
  trigger?: React.ReactNode
  initialTitle?: string
  initialDescription?: string
  onCreated?: (projectId: string) => void
  /** Pre-loaded conversation for seeding from onboarding suggestions */
  seedConversation?: ConversationMessage[]
}

const OPENER = "What's pulling at you to make?"

/** Rotating studio lenses to put you in a creative mindset before typing or speaking. */
const STUDIO_LENSES = [
  "What's the one rule or constraint that would make this surprising?",
  "What feeling should hit in the first ten seconds?",
  "What two things in your head haven't met yet?",
  "Start from a texture, a tempo, or a tension — not a finished plan.",
  "How could this one break from the last thing you made?",
  "What would you make if it only had to surprise you?",
]

export function CreateProjectDialog({
  isOpen,
  onOpenChange,
  hideTrigger = false,
  trigger,
  initialTitle,
  initialDescription,
  onCreated,
  seedConversation,
}: CreateProjectDialogProps = {}) {
  const [internalOpen, setInternalOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const { createProject, allProjects } = useProjectStore()
  const { addToast } = useToast()

  const ongoingCollections = useMemo(
    () => allProjects.filter(p => p.status !== 'completed' && p.status !== 'archived' && projectShape(p) === 'ongoing').slice(0, 4),
    [allProjects],
  )
  const [lensIdx, setLensIdx] = useState(() => Math.floor(Math.random() * STUDIO_LENSES.length))
  const [parentCollection, setParentCollection] = useState<string | null>(null)

  const open = isOpen !== undefined ? isOpen : internalOpen
  const setOpen = onOpenChange || setInternalOpen

  // ── The conversation ──────────────────────────────────────────────
  const hasPrefill = !!(initialTitle || initialDescription)
  const defaultHistory: ConversationMessage[] = seedConversation || [{ role: 'model', content: OPENER }]
  const [mode, setMode] = useState<DialogMode>('chat')
  const [history, setHistory] = useState<ConversationMessage[]>(defaultHistory)
  const [chatInput, setChatInput] = useState('')
  const [thinking, setThinking] = useState(false)
  const threadRef = useRef<HTMLDivElement>(null)

  // Voice by default, listening automatically -- typing is what you opt
  // into. Remembered across creation, session planning and the debrief so
  // the choice is made once, not re-fought every phase.
  const prefersText = useVoicePreference(s => s.prefersText)
  const setPrefersText = useVoicePreference(s => s.setPrefersText)
  const voiceTurn = !prefersText

  // ── What came back ────────────────────────────────────────────────
  const [shaped, setShaped] = useState<ShapedProject | null>(null)
  const [title, setTitle] = useState('')
  const [draftTasks, setDraftTasks] = useState<DraftTask[]>([])
  const [dragId, setDragId] = useState<string | null>(null)
  // The plan opens on its first step only. A whole list shown up front reads
  // as the work, and takes over from the idea; the rest is a tap away.
  const [showAll, setShowAll] = useState(false)
  // Asked once, here, so it is never guessed later: one thing to finish,
  // or something to keep working at (read off "Keep in mind" lines).
  const [shape, setShape] = useState<ProjectShape>('quick')

  // Everything the user has said, which is the project brief.
  const saidByUser = () => history.filter(m => m.role === 'user').map(m => m.content.trim()).filter(Boolean)

  const dumpFor = (extra: string[] = []) =>
    [initialTitle, initialDescription, ...saidByUser(), ...extra].filter(Boolean).join('\n')

  // ── Shape it: one call ────────────────────────────────────────────
  const shapeIt = async (extra: string[] = []) => {
    const dump = dumpFor(extra)
    if (!dump.trim()) return
    setMode('shaping')
    try {
      const data = await api.post('utilities?resource=shape-project', {
        dump,
        ...(initialTitle ? { title: initialTitle } : {}),
      }) as ShapedProject
      setShaped(data)
      setTitle(data.title || initialTitle || '')
      setDraftTasks(data.tasks || [])
      setShowAll(false)
      setMode('commit')
    } catch (err) {
      console.warn('[CreateProjectDialog] shaping failed:', err)
      addToast({
        title: "Couldn't shape that",
        description: 'Say a bit more and try again.',
        variant: 'destructive',
      })
      setMode('chat')
    }
  }

  // A prefilled open (from a memory, a theme cluster) already has its
  // dump -- shape it straight away rather than opening an empty chat
  // about something the user has already described.
  const shapedPrefillRef = useRef(false)
  useEffect(() => {
    if (!open || !hasPrefill || shapedPrefillRef.current) return
    shapedPrefillRef.current = true
    void shapeIt()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hasPrefill])

  useEffect(() => {
    if (threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight
  }, [history, thinking])

  useEffect(() => {
    if (open && seedConversation && seedConversation.length > 0) {
      setHistory(seedConversation)
      setMode('chat')
    }
  }, [open, seedConversation])

  const resetAll = () => {
    setMode('chat')
    setHistory(defaultHistory)
    setChatInput('')
    setThinking(false)
    setShaped(null)
    setTitle('')
    setDraftTasks([])
    setShowAll(false)
    setShape('quick')
    setSaving(false)
    setParentCollection(null)
    setLensIdx(i => (i + 1) % STUDIO_LENSES.length)
    shapedPrefillRef.current = false
  }

  const handleOpenChange = (next: boolean) => {
    if (!next) resetAll()
    setOpen(next)
  }

  // ── A turn ────────────────────────────────────────────────────────
  // A creative studio sparring partner: sharpens the concept, constraint,
  // or tension before turning it into steps.
  const handleSend = async (overrideText?: string, collectionOverride?: string) => {
    const message = (overrideText ?? chatInput).trim()
    if (!message || thinking) return

    const activeCollection = collectionOverride ?? parentCollection
    if (collectionOverride) setParentCollection(collectionOverride)

    const newHistory: ConversationMessage[] = [...history, { role: 'user', content: message }]
    setHistory(newHistory)
    setChatInput('')
    setThinking(true)

    try {
      const res = await fetch('/api/brainstorm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 'shaping',
          message,
          ...(activeCollection ? { parentCollection: activeCollection } : {}),
          history: history.map(m => ({ role: m.role, content: m.content, ...(m.offers?.length ? { offers: m.offers } : {}) })),
        }),
      })
      const data = await res.json()
      // Ready means there's enough to plan a first step. Go straight
      // there -- making the user tap "make this a project" after the
      // assistant has just said it has what it needs is a step that only
      // ever means "yes".
      if (data.readyToExtract) {
        setHistory([...newHistory, { role: 'model', content: data.reply }])
        // `history` here is from before this turn, so the message just sent
        // is passed in: on the first turn the brief would otherwise be empty
        // and nothing would happen.
        await shapeIt([message])
        return
      }
      setHistory([...newHistory, { role: 'model', content: data.reply, offers: data.offers || [] }])
    } catch {
      setHistory([...newHistory, { role: 'model', content: "Couldn't reach the server — try again." }])
    } finally {
      setThinking(false)
    }
  }

  // ── The steps, editable before anything is saved ───────────────────
  const updateTask = (id: string, text: string) =>
    setDraftTasks(prev => prev.map(t => (t.id === id ? { ...t, text } : t)))
  const removeTask = (id: string) => setDraftTasks(prev => prev.filter(t => t.id !== id))
  const addTask = () =>
    setDraftTasks(prev => [...prev, { id: crypto.randomUUID(), text: '' }])

  const reorder = (fromId: string, toId: string) => {
    if (fromId === toId) return
    setDraftTasks(prev => {
      const from = prev.findIndex(t => t.id === fromId)
      const to = prev.findIndex(t => t.id === toId)
      if (from === -1 || to === -1) return prev
      const next = [...prev]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      return next
    })
  }

  // ── Save ──────────────────────────────────────────────────────────
  // `asIdea`: keep it as a building block (stage idea), no steps, no plan.
  const handleCreate = async (asIdea = false) => {
    if (!title.trim() || saving) return
    setSaving(true)
    const now = new Date().toISOString()

    try {
      const tasks = asIdea ? [] : draftTasks
        .map(t => ({ ...t, text: t.text.trim() }))
        .filter(t => t.text)
        .map((t, order) => ({
          id: t.id || crypto.randomUUID(),
          text: t.text,
          done: false,
          created_at: now,
          order,
          origin: 'spine' as const,
          ...(t.source ? { source: t.source } : {}),
          ...(t.estimate_set && t.estimated_minutes
            ? { estimated_minutes: t.estimated_minutes, estimate_set: true }
            : {}),
        }))

      const created = await createProject({
        title: title.trim(),
        description: shaped?.summary || initialDescription || '',
        status: asIdea ? 'dormant' : 'active',
        metadata: {
          stage: asIdea ? 'idea' as const : 'build' as const,
          tasks,
          progress: 0,
          is_shaped: true,
          ...shapeMetadata(shape),
          // Kept only when the user actually said what done looks like.
          // Never asked for: an ongoing craft has no finish line, and
          // forcing one means rewriting it forever.
          ...(shaped?.end_goal ? { end_goal: shaped.end_goal, end_goal_source: 'guide' as const } : {}),
          // A repeating project HAS a finish line -- it's just one unit of
          // the work rather than the whole series -- so the mode can't be
          // read off end_goal alone any more.
          ...(shaped?.cycle ? { cycle: shaped.cycle } : {}),
          project_mode: (shaped?.cycle || !shaped?.end_goal)
            ? ('recurring' as const)
            : ('completion' as const),
          ...(shaped?.tags?.length ? { tags: shaped.tags } : {}),
          // The conversation IS the brief. Every later session cites it
          // rather than asking the same things again.
          ...(history.length > 1
            ? {
                conversation: history.map(m => ({
                  role: (m.role === 'user' ? 'user' : 'assistant') as ChatTurn['role'],
                  content: m.content,
                  at: now,
                })),
              }
            : {}),
        },
      })

      addToast({
        title: asIdea ? 'Filed under ideas' : tasks.length > 0 ? `Ready — ${tasks.length} step${tasks.length === 1 ? '' : 's'}` : 'Project saved',
        description: asIdea ? `"${title.trim()}"` : tasks.length > 0
          ? `"${title.trim()}" is ready to work on.`
          : `"${title.trim()}" saved. Say more and it'll plan the steps.`,
        variant: 'success',
      })

      if (onCreated && created?.id) onCreated(created.id)
      resetAll()
      setOpen(false)
    } catch (error) {
      addToast({
        title: 'Failed to create project',
        description: error instanceof Error ? error.message : 'Try again in a moment.',
        variant: 'destructive',
      })
      setSaving(false)
    }
  }

  const canSend = chatInput.trim().length > 0 && !thinking
  const hasSaidSomething = saidByUser().length > 0

  // ── Render ────────────────────────────────────────────────────────
  return (
    <>
      {!hideTrigger && (trigger || (
        <button
          onClick={() => setOpen(true)}
          className="masthead-action press-spring"
          aria-label="New project"
          title="New project"
        >
          <Plus className="h-5 w-5" />
        </button>
      ))}

      <BottomSheet open={open} onOpenChange={handleOpenChange}>
        <BottomSheetContent>
          <BottomSheetHeader className="sr-only">
            <BottomSheetTitle>New project</BottomSheetTitle>
          </BottomSheetHeader>

          <AnimatePresence mode="wait">
            {/* ── 1. Say it ──────────────────────────────────────── */}
            {mode === 'chat' && (
              <motion.div
                key="chat"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18 }}
                className="flex flex-col pb-[4.5rem]"
                style={{ minHeight: '260px', maxHeight: '70vh' }}
              >
                {/* Studio header + one-tap idea escape hatch */}
                {!hasPrefill && !seedConversation && !hasSaidSomething && (
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="eyebrow flex items-center gap-1.5">
                      <Sparkles className="h-3 w-3" style={{ color: 'var(--peach)' }} />
                      Studio warm-up
                    </span>
                    <button
                      type="button"
                      onClick={() => setMode('idea')}
                      className="min-h-[32px] px-3.5 rounded-full text-[12px] font-bold transition-transform active:scale-[0.97]"
                      style={{ background: 'var(--butter)', color: 'var(--ink)' }}
                    >
                      Just file an idea
                    </button>
                  </div>
                )}
                <div
                  ref={threadRef}
                  className="flex-1 overflow-y-auto space-y-4 pb-2 scroll-minimal"
                  style={{ maxHeight: '340px' }}
                >
                  {history.map((msg, i) => (
                    <div key={i}>
                      {msg.role === 'model' ? (
                        <div className="pr-4">
                          <p
                            className={i === 0 && history.length === 1 ? 'text-[19px] font-bold leading-snug' : 'text-[15px] leading-relaxed'}
                            style={{ color: i === 0 && history.length === 1 ? 'var(--brand-text-primary)' : 'var(--brand-text-secondary)' }}
                          >
                            {msg.content}
                          </p>
                          {/* Rotating creative lens on the blank canvas */}
                          {i === 0 && history.length === 1 && !thinking && (
                            <button
                              type="button"
                              onClick={() => setLensIdx(idx => (idx + 1) % STUDIO_LENSES.length)}
                              className="mt-2 flex items-start gap-2 text-left group"
                              title="Tap for another creative prompt"
                            >
                              <span className="text-[13px] italic leading-snug" style={{ color: 'var(--brand-text-muted)' }}>
                                {STUDIO_LENSES[lensIdx]}
                              </span>
                              <RefreshCw className="h-3 w-3 mt-1 flex-shrink-0 opacity-45 group-hover:opacity-85 transition-opacity" style={{ color: 'var(--brand-text-muted)' }} />
                            </button>
                          )}
                          {/* Tappable replies, only on the newest turn. Built from
                              their own notes, so each is theirs, not anyone's. */}
                          {!thinking && i === history.length - 1 && (() => {
                            const chips = msg.offers?.length
                              ? [...msg.offers, 'None of these']
                              : history.length === 1
                                ? ['Not sure yet', 'Give me a constraint', 'Mash two ideas']
                                : []
                            if (chips.length === 0) return null
                            return (
                              <div className="flex flex-wrap gap-1.5 mt-3">
                                {chips.map(chip => (
                                  <button
                                    key={chip}
                                    type="button"
                                    onClick={() => void handleSend(
                                      chip === 'None of these' ? 'None of these — try a different direction.'
                                        : chip === 'Not sure yet' ? "I'm not sure yet. Pull two threads from my notes and pitch me something unexpected."
                                        : chip === 'Give me a constraint' ? 'Hit me with one sharp creative constraint or tension from my notes to build a new piece around.'
                                        : chip === 'Mash two ideas' ? 'Mash two unrelated things from my notes or past work into one surprising thing I could make.'
                                        : chip,
                                    )}
                                    className="text-[13px] px-3 py-1.5 rounded-full text-left transition-all active:scale-[0.97]"
                                    style={{
                                      background: chip === 'None of these' ? 'var(--raised-2)' : 'var(--lilac)',
                                      color: chip === 'None of these' ? 'var(--brand-text-primary)' : 'var(--ink)',
                                      fontWeight: 600,
                                    }}
                                  >
                                    {chip}
                                  </button>
                                ))}
                              </div>
                            )
                          })()}
                          {/* One-tap riff for an existing Ongoing collection */}
                          {i === 0 && history.length === 1 && !thinking && ongoingCollections.length > 0 && (
                            <div className="mt-4 pt-3" style={{ borderTop: '1px solid var(--edge)' }}>
                              <p className="text-[11px] uppercase tracking-wider mb-2" style={{ color: 'var(--brand-text-muted)' }}>
                                Or a new piece for
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {ongoingCollections.map(col => (
                                  <button
                                    key={col.id}
                                    type="button"
                                    onClick={() => void handleSend(
                                      `I'm thinking about a new piece for ${col.title}. Ask me one sharp question or give me an unexpected constraint to push it past what I've done before.`,
                                      col.title,
                                    )}
                                    className="text-[12px] px-3 py-1.5 rounded-full font-semibold transition-all active:scale-[0.97]"
                                    style={{
                                      background: 'var(--raised-2)',
                                      color: 'var(--brand-text-primary)',
                                      border: '1px solid var(--edge-bold)',
                                    }}
                                  >
                                    + {col.title}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="pl-8 flex justify-end">
                          <p className="text-[15px] leading-relaxed text-right text-[var(--brand-text-primary)]">
                            {msg.content}
                          </p>
                        </div>
                      )}
                    </div>
                  ))}

                  {thinking && (
                    <div className="pr-8">
                      <div className="flex gap-1 pt-1">
                        {[0, 1, 2].map(i => (
                          <motion.span
                            key={i}
                            className="block w-1 h-1 rounded-full"
                            style={{ background: 'var(--brand-text-secondary)', opacity: 0.4 }}
                            animate={{ opacity: [0.2, 0.6, 0.2] }}
                            transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2 }}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Voice on by default, listening the moment it's your turn. */}
                <div className="pt-3 mt-2" style={{ borderTop: '1px solid var(--edge)' }}>
                  {voiceTurn && !thinking ? (
                    <div className="space-y-2">
                      <VoiceInput
                        onTranscript={t => { void handleSend(t) }}
                        autoStart
                        autoSubmit
                        maxDuration={45}
                      />
                      <button
                        type="button"
                        onClick={() => setPrefersText(true)}
                        className="flex items-center gap-1 text-[11px] mx-auto transition-all"
                        style={{ color: 'var(--brand-text-secondary)', opacity: 0.69 }}
                      >
                        <Keyboard className="h-3 w-3" /> type instead
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPrefersText(false)}
                        aria-label="Switch to voice"
                        className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 transition-opacity"
                        style={{ color: 'var(--brand-text-secondary)', opacity: 0.72 }}
                      >
                        <Mic className="h-3.5 w-3.5" />
                      </button>
                      <input
                        placeholder="tell me about it…"
                        value={chatInput}
                        onChange={e => setChatInput(e.target.value)}
                        onFocus={handleInputFocus}
                        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void handleSend() } }}
                        autoComplete="off"
                        data-autofocus
                        className="flex-1 border-0 focus:outline-none focus:ring-0 bg-transparent appearance-none text-base"
                        style={{ color: 'var(--brand-text-primary)' }}
                      />
                      <button
                        type="button"
                        onClick={() => void handleSend()}
                        disabled={!canSend}
                        className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 transition-all disabled:opacity-20"
                        style={{
                          background: canSend ? 'var(--peach)' : 'transparent',
                          color: canSend ? 'var(--ink)' : 'var(--brand-text-secondary)',
                        }}
                      >
                        <ArrowUp className="h-3.5 w-3.5" strokeWidth={2.5} />
                      </button>
                    </div>
                  )}

                  {/* Keep riffing or lock it into steps once you've got a spark. */}
                  {hasSaidSomething && !thinking && (
                    <div className="mt-3 flex items-center justify-center gap-4">
                      <button
                        type="button"
                        onClick={() => void handleSend('Push this weirder — give me a bolder constraint or unexpected twist.')}
                        className="text-[12px] font-medium transition-all"
                        style={{ color: 'var(--brand-text-muted)' }}
                      >
                        Push it weirder
                      </button>
                      <span aria-hidden style={{ color: 'var(--edge-bold)' }}>·</span>
                      <button
                        type="button"
                        onClick={() => void shapeIt()}
                        className="text-[12px] font-semibold transition-all"
                        style={{ color: 'var(--peach)' }}
                      >
                        Shape into a project →
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {mode === 'idea' && (
              <motion.div key="idea" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
                <QuickIdeaForm
                  initialWords={saidByUser().join(' ')}
                  onDone={(id) => { if (onCreated && id) onCreated(id); resetAll(); setOpen(false) }}
                  onBuildInstead={() => setMode('chat')}
                />
              </motion.div>
            )}

            {/* ── Shaping ─────────────────────────────────────────── */}
            {mode === 'shaping' && (
              <motion.div
                key="shaping"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex flex-col items-center justify-center gap-3 py-14"
              >
                <Loader2 className="h-5 w-5 animate-spin" style={{ color: 'var(--peach)' }} />
                <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)', opacity: 0.81 }}>
                  Working out the first steps…
                </p>
              </motion.div>
            )}

            {/* ── 2. Here it is ───────────────────────────────────── */}
            {mode === 'commit' && (
              <motion.div
                key="commit"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18 }}
                className="flex flex-col pt-1 pb-[4.5rem]"
                style={{ maxHeight: '78vh' }}
              >
                {!hasPrefill && (
                  <button
                    type="button"
                    onClick={() => setMode('chat')}
                    className="flex items-center gap-1 text-[11px] mb-3 self-start transition-all"
                    style={{ color: 'var(--brand-text-secondary)', opacity: 0.66 }}
                  >
                    <ArrowLeft className="h-3 w-3" /> say more
                  </button>
                )}

                <div className="flex-1 overflow-y-auto scroll-minimal">
                  <input
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                    onFocus={handleInputFocus}
                    placeholder="Project name…"
                    autoComplete="off"
                    className="w-full border-0 focus:outline-none focus:ring-0 bg-transparent appearance-none text-2xl"
                    style={{ color: 'var(--brand-text-primary)', fontWeight: 700, lineHeight: '1.3' }}
                  />

                  {shaped?.summary && (
                    <p className="mt-1.5 text-[14px] leading-snug" style={{ color: 'var(--brand-text-secondary)'  }}>
                      {shaped.summary}
                    </p>
                  )}

                  {/* What done looks like, only when they said it. Shown as
                      a fact, not a field: it's already been captured. */}
                  {shaped?.end_goal && (
                    <p className="mt-2 text-[13px] italic leading-snug" style={{ color: 'var(--brand-text-secondary)'  }}>
                      Done when: {shaped.end_goal}
                    </p>
                  )}

                  {shaped?.tags && shaped.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {shaped.tags.map(tag => (
                        <span
                          key={tag}
                          className="text-[11px] px-2 py-0.5 rounded-full"
                          style={{
                            background: 'var(--lilac)',
                            color: 'var(--ink)',
                          }}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* The steps, in order. Drag to reorder -- the order is
                      the plan, and the session takes them off the top. */}
                  <div className="mt-5 mb-4">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-[11px] uppercase tracking-wide" style={{ color: 'var(--brand-text-secondary)', opacity: 0.69 }}>
                        {draftTasks.length === 0 ? 'Steps' : showAll ? 'The first steps, in order' : 'Start with'}
                      </p>
                      <button
                        type="button"
                        onClick={() => void shapeIt()}
                        className="text-[11px]"
                        style={{ color: 'var(--peach)'  }}
                      >
                        redo
                      </button>
                    </div>

                    {shaped?.question && draftTasks.length === 0 ? (
                      <div
                        className="on-pastel rounded-2xl px-4 py-3.5 space-y-1"
                        style={{ background: 'var(--butter)' }}
                      >
                        <p className="text-[14px] leading-snug">{shaped.question}</p>
                        <button
                          type="button"
                          onClick={() => setMode('chat')}
                          className="text-[12px] font-medium"
                          style={{ color: 'var(--ink)', textDecoration: 'underline', fontWeight: 700 }}
                        >
                          Answer it →
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {(showAll ? draftTasks : draftTasks.slice(0, 1)).map((t, i) => (
                          <div
                            key={t.id}
                            draggable
                            onDragStart={() => setDragId(t.id)}
                            onDragOver={e => { e.preventDefault(); if (dragId) reorder(dragId, t.id) }}
                            onDragEnd={() => setDragId(null)}
                            className="flex items-center gap-1.5 group"
                            style={{ opacity: dragId === t.id ? 0.4 : 1 }}
                          >
                            <GripVertical
                              className="h-3 w-3 flex-shrink-0 cursor-grab active:cursor-grabbing opacity-20 group-hover:opacity-50"
                              style={{ color: 'var(--brand-text-secondary)' }}
                            />
                            <span className="text-[11px] tabular-nums flex-shrink-0 w-3" style={{ color: 'var(--peach)' }}>
                              {i + 1}
                            </span>
                            <input
                              value={t.text}
                              onChange={e => updateTask(t.id, e.target.value)}
                              onFocus={handleInputFocus}
                              autoComplete="off"
                              className="flex-1 border-0 focus:outline-none focus:ring-0 bg-transparent appearance-none text-sm py-1"
                              style={{ color: 'var(--brand-text-secondary)' }}
                            />
                            {t.estimate_set && t.estimated_minutes && (
                              <span className="text-[11px] flex-shrink-0" style={{ color: 'var(--brand-text-secondary)', opacity: 0.66 }}>
                                {t.estimated_minutes}m
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => removeTask(t.id)}
                              aria-label="Remove"
                              className="flex-shrink-0 opacity-25 hover:opacity-70 p-1"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                        {!showAll && draftTasks.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setShowAll(true)}
                            className="text-[12px] mt-1.5 pl-[26px]"
                            style={{ color: 'var(--brand-text-secondary)', opacity: 0.8 }}
                          >
                            {draftTasks.length - 1} more {draftTasks.length - 1 === 1 ? 'step' : 'steps'} after that
                          </button>
                        )}
                        {showAll && (
                          <button
                            type="button"
                            onClick={addTask}
                            className="flex items-center gap-1.5 text-[11px] mt-1.5 pl-[26px]"
                            style={{ color: 'var(--brand-text-secondary)', opacity: 0.69 }}
                          >
                            <Plus className="h-3 w-3" /> add a step
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex-shrink-0 mb-3 mt-1">
                  <p className="eyebrow mb-2">Is this…</p>
                  <div className="grid grid-cols-3 gap-2">
                    {SHAPES.map(({ id: value, label, hint }) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setShape(value)}
                        aria-pressed={shape === value}
                        className="quiet-pill !h-auto !flex-col !items-start !py-2 !px-3 text-left"
                        data-on={shape === value ? 'true' : 'false'}
                      >
                        <span className="text-[13px] font-medium">{label}</span>
                        <span className="text-[11px]" style={{ color: 'var(--brand-text-muted)' }}>{hint}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCreate(false)}
                  disabled={saving || !title.trim()}
                  className="neon-button w-full h-14 rounded-2xl font-bold text-[16px] flex items-center justify-center gap-2 disabled:opacity-40 flex-shrink-0"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {saving ? 'Saving…' : 'Start with this'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCreate(true)}
                  disabled={saving || !title.trim()}
                  className="text-[13px] mx-auto mt-3 flex-shrink-0 disabled:opacity-40"
                  style={{ color: 'var(--brand-text-muted)' }}
                >
                  Keep it as an idea for now
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </BottomSheetContent>
      </BottomSheet>
    </>
  )
}
