import React, { lazy, Suspense, useEffect, useState, useRef, useMemo, memo, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { useParams, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Send, Trash2, Mic, MicOff, Check, Pencil, Star, SortAsc, ChevronDown, Copy, Brain, Settings2, ToggleLeft, ToggleRight, Search, X, MessageSquare, Loader2 } from 'lucide-react'
import {
    DndContext,
    DragOverlay,
    MouseSensor,
    TouchSensor,
    useSensor,
    useSensors,
    useDroppable,
    closestCenter,
    type DragEndEvent,
    type DragStartEvent,
} from '@dnd-kit/core'
import {
    SortableContext,
    useSortable,
    rectSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useListStore } from '../stores/useListStore'
import { useProjectStore } from '../stores/useProjectStore'
import { projectStage } from '../lib/projectStage'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
const MarkdownRenderer = lazy(() =>
    import('../components/ui/MarkdownRenderer').then(m => ({ default: m.MarkdownRenderer })),
)

const RichTextEditor = lazy(() =>
    import('../components/ui/RichTextEditor').then(m => ({ default: m.RichTextEditor })),
)
import { useConfirmDialog } from '../components/ui/confirm-dialog'
import { ItemInsightStrip } from '../components/ItemInsightStrip'
import { VoiceInput } from '../components/VoiceInput'
import { OptimizedImage } from '../components/ui/optimized-image'
import { listHasStatus, type ListItem, type ListType, type ListSettings } from '../types'
import { PutDownModal } from '../components/taste/PutDownModal'
import { useToast } from '../components/ui/toast'
import { BottomSheet, BottomSheetContent, BottomSheetHeader, BottomSheetTitle } from '../components/ui/bottom-sheet'
import { ListIcon, ListColor } from '../lib/listTheme'
import { haptic } from '../utils/haptics'
import { itemLinks, needsReEnrich, isLookedUp } from '../lib/itemLinks'
import { useKeyboardInset } from '../hooks/useKeyboardInset'

// ============================================================================
// Star Rating component
// ============================================================================

const StarRating = memo(({
    rating,
    onRate,
    size = 'sm',
    readonly = false,
    onDarkScrim = false,
}: {
    rating?: number | null
    onRate?: (r: number) => void
    size?: 'sm' | 'md'
    readonly?: boolean
    onDarkScrim?: boolean
}) => {
    const [hovered, setHovered] = useState<number | null>(null)
    const iconSize = size === 'sm' ? 'h-3 w-3' : 'h-5 w-5'

    return (
        <div className="flex items-center gap-0.5">
            {[1, 2, 3, 4, 5].map((star) => {
                const filled = (hovered ?? rating ?? 0) >= star
                return (
                    <button
                        key={star}
                        type="button"
                        disabled={readonly}
                        onClick={(e) => {
                            e.stopPropagation()
                            // Re-clicking the same star clears the rating — so
                            // the user can reset without cycling through every
                            // star. Any other click sets the new value.
                            const next = rating === star ? 0 : star
                            onRate?.(next)
                        }}
                        onMouseEnter={() => !readonly && setHovered(star)}
                        onMouseLeave={() => !readonly && setHovered(null)}
                        className={`transition-all ${readonly ? 'cursor-default' : 'cursor-pointer hover:scale-110'}`}
                        title={rating === star ? 'Click to clear' : `Rate ${star}`}
                    >
                        <Star
                            className={iconSize}
                            style={{
                                fill: filled ? '#f6e3a0' : 'transparent',
                                color: filled
                                    ? (onDarkScrim ? '#f6e3a0' : 'var(--txt)')
                                    : (onDarkScrim ? 'rgba(247, 243, 234, 0.35)' : 'var(--edge-bold)'),
                                transition: 'all 0.1s'
                            }}
                        />
                    </button>
                )
            })}
        </div>
    )
})

// ============================================================================
// Completion celebration overlay
// ============================================================================

const CompletionCelebration = ({
    item,
    listType,
    onRate,
    onSaveNote,
    onClose
}: {
    item: ListItem
    listType: string
    onRate: (rating: number) => void
    onSaveNote: (note: string) => void
    onClose: () => void
}) => {
    const [step, setStep] = useState<'rating' | 'thought'>('rating')
    const [thoughtText, setThoughtText] = useState('')
    const [savingThought, setSavingThought] = useState(false)
    const [attachedProjectId, setAttachedProjectId] = useState<string | null>(null)
    const keyboardInset = useKeyboardInset()
    const allProjects = useProjectStore(s => s.allProjects)
    const fetchProjects = useProjectStore(s => s.fetchProjects)

    useEffect(() => {
        if (allProjects.length === 0) void fetchProjects()
    }, [allProjects.length, fetchProjects])

    const activeProjects = useMemo(
        () => allProjects.filter(p => projectStage(p) === 'active'),
        [allProjects]
    )

    const handleRate = (star: number) => {
        onRate(star)
        setStep('thought')
    }

    const handleSaveThought = async () => {
        const trimmed = thoughtText.trim()
        if (!trimmed && !attachedProjectId) { onClose(); return }
        setSavingThought(true)
        if (trimmed) {
            const existingNote = typeof item.metadata?.note === 'string' ? item.metadata.note.trim() : ''
            const combinedNote = existingNote ? `${existingNote}\n${trimmed}` : trimmed
            onSaveNote(combinedNote)
        }
        try {
            const transcript = attachedProjectId
                ? (trimmed ? `${item.content}: ${trimmed}` : `Finished ${item.content}`)
                : trimmed
            await fetch('/api/memories?capture=true', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    transcript,
                    source_reference: attachedProjectId
                        ? {
                            type: 'project',
                            id: attachedProjectId,
                            title: item.content,
                            list_type: listType,
                        }
                        : {
                            type: 'list_item',
                            id: item.id,
                            title: item.content,
                            list_type: listType,
                        }
                })
            })
        } catch { /* silent */ }
        onClose()
    }

    return createPortal(
        <motion.div
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[10001] flex items-end justify-center px-4 pb-[max(2rem,env(safe-area-inset-bottom))]"
            style={keyboardInset > 0 ? { bottom: keyboardInset } : undefined}
            onClick={onClose}
        >
            <div className="absolute inset-0 bg-[#11152a]/70" />
            <motion.div
                initial={{ y: 60, scale: 0.95 }}
                animate={{ y: 0, scale: 1 }}
                exit={{ y: 60, scale: 0.95 }}
                transition={{ type: 'spring', damping: 28, stiffness: 380 }}
                onClick={e => e.stopPropagation()}
                className="relative w-full max-w-sm rounded-3xl px-6 py-8 text-center"
                style={{
                    backgroundColor: 'var(--raised)',
                    border: '1.5px solid var(--edge-bold)',
                    boxShadow: 'var(--shadow-offset)'
                }}
            >
                <AnimatePresence mode="wait">
                    {step === 'rating' ? (
                        <motion.div key="rating" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                            <h3 className="text-lg font-black text-[var(--brand-text-primary)] uppercase tracking-tight mb-1">
                                Done
                            </h3>
                            <p className="text-sm text-[var(--brand-text-muted)] mb-6 font-mono truncate">{item.content}</p>

                            <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--brand-text-muted)] mb-3">
                                How was it?
                            </p>

                            <div className="flex items-center justify-center gap-2 mb-6">
                                {[1, 2, 3, 4, 5].map((star) => (
                                    <button
                                        key={star}
                                        type="button"
                                        onClick={() => handleRate(star)}
                                        aria-label={`Rate ${star} star${star > 1 ? 's' : ''}`}
                                        className="p-2 rounded-xl transition-all hover:scale-110 hover:bg-brand-primary/10"
                                    >
                                        <Star className="h-7 w-7 text-brand-text-secondary/40 hover:text-brand-text-secondary hover:fill-amber-400 transition-all" />
                                    </button>
                                ))}
                            </div>

                            <button
                                onClick={() => setStep('thought')}
                                className="text-[11px] font-bold text-[var(--brand-text-muted)] uppercase tracking-widest hover:text-[var(--brand-text-primary)]/60 transition-colors"
                            >
                                Skip rating
                            </button>
                        </motion.div>
                    ) : (
                        <motion.div key="thought" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                            <Brain className="h-8 w-8 mb-4 mx-auto" style={{ color: 'var(--brand-text-muted)' }} />
                            <h3 className="text-base font-black text-[var(--brand-text-primary)] uppercase tracking-tight mb-1">
                                Any thoughts?
                            </h3>
                            <p className="text-xs text-[var(--brand-text-muted)] mb-5">
                                Capture a reaction, insight, or feeling
                            </p>
                            <textarea
                                value={thoughtText}
                                onChange={e => setThoughtText(e.target.value)}
                                placeholder={`What did you think of ${item.content}?`}
                                className="w-full rounded-2xl px-4 py-3 text-sm text-[var(--brand-text-primary)] placeholder:text-[var(--brand-text-muted)] resize-none focus:outline-none mb-4"
                                style={{ backgroundColor: 'var(--brand-bg)', border: '1.5px solid var(--edge-bold)', minHeight: '80px' }}
                                rows={3}
                                onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleSaveThought() }}
                            />
                            {activeProjects.length > 0 && (
                                <div className="mb-4 text-left">
                                    <p
                                        className="text-[11px] font-bold uppercase tracking-[0.12em] mb-2"
                                        style={{ color: 'var(--brand-text-muted)' }}
                                    >
                                        Attach to a project
                                    </p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {activeProjects.map(proj => {
                                            const selected = attachedProjectId === proj.id
                                            return (
                                                <button
                                                    key={proj.id}
                                                    type="button"
                                                    aria-pressed={selected}
                                                    onClick={() => setAttachedProjectId(selected ? null : proj.id)}
                                                    className="px-3 py-1.5 rounded-full text-[12px] font-semibold transition-colors max-w-full truncate"
                                                    style={selected ? {
                                                        background: 'var(--peach)',
                                                        color: '#11152a',
                                                        border: '1.5px solid #11152a',
                                                    } : {
                                                        background: 'var(--brand-bg)',
                                                        color: 'var(--brand-text-secondary)',
                                                        border: '1.5px solid var(--edge-bold)',
                                                    }}
                                                >
                                                    {proj.title}
                                                </button>
                                            )
                                        })}
                                    </div>
                                </div>
                            )}
                            <div className="flex gap-2">
                                <button
                                    onClick={handleSaveThought}
                                    disabled={savingThought}
                                    className="on-pastel flex-1 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-widest inline-flex items-center justify-center gap-1.5 transition-all disabled:opacity-60"
                                    style={{ background: 'var(--butter)', border: '1.5px solid #11152a', color: '#11152a' }}
                                >
                                    {savingThought ? (
                                        <>
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                                            <span>Saving…</span>
                                        </>
                                    ) : thoughtText.trim() && attachedProjectId
                                        ? 'Save & attach'
                                        : attachedProjectId
                                            ? 'Attach to project'
                                            : thoughtText.trim()
                                                ? 'Save thought'
                                                : 'Done'}
                                </button>
                                <button
                                    onClick={onClose}
                                    className="px-4 py-2.5 rounded-xl text-[11px] font-bold text-[var(--brand-text-muted)] uppercase tracking-widest hover:text-[var(--brand-text-primary)] transition-colors"
                                    style={{ border: '1.5px solid var(--edge-bold)' }}
                                >
                                    Skip
                                </button>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </motion.div>
        </motion.div>,
        document.body
    )
}

