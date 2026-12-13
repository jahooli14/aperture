/**
 * Watches notes still finding their true thing and reports whether one has
 * landed unopened (lib/noteFinds.ts). Polls only while something is waiting.
 */
import { useEffect, useState } from 'react'
import { api } from '../lib/apiClient'
import { dropStale, markLanded, readFinds, writeFinds } from '../lib/noteFinds'

export function useNoteFinds(): boolean {
  const [landed, setLanded] = useState(() => readFinds().landed.length > 0)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let live = true
    const sync = () => setLanded(readFinds().landed.length > 0)
    const tick = async () => {
      let f = dropStale(readFinds(), Date.now())
      for (const id of Object.keys(f.waiting)) {
        try {
          const r = await api.get(`utilities?resource=spark-further&memory_id=${encodeURIComponent(id)}`) as { steps?: unknown[] }
          if (r?.steps?.length) f = markLanded(f, id)
        } catch { /* try next time */ }
      }
      writeFinds(f)
      if (live && Object.keys(f.waiting).length) timer = setTimeout(() => void tick(), 10_000)
    }
    const start = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => void tick(), 10_000) }
    window.addEventListener('note-finds-changed', sync)
    window.addEventListener('note-find-wait', start)
    if (Object.keys(readFinds().waiting).length) start()
    return () => { live = false; if (timer) clearTimeout(timer); window.removeEventListener('note-finds-changed', sync); window.removeEventListener('note-find-wait', start) }
  }, [])
  return landed
}
