import React, { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { ChevronDown, RefreshCw, LogOut, Compass, RotateCcw } from 'lucide-react'
import { api } from '../lib/apiClient'
import { supabase } from '../lib/supabase'
import { useThemeStore } from '../stores/useThemeStore'
import { useJourneyStore } from '../stores/useJourneyStore'
import { resetAllBreadcrumbs } from '../lib/breadcrumbs'
import { useToast } from '../components/ui/toast'
import { useNotificationSettings } from '../stores/useNotificationSettings'
import { WeekendNudgeRow } from '../components/settings/WeekendNudgeRow'
import { SeasonRow } from '../components/settings/SeasonRow'
import { TakeBriefRow } from '../components/settings/TakeBriefRow'
import { FullPrompt } from '../components/settings/FullPrompt'
import { CatchUpRow } from '../components/settings/CatchUpRow'
import { ReaderTextRow } from '../components/settings/ReaderTextRow'
import { getStoredTheme, setTheseusTheme, type TheseusTheme } from '../components/nav/AppHeader'

const themeOptions: { value: TheseusTheme; label: string; swatch: string }[] = [
  { value: 'paper', label: 'Warm Paper', swatch: '#f7f3ea' },
  { value: 'ink', label: 'Dark Ink', swatch: '#11152a' },
]

const fontSizeOptions = [
  { value: 'small' as const, label: 'Small' },
  { value: 'normal' as const, label: 'Medium' },
  { value: 'large' as const, label: 'Large' }
]

export function SettingsPage() {
  const navigate = useNavigate()
  const [tuneOpen, setTuneOpen] = useState(false)
  const [repairOpen, setRepairOpen] = useState(false)
  const { fontSize, setFontSize } = useThemeStore()
  const [theme, setTheme] = useState<TheseusTheme>(() => getStoredTheme())
  const { addToast } = useToast()
  const [regenerating, setRegenerating] = useState(false)
  const [tidying, setTidying] = useState(false)
  const [rescanningTags, setRescanningTags] = useState(false)

  // Customisable "suggest a project" editorial brief. Loaded on mount;
  // null prompt means the user is on the built-in default. The textarea
  // shows defaultBrief when prompt is null so the user can see what
  // they'd be editing before they commit to overriding it.
  const [defaultBrief, setDefaultBrief] = useState<string>('')
  const [draftBrief, setDraftBrief] = useState<string>('')
  const [savedBrief, setSavedBrief] = useState<string | null>(null)
  const [briefLoaded, setBriefLoaded] = useState(false)
  const [briefError, setBriefError] = useState(false)
  const [briefSaving, setBriefSaving] = useState(false)

  const loadBrief = async () => {
    setBriefError(false)
    try {
      const res = (await api.get('utilities?resource=idea-prompt')) as {
        prompt: string | null
        default: string
      } | null
      if (!res || typeof res.default !== 'string') {
        setBriefError(true)
        return
      }
      setDefaultBrief(res.default)
      setSavedBrief(res.prompt ?? null)
      setDraftBrief(res.prompt ?? res.default)
      setBriefLoaded(true)
    } catch {
      setBriefError(true)
    }
  }

  useEffect(() => {
    if (tuneOpen && !briefLoaded && !briefError) {
      void loadBrief()
    }
  }, [tuneOpen, briefLoaded, briefError])

  const briefDirty = briefLoaded && draftBrief.trim() !== (savedBrief ?? defaultBrief).trim()
  const briefIsDefault = (savedBrief ?? '').trim().length === 0

  const handleSaveBrief = async () => {
    setBriefSaving(true)
    try {
      const trimmed = draftBrief.trim()
      // Treat "exactly equals the default" as a reset so the user can't
      // end up with a stored copy of the default that drifts from later
      // server-side updates.
      const next = trimmed === defaultBrief.trim() || trimmed.length === 0 ? null : draftBrief
      const res = (await api.post('utilities?resource=idea-prompt', { prompt: next })) as {
        prompt: string | null
      }
      setSavedBrief(res.prompt)
      if (res.prompt === null) setDraftBrief(defaultBrief)
      addToast({ title: 'Brief saved', variant: 'success' })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Try again in a moment.'
      addToast({ title: 'Save failed', description: msg, variant: 'destructive' })
    } finally {
      setBriefSaving(false)
    }
  }

  const handleResetBrief = async () => {
    setBriefSaving(true)
    try {
      await api.post('utilities?resource=idea-prompt', { prompt: null })
      setSavedBrief(null)
      setDraftBrief(defaultBrief)
      addToast({ title: 'Reset to default', variant: 'success' })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Try again in a moment.'
      addToast({ title: 'Reset failed', description: msg, variant: 'destructive' })
    } finally {
      setBriefSaving(false)
    }
  }

  const {
    voiceNoteEnabled, voiceNoteHour, voiceNoteMinute, voiceNoteError,
    toggleVoiceNote, updateVoiceNoteTime,
  } = useNotificationSettings()

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    navigate('/login')
  }

  const handleRegenerateConnections = async () => {
    setRegenerating(true)
    try {
      const response = await fetch('/api/connections?resource=regenerate', {
        method: 'POST'
      })

      if (!response.ok) throw new Error('Regeneration failed')

      const result = await response.json()
      addToast({
        title: 'Connections rebuilt',
        description: result.message,
        variant: 'success'
      })
    } catch (error) {
      addToast({
        title: 'Couldn\'t rebuild connections',
        description: 'Try again in a moment.',
        variant: 'destructive'
      })
    } finally {
      setRegenerating(false)
    }
  }

  const handleTidyThoughts = async () => {
    setTidying(true)
    try {
      const res = await api.post('memories?action=backfill-tidy', {}, { timeout: 120_000 }) as { updated?: number; unchanged?: number; total?: number }
      const updated = res.updated ?? 0
      const total = res.total ?? 0
      addToast({
        title: 'Old thoughts tidied',
        description: updated > 0
          ? `Cleaned up ${updated} of ${total} voice notes.`
          : 'Nothing needed cleaning.',
        variant: 'success',
      })
    } catch {
      addToast({
        title: 'Tidy failed',
        description: 'Try again in a moment.',
        variant: 'destructive',
      })
    } finally {
      setTidying(false)
    }
  }

  const handleRescanTags = async () => {
    setRescanningTags(true)
    try {
      const res = await api.post('memories?action=rescan-tags', {}, { timeout: 90_000 }) as { updated?: number; total?: number; vocabulary_size?: number }
      const updated = res.updated ?? 0
      const total = res.total ?? 0
      const vocab = res.vocabulary_size ?? 0
      addToast({
        title: 'Tags refreshed',
        description: total > 0
          ? `Updated ${updated} of ${total} thoughts. ${vocab} tags total.`
          : 'No thoughts to scan yet.',
        variant: 'success',
      })
    } catch {
      addToast({
        title: 'Rescan failed',
        description: 'Try again in a moment.',
        variant: 'destructive',
      })
    } finally {
      setRescanningTags(false)
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.1 }}
    >
      <div className="min-h-screen page-bottom">
        <div className="pt-3" />

        {/* What matters for a stretch of time. */}
        <section id="set-now" className="scroll-mt-4 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mb-10">
          <h2 className="section-heading">this <span className="accent">season</span></h2>
          <SeasonRow />
        </section>

        <section id="set-nudges" className="scroll-mt-4 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mb-10">
          <h2 className="section-heading">when it <span className="accent">nudges you</span></h2>
          <div className="space-y-3">

              {/* Daily voice note */}
              <div
                className="rounded-2xl"
                style={{
                  background: 'var(--raised)',
                  border: '1.5px solid var(--edge-bold)',
                }}
              >
                <div className="flex items-center justify-between gap-3 px-4 py-3.5 min-h-[44px]">
                  <div>
                    <p className="text-[15px] font-medium" style={{ color: 'var(--txt)' }}>Daily voice note</p>
                    <p className="text-[12px]" style={{ color: 'var(--mut)' }}>One nudge a day to say something. Recent notes weigh most in your daily take. Skipped once you've captured one.</p>
                  </div>
                  <button
                    onClick={() => toggleVoiceNote(!voiceNoteEnabled)}
                    className="switch"
                    data-on={voiceNoteEnabled}
                    role="switch"
                    aria-checked={voiceNoteEnabled}
                    aria-label="Daily voice note"
                  >
                    <span />
                  </button>
                </div>
                {voiceNoteEnabled && (
                  <div className="px-4 pb-3.5 flex items-center gap-3 pt-1">
                    <span className="text-[12px]" style={{ color: 'var(--mut)' }}>Time</span>
                    <select
                      value={voiceNoteHour}
                      onChange={e => updateVoiceNoteTime(Number(e.target.value), voiceNoteMinute)}
                      aria-label="Daily voice note hour"
                      className="min-h-[44px] rounded-xl px-3 text-[14px] font-medium"
                      style={{
                        background: 'var(--raised-2)',
                        color: 'var(--txt)',
                        border: '1.5px solid var(--edge-bold)',
                      }}
                    >
                      {Array.from({ length: 24 }, (_, i) => (
                        <option key={i} value={i} style={{ background: 'var(--brand-bg)' }}>
                          {String(i).padStart(2, '0')}
                        </option>
                      ))}
                    </select>
                    <span style={{ color: 'var(--mut)' }}>:</span>
                    <select
                      value={voiceNoteMinute}
                      onChange={e => updateVoiceNoteTime(voiceNoteHour, Number(e.target.value))}
                      aria-label="Daily voice note minute"
                      className="min-h-[44px] rounded-xl px-3 text-[14px] font-medium"
                      style={{
                        background: 'var(--raised-2)',
                        color: 'var(--txt)',
                        border: '1.5px solid var(--edge-bold)',
                      }}
                    >
                      {[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map(m => (
                        <option key={m} value={m} style={{ background: 'var(--brand-bg)' }}>
                          {String(m).padStart(2, '0')}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {voiceNoteError && (
                  <div className="px-4 pb-3.5">
                    <p className="text-[12px]" style={{ color: "rgba(var(--color-error-rgb), 1)" }}>{voiceNoteError}</p>
                  </div>
                )}
              </div>

              <WeekendNudgeRow />
          </div>
        </section>

        <section id="set-appearance" className="scroll-mt-4 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mb-10">
          <h2 className="section-heading">how it <span className="accent">looks &amp; reads</span></h2>
          <p className="eyebrow mb-2">Appearance</p>
          <div className="grid grid-cols-2 gap-3" role="group" aria-label="Appearance">
            {themeOptions.map((option) => {
              const isSelected = theme === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setTheme(option.value)
                    setTheseusTheme(option.value)
                  }}
                  className={`min-h-[44px] p-3 rounded-xl flex items-center justify-center gap-2.5 font-bold ${isSelected ? 'solid-button' : 'soft-button'}`}
                >
                  <span
                    aria-hidden="true"
                    className="w-4 h-4 rounded-full flex-shrink-0"
                    style={{
                      background: option.swatch,
                      border: '1.5px solid var(--edge-bold)',
                    }}
                  />
                  <span>{option.label}</span>
                </button>
              )
            })}
          </div>

          <div id="set-reader" className="scroll-mt-4 mt-6">
            <p className="eyebrow mb-1">Reader</p>
            <ReaderTextRow />
            <p className="eyebrow mt-5 mb-2">Text size</p>
            <div className="grid grid-cols-3 gap-3" role="group" aria-label="Text size">
              {fontSizeOptions.map((option) => {
                const isSelected = fontSize === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setFontSize(option.value)}
                    className={`min-h-[44px] p-3 rounded-xl text-center font-bold ${isSelected ? 'solid-button' : 'soft-button'}`}
                    style={{
                      fontSize: option.value === 'small' ? '14px' : option.value === 'large' ? '18px' : '16px',
                    }}
                  >
                    {option.label}
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        {/* Raw AI prompt controls — collapsed by default so everyday settings stay clean. */}
        <section id="set-tune" className="scroll-mt-4 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mb-10">
          <button
            type="button"
            onClick={() => setTuneOpen(o => !o)}
            aria-expanded={tuneOpen}
            className="w-full flex items-center justify-between text-left min-h-[44px]"
          >
            <h2 className="section-heading" style={{ margin: 0 }}>tune how it <span className="accent">writes</span></h2>
            <ChevronDown
              className="h-5 w-5 transition-transform"
              style={{ color: 'var(--brand-text-muted)', transform: tuneOpen ? 'rotate(180deg)' : 'none' }}
            />
          </button>
          {tuneOpen && (
            <div className="space-y-8 mt-5">
              {/* What you want from the daily thing to carry, in your own words. */}
              <div id="set-takes" className="scroll-mt-4">
                <p className="eyebrow mb-3">What you want from takes</p>
                <TakeBriefRow />
                <FullPrompt which="take_draft" label="the whole prompt that writes a take" />
                <FullPrompt which="take_judge" label="the whole prompt that scores a take" />
              </div>

              {/* Suggest-an-idea brief — user-editable prompt that shapes what the
                  home "suggest a project" button produces. Plain English, free
                  text, saved per-user. NULL in the DB means "use the default";
                  saving the unchanged default behaves the same as a reset. */}
              <div id="set-ideas" className="scroll-mt-4">
                <p className="eyebrow mb-2">The idea brief</p>

                <p className="text-sm mb-4" style={{ color: 'var(--brand-text-secondary)' }}>
                  Tell the "suggest a project" button what kind of idea you want and what to steer clear of. Leave it blank and it uses the default.
                </p>

                <div>
                  {briefError && !briefLoaded && (
                    <div className="mb-3 flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[13px]" style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--brand-text-secondary)' }}>
                      <span>Couldn't load your brief.</span>
                      <button type="button" onClick={() => void loadBrief()} className="underline font-semibold">Retry</button>
                    </div>
                  )}
                  <textarea
                    value={draftBrief}
                    onChange={(e) => setDraftBrief(e.target.value)}
                    disabled={!briefLoaded || briefSaving}
                    placeholder={briefLoaded ? 'e.g. Something I can finish in a weekend, with my hands. Nothing that needs an app.' : briefError ? 'Unavailable' : 'Loading…'}
                    spellCheck={false}
                    rows={7}
                    className="w-full p-3 rounded-xl text-[15px] leading-relaxed resize-y"
                    style={{
                      background: 'var(--raised)',
                      border: '1.5px solid var(--edge-bold)',
                      color: 'var(--txt)',
                      ...(briefDirty ? { boxShadow: '0 0 0 2px var(--peach)' } : {}),
                      minHeight: '200px',
                    }}
                  />
                </div>

                <div className="flex items-center justify-between gap-3 mt-4 flex-wrap">
                  <div className="text-xs" style={{ color: 'var(--mut)' }}>
                    {briefIsDefault ? 'On the default brief.' : 'Using your custom brief.'}
                    {' '}
                    {draftBrief.length} characters
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={handleResetBrief}
                      disabled={!briefLoaded || briefSaving || briefIsDefault}
                      className="soft-button min-h-[44px] !text-[14px]"
                      title="Throw away your changes and go back to the default brief"
                    >
                      Reset to default
                    </button>
                    <button
                      onClick={handleSaveBrief}
                      disabled={!briefLoaded || briefSaving || !briefDirty}
                      className="solid-button min-h-[44px] !text-[14px]"
                    >
                      {briefSaving ? 'Saving…' : 'Save'}
                    </button>
                  </div>
                </div>
                <FullPrompt which="ideas" label="the whole prompt, with your brief in it" />
              </div>
            </div>
          )}
        </section>

        <section id="set-repair" className="scroll-mt-4 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mb-10">
          <button
            type="button"
            onClick={() => setRepairOpen(o => !o)}
            aria-expanded={repairOpen}
            className="w-full flex items-center justify-between text-left min-h-[44px]"
          >
            <h2 className="section-heading" style={{ margin: 0 }}>fix <span className="accent">things</span></h2>
            <ChevronDown
              className="h-5 w-5 transition-transform"
              style={{ color: 'var(--brand-text-muted)', transform: repairOpen ? 'rotate(180deg)' : 'none' }}
            />
          </button>
          {repairOpen && (
            <div className="space-y-4 mt-4">
              <CatchUpRow />

              {/* Regenerate Connections */}
              <button
                onClick={handleRegenerateConnections}
                disabled={regenerating}
                className="w-full min-h-[44px] flex items-center gap-4 p-4 rounded-2xl text-left transition-colors"
                style={{
                  background: 'var(--raised)',
                  border: '1.5px solid var(--edge-bold)',
                }}
              >
                <div
                  className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
                  style={{
                    background: 'var(--raised-2)',
                    border: '1.5px solid var(--edge)',
                  }}
                >
                  <RefreshCw className={`w-5 h-5 ${regenerating ? 'animate-spin' : ''}`} style={{ color: 'rgb(var(--brand-primary-rgb))' }} />
                </div>
                <div className="flex-1">
                  <h3 className="card-title" style={{ color: 'var(--txt)' }}>
                    Find new connections
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--mut)' }}>
                    Re-scan everything for new links between your ideas.
                  </p>
                </div>
              </button>

              {/* Tidy old thoughts — strip ums and uhs from existing voice notes */}
              <button
                onClick={handleTidyThoughts}
                disabled={tidying}
                className="w-full min-h-[44px] flex items-center gap-4 p-4 rounded-2xl text-left transition-colors"
                style={{
                  background: 'var(--raised)',
                  border: '1.5px solid var(--edge-bold)',
                }}
              >
                <div
                  className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
                  style={{
                    background: 'var(--raised-2)',
                    border: '1.5px solid var(--edge)',
                  }}
                >
                  <RefreshCw className={`w-5 h-5 ${tidying ? 'animate-spin' : ''}`} style={{ color: 'rgb(var(--brand-primary-rgb))' }} />
                </div>
                <div className="flex-1">
                  <h3 className="card-title" style={{ color: 'var(--txt)' }}>
                    Tidy old thoughts
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--mut)' }}>
                    Strip ums and uhs from voice notes you captured before this update.
                  </p>
                </div>
              </button>

              {/* Rescan tags — re-run AI tag assignment across the corpus
                  using the user's current tag vocabulary. Tags stay current
                  as the vocabulary grows. */}
              <button
                onClick={handleRescanTags}
                disabled={rescanningTags}
                className="w-full min-h-[44px] flex items-center gap-4 p-4 rounded-2xl text-left transition-colors"
                style={{
                  background: 'var(--raised)',
                  border: '1.5px solid var(--edge-bold)',
                }}
              >
                <div
                  className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
                  style={{
                    background: 'var(--raised-2)',
                    border: '1.5px solid var(--edge)',
                  }}
                >
                  <RefreshCw className={`w-5 h-5 ${rescanningTags ? 'animate-spin' : ''}`} style={{ color: 'rgb(var(--brand-primary-rgb))' }} />
                </div>
                <div className="flex-1">
                  <h3 className="card-title" style={{ color: 'var(--txt)' }}>
                    Rescan tags
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--mut)' }}>
                    Re-tag every thought using your current vocabulary, so old notes pick up tags you've added since.
                  </p>
                </div>
              </button>

              <p className="eyebrow pt-2" style={{ color: 'var(--mut)' }}>
                Onboarding &amp; walkthrough
              </p>

              <button
                type="button"
                onClick={() => navigate('/onboarding?preview=1')}
                className="w-full min-h-[44px] flex items-center gap-4 p-4 rounded-2xl text-left transition-colors"
                style={{
                  background: 'var(--raised)',
                  border: '1.5px solid var(--edge-bold)',
                }}
              >
                <div
                  className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
                  style={{
                    background: 'var(--butter)',
                    border: '1.5px solid #11152a',
                  }}
                >
                  <Compass className="w-5 h-5 text-[#11152a]" />
                </div>
                <div className="flex-1">
                  <h3 className="card-title" style={{ color: 'var(--txt)' }}>
                    Preview welcome flow
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--mut)' }}>
                    Step through what a brand-new user sees without saving anything to your corpus.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  resetAllBreadcrumbs()
                  useJourneyStore.getState().reset?.()
                  addToast({
                    title: 'Walkthrough & hints reset',
                    description: 'Open Today to see the quick guide and card hints again.',
                    variant: 'success',
                  })
                }}
                className="w-full min-h-[44px] flex items-center gap-4 p-4 rounded-2xl text-left transition-colors"
                style={{
                  background: 'var(--raised)',
                  border: '1.5px solid var(--edge-bold)',
                }}
              >
                <div
                  className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
                  style={{
                    background: 'var(--raised-2)',
                    border: '1.5px solid var(--edge)',
                  }}
                >
                  <RotateCcw className="w-5 h-5" style={{ color: 'rgb(var(--brand-primary-rgb))' }} />
                </div>
                <div className="flex-1">
                  <h3 className="card-title" style={{ color: 'var(--txt)' }}>
                    Reset starter hints
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--mut)' }}>
                    Bring back the “how this works” strip and inline card breadcrumbs on Today.
                  </p>
                </div>
              </button>

            </div>
          )}
        </section>

        <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mb-10">
          <button
            onClick={handleSignOut}
            className="soft-button w-full"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </section>
      </div>
    </motion.div>
  )
}
