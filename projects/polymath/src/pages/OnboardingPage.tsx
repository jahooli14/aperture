/**
 * Onboarding: three screens.
 *   ("No project yet? Start from my thoughts" on screen 1 skips the project
 *   and flows straight through thoughts -> loves -> home with zero pressure.)
 *   1. What are you making, or want to make? Said or typed, one sentence.
 *   2. A few thoughts, about anything (13 Dec 2026, owner: "the gradual
 *      bridge here is feeding it thoughts"). Saved as ordinary notes.
 *   3. A few things you love (a film, a book, a podcast, a record, a place). Optional.
 * The first take is baked once the thoughts are in, so it can put one of
 * them next to the project: the first thing they see is their own thought
 * coming back sharper. startThingsMoving does the work: the project becomes
 * the live one and the first take is baked. Everything is skippable; nothing here needs a login-free
 * guest path, so signed-out visitors go to sign in first.
 */

import { useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Mic, Pencil, WifiOff, Loader2 } from 'lucide-react'
import { useAuthContext } from '../contexts/AuthContext'
import { useProjectStore } from '../stores/useProjectStore'
import { useMemoryStore } from '../stores/useMemoryStore'
import { useJourneyStore } from '../stores/useJourneyStore'
import { usePodcastPlayerStore } from '../stores/usePodcastPlayerStore'
import { useMediaRecorderVoice } from '../hooks/useMediaRecorderVoice'
import { startThingsMoving } from '../lib/startThingsMoving'
import { setOnboardingSkipped } from '../lib/breadcrumbs'
import { api } from '../lib/apiClient'
import { listVennEpisodes, setActiveMakingId, type VennEpisode } from '../lib/vennPodcast'
import { titleFromWords } from '../lib/onboardingWords'
import { LovesStep } from '../components/onboarding/LovesStep'
import { ThoughtsStep, MAX_THOUGHTS } from '../components/onboarding/ThoughtsStep'
import { SaturdayAsk } from '../components/onboarding/SaturdayAsk'

const STARTERS = [
  "I'm writing a novel.",
  'Recording three rough tracks',
  'Knitting a scarf for my sister',
]

function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  return online
}

