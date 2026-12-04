"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { cn } from "./cn";

type CodeSlotInputProps = {
  value: string;
  onChange: (raw: string) => void;
  onSubmit?: () => void;
  disabled?: boolean;
  ariaLabel?: string;
};

const SLOT_INDICES = [0, 1, 2, 3, 4, 5] as const;

/**
 * Accessible 6-slot monospace OTP-style code input backed by a single real input
 * so typing, backspace, mobile alphanumeric keyboards, and pasting ("123 456", "123-456")
 * all work seamlessly.
 */
export function CodeSlotInput({
  value,
  onChange,
  onSubmit,
  disabled = false,
  ariaLabel = "6자리 공유 코드",
}: CodeSlotInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [focused, setFocused] = useState(false);

  const activeIndex = Math.min(value.length, 5);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && value.length === 6 && onSubmit) {
      event.preventDefault();
      onSubmit();
    }
  };

  return (
    <div
      className={cn(
        "relative inline-flex items-center select-none",
        disabled && "opacity-50",
      )}
      onClick={() => inputRef.current?.focus()}
    >
      <input
        ref={inputRef}
        type="text"
        inputMode="text"
        autoComplete="one-time-code"
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        maxLength={12}
        disabled={disabled}
        value={value}
        aria-label={ariaLabel}
        onChange={(event) => onChange(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={handleKeyDown}
        className="peer absolute inset-0 z-10 h-full w-full cursor-text opacity-0"
      />

      <div className="flex items-center gap-1.5" aria-hidden="true">
        {SLOT_INDICES.map((index) => {
          const char = value[index] ?? "";
          const isActive = focused && !disabled && index === activeIndex;

          return (
            <div
              key={index}
              className={cn(
                "flex h-12 w-10 items-center justify-center rounded-xl border bg-[var(--bg-well)]/65 font-mono text-xl font-semibold tabular-nums text-[var(--ink-primary)] transition-all",
                index === 3 && "ml-2",
                char
                  ? "border-[var(--ink-primary)]/25 bg-white"
                  : "border-[var(--border-hairline)]",
                isActive &&
                  "border-[var(--accent-signal)] bg-[var(--accent-signal-tint)]/55 ring-2 ring-[var(--accent-signal)]/25",
              )}
            >
              {char ? (
                <span>{char}</span>
              ) : (
                <span
                  className={cn(
                    "h-0.5 w-3 rounded-full transition-colors",
                    isActive
                      ? "bg-[var(--accent-signal)]"
                      : "bg-[var(--border-hairline)]",
                  )}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
