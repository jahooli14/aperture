import * as React from "react"
import { cn } from "../../lib/utils"

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, style, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          // Base layout
          "flex h-11 w-full rounded-xl px-3.5 py-2 text-[15px]",
          // Reset native browser styling that causes white backgrounds on mobile
          "appearance-none",
          // Flat ink well
          "bg-[var(--ink)] border border-[var(--edge)]",
          "text-[var(--brand-text-primary)] placeholder:text-[var(--brand-text-muted)]",
          // Focus: peach edge
          "focus:outline-none focus:border-[var(--peach)]",
          // Smooth transitions
          "transition-all duration-200",
          // File inputs
          "file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-[var(--brand-text-primary)]/70",
          // Disabled
          "disabled:cursor-not-allowed disabled:opacity-40",
          className
        )}
        style={{
          ...style,
        }}
        ref={ref}
        {...props}
      />
    )
  }
)
Input.displayName = "Input"

export { Input }
