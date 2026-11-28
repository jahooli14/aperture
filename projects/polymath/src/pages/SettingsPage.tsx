import React, { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { ChevronDown, RefreshCw, LogOut } from 'lucide-react'
import { api } from '../lib/apiClient'
import { supabase } from '../lib/supabase'
import { useThemeStore } from '../stores/useThemeStore'
import { useToast } from '../components/ui/toast'
import { useNotificationSettings } from '../stores/useNotificationSettings'
import { WeekendNudgeRow } from '../components/settings/WeekendNudgeRow'
import { SeasonRow } from '../components/settings/SeasonRow'
import { TakeBriefRow } from '../components/settings/TakeBriefRow'
import { FullPrompt } from '../components/settings/FullPrompt'
import { CatchUpRow } from '../components/settings/CatchUpRow'
import { ReaderTextRow } from '../components/settings/ReaderTextRow'

const fontSizeOptions = [
  { value: 'small' as const, label: 'Small' },
  { value: 'normal' as const, label: 'Medium' },
  { value: 'large' as const, label: 'Large' }
]

export function SettingsPage() {
  const navigate = useNavigate()
  const [repairOpen, setRepairOpen] = useState(false)
  const { fontSize, setFontSize } = useThemeStore()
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
  const [briefSaving, setBriefSaving] = useState(false)

  useEffect(() => {
    ;(async () => {
      try {
        const res = (await api.get('utilities?resource=idea-prompt')) as {
          prompt: string | null
          default: string
        } | null
        if (!res || typeof res.default !== 'string') return
        setDefaultBrief(res.default)
        setSavedBrief(res.prompt ?? null)
        setDraftBrief(res.prompt ?? res.default)
      } catch {
        // Silent — section just stays empty until the user retries.
      } finally {
        setBriefLoaded(true)
      }
    })()
  }, [])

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
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <header className="page-masthead">
            <div className="page-masthead-text">
              <h1 className="page-hero">Settings</h1>
            </div>
          </header>
        </div>

        {/* What matters for a stretch of time. */}
        <section id="set-now" className="scroll-mt-4 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mb-10">
          <h2 className="section-heading">what <span className="accent">matters now</span></h2>
          <SeasonRow />
        </section>

        {/* What it has worked out about you. */}
        <section id="set-keeps" className="scroll-mt-4 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mb-10">
          <h2 className="section-heading">the picture <span className="accent">of you</span></h2>
          <button className="text-[15px] min-h-[44px] font-medium" style={{ color: 'rgb(var(--brand-primary-rgb))' }} onClick={() => navigate('/you')}>
            What it knows about you →
          </button>
        </section>

        {/* What you want from the daily thing to carry, in your own words. */}
        <section id="set-takes" className="scroll-mt-4 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mb-10">
          <h2 className="section-heading">what you want from <span className="accent">takes</span></h2>
          <TakeBriefRow />
          <FullPrompt which="take_draft" label="the whole prompt that writes a take" />
          <FullPrompt which="take_judge" label="the whole prompt that scores a take" />
        </section>

        {/* Suggest-an-idea brief — user-editable prompt that shapes what the
            home "suggest a project" button produces. Plain English, free
            text, saved per-user. NULL in the DB means "use the default";
            saving the unchanged default behaves the same as a reset. */}
        <section id="set-ideas" className="scroll-mt-4 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mb-10">
          <div>
            <h2 className="section-heading">the idea <span className="accent">brief</span></h2>

            <p className="text-sm mb-4" style={{ color: 'var(--brand-text-secondary)' }}>
              Tell the "suggest a project" button what kind of idea you want and what to steer clear of. Leave it blank and it uses the default.
            </p>

            <div
              className="rounded-xl p-1"
              style={{
                background: 'var(--glass-surface)',
                border: briefDirty ? '1px solid rgba(var(--brand-primary-rgb), 0.4)' : '1px solid var(--glass-surface-hover)',
              }}
            >
              <textarea
                value={draftBrief}
                onChange={(e) => setDraftBrief(e.target.value)}
                disabled={!briefLoaded || briefSaving}
                placeholder={briefLoaded ? 'e.g. Something I can finish in a weekend, with my hands. Nothing that needs an app.' : 'Loading…'}
                spellCheck={false}
                rows={7}
                className="w-full p-3 rounded-lg text-sm leading-relaxed font-mono resize-y outline-none bg-transparent"
                style={{
                  color: 'var(--brand-text-primary)',
                  minHeight: '200px',
                }}
              />
            </div>

            <div className="flex items-center justify-between gap-3 mt-4 flex-wrap">
              <div className="text-xs" style={{ color: 'var(--brand-text-secondary)' }}>
                {briefIsDefault ? 'On the default brief.' : 'Using your custom brief.'}
                {' '}
                {draftBrief.length} characters
              </div>
              <div className="flex gap-2">
                <button
                  onClick={handleResetBrief}
                  disabled={!briefLoaded || briefSaving || briefIsDefault}
                  className="px-4 py-2 rounded-lg text-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                  style={{
                    background: 'var(--glass-surface)',
                    color: 'var(--brand-text-secondary)',
                    border: '1px solid var(--glass-surface-hover)',
                  }}
                  title="Throw away your changes and go back to the default brief"
                >
                  Reset to default
                </button>
                <button
                  onClick={handleSaveBrief}
                  disabled={!briefLoaded || briefSaving || !briefDirty}
                  className="px-4 py-2 rounded-lg text-sm font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                  style={{
                    background: briefDirty ? 'rgb(var(--brand-primary-rgb))' : 'var(--glass-surface)',
                    color: briefDirty ? 'white' : 'var(--brand-text-secondary)',
                  }}
                >
                  {briefSaving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </div>
            <FullPrompt which="ideas" label="the whole prompt, with your brief in it" />
          </div>
        </section>

        <section id="set-nudges" className="scroll-mt-4 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mb-10">
          <h2 className="section-heading">when it <span className="accent">nudges you</span></h2>
          <div className="space-y-3">

              {/* Daily voice note */}
              <div className="glass-card-subtle">
                <div className="flex items-center justify-between px-4 py-3.5">
                  <div>
                    <p className="text-[15px]" style={{ color: "var(--brand-text-secondary)" }}>Daily voice note</p>
                    <p className="text-[12px]" style={{ color: "var(--brand-text-muted)" }}>One nudge a day to say something. Recent notes weigh most in your daily take. Skipped once you've captured one.</p>
                  </div>
                  <button
                    onClick={() => toggleVoiceNote(!voiceNoteEnabled)}
                    className="relative h-7 w-12 rounded-full transition-all flex-shrink-0"
                    style={{ background: voiceNoteEnabled ? 'rgba(var(--brand-primary-rgb), 0.65)' : 'var(--glass-surface-hover)' }}
                  >
                    <div className="absolute top-1 h-5 w-5 rounded-full bg-white transition-all" style={{ left: voiceNoteEnabled ? '26px' : '4px' }} />
                  </button>
                </div>
                {voiceNoteEnabled && (
                  <div className="px-4 pb-3.5 flex items-center gap-3 border-t border-[var(--glass-surface)] pt-3">
                    <span className="text-[12px]" style={{ color: "var(--brand-text-muted)" }}>Time</span>
                    <select
                      value={voiceNoteHour}
                      onChange={e => updateVoiceNoteTime(Number(e.target.value), voiceNoteMinute)}
                      className="rounded-lg px-2 py-1 text-[13px] outline-none"
                      style={{ background: 'var(--glass-surface)', color: "var(--brand-text-secondary)" }}
                    >
                      {Array.from({ length: 24 }, (_, i) => (
                        <option key={i} value={i} style={{ background: 'var(--brand-bg)' }}>
                          {String(i).padStart(2, '0')}
                        </option>
                      ))}
                    </select>
                    <span style={{ color: "var(--brand-text-muted)" }}>:</span>
                    <select
                      value={voiceNoteMinute}
                      onChange={e => updateVoiceNoteTime(voiceNoteHour, Number(e.target.value))}
                      className="rounded-lg px-2 py-1 text-[13px] outline-none"
                      style={{ background: 'var(--glass-surface)', color: "var(--brand-text-secondary)" }}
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

        <section id="set-reader" className="scroll-mt-4 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mb-10">
          <h2 className="section-heading">how it <span className="accent">reads</span></h2>
          <ReaderTextRow />
          <p className="eyebrow mt-6 mb-2">Text size</p>
          <div className="grid grid-cols-3 gap-3">
            {fontSizeOptions.map((option) => {
              const isSelected = fontSize === option.value
              return (
                <button
                  key={option.value}
                  onClick={() => setFontSize(option.value)}
                  className="min-h-[44px] p-3 rounded-xl text-center border font-medium"
                  style={{
                    background: isSelected ? 'rgba(var(--brand-primary-rgb), 0.12)' : 'var(--glass-surface)',
                    borderColor: isSelected ? 'var(--brand-primary)' : 'var(--glass-surface)',
                    color: isSelected ? 'var(--brand-primary)' : 'var(--brand-text-primary)',
                    fontSize: option.value === 'small' ? '14px' : option.value === 'large' ? '18px' : '16px',
                  }}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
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
                className="w-full flex items-center gap-4 p-4 rounded-xl backdrop-blur-xl transition-all text-left group hover:bg-brand-primary/5 hover:border-brand-primary/20 border"
                style={{
                  background: 'rgba(var(--brand-primary-rgb), 0.05)',
                  borderColor: 'rgba(var(--brand-primary-rgb), 0.15)'
                }}
              >
                <div className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0" style={{
                  background: 'rgba(var(--brand-primary-rgb), 0.15)'
                }}>
                  <RefreshCw className={`w-5 h-5 ${regenerating ? 'animate-spin' : ''}`} style={{ color: "var(--brand-primary)" }} />
                </div>
                <div className="flex-1">
                  <h3 className="card-title">
                    Find new connections
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--brand-text-secondary)' }}>
                    Re-scan everything for new links between your ideas.
                  </p>
                </div>
              </button>

              {/* Tidy old thoughts — strip ums and uhs from existing voice notes */}
              <button
                onClick={handleTidyThoughts}
                disabled={tidying}
                className="w-full flex items-center gap-4 p-4 rounded-xl backdrop-blur-xl transition-all text-left group hover:bg-brand-primary/5 hover:border-brand-primary/20 border"
                style={{
                  background: 'rgba(var(--brand-primary-rgb), 0.05)',
                  borderColor: 'rgba(var(--brand-primary-rgb), 0.15)'
                }}
              >
                <div className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0" style={{
                  background: 'rgba(var(--brand-primary-rgb), 0.15)'
                }}>
                  <RefreshCw className={`w-5 h-5 ${tidying ? 'animate-spin' : ''}`} style={{ color: "var(--brand-primary)" }} />
                </div>
                <div className="flex-1">
                  <h3 className="card-title">
                    Tidy old thoughts
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--brand-text-secondary)' }}>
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
                className="w-full flex items-center gap-4 p-4 rounded-xl backdrop-blur-xl transition-all text-left group hover:bg-brand-primary/5 hover:border-brand-primary/20 border"
                style={{
                  background: 'rgba(var(--brand-primary-rgb), 0.05)',
                  borderColor: 'rgba(var(--brand-primary-rgb), 0.15)'
                }}
              >
                <div className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0" style={{
                  background: 'rgba(var(--brand-primary-rgb), 0.15)'
                }}>
                  <RefreshCw className={`w-5 h-5 ${rescanningTags ? 'animate-spin' : ''}`} style={{ color: "var(--brand-primary)" }} />
                </div>
                <div className="flex-1">
                  <h3 className="card-title">
                    Rescan tags
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--brand-text-secondary)' }}>
                    Re-tag every thought using your current vocabulary, so old notes pick up tags you've added since.
                  </p>
                </div>
              </button>

            </div>
          )}
        </section>

        <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mb-10">
          <button
            onClick={handleSignOut}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-[15px] font-medium transition-all"
            style={{ background: 'var(--glass-surface)', border: '1px solid var(--glass-surface-hover)', color: 'var(--brand-text-secondary)' }}
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </section>
      </div>
    </motion.div>
  )
}
