import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "./cn";

type IconButtonVariant = "ghost" | "solid" | "signal" | "danger";

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: ReactNode;
  label: string;
  variant?: IconButtonVariant;
};

/**
 * Tactile icon-first action button with 36x36px minimum hit target,
 * accessible aria-label/title, and crisp focus-visible outline.
 */
export function IconButton({
  icon,
  label,
  variant = "ghost",
  className,
  disabled,
  type = "button",
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      disabled={disabled}
      className={cn(
        "inline-flex h-9 w-9 min-h-9 min-w-9 shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]",
        disabled && "cursor-not-allowed opacity-35",
        !disabled &&
          variant === "ghost" &&
          "text-[var(--ink-secondary)] hover:bg-[var(--bg-well)] hover:text-[var(--ink-primary)]",
        !disabled &&
          variant === "solid" &&
          "border border-[var(--border-hairline)] bg-white text-[var(--ink-primary)] hover:border-[var(--ink-primary)]/30 hover:bg-[var(--bg-canvas)]",
        !disabled &&
          variant === "signal" &&
          "bg-[var(--accent-signal)] text-white hover:bg-[var(--accent-signal-hover)]",
        !disabled &&
          variant === "danger" &&
          "text-[var(--ink-secondary)] hover:bg-red-50 hover:text-[var(--state-err)]",
        className,
      )}
      {...rest}
    >
      {icon}
    </button>
  );
}
