import * as React from "react"
import { cn } from "../../lib/utils"

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, style, ...props }, ref) => {
    return (
      <textarea
        className={cn(
          // Base layout
          "flex min-h-[80px] w-full rounded-xl px-4 py-3 text-[15px]",
          // Reset native browser styling that causes white backgrounds on mobile
          "appearance-none",
          // Flat ink well
          "bg-[var(--ink)] border border-[var(--edge)]",
          "text-[var(--brand-text-primary)] placeholder:text-[var(--brand-text-muted)]",
          // Focus  background brightens subtly
          "focus:outline-none focus:border-[var(--peach)]",
          // Smooth transitions
          "transition-all duration-200",
          // Resize
          "resize-none",
          // Disabled
          "disabled:cursor-not-allowed disabled:opacity-40",
          className
        )}
        style={{
          color: 'var(--brand-text-primary)',
          ...style,
        }}
        ref={ref}
        {...props}
      />
    )
  }
)
Textarea.displayName = "Textarea"

export { Textarea }
