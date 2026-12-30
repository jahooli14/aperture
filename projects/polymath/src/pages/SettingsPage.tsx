import React, { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { Loader2, LogOut } from 'lucide-react'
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
import { Fold, RepairRow, TimeSelect } from '../components/settings/SettingsBits'

const HOURS = Array.from({ length: 24 }, (_, i) => i)
const MINUTES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]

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
    } catch {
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
      <div className="max-w-2xl mx-auto px-5 pt-3 space-y-8">
        {/* What matters for a stretch of time. The card names itself. */}
        <section id="set-now" className="scroll-mt-4">
          <SeasonRow />
        </section>

        <section id="set-nudges" className="scroll-mt-4">
          <h2 className="eyebrow mb-3">Reminders</h2>
          <div className="space-y-3">
            <div className="glass-card-subtle">
              <div className="flex items-center justify-between gap-3 px-4 py-3.5 min-h-[44px]">
                <div>
                  <p className="text-[15px]" style={{ color: 'var(--txt)' }}>Daily voice note</p>
                  <p className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>One nudge a day to say something. Skipped if you already have.</p>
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
                  <span className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>Time</span>
                  <TimeSelect label="Daily voice note hour" value={voiceNoteHour} options={HOURS} onChange={h => updateVoiceNoteTime(h, voiceNoteMinute)} />
                  <span style={{ color: 'var(--brand-text-muted)' }}>:</span>
                  <TimeSelect label="Daily voice note minute" value={voiceNoteMinute} options={MINUTES} onChange={m => updateVoiceNoteTime(voiceNoteHour, m)} />
                </div>
              )}
              {voiceNoteError && (
                <p className="px-4 pb-3.5 text-[13px]" style={{ color: 'rgba(var(--color-error-rgb), 1)' }}>{voiceNoteError}</p>
              )}
            </div>
            <WeekendNudgeRow />
          </div>
        </section>

        <section id="set-appearance" className="scroll-mt-4">
          <h2 className="eyebrow mb-3">Look</h2>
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
                  className="min-h-[44px] p-3 rounded-xl flex items-center justify-center gap-2.5 font-bold seg"
                  data-on={isSelected ? 'true' : 'false'}
                >
                  <span
                    aria-hidden="true"
                    className="w-4 h-4 rounded-full flex-shrink-0"
                    style={{ background: option.swatch, border: '1.5px solid var(--edge-bold)' }}
                  />
                  <span>{option.label}</span>
                </button>
              )
            })}
          </div>
          <p className="eyebrow mt-4 mb-2">Text size</p>
          <div className="grid grid-cols-3 gap-3" role="group" aria-label="Text size">
            {fontSizeOptions.map((option) => {
              const isSelected = fontSize === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setFontSize(option.value)}
                  className="min-h-[44px] p-3 rounded-xl text-center font-bold seg"
                  data-on={isSelected ? 'true' : 'false'}
                  style={{ fontSize: option.value === 'small' ? '14px' : option.value === 'large' ? '18px' : '16px' }}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
          <div id="set-reader" className="scroll-mt-4 mt-4">
            <ReaderTextRow />
          </div>
        </section>

        {/* Rarely touched: folded so everyday settings stay short. */}
        <div className="border-t border-[var(--edge)]">
          <Fold id="set-tune" title="How it writes" open={tuneOpen} onToggle={() => setTuneOpen(o => !o)}>
            <div className="space-y-8">
              <div id="set-takes" className="scroll-mt-4">
                <p className="eyebrow mb-3">What you want from takes</p>
                <TakeBriefRow />
                <FullPrompt which="take_draft" label="the whole prompt that writes a take" />
                <FullPrompt which="take_judge" label="the whole prompt that scores a take" />
              </div>

              {/* The brief behind "Suggest a project". NULL in the DB means the
                  default; saving the unchanged default is the same as a reset. */}
              <div id="set-ideas" className="scroll-mt-4">
                <p className="eyebrow mb-2">The idea brief</p>
                <p className="text-[13px] mb-3" style={{ color: 'var(--brand-text-secondary)' }}>
                  Tell "Suggest a project" what kind of idea you want and what to avoid. Leave it blank for the default.
                </p>
                {briefError && !briefLoaded && (
                  <div className="mb-3 flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[13px]" style={{ background: 'var(--raised-2)', color: 'var(--brand-text-secondary)' }}>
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
                    border: `1.5px solid ${briefDirty ? 'var(--peach)' : 'var(--edge-bold)'}`,
                    color: 'var(--txt)',
                    minHeight: '200px',
                  }}
                />
                <div className="flex items-center justify-between gap-3 mt-3 flex-wrap">
                  <p className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>
                    {briefIsDefault ? 'On the default brief.' : 'Using your own brief.'}
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={handleResetBrief}
                      disabled={!briefLoaded || briefSaving || briefIsDefault}
                      className="soft-button min-h-[44px] !text-[14px]"
                    >
                      Reset
                    </button>
                    <button
                      onClick={handleSaveBrief}
                      disabled={!briefLoaded || briefSaving || !briefDirty}
                      className="solid-button min-h-[44px] !text-[14px] inline-flex items-center gap-1.5"
                    >
                      {briefSaving ? <><Loader2 size={14} className="animate-spin" aria-hidden /> Saving…</> : 'Save'}
                    </button>
                  </div>
                </div>
                <FullPrompt which="ideas" label="the whole prompt, with your brief in it" />
              </div>
            </div>
          </Fold>

          <Fold id="set-repair" title="Tidying up" open={repairOpen} onToggle={() => setRepairOpen(o => !o)}>
            <div className="space-y-2">
              <CatchUpRow />
              <RepairRow title="Find new connections" note="Re-scan everything for links between your ideas." busy={regenerating} onClick={handleRegenerateConnections} />
              <RepairRow title="Tidy old thoughts" note="Strip ums and uhs from older voice notes." busy={tidying} onClick={handleTidyThoughts} />
              <RepairRow title="Rescan tags" note="Re-tag every thought with the tags you use now." busy={rescanningTags} onClick={handleRescanTags} />
              <RepairRow title="Preview the welcome screens" note="What a new person sees. Nothing is saved." onClick={() => navigate('/onboarding?preview=1')} />
              <RepairRow
                title="Bring back the hints"
                note="Show the small hints on Today again."
                onClick={() => {
                  resetAllBreadcrumbs()
                  useJourneyStore.getState().reset?.()
                  addToast({ title: 'Hints are back', description: 'Open Today to see them.', variant: 'success' })
                }}
              />
            </div>
          </Fold>
        </div>

        <div className="flex justify-center">
          <button onClick={handleSignOut} className="inline-flex items-center gap-2 min-h-[44px] px-4 text-[13px] font-semibold" style={{ color: 'var(--brand-text-muted)' }}>
            <LogOut className="h-4 w-4" aria-hidden />
            Sign out
          </button>
        </div>
      </div>
    </motion.div>
  )
}
