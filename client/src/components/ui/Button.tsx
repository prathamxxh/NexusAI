import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "../../lib/utils";
const styles = cva("inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50", {
 variants: { variant: { default: "bg-primary text-primary-foreground shadow-sm hover:opacity-90", secondary: "bg-muted text-foreground hover:bg-muted/70", outline: "border border-border bg-white hover:bg-muted/60", ghost: "hover:bg-muted text-foreground", danger: "bg-red-600 text-white hover:bg-red-700" }, size: { default: "h-10 px-4", sm: "h-8 rounded-md px-3 text-xs", icon: "h-9 w-9" } },
 defaultVariants: { variant: "default", size: "default" }
});
type Props = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof styles> & { asChild?: boolean };
export function Button({ className, variant, size, asChild, ...props }: Props) { const Comp = asChild ? Slot : "button"; return <Comp className={cn(styles({variant,size}),className)} {...props} />; }
