/**
 * Saving a link to read later, in one place: pasted on Taste, shared from
 * another app (web share target, PWA share event) or accepted from "Find me
 * something to read". Saves the row, then fetches the text in the
 * background with retries, and downloads it for offline reading when done.
 *
 * Also retries articles a share left stuck (not yet extracted) once per
 * visit, so a dropped connection doesn't strand a saved link.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useReadingStore } from '../stores/useReadingStore'
import { useToast } from '../components/ui/toast'
import { useOfflineArticle } from './useOfflineArticle'
import { articleProcessor } from '../lib/articleProcessor'
import { consumeShareData, clearShareData } from '../lib/shareHandler'

export type ProcessingState = Map<string, { status: string; url: string }>

export function useArticleIntake() {
  const { articles, saveArticle, fetchArticles, updateArticle } = useReadingStore()
  const { addToast } = useToast()
  const { downloadForOffline } = useOfflineArticle()
  const [saving, setSaving] = useState(false)
  const [processing, setProcessing] = useState<ProcessingState>(new Map())
  const seen = useRef<Set<string>>(new Set())
  const recovered = useRef(false)

  const extract = useCallback((id: string, url: string) => {
    setProcessing(prev => new Map(prev).set(id, { status: 'extracting', url }))
    articleProcessor.startProcessing(id, url, (status, updated) => {
      setProcessing(prev => {
        const next = new Map(prev)
        if (status === 'complete' || status === 'failed') {
          next.delete(id)
        } else {
          next.set(id, { status, url })
        }
        return next
      })
      if (status === 'complete') {
        addToast({ title: 'Ready to read', description: updated?.title || 'Content extracted.', variant: 'success' })
        if (updated) downloadForOffline(updated).catch(() => {})
        void fetchArticles(undefined, true)
      } else if (status === 'failed') {
        addToast({ title: "Couldn't get the text", description: 'The original link still works.', variant: 'destructive' })
        void fetchArticles(undefined, true)
      }
    })
  }, [addToast, downloadForOffline, fetchArticles])

  /** Returns true when the link was saved. */
  const saveLink = useCallback(async (raw: string): Promise<boolean> => {
    const url = raw.trim()
    if (!url) return false
    setSaving(true)
    try {
      const article = await saveArticle({ url })
      addToast({ title: 'Saved to read', description: 'Added to your reading.', variant: 'success' })
      if (!article.id.startsWith('temp-')) extract(article.id, url)
      await fetchArticles(undefined, true)
      return true
    } catch (error) {
      addToast({ title: "Couldn't save that", description: error instanceof Error ? error.message : 'Try again in a moment.', variant: 'destructive' })
      return false
    } finally {
      setSaving(false)
    }
  }, [saveArticle, addToast, extract, fetchArticles])

  const cancel = useCallback((id: string) => {
    articleProcessor.cancelProcessing(id)
    updateArticle(id, { processed: true, excerpt: 'Extraction cancelled.' }).catch(() => {})
    setProcessing(prev => { const next = new Map(prev); next.delete(id); return next })
  }, [updateArticle])

  // Retry anything a share left stuck, once per visit.
  useEffect(() => {
    if (recovered.current || articles.length === 0) return
    recovered.current = true
    for (const a of articles) {
      if (!a.processed && !a.tags?.includes('rss') && !a.tags?.includes('auto-imported')) extract(a.id, a.url)
    }
  }, [articles, extract])

  // A link shared in from another app: web share target (?shared= / ?url= / ?text=),
  // the stored share, or the PWA share event.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    let shared = params.get('shared') || params.get('url')
    const text = params.get('text')
    if (!shared && text && /^https?:\/\//.test(text)) shared = text
    if (!shared) {
      const stored = consumeShareData()
      if (stored?.url) { shared = stored.url; clearShareData() }
    }
    const take = (url: string) => {
      if (seen.current.has(url)) return
      seen.current.add(url)
      if (window.location.search) window.history.replaceState({}, '', window.location.pathname)
      void saveLink(url).then(ok => { if (!ok) seen.current.delete(url) })
    }
    if (shared) take(shared)
    const onShare = (e: Event) => {
      const url = (e as CustomEvent).detail?.shared
      if (typeof url === 'string') take(url)
    }
    window.addEventListener('pwa-share', onShare)
    return () => window.removeEventListener('pwa-share', onShare)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return { saveLink, saving, processing, cancel }
}
