import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { ExternalLink, Archive, Trash2, Copy, Share2, Edit, CheckCircle, MoreVertical, Loader2 } from 'lucide-react'
import { format } from 'date-fns'
import type { Article } from '../../types/reading'
import { useReadingStore } from '../../stores/useReadingStore'
import { useToast } from '../ui/toast'
import { useConfirmDialog } from '../ui/confirm-dialog'
import { readingDb } from '../../lib/db'
import { haptic } from '../../utils/haptics'
import { ContextMenu, type ContextMenuItem } from '../ui/context-menu'
import { Thumbnail } from '../ui/optimized-image'

import { EditArticleDialog } from './EditArticleDialog'
import { useOfflineArticle } from '../../hooks/useOfflineArticle'
import { Button } from '../ui/button'
import { ResonanceBadge } from './ArticleVerdict'

interface ArticleCardProps {
  article: Article & { is_rotting?: boolean }
  onClick?: () => void
}

export const ArticleCard = React.memo(function ArticleCard({ article, onClick }: ArticleCardProps) {
  const { updateArticleStatus, deleteArticle } = useReadingStore()
  const { addToast } = useToast()
  const { confirm, dialog: confirmDialog } = useConfirmDialog()
  const [isMetadataCached, setIsMetadataCached] = useState(false)
  const [isContentFullyCached, setIsContentFullyCached] = useState(false)
  const [progress, setProgress] = useState(0)
  const [showContextMenu, setShowContextMenu] = useState(false)
  const [showEditDialog, setShowEditDialog] = useState(false)

  const { isCached: isArticleFullyCached } = useOfflineArticle()
  const { is_rotting } = article

  // The card used to carry its own sparked/off/make strip, writing
  // "reaction:"-prefixed tags. Nothing ever read them — the idea generator
  // reads metadata.reaction on LIST items, not tags on articles — so it was
  // three buttons that looked like they did something and didn't. Keeping or
  // rejecting an article is the end-of-article verdict, which is the one
  // answer that actually reaches the corpus.

  // No more redundant cleaning needed as it's done on backend.
  // Suppress excerpts that are clearly junk from a failed scrape — a
  // bare "Comments" or single short word is what TechCrunch-style
  // pages return when readability fails, and rendering it as a body
  // paragraph makes the card look broken. Below 20 chars OR a single
  // word, we'd rather show no excerpt at all.
  const rawExcerpt = (article.excerpt || '').trim()
  const wordCount = rawExcerpt ? rawExcerpt.split(/\s+/).filter(Boolean).length : 0
  const excerpt = rawExcerpt.length >= 20 && wordCount >= 3 ? rawExcerpt : ''

  useEffect(() => {
    readingDb.getProgress(article.id).then(p => {
      if (p) setProgress(p.scroll_percentage)
    })
  }, [article.id])

  const handleMarkAsRead = async () => {
    try {
      await updateArticleStatus(article.id, 'archived')
      // Intentionally no success toast — the card disappearing from the
      // queue is the confirmation. Stacked "Archived" toasts after
      // speed-archiving were the "icicles" complaint: visually awful and
      // informationally empty.
    } catch (error) {
      addToast({
        title: 'Couldn\'t archive article',
        description: 'Try again in a moment.',
        variant: 'destructive',
      })
    }
  }

  const handleDelete = useCallback(async () => {
    const confirmed = await confirm({
      title: `Delete "${article.title || 'this article'}"?`,
      description: 'This will remove the article from your reading queue.',
      confirmText: 'Delete',
      variant: 'destructive',
    })
    if (!confirmed) return
    try {
      await deleteArticle(article.id)
      addToast({
        title: 'Deleted',
        description: 'Article removed from queue',
        variant: 'success',
      })
    } catch (error) {
      addToast({
        title: 'Couldn\'t delete article',
        description: 'Try again in a moment.',
        variant: 'destructive',
      })
    }
  }, [article.id, article.title, confirm, deleteArticle, addToast])

  const openOriginal = () => {
    window.open(article.url, '_blank', 'noopener,noreferrer')
  }

  const handleCopyLink = React.useCallback(() => {
    navigator.clipboard.writeText(article.url).then(() => {
      haptic.success()
      addToast({
        title: 'Copied!',
        description: 'Article link copied to clipboard',
        variant: 'success',
      })
    })
  }, [article.url, addToast])

  const handleShare = React.useCallback(async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: article.title || 'Article',
          text: article.excerpt || '',
          url: article.url,
        })
        haptic.success()
      } catch (error) {
        console.warn('Share cancelled or failed:', error)
      }
    } else {
      handleCopyLink()
    }
  }, [article.title, article.excerpt, article.url, handleCopyLink])

  useEffect(() => {
    let cancelled = false
    if (!article.id) return
    ;(async () => {
      try {
        const cached = await readingDb.articles.get(article.id)
        if (!cancelled) setIsMetadataCached(!!cached?.offline_available)
        const fullyCached = await isArticleFullyCached(article.id)
        if (!cancelled) setIsContentFullyCached(fullyCached)
      } catch (error) {
        console.warn('[ArticleCard] Failed to check offline status:', error)
        if (!cancelled) {
          setIsMetadataCached(false)
          setIsContentFullyCached(false)
        }
      }
    })()
    return () => { cancelled = true }
  }, [article.id, isArticleFullyCached])

  const contextMenuItems: ContextMenuItem[] = useMemo(() => [
    { label: 'Edit', icon: <Edit className="h-5 w-5" />, onClick: () => setShowEditDialog(true) },
    { label: 'Open Original', icon: <ExternalLink className="h-5 w-5" />, onClick: openOriginal },
    { label: 'Copy Link', icon: <Copy className="h-5 w-5" />, onClick: handleCopyLink },
    { label: 'Share', icon: <Share2 className="h-5 w-5" />, onClick: handleShare },
    { label: 'Archive', icon: <Archive className="h-5 w-5" />, onClick: handleMarkAsRead },
    { label: 'Delete', icon: <Trash2 className="h-5 w-5" />, onClick: handleDelete, variant: 'destructive' as const },
  ], [article.id, article.title, article.url, handleCopyLink, handleShare, handleMarkAsRead, handleDelete])

  return (
    <>
      <ContextMenu
        items={contextMenuItems}
        isOpen={showContextMenu}
        onClose={() => setShowContextMenu(false)}
        title={article.title || 'Article'}
      />

      <div
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault()
            onClick?.()
          }
        }}
        className="flex items-start gap-3 py-4 min-h-[44px] cursor-pointer border-b"
        style={{ borderColor: 'var(--edge)', filter: is_rotting ? 'grayscale(80%)' : 'none' }}
      >
        {article.thumbnail_url && (
          <Thumbnail
            src={article.thumbnail_url}
            alt={article.title || 'Article thumbnail'}
            className="w-16 h-16 rounded-lg object-cover flex-shrink-0"
            aspectRatio="1/1"
          />
        )}
        <div className="flex-1 min-w-0">
          {article.title?.startsWith('http') ? (
            <div className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--brand-primary)]" />
              <span className="text-sm font-medium text-brand-primary">Extracting…</span>
            </div>
          ) : (
            <h3 className="card-title text-[16px] leading-snug line-clamp-2">{article.title || 'Untitled'}</h3>
          )}
          {excerpt && (
            <p className="text-[13px] text-brand-text-muted line-clamp-1 mt-1">{excerpt}</p>
          )}
          <p className="text-[13px] text-brand-text-muted mt-1 truncate">
            {[
              article.source || (() => { try { return new URL(article.url).hostname.replace('www.', '') } catch { return article.url } })(),
              article.read_time_minutes
                ? `${article.read_time_minutes} min`
                : article.content ? `${Math.ceil(article.content.split(/\s+/).length / 200) || 1} min` : '',
              article.created_at ? format(new Date(article.created_at), 'MMM d') : '',
              progress >= 95 ? 'Finished' : progress > 0 ? `${Math.round(progress)}% read` : '',
            ].filter(Boolean).join(' · ')}
            {article.resonance && (
              <span className="ml-2 align-middle inline-block"><ResonanceBadge resonance={article.resonance} /></span>
            )}
          </p>
        </div>
        <Button
          onClick={(e) => { e.stopPropagation(); setShowContextMenu(true) }}
          variant="ghost"
          size="sm"
          aria-label="More"
          className="h-11 w-11 p-0 -mr-2 shrink-0"
        >
          <MoreVertical className="h-4 w-4 text-[var(--brand-text-secondary)]" />
        </Button>
      </div>

      <EditArticleDialog
        article={article}
        open={showEditDialog}
        onOpenChange={setShowEditDialog}
      />

      {confirmDialog}
    </>
  )
})