export function OnboardingPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const isPreview = searchParams.get('preview') === '1'
  const { isAuthenticated, loading: authLoading } = useAuthContext()
  const createProject = useProjectStore(s => s.createProject)
  const createMemory = useMemoryStore(s => s.createMemory)
  const updateMemory = useMemoryStore(s => s.updateMemory)
  const online = useOnline()

  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [projectId, setProjectId] = useState<string | null>(null)
  const [projectTitle, setProjectTitle] = useState<string | null>(null)
  const [thoughts, setThoughts] = useState(0)
  const [thoughtTexts, setThoughtTexts] = useState<string[]>([])
  // Typed on screen 2 but not kept yet: Next keeps it (gate, 13 Dec 2026: the
  // big Next button was the obvious one, and it dropped the words).
  const draftRef = useRef('')
  const [words, setWords] = useState('')
  const [typing, setTyping] = useState(false)
  const [voiceNote, setVoiceNote] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loves, setLoves] = useState(0)
  const moving = useRef<Promise<void> | null>(null)

  const voice = useMediaRecorderVoice({
    onTranscript: t => { setWords(w => (w ? `${w} ${t}` : t).trim()); setTyping(true); setVoiceNote(null) },
    onError: () => { setTyping(true); setVoiceNote('Could not catch that. Type it instead, or try again.') },
    maxDuration: 120,
  })

  // Already onboarded: go home. A failed probe just lets them carry on.
  useEffect(() => {
    if (!isAuthenticated || isPreview) return
    let cancelled = false
    void (async () => {
      try {
        const data = await api.get('memories') as { memories?: { memory_type?: string; tags?: string[] }[] }
        const memories = data?.memories ?? []
        const done = memories.some(m => m.memory_type === 'foundational' && Array.isArray(m.tags) && m.tags.includes('onboarding'))
        if (!cancelled && done) navigate('/', { replace: true })
      } catch { /* let them onboard */ }
    })()
    return () => { cancelled = true }
  }, [isAuthenticated, isPreview, navigate])

  if (authLoading) return <div className="min-h-screen" style={{ background: 'var(--brand-bg)' }} />
  if (!isAuthenticated) return <Navigate to="/login?next=/onboarding" replace />

  const hasWords = words.trim().length > 1

  const saveWordsAndContinue = async () => {
    if (!hasWords || saving) return
    if (isPreview) {
      setProjectId('preview')
      setProjectTitle(titleFromWords(words.trim()))
      setStep(2)
      return
    }
    if (!online) { setError('You are offline. Connect to carry on.'); return }
    setSaving(true)
    setError(null)
    try {
      const said = words.trim()
      setOnboardingSkipped(false)
      const project = await createProject({
        title: titleFromWords(said),
        description: said,
        status: 'active',
        metadata: { stage: 'active', is_shaped: false, source: 'onboarding' } as Record<string, unknown>,
      })
      // What they said is also a note, so it counts as their own words.
      try {
        await createMemory({ title: titleFromWords(said), body: said, memory_type: 'foundational', tags: ['onboarding'] })
      } catch (e) { console.warn('[onboarding] note not saved', e) }
      // The first take waits for their loves (step 3) so it can use everything they shared.
      setProjectId(project.id)
      setProjectTitle(project.title)
      setStep(2)
    } catch {
      setError('That did not save. Check your connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  const skipFirst = () => {
    if (voice.isRecording) voice.stopRecording()
    if (!isPreview) {
      setOnboardingSkipped(true)
    }
    setStep(2)
  }

  /** Leaving the thoughts step: move on to loves; the first take bakes after step 3 so it knows what they love. */
  const afterThoughts = () => {
    if (voice.isRecording) voice.stopRecording()
    setStep(3)
  }

  const leaveThoughts = async () => {
    let count = thoughts
    let markedOnboarding = false
    const said = draftRef.current.trim()
    if (said.length >= 3 && thoughtTexts.length < MAX_THOUGHTS) {
      draftRef.current = ''
      try {
        if (!isPreview) {
          await createMemory({
            title: titleFromWords(said),
            body: said,
            ...(!projectId ? { memory_type: 'foundational' as const, tags: ['onboarding'] } : {}),
          })
          if (!projectId) markedOnboarding = true
        }
        count += 1
        setThoughts(count)
        setThoughtTexts(t => [...t, said])
      } catch (e) { console.warn('[onboarding] thought not kept', e) }
    }
    // When skipping Step 1 (no project), ensure at least one onboarding thought
    // carries the foundational + onboarding marker so the guard knows onboarding finished.
    if (!isPreview && !projectId && !markedOnboarding && thoughtTexts.length > 0) {
      const storeMemories = useMemoryStore.getState().memories
      const alreadyMarked = storeMemories.some(
        m => m.memory_type === 'foundational' && Array.isArray(m.tags) && m.tags.includes('onboarding'),
      )
      if (!alreadyMarked) {
        const target = storeMemories.find(m => thoughtTexts.includes(m.body))
        if (target) {
          try {
            await updateMemory(target.id, {
              title: target.title,
              body: target.body,
              memory_type: 'foundational',
              tags: Array.from(new Set([...(target.tags ?? []), 'onboarding'])),
            })
          } catch (e) { console.warn('[onboarding] thought marker not saved', e) }
        }
      }
    }
    afterThoughts()
  }

  const finish = () => {
    if (isPreview) {
      navigate('/settings', { replace: true })
      return
    }
    const clearBakingFlag = () => {
      try {
        sessionStorage.removeItem('theseus_onboarding_baking')
      } catch {
        // Ignore storage errors
      }
      window.dispatchEvent(new Event('sparkBaked'))
    }

    if (projectId && !moving.current) {
      try {
        sessionStorage.setItem('theseus_onboarding_baking', '1')
      } catch {
        // Ignore storage errors
      }
      moving.current = startThingsMoving([projectId])
        .catch(() => undefined)
        .finally(clearBakingFlag)
    } else if (!projectId && (loves > 0 || thoughts > 0)) {
      try {
        sessionStorage.setItem('theseus_onboarding_baking', '1')
      } catch {
        // Ignore storage errors
      }
      void api.post('utilities?resource=reroll-spark', { creative: true }, { timeout: 60_000 })
        .catch(() => undefined)
        .finally(clearBakingFlag)
    } else {
      try {
        sessionStorage.removeItem('theseus_onboarding_baking')
      } catch {
        // Ignore storage errors
      }
    }

    // Auto-brew a quick 4-minute personal episode when they shared enough
    // material so Episode #1 is already waiting for them on Home.
    if (thoughts >= 2 || (thoughts >= 1 && loves >= 1)) {
      void api
        .post('utilities?resource=venn-podcast', { mode: 'venn', length: 'quick' }, { timeout: 250_000 })
        .then(async (res: unknown) => {
          const ep = (res as { episode?: VennEpisode | null } | null)?.episode
          if (ep?.status === 'making') {
            setActiveMakingId(ep.id)
          } else if (ep?.status === 'ready') {
            setActiveMakingId(null)
            const listRes = await listVennEpisodes().catch(() => null)
            if (listRes?.available) {
              usePodcastPlayerStore.getState().syncReadyEpisodes(listRes.episodes)
            } else {
              usePodcastPlayerStore.getState().syncReadyEpisodes([ep])
            }
          }
        })
        .catch(() => undefined)
    }

    useJourneyStore.getState().startJourney()
    navigate('/', { replace: true })
  }

  const pill = (on: boolean): React.CSSProperties => on
    ? { background: 'var(--peach)', color: '#11152a', border: '1.5px solid #11152a' }
    : {}

  return (
    <div data-no-dock className="min-h-[100dvh] flex flex-col px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] max-w-xl mx-auto w-full" style={{ background: 'var(--brand-bg)' }}>
      {isPreview && (
        <div
          className="mt-2 mb-1 px-3 py-2 rounded-xl flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.08em]"
          style={{ background: 'var(--butter)', color: '#11152a', border: '1.5px solid #11152a' }}
        >
          <span>Preview mode · nothing saved</span>
          <button
            type="button"
            onClick={() => navigate('/settings', { replace: true })}
            className="underline font-semibold"
          >
            Exit
          </button>
        </div>
      )}
      <p className="sr-only">Step {step} of 3</p>

      {step === 1 ? (
        <>
          <h1 className="mt-8 text-[34px] leading-[1.1]" style={{ fontFamily: 'var(--brand-font-display)', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--txt)' }}>
            What are you making, or want to make?
          </h1>
          <p className="mt-3 text-[16px]" style={{ color: 'var(--brand-text-secondary)' }}>
            Or something you used to love doing. Not work. One sentence is plenty.
          </p>

          {!online && (
            <p role="status" className="mt-4 flex items-center gap-2 text-[14px]" style={{ color: 'rgb(var(--color-warning-rgb))' }}>
              <WifiOff className="h-4 w-4" /> You are offline. You need a connection to start.
            </p>
          )}

          {voice.isSupported && (
            <button
              type="button"
              onClick={() => void voice.toggleRecording()}
              disabled={voice.isProcessing}
              aria-label={voice.isRecording ? 'Stop recording' : 'Tap and talk'}
              className="on-pastel mt-6 w-full rounded-3xl px-6 py-8 flex flex-col items-center text-center transition-transform active:translate-x-[2px] active:translate-y-[2px]"
              style={{
                background: 'var(--peach)',
                border: '1.5px solid #11152a',
                boxShadow: 'var(--shadow-offset)',
              }}
            >
              <span className="h-[88px] w-[88px] rounded-full flex items-center justify-center" style={{ background: 'var(--ink)' }}>
                {voice.isProcessing
                  ? <Loader2 className="h-9 w-9 animate-spin" style={{ color: 'var(--peach)' }} />
                  : <Mic className="h-9 w-9" style={{ color: 'var(--peach)' }} />}
              </span>
              <span className="mt-4 text-[24px]" style={{ fontFamily: 'var(--brand-font-display)', fontWeight: 600 }}>
                {voice.isProcessing ? 'Writing it down…' : voice.isRecording ? 'Listening. Tap to stop.' : 'Tap and talk'}
              </span>
              <span className="mt-1 text-[15px]">
                {voice.isRecording ? `${Math.max(0, voice.timeLeft)}s left` : 'Nothing is saved until you stop.'}
              </span>
            </button>
          )}
          {voiceNote && <p role="alert" className="mt-3 text-[14px]" style={{ color: 'var(--brand-text-secondary)' }}>{voiceNote}</p>}

          {!typing && !hasWords ? (
            <button
              type="button"
              onClick={() => setTyping(true)}
              className="mt-3 w-full min-h-[52px] rounded-2xl px-5 flex items-center gap-3 text-left text-[16px]"
              style={{
                background: 'var(--raised)',
                border: '1.5px solid var(--edge-bold)',
                color: 'var(--txt)',
              }}
            >
              <Pencil className="h-4 w-4" style={{ color: 'var(--mut)' }} /> Or type it here
            </button>
          ) : (
            <textarea
              value={words}
              onChange={e => setWords(e.target.value)}
              rows={3}
              autoFocus={!voice.isSupported}
              placeholder="What you are making, in a sentence"
              aria-label="What you are making, or want to make"
              className="field mt-3 w-full px-4 py-3 rounded-2xl text-[16px] resize-none"
              style={{ border: '1.5px solid var(--edge-bold)', color: 'var(--txt)' }}
            />
          )}

          {!hasWords && (
            <div className="mt-5">
              <p className="text-[13px] mb-2" style={{ color: 'var(--brand-text-muted)' }}>Or start from one of these</p>
              <div className="flex flex-wrap gap-2">
                {STARTERS.map(s => (
                  <button
                    key={s}
                    type="button"
                    className="text-[13px] px-3 py-1.5 rounded-full transition-transform active:scale-[0.98]"
                    style={{
                      background: 'var(--raised)',
                      color: 'var(--brand-text-primary)',
                      border: '1.5px solid var(--edge-bold)',
                    }}
                    onClick={() => { setWords(s); setTyping(true) }}
                  >
                    “{s}”
                  </button>
                ))}
              </div>
            </div>
          )}
          {error && <p role="alert" className="mt-3 text-[14px]" style={{ color: 'rgb(var(--color-error-rgb))' }}>{error}</p>}

          <div className="mt-auto pt-8">
            {hasWords ? (
              <button
                type="button"
                onClick={() => void saveWordsAndContinue()}
                disabled={saving || !online}
                className="solid-button w-full min-h-[56px] rounded-2xl text-[17px] mb-4"
                style={pill(!saving && online)}
              >
                {saving ? 'Saving…' : 'Next'}
              </button>
            ) : (
              // A real way in, not grey text in a corner: most people don't
              // have a "project" (gate, 13 Dec 2026). Their thoughts find one.
              <button
                type="button"
                onClick={skipFirst}
                className="w-full min-h-[56px] text-[16px] font-semibold mb-4 px-4 underline underline-offset-4"
                style={{ color: 'var(--txt)' }}
              >
                No project yet? Start from my thoughts
              </button>
            )}
            <Dots at={1} />
          </div>
        </>
      ) : step === 2 ? (
        <>
          <h1 className="mt-3 text-[34px] leading-[1.1]" style={{ fontFamily: 'var(--brand-font-display)', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--txt)' }}>
            A few thoughts, about anything
          </h1>
          <p className="mt-3 text-[16px]" style={{ color: 'var(--brand-text-secondary)' }}>
            {projectId
              ? 'Whatever’s on your mind. It doesn’t have to be about what you’re making. This is what the app works from.'
              : 'A passing thought, something you noticed, a half-idea. Two or three is plenty.'}
          </p>
          <div className="mt-6">
            <ThoughtsStep
              onAdded={(n, texts) => { setThoughts(n); setThoughtTexts(texts) }}
              onDraft={t => { draftRef.current = t }}
              dryRun={isPreview}
            />
          </div>

          <div className="mt-auto pt-8">
            <button
              type="button"
              onClick={() => void leaveThoughts()}
              className="solid-button w-full min-h-[56px] rounded-2xl text-[17px] mb-4"
              style={pill(thoughts > 0)}
            >
              Next
            </button>
            <div className="flex items-center justify-between">
              <Dots at={2} />
              {thoughts === 0 && (
                <button type="button" onClick={afterThoughts} className="min-h-[44px] px-1 text-[15px]" style={{ color: 'var(--mut)' }}>
                  Skip for now
                </button>
              )}
            </div>
          </div>
        </>
      ) : (
        <>
          <h1 className="mt-3 text-[34px] leading-[1.1]" style={{ fontFamily: 'var(--brand-font-display)', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--txt)' }}>
            A few things you love
          </h1>
          <p className="mt-3 text-[16px]" style={{ color: 'var(--brand-text-secondary)' }}>
            A film, a book, a podcast, a record. They shape what you get to think about.
          </p>
          <div className="mt-6"><LovesStep onAdded={setLoves} dryRun={isPreview} /></div>

          {projectId && (
            <div className="mt-5">
              <SaturdayAsk title={projectTitle || 'your project'} dryRun={isPreview} />
            </div>
          )}

          <div className="mt-auto pt-8">
            <button
              type="button"
              onClick={finish}
              className="solid-button w-full min-h-[56px] rounded-2xl text-[17px]"
              style={pill(true)}
            >
              {isPreview ? 'Finish preview' : 'Start'}
            </button>
            <p role="status" className="text-center text-[15px] mt-3" style={{ color: 'var(--brand-text-secondary)' }}>
              {loves > 0 ? 'Your picks are saved.' : 'Optional. Add more any time.'}
            </p>
            <div className="mt-5"><Dots at={3} /></div>
          </div>
        </>
      )}
    </div>
  )
}

function Dots({ at }: { at: 1 | 2 | 3 }) {
  return (
    <div className="flex gap-2" aria-hidden>
      {[1, 2, 3].map(n => (
        <span key={n} className="h-3 rounded-full" style={{ width: n === at ? 56 : 52, background: n === at ? 'var(--peach)' : 'transparent', border: n === at ? '1.5px solid #11152a' : '1.5px solid var(--edge-bold)' }} />
      ))}
    </div>
  )
}
