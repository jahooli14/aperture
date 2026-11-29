/**
 * Hook to manage offline sync
 * Syncs pending captures when back online
 */

import { useState, useEffect, useCallback, useRef } from 'react'
import { db } from '../lib/db'
import { useOnlineStatus } from './useOnlineStatus'
import { useOfflineStore } from '../stores/useOfflineStore'

export function useOfflineSync() {
  const { isOnline, wasOffline } = useOnlineStatus()
  const [pendingCount, setPendingCount] = useState(0)
  const [isSyncing, setIsSyncing] = useState(false)
  const [lastSyncError, setLastSyncError] = useState<string | null>(null)
  const isSyncingRef = useRef(false)

  // Update pending count on mount and when online status changes, and
  // automatically drain any leftover captures when already online.
  useEffect(() => {
    void (async () => {
      await updatePendingCount()
      if (isOnline) {
        const pending = await db.getPendingCaptures()
        if (pending.some((c) => !c.audio_blob && Boolean(c.transcript?.trim()))) {
          void syncPendingCaptures()
        }
      }
    })()
  }, [isOnline])

  // Sync when coming back online
  useEffect(() => {
    if (wasOffline && isOnline) {
      syncPendingCaptures()
    }
  }, [wasOffline, isOnline])

  // Handle foreground delegation from Service Worker background sync
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type === 'SYNC_CAPTURES') {
        void syncPendingCaptures()
      }
    }
    navigator.serviceWorker.addEventListener('message', handleMessage)
    return () => navigator.serviceWorker.removeEventListener('message', handleMessage)
  }, [isOnline])

  async function updatePendingCount() {
    try {
      const count = await db.getPendingCaptureCount()
      setPendingCount(count)
      await useOfflineStore.getState().updateQueueSize()
    } catch (error) {
      console.error('Failed to get pending count:', error)
    }
  }

  async function syncPendingCaptures() {
    if (!isOnline || isSyncingRef.current) return

    isSyncingRef.current = true
    setIsSyncing(true)
    setLastSyncError(null)

    try {
      const pending = await db.getPendingCaptures()
      console.log(`Syncing ${pending.length} pending captures...`)

      let successCount = 0
      let failCount = 0

      for (const capture of pending) {
        // Blob captures (audio_blob, no transcript) are owned by the
        // 'capture_media' queue op in syncManager, which transcribes them
        // first. Posting them here would create an empty memory AND delete the
        // audio before it's ever transcribed — permanent loss of the note.
        if (capture.audio_blob || !capture.transcript) continue
        try {
          // Use same API as online voice captures
          const response = await fetch('/api/memories?capture=true', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              transcript: capture.transcript,
              source_reference: capture.source_reference ?? null,
            })
          })

          if (response.ok) {
            await db.deletePendingCapture(capture.id!)
            successCount++
            console.log(` Synced capture ${capture.id}`)
          } else {
            const contentType = response.headers.get('content-type')
            if (contentType?.includes('text/html')) {
              failCount++
              console.error(` Failed to sync capture ${capture.id}: API not available`)
            } else {
              failCount++
              console.error(` Failed to sync capture ${capture.id}:`, response.status)
            }
          }
        } catch (error) {
          failCount++
          console.error(` Failed to sync capture ${capture.id}:`, error)
        }
      }

      console.log(`Sync complete: ${successCount} success, ${failCount} failed`)

      if (failCount > 0) {
        setLastSyncError(`${failCount} captures failed to sync`)
      } else if (successCount > 0) {
        // Notify system to refresh UI
        window.dispatchEvent(new CustomEvent('memories-synced'))
      }

      await updatePendingCount()

      // Register background sync for remaining items
      if (failCount > 0 && 'serviceWorker' in navigator) {
        try {
          const registration = await navigator.serviceWorker.ready
          // @ts-ignore - Background Sync API not in TypeScript types yet
          if ('sync' in registration) {
            // @ts-ignore
            await registration.sync.register('sync-captures')
          }
        } catch (error) {
          console.warn('Background sync not supported:', error)
        }
      }
    } catch (error) {
      console.error('Sync failed:', error)
      setLastSyncError(error instanceof Error ? error.message : 'Sync failed')
    } finally {
      isSyncingRef.current = false
      setIsSyncing(false)
    }
  }

  async function addOfflineCapture(transcript: string, sourceReference?: string | null) {
    try {
      await db.addPendingCapture({ transcript, sourceReference })
      await updatePendingCount()
      console.log(' Capture queued for offline sync')

      // If online, try to sync immediately
      if (isOnline) {
        syncPendingCaptures()
      }
    } catch (error) {
      console.error('Failed to queue capture:', error)
      throw error
    }
  }

  async function clearPendingCaptures() {
    try {
      await db.clearAllPendingCaptures()
      await updatePendingCount()
      console.log(' Cleared all pending captures')
    } catch (error) {
      console.error('Failed to clear pending captures:', error)
      throw error
    }
  }

  return {
    pendingCount,
    isSyncing,
    lastSyncError,
    addOfflineCapture,
    syncPendingCaptures,
    clearPendingCaptures
  }
}
