/**
 * Hook to detect online/offline status
 */

import { useState, useEffect, useRef } from 'react'
import { useOfflineStore } from '../stores/useOfflineStore'

export function useOnlineStatus() {
  const isOnline = useOfflineStore((state) => state.isOnline)
  const [wasOffline, setWasOffline] = useState(false)
  const prevOnline = useRef(isOnline)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    if (!prevOnline.current && isOnline) {
      setWasOffline(true)
      timer = setTimeout(() => setWasOffline(false), 3000)
    } else if (!isOnline) {
      setWasOffline(false)
    }
    prevOnline.current = isOnline
    return () => {
      if (timer) clearTimeout(timer)
    }
  }, [isOnline])

  return { isOnline, wasOffline }
}