// ============================================================================
// Section labels per list type (pending -> active -> completed)
// ============================================================================

type SectionStatus = 'pending' | 'active' | 'completed' | 'abandoned'

const getStatusLabels = (listType: string): Record<SectionStatus, string> => {
    switch (listType) {
        case 'film':
        case 'movie':
        case 'show':
        case 'tv':
            return { pending: 'To Watch', active: 'Watching', completed: 'Watched', abandoned: 'Put down' }
        case 'book':
            return { pending: 'To Read', active: 'Reading', completed: 'Read', abandoned: 'Put down' }
        case 'article':
            return { pending: 'To Read', active: 'Reading', completed: 'Read', abandoned: 'Put down' }
        case 'music':
            return { pending: 'To Listen', active: 'Listening', completed: 'Listened', abandoned: 'Put down' }
        case 'game':
            return { pending: 'To Play', active: 'Playing', completed: 'Played', abandoned: 'Put down' }
        case 'place':
            return { pending: 'To Visit', active: 'Visiting', completed: 'Visited', abandoned: 'Put down' }
        default:
            return { pending: 'To Do', active: 'In Progress', completed: 'Done', abandoned: 'Put down' }
    }
}

// Active (currently reading/watching) first — surfaces what you're doing now.
// Then pending (to do), completed (archive), and abandoned (put down).
const SECTION_ORDER: SectionStatus[] = ['active', 'pending', 'completed', 'abandoned']

const sectionForItem = (status: string): SectionStatus => {
    if (status === 'completed') return 'completed'
    if (status === 'active') return 'active'
    if (status === 'abandoned') return 'abandoned'
    return 'pending'
}

// ============================================================================
// Sort options
// ============================================================================

type SortOption = 'manual' | 'added' | 'rating' | 'alpha'

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
    { value: 'manual', label: 'Manual' },
    { value: 'added', label: 'Date Added' },
    { value: 'rating', label: 'Rating' },
    { value: 'alpha', label: 'AZ' },
]

function sortItems(items: ListItem[], sort: SortOption): ListItem[] {
    const copy = [...items]
    switch (sort) {
        case 'manual':
            return copy.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
        case 'added':
            return copy.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        case 'rating':
            return copy.sort((a, b) => (b.user_rating ?? 0) - (a.user_rating ?? 0))
        case 'alpha':
            return copy.sort((a, b) => a.content.localeCompare(b.content))
        default:
            return copy
    }
}

// ============================================================================
// Quote card accent — cyan only (design system: chrome stays cyan)
// ============================================================================

// Quote-card variants: all share brand cyan; variety comes from weight,
// italic, and ornament — not from hue or font family.
const QUOTE_ACCENT_RGB = '56, 189, 248' // var(--brand-primary-rgb)
const QUOTE_GRADIENT = 'from-brand-primary/20 via-brand-primary/10 to-brand-primary/20'

const getVariant = (id: string) => {
    const hash = id.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0)
    return hash % 5
}

// ============================================================================
// Quote Card (special treatment for quote lists)
// ============================================================================

const QuoteCard = memo(({
    item,
    isExpanded,
    onItemClick,
    onDelete,
    onCopy,
}: {
    item: ListItem
    isExpanded: boolean
    onItemClick: (id: string) => void
    onDelete: (id: string, listId: string) => void
    onCopy: (text: string) => void
}) => {
    const [isEditingAuthor, setIsEditingAuthor] = useState(false)
    const [authorValue, setAuthorValue] = useState(item.metadata?.specs?.Author || 'Me')
    const [isEditingQuote, setIsEditingQuote] = useState(false)
    const [quoteValue, setQuoteValue] = useState(item.content)
    const [copied, setCopied] = useState(false)
    const updateListItemMetadata = useListStore(state => state.updateListItemMetadata)
    const updateListItemContent = useListStore(state => state.updateListItemContent)

    const variant = useMemo(() => getVariant(item.id), [item.id])
    const isShort = item.content.length < 80
    const isMedium = item.content.length >= 80 && item.content.length < 150

    const handleSaveAuthor = async (e: React.MouseEvent) => {
        e.stopPropagation()
        if (authorValue.trim()) {
            const updatedMetadata = {
                ...item.metadata,
                specs: {
                    ...item.metadata?.specs,
                    Author: authorValue.trim()
                }
            }
            await updateListItemMetadata(item.id, updatedMetadata)
        }
        setIsEditingAuthor(false)
    }

    const handleSaveQuote = async (e?: React.MouseEvent | React.KeyboardEvent) => {
        e?.stopPropagation()
        const trimmed = quoteValue.trim()
        if (trimmed && trimmed !== item.content) {
            await updateListItemContent(item.id, trimmed)
        }
        setIsEditingQuote(false)
    }

    const handleCancelQuote = () => {
        setQuoteValue(item.content)
        setIsEditingQuote(false)
    }

    return (
        <motion.div
            layout
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            role="button"
            tabIndex={0}
            onClick={() => onItemClick(item.id)}
            onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault()
                    onItemClick(item.id)
                }
            }}
            className="group relative cursor-pointer"
        >
            <div
                className="relative overflow-hidden rounded-3xl p-8 sm:p-12 transition-all duration-300"
                style={{
                    background: 'var(--raised)',
                    border: '1.5px solid var(--edge-bold)',
                    boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.22)'
                }}
            >
                {variant === 0 && (
                    <div className="absolute top-6 left-6 text-6xl font-serif text-[var(--txt)]/[0.06] select-none leading-none">"</div>
                )}
                {variant === 1 && (
                    <div className="absolute top-6 right-6 w-12 h-12 border-t-2 border-r-2 rounded-tr-3xl" style={{ borderColor: 'var(--edge)' }} />
                )}

                {/* The Quote */}
                <div className="relative z-10 pt-10 sm:pt-8">
                    {isEditingQuote ? (
                        <div onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()} className="mb-2">
                            <textarea
                                value={quoteValue}
                                onChange={(e) => setQuoteValue(e.target.value)}
                                className="w-full rounded-2xl px-4 py-3 text-xl text-[var(--txt)] focus:outline-none appearance-none resize-none leading-relaxed"
                                style={{
                                    backgroundColor: 'var(--brand-bg)',
                                    border: '1.5px solid var(--edge-bold)',
                                    fontFamily: 'var(--brand-font-body)',
                                    minHeight: '80px',
                                }}
                                rows={3}
                                autoFocus
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleSaveQuote(e as any)
                                    else if (e.key === 'Escape') handleCancelQuote()
                                }}
                            />
                            <div className="flex gap-2 mt-2">
                                <button
                                    onClick={handleSaveQuote}
                                    className="on-pastel px-3 py-1.5 rounded-xl text-xs font-bold transition-all"
                                    style={{ background: 'var(--butter)', color: '#11152a', border: '1.5px solid #11152a' }}
                                >
                                    Save
                                </button>
                                <button
                                    onClick={handleCancelQuote}
                                    className="px-3 py-1.5 rounded-xl text-xs text-[var(--brand-text-secondary)] transition-all"
                                    style={{ background: 'var(--raised-2)', border: '1px solid var(--edge-bold)' }}
                                >
                                    Cancel
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="group/quote relative">
                            <p className={`${isShort ? 'text-3xl sm:text-4xl md:text-5xl' : isMedium ? 'text-2xl sm:text-3xl md:text-4xl' : 'text-xl sm:text-2xl md:text-3xl'} text-[var(--txt)] leading-relaxed tracking-wide ${variant === 0 ? 'font-light' : variant === 1 ? 'font-normal' : variant === 2 ? 'font-light italic' : variant === 3 ? 'font-medium' : 'font-light'}`}
                                style={{ fontFamily: 'var(--brand-font-body)' }}>
                                {item.content}
                            </p>
                        </div>
                    )}

                    {/* Author attribution */}
                    <div className="mt-6 flex items-center gap-2 group/author">
                        {isEditingAuthor ? (
                            <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                                <input
                                    type="text"
                                    value={authorValue}
                                    onChange={(e) => setAuthorValue(e.target.value)}
                                    className="rounded-xl px-3 py-1 text-sm text-[var(--txt)] focus:outline-none appearance-none"
                                    style={{ backgroundColor: 'var(--brand-bg)', border: '1.5px solid var(--edge-bold)' }}
                                    placeholder="Author name"
                                    autoFocus
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleSaveAuthor(e as any)
                                        else if (e.key === 'Escape') {
                                            setIsEditingAuthor(false)
                                            setAuthorValue(item.metadata?.specs?.Author || 'Me')
                                        }
                                    }}
                                />
                                <button onClick={handleSaveAuthor} aria-label="Save" className="p-1.5 rounded-xl transition-colors" style={{ background: 'var(--raised-2)', border: '1px solid var(--edge-bold)' }}>
                                    <Check className="h-3.5 w-3.5 text-[var(--txt)]" />
                                </button>
                            </div>
                        ) : (
                            <>
                                <p className={`text-sm font-medium tracking-wider ${variant === 2 ? 'italic' : ''}`}
                                    style={{ color: 'var(--brand-text-muted)' }}>
                                    {variant === 3 ? '~' : ''} {item.metadata?.specs?.Author || item.metadata?.specs?.Source || item.metadata?.subtitle || 'Me'}
                                </p>
                                <button
                                    type="button"
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onClick={(e) => { e.stopPropagation(); setAuthorValue(item.metadata?.specs?.Author || 'Me'); setIsEditingAuthor(true) }}
                                    className="p-1.5 rounded-xl transition-all active:scale-95"
                                    style={{ background: 'var(--raised-2)', border: '1px solid var(--edge)' }}
                                    aria-label="Edit author"
                                >
                                    <Pencil className="h-3 w-3 text-[var(--brand-text-muted)]" />
                                </button>
                            </>
                        )}
                    </div>

                    {/* Expanded details */}
                    {isExpanded && item.metadata && (
                        <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="mt-8 pt-6 space-y-4"
                            style={{ borderTop: '1px solid var(--edge)' }}
                        >
                            {item.metadata.description && item.metadata.description !== item.content && (
                                <p className="text-base text-[var(--brand-text-secondary)] leading-relaxed italic">{item.metadata.description}</p>
                            )}
                            {item.metadata.tags && item.metadata.tags.length > 0 && (
                                <div className="flex flex-wrap gap-2 pt-2">
                                    {item.metadata.tags.map((tag: string) => (
                                        <span
                                            key={tag}
                                            className="text-xs px-4 py-1.5 rounded-full font-medium tracking-wide"
                                            style={{
                                                background: 'var(--raised-2)',
                                                border: '1px solid var(--edge-bold)',
                                                color: 'var(--brand-text-secondary)',
                                            }}
                                        >
                                            {tag}
                                        </span>
                                    ))}
                                </div>
                            )}
                        </motion.div>
                    )}
                </div>

                {/* Enriching indicator */}
                {item.enrichment_status === 'pending' && (
                    <div className="absolute bottom-6 right-16 flex items-center gap-2 text-xs text-[var(--brand-text-muted)]">
                        <div className="h-2 w-2 rounded-full animate-pulse" style={{ background: 'var(--txt)' }} />
                        <span className="font-medium">Enriching</span>
                    </div>
                )}

                {/* Actions row — z-20 above the quote container and pointer-isolated from dnd-kit */}
                <div
                    className="absolute top-5 right-5 z-20 flex items-center gap-2"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* Edit quote */}
                    {!isEditingQuote && (
                        <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setQuoteValue(item.content); setIsEditingQuote(true) }}
                            className="p-2.5 rounded-xl text-[var(--brand-text-muted)] hover:text-[var(--txt)] transition-all active:scale-95"
                            style={{ background: 'var(--raised-2)', border: '1px solid var(--edge-bold)' }}
                            aria-label="Edit quote"
                        >
                            <Pencil className="h-4 w-4" />
                        </button>
                    )}

                    {/* Copy button */}
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation()
                            onCopy(item.content)
                            setCopied(true)
                            window.setTimeout(() => setCopied(false), 1500)
                        }}
                        className="p-2.5 rounded-xl text-[var(--brand-text-muted)] hover:text-[var(--txt)] transition-all active:scale-95"
                        style={{ background: 'var(--raised-2)', border: '1px solid var(--edge-bold)' }}
                        aria-label="Copy quote"
                    >
                        {copied ? <Check className="h-4 w-4 text-[var(--txt)]" /> : <Copy className="h-4 w-4" />}
                    </button>

                    {/* Delete */}
                    <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); onDelete(item.id, item.list_id) }}
                        className="p-2.5 rounded-xl text-[var(--brand-text-muted)] hover:text-[var(--txt)] transition-all active:scale-95"
                        style={{ background: 'var(--raised-2)', border: '1px solid var(--edge-bold)' }}
                        aria-label="Delete phrase"
                    >
                        <Trash2 className="h-4 w-4" />
                    </button>
                </div>
            </div>
        </motion.div>
    )
})

