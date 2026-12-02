import { cn } from "./cn";

type ProgressBarProps = {
  percent: number;
  className?: string;
  tone?: "neutral" | "accent";
};

/**
 * Minimal horizontal progress indicator clamped between 0 and 100.
 */
export function ProgressBar({
  percent,
  className,
  tone = "accent",
}: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));

  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn(
        "h-1.5 w-full overflow-hidden rounded-full bg-neutral-200",
        className,
      )}
    >
      <div
        className={cn(
          "h-full transition-all duration-200",
          tone === "accent" ? "bg-neutral-900" : "bg-neutral-600",
        )}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
