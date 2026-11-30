import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { Clock, ExternalLink, Archive, Trash2, WifiOff, Copy, Share2, Edit, Download, CheckCircle, MoreVertical, Loader2 } from 'lucide-react'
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
        className="group block glass-card glass-card-hover transition-all duration-200 break-inside-avoid p-4 cursor-pointer relative"
        style={{
          filter: is_rotting ? 'grayscale(80%)' : 'none',
        }}
      >
        <div className="mb-3 relative z-10 block">
          <div className="float-right ml-2 -mr-2 -mt-1">
            <Button
              onClick={(e) => {
                e.stopPropagation()
                setShowContextMenu(true)
              }}
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0 hover:bg-[var(--raised-2)] shrink-0"
            >
              <MoreVertical className="h-4 w-4 text-[var(--brand-text-secondary)]" />
            </Button>
          </div>

          <div className="min-w-0">
            {article.title?.startsWith('http') ? (
              <div className="flex items-center gap-2 mb-1">
                <Loader2 className="h-4 w-4 animate-spin text-[var(--brand-primary)]" />
                <span className="text-sm font-medium text-brand-primary">Extracting…</span>
              </div>
            ) : (
              <h3 className="card-title-lg block break-words">
                {article.title || 'Untitled'}
              </h3>
            )}
            {is_rotting && (
              <span className="text-[11px] px-2 py-0.5 rounded-lg font-semibold uppercase tracking-wide ml-2 align-middle" style={{ background: 'rgba(239,68,68,0.18)', color: "var(--brand-text-secondary)" }}>Rotting</span>
            )}
            {/* The end-of-article verdict, visible from the list — this is
                what decides whether the piece counts towards project ideas,
                so it shouldn't only exist inside the reader. */}
            {article.resonance && (
              <span className="ml-2 align-middle inline-block">
                <ResonanceBadge resonance={article.resonance} />
              </span>
            )}
            <div className="text-xs truncate mt-1 text-brand-text-muted">
              {article.source || (() => { try { return new URL(article.url).hostname.replace('www.', '') } catch { return article.url } })()}
            </div>
          </div>
        </div>

        <div className="flex items-start justify-between gap-3 mb-3">
          {/* Thumbnail only renders when the article has one. The old
              "empty placeholder rectangle" left a grey hole in cards
              whose enrichment hadn't finished or whose source has no
              image — looked like a broken shell. With no placeholder
              the meta column takes the full width and the card reads
              as deliberately compact rather than half-loaded. */}
          {article.thumbnail_url && (
            <div className="flex-shrink-0">
              <Thumbnail
                src={article.thumbnail_url}
                alt={article.title || 'Article thumbnail'}
                className="w-16 h-16 rounded-lg object-cover"
                aspectRatio="1/1"
              />
            </div>
          )}

          <div className={`flex-1 flex flex-col items-end justify-between ${article.thumbnail_url ? 'h-16' : 'min-h-[40px]'}`}>
            <div className="flex items-center gap-1">

              {isContentFullyCached ? (
                <div className="p-1 rounded-lg text-brand-text-secondary" style={{ background: 'rgba(52,211,153,0.12)', border: '1px solid rgba(52,211,153,0.25)' }} title="Available offline">
                  <Download className="h-3 w-3" />
                </div>
              ) : isMetadataCached ? (
                <div className="p-1 rounded-lg text-brand-text-secondary" style={{ background: 'rgba(251,191,36,0.12)', border: '1px solid rgba(251,191,36,0.25)' }} title="Partially cached">
                  <WifiOff className="h-3 w-3" />
                </div>
              ) : null}
            </div>

            <div className="flex items-center gap-3 text-[11px] text-[var(--brand-text-secondary)] uppercase tracking-wider font-semibold">
              {(article.read_time_minutes || article.content) && (
                <span className="flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {article.read_time_minutes
                    ? `${article.read_time_minutes} min`
                    : `${Math.ceil((article.content?.split(/\s+/).length || 0) / 200) || 1} min`}
                </span>
              )}
              <span>
                {article.created_at ? format(new Date(article.created_at), 'MMM d') : 'Recent'}
              </span>
            </div>
          </div>
        </div>

        {excerpt && (
          <p className="text-sm text-brand-text-muted line-clamp-2 mb-3 leading-relaxed">
            {excerpt}
          </p>
        )}

        {progress > 0 && (
          <div className="mt-2">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-bold uppercase tracking-widest text-brand-text-muted">
                {progress >= 95 ? 'Finished' : 'Reading'}
              </span>
              <span className="text-[11px] font-mono text-brand-text-muted">
                {Math.round(progress)}%
              </span>
            </div>
            <div className="w-full h-1 rounded-full overflow-hidden" style={{ background: 'var(--glass-surface)' }}>
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${progress}%`,
                  background: progress >= 95
                    ? 'rgb(var(--brand-primary-rgb))'
                    : 'var(--brand-primary)',
                }}
              />
            </div>
          </div>
        )}

        {/* Action strip — always visible on mobile */}
        <div className="flex items-center gap-1 mt-1 pt-3 border-t border-[var(--edge)]">
          <button
            onClick={(e) => { e.stopPropagation(); openOriginal() }}
            className="flex items-center gap-1.5 px-2.5 min-h-[36px] text-[11px] font-bold uppercase tracking-widest rounded-lg active:bg-[var(--raised-2)] transition-colors text-[var(--brand-text-secondary)]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); handleMarkAsRead() }}
            className="ml-auto flex items-center gap-1.5 px-2.5 min-h-[36px] text-[11px] font-bold uppercase tracking-widest rounded-lg active:bg-[var(--raised-2)] transition-colors text-[var(--brand-text-secondary)]"
          >
            <Archive className="h-3.5 w-3.5" />
            Archive
          </button>
        </div>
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
