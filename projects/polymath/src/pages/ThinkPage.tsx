/**
 * Think with Theseus — live, voice-first creative sparring across your whole notebook.
 *
 * Unlike one-shot search or daily mulls, this gives you a real back-and-forth
 * session grounded in every project, closeout note, voice note, 5★ favourite,
 * and saved read. Every reply cites real items (clickable), offers 1-tap
 * follow-ups, and lets you turn a breakthrough straight into a saved note,
 * project update, or Walk Episode.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowUp, BookmarkPlus, Check, FolderPlus, Headphones, Loader2, RotateCcw, Sparkles } from 'lucide-react'
import { useAuthContext } from '../contexts/AuthContext'
import { SignInNudge } from '../components/SignInNudge'
import { SubtleBackground } from '../components/SubtleBackground'
import { VoiceInput } from '../components/VoiceInput'
import { useProjectStore, useFocusProject } from '../stores/useProjectStore'
import { useMemoryStore } from '../stores/useMemoryStore'
import { useToast } from '../components/ui/toast'
import { api } from '../lib/apiClient'
import { haptic } from '../utils/haptics'

interface ThinkSource {
  ref: string
  kind: 'project' | 'memory' | 'fragment' | 'list_item' | 'article' | 'answer'
  id: string
  title: string
  to: string
}

interface ThinkMessage {
  id: string
  role: 'user' | 'model'
  content: string
  sources?: ThinkSource[]
  followUps?: string[]
  saveDraft?: string | null
  project?: { id: string; title: string } | null
}

interface ThinkLocationState {
  seedText?: string
  projectId?: string
  projectTitle?: string
  initialPrompt?: string
}

const SESSION_KEY = 'theseus_think_session_v1'

interface StoredSession {
  projectId: string | null
  seedText: string | null
  messages: ThinkMessage[]
}

function loadSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredSession
    if (!Array.isArray(parsed?.messages)) return null
    return parsed
  } catch {
    return null
  }
}

function saveSession(session: StoredSession) {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
  } catch {
    // Ignore storage quota / private mode errors
  }
}

const KIND_LABEL: Record<ThinkSource['kind'], string> = {
  project: 'Project',
  memory: 'Note',
  fragment: 'Note',
  list_item: 'Taste',
  article: 'Read',
  answer: 'Reply',
}

export function ThinkPage() {
  const { isAuthenticated, loading: authLoading } = useAuthContext()
  if (!authLoading && !isAuthenticated) {
    return (
      <div style={{ backgroundColor: 'var(--brand-bg)' }} className="min-h-screen pt-12">
        <SignInNudge variant="thoughts" />
      </div>
    )
  }
  return <ThinkWorkspace />
}

function ThinkWorkspace() {
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const navState = (location.state as ThinkLocationState | null) ?? null

  const allProjects = useProjectStore(s => s.allProjects)
  const fetchProjects = useProjectStore(s => s.fetchProjects)
  const focusProject = useFocusProject()
  const createMemory = useMemoryStore(s => s.createMemory)
  const { addToast, updateToast } = useToast()

  const paramProjectId = searchParams.get('project') || navState?.projectId || null
  const paramSeed = navState?.seedText?.trim() || null

  const [projectId, setProjectId] = useState<string | null>(() => {
    if (paramProjectId) return paramProjectId
    return loadSession()?.projectId ?? null
  })
  const [seedText, setSeedText] = useState<string | null>(() => {
    if (paramSeed) return paramSeed
    return loadSession()?.seedText ?? null
  })
  const [messages, setMessages] = useState<ThinkMessage[]>(() => {
    // If launched fresh with a new seed or explicit project mismatch, start clean.
    const stored = loadSession()
    if (paramSeed && stored?.seedText !== paramSeed) return []
    if (paramProjectId && stored?.projectId !== paramProjectId) return []
    return stored?.messages ?? []
  })
  const [input, setInput] = useState('')
  const [thinking, setThinking] = useState(false)
  const [savedIds, setSavedIds] = useState<Record<string, 'note' | 'project'>>({})
  const bottomRef = useRef<HTMLDivElement | null>(null)
  const autoSentRef = useRef(false)

  useEffect(() => {
    if (allProjects.length === 0) {
      void fetchProjects().catch(() => {})
    }
  }, [allProjects.length, fetchProjects])

  // Sync incoming navigation context (e.g. clicking "Talk it out" from the yellow card or a project)
  useEffect(() => {
    if (paramSeed && paramSeed !== seedText) {
      setSeedText(paramSeed)
      setProjectId(paramProjectId)
      setMessages([])
      autoSentRef.current = false
    } else if (paramProjectId && paramProjectId !== projectId) {
      setProjectId(paramProjectId)
      setSeedText(null)
      setMessages([])
      autoSentRef.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramSeed, paramProjectId])

  useEffect(() => {
    saveSession({ projectId, seedText, messages })
  }, [projectId, seedText, messages])

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' })
  }, [messages.length, thinking])

  const anchorProject = useMemo(
    () => (projectId ? allProjects.find(p => p.id === projectId) ?? null : null),
    [allProjects, projectId],
  )
  const anchorTitle = anchorProject?.title ?? navState?.projectTitle ?? null
  const primaryProject = anchorProject ?? focusProject ?? null

  const starters = useMemo(() => {
    if (seedText) {
      return [
        'Push back on this — where does it break?',
        anchorTitle ? `How could I actually use this in ${anchorTitle}?` : 'How does this connect to what I am building?',
        'What is the opposite angle here?',
      ]
    }
    const list: string[] = []
    if (primaryProject?.title) {
      list.push(`What's the biggest blind spot in ${primaryProject.title} right now?`)
      list.push(`Pick one 5★ favourite that challenges ${primaryProject.title}`)
    } else {
      list.push('Pick one 5★ favourite that challenges what I am building')
    }
    list.push('What one tension keeps showing up in my recent notes?')
    return list.slice(0, 3)
  }, [seedText, anchorTitle, primaryProject?.title])

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim()
    if (!trimmed || thinking) return

    haptic.light()
    const userMsg: ThinkMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    }
    const nextHistory = messages.map(m => ({ role: m.role, content: m.content }))
    setMessages(prev => [...prev, userMsg])
    setInput('')
    setThinking(true)

    try {
      const res = await api.post('brainstorm', {
        step: 'think',
        message: trimmed,
        history: nextHistory,
        projectId,
        seedText,
      }, { timeout: 30_000 }) as {
        reply: string
        sources?: ThinkSource[]
        followUps?: string[]
        saveDraft?: string | null
        project?: { id: string; title: string } | null
      }

      const modelMsg: ThinkMessage = {
        id: `m-${Date.now()}`,
        role: 'model',
        content: res.reply,
        sources: res.sources ?? [],
        followUps: res.followUps ?? [],
        saveDraft: res.saveDraft ?? null,
        project: res.project ?? (anchorProject ? { id: anchorProject.id, title: anchorProject.title } : null),
      }
      setMessages(prev => [...prev, modelMsg])
      haptic.success()
    } catch (err) {
      haptic.error()
      addToast({
        title: "Couldn't reach Theseus",
        description: err instanceof Error ? err.message : 'Try again in a moment.',
        variant: 'destructive',
      })
    } finally {
      setThinking(false)
    }
  }

  // Optional auto-send when navigated with an explicit initialPrompt
  useEffect(() => {
    if (navState?.initialPrompt && !autoSentRef.current && messages.length === 0) {
      autoSentRef.current = true
      void sendMessage(navState.initialPrompt)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navState?.initialPrompt])

  const handleSaveAsNote = async (msg: ThinkMessage) => {
    const body = (msg.saveDraft || msg.content).trim()
    if (!body) return
    const toastId = addToast({ title: 'Saving note…', loading: true })
    try {
      await createMemory({
        body,
        ...(msg.project?.id ? { source_reference: { type: 'project' as const, id: msg.project.id } } : {}),
      })
      setSavedIds(prev => ({ ...prev, [msg.id]: 'note' }))
      haptic.success()
      updateToast(toastId, { title: 'Saved to Notes', variant: 'success' })
    } catch {
      haptic.error()
      updateToast(toastId, { title: "Couldn't save note", variant: 'destructive' })
    }
  }

  const handleSaveToProject = async (msg: ThinkMessage) => {
    const target = msg.project ?? (anchorProject ? { id: anchorProject.id, title: anchorProject.title } : null)
    const text = (msg.saveDraft || msg.content).trim()
    if (!target || !text) return
    const toastId = addToast({ title: `Saving to ${target.title}…`, loading: true })
    try {
      await api.post('utilities?resource=project-update', {
        project_id: target.id,
        text,
      })
      setSavedIds(prev => ({ ...prev, [msg.id]: 'project' }))
      haptic.success()
      updateToast(toastId, { title: `Saved to ${target.title}`, variant: 'success' })
    } catch {
      haptic.error()
      updateToast(toastId, { title: "Couldn't update project", variant: 'destructive' })
    }
  }

  const handleReset = () => {
    haptic.light()
    setMessages([])
    setSeedText(null)
    setProjectId(null)
    setSavedIds({})
    if (searchParams.has('project')) {
      setSearchParams(p => { p.delete('project'); return p }, { replace: true })
    }
    saveSession({ projectId: null, seedText: null, messages: [] })
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    void sendMessage(input)
  }

  const activeProjects = useMemo(
    () => allProjects.filter(p => p.status !== 'completed' && p.status !== 'archived' && p.status !== 'abandoned' && p.status !== 'graveyard').slice(0, 6),
    [allProjects],
  )

  return (
    <div className="min-h-[calc(100vh-4rem)] flex flex-col relative">
      <SubtleBackground />

      <div className="flex-1 max-w-2xl w-full mx-auto px-4 sm:px-5 pt-3 pb-44 relative" style={{ zIndex: 1 }}>
        {/* Context bar: active project anchor + reset */}
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="on-pastel inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-mono text-[11px] font-bold uppercase tracking-[0.08em]"
              style={{
                background: 'var(--butter)',
                color: '#11152a',
                border: '1.5px solid #11152a',
              }}
            >
              <Sparkles className="h-3 w-3" aria-hidden />
              <span>Think with Theseus</span>
            </span>
            {anchorTitle && (
              <Link
                to={`/projects/${projectId}`}
                className="text-[13px] font-semibold truncate underline underline-offset-2"
                style={{ color: 'var(--brand-text-secondary)' }}
              >
                {anchorTitle} ↗
              </Link>
            )}
          </div>
          {(messages.length > 0 || seedText || projectId) && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-full text-[12px] font-semibold"
              style={{ color: 'var(--brand-text-muted)' }}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              <span>New thread</span>
            </button>
          )}
        </div>

        {/* Seed provocation banner when launched from the yellow card */}
        {seedText && (
          <div
            className="on-pastel rounded-2xl p-4 mb-5"
            style={{
              background: 'var(--butter)',
              color: '#11152a',
              border: '1.5px solid #11152a',
              boxShadow: 'var(--shadow-offset)',
            }}
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#343a63] mb-1">
              Riffing on
            </p>
            <p className="text-[15px] leading-[1.45]" style={{ fontFamily: 'var(--brand-font-reading)', fontWeight: 500 }}>
              {seedText}
            </p>
          </div>
        )}

        {/* Empty state: personalized starters + project scope pills */}
        {messages.length === 0 && (
          <div className="space-y-5 mt-2">
            <div>
              <h2
                className="text-[24px] leading-[1.2] font-bold tracking-tight mb-1.5"
                style={{ fontFamily: 'var(--brand-font-display)', color: 'var(--txt)' }}
              >
                {anchorTitle ? `Let's crack open ${anchorTitle}.` : 'Think across everything you know.'}
              </h2>
              <p className="text-[14px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>
                Talk or type. Theseus reads your projects, voice notes, 5★ favourites, and saved reads — and pushes back with real connections.
              </p>
            </div>

            {!anchorProject && activeProjects.length > 0 && (
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] mb-2" style={{ color: 'var(--brand-text-muted)' }}>
                  Focus on a project (optional)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeProjects.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => { haptic.light(); setProjectId(p.id) }}
                      className="min-h-[36px] px-3 py-1 rounded-full text-[12px] font-semibold transition-colors"
                      style={{
                        background: 'var(--raised)',
                        color: 'var(--txt)',
                        border: '1.5px solid var(--edge)',
                      }}
                    >
                      {p.title}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em]" style={{ color: 'var(--brand-text-muted)' }}>
                Start from here
              </p>
              {starters.map(prompt => (
                <button
                  key={prompt}
                  type="button"
                  disabled={thinking}
                  onClick={() => void sendMessage(prompt)}
                  className="w-full text-left px-4 py-3 rounded-2xl text-[14px] font-medium transition-transform active:translate-x-[1px] active:translate-y-[1px]"
                  style={{
                    background: 'var(--raised)',
                    color: 'var(--txt)',
                    border: '1.5px solid var(--edge-bold)',
                    boxShadow: 'var(--shadow-offset)',
                  }}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Conversation turns */}
        {messages.length > 0 && (
          <div className="space-y-5">
            {messages.map((msg, idx) => {
              const isLastModel = msg.role === 'model' && idx === messages.length - 1
              const savedAs = savedIds[msg.id]
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div
                      className="max-w-[85%] rounded-2xl rounded-br-sm px-4 py-3 text-[15px] leading-[1.45]"
                      style={{
                        background: 'var(--ink)',
                        color: '#faf6ee',
                      }}
                    >
                      {msg.content}
                    </div>
                  </div>
                )
              }

              return (
                <div
                  key={msg.id}
                  className="rounded-2xl p-4 sm:p-5 space-y-3.5"
                  style={{
                    background: 'var(--raised)',
                    border: '1.5px solid var(--edge-bold)',
                    boxShadow: 'var(--shadow-offset)',
                  }}
                >
                  <div
                    className="space-y-2.5 text-[16px] leading-[1.55]"
                    style={{ fontFamily: 'var(--brand-font-reading)', color: 'var(--txt)' }}
                  >
                    {msg.content.split(/\n{2,}/).map((para, pIdx) => (
                      <p key={pIdx} style={{ textWrap: 'pretty' }}>{para.trim()}</p>
                    ))}
                  </div>

                  {/* Clickable grounded sources */}
                  {msg.sources && msg.sources.length > 0 && (
                    <div className="pt-2 border-t flex flex-wrap gap-1.5" style={{ borderColor: 'var(--edge)' }}>
                      {msg.sources.map(src => (
                        <Link
                          key={`${src.ref}-${src.id}`}
                          to={src.to}
                          onClick={() => haptic.light()}
                          className="inline-flex items-center gap-1.5 min-h-[30px] px-2.5 py-0.5 rounded-full text-[12px] font-medium transition-opacity hover:opacity-80"
                          style={{
                            background: 'var(--raised-2)',
                            color: 'var(--txt)',
                            border: '1px solid var(--edge)',
                          }}
                        >
                          <span className="font-mono text-[10px] uppercase tracking-[0.08em]" style={{ color: 'var(--brand-text-muted)' }}>
                            {KIND_LABEL[src.kind]}
                          </span>
                          <span className="truncate max-w-[180px]">{src.title}</span>
                          <span aria-hidden>↗</span>
                        </Link>
                      ))}
                    </div>
                  )}

                  {/* 1-tap loop-closing actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={savedAs === 'note'}
                      onClick={() => void handleSaveAsNote(msg)}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl text-[12px] font-semibold transition-colors disabled:opacity-65"
                      style={{
                        background: savedAs === 'note' ? 'var(--mint)' : 'var(--raised-2)',
                        color: savedAs === 'note' ? '#11152a' : 'var(--txt)',
                        border: '1px solid var(--edge-bold)',
                      }}
                    >
                      {savedAs === 'note' ? <Check className="h-3.5 w-3.5" aria-hidden /> : <BookmarkPlus className="h-3.5 w-3.5" aria-hidden />}
                      <span>{savedAs === 'note' ? 'Saved to Notes' : 'Keep as note'}</span>
                    </button>

                    {(msg.project || anchorProject) && (
                      <button
                        type="button"
                        disabled={savedAs === 'project'}
                        onClick={() => void handleSaveToProject(msg)}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl text-[12px] font-semibold transition-colors disabled:opacity-65"
                        style={{
                          background: savedAs === 'project' ? 'var(--mint)' : 'var(--raised-2)',
                          color: savedAs === 'project' ? '#11152a' : 'var(--txt)',
                          border: '1px solid var(--edge-bold)',
                        }}
                      >
                        {savedAs === 'project' ? <Check className="h-3.5 w-3.5" aria-hidden /> : <FolderPlus className="h-3.5 w-3.5" aria-hidden />}
                        <span className="truncate max-w-[180px]">
                          {savedAs === 'project'
                            ? `Updated ${(msg.project ?? anchorProject)!.title}`
                            : `Update ${(msg.project ?? anchorProject)!.title}`}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        haptic.light()
                        const pid = msg.project?.id ?? anchorProject?.id
                        navigate('/podcast', {
                          state: {
                            make: {
                              mode: 'custom',
                              prompt: msg.saveDraft || msg.content.slice(0, 400),
                              project_ids: pid ? [pid] : [],
                            },
                          },
                        })
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl text-[12px] font-semibold"
                      style={{
                        color: 'var(--brand-text-secondary)',
                      }}
                    >
                      <Headphones className="h-3.5 w-3.5" aria-hidden />
                      <span>Walk episode</span>
                    </button>
                  </div>

                  {/* 1-tap follow-up pills on the latest reply */}
                  {isLastModel && !thinking && msg.followUps && msg.followUps.length > 0 && (
                    <div className="pt-2 flex flex-wrap gap-1.5">
                      {msg.followUps.map(fu => (
                        <button
                          key={fu}
                          type="button"
                          onClick={() => void sendMessage(fu)}
                          className="min-h-[36px] px-3 py-1.5 rounded-full text-[12px] font-semibold text-left transition-transform active:translate-y-[1px]"
                          style={{
                            background: 'var(--butter)',
                            color: '#11152a',
                            border: '1.5px solid #11152a',
                          }}
                        >
                          {fu}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}

            {thinking && (
              <div
                className="rounded-2xl p-4 flex items-center gap-3"
                role="status"
                style={{
                  background: 'var(--raised)',
                  border: '1.5px solid var(--edge)',
                }}
              >
                <Loader2 className="h-4 w-4 animate-spin shrink-0" style={{ color: 'var(--txt)' }} aria-hidden />
                <p className="text-[14px] font-medium" style={{ color: 'var(--brand-text-secondary)' }}>
                  Reading your notes, projects, and taste…
                </p>
              </div>
            )}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Fixed voice + text composer pinned cleanly to the bottom */}
      <div
        className="fixed left-0 right-0 bottom-0 z-30 px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        style={{
          background: 'linear-gradient(to top, var(--brand-bg) 75%, transparent)',
          pointerEvents: 'none',
        }}
      >
        <div
          className="max-w-2xl mx-auto rounded-2xl p-2.5 space-y-2"
          style={{
            pointerEvents: 'auto',
            background: 'var(--raised)',
            border: '1.5px solid var(--edge-bold)',
            boxShadow: 'var(--shadow-offset)',
          }}
        >
          <form onSubmit={handleSubmit} className="flex items-end gap-2">
            <VoiceInput
              onTranscript={t => setInput(prev => (prev ? `${prev} ${t}` : t))}
              maxDuration={120}
            />
            <textarea
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void sendMessage(input)
                }
              }}
              placeholder={anchorTitle ? `Ask or push back on ${anchorTitle}…` : 'Ask, riff, or push back…'}
              rows={1}
              disabled={thinking}
              className="field flex-1 min-h-[42px] max-h-32 px-3 py-2 text-[15px] resize-none"
            />
            <button
              type="submit"
              disabled={thinking || !input.trim()}
              aria-label="Send"
              className="min-w-[42px] min-h-[42px] rounded-xl flex items-center justify-center transition-transform active:scale-95 disabled:opacity-40"
              style={{
                background: 'var(--ink)',
                color: '#f6e3a0',
                border: '1.5px solid var(--ink)',
              }}
            >
              <ArrowUp className="h-5 w-5" aria-hidden />
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
