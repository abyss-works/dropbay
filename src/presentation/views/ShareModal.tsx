"use client";

import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  Download,
  Hash,
  Link2,
  Loader2,
  Lock,
  Plus,
  Type,
  X,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { ItemDto } from "@/domain/schemas";
import {
  formatShareCodeDisplay,
  type LinkTtlPreset,
} from "@/features/share/model/shareFormatters";
import { useShareModal } from "@/features/share/service/useShareModal";
import { FileKindIcon } from "../ui/FileKindIcon";
import { IconButton } from "../ui/IconButton";
import { cn } from "../ui/cn";
import {
  formatCompactDuration,
  formatCompactQuota,
} from "../ui/compactFormat";

type ShareModalProps = {
  item: ItemDto | null;
  onClose: () => void;
};

const TTL_PRESETS: readonly LinkTtlPreset[] = ["1h", "24h", "7d"];

/**
 * Compact icon-first instrument sheet for creating and revoking 6-digit codes and share links.
 */
export function ShareModal({ item, onClose }: ShareModalProps) {
  const {
    shares,
    creating,
    error,
    createdShare,
    copiedKey,
    createCodeShare,
    createLinkShare,
    revokeShare,
    copyValue,
  } = useShareModal(item?.id ?? null);

  const [tab, setTab] = useState<"code" | "link">("code");
  const [ttlPreset, setTtlPreset] = useState<LinkTtlPreset>("24h");
  const [maxDownloadsInput, setMaxDownloadsInput] = useState("");
  const [pinInput, setPinInput] = useState("");

  useEffect(() => {
    if (!item) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [item, onClose]);

  if (!item) {
    return null;
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedMax = maxDownloadsInput.trim();
    const parsedMax = trimmedMax ? Number(trimmedMax) : null;
    const maxDownloads =
      parsedMax !== null && Number.isInteger(parsedMax) && parsedMax > 0
        ? parsedMax
        : null;
    const pin = pinInput.trim() || null;

    if (tab === "code") {
      await createCodeShare({ maxDownloads, pin });
    } else {
      await createLinkShare({ ttlPreset, maxDownloads, pin });
    }
  };

  const itemPreviewLabel =
    item.kind === "text"
      ? item.textBody?.trim().slice(0, 48) || "text"
      : item.fileName || "file";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="항목 공유"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/45 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-[360px] rounded-2xl border border-[var(--border-hairline)] bg-white p-5"
      >
        {/* Header: item icon + truncated filename/snippet + X */}
        <div className="flex items-center justify-between gap-2 pb-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-well)] text-[var(--ink-secondary)]">
              {item.kind === "text" ? (
                <Type className="h-4 w-4" aria-hidden="true" />
              ) : (
                <FileKindIcon
                  mimeType={item.mimeType}
                  fileName={item.fileName}
                  className="h-4 w-4"
                />
              )}
            </span>
            <span className="truncate text-sm font-medium text-[var(--ink-primary)]">
              {itemPreviewLabel}
            </span>
          </div>
          <IconButton
            variant="ghost"
            icon={<X className="h-4 w-4" aria-hidden="true" />}
            label="공유 창 닫기"
            onClick={onClose}
          />
        </div>

        {/* Mode toggle: Hash (6-digit code) vs Link2 (share link) */}
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--bg-well)]/75 p-1">
          <button
            type="button"
            onClick={() => setTab("code")}
            aria-label="6자리 코드 공유"
            title="6자리 코드 공유"
            aria-pressed={tab === "code"}
            className={cn(
              "inline-flex h-9 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]",
              tab === "code"
                ? "bg-white text-[var(--ink-primary)]"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
            )}
          >
            <Hash className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setTab("link")}
            aria-label="공유 링크"
            title="공유 링크"
            aria-pressed={tab === "link"}
            className={cn(
              "inline-flex h-9 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]",
              tab === "link"
                ? "bg-white text-[var(--ink-primary)]"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
            )}
          >
            <Link2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(event) => void handleSubmit(event)} className="mt-4 space-y-3">
          {/* Link TTL pills */}
          {tab === "link" && (
            <div className="flex items-center gap-2">
              <Clock
                className="h-4 w-4 shrink-0 text-[var(--ink-muted)]"
                aria-hidden="true"
              />
              <div className="grid flex-1 grid-cols-3 gap-1.5">
                {TTL_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTtlPreset(preset)}
                    aria-pressed={ttlPreset === preset}
                    className={cn(
                      "h-8 rounded-lg border font-mono text-xs tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]",
                      ttlPreset === preset
                        ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-white"
                        : "border-[var(--border-hairline)] bg-white text-[var(--ink-secondary)] hover:border-[var(--ink-primary)]/35",
                    )}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Optional constraints: max downloads & PIN */}
          <div className="grid grid-cols-2 gap-2">
            <div className="flex h-9 items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/55 px-2.5 focus-within:border-[var(--accent-signal)] focus-within:bg-white">
              <Download
                className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]"
                aria-hidden="true"
              />
              <input
                type="number"
                min={1}
                max={1000}
                placeholder="∞"
                aria-label="최대 다운로드 횟수"
                value={maxDownloadsInput}
                onChange={(event) => setMaxDownloadsInput(event.target.value)}
                className="min-w-0 flex-1 bg-transparent font-mono text-xs tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
              />
            </div>

            <div className="flex h-9 items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/55 px-2.5 focus-within:border-[var(--accent-signal)] focus-within:bg-white">
              <Lock
                className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]"
                aria-hidden="true"
              />
              <input
                type="password"
                inputMode="numeric"
                pattern="\d{4,8}"
                maxLength={8}
                placeholder="••••"
                aria-label="PIN 4~8자리"
                value={pinInput}
                onChange={(event) => setPinInput(event.target.value)}
                className="min-w-0 flex-1 bg-transparent font-mono text-xs tracking-[0.15em] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={creating}
            aria-label={tab === "code" ? "6자리 코드 생성" : "공유 링크 생성"}
            title={tab === "code" ? "6자리 코드 생성" : "공유 링크 생성"}
            className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-[var(--accent-signal)] text-white transition-colors hover:bg-[var(--accent-signal-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {creating ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </form>

        {/* Created result */}
        {createdShare && (
          <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 px-3.5 py-3">
            {createdShare.code ? (
              <>
                <span className="font-mono text-2xl font-semibold tracking-[0.08em] tabular-nums text-[var(--ink-primary)]">
                  {formatShareCodeDisplay(createdShare.code)}
                </span>
                <IconButton
                  variant="signal"
                  icon={
                    copiedKey === "created" ? (
                      <Check className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    )
                  }
                  label={copiedKey === "created" ? "복사됨" : "코드 복사"}
                  onClick={() => void copyValue("created", createdShare.code ?? "")}
                />
              </>
            ) : createdShare.shareUrl ? (
              <>
                <span className="min-w-0 flex-1 truncate font-mono text-xs text-[var(--ink-primary)]">
                  {createdShare.shareUrl}
                </span>
                <IconButton
                  variant="signal"
                  icon={
                    copiedKey === "created" ? (
                      <Check className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    )
                  }
                  label={copiedKey === "created" ? "복사됨" : "링크 복사"}
                  onClick={() =>
                    void copyValue("created", createdShare.shareUrl ?? "")
                  }
                />
              </>
            ) : null}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-3 inline-flex max-w-full items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs text-[var(--state-err)]"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{error}</span>
          </div>
        )}

        {/* Active shares: rendered ONLY when shares.length > 0 */}
        {shares.length > 0 && (
          <ul className="mt-4 max-h-40 divide-y divide-[var(--border-hairline)] overflow-y-auto border-t border-[var(--border-hairline)] pt-1">
            {shares.map((share) => (
              <li
                key={share.id}
                className="flex items-center justify-between gap-2 py-2"
              >
                <div className="flex items-center gap-2.5 font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
                  {share.mode === "code" ? (
                    <Hash
                      className="h-3.5 w-3.5 text-[var(--ink-muted)]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Link2
                      className="h-3.5 w-3.5 text-[var(--ink-muted)]"
                      aria-hidden="true"
                    />
                  )}
                  {share.hasPin && (
                    <Lock
                      className="h-3 w-3 text-[var(--state-warn)]"
                      aria-label="PIN 보호"
                    />
                  )}
                  <span>
                    {formatCompactQuota(share.downloadCount, share.maxDownloads)}
                  </span>
                  <span className="text-[var(--ink-muted)]">
                    {formatCompactDuration(share.expiresAt)}
                  </span>
                </div>
                <IconButton
                  variant="danger"
                  icon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
                  label="공유 철회"
                  onClick={() => void revokeShare(share.id)}
                  className="h-8 w-8 min-h-8 min-w-8"
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
