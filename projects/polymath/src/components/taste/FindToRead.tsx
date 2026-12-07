/**
 * "Find me something to read": one article, picked from one thing of yours,
 * with a plain reason that quotes it. Save puts it in Saved to read through
 * the normal save flow; Another is remembered and handed to the next search.
 *
 * Usually instant: the server keeps a few finds ready (the bank) and
 * restocks after every verdict. Only an empty bank searches live, and then
 * the wait shows what it is reading around (FindSearching).
 */

import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Search, ExternalLink, Check } from 'lucide-react'
import { FindSearching } from './FindSearching'

interface Find { id: string | null; title: string; why: string; url: string; lead: string; host: string }

interface Props {
  onSave: (url: string) => Promise<boolean>
}

const API = '/api/reading?resource=read-find'

function sendVerdict(id: string, verdict: 'saved' | 'dismissed') {
  void fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, verdict }) }).catch(() => {})
}

/** Reads the NDJSON search answer line by line. Works the same if it all arrives at once. */
async function searchLive(avoid: string[], onSeeking: (t: string[]) => void): Promise<Find | null> {
  try {
    const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ avoid }) })
    if (!res.ok || !res.body) return null
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buf = ''
    let find: Find | null = null
    const read = (line: string) => {
      if (!line.trim()) return
      try {
        const msg = JSON.parse(line) as { seeking?: string[]; find?: Find | null }
        if (Array.isArray(msg.seeking)) onSeeking(msg.seeking)
        if (msg.find) find = msg.find
      } catch { /* half a line: wait for the rest */ }
    }
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true })
      const lines = buf.split('\n')
      buf = lines.pop() ?? ''
      lines.forEach(read)
    }
    read(buf)
    return find
  } catch {
    return null
  }
}

export function FindToRead({ onSave }: Props) {
  const still = useReducedMotion()
  const [bank, setBank] = useState<Find[]>([])
  const [busy, setBusy] = useState(false)
  const [topics, setTopics] = useState<string[]>([])
  const [none, setNone] = useState(false)
  const [skipped, setSkipped] = useState<string[]>([])
  const [exit, setExit] = useState<'save' | 'skip'>('skip')
  const [savedTitle, setSavedTitle] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch(API)
      .then(r => (r.ok ? r.json() : null))
      .then((data: { finds?: Find[]; find?: Find | null } | null) => {
        if (cancelled || !data) return
        setBank(Array.isArray(data.finds) ? data.finds : data.find ? [data.find] : [])
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!savedTitle) return
    const id = setTimeout(() => setSavedTitle(null), 2600)
    return () => clearTimeout(id)
  }, [savedTitle])

  const find = bank[0] ?? null

  const search = async (avoid: string[]) => {
    setBusy(true)
    setNone(false)
    setTopics([])
    const found = await searchLive(avoid, setTopics)
    setBank(found ? [found] : [])
    setNone(!found)
    setBusy(false)
  }

  const another = () => {
    if (!find) return
    if (find.id) sendVerdict(find.id, 'dismissed')
    const nextSkipped = [...skipped, find.title]
    setSkipped(nextSkipped)
    setExit('skip')
    const rest = bank.slice(1)
    setBank(rest)
    if (rest.length === 0) void search(nextSkipped)
  }

  const save = async () => {
    if (!find || saving) return
    setSaving(true)
    try {
      if (!(await onSave(find.url))) return
      if (find.id) sendVerdict(find.id, 'saved')
      setExit('save')
      setSavedTitle(find.title)
      setBank(b => b.slice(1))
    } finally {
      setSaving(false)
    }
  }

  const cardMotion = still
    ? {}
    : {
        initial: { opacity: 0, y: 16, scale: 0.98 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: exit === 'save' ? { opacity: 0, y: -24, scale: 0.96 } : { opacity: 0, x: -60, rotate: -2 },
        transition: { duration: 0.22, ease: 'easeOut' as const },
      }

  return (
    <section>
      <div className="flex items-baseline justify-between mb-2">
        <h2 className="eyebrow">Something to read</h2>
        {find && bank.length > 1 && (
          <span className="text-[12px]" style={{ color: 'var(--brand-text-muted)' }}>{bank.length - 1} more ready</span>
        )}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {find ? (
          <motion.div key={find.id ?? find.url} {...cardMotion}>
            <div className="pastel-panel on-pastel" style={{ background: 'var(--sky)' }}>
              <p className="text-[13px] font-semibold mb-2">{find.lead}</p>
              <a href={find.url} target="_blank" rel="noreferrer" className="card-title block mb-1" style={{ fontSize: 20 }}>
                {find.title} <ExternalLink className="inline h-4 w-4 align-[-2px]" aria-hidden />
              </a>
              <p className="text-[13px] mb-2">{find.host}</p>
              <p className="text-[15px] mb-4">{find.why}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="neon-button min-h-[48px] px-5" disabled={saving} onClick={() => void save()}>
                  {saving ? 'Saving…' : 'Save to read'}
                </button>
                <button type="button" className="quiet-pill min-h-[48px] px-4" disabled={saving} onClick={another}>Another</button>
              </div>
            </div>
          </motion.div>
        ) : busy ? (
          <motion.div key="searching" {...(still ? {} : { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } })}>
            <FindSearching topics={topics} />
          </motion.div>
        ) : (
          <motion.div key="idle" {...(still ? {} : { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } })}>
            <button
              type="button"
              className="glass-card w-full flex items-center gap-3 px-4 min-h-[56px] text-left"
              onClick={() => void search(skipped)}
            >
              <Search className="h-5 w-5 flex-shrink-0" aria-hidden />
              <span className="type-lead flex-1">{none ? 'Try again' : 'Find me something to read'}</span>
            </button>
            {none && (
              <p className="text-[13px] mt-2" style={{ color: 'var(--brand-text-muted)' }}>
                Nothing close enough this time. Better nothing than something off-topic.
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {savedTitle && (
          <motion.p
            className="text-[13px] mt-2 inline-flex items-center gap-1.5"
            style={{ color: 'var(--brand-text-secondary)' }}
            {...(still ? {} : { initial: { opacity: 0, y: 4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 } })}
          >
            <Check className="h-4 w-4" aria-hidden /> Saved to read
          </motion.p>
        )}
      </AnimatePresence>
    </section>
  )
}
