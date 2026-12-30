import React, { useState, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Check, ChevronRight, ListPlus, Search, X } from 'lucide-react'
import { useListStore } from '../../stores/useListStore'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import { motion } from 'framer-motion'
import { useToast } from '../ui/toast'
import { ListIcon } from '../../lib/listTheme'
import {
    BottomSheet,
    BottomSheetContent,
    BottomSheetDescription,
    BottomSheetHeader,
    BottomSheetTitle,
    BottomSheetFooter,
} from '../ui/bottom-sheet'

interface AddItemToListDialogProps {
    isOpen: boolean
    onOpenChange: (open: boolean) => void
}

export function AddItemToListDialog({ isOpen, onOpenChange }: AddItemToListDialogProps) {
    const location = useLocation()
    const navigate = useNavigate()
    const { lists, fetchLists, addListItem } = useListStore()
    const { addToast, updateToast } = useToast()
    const [selectedListId, setSelectedListId] = useState<string | null>(null)
    const [content, setContent] = useState('')
    const [searchQuery, setSearchQuery] = useState('')
    const [isSubmitting, setIsSubmitting] = useState(false)

    // If the user is already viewing a shelf (/lists/:id), pre-select it so
    // tapping + -> Like jumps straight to typing the item.
    const routeListId = location.pathname.match(/^\/lists\/([^/]+)$/)?.[1] ?? null

    useEffect(() => {
        if (!isOpen) return
        const currentLists = useListStore.getState().lists
        const matchingRouteList = routeListId && currentLists.some(l => l.id === routeListId) ? routeListId : null
        setSelectedListId(matchingRouteList)
        setContent('')
        setSearchQuery('')
        // The persisted lists are already on screen, so the refresh waits
        // until the sheet has stopped moving instead of re-rendering under it.
        // Only a first-ever open has nothing to show and fetches at once.
        if (currentLists.length === 0) {
            void fetchLists()
            return
        }
        const t = setTimeout(() => { void fetchLists() }, 500)
        return () => clearTimeout(t)
    }, [isOpen, fetchLists, routeListId])

    const filteredLists = lists.filter(l =>
        l.title.toLowerCase().includes(searchQuery.toLowerCase())
    )

    const selectedList = lists.find(l => l.id === selectedListId)

    const handleSubmit = (e?: React.FormEvent) => {
        e?.preventDefault()
        if (!selectedListId || !content.trim() || isSubmitting) return

        const targetId = selectedListId
        const targetTitle = selectedList?.title ?? 'shelf'
        const trimmed = content.trim()
        const alreadyOnTarget = routeListId === targetId

        // Optimistic add is applied synchronously by the store; surface a live
        // saving spinner that morphs into Added/Failed when the server responds.
        setIsSubmitting(true)
        const savingToastId = addToast({
            title: `Adding to ${targetTitle}…`,
            loading: true,
        })
        void addListItem({
            list_id: targetId,
            content: trimmed,
            status: 'pending'
        })
            .then(() => {
                updateToast(savingToastId, {
                    title: `Added to ${targetTitle}`,
                    variant: 'success',
                    action: alreadyOnTarget ? undefined : { label: 'Open', onClick: () => navigate(`/lists/${targetId}`) },
                })
            })
            .catch(() => {
                updateToast(savingToastId, {
                    title: `Couldn't add to ${targetTitle}`,
                    description: 'Try again in a moment.',
                    variant: 'destructive',
                })
            })
            .finally(() => setIsSubmitting(false))

        setContent('')
        setSelectedListId(null)
        onOpenChange(false)
    }

    return (
        <BottomSheet open={isOpen} onOpenChange={onOpenChange}>
            <BottomSheetContent>
                <BottomSheetHeader>
                    <div className="flex items-center gap-3 mb-2">
                        <ListPlus className="h-6 w-6" style={{ color: "var(--brand-primary)" }} />
                        <BottomSheetTitle>Add to Shelf</BottomSheetTitle>
                    </div>
                    <BottomSheetDescription>
                        {selectedListId ? `Adding to ${selectedList?.title}` : 'Choose a shelf'}
                    </BottomSheetDescription>
                </BottomSheetHeader>

                <div className="space-y-4 mt-6">
                    {!selectedListId ? (
                        <div className="space-y-4">
                            {lists.length > 4 && (
                                <div className="relative">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4" style={{ color: "var(--brand-primary)" }} />
                                    <Input
                                        placeholder="Search your shelves…"
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        className="pl-10 bg-[var(--raised)] border-[var(--edge-bold)] text-[var(--txt)] focus:border-[var(--peach)] placeholder:text-[var(--brand-text-muted)]"
                                        data-autofocus
                                    />
                                </div>
                            )}

                            <div className="grid grid-cols-1 gap-2 max-h-[300px] overflow-y-auto pr-1">
                                {filteredLists.length > 0 ? (
                                    filteredLists.map((list, idx) => (
                                        <button
                                            key={list.id}
                                            type="button"
                                            onClick={() => setSelectedListId(list.id)}
                                            className="on-pastel flex items-center justify-between p-3.5 rounded-2xl transition-all group active:scale-[0.99]"
                                            style={{ backgroundColor: ['var(--peach)', 'var(--butter)', 'var(--mint)', 'var(--lilac)', 'var(--sky)'][idx % 5] }}
                                        >
                                            <div className="flex items-center gap-3">
                                                <div
                                                    className="h-9 w-9 rounded-xl flex items-center justify-center"
                                                    style={{ backgroundColor: 'rgba(17,21,42,0.12)', color: 'var(--ink)' }}
                                                >
                                                    {list.icon
                                                        ? <span className="text-lg">{list.icon}</span>
                                                        : <ListIcon type={list.type} className="h-5 w-5" />}
                                                </div>
                                                <div className="text-left">
                                                    <p className="text-[15px] font-bold" style={{ color: "var(--ink)" }}>{list.title}</p>
                                                    <p className="text-xs" style={{ color: "#343a63" }}>{list.item_count || 0} items</p>
                                                </div>
                                            </div>
                                            <ChevronRight className="h-4 w-4" style={{ color: "var(--ink)" }} />
                                        </button>
                                    ))
                                ) : lists.length > 0 ? (
                                    <div className="text-center py-8 space-y-2">
                                        <p className="text-sm" style={{ color: "var(--brand-text-secondary)" }}>No shelves match “{searchQuery.trim()}”.</p>
                                        <button
                                            type="button"
                                            onClick={() => setSearchQuery('')}
                                            className="text-xs font-semibold underline underline-offset-2 min-h-[36px] px-2"
                                            style={{ color: "var(--txt)" }}
                                        >
                                            Clear search
                                        </button>
                                    </div>
                                ) : (
                                    <div className="text-center py-8">
                                        <p className="text-sm" style={{ color: "var(--brand-text-secondary)" }}>You don&apos;t have a shelf yet. Make one on the Likes page first.</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    ) : (
                        <motion.div
                            initial={{ opacity: 0, x: 10 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ type: 'spring', damping: 25, stiffness: 400 }}
                            className="space-y-4"
                        >
                            <div
                                className="flex items-center gap-3 p-3 rounded-xl border"
                                style={{
                                    backgroundColor: 'var(--raised-2)',
                                    borderColor: 'var(--edge-bold)',
                                }}
                            >
                                <div
                                    className="h-10 w-10 rounded-lg flex items-center justify-center border"
                                    style={{
                                        backgroundColor: 'var(--raised-2)',
                                        borderColor: 'var(--edge-bold)',
                                    }}
                                >
                                    {selectedList?.icon ? (
                                        <span className="text-xl">{selectedList.icon}</span>
                                    ) : selectedList ? (
                                        <ListIcon type={selectedList.type} className="h-5 w-5" />
                                    ) : null}
                                </div>
                                <div className="flex-1">
                                    <p className="text-xs font-bold uppercase tracking-widest" style={{ color: "var(--brand-text-muted)" }}>Shelf</p>
                                    <p className="text-lg font-bold" style={{ color: "var(--brand-text-primary)" }}>{selectedList?.title}</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setSelectedListId(null)}
                                    aria-label="Choose a different shelf"
                                    className="min-w-[40px] min-h-[40px] flex items-center justify-center transition-colors hover:bg-[var(--raised-2)] rounded-lg"
                                    style={{ color: "var(--brand-primary)" }}
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            </div>

                            <form onSubmit={handleSubmit} className="space-y-4">
                                <div className="space-y-2">
                                    <Label className="font-bold text-xs uppercase tracking-widest text-[var(--brand-text-muted)]">What are we adding?</Label>
                                    <Input
                                        autoFocus
                                        placeholder="Enter item name..."
                                        value={content}
                                        onChange={(e) => setContent(e.target.value)}
                                        className="bg-[var(--raised)] border-[var(--edge-bold)] text-[var(--txt)] focus:border-[var(--peach)] placeholder:text-[var(--brand-text-muted)] py-6 text-lg"
                                    />
                                </div>

                                <BottomSheetFooter>
                                    <Button
                                        type="submit"
                                        disabled={isSubmitting || !content.trim()}
                                        className="on-pastel w-full h-12 font-bold flex items-center justify-center gap-2 touch-manipulation rounded-xl"
                                        style={{
                                          background: 'var(--peach)',
                                          border: '1.5px solid var(--ink)',
                                          color: 'var(--ink)',
                                        }}
                                    >
                                        {isSubmitting ? 'Adding...' : (
                                            <>
                                                <Check className="h-5 w-5" />
                                                Add to {selectedList?.title ?? 'Shelf'}
                                            </>
                                        )}
                                    </Button>
                                </BottomSheetFooter>
                            </form>
                        </motion.div>
                    )}
                </div>
            </BottomSheetContent>
        </BottomSheet>
    )
}