// ============================================================================
// Helpers for type-aware metadata display
// ============================================================================

const INTERNAL_SPEC_KEYS = new Set(['type', 'lastModified', 'source', 'Type'])

function getMetaLine(item: ListItem, listType: string): string[] {
    const m = item.metadata
    if (!m) return []
    const parts: string[] = []

    switch (listType) {
        case 'film': case 'movie': case 'tv': case 'show':
            if (m.specs?.Year || m.year) parts.push(m.specs?.Year || m.year)
            if (m.specs?.Runtime) parts.push(m.specs.Runtime)
            if (m.director) parts.push(`dir. ${m.director}`)
            if (m.creator) parts.push(`by ${m.creator}`)
            if (m.specs?.Rating) parts.push(`${m.specs.Rating}`)
            break
        case 'book':
            if (m.author) parts.push(m.author)
            if (m.specs?.Year || m.year) parts.push(m.specs?.Year || m.year)
            if (m.specs?.pages) parts.push(`${m.specs.pages}pp`)
            if (m.specs?.publisher) parts.push(m.specs.publisher)
            break
        case 'music':
            if (m.artist) parts.push(m.artist)
            else if (m.subtitle && !m.subtitle.startsWith('Director')) parts.push(m.subtitle)
            if (m.specs?.Year) parts.push(m.specs.Year)
            if (m.genre || m.specs?.Genre) parts.push(m.genre || m.specs?.Genre)
            break
        case 'game':
            if (m.specs?.Year) parts.push(m.specs.Year)
            if (m.specs?.Developer) parts.push(m.specs.Developer)
            if (m.specs?.Platform) parts.push(m.specs.Platform)
            break
        case 'place':
            if (m.specs?.Region) parts.push(m.specs.Region)
            if (m.specs?.Country) parts.push(m.specs.Country)
            break
        case 'event':
            if (m.specs?.Date) parts.push(m.specs.Date)
            if (m.specs?.Location) parts.push(m.specs.Location)
            break
        default:
            // tech, software, generic: first 3 non-internal spec values
            Object.entries(m.specs || {})
                .filter(([k]) => !INTERNAL_SPEC_KEYS.has(k))
                .slice(0, 3)
                .forEach(([, v]) => v && parts.push(String(v)))
    }
    return parts.filter(Boolean)
}

// ============================================================================
// Standard item card
// ============================================================================

/** Below this many items the whole shelf fits on screen; search and sort only add noise. */
const TOOLBAR_FROM = 9

const ITEM_REACTIONS = [
    { id: 'sparked', label: 'sparked me' },
    { id: 'off', label: 'not for me' },
    { id: 'make', label: 'want to make' },
] as const

type ItemReaction = typeof ITEM_REACTIONS[number]['id']

const StandardItemCard = memo(({
    item,
    listType,
    onItemClick,
    hasStatus = true,
    coverOverride,
}: {
    item: ListItem
    listType: string
    onItemClick: (id: string) => void
    onStatusChange?: (id: string, status: 'active' | 'completed' | 'pending') => void
    onMarkDone: (item: ListItem) => void
    hasStatus?: boolean
    coverOverride?: string
}) => {
    const meta = item.metadata as any
    const imageUrl = coverOverride || meta?.image || meta?.cover_url || meta?.poster_url
    const hasImage = Boolean(imageUrl)
    const isPosterType = listType === 'book' || listType === 'film' || listType === 'movie' || listType === 'show' || listType === 'tv'
    const isCompleted = item.status === 'completed'

    return (
        <motion.div
            layout
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            role="button"
            tabIndex={0}
            onClick={() => onItemClick(item.id)}
            onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault()
                    onItemClick(item.id)
                }
            }}
            className="group relative overflow-hidden rounded-xl cursor-pointer hover:scale-[1.02] transition-all duration-300 break-inside-avoid"
            style={{
                background: hasImage ? '#11152a' : 'var(--raised)',
                border: '1.5px solid var(--edge-bold)',
                boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.22)',
            }}
        >
            {/* Image or tactile paper/ink surface */}
            {hasImage ? (
                <div className={`relative ${isPosterType ? 'aspect-[2/3]' : 'aspect-square'} overflow-hidden`}>
                    <OptimizedImage
                        src={imageUrl!}
                        alt={item.content}
                        className="w-full h-full"
                        aspectRatio={isPosterType ? '2/3' : '1/1'}
                        priority={false}
                        sizes="(max-width: 768px) 50vw, 33vw"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#11152a]/95 via-[#11152a]/55 to-transparent" />
                    {isCompleted && (
                        <div className="absolute inset-0 bg-[#11152a]/35" />
                    )}
                </div>
            ) : (
                <div className="relative aspect-square overflow-hidden">
                    <div
                        className="absolute top-2.5 left-2.5 w-8 h-8 rounded-lg flex items-center justify-center"
                        style={{
                            background: '#11152a',
                            color: '#f7f3ea',
                            border: '1.5px solid #11152a',
                        }}
                    >
                        <ListIcon type={listType as ListType} className="h-4 w-4" />
                    </div>
                    {/* Ghost icon watermark */}
                    <div className="absolute inset-0 flex items-center justify-center opacity-[0.06]">
                        <ListIcon type={listType as ListType} className="h-24 w-24" style={{ color: 'var(--txt)' }} />
                    </div>
                </div>
            )}

            {/* Content overlay */}
            <div className="absolute inset-0 p-2.5 sm:p-3 flex flex-col justify-end">
                {/* Sentence case, as typed. These are titles of real things —
                    a film, an album, a place — and shouting them in caps costs
                    the proper-noun shape that makes a title scannable
                    ("Fields of Gold — Eva Cassidy" vs "FIELDS OF GOLD EVA
                    CASSIDY"). Every other surface in the app is sentence case. */}
                <h3
                    className={`font-semibold leading-snug text-[14px] sm:text-[15px] mb-2 line-clamp-3 ${isCompleted ? 'line-through opacity-60' : ''}`}
                    style={{
                        color: hasImage ? '#f7f3ea' : 'var(--txt)',
                        textShadow: hasImage ? '0 1px 4px rgba(17, 21, 42, 0.95)' : undefined,
                    }}
                >
                    {item.content}
                </h3>
                {/* The section heading already says the status; only "Paused" adds something */}
                {hasStatus && item.status === 'pending' && item.metadata?.return_likelihood === 'likely' && (
                    <span className="text-[12px] font-semibold" style={{ color: hasImage ? '#f7f3ea' : 'var(--brand-text-muted)' }}>
                        Paused
                    </span>
                )}
                {/* Star rating — shown quietly when the item has been rated */}
                {item.user_rating ? (
                    <div className="mt-1.5">
                        <StarRating
                            rating={item.user_rating}
                            size="sm"
                            readonly
                            onDarkScrim={hasImage}
                        />
                    </div>
                ) : null}

                {/* Personal note snippet — subtle indicator that you left thoughts on this item */}
                {typeof meta?.note === 'string' && meta.note.trim() && (
                    <div
                        className="mt-1.5 flex items-center gap-1.5 text-[11px] leading-snug"
                        style={{ color: hasImage ? 'rgba(247, 243, 234, 0.86)' : 'var(--brand-text-secondary)' }}
                    >
                        <MessageSquare className="w-3 h-3 flex-shrink-0 opacity-80" />
                        <span className="truncate">{meta.note.trim()}</span>
                    </div>
                )}

                {/* Enriching status */}
                {item.enrichment_status === 'pending' && (
                    <div
                        className="flex items-center gap-1.5 text-[11px] font-bold animate-pulse mt-1"
                        style={{ color: hasImage ? '#f6e3a0' : 'var(--brand-text-muted)' }}
                    >
                        <div className="h-1.5 w-1.5 rounded-full" style={{ background: 'currentColor' }} />
                        Enriching...
                    </div>
                )}
            </div>
        </motion.div>
    )
})

// ============================================================================
// Item Detail Sheet (full-width BottomSheet for all item controls)
// ============================================================================

