/**
 * Onboarding: three screens.
 *   ("I don’t have one yet" on screen 1 skips the project; after their thoughts,
 *   screen 2 offers two or three things to make from them: FirstMakes.)
 *   1. What are you making, or want to make? Said or typed, one sentence.
 *   2. A few thoughts, about anything (13 Dec 2026, owner: "the gradual
 *      bridge here is feeding it thoughts"). Saved as ordinary notes.
 *   3. A few things you love (a film, a book, a record, a place). Optional.
 * The first take is baked once the thoughts are in, so it can put one of
 * them next to the project: the first thing they see is their own thought
 * coming back sharper. startThingsMoving does the work: the project becomes
 * the live one and the first take is baked. Everything is skippable; nothing here needs a login-free
 * guest path, so signed-out visitors go to sign in first.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Mic, Pencil, WifiOff, Loader2 } from 'lucide-react'
import { useAuthContext } from '../contexts/AuthContext'
import { useProjectStore } from '../stores/useProjectStore'
import { useMemoryStore } from '../stores/useMemoryStore'
import { useJourneyStore } from '../stores/useJourneyStore'
import { useMediaRecorderVoice } from '../hooks/useMediaRecorderVoice'
import { startThingsMoving } from '../lib/startThingsMoving'
import { setOnboardingSkipped } from '../lib/breadcrumbs'
import { api } from '../lib/apiClient'
import { titleFromWords } from '../lib/onboardingWords'
import { LovesStep } from '../components/onboarding/LovesStep'
import { ThoughtsStep, MAX_THOUGHTS } from '../components/onboarding/ThoughtsStep'
import { SaturdayAsk } from '../components/onboarding/SaturdayAsk'
import { FirstMakes, type FirstMake } from '../components/onboarding/FirstMakes'

const STARTERS = [
  "I'm writing a novel.",
  'Recording three rough tracks',
  'Photos from my walk to work',
  'Knitting a scarf for my sister',
  "I used to paint. I'd like to again.",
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
  const online = useOnline()

  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [projectId, setProjectId] = useState<string | null>(null)
  const [thoughts, setThoughts] = useState(0)
  const [thoughtTexts, setThoughtTexts] = useState<string[]>([])
  // Typed on screen 2 but not kept yet: Next keeps it (gate, 13 Dec 2026: the
  // big Next button was the obvious one, and it dropped the words).
  const draftRef = useRef('')
  // "Not sure yet": once their thoughts are in, offer things to make from them.
  const [offering, setOffering] = useState(false)
  const [words, setWords] = useState('')
  const [typing, setTyping] = useState(false)
  const [voiceNote, setVoiceNote] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loves, setLoves] = useState(0)
  const [ready, setReady] = useState(false)
  const [started, setStarted] = useState(false)
  // The first thing they picked to make, for the one Saturday offer.
  const [firstMade, setFirstMade] = useState<string | null>(null)
  const moving = useRef<Promise<void> | null>(null)
  // Stable for FirstMakes' effect; reads the latest afterThoughts.
  const afterRef = useRef<() => void>(() => {})
  const noneOfThese = useCallback(() => { setOffering(false); afterRef.current() }, [])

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
      // The first take waits for their thoughts (step 2), so it can use them.
      setProjectId(project.id)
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

  /** Leaving the thoughts step: now there's enough to bake the first take from. */
  const afterThoughts = () => {
    if (voice.isRecording) voice.stopRecording()
    if (projectId && !isPreview && !moving.current) {
      moving.current = startThingsMoving([projectId]).catch(() => undefined)
      setStarted(true)
      void moving.current.then(() => setReady(true))
    } else if (isPreview && projectId) {
      setStarted(true)
      setReady(true)
    } else {
      setReady(true)
    }
    setStep(3)
  }

  afterRef.current = afterThoughts

  /** They picked a thing to make out of their own thought: it's their project,
   *  and its first ten minutes are their next step (they tapped it). */
  const pickFirstMake = async (m: FirstMake) => {
    setFirstMade(m.title)
    if (isPreview) { setOffering(false); setProjectId('preview'); setStarted(true); setReady(true); return }
    setSaving(true)
    try {
      const thought = thoughtTexts.find(t => t.toLowerCase().includes(m.quote.toLowerCase().slice(0, 12))) ?? m.quote
      const project = await createProject({
        title: m.title,
        description: thought,
        status: 'active',
        metadata: { stage: 'active', is_shaped: false, source: 'onboarding' } as Record<string, unknown>,
      })
      try {
        await api.post('utilities?resource=move', { project_id: project.id, action: 'set', text: m.first })
      } catch (e) { console.warn('[onboarding] first step not kept', e) }
      setOffering(false)
      moving.current = startThingsMoving([project.id]).catch(() => undefined)
      setStarted(true)
      void moving.current.then(() => setReady(true))
      setProjectId(project.id)
      // Stay on this screen for the one weekly-nudge offer (gate, Gwen: on
      // the "things you love" screen it read as part of a different question).
    } catch {
      setError('That did not save. Check your connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  const leaveThoughts = async () => {
    let count = thoughts
    const said = draftRef.current.trim()
    if (said.length >= 3 && thoughtTexts.length < MAX_THOUGHTS) {
      draftRef.current = ''
      try {
        if (!isPreview) await createMemory({ title: titleFromWords(said), body: said })
        count += 1
        setThoughts(count)
        setThoughtTexts(t => [...t, said])
      } catch (e) { console.warn('[onboarding] thought not kept', e) }
    }
    if (!projectId && count > 0 && online) { if (voice.isRecording) voice.stopRecording(); setOffering(true); return }
    afterThoughts()
  }

  const finish = () => {
    if (isPreview) {
      navigate('/settings', { replace: true })
      return
    }
    if (started && !ready) {
      try {
        sessionStorage.setItem('theseus_onboarding_baking', '1')
      } catch {
        // Ignore storage errors
      }
    } else if (!started && (loves > 0 || thoughts > 0)) {
      try {
        sessionStorage.setItem('theseus_onboarding_baking', '1')
      } catch {
        // Ignore storage errors
      }
      void api.post('utilities?resource=reroll-spark', { creative: true }, { timeout: 60_000 })
        .catch(() => {})
        .finally(() => window.dispatchEvent(new Event('sparkBaked')))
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
      <p className="eyebrow mt-4">Welcome · {step} of 3</p>

      {step === 1 ? (
        <>
          <h1 className="mt-3 text-[34px] leading-[1.1]" style={{ fontFamily: 'var(--brand-font-display)', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--txt)' }}>
            What are you making, or want to make?
          </h1>
          <p className="mt-3 text-[16px]" style={{ color: 'var(--brand-text-secondary)' }}>
            Something of your own, not work. One sentence is plenty. Say it, or type it.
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
              <p className="eyebrow mb-2">Or start from one of these</p>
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
                className="w-full min-h-[56px] rounded-2xl text-[16px] font-semibold mb-4 px-4"
                style={{ background: 'var(--raised)', border: '1.5px solid var(--edge-bold)', color: 'var(--txt)' }}
              >
                I don’t have one yet. Start from my thoughts
              </button>
            )}
            <Dots at={1} />
          </div>
        </>
      ) : step === 2 ? (
        <>
          <h1 className="mt-3 text-[34px] leading-[1.1]" style={{ fontFamily: 'var(--brand-font-display)', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--txt)' }}>
            {firstMade && !offering ? 'Something to make' : 'A few thoughts, about anything'}
          </h1>
          <p className="mt-3 text-[16px]" style={{ color: 'var(--brand-text-secondary)' }}>
            {firstMade && !offering ? 'Started from what you said.' : projectId
              ? 'Whatever’s on your mind. It doesn’t have to be about what you’re making. This is what the app works from.'
              : 'Whatever’s on your mind. Small things count. From these, the app finds something you could make.'}
          </p>
          {firstMade && !offering ? (
            <div className="mt-6">
              <p className="type-lead mb-5" style={{ color: 'var(--txt)' }}>“{firstMade}”. Its first ten minutes are waiting on Today.</p>
              <SaturdayAsk title={firstMade} dryRun={isPreview} />
            </div>
          ) : offering ? (
            <div className="mt-6">
              <p className="eyebrow mb-2">You said</p>
              <ul className="mb-5 space-y-1">
                {thoughtTexts.map(t => <li key={t} className="text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>“{t}”</li>)}
              </ul>
              <p className="eyebrow mb-3">Something you could make from that</p>
              <FirstMakes thoughts={thoughtTexts} onPick={m => void pickFirstMake(m)} onNone={noneOfThese} />
              {error && <p role="alert" className="mt-3 text-[14px]" style={{ color: 'rgb(var(--color-error-rgb))' }}>{error}</p>}
            </div>
          ) : (
            <div className="mt-6"><ThoughtsStep onAdded={(n, texts) => { setThoughts(n); setThoughtTexts(texts) }} onDraft={t => { draftRef.current = t }} dryRun={isPreview} /></div>
          )}

          {!offering && <div className="mt-auto pt-8">
            <button
              type="button"
              onClick={() => { if (firstMade) setStep(3); else void leaveThoughts() }}
              className="solid-button w-full min-h-[56px] rounded-2xl text-[17px] mb-4"
              style={pill(thoughts > 0)}
            >
              Next
            </button>
            <div className="flex items-center justify-between">
              <Dots at={2} />
              {thoughts === 0 && !firstMade && (
                <button type="button" onClick={afterThoughts} className="min-h-[44px] px-1 text-[15px]" style={{ color: 'var(--mut)' }}>
                  Skip for now
                </button>
              )}
            </div>
          </div>}
        </>
      ) : (
        <>
          <h1 className="mt-3 text-[34px] leading-[1.1]" style={{ fontFamily: 'var(--brand-font-display)', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--txt)' }}>
            A few things you love
          </h1>
          <p className="mt-3 text-[16px]" style={{ color: 'var(--brand-text-secondary)' }}>
            A film, a book, a record. They shape what you get to think about.
          </p>
          <div className="mt-6"><LovesStep onAdded={setLoves} dryRun={isPreview} /></div>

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
              {!started
                ? (loves > 0 ? 'Your picks are saved.' : 'Optional. You can add these any time.')
                : ready ? 'Something to think about is ready.' : 'Reading your thoughts in the background.'}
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
