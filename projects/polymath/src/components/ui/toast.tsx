import * as React from "react"
import { Loader2, X } from "lucide-react"
import { cn } from "../../lib/utils"

export interface Toast {
  id: string
  title?: string
  description?: string
  variant?: "default" | "destructive" | "success"
  /** Renders a live spinner and keeps the toast visible until updated or dismissed. */
  loading?: boolean
  duration?: number
  action?: {
    label: string
    onClick: () => void
  }
}

interface ToastContextValue {
  toasts: Toast[]
  addToast: (toast: Omit<Toast, "id">) => string
  updateToast: (id: string, toast: Omit<Toast, "id">) => void
  removeToast: (id: string) => void
}

const ToastContext = React.createContext<ToastContextValue | undefined>(undefined)

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<Toast[]>([])
  const [removingIds, setRemovingIds] = React.useState<Set<string>>(new Set())
  const timersRef = React.useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const fadeTimersRef = React.useRef<Set<ReturnType<typeof setTimeout>>>(new Set())

  React.useEffect(() => () => {
    timersRef.current.forEach(t => clearTimeout(t))
    timersRef.current.clear()
    fadeTimersRef.current.forEach(t => clearTimeout(t))
    fadeTimersRef.current.clear()
  }, [])

  const removeToast = React.useCallback((id: string) => {
    const existing = timersRef.current.get(id)
    if (existing) {
      clearTimeout(existing)
      timersRef.current.delete(id)
    }
    // Mark as removing to trigger fade-out animation
    setRemovingIds((prev) => new Set(prev).add(id))

    // Actually remove after animation completes (500ms)
    const t = setTimeout(() => {
      fadeTimersRef.current.delete(t)
      setToasts((prev) => prev.filter((toast) => toast.id !== id))
      setRemovingIds((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    }, 500)
    fadeTimersRef.current.add(t)
  }, [])

  const scheduleAutoRemove = React.useCallback((id: string, toast: Omit<Toast, "id">) => {
    const existing = timersRef.current.get(id)
    if (existing) {
      clearTimeout(existing)
      timersRef.current.delete(id)
    }
    if (toast.loading && toast.duration === undefined) return
    const defaultDuration = toast.action ? 6000 : (toast.variant === 'success' && toast.description ? 4000 : 3000)
    const duration = toast.duration ?? defaultDuration
    if (duration > 0) {
      const t = setTimeout(() => {
        timersRef.current.delete(id)
        removeToast(id)
      }, duration)
      timersRef.current.set(id, t)
    }
  }, [removeToast])

  const addToast = React.useCallback((toast: Omit<Toast, 'id'>): string => {
    const id = Math.random().toString(36).substring(2, 9)
    setToasts((prev) => [...prev, { ...toast, id }])
    scheduleAutoRemove(id, toast)
    return id
  }, [scheduleAutoRemove])

  const updateToast = React.useCallback((id: string, toast: Omit<Toast, 'id'>) => {
    setRemovingIds((prev) => {
      if (!prev.has(id)) return prev
      const next = new Set(prev)
      next.delete(id)
      return next
    })
    setToasts((prev) => {
      const exists = prev.some((t) => t.id === id)
      return exists
        ? prev.map((t) => (t.id === id ? { ...toast, id } : t))
        : [...prev, { ...toast, id }]
    })
    scheduleAutoRemove(id, toast)
  }, [scheduleAutoRemove])

  // Dev only: lets scripts/screenshots/shoot.cjs show a toast without a real action.
  React.useEffect(() => {
    if (!import.meta.env.DEV) return
    ;(window as Window & { __shotToast?: typeof addToast }).__shotToast = addToast
  }, [addToast])

  return (
    <ToastContext.Provider value={{ toasts, addToast, updateToast, removeToast }}>
      {children}
      <ToastContainer toasts={toasts} removingIds={removingIds} removeToast={removeToast} />
    </ToastContext.Provider>
  )
}

export function useToast() {
  const context = React.useContext(ToastContext)
  if (!context) {
    throw new Error("useToast must be used within ToastProvider")
  }
  return context
}

function ToastContainer({ toasts, removingIds, removeToast }: { toasts: Toast[]; removingIds: Set<string>; removeToast: (id: string) => void }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-4 left-4 sm:left-auto z-[30000] flex flex-col-reverse items-center sm:items-end gap-2 pointer-events-none"
      style={{ bottom: 'var(--nav-clearance, 7rem)' }}
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} isRemoving={removingIds.has(toast.id)} onClose={() => removeToast(toast.id)} />
      ))}
    </div>
  )
}

function ToastItem({ toast, isRemoving, onClose }: { toast: Toast; isRemoving: boolean; onClose: () => void }) {
  const [isVisible, setIsVisible] = React.useState(false)

  React.useEffect(() => {
    // Trigger fade in animation
    requestAnimationFrame(() => {
      setIsVisible(true)
    })
  }, [])

  // Hard pastel blocks with ink text: rose for trouble, mint for done, butter for live saving, sky otherwise.
  const tint = toast.variant === "destructive"
    ? 'var(--rose)'
    : toast.variant === "success"
      ? 'var(--mint)'
      : toast.loading
        ? 'var(--butter)'
        : 'var(--sky)'

  return (
    <div
      className={cn(
        "on-pastel group pointer-events-auto relative flex items-start justify-between gap-3 p-4 sm:p-5 pr-10 mb-2 min-w-0 w-full max-w-[calc(100vw-1.5rem)] sm:max-w-[420px]",
        " transition-all duration-500 ease-out",
        isVisible && !isRemoving ? "opacity-100 scale-100" : "opacity-0 scale-95"
      )}
      style={{ background: tint, color: 'var(--ink)', borderRadius: 'var(--brand-radius)' }}
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        {toast.loading && (
          <Loader2 className="h-4 w-4 animate-spin flex-shrink-0 mt-0.5" aria-hidden />
        )}
        <div className="grid gap-1 min-w-0 flex-1">
          {toast.title && <div className="text-sm font-semibold leading-snug">{toast.title}</div>}
          {toast.description && (
            <div className="text-sm leading-snug">{toast.description}</div>
          )}
          {toast.action && (
            <button
              onClick={() => { toast.action!.onClick(); onClose() }}
              className="text-sm font-bold mt-1.5 text-left active:opacity-60 transition-opacity min-h-[28px]"
              style={{ color: 'var(--ink)', textDecoration: 'underline' }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      </div>
      <button
        onClick={onClose}
        aria-label="Dismiss"
        className="absolute right-1.5 top-1.5 h-8 w-8 flex items-center justify-center rounded-md text-[var(--ink)] hover:bg-[rgba(17,21,42,0.12)] transition-colors focus:outline-none focus:ring-2"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
