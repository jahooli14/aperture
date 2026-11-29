/**
 * Offline Indicator Component
 * Shows offline/online status and pending sync count
 */

import { WifiOff, CloudOff, Upload, CheckCircle, X, RefreshCw } from 'lucide-react'
import { useState, useEffect } from 'react'
import { useOfflineStore } from '../stores/useOfflineStore'
import { syncPendingOperations } from '../lib/syncManager'
import { clearQueue } from '../lib/offlineQueue'
import { useConfirmDialog } from './ui/confirm-dialog'

export function OfflineIndicator() {
  const { isOnline, isSyncing, isPulling, queueSize, lastSyncTime, setSyncing, updateQueueSize, setSyncResult } = useOfflineStore()
  const { confirm, dialog: confirmDialog } = useConfirmDialog()
  const [isExpanded, setIsExpanded] = useState(false)
  const [wasOffline, setWasOffline] = useState(false)

  // The offline bar is a full-width strip pinned to the very top, so
  // anything else that pins itself to the top has to know it's there. It
  // publishes its own height as --global-banner-h; the reader's toolbar
  // offsets by it instead of being shoved half under it (which is exactly
  // what used to happen, leaving article text visible through the pill).
  useEffect(() => {
    const showingBar = !isOnline
    const root = document.documentElement
    if (showingBar) {
      root.style.setProperty('--global-banner-h', '36px')
    } else {
      root.style.removeProperty('--global-banner-h')
    }
    return () => { root.style.removeProperty('--global-banner-h') }
  }, [isOnline])

  // Track when we come back online
  useEffect(() => {
    if (!isOnline) {
      setWasOffline(true)
    } else if (wasOffline && queueSize === 0) {
      // Show "Back online" briefly then hide
      const timer = setTimeout(() => setWasOffline(false), 3000)
      return () => clearTimeout(timer)
    }
  }, [isOnline, queueSize, wasOffline])

  // Don't show anything if online and no pending items and not pulling
  if (isOnline && queueSize === 0 && !wasOffline && !isPulling) {
    return null
  }

  // Pulling status — a single quiet pulsing dot tucked into the top-right
  // corner. No chip, no label: it shouldn't compete with the masthead.
  if (isPulling && isOnline) {
    return (
      <div
        className="fixed z-40 pointer-events-none"
        style={{
          top: 'calc(env(safe-area-inset-top) + 14px)',
          right: '14px',
        }}
        role="status"
        aria-label="Syncing"
      >
        <div
          className="h-1.5 w-1.5 rounded-full animate-pulse"
          style={{
            background: 'var(--txt)',
            opacity: 0.55,
          }}
        />
      </div>
    )
  }

  // Show "Back online" message briefly
  if (wasOffline && isOnline && queueSize === 0) {
    return (
      <div className="fixed top-4 right-4 z-50 animate-in slide-in-from-top-5">
        <div
          className="flex items-center gap-2 px-4 py-2 rounded-xl"
          style={{
            background: 'var(--mint)',
            color: 'var(--ink)',
            border: '1.5px solid var(--ink)',
            boxShadow: 'var(--shadow-offset)',
          }}
        >
          <CheckCircle className="h-5 w-5" />
          <span className="font-medium">Back online</span>
        </div>
      </div>
    )
  }

  // Show offline warning
  if (!isOnline) {
    return (
      <div className="sticky top-0 z-[60]">
        <div
          className="flex items-center justify-center gap-2 px-4 h-9"
          style={{
            background: 'var(--raised)',
            color: 'var(--txt)',
            borderBottom: '1.5px solid var(--edge-bold)',
          }}
          role="status"
        >
          <WifiOff className="h-4 w-4" />
          <span className="text-[13px] font-medium">
            You're offline - changes will sync when reconnected
          </span>
          {queueSize > 0 && (
            <span
              className="ml-2 px-2 py-0.5 rounded-full text-[11px] font-bold"
              style={{
                background: 'var(--raised-2)',
                color: 'var(--txt)',
                border: '1px solid var(--edge-bold)',
              }}
            >
              {queueSize} pending
            </span>
          )}
        </div>
      </div>
    )
  }

  // Show syncing status
  if (isSyncing && queueSize > 0) {
    return (
      <div className="fixed top-4 right-4 z-50 animate-in slide-in-from-top-5">
        <div
          className="flex items-center gap-2 px-4 py-2 rounded-xl"
          style={{
            background: 'var(--peach)',
            color: 'var(--ink)',
            border: '1.5px solid var(--ink)',
            boxShadow: 'var(--shadow-offset)',
          }}
        >
          <Upload className="h-5 w-5 animate-pulse" />
          <span className="font-medium">
            Saving {queueSize} {queueSize === 1 ? 'note' : 'notes'}...
          </span>
        </div>
      </div>
    )
  }

  // Show pending count when online but not syncing
  if (queueSize > 0) {
    const handleSyncNow = async () => {
      setIsExpanded(false)
      setSyncing(true)
      try {
        const result = await syncPendingOperations()
        setSyncResult(result)
        await updateQueueSize()
      } catch (error) {
        console.error('[OfflineIndicator] Sync failed:', error)
      }
    }

    const handleClear = async () => {
      const confirmed = await confirm({
        title: 'Clear pending notes?',
        description: `Clear all ${queueSize} pending notes? This cannot be undone.`,
        confirmText: 'Clear',
        variant: 'destructive',
      })
      if (confirmed) {
        setIsExpanded(false)
        await clearQueue()
        await updateQueueSize()
      }
    }

    return (
      <div className="fixed top-4 right-4 z-50">
        <div
          className="rounded-xl overflow-hidden"
          style={{
            background: 'var(--raised)',
            color: 'var(--txt)',
            border: '1.5px solid var(--edge-bold)',
            boxShadow: 'var(--shadow-offset)',
          }}
        >
          {/* Main notification bar */}
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="flex items-center gap-3 px-4 py-3 w-full hover:bg-[var(--raised-2)] transition-colors"
          >
            <CloudOff className="h-5 w-5 flex-shrink-0" />
            <span className="font-medium">
              {queueSize} {queueSize === 1 ? 'note' : 'notes'} waiting to save
            </span>
            <X className="h-4 w-4 ml-auto flex-shrink-0" style={{ color: 'var(--brand-text-muted)' }} />
          </button>

          {/* Expanded actions */}
          {isExpanded && (
            <div className="border-t border-[var(--edge)] p-2 space-y-1">
              <button
                onClick={handleSyncNow}
                disabled={!isOnline}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-[var(--raised-2)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <RefreshCw className="h-4 w-4" />
                <span className="text-sm font-medium">Sync now</span>
              </button>
              <button
                onClick={handleClear}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-[var(--raised-2)] transition-colors"
              >
                <X className="h-4 w-4" />
                <span className="text-sm font-medium">Clear queue</span>
              </button>
            </div>
          )}
        </div>
        {confirmDialog}
      </div>
    )
  }

  return null
}
