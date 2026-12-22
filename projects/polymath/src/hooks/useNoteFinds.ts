/**
 * Notes whose true thing landed unopened (lib/noteFinds.ts). Shares one
 * module-level subscription across VoiceFAB and AttentionSlot so Home never
 * fires duplicate requests on mount or visibilitychange.
 */
import { useEffect, useState } from 'react'
import { api } from '../lib/apiClient'
import { WAIT_EVERY_MS, WAIT_FOR_MS, withoutSeen } from '../lib/noteFinds'

let currentLanded: string[] = []
let inFlight: Promise<void> | null = null
let waitTimer: ReturnType<typeof setTimeout> | undefined
let waitUntilMs = 0
const listeners = new Set<(ids: string[]) => void>()

function broadcast(next: string[]) {
  currentLanded = next
  listeners.forEach(fn => fn(next))
}

async function lookShared() {
  if (inFlight) return inFlight
  inFlight = (async () => {
    try {
      const r = await api.get('utilities?resource=spark-further&finds=1', { fresh: true }) as { landed?: string[] }
      broadcast(Array.isArray(r?.landed) ? r.landed : [])
    } catch {
      /* next time */
    } finally {
      inFlight = null
    }
    if (listeners.size > 0 && Date.now() < waitUntilMs) {
      if (waitTimer) clearTimeout(waitTimer)
      waitTimer = setTimeout(() => void lookShared(), WAIT_EVERY_MS)
    }
  })()
  return inFlight
}

function handleWait() {
  waitUntilMs = Date.now() + WAIT_FOR_MS
  if (waitTimer) clearTimeout(waitTimer)
  waitTimer = setTimeout(() => void lookShared(), WAIT_EVERY_MS)
}

function handleSeen(e: Event) {
  const id = (e as CustomEvent<string | null>).detail
  broadcast(withoutSeen(currentLanded, id))
  void lookShared()
}

function handleVisibility() {
  if (document.visibilityState === 'visible') void lookShared()
}

export function useNoteFinds(): string[] {
  const [landed, setLanded] = useState<string[]>(currentLanded)

  useEffect(() => {
    const first = listeners.size === 0
    listeners.add(setLanded)
    setLanded(currentLanded)

    if (first) {
      window.addEventListener('note-find-wait', handleWait)
      window.addEventListener('note-find-seen', handleSeen)
      document.addEventListener('visibilitychange', handleVisibility)
      void lookShared()
    }

    return () => {
      listeners.delete(setLanded)
      if (listeners.size === 0) {
        if (waitTimer) {
          clearTimeout(waitTimer)
          waitTimer = undefined
        }
        window.removeEventListener('note-find-wait', handleWait)
        window.removeEventListener('note-find-seen', handleSeen)
        document.removeEventListener('visibilitychange', handleVisibility)
      }
    }
  }, [])

  return landed
}
