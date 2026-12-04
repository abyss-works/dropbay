import { cn } from "./cn";

type ProgressBarProps = {
  percent: number;
  className?: string;
  tone?: "neutral" | "accent";
};

/**
 * Hairline 3px horizontal progress indicator clamped between 0 and 100.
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
        "h-[3px] w-full overflow-hidden rounded-full bg-[var(--border-hairline)]",
        className,
      )}
    >
      <div
        className={cn(
          "h-full transition-all duration-200",
          tone === "accent"
            ? "bg-[var(--accent-signal)]"
            : "bg-[var(--ink-primary)]",
        )}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

type CircularProgressProps = {
  value: number;
  size?: number;
  strokeWidth?: number;
  className?: string;
};

/**
 * Clean SVG circular progress ring with centered tabular percentage.
 */
export function CircularProgress({
  value,
  size = 64,
  strokeWidth = 3,
  className,
}: CircularProgressProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      style={{ width: size, height: size }}
      className={cn("relative inline-flex items-center justify-center", className)}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--border-hairline)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--accent-signal)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-[stroke-dashoffset] duration-200"
        />
      </svg>
      <span className="absolute font-mono text-xs font-medium tabular-nums text-[var(--ink-primary)]">
        {clamped}%
      </span>
    </div>
  );
}
