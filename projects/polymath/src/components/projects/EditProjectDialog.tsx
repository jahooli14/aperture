/**
 * Edit Project Dialog
 * Bottom sheet for editing existing project details  single step
 */

import { useState, useEffect } from 'react'
import { Button } from '../ui/button'
import { handleInputFocus } from '../../utils/keyboard'
import {
    BottomSheet,
    BottomSheetContent,
    BottomSheetDescription,
    BottomSheetFooter,
    BottomSheetHeader,
    BottomSheetTitle,
} from '../ui/bottom-sheet'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import { useToast } from '../ui/toast'
import { useProjectStore } from '../../stores/useProjectStore'
import type { Project } from '../../types'
import { PROJECT_TYPES } from '../../lib/projectTheme'
import { SHAPES, projectShape, shapeMetadata, type ProjectShape } from '../../lib/projectShape'
import { RHYTHMS, projectRhythm, type ProjectRhythm } from '../../lib/projectRhythm'

export interface EditProjectDialogProps {
    project: Project
    isOpen: boolean
    onOpenChange: (open: boolean) => void
}

export function EditProjectDialog({ project, isOpen, onOpenChange }: EditProjectDialogProps) {
    const [loading, setLoading] = useState(false)
    const { updateProject } = useProjectStore()
    const { addToast } = useToast()

    const [formData, setFormData] = useState<{
        title: string
        description: string
        end_goal: string
        target_date: string
        type: string
        shape: ProjectShape
        rhythm: ProjectRhythm
    }>({
        title: project.title,
        description: project.description || '',
        end_goal: project.metadata?.end_goal || '',
        target_date: project.metadata?.target_date || '',
        type: project.type || 'Creative',
        shape: projectShape(project),
        rhythm: projectRhythm(project),
    })

    // Sync with project prop if it changes
    useEffect(() => {
        setFormData({
            title: project.title,
            description: project.description || '',
            end_goal: project.metadata?.end_goal || '',
            target_date: project.metadata?.target_date || '',
            type: project.type || 'Creative',
            shape: projectShape(project),
            rhythm: projectRhythm(project),
        })
    }, [project])

    const isFormValid = formData.title.trim().length > 0

    const handleSubmit = async () => {
        if (!isFormValid) return
        setLoading(true)

        try {
            // Only re-stamp provenance if the finish line text actually
            // changed here — otherwise saving an unrelated field (title,
            // description) would silently clear a "· via guide" tag that's
            // still accurate.
            const goalChanged = formData.end_goal.trim() !== (project.metadata?.end_goal || '').trim()

            await updateProject(project.id, {
                title: formData.title.trim(),
                description: formData.description,
                type: formData.type,
                metadata: {
                    ...project.metadata,
                    ...shapeMetadata(formData.shape),
                    rhythm: formData.rhythm,
                    end_goal: formData.end_goal || undefined,
                    ...(goalChanged ? { end_goal_source: 'manual' as const } : {}),
                    target_date: formData.target_date || undefined,
                },
            })

            addToast({
                title: 'Project updated!',
                description: `Changes to "${formData.title}" have been saved.`,
                variant: 'success',
            })

            onOpenChange(false)
        } catch (error) {
            addToast({
                title: 'Failed to update project',
                description: error instanceof Error ? error.message : 'Try again in a moment.',
                variant: 'destructive',
            })
        } finally {
            setLoading(false)
        }
    }

    return (
        <BottomSheet open={isOpen} onOpenChange={onOpenChange}>
            <BottomSheetContent>
                <BottomSheetHeader>
                    <BottomSheetTitle>Edit project</BottomSheetTitle>
                    <BottomSheetDescription>
                        Update your project details.
                    </BottomSheetDescription>
                </BottomSheetHeader>

                <div className="mt-6 space-y-5">
                    {/* Title */}
                    <div className="space-y-2">
                        <Label htmlFor="title" className="text-xs font-medium tracking-wide text-[var(--brand-text-secondary)]">project name</Label>
                        <Input
                            id="title"
                            value={formData.title}
                            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                            onFocus={handleInputFocus}
                            className="text-lg h-12 font-semibold bg-[var(--raised)] border-[var(--edge-bold)] text-[var(--txt)] focus:border-[var(--peach)] focus:ring-0 transition-all"
                            autoComplete="off"
                        />
                    </div>

                    {/* Shape */}
                    <div className="space-y-2">
                        <Label className="text-xs font-medium tracking-wide text-[var(--brand-text-secondary)]">shape</Label>
                        <div className="flex flex-wrap gap-2">
                            {SHAPES.map((s) => (
                                <button
                                    key={s.id}
                                    type="button"
                                    onClick={() => setFormData({ ...formData, shape: s.id })}
                                    title={s.hint}
                                    aria-pressed={formData.shape === s.id}
                                    className={`px-3.5 py-2 rounded-xl text-sm font-medium border transition-all ${formData.shape === s.id
                                        ? 'border-[var(--peach)] text-[var(--ink)]'
                                        : 'border-[var(--glass-surface-hover)] text-[var(--brand-text-secondary)] hover:border-[var(--edge-bold)]'
                                        }`}
                                    style={formData.shape === s.id ? { background: 'var(--peach)' } : { background: 'var(--glass-surface)' }}
                                >
                                    {s.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Pace / Rhythm */}
                    <div className="space-y-2">
                        <Label className="text-xs font-medium tracking-wide text-[var(--brand-text-secondary)]">pace</Label>
                        <div className="flex flex-wrap gap-2">
                            {RHYTHMS.map((r) => (
                                <button
                                    key={r.id}
                                    type="button"
                                    onClick={() => setFormData({ ...formData, rhythm: r.id })}
                                    title={r.hint}
                                    aria-pressed={formData.rhythm === r.id}
                                    className={`px-3.5 py-2 rounded-xl text-sm font-medium border transition-all ${formData.rhythm === r.id
                                        ? 'border-[var(--peach)] text-[var(--ink)]'
                                        : 'border-[var(--glass-surface-hover)] text-[var(--brand-text-secondary)] hover:border-[var(--edge-bold)]'
                                        }`}
                                    style={formData.rhythm === r.id ? { background: 'var(--peach)' } : { background: 'var(--glass-surface)' }}
                                >
                                    {r.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Category */}
                    <div className="space-y-2">
                        <Label className="text-xs font-medium tracking-wide text-[var(--brand-text-secondary)]">category</Label>
                        <div className="flex flex-wrap gap-2">
                            {PROJECT_TYPES.map((cat) => (
                                <button
                                    key={cat}
                                    type="button"
                                    onClick={() => setFormData({ ...formData, type: cat })}
                                    className={`px-3.5 py-2 rounded-xl text-sm font-medium border transition-all ${formData.type === cat
                                        ? 'border-[var(--peach)] text-[var(--ink)]'
                                        : 'border-[var(--glass-surface-hover)] text-[var(--brand-text-secondary)] hover:border-[var(--edge-bold)]'
                                        }`}
                                    style={formData.type === cat ? { background: 'var(--peach)' } : { background: 'var(--glass-surface)' }}
                                >
                                    {cat}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Description */}
                    <div className="space-y-2">
                        <Label htmlFor="description" className="text-xs font-medium tracking-wide text-[var(--brand-text-secondary)]">
                            description
                        </Label>
                        <Input
                            id="description"
                            value={formData.description}
                            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                            onFocus={handleInputFocus}
                            className="h-12 bg-[var(--raised)] border-[var(--edge-bold)] text-[var(--txt)] focus:border-[var(--peach)]"
                            autoComplete="off"
                        />
                    </div>

                    {/* Definition of Done */}
                    <div className="space-y-2 pb-4">
                        <Label htmlFor="end_goal" className="text-xs font-medium tracking-wide text-[var(--brand-text-secondary)]">
                            what finished looks like
                        </Label>
                        <Input
                            id="end_goal"
                            placeholder="What does 'complete' look like?"
                            value={formData.end_goal}
                            onChange={(e) => setFormData({ ...formData, end_goal: e.target.value })}
                            onFocus={handleInputFocus}
                            className="h-12 bg-[var(--raised)] border-[var(--edge-bold)] text-[var(--txt)] focus:border-[var(--peach)] placeholder:text-[var(--brand-text-muted)]"
                            autoComplete="off"
                        />
                    </div>

                    {/* Target date — optional, only offered once there's a real
                        finish line to aim it at. Never required, never asked for
                        on its own; a deadline with nothing it's a deadline FOR
                        is just a nag. Clearing it back to blank is always fine. */}
                    {formData.end_goal.trim() && (
                        <div className="space-y-2 pb-4">
                            <Label htmlFor="target_date" className="text-xs font-medium tracking-wide text-[var(--brand-text-secondary)]">
                                target date (optional)
                            </Label>
                            <Input
                                id="target_date"
                                type="date"
                                value={formData.target_date}
                                onChange={(e) => setFormData({ ...formData, target_date: e.target.value })}
                                onFocus={handleInputFocus}
                                className="h-12 bg-[var(--raised)] border-[var(--edge-bold)] text-[var(--txt)] focus:border-[var(--peach)]"
                            />
                        </div>
                    )}

                    <BottomSheetFooter>
                        <Button
                            type="button"
                            onClick={handleSubmit}
                            disabled={loading || !isFormValid}
                            variant="tinted"
                            className="w-full touch-manipulation"
                        >
                            {loading ? 'Saving…' : 'Save changes'}
                        </Button>
                    </BottomSheetFooter>
                </div>
            </BottomSheetContent>
        </BottomSheet>
    )
}
