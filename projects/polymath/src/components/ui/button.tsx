import * as React from "react"
import { motion, useReducedMotion } from "framer-motion"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "../../lib/utils"
import { Loader2 } from "lucide-react"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--brand-radius)] text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 active:scale-95 motion-reduce:active:scale-100",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline:
          "border-2 border-[var(--edge)] bg-transparent hover:bg-brand-surface hover:border-[var(--edge-bold)] text-brand-text-primary",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost: "hover:bg-brand-surface text-brand-text-primary/70 hover:text-brand-text-primary",
        link: "text-primary underline-offset-4 hover:underline",
        // The solid pastel save button every edit sheet ends on.
        tinted:
          "bg-[var(--peach)] text-[var(--ink)] font-bold border-[1.5px] border-[var(--ink)] shadow-[var(--shadow-offset)] hover:brightness-105",
      },
      size: {
        default: "h-12 px-6 py-3",
        sm: "h-11 px-4 py-2",
        lg: "h-14 px-8 py-4",
        icon: "h-12 w-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  loading?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, loading, children, disabled, onClick, ...props }, ref) => {
    const shouldReduceMotion = useReducedMotion()
    return (
      <motion.button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || loading}
        whileTap={shouldReduceMotion ? undefined : { scale: 0.95 }}
        whileHover={shouldReduceMotion ? undefined : { scale: 1.02 }}
        transition={{ type: "spring", stiffness: 400, damping: 17 }}
        onClick={onClick}
        {...(props as any)}
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin" />}
        {children}
      </motion.button>
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
