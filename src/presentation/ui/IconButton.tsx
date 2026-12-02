import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "./cn";

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: ReactNode;
  label: string;
  tone?: "default" | "primary" | "danger";
};

/**
 * Compact icon-first action button with accessible aria-label and title.
 */
export function IconButton({
  icon,
  label,
  tone = "default",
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
        "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900",
        disabled && "cursor-not-allowed opacity-40",
        !disabled &&
          tone === "default" &&
          "border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100",
        !disabled &&
          tone === "primary" &&
          "border-neutral-900 bg-neutral-900 text-white hover:bg-neutral-800",
        !disabled &&
          tone === "danger" &&
          "border-neutral-200 bg-white text-rose-600 hover:bg-rose-50",
        className,
      )}
      {...rest}
    >
      {icon}
    </button>
  );
}
