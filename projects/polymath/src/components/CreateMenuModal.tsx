import { useEffect, useId, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Mic, Lightbulb, Rocket, Link, ListPlus, X } from 'lucide-react'

interface CreateMenuModalProps {
    isOpen: boolean
    onClose: () => void
    onAction: (action: 'voice' | 'thought' | 'project' | 'article' | 'list') => void
    /** On a project's page: what Say it and Write it will be kept on. */
    projectTitle?: string | null
}

// Each action is its own hard pastel block with ink text (see the
// "Add to" sheet mockup): colour tells them apart at a glance.
// The description has to earn its line. "Thought — write down a thought"
// is the label said twice; these say what the thing is FOR.
// Voice is first: an unrecorded note is one the app never sees, so saying
// it is one tap from here, not a gesture you have to know about.
const creationActions = [
    { id: 'voice',   label: 'Say it',    description: 'Starts recording now', icon: Mic, tint: 'var(--peach)' },
    { id: 'thought', label: 'Write it',  description: 'Something you noticed', icon: Lightbulb, tint: 'var(--butter)' },
    { id: 'project', label: 'Project',   description: 'Something you want to make', icon: Rocket, tint: 'var(--mint)' },
    { id: 'list',    label: 'List item', description: 'A book, a film, a place', icon: ListPlus, tint: 'var(--lilac)' },
    { id: 'article', label: 'Article',   description: 'A link to read later', icon: Link, tint: 'var(--sky)' },
] as const

export function CreateMenuModal({ isOpen, onClose, onAction, projectTitle }: CreateMenuModalProps) {
    const headingId = useId()
    const sheetRef = useRef<HTMLDivElement>(null)
    const closeButtonRef = useRef<HTMLButtonElement>(null)
    const onCloseRef = useRef(onClose)
    onCloseRef.current = onClose

    useEffect(() => {
        if (!isOpen) return
        const previousFocus = document.activeElement as HTMLElement | null
        const focusTimer = window.requestAnimationFrame(() => {
            closeButtonRef.current?.focus()
        })

        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.stopPropagation()
                onCloseRef.current()
                return
            }
            if (e.key === 'Tab' && sheetRef.current) {
                const focusable = Array.from(
                    sheetRef.current.querySelectorAll<HTMLElement>(
                        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
                    ),
                ).filter((el) => el.offsetParent !== null)
                if (focusable.length === 0) return
                const first = focusable[0]
                const last = focusable[focusable.length - 1]
                if (e.shiftKey && document.activeElement === first) {
                    e.preventDefault()
                    last.focus()
                } else if (!e.shiftKey && document.activeElement === last) {
                    e.preventDefault()
                    first.focus()
                }
            }
        }

        window.addEventListener('keydown', onKeyDown)
        return () => {
            window.cancelAnimationFrame(focusTimer)
            window.removeEventListener('keydown', onKeyDown)
            previousFocus?.focus?.()
        }
    }, [isOpen])

    return (
        <AnimatePresence>
            {isOpen && (
                <div
                    className="fixed inset-0 z-[25000] flex items-end"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby={headingId}
                >
                    {/* Backdrop */}
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="absolute inset-0 modal-backdrop"
                        onClick={onClose}
                        aria-hidden="true"
                    />

                    {/* Bottom Sheet */}
                    <motion.div
                        ref={sheetRef}
                        initial={{ y: '100%' }}
                        animate={{ y: 0 }}
                        exit={{ y: '100%' }}
                        transition={{ type: 'spring', damping: 36, stiffness: 520, mass: 0.45 }}
                        className="sheet-surface relative w-full z-10 overflow-hidden"
                        style={{ paddingBottom: 'env(safe-area-inset-bottom, 20px)' }}
                    >
                        {/* Drag handle */}
                        <div className="flex justify-center pt-3 pb-1" aria-hidden="true">
                            <div className="w-10 h-1 rounded-full bg-[var(--raised-2)]" />
                        </div>

                        {/* Header */}
                        <div className="flex items-center justify-between gap-3 px-5 pt-3 pb-4">
                            <div className="min-w-0 flex-1">
                                <h2 id={headingId} className="page-hero-sm text-2xl leading-tight">What are you adding?</h2>
                                <p className="text-[13px] mt-1" style={{ color: 'var(--brand-text-muted)' }}>
                                    {projectTitle ? `Say it and write it are kept on ${projectTitle}` : 'Pick one.'}
                                </p>
                            </div>
                            <button
                                ref={closeButtonRef}
                                type="button"
                                onClick={onClose}
                                aria-label="Close"
                                className="h-11 w-11 rounded-full flex items-center justify-center flex-shrink-0"
                                style={{ background: 'var(--raised-2)', color: 'var(--txt)' }}
                            >
                                <X className="h-5 w-5" aria-hidden="true" />
                            </button>
                        </div>

                        {/* Pastel blocks, two across; the last one spans when the count is odd. */}
                        <div className="grid grid-cols-2 gap-3 px-5 pb-4">
                            {creationActions.map((action, i) => {
                                const Icon = action.icon
                                const lastOdd = i === creationActions.length - 1 && creationActions.length % 2 === 1
                                return (
                                    <motion.button
                                        key={action.id}
                                        type="button"
                                        initial={{ opacity: 0, y: 6 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: i * 0.02, duration: 0.16, ease: 'easeOut' }}
                                        onClick={() => {
                                            onClose()
                                            onAction(action.id)
                                        }}
                                        className={`on-pastel flex flex-col justify-between gap-5 p-4 rounded-2xl text-left active:scale-[0.99] transition-transform min-h-[116px] ${lastOdd ? 'col-span-2' : ''}`}
                                        style={{ background: action.tint, color: 'var(--ink)' }}
                                    >
                                        <Icon className="h-6 w-6" strokeWidth={2.25} aria-hidden="true" />
                                        <div className="min-w-0">
                                            <p className="text-[17px] leading-tight font-bold">{action.label}</p>
                                            <p className="text-[13px] mt-0.5 leading-snug" style={{ color: '#343a63' }}>
                                                {projectTitle && (action.id === 'voice' || action.id === 'thought') ? `Kept on ${projectTitle}` : action.description}
                                            </p>
                                        </div>
                                    </motion.button>
                                )
                            })}
                        </div>

                        <p className="text-[13px] text-center pb-4" style={{ color: 'var(--brand-text-muted)' }}>
                            Hold the mic button to start recording straight away.
                        </p>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    )
}
