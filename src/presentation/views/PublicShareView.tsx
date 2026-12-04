"use client";

import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  ClockAlert,
  Copy,
  Download,
  FileX,
  Loader2,
  Lock,
  ShieldOff,
  Unlock,
} from "lucide-react";
import type { FormEvent } from "react";
import type { PublicShareMetaDto } from "@/domain/schemas";
import { formatBytes } from "@/features/clipboard/model/formatters";
import { usePublicLinkReceive } from "@/features/share/service/usePublicReceive";
import { DropbayMark } from "../ui/BrandMark";
import { FileKindIcon } from "../ui/FileKindIcon";
import { IconButton } from "../ui/IconButton";
import { formatCompactDuration } from "../ui/compactFormat";

type PublicShareViewProps = {
  token: string;
  initialMeta: PublicShareMetaDto;
};

/**
 * Minimal icon-first public receiver view for `/s/[token]` links.
 */
export function PublicShareView({ token, initialMeta }: PublicShareViewProps) {
  const {
    pin,
    setPin,
    loading,
    error,
    redeemed,
    copied,
    unlock,
    copyRedeemedText,
  } = usePublicLinkReceive(token, initialMeta);

  const handlePinSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!pin.trim()) return;
    void unlock(pin.trim());
  };

  const inactiveToken =
    initialMeta.status === "not_found"
      ? "404"
      : initialMeta.status === "expired"
        ? "만료"
        : "종료";

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <header className="h-14 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/90 backdrop-blur-xs">
        <div className="mx-auto flex h-full w-full max-w-lg items-center justify-between px-4">
          <a
            href="/"
            aria-label="dropbay 홈"
            title="dropbay"
            className="flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]"
          >
            <DropbayMark className="h-[22px] w-[22px] shrink-0" />
            <span className="text-[15px] font-semibold tracking-tight text-[var(--ink-primary)]">
              dropbay
            </span>
          </a>

          {initialMeta.status === "active" && initialMeta.expiresAt && (
            <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-[var(--ink-muted)]">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {formatCompactDuration(initialMeta.expiresAt)}
            </span>
          )}
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-8">
        {initialMeta.status !== "active" ? (
          <div className="flex w-full max-w-[340px] flex-col items-center gap-5 rounded-2xl border border-[var(--border-hairline)] bg-white p-8">
            {initialMeta.status === "expired" ? (
              <ClockAlert
                className="h-10 w-10 text-[var(--ink-muted)]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            ) : initialMeta.status === "revoked" ? (
              <ShieldOff
                className="h-10 w-10 text-[var(--ink-muted)]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            ) : (
              <FileX
                className="h-10 w-10 text-[var(--ink-muted)]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            )}
            <span className="font-mono text-sm font-medium text-[var(--ink-secondary)]">
              {inactiveToken}
            </span>
            <a
              href="/"
              aria-label="홈으로 이동"
              title="홈으로 이동"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-white text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)]/35 hover:bg-[var(--bg-canvas)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        ) : !redeemed && initialMeta.requiresPin ? (
          <form
            onSubmit={handlePinSubmit}
            className="flex w-full max-w-[340px] flex-col items-center gap-5 rounded-2xl border border-[var(--border-hairline)] bg-white p-8"
          >
            <Lock
              className="h-8 w-8 text-[var(--accent-signal)]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <input
              type="password"
              inputMode="numeric"
              pattern="\d{4,8}"
              maxLength={8}
              value={pin}
              onChange={(event) => setPin(event.target.value)}
              placeholder="••••"
              aria-label="공유 PIN 입력"
              className="h-11 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/55 px-4 text-center font-mono text-base tracking-[0.35em] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-signal)] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !pin.trim()}
              aria-label="잠금 해제"
              title="잠금 해제"
              className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-[var(--accent-signal)] text-white transition-colors hover:bg-[var(--accent-signal-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Unlock className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            {error && (
              <div
                role="alert"
                className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs text-[var(--state-err)]"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{error}</span>
              </div>
            )}
          </form>
        ) : loading && !redeemed ? (
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-white p-6">
            <div className="flex items-center justify-between">
              <div className="h-3 w-16 animate-pulse rounded bg-[var(--bg-well)]" />
              <div className="h-9 w-9 animate-pulse rounded-lg bg-[var(--bg-well)]" />
            </div>
            <div className="space-y-2.5">
              <div className="h-3.5 w-full animate-pulse rounded bg-[var(--bg-well)]" />
              <div className="h-3.5 w-5/6 animate-pulse rounded bg-[var(--bg-well)]" />
              <div className="h-3.5 w-2/3 animate-pulse rounded bg-[var(--bg-well)]" />
            </div>
          </div>
        ) : error && !redeemed ? (
          <div className="flex w-full max-w-[340px] flex-col items-center gap-4 rounded-2xl border border-red-200 bg-white p-8">
            <AlertCircle
              className="h-8 w-8 text-[var(--state-err)]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <p role="alert" className="text-center text-xs text-[var(--state-err)]">
              {error}
            </p>
            <a
              href="/"
              aria-label="홈으로 이동"
              title="홈으로 이동"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-white text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        ) : redeemed ? (
          <div className="w-full max-w-lg rounded-2xl border border-[var(--border-hairline)] bg-white p-6">
            {redeemed.kind === "text" ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                    {formatBytes(redeemed.sizeBytes)}
                  </span>
                  <IconButton
                    variant="signal"
                    icon={
                      copied ? (
                        <Check className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      )
                    }
                    label={copied ? "복사됨" : "텍스트 복사"}
                    onClick={() => void copyRedeemedText()}
                  />
                </div>
                <pre className="max-h-96 overflow-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/55 p-4 font-sans text-sm leading-relaxed whitespace-pre-wrap break-words text-[var(--ink-primary)]">
                  {redeemed.textBody}
                </pre>
              </div>
            ) : redeemed.isInlinePreview && redeemed.previewUrl ? (
              <div className="space-y-4">
                <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2">
                  <img
                    src={redeemed.previewUrl}
                    alt={redeemed.fileName ?? "preview"}
                    className="max-h-80 w-full rounded-lg object-contain"
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[var(--ink-primary)]">
                      {redeemed.fileName ?? "image"}
                    </p>
                    <p className="mt-0.5 font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                      {formatBytes(redeemed.sizeBytes)}
                    </p>
                  </div>
                  {redeemed.downloadUrl && (
                    <a
                      href={redeemed.downloadUrl}
                      download={redeemed.fileName ?? undefined}
                      aria-label="다운로드"
                      title="다운로드"
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-signal)] text-white transition-colors hover:bg-[var(--accent-signal-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-5 py-2">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--bg-well)] text-[var(--ink-secondary)]">
                  <FileKindIcon
                    mimeType={redeemed.mimeType}
                    fileName={redeemed.fileName}
                    className="h-7 w-7"
                  />
                </div>
                <div className="max-w-full text-center">
                  <p className="truncate text-sm font-medium text-[var(--ink-primary)]">
                    {redeemed.fileName ?? "file"}
                  </p>
                  <p className="mt-1 font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                    {formatBytes(redeemed.sizeBytes)}
                  </p>
                </div>
                {redeemed.downloadUrl && (
                  <a
                    href={redeemed.downloadUrl}
                    download={redeemed.fileName ?? undefined}
                    aria-label="파일 다운로드"
                    title="파일 다운로드"
                    className="inline-flex h-11 w-full max-w-[260px] items-center justify-center rounded-xl bg-[var(--accent-signal)] text-white transition-colors hover:bg-[var(--accent-signal-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                  </a>
                )}
              </div>
            )}
          </div>
        ) : null}
      </main>
    </div>
  );
}
