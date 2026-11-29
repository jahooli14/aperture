/**
 * Offline Store
 * Manages offline state and sync status
 */

import { create } from 'zustand'
import { getDeadLetterOperations, getQueueSize } from '../lib/offlineQueue'
import { db } from '../lib/db'

interface OfflineState {
  isOnline: boolean
  isSyncing: boolean // Push sync (uploading changes)
  isPulling: boolean // Pull sync (downloading updates)
  queueSize: number
  deadLetterCount: number
  lastSyncTime: number | null
  lastSyncResult: {
    success: number
    failed: number
    total: number
  } | null

  // Actions
  setOnlineStatus: (isOnline: boolean) => void
  setSyncing: (isSyncing: boolean) => void
  setPulling: (isPulling: boolean) => void
  updateQueueSize: () => Promise<void>
  setSyncResult: (result: { success: number; failed: number; total: number }) => void
}

export const useOfflineStore = create<OfflineState>((set) => ({
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  isSyncing: false,
  isPulling: false,
  queueSize: 0,
  deadLetterCount: 0,
  lastSyncTime: null,
  lastSyncResult: null,

  setOnlineStatus: (isOnline) => set({ isOnline }),

  setSyncing: (isSyncing) => set({ isSyncing }),
  
  setPulling: (isPulling) => set({ isPulling }),

  updateQueueSize: async () => {
    const [opsSize, pendingCaptures, deadLetter] = await Promise.all([
      getQueueSize(),
      db.getPendingCaptures(),
      getDeadLetterOperations(),
    ])
    // Audio blob captures are already tracked by a `capture_media` op in
    // OfflineQueue; only count standalone text captures here so we never
    // double-count or get stuck on an orphaned blob row.
    const textCapturesSize = pendingCaptures.filter(
      (c) => !c.audio_blob && Boolean(c.transcript?.trim())
    ).length
    set({
      queueSize: opsSize + textCapturesSize,
      deadLetterCount: deadLetter.length,
    })
  },

  setSyncResult: (result) =>
    set({
      lastSyncResult: result,
      lastSyncTime: Date.now(),
      isSyncing: false,
    }),
}))

export function markOnlineIfNeeded(): void {
  const state = useOfflineStore.getState()
  if (!state.isOnline) {
    state.setOnlineStatus(true)
  }
}
