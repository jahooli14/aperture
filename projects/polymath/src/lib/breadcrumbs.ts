import { useEffect, useState, useCallback } from 'react'

export type BreadcrumbHintId =
  | 'welcome_strip'
  | 'home_update'
  | 'home_question'
  | 'home_mic'
  | 'taste_find'

const HINTS_STORAGE_KEY = 'theseus_seen_hints'
const ONBOARDING_SKIPPED_KEY = 'theseus_onboarding_skipped'
const HINTS_EVENT = 'theseus-hints-changed'

function readSeenSet(): Set<string> {
  try {
    const raw = localStorage.getItem(HINTS_STORAGE_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? new Set(parsed) : new Set()
  } catch {
    return new Set()
  }
}

function writeSeenSet(set: Set<string>): void {
  try {
    localStorage.setItem(HINTS_STORAGE_KEY, JSON.stringify([...set]))
  } catch {
    // Ignore storage quota/private mode errors
  }
}

export function hasSeenHint(id: BreadcrumbHintId): boolean {
  return readSeenSet().has(id)
}

export function markHintSeen(id: BreadcrumbHintId): void {
  const set = readSeenSet()
  if (set.has(id)) return
  set.add(id)
  writeSeenSet(set)
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(HINTS_EVENT))
  }
}

export function isOnboardingSkipped(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_SKIPPED_KEY) === '1'
  } catch {
    return false
  }
}

export function setOnboardingSkipped(skipped: boolean): void {
  try {
    if (skipped) {
      localStorage.setItem(ONBOARDING_SKIPPED_KEY, '1')
    } else {
      localStorage.removeItem(ONBOARDING_SKIPPED_KEY)
    }
  } catch {
    // Ignore storage errors
  }
}

export function resetAllBreadcrumbs(): void {
  try {
    localStorage.removeItem(HINTS_STORAGE_KEY)
    localStorage.removeItem(ONBOARDING_SKIPPED_KEY)
  } catch {
    // Ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(HINTS_EVENT))
  }
}

export function useBreadcrumbHint(id: BreadcrumbHintId): [boolean, () => void] {
  const [visible, setVisible] = useState(() => !hasSeenHint(id))

  useEffect(() => {
    const sync = () => setVisible(!hasSeenHint(id))
    sync()
    window.addEventListener(HINTS_EVENT, sync)
    return () => window.removeEventListener(HINTS_EVENT, sync)
  }, [id])

  const dismiss = useCallback(() => {
    markHintSeen(id)
    setVisible(false)
  }, [id])

  return [visible, dismiss]
}