function ItemDetailSheet({
    item,
    listType,
    hasStatus,
    statusLabels,
    coverOverride,
    onClose,
    onStatusChange,
    onMarkDone,
    onPutDown,
    onRate,
    onReact,
    onSaveNote,
    onDelete,
}: {
    item: ListItem | null
    listType: string
    hasStatus: boolean
    statusLabels: Record<SectionStatus, string>
    coverOverride?: string
    onClose: () => void
    onStatusChange: (id: string, status: 'active' | 'completed' | 'pending') => void
    onMarkDone: (item: ListItem) => void
    onPutDown: (item: ListItem) => void
    onRate: (id: string, rating: number) => void
    onReact: (id: string, reaction: ItemReaction | null) => void
    onSaveNote: (id: string, note: string) => void
    onDelete: (id: string, listId: string) => void
}) {
    const [noteDraft, setNoteDraft] = useState('')
    useEffect(() => {
        setNoteDraft(item?.metadata?.note ?? '')
    }, [item?.id, item?.metadata?.note])

    if (!item) {
        return <BottomSheet open={false} onOpenChange={(open) => { if (!open) onClose() }}><BottomSheetContent><></></BottomSheetContent></BottomSheet>
    }

    const meta = item.metadata as any
    const imageUrl = coverOverride || meta?.image || meta?.cover_url || meta?.poster_url
    const metaLine = getMetaLine(item, listType)
    const links = itemLinks(item.content, meta, listType)
    const tags: string[] = Array.isArray(meta?.tags) ? meta.tags.filter((t: unknown) => typeof t === 'string').slice(0, 4) : []
    // "American medical drama series" says something; "1995 film by X" just repeats the line above.
    const rawKind: string | undefined = meta?.enrich_v && listType !== 'book' && listType !== 'quote' ? meta?.subtitle : undefined
    const metaText = metaLine.join(' ').toLowerCase()
    const kindLine = rawKind && !(metaText && rawKind.toLowerCase().split(/[^a-z0-9]+/).filter((w: string) => w.length > 3 && !['film', 'series', 'song', 'single', 'album'].includes(w)).every((w: string) => metaText.includes(w)))
        ? rawKind : undefined
    const blurb: string | undefined = meta?.about || meta?.description
    const currentReaction = meta?.reaction as ItemReaction | undefined
    const currentStatus = sectionForItem(item.status)

    const commitNote = () => {
        const trimmed = noteDraft.trim()
        const existing = (meta?.note ?? '').trim()
        if (trimmed !== existing) {
            onSaveNote(item.id, trimmed)
        }
    }

    return (
        <BottomSheet open={!!item} onOpenChange={(open) => { if (!open) { commitNote(); onClose() } }}>
            <BottomSheetContent>
                <BottomSheetHeader>
                    <div className="flex items-start gap-3.5 text-left">
                        {imageUrl && (
                            <div className="w-16 h-20 rounded-lg overflow-hidden shrink-0 border border-[var(--edge-bold)]">
                                <OptimizedImage
                                    src={imageUrl}
                                    alt={item.content}
                                    className="w-full h-full object-cover"
                                    aspectRatio="4/5"
                                    priority={false}
                                    sizes="64px"
                                />
                            </div>
                        )}
                        <div className="min-w-0 flex-1">
                            <BottomSheetTitle className="text-left leading-snug">{item.content}</BottomSheetTitle>
                            {metaLine.length > 0 && (
                                <p className="text-xs mt-1" style={{ color: 'var(--brand-text-muted)' }}>
                                    {metaLine.join(' · ')}
                                </p>
                            )}
                            {kindLine && kindLine !== item.content && (
                                <p className="text-[13px] mt-0.5" style={{ color: 'var(--brand-text-secondary)' }}>
                                    {kindLine}
                                </p>
                            )}
                            {links.length > 0 && (
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2">
                                    {links.map((l) => (
                                        <a
                                            key={l.href}
                                            href={l.href}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-widest underline"
                                            style={{ color: 'var(--txt)' }}
                                        >
                                            {l.label} →
                                        </a>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </BottomSheetHeader>

                <div className="mt-5 space-y-5">
                    {/* What you thought — surfaced first when opening a book or list item */}
                    {(item.user_rating || currentReaction || (typeof meta?.note === 'string' && meta.note.trim())) && (
                        <div
                            className="rounded-xl p-3.5 space-y-2"
                            style={{
                                background: 'var(--butter)',
                                border: '1.5px solid #11152a',
                                color: '#11152a',
                            }}
                        >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="text-[11px] font-black uppercase tracking-widest opacity-75">
                                    What you thought
                                </span>
                                <div className="flex items-center gap-2">
                                    {item.user_rating ? (
                                        <StarRating rating={item.user_rating} size="sm" readonly />
                                    ) : null}
                                    {currentReaction && (
                                        <span
                                            className="px-2 py-0.5 rounded-full text-[11px] font-bold"
                                            style={{
                                                background: 'rgba(17, 21, 42, 0.1)',
                                                color: '#11152a',
                                            }}
                                        >
                                            {ITEM_REACTIONS.find((r) => r.id === currentReaction)?.label ?? currentReaction}
                                        </span>
                                    )}
                                </div>
                            </div>
                            {typeof meta?.note === 'string' && meta.note.trim() && (
                                <p className="text-sm leading-relaxed whitespace-pre-wrap">
                                    {meta.note.trim()}
                                </p>
                            )}
                        </div>
                    )}

                    {blurb && blurb !== item.content && (
                        <p className="text-sm leading-relaxed whitespace-pre-line" style={{ color: 'var(--brand-text-secondary)' }}>
                            {blurb}
                        </p>
                    )}

                    {tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                            {tags.map((t) => (
                                <span
                                    key={t}
                                    className="text-[12px] px-2.5 py-0.5 rounded-full"
                                    style={{ border: '1px solid var(--edge-bold)', color: 'var(--brand-text-secondary)' }}
                                >
                                    {t}
                                </span>
                            ))}
                        </div>
                    )}

                    {/* Status */}
                    {hasStatus && (
                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-widest mb-2" style={{ color: 'var(--brand-text-muted)' }}>
                                Status
                            </p>
                            <div className="flex flex-wrap gap-2">
                                {(['active', 'pending', 'completed'] as const).map((statusKey) => {
                                    const active = currentStatus === statusKey
                                    return (
                                        <button
                                            key={statusKey}
                                            type="button"
                                            onClick={() => {
                                                if (statusKey === 'completed' && currentStatus !== 'completed') {
                                                    onMarkDone(item)
                                                    onClose()
                                                } else {
                                                    onStatusChange(item.id, statusKey)
                                                }
                                            }}
                                            className="px-3.5 py-2 rounded-full text-[12px] font-bold uppercase tracking-wider transition-all"
                                            style={{
                                                background: active ? 'var(--butter)' : 'var(--raised-2)',
                                                border: active ? '1.5px solid #11152a' : '1.5px solid var(--edge-bold)',
                                                color: active ? '#11152a' : 'var(--brand-text-secondary)',
                                            }}
                                        >
                                            {statusLabels[statusKey]}
                                        </button>
                                    )
                                })}
                                <button
                                    type="button"
                                    onClick={() => onPutDown(item)}
                                    className="px-3.5 py-2 rounded-full text-[12px] font-bold uppercase tracking-wider transition-all"
                                    style={{
                                        background: currentStatus === 'abandoned' || meta.return_likelihood === 'likely' ? 'var(--peach)' : 'var(--raised-2)',
                                        border: currentStatus === 'abandoned' || meta.return_likelihood === 'likely' ? '1.5px solid #11152a' : '1.5px solid var(--edge-bold)',
                                        color: currentStatus === 'abandoned' || meta.return_likelihood === 'likely' ? '#11152a' : 'var(--brand-text-secondary)',
                                    }}
                                >
                                    Put down
                                </button>
                            </div>
                            {(meta.stopped_reason || meta.stopped_note || meta.return_likelihood) && (
                                <div
                                    className="mt-2.5 rounded-xl px-3.5 py-2.5 text-[13px] space-y-1"
                                    style={{ background: 'var(--raised-2)', border: '1px solid var(--edge)' }}
                                >
                                    <p className="font-mono text-[10px] uppercase tracking-[0.1em]" style={{ color: 'var(--mut)' }}>
                                        {meta.return_likelihood === 'likely'
                                            ? 'Paused — likely to pick back up'
                                            : meta.return_likelihood === 'maybe'
                                                ? 'Put down — might revisit'
                                                : 'Put down — done with it'}
                                    </p>
                                    {meta.stopped_reason && (
                                        <p className="font-medium" style={{ color: 'var(--txt)' }}>{meta.stopped_reason}</p>
                                    )}
                                    {meta.stopped_note && (
                                        <p style={{ color: 'var(--brand-text-secondary)' }}>{meta.stopped_note}</p>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Rating */}
                    <div>
                        <p className="text-[11px] font-bold uppercase tracking-widest mb-2" style={{ color: 'var(--brand-text-muted)' }}>
                            Rating
                        </p>
                        <StarRating
                            rating={item.user_rating}
                            onRate={(r) => onRate(item.id, r)}
                            size="md"
                        />
                    </div>

                    {/* Reaction */}
                    <div>
                        <p className="text-[11px] font-bold uppercase tracking-widest mb-2" style={{ color: 'var(--brand-text-muted)' }}>
                            Reaction
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {ITEM_REACTIONS.map((r) => {
                                const active = currentReaction === r.id
                                return (
                                    <button
                                        key={r.id}
                                        type="button"
                                        onClick={() => onReact(item.id, active ? null : r.id)}
                                        aria-pressed={active}
                                        className="px-3.5 py-2 rounded-full text-[12px] font-semibold transition-all"
                                        style={{
                                            background: active ? 'var(--butter)' : 'var(--raised-2)',
                                            border: active ? '1.5px solid #11152a' : '1.5px solid var(--edge-bold)',
                                            color: active ? '#11152a' : 'var(--brand-text-secondary)',
                                        }}
                                    >
                                        {r.label}
                                    </button>
                                )
                            })}
                        </div>
                    </div>

                    {/* Note */}
                    <div>
                        <p className="text-[11px] font-bold uppercase tracking-widest mb-2" style={{ color: 'var(--brand-text-muted)' }}>
                            Your notes
                        </p>
                        <textarea
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            onBlur={commitNote}
                            placeholder="What did you think of it? Any notes or quotes to remember…"
                            rows={3}
                            className="w-full rounded-xl px-3.5 py-2.5 text-sm resize-none focus:outline-none"
                            style={{
                                background: 'var(--brand-bg)',
                                border: '1.5px solid var(--edge-bold)',
                                color: 'var(--brand-text-primary)',
                            }}
                        />
                    </div>

                    {/* Delete */}
                    <div className="pt-2 border-t" style={{ borderColor: 'var(--edge)' }}>
                        <button
                            type="button"
                            onClick={() => { onClose(); void onDelete(item.id, item.list_id) }}
                            className="inline-flex items-center gap-2 min-h-[44px] text-[13px] font-semibold transition-colors"
                            style={{ color: 'var(--brand-text-muted)' }}
                        >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove from shelf
                        </button>
                    </div>
                </div>
            </BottomSheetContent>
        </BottomSheet>
    )
}

// ============================================================================
// Masonry Grid
// ============================================================================

function SectionBlock({
    status,
    label,
    count,
    rgb,
    children,
}: {
    status: SectionStatus
    label: string
    count: number
    rgb: string
    children: React.ReactNode
}) {
    const { setNodeRef, isOver } = useDroppable({ id: `section-${status}` })
    return (
        <section ref={setNodeRef}>
            <div
                className="flex items-center gap-2 mb-3 transition-colors"
                style={{ color: isOver ? `rgb(${rgb})` : undefined }}
            >
                <span className="text-[11px] font-black uppercase tracking-widest text-brand-text-muted">{label}</span>
                <span className="text-[11px] font-bold text-[var(--brand-text-muted)]">{count}</span>
                <div className="flex-1 h-px" style={{ background: 'var(--edge)' }} />
            </div>
            {children}
        </section>
    )
}

function EmptySectionDropzone({ status, label }: { status: SectionStatus; label: string; rgb: string }) {
    const { setNodeRef, isOver } = useDroppable({ id: `section-${status}-empty` })
    return (
        <div
            ref={setNodeRef}
            className="rounded-xl border border-dashed py-8 text-center text-[11px] font-bold uppercase tracking-widest transition-all"
            style={{
                borderColor: isOver ? 'var(--txt)' : 'var(--edge-bold)',
                color: isOver ? 'var(--txt)' : 'var(--brand-text-muted)',
                backgroundColor: isOver ? 'var(--raised-2)' : 'transparent',
            }}
        >
            Drop here to mark as {label}
        </div>
    )
}

// Google Keep style: the entire card is the drag target. On touch the press
// must be held (delay sensor) before drag activates, so taps still open the
// card and finger-drags within the delay window scroll the page normally.
function SortableQuote({
    item,
    isExpanded,
    onItemClick,
    onDelete,
}: {
    item: ListItem
    isExpanded: boolean
    onItemClick: (id: string) => void
    onDelete: (id: string, listId: string) => void
}) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id })
    const style: React.CSSProperties = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0 : 1,
        touchAction: isDragging ? 'none' : 'manipulation',
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
    }
    return (
        <div
            ref={setNodeRef}
            style={style}
            onContextMenu={(e) => e.preventDefault()}
            {...attributes}
            {...listeners}
        >
            <QuoteCard
                item={item}
                isExpanded={isExpanded}
                onItemClick={onItemClick}
                onDelete={onDelete}
                onCopy={(text) => { navigator.clipboard?.writeText(text).catch(() => {}) }}
            />
        </div>
    )
}

const SortableItemCard = memo((props: React.ComponentProps<typeof StandardItemCard>) => {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: props.item.id })
    const style: React.CSSProperties = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0 : 1,
        touchAction: isDragging ? 'none' : 'manipulation',
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
    }
    return (
        <div
            ref={setNodeRef}
            style={style}
            onContextMenu={(e) => e.preventDefault()}
            {...attributes}
            {...listeners}
        >
            <StandardItemCard {...props} />
        </div>
    )
})

function MasonryListGrid({
    items,
    listType,
    onItemClick,
    onStatusChange,
    onMarkDone,
    hasStatus = true,
    coverOverrides = {},
}: {
    items: ListItem[]
    listType: string
    onItemClick: (id: string) => void
    onStatusChange?: (id: string, status: 'active' | 'completed' | 'pending') => void
    onMarkDone: (item: ListItem) => void
    hasStatus?: boolean
    coverOverrides?: Record<string, string>
}) {
    const [columns, setColumns] = useState(2)

    useEffect(() => {
        const update = () => {
            const w = window.innerWidth
            if (w < 640) setColumns(2)
            else if (w < 1024) setColumns(3)
            else setColumns(4)
        }
        update()
        window.addEventListener('resize', update)
        return () => window.removeEventListener('resize', update)
    }, [])

    const distributedColumns = useMemo(() => {
        const cols: ListItem[][] = Array.from({ length: columns }, () => [])
        items.forEach((item, i) => { cols[i % columns].push(item) })
        return cols
    }, [items, columns])

    return (
        <div className="flex gap-3 items-start w-full">
            {distributedColumns.map((colItems, colIndex) => (
                <div key={colIndex} className="flex-1 flex flex-col gap-3 min-w-0">
                    {colItems.map((item) => (
                        <SortableItemCard
                            key={item.id}
                            item={item}
                            listType={listType}
                            onItemClick={onItemClick}
                            onStatusChange={onStatusChange}
                            onMarkDone={onMarkDone}
                            hasStatus={hasStatus}
                            coverOverride={coverOverrides[item.id]}
                        />
                    ))}
                </div>
            ))}
        </div>
    )
}

// ============================================================================
// Main Page
// ============================================================================

export default function ListDetailPage() {
    const { id } = useParams<{ id: string }>()
    const navigate = useNavigate()
    const { lists, loading, fetchListItems, addListItem, fetchLists, deleteListItem, deleteList, reorderItems, updateListItemStatus, updateListItemMetadata, putDownListItem, updateListSettings, updateList } = useListStore()
    const [putDownItem, setPutDownItem] = useState<ListItem | null>(null)
    // Pull items for this specific list directly from the persistent cache
    // map. This makes switching lists instantaneous and survives page reloads
    // (Google-Keep-style): if we've ever seen this list before, its items
    // render on the first paint with zero loading flicker.
    const cachedItems = useListStore(state => (id ? state.itemsByListId[id] : undefined))
    const { addToast } = useToast()

    const list = lists.find(l => l.id === id)

    const displayItems = cachedItems ?? []
    const hasCachedItems = displayItems.length > 0

    const [inputText, setInputText] = useState('')
    const [searchQuery, setSearchQuery] = useState('')
    const [statusFilter, setStatusFilter] = useState<'all' | SectionStatus>('all')
    const [showFilterMenu, setShowFilterMenu] = useState(false)

    const [isVoiceMode, setIsVoiceMode] = useState(false)
    const [expandedQuoteId, setExpandedQuoteId] = useState<string | null>(null)
    const [selectedItemId, setSelectedItemId] = useState<string | null>(null)
    const [searchParams, setSearchParams] = useSearchParams()

    // Open a specific item directly when navigated to via /lists/:id?item=:itemId
    useEffect(() => {
        const targetItemId = searchParams.get('item')
        if (!targetItemId || displayItems.length === 0) return
        if (displayItems.some((item) => item.id === targetItemId)) {
            setSelectedItemId(targetItemId)
            const next = new URLSearchParams(searchParams)
            next.delete('item')
            setSearchParams(next, { replace: true })
        }
    }, [searchParams, setSearchParams, displayItems])
    const [sortOption, setSortOption] = useState<SortOption>('manual')
    const [activeDragId, setActiveDragId] = useState<string | null>(null)
    const [showSortMenu, setShowSortMenu] = useState(false)
    const [showListSettings, setShowListSettings] = useState(false)
    const [celebrationItem, setCelebrationItem] = useState<ListItem | null>(null)
    const [coverOverrides, setCoverOverrides] = useState<Record<string, string>>({})
    const inputRef = useRef<HTMLInputElement>(null)
    const { confirm, dialog: confirmDialog } = useConfirmDialog()

    const rgb = list ? ListColor(list.type) : '148, 163, 184'
    const hasStatus = list ? listHasStatus(list) : false

    // Merge type defaults with per-list custom labels
    const statusLabels = useMemo(() => {
        const defaults = list ? getStatusLabels(list.type) : getStatusLabels('generic')
        const custom = list?.settings?.status_labels ?? {}
        return {
            pending: custom.pending ?? defaults.pending,
            active: custom.active ?? defaults.active,
            completed: custom.completed ?? defaults.completed,
            abandoned: defaults.abandoned,
        }
    }, [list?.type, list?.settings?.status_labels])

    const handleDeleteItem = useCallback(async (itemId: string, listId: string) => {
        const item = displayItems.find(i => i.id === itemId)
        const confirmed = await confirm({
            title: `Remove "${item?.content || 'this item'}"?`,
            description: 'This item will be permanently removed from the list.',
            confirmText: 'Remove',
            variant: 'destructive',
        })
        if (confirmed) {
            deleteListItem(itemId, listId)
        }
    }, [confirm, deleteListItem, displayItems])

    useEffect(() => {
        if (!lists.length) fetchLists()
    }, [])

    useEffect(() => {
        if (id) {
            fetchListItems(id)
            window.scrollTo(0, 0)
        }
    }, [id])

    // Auto-refresh while any newly added item is enriching on the server so its
    // cover art and metadata appear automatically without a manual page reload.
    const hasPendingEnrichment = useMemo(
        () => displayItems.some(item => item.enrichment_status === 'pending'),
        [displayItems],
    )
    useEffect(() => {
        if (!id || !hasPendingEnrichment) return
        let polls = 0
        const timer = window.setInterval(() => {
            polls += 1
            void fetchListItems(id)
            if (polls >= 10) window.clearInterval(timer)
        }, 2500)
        return () => window.clearInterval(timer)
    }, [id, hasPendingEnrichment, fetchListItems])

    // Fetch Open Library covers for book items that have no image
    useEffect(() => {
        if (!list || list.type !== 'book') return
        const missing = displayItems.filter(item =>
            !item.metadata?.image && item.enrichment_status === 'completed' && !coverOverrides[item.id]
        )
        if (missing.length === 0) return

        let cancelled = false
        const controller = new AbortController()
        const timeout = setTimeout(() => controller.abort(), 8000)

        Promise.all(missing.map(async (item) => {
            try {
                const res = await fetch(
                    `https://openlibrary.org/search.json?title=${encodeURIComponent(item.content)}&limit=1&fields=cover_i`,
                    { signal: controller.signal }
                )
                if (!res.ok) return null
                const data = await res.json()
                const coverId = data.docs?.[0]?.cover_i
                if (!coverId) return null
                return [item.id, `https://covers.openlibrary.org/b/id/${coverId}-L.jpg`] as [string, string]
            } catch {
                return null
            }
        })).then(results => {
            if (cancelled) return
            const overrides: Record<string, string> = {}
            results.forEach(r => { if (r) overrides[r[0]] = r[1] })
            if (Object.keys(overrides).length > 0) {
                setCoverOverrides(prev => ({ ...prev, ...overrides }))
            }
        })

        return () => {
            cancelled = true
            clearTimeout(timeout)
            controller.abort()
        }
    }, [displayItems, list?.type])

    // Items saved by the old lookup (first Wikipedia hit: a book's author, the
    // afterlife for a film) are looked up again, a few per visit, so the shelf
    // heals without a button.
    const reEnriched = useRef(new Set<string>())
    useEffect(() => {
        if (!id || !list || !isLookedUp(list.type) || !navigator.onLine) return
        const stale = displayItems
            .filter(item =>
                item.enrichment_status !== 'pending' &&
                needsReEnrich(item.metadata as Record<string, unknown> | undefined, list.type) &&
                !reEnriched.current.has(item.id))
            .slice(0, 6)
        if (stale.length === 0) return
        stale.forEach(item => reEnriched.current.add(item.id))
        let cancelled = false
        void (async () => {
            let changed = false
            for (const item of stale) {
                if (cancelled) return
                try {
                    const res = await fetch(`/api/lists?scope=items&resource=enrich&listId=${id}`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ itemId: item.id, content: item.content }),
                    })
                    if (res.ok) changed = true
                } catch { /* try again next visit */ }
            }
            if (changed && !cancelled) fetchListItems(id)
        })()
        return () => { cancelled = true }
    }, [displayItems, list?.type, id])

    // Close sort/filter menus on outside click
    useEffect(() => {
        if (!showSortMenu && !showFilterMenu) return
        const handler = () => { setShowSortMenu(false); setShowFilterMenu(false) }
        document.addEventListener('click', handler)
        return () => document.removeEventListener('click', handler)
    }, [showSortMenu, showFilterMenu])

    // Search + status filter + baseline sort
    const filteredItems = useMemo(() => {
        let items = displayItems
        if (hasStatus && statusFilter !== 'all') {
            items = items.filter(i => sectionForItem(i.status) === statusFilter)
        }
        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase()
            items = items.filter(i =>
                i.content.toLowerCase().includes(q) ||
                i.metadata?.description?.toLowerCase().includes(q) ||
                i.metadata?.subtitle?.toLowerCase().includes(q)
            )
        }
        return sortItems(items, sortOption)
    }, [displayItems, sortOption, searchQuery, hasStatus, statusFilter])

    // Group items into sections by status. Only used when the list has status tracking.
    const sections = useMemo(() => {
        const map: Record<SectionStatus, ListItem[]> = { pending: [], active: [], completed: [], abandoned: [] }
        filteredItems.forEach(item => {
            map[sectionForItem(item.status)].push(item)
        })
        return map
    }, [filteredItems])

    const inferredStatus = 'pending' as const

    const [addingItem, setAddingItem] = useState(false)

    const handleAddItem = async (e?: React.FormEvent) => {
        e?.preventDefault()
        if (!inputText.trim() || !id || addingItem) return

        const content = inputText.trim()
        setInputText('')
        setAddingItem(true)
        inputRef.current?.focus()

        try {
            await addListItem({
                list_id: id,
                content,
                status: inferredStatus
            })
        } finally {
            setAddingItem(false)
        }
    }

    const handleVoiceTranscript = async (text: string) => {
        if (!text.trim() || !id) return
        setIsVoiceMode(false)
        await addListItem({ list_id: id, content: text.trim(), status: inferredStatus })
    }

    const handleStatusChange = useCallback((itemId: string, status: 'active' | 'completed' | 'pending') => {
        updateListItemStatus(itemId, status as any)
    }, [updateListItemStatus])

    // Google Keep pattern: long-press to drag on touch (so the page still
    // scrolls when the user swipes). Mouse uses a small distance threshold so
    // a click on the card opens it but any real drag motion grabs it.
    const sensors = useSensors(
        useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
        useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    )

    const handleDragStart = useCallback((e: DragStartEvent) => {
        setActiveDragId(String(e.active.id))
        haptic.medium()
    }, [])

    const handleDragEnd = useCallback(async (e: DragEndEvent) => {
        setActiveDragId(null)
        if (!id) return
        const { active, over } = e
        if (!over) return
        const activeId = String(active.id)
        const overId = String(over.id)
        if (activeId === overId) return

        const activeItem = displayItems.find(i => i.id === activeId)
        if (!activeItem) return

        // Determine target section — either explicit droppable section id, or infer from target item.
        let targetSection: SectionStatus | null = null
        if (overId.startsWith('section-')) {
            const rest = overId.slice('section-'.length)
            const parsed = rest.replace(/-empty$/, '') as SectionStatus
            if (parsed === 'pending' || parsed === 'active' || parsed === 'completed') {
                targetSection = parsed
            }
        } else {
            const overItem = displayItems.find(i => i.id === overId)
            if (overItem) targetSection = sectionForItem(overItem.status)
        }
        if (!targetSection) return

        // If user reorders manually, switch sort view to manual so the change is visible.
        if (sortOption !== 'manual') setSortOption('manual')

        const sourceSection = sectionForItem(activeItem.status)

        // Cross-section drop → update status first (optimistic via store).
        // Fire the completion celebration when a drag promotes an item into Done,
        // matching the tap-the-status-pill flow.
        if (hasStatus && sourceSection !== targetSection) {
            const newStatus: ListItem['status'] = targetSection === 'completed' ? 'completed' : targetSection === 'active' ? 'active' : 'pending'
            await updateListItemStatus(activeId, newStatus)
            if (targetSection === 'completed') setCelebrationItem(activeItem)
        }

        // Build the new flat order by inserting active at the overId position within the target section.
        // Work against the currently displayed order (sort-applied).
        const sorted = sortItems(displayItems, sortOption)
        const sectionMap: Record<SectionStatus, ListItem[]> = { pending: [], active: [], completed: [], abandoned: [] }
        sorted.forEach(i => {
            const sec = i.id === activeId ? targetSection! : sectionForItem(i.status)
            if (i.id !== activeId) sectionMap[sec].push(i)
        })

        // Find insert index within target section
        const targetIds = sectionMap[targetSection].map(i => i.id)
        let insertAt = targetIds.length
        if (!overId.startsWith('section-')) {
            const idx = targetIds.indexOf(overId)
            if (idx >= 0) insertAt = idx
        }
        sectionMap[targetSection].splice(insertAt, 0, activeItem)

        const flatIds = [
            ...sectionMap.active,
            ...sectionMap.pending,
            ...sectionMap.completed,
        ].map(i => i.id)

        await reorderItems(id, flatIds)
    }, [id, displayItems, hasStatus, sortOption, reorderItems, updateListItemStatus])

    // Mark done -> show celebration
    const handleMarkDone = useCallback((item: ListItem) => {
        updateListItemStatus(item.id, 'completed')
        setCelebrationItem(item)
    }, [updateListItemStatus])

    // Rate an item
    const handleRate = useCallback(async (itemId: string, rating: number) => {
        const item = displayItems.find(i => i.id === itemId)
        if (!item) return
        await updateListItemMetadata(itemId, { ...item.metadata, user_rating: rating })
    }, [displayItems, updateListItemMetadata])

    // React to an item — stores in metadata.reaction.
    // Fire-and-forget so the tap feels instant; the store's optimistic
    // update has already applied synchronously by the time this returns.
    const handleReact = useCallback((itemId: string, reaction: ItemReaction | null) => {
        const item = displayItems.find(i => i.id === itemId)
        if (!item) return
        haptic.light()
        void updateListItemMetadata(itemId, { ...item.metadata, reaction: reaction ?? undefined })
    }, [displayItems, updateListItemMetadata])

    const handleSaveNote = useCallback((itemId: string, note: string) => {
        const item = displayItems.find(i => i.id === itemId)
        if (!item) return
        void updateListItemMetadata(itemId, { ...item.metadata, note: note || undefined })
    }, [displayItems, updateListItemMetadata])

    const selectedItem = useMemo(
        () => (selectedItemId ? displayItems.find(i => i.id === selectedItemId) ?? null : null),
        [displayItems, selectedItemId]
    )

    // Rate from celebration — keep modal open so step 2 ("Any thoughts?") can appear
    const handleCelebrationRate = useCallback(async (rating: number) => {
        if (!celebrationItem) return
        await handleRate(celebrationItem.id, rating)
        addToast({
            title: 'Rated!',
            description: `Marked "${celebrationItem.content}" ${rating}★`,
            variant: 'success'
        })
    }, [celebrationItem, handleRate, addToast])

    const sectionCounts = useMemo(() => ({
        pending: sections.pending.length,
        active: sections.active.length,
        completed: sections.completed.length,
        abandoned: sections.abandoned.length,
    }), [sections])

    if (!list) {
        if (!loading) {
            return (
                <div className="min-h-screen pt-24 px-4" style={{ background: 'var(--brand-bg)' }}>
                    <div className="max-w-md mx-auto text-center space-y-4">
                        <h1 className="text-xl font-bold" style={{ color: 'var(--brand-text-primary)' }}>Shelf not found</h1>
                        <p className="text-sm" style={{ color: 'var(--brand-text-secondary)' }}>
                            It may have been deleted or moved.
                        </p>
                        <button
                            type="button"
                            onClick={() => navigate('/lists')}
                            className="neon-button px-5 py-2.5 rounded-xl font-semibold text-sm"
                        >
                            Back to Lists
                        </button>
                    </div>
                </div>
            )
        }
        return (
            <div className="min-h-screen pt-24 px-4" style={{ background: 'var(--brand-bg)' }}>
                <div className="max-w-4xl mx-auto">
                    <div className="shimmer h-8 w-32 rounded-xl mb-8" />
                    <div className="shimmer h-12 w-64 rounded-lg mb-6" />
                    <div className="flex flex-wrap gap-3">
                        {[1, 2, 3, 4].map((i) => (
                            <div key={i} className="shimmer h-48 rounded-2xl" style={{ width: 'calc(50% - 6px)' }} />
                        ))}
                    </div>
                </div>
            </div>
        )
    }

    // Articles are Saved to read on the Taste page, not a list
    if (list.type === 'article') {
        return <Navigate to="/reading" replace />
    }

    return (
        <div className="flex flex-col">
            {/* Header */}
            <div className="px-4 sm:px-6 lg:px-8 pb-4">
                <header className="page-masthead">
                    <div className="page-masthead-text">
                        <h1 className="page-hero-sm mb-1 break-words">{list.title}</h1>
                        {list.description && (
                            <Suspense fallback={null}>
                                <MarkdownRenderer content={list.description} className="text-[var(--brand-text-secondary)] text-sm max-w-xl mb-2 leading-relaxed" />
                            </Suspense>
                        )}
                    </div>
                    <div className="page-masthead-actions">
                        {/* List settings */}
                        <button
                            onClick={() => setShowListSettings(true)}
                            aria-label="List settings"
                            className="masthead-action press-spring"
                        >
                            <Settings2 className="h-4 w-4" />
                        </button>
                    </div>
                </header>

                {/* Add Input */}
                <div className="mt-4 mb-5 max-w-2xl">
                        <AnimatePresence mode="wait">
                            {isVoiceMode ? (
                                <motion.div
                                    key="voice-mode"
                                    initial={{ opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: 10 }}
                                    className="rounded-2xl p-4"
                                    style={{
                                        background: 'var(--raised)',
                                        border: '1.5px solid var(--edge-bold)',
                                        boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.25)',
                                    }}
                                >
                                    <div className="flex items-center justify-between mb-3">
                                        <span className="text-sm font-semibold" style={{ color: 'var(--txt)' }}>Voice Quick-Add</span>
                                        <button onClick={() => setIsVoiceMode(false)} aria-label="Stop voice input" className="text-brand-text-muted hover:text-[var(--brand-text-primary)] transition-colors">
                                            <MicOff className="h-4 w-4" />
                                        </button>
                                    </div>
                                    <VoiceInput onTranscript={handleVoiceTranscript} autoSubmit={true} autoStart={true} />
                                </motion.div>
                            ) : (
                                <motion.div
                                    key="text-mode"
                                    initial={{ opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: 10 }}
                                    className="rounded-2xl p-1.5 flex items-center gap-2 transition-all"
                                    style={{ background: 'var(--soft-surface)', border: '1px solid var(--soft-border)' }}
                                >
                                    <form onSubmit={handleAddItem} className="flex-1 flex px-2 text-[var(--brand-text-primary)] items-center gap-2">
                                        {/* Sentence case, serif placeholder — the same
                                            input the rest of the app uses. This bar used
                                            to be monospace with caps-locked entry and a
                                            white-on-black ADD button, which is why the
                                            lists screens read like a different product. */}
                                        <Input
                                            ref={inputRef}
                                            value={inputText}
                                            onChange={e => setInputText(e.target.value)}
                                            placeholder={`Add to ${list.title.toLowerCase()}…`}
                                            className="border-0 bg-transparent focus-visible:ring-0 text-base text-[var(--brand-text-primary)] h-11"
                                            style={{ fontFamily: 'var(--brand-font-serif)' }}
                                        />
                                        <div className="flex items-center gap-1.5">
                                            <Button
                                                type="button"
                                                onClick={() => setIsVoiceMode(true)}
                                                aria-label="Add by voice"
                                                className="rounded-full bg-transparent hover:bg-white/5 text-brand-text-muted hover:text-brand-primary h-10 w-10 p-0 shrink-0 transition-all"
                                            >
                                                <Mic className="h-4 w-4" />
                                            </Button>
                                             <Button
                                                 type="submit"
                                                 disabled={addingItem || !inputText.trim()}
                                                 aria-label="Add to list"
                                                 className="rounded-full h-10 w-10 p-0 shrink-0 transition-all disabled:opacity-30"
                                                 style={{
                                                     background: '#11152a',
                                                     color: '#f7f3ea',
                                                 }}
                                             >
                                                 {addingItem ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" />}
                                             </Button>
                                        </div>
                                    </form>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
            </div>

            {/* Search, filter and sort: only once a shelf is long enough to need them */}
            {(displayItems.length >= TOOLBAR_FROM || searchQuery || statusFilter !== 'all') && (
                <div className="px-4 sm:px-6 lg:px-8 max-w-5xl mb-5">
                    <div className="flex items-center gap-2">
                        {/* Search */}
                        <div
                            className="flex-1 min-w-0 flex items-center gap-2 h-9 px-3 rounded-full"
                            style={{
                                background: 'var(--soft-surface)',
                                border: searchQuery ? '1.5px solid var(--txt)' : '1px solid var(--soft-border)',
                            }}
                        >
                            <Search className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--brand-text-muted)' }} />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                placeholder="Search…"
                                aria-label="Search this list"
                                className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-[var(--brand-text-primary)] focus:outline-none"
                                style={{ fontFamily: 'var(--brand-font-serif)' }}
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    aria-label="Clear search"
                                    className="h-6 w-6 flex items-center justify-center rounded-full hover:bg-white/10 transition-colors shrink-0"
                                    style={{ color: 'var(--brand-text-muted)' }}
                                >
                                    <X className="h-3 w-3" />
                                </button>
                            )}
                        </div>

                        {/* Status filter */}
                        {hasStatus && (
                            <div className="relative shrink-0">
                                <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); setShowSortMenu(false); setShowFilterMenu(v => !v) }}
                                    aria-label="Filter by status"
                                    className="h-9 flex items-center gap-1 px-3 rounded-full transition-all"
                                    style={{
                                        border: statusFilter !== 'all' ? '1.5px solid var(--txt)' : '1.5px solid var(--edge-bold)',
                                        color: 'var(--txt)',
                                        background: statusFilter !== 'all' ? 'var(--raised-2)' : 'var(--raised)',
                                    }}
                                >
                                    <span className="text-[11px] font-bold uppercase tracking-wider">
                                        {statusFilter === 'all' ? 'All' : statusLabels[statusFilter]}
                                    </span>
                                    <ChevronDown className="h-3 w-3" />
                                </button>
                                <AnimatePresence>
                                    {showFilterMenu && (
                                        <motion.div
                                            initial={{ opacity: 0, y: -8, scale: 0.95 }}
                                            animate={{ opacity: 1, y: 0, scale: 1 }}
                                            exit={{ opacity: 0, y: -8, scale: 0.95 }}
                                            transition={{ duration: 0.15 }}
                                            onClick={e => e.stopPropagation()}
                                            className="absolute right-0 top-full mt-2 z-20 rounded-2xl py-2 w-[160px] max-w-[calc(100vw-2rem)]"
                                            style={{
                                                backgroundColor: 'var(--raised)',
                                                border: '1.5px solid var(--edge-bold)',
                                                boxShadow: '4px 4px 0 rgba(17, 21, 42, 0.28)'
                                            }}
                                        >
                                            {(['all', 'active', 'pending', 'completed', 'abandoned'] as const).map(opt => (
                                                <button
                                                    key={opt}
                                                    type="button"
                                                    onClick={() => { setStatusFilter(opt); setShowFilterMenu(false) }}
                                                    className="w-full text-left px-4 py-2.5 text-sm transition-colors flex items-center justify-between min-h-[40px]"
                                                    style={{
                                                        color: statusFilter === opt ? 'var(--txt)' : 'var(--brand-text-secondary)',
                                                        background: statusFilter === opt ? 'var(--raised-2)' : 'transparent',
                                                    }}
                                                >
                                                    <span className="text-[11px] font-bold uppercase tracking-widest">
                                                        {opt === 'all' ? 'All' : statusLabels[opt]}
                                                    </span>
                                                    {statusFilter === opt && <Check className="h-3.5 w-3.5" />}
                                                </button>
                                            ))}
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        )}

                        {/* Sort picker */}
                        <div className="relative shrink-0">
                            <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); setShowFilterMenu(false); setShowSortMenu(v => !v) }}
                                aria-label="Sort"
                                className="h-9 flex items-center gap-1 px-3 rounded-full transition-all"
                                style={{
                                    border: sortOption !== 'manual' ? '1.5px solid var(--txt)' : '1.5px solid var(--edge-bold)',
                                    color: 'var(--txt)',
                                    background: sortOption !== 'manual' ? 'var(--raised-2)' : 'var(--raised)',
                                }}
                            >
                                <SortAsc className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline text-[11px] font-bold uppercase tracking-wider">
                                    {SORT_OPTIONS.find(o => o.value === sortOption)?.label ?? 'Sort'}
                                </span>
                                <ChevronDown className="h-3 w-3" />
                            </button>
                            <AnimatePresence>
                                {showSortMenu && (
                                    <motion.div
                                        initial={{ opacity: 0, y: -8, scale: 0.95 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        exit={{ opacity: 0, y: -8, scale: 0.95 }}
                                        transition={{ duration: 0.15 }}
                                        onClick={e => e.stopPropagation()}
                                        className="absolute right-0 top-full mt-2 z-20 rounded-2xl py-2 w-[160px] max-w-[calc(100vw-2rem)]"
                                        style={{
                                            backgroundColor: 'var(--raised)',
                                            border: '1.5px solid var(--edge-bold)',
                                            boxShadow: '4px 4px 0 rgba(17, 21, 42, 0.28)'
                                        }}
                                    >
                                        {SORT_OPTIONS.map(opt => (
                                            <button
                                                key={opt.value}
                                                type="button"
                                                onClick={() => { setSortOption(opt.value); setShowSortMenu(false) }}
                                                className="w-full text-left px-4 py-2.5 text-sm transition-colors flex items-center justify-between min-h-[40px]"
                                                style={{
                                                    color: sortOption === opt.value ? 'var(--txt)' : 'var(--brand-text-secondary)',
                                                    background: sortOption === opt.value ? 'var(--raised-2)' : 'transparent',
                                                }}
                                            >
                                                <span className="text-[11px] font-bold uppercase tracking-widest">{opt.label}</span>
                                                {sortOption === opt.value && <Check className="h-3.5 w-3.5" />}
                                            </button>
                                        ))}
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    </div>
                </div>
            )}

            {/* Items Grid — sections per status, with long-press reorder */}
            <div className="flex-1 px-4 sm:px-6 lg:px-8 max-w-5xl">
                {filteredItems.length === 0 && loading && !hasCachedItems ? (
                    <div className="flex flex-wrap gap-3">
                        {[1, 2, 3, 4].map((i) => (
                            <div key={i} className="shimmer h-48 rounded-2xl" style={{ width: 'calc(50% - 6px)' }} />
                        ))}
                    </div>
                ) : filteredItems.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-40 text-[var(--brand-text-muted)]">
                        <p className="text-brand-text-muted font-medium text-lg mb-1">
                            {searchQuery.trim() || statusFilter !== 'all' ? 'No matches.' : 'Add the first one.'}
                        </p>
                        {!searchQuery.trim() && statusFilter === 'all' && (
                            <p className="text-sm text-brand-text-muted opacity-80">{
                                list.type === 'film' ? 'A film you want to watch.' :
                                list.type === 'book' ? 'A book you\'re curious about.' :
                                list.type === 'place' ? 'Anywhere you want to go.' :
                                list.type === 'music' ? 'An album worth a listen.' :
                                list.type === 'game' ? 'A game on your radar.' :
                                list.type === 'quote' ? 'A line worth keeping.' :
                                'Use the input above.'
                            }</p>
                        )}
                    </div>
                ) : list.type === 'quote' ? (
                    <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragStart={handleDragStart}
                        onDragEnd={handleDragEnd}
                    >
                        <SortableContext items={filteredItems.map(i => i.id)} strategy={rectSortingStrategy}>
                            <div className="flex flex-col gap-8 max-w-3xl mx-auto">
                                {filteredItems.map((item) => (
                                    <SortableQuote
                                        key={item.id}
                                        item={item}
                                        isExpanded={expandedQuoteId === item.id}
                                        onItemClick={(itemId) => setExpandedQuoteId(expandedQuoteId === itemId ? null : itemId)}
                                        onDelete={handleDeleteItem}
                                    />
                                ))}
                            </div>
                        </SortableContext>
                        <DragOverlay dropAnimation={null}>
                            {activeDragId ? (() => {
                                const item = displayItems.find(i => i.id === activeDragId)
                                return item ? (
                                    <div className="rotate-1 scale-[1.03]" style={{ filter: 'drop-shadow(0 24px 32px rgba(0,0,0,0.55))' }}>
                                        <QuoteCard
                                            item={item}
                                            isExpanded={false}
                                            onItemClick={() => {}}
                                            onDelete={() => {}}
                                            onCopy={() => {}}
                                        />
                                    </div>
                                ) : null
                            })() : null}
                        </DragOverlay>
                    </DndContext>
                ) : !hasStatus ? (
                    <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragStart={handleDragStart}
                        onDragEnd={handleDragEnd}
                    >
                        <SortableContext items={filteredItems.map(i => i.id)} strategy={rectSortingStrategy}>
                            <MasonryListGrid
                                items={filteredItems}
                                listType={list.type}
                                onItemClick={(itemId) => setSelectedItemId(itemId)}
                                onStatusChange={handleStatusChange}
                                onMarkDone={handleMarkDone}
                                hasStatus={hasStatus}
                                coverOverrides={coverOverrides}
                            />
                        </SortableContext>
                        <DragOverlay dropAnimation={null}>
                            {activeDragId ? (() => {
                                const item = displayItems.find(i => i.id === activeDragId)
                                return item ? (
                                    <div className="rotate-1 scale-[1.03]" style={{ filter: 'drop-shadow(0 24px 32px rgba(0,0,0,0.55))' }}>
                                        <StandardItemCard
                                            item={item}
                                            listType={list.type}
                                            onItemClick={() => {}}
                                            onMarkDone={() => {}}
                                            hasStatus={hasStatus}
                                            coverOverride={coverOverrides[item.id]}
                                        />
                                    </div>
                                ) : null
                            })() : null}
                        </DragOverlay>
                    </DndContext>
                ) : (
                    <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragStart={handleDragStart}
                        onDragEnd={handleDragEnd}
                    >
                        <div className="flex flex-col gap-10">
                            {SECTION_ORDER.map(status => {
                                if (statusFilter !== 'all' && status !== statusFilter) return null
                                const sectionItems = sections[status]
                                if (sectionItems.length === 0 && status !== 'pending') return null
                                return (
                                    <SectionBlock
                                        key={status}
                                        status={status}
                                        label={statusLabels[status]}
                                        count={sectionCounts[status]}
                                        rgb={rgb}
                                    >
                                        <SortableContext items={sectionItems.map(i => i.id)} strategy={rectSortingStrategy}>
                                            {sectionItems.length > 0 ? (
                                                <MasonryListGrid
                                                    items={sectionItems}
                                                    listType={list.type}
                                                    onItemClick={(itemId) => setSelectedItemId(itemId)}
                                                    onStatusChange={handleStatusChange}
                                                    onMarkDone={handleMarkDone}
                                                    hasStatus={hasStatus}
                                                    coverOverrides={coverOverrides}
                                                />
                                            ) : (
                                                <EmptySectionDropzone status={status} label={statusLabels[status]} rgb={rgb} />
                                            )}
                                        </SortableContext>
                                    </SectionBlock>
                                )
                            })}
                        </div>
                        <DragOverlay dropAnimation={null}>
                            {activeDragId ? (() => {
                                const item = displayItems.find(i => i.id === activeDragId)
                                return item ? (
                                    <div className="rotate-1 scale-[1.03]" style={{ filter: 'drop-shadow(0 24px 32px rgba(0,0,0,0.55))' }}>
                                        <StandardItemCard
                                            item={item}
                                            listType={list.type}
                                            onItemClick={() => {}}
                                            onMarkDone={() => {}}
                                            hasStatus={hasStatus}
                                            coverOverride={coverOverrides[item.id]}
                                        />
                                    </div>
                                ) : null
                            })() : null}
                        </DragOverlay>
                    </DndContext>
                )}
            </div>

            <ItemDetailSheet
                item={selectedItem}
                listType={list.type}
                hasStatus={hasStatus}
                statusLabels={statusLabels}
                coverOverride={selectedItem ? coverOverrides[selectedItem.id] : undefined}
                onClose={() => setSelectedItemId(null)}
                onStatusChange={handleStatusChange}
                onMarkDone={handleMarkDone}
                onPutDown={(item) => {
                    setSelectedItemId(null)
                    setPutDownItem(item)
                }}
                onRate={handleRate}
                onReact={handleReact}
                onSaveNote={handleSaveNote}
                onDelete={handleDeleteItem}
            />

            {putDownItem && (
                <PutDownModal
                    open={!!putDownItem}
                    onOpenChange={(open) => { if (!open) setPutDownItem(null) }}
                    itemTitle={putDownItem.content}
                    listType={list.type}
                    initialLikelihood={putDownItem.metadata?.return_likelihood}
                    initialReason={putDownItem.metadata?.stopped_reason || ''}
                    initialNote={putDownItem.metadata?.stopped_note || ''}
                    onConfirm={async ({ return_likelihood, stopped_reason, stopped_note, nextStatus }) => {
                        await putDownListItem(putDownItem.id, {
                            status: nextStatus,
                            metadata: {
                                ...(putDownItem.metadata || {}),
                                return_likelihood,
                                ...(stopped_reason ? { stopped_reason } : {}),
                                ...(stopped_note ? { stopped_note } : {}),
                                stopped_at: new Date().toISOString(),
                            },
                        })
                    }}
                />
            )}

            {confirmDialog}

            {/* List Settings Panel */}
            <BottomSheet open={showListSettings} onOpenChange={setShowListSettings}>
                <BottomSheetContent>
                    <BottomSheetHeader>
                        <div className="flex items-center gap-3 mb-1">
                            <Settings2 className="h-5 w-5" style={{ color: `rgb(${rgb})` }} />
                            <BottomSheetTitle>List settings</BottomSheetTitle>
                        </div>
                    </BottomSheetHeader>
                    <div className="mt-6 space-y-6">
                        {/* Editable title and description */}
                        <div>
                            <p className="text-xs font-bold text-brand-text-muted uppercase tracking-widest mb-3">The list</p>
                            <div className="space-y-3">
                                <div>
                                    <label className="text-[11px] font-bold uppercase tracking-widest text-brand-text-muted mb-1 block">Title</label>
                                    <input
                                        type="text"
                                        defaultValue={list?.title || ''}
                                        key={`title-${list?.id}`}
                                        onBlur={(e) => {
                                            const val = e.target.value.trim()
                                            if (val && val !== list?.title && list) {
                                                updateList(list.id, { title: val })
                                            }
                                        }}
                                        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                                        className="w-full bg-[var(--glass-surface)] border border-[var(--glass-surface-hover)] rounded-lg px-3 py-2 text-sm text-[var(--brand-text-primary)] focus:outline-none focus:border-white/30 transition-colors uppercase tracking-tight font-bold"
                                    />
                                </div>
                                <div>
                                    <label className="text-[11px] font-bold uppercase tracking-widest text-brand-text-muted mb-1 block">Description</label>
                                    <Suspense fallback={<div style={{ minHeight: 64 }} />}>
                                        <RichTextEditor
                                            value={list?.description || ''}
                                            onBlurSave={(md) => {
                                                const val = md.trim()
                                                if (list && val !== (list.description ?? '')) {
                                                    updateList(list.id, { description: val || null })
                                                }
                                            }}
                                            placeholder="Add a description..."
                                            minHeight={64}
                                            scrollOnFocus
                                        />
                                    </Suspense>
                                </div>
                            </div>
                        </div>

                        {/* Status tracking toggle */}
                        <div>
                            <div className="flex items-center justify-between">
                                <div>
                                    <p className="text-sm font-bold text-[var(--brand-text-primary)] uppercase tracking-widest">Progress Tracking</p>
                                    <p className="text-xs text-brand-text-muted mt-0.5">
                                        {hasStatus ? 'Items have a status you can advance' : 'Just a list — no status on items'}
                                    </p>
                                </div>
                                <button
                                    onClick={() => {
                                        if (list) updateListSettings(list.id, { status_enabled: !hasStatus })
                                    }}
                                    aria-label={hasStatus ? 'Disable progress tracking' : 'Enable progress tracking'}
                                    className="transition-colors"
                                    style={{ color: hasStatus ? 'var(--txt)' : 'var(--brand-text-muted)' }}
                                >
                                    {hasStatus
                                        ? <ToggleRight className="h-8 w-8" />
                                        : <ToggleLeft className="h-8 w-8" />
                                    }
                                </button>
                            </div>
                        </div>

                        {/* Custom status labels — only shown when status is enabled */}
                        {hasStatus && (
                            <div>
                                <p className="text-xs font-bold text-brand-text-muted uppercase tracking-widest mb-3">Status Labels</p>
                                <div className="space-y-2">
                                    {(['pending', 'active', 'completed'] as const).map(key => (
                                        <div key={key} className="flex items-center gap-3">
                                            <span className="text-[11px] font-bold uppercase tracking-widest text-brand-text-muted w-20 flex-shrink-0">
                                                {key === 'pending' ? 'Backlog' : key === 'active' ? 'In Progress' : 'Done'}
                                            </span>
                                            <input
                                                type="text"
                                                defaultValue={statusLabels[key]}
                                                key={`${list?.id}-${key}`}
                                                onBlur={(e) => {
                                                    const val = e.target.value.trim()
                                                    if (val && val !== statusLabels[key] && list) {
                                                        updateListSettings(list.id, {
                                                            status_labels: {
                                                                ...list.settings?.status_labels,
                                                                [key]: val
                                                            }
                                                        })
                                                    }
                                                }}
                                                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                                                className="flex-1 bg-[var(--glass-surface)] border border-[var(--glass-surface-hover)] rounded-lg px-3 py-2 text-sm text-[var(--brand-text-primary)] focus:outline-none focus:border-white/30 transition-colors"
                                            />
                                        </div>
                                    ))}
                                </div>
                                <p className="text-[11px] text-brand-text-muted mt-3 opacity-80">Tap a label to edit. Press Enter or tap away to save.</p>
                            </div>
                        )}

                        {/* Delete shelf */}
                        <div className="pt-4 border-t border-[var(--glass-surface-hover)]">
                            <button
                                type="button"
                                onClick={async () => {
                                    if (!list) return
                                    const ok = await confirm({
                                        title: `Delete ${list.title}?`,
                                        description: 'The shelf and everything on it will be removed.',
                                        confirmText: 'Delete',
                                        cancelText: 'Keep it',
                                        variant: 'destructive',
                                    })
                                    if (ok) {
                                        setShowListSettings(false)
                                        await deleteList(list.id)
                                        navigate('/lists')
                                    }
                                }}
                                className="w-full min-h-[44px] rounded-xl px-4 py-2.5 flex items-center justify-center gap-2 text-sm font-bold text-red-400 hover:bg-red-500/10 transition-colors"
                                style={{ border: '1.5px solid rgba(248, 113, 113, 0.35)' }}
                            >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                                Delete shelf
                            </button>
                        </div>
                    </div>
                </BottomSheetContent>
            </BottomSheet>

            {/* Completion celebration */}
            <AnimatePresence>
                {celebrationItem && (
                    <CompletionCelebration
                        item={celebrationItem}
                        listType={list?.type || 'generic'}
                        onRate={handleCelebrationRate}
                        onSaveNote={(note) => handleSaveNote(celebrationItem.id, note)}
                        onClose={() => setCelebrationItem(null)}
                    />
                )}
            </AnimatePresence>

            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                {/* Hidden when the strip has nothing to say, so the page ends on the list */}
                <div className="mt-10 pt-8 border-t border-[var(--glass-surface)] empty:hidden">
                    <ItemInsightStrip title={list.title} itemId={list.id} itemType="list" />
                </div>
            </div>
        </div>
    )
}
