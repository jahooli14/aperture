/**
 * 1-tap Bottom Dock + voice/create capture plumbing.
 * Keeps everything about capturing a thought (voice, create menu, launch-to-record,
 * offline queueing, and project auto-linking) while rendering the
 * slim Bottom Dock via VoiceFAB.
 */

import { waitForFind, findWillCome, FIND_COMING } from '../lib/noteFinds'
import React from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { VoiceFAB } from './VoiceFAB'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { useKeyboardVisible } from '../hooks/useKeyboardVisible'
import { useMemoryStore } from '../stores/useMemoryStore'
import { useOfflineSync } from '../hooks/useOfflineSync'
import { useModalOpen } from '../hooks/useModalOpen'
import { useToast } from './ui/toast'
import { useAuthContext } from '../contexts/AuthContext'
import { CAPTURE_EVENT, CAPTURE_PARAM, isCaptureLaunch, requestCapture, takePendingCapture } from '../lib/launchCapture'
import { attachHeldAudio } from '../lib/voiceAudio'

/** Poll /api/memories?id=... until processing finishes so ExtractionSummary can surface where the thought landed. */
async function pollMemoryExtraction(memoryId: string) {
  for (let i = 0; i < 6; i++) {
    await new Promise(resolve => setTimeout(resolve, 3000))
    try {
      const checkRes = await fetch(`/api/memories?id=${encodeURIComponent(memoryId)}`)
      if (!checkRes.ok) continue
      const { memory: processed } = await checkRes.json() as {
        memory?: { processed?: boolean; title?: string | null; body?: string | null; triage?: { category?: string | null; project_id?: string | null } | null }
      }
      if (processed?.processed) {
        window.dispatchEvent(new CustomEvent('memory-extracted', {
          detail: {
            memoryId,
            title: processed.title || null,
            body: processed.body || null,
            triageCategory: processed.triage?.category || null,
            suggestedProjectId: processed.triage?.project_id || null,
          },
        }))
        return
      }
    } catch {
      // Non-critical polling; ignore transient errors
    }
  }
}

