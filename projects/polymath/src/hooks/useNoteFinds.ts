/**
 * Notes whose true thing landed unopened (lib/noteFinds.ts). Asks the
 * server on open, when the app comes back to the front, and every few
 * seconds for a minute and a half after a save.
 */
import { useEffect, useState } from 'react'
import { api } from '../lib/apiClient'
import { WAIT_EVERY_MS, WAIT_FOR_MS } from '../lib/noteFinds'

export function useNoteFinds(): string[] {
  const [landed, setLanded] = useState<string[]>([])
  useEffect(() => {
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let until = 0
    const look = async () => {
      try {
        const r = await api.get('utilities?resource=spark-further&finds=1') as { landed?: string[] }
        if (live) setLanded(Array.isArray(r?.landed) ? r.landed : [])
      } catch { /* next time */ }
      if (live && Date.now() < until) timer = setTimeout(() => void look(), WAIT_EVERY_MS)
    }
    const wait = () => { until = Date.now() + WAIT_FOR_MS; if (timer) clearTimeout(timer); timer = setTimeout(() => void look(), WAIT_EVERY_MS) }
    const now = () => { void look() }
    const front = () => { if (document.visibilityState === 'visible') void look() }
    void look()
    window.addEventListener('note-find-wait', wait)
    window.addEventListener('note-find-seen', now)
    document.addEventListener('visibilitychange', front)
    return () => {
      live = false
      if (timer) clearTimeout(timer)
      window.removeEventListener('note-find-wait', wait)
      window.removeEventListener('note-find-seen', now)
      document.removeEventListener('visibilitychange', front)
    }
  }, [])
  return landed
}