export function FloatingNav() {
  const { isOnline } = useOnlineStatus()
  const isKeyboardVisible = useKeyboardVisible()
  const { addOptimisticMemory, replaceOptimisticMemory, removeOptimisticMemory, createMemory } = useMemoryStore()
  const { addOfflineCapture } = useOfflineSync()
  const { addToast } = useToast()
  const navigate = useNavigate()
  const { user } = useAuthContext()

  const location = useLocation()

  // The reader is the one immersive route. The nav and the voice FAB both
  // go away for as long as you're in an article — two floating buttons
  // parked over the last paragraph is what made long pieces unreadable on
  // a phone. The reader has its own way back: a button, an edge swipe and
  // Escape. Derived from the path rather than an event, so there's no
  // ordering race between this component mounting and the page's.
  const isReaderPage = location.pathname.startsWith('/reading/') && location.pathname !== '/reading'

  // The + button also steps aside whenever a sheet, dialog or the session's
  // full-screen view is open: in each of those it was parked over the one
  // button the screen exists for.
  const modalOpen = useModalOpen()

  const shouldHide =
    isReaderPage ||
    location.pathname === '/onboarding' ||
    location.pathname === '/login' ||
    location.pathname === '/share-target'
  const fabHidden = shouldHide || modalOpen

  // Launched to record (home-screen shortcut, widget, `/?capture=voice`):
  // open the recorder already running. Waits for sign-in, since the
  // recorder only mounts for a signed-in user. The param is dropped so a
  // reload or back doesn't start another recording.
  React.useEffect(() => {
    if (!user) return
    if (isCaptureLaunch(location.search)) {
      const params = new URLSearchParams(location.search)
      params.delete(CAPTURE_PARAM)
      const search = params.toString()
      navigate({ pathname: location.pathname, search: search ? `?${search}` : '' }, { replace: true })
      requestCapture()
    }
    const take = () => {
      if (takePendingCapture()) window.dispatchEvent(new Event('openVoiceCapture'))
    }
    take()
    window.addEventListener(CAPTURE_EVENT, take)
    return () => window.removeEventListener(CAPTURE_EVENT, take)
  }, [user, location.pathname, location.search, navigate])

  // Listen for voice captures queued offline (from useMediaRecorderVoice)
  React.useEffect(() => {
    const handleOfflineQueued = () => {
      addToast({
        title: 'Voice note saved offline',
        description: 'Will be transcribed and saved when back online.',
        variant: 'default',
      })
    }
    window.addEventListener('voice-capture-queued-offline', handleOfflineQueued)
    return () => window.removeEventListener('voice-capture-queued-offline', handleOfflineQueued)
  }, [addToast])

  const handleVoiceFABTap = () => {
    // Force voice capture as requested by user, bypassing project-specific interception
    return false
  }

  const handleVoiceTranscript = async (rawText: string, imageFile?: File) => {
    if (!rawText) return
    const text = rawText

    // Detect if we're on a project page
    const projectMatch = location.pathname.match(/^\/projects\/([^/]+)$/)
    const projectId = projectMatch ? projectMatch[1] : null

    if (imageFile) {
      addToast({
        title: 'Saving thought…',
        description: 'Uploading photo and tidying.',
        variant: 'default',
      })
      try {
        const created = await createMemory({
          body: text,
          image_files: [imageFile],
          ...(projectId ? { source_reference: { type: 'project' as const, id: projectId } } : {}),
        })
        if (created?.tags?.includes('offline-pending')) {
          addToast({
            title: 'Queued for sync',
            description: 'Will process when back online.',
            variant: 'default',
          })
          return
        }
        const savedId = created?.id && !created.id.startsWith('temp_') ? created.id : undefined
        if (savedId) {
          void pollMemoryExtraction(savedId)
          if (projectId) {
            try {
              const connectionResponse = await fetch('/api/connections?action=create-spark', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  source_type: 'project',
                  source_id: projectId,
                  target_type: 'thought',
                  target_id: savedId,
                  connection_type: 'project_voice_note',
                  reasoning: 'Voice note captured while viewing this project',
                }),
              })
              if (connectionResponse.ok) {
                console.log(' Auto-linked to project:', projectId)
              }
            } catch (linkError) {
              console.warn('Failed to auto-link to project:', linkError)
            }
            window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId } }))
          }
        }
        const willFind = Boolean(savedId && findWillCome(text, Boolean(imageFile)))
        if (willFind) waitForFind()
        addToast({
          title: projectId ? 'Kept on this project.' : 'Kept.',
          description: willFind ? FIND_COMING : undefined,
          variant: 'success',
          action: willFind && savedId ? { label: 'See it', onClick: () => navigate(`/memories?id=${savedId}`) } : undefined,
        })
      } catch (error) {
        console.error('Failed to capture photo thought:', error)
        addToast({
          title: 'Failed to save',
          description: 'Couldn\'t save the thought — try again in a moment.',
          variant: 'destructive',
        })
      }
      return
    }

    // IMMEDIATELY show optimistic memory
    const tempId = addOptimisticMemory(text)

    // Show immediate feedback
    addToast({
      title: 'Saving thought…',
      description: 'Transcribing and tidying.',
      variant: 'default',
    })

    try {
      if (isOnline) {
        console.log('[FloatingNav] Sending to API:', { textLength: text.length, projectId })

        // Online: send to memories API for parsing
        const response = await fetch('/api/memories?capture=true', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            transcript: text,
            source_reference: projectId ? `project:${projectId}` : null
          })
        })

        console.log('[FloatingNav] API Response:', {
          status: response.status,
          statusText: response.statusText,
          ok: response.ok,
          contentType: response.headers.get('content-type')
        })

        if (!response.ok) {
          const contentType = response.headers.get('content-type')
          let errorDetails = `HTTP ${response.status}: ${response.statusText}`

          if (contentType?.includes('application/json')) {
            try {
              const errorData = await response.json()
              errorDetails = errorData.details || errorData.error || errorDetails
              console.error('[FloatingNav] API Error Details:', errorData)
            } catch (parseError) {
              console.error('[FloatingNav] Failed to parse error response')
            }
          } else if (contentType?.includes('text/html')) {
            console.error('[FloatingNav] Received HTML instead of JSON - API deployment issue')
            errorDetails = 'Thoughts API not available (deployment issue)'
          }

          throw new Error(errorDetails)
        }

        const data = await response.json()
        console.log(' Memory created:', data)

        // Replace optimistic memory with real one
        replaceOptimisticMemory(tempId, data.memory)
        // Keep the recording with it, in the background.
        attachHeldAudio(data.memory?.id, rawText)
        if (data.memory?.id) {
          void pollMemoryExtraction(data.memory.id)
        }

        // If we're on a project page, create a connection
        if (projectId && data.memory?.id) {
          try {
            const connectionResponse = await fetch('/api/connections?action=create-spark', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                source_type: 'project',
                source_id: projectId,
                target_type: 'thought',
                target_id: data.memory.id,
                connection_type: 'project_voice_note',
                reasoning: 'Voice note captured while viewing this project'
              })
            })

            if (connectionResponse.ok) {
              console.log(' Auto-linked to project:', projectId)
            }
          } catch (linkError) {
            console.warn('Failed to auto-link to project:', linkError)
            // Don't fail the whole operation if linking fails
          }
          window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId } }))
        }

        // Success. Something comes back at once: pull the thread on it
        // (NoteThread, note-thread.ts), not only "tomorrow's take can use it".
        const savedId = data.memory?.id as string | undefined
        const willFind = Boolean(savedId && findWillCome(text, Boolean(imageFile)))
        if (willFind) waitForFind()
        addToast({
          title: projectId ? 'Kept on this project.' : 'Kept.',
          description: willFind ? FIND_COMING : undefined,
          variant: 'success',
          action: willFind && savedId ? { label: 'See it', onClick: () => navigate(`/memories?id=${savedId}`) } : undefined,
        })
      } else {
        // Offline: queue for later but keep optimistic memory
        await addOfflineCapture(text, projectId ? `project:${projectId}` : null)
        addToast({
          title: 'Queued for sync',
          description: 'Will process when back online.',
          variant: 'default',
        })
      }
    } catch (error) {
      console.error('Failed to capture:', error)

      // Only queue for offline if it's truly a network error, not an API error
      const errorMessage = error instanceof Error ? error.message : String(error)
      const isNetworkError =
        errorMessage.includes('Failed to fetch') ||
        errorMessage.includes('NetworkError') ||
        error instanceof TypeError

      if (isNetworkError) {
        // True network error - queue for offline sync
        try {
          await addOfflineCapture(text, projectId ? `project:${projectId}` : null)
          addToast({
            title: 'Queued for sync',
            description: 'Will process when back online.',
            variant: 'default',
          })
          // Keep the optimistic memory visible
        } catch (offlineError) {
          console.error('Failed to queue offline:', offlineError)
          // Remove optimistic memory if complete failure
          removeOptimisticMemory(tempId)
          addToast({
            title: 'Failed to save',
            description: 'Couldn\'t queue for offline. Try again in a moment.',
            variant: 'destructive',
          })
        }
      } else {
        // API error while online - show the error to user, don't queue
        removeOptimisticMemory(tempId)
        addToast({
          title: 'Failed to save',
          description: errorMessage.includes('not available')
            ? 'Service is briefly unavailable — try again in a moment.'
            : 'Couldn\'t save the thought — try again in a moment.',
          variant: 'destructive',
        })
      }
    }
  }

  // Hide the whole nav (FAB + pill) for unauth visitors. They don't have
  // anywhere to capture TO, and every action behind the FAB hits
  // authenticated endpoints, so showing it as a pre-signup teaser would
  // just be noise. The AuthProvider blocks rendering during `loading`, so
  // by the time we run here `user` is either really there or really not.
  if (!user) return null

  return (
    <>
      {/* Universal Record button, bottom right. */}
      <VoiceFAB
        onTranscript={handleVoiceTranscript}
        hidden={fabHidden || isKeyboardVisible}
        onTap={handleVoiceFABTap}
      />
    </>
  )
}
