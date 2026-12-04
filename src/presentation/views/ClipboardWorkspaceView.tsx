"use client";

import {
  AlertCircle,
  ArrowUp,
  Check,
  ClipboardPaste,
  CloudUpload,
  Copy,
  Download,
  Layers,
  LogOut,
  Paperclip,
  Share2,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent as ReactClipboardEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import type { ItemDto } from "@/domain/schemas";
import { formatBytes } from "@/features/clipboard/model/formatters";
import { useClipboardWorkspace } from "@/features/clipboard/service/useClipboardWorkspace";
import { DropbayMark } from "../ui/BrandMark";
import { FileKindIcon } from "../ui/FileKindIcon";
import { IconButton } from "../ui/IconButton";
import { ProgressBar } from "../ui/ProgressBar";
import { cn } from "../ui/cn";
import { formatCompactDuration } from "../ui/compactFormat";
import { ShareModal } from "./ShareModal";

type ClipboardWorkspaceViewProps = {
  userEmail: string;
  userName: string;
};

/**
 * Authenticated Swiss Tactile Drafting Surface workspace:
 * minimal top rail, unified compose strip, hairline-divided item list,
 * full-viewport drag overlay, and icon-only image lightbox.
 */
export function ClipboardWorkspaceView({
  userEmail,
  userName,
}: ClipboardWorkspaceViewProps) {
  const {
    items,
    usedBytes,
    quotaBytes,
    loading,
    connectionStatus,
    uploadProgress,
    uploadingName,
    errorMessage,
    copiedItemId,
    submitText,
    uploadFiles,
    cancelUpload,
    deleteItem,
    copyItemText,
    downloadItem,
    pasteFromClipboard,
    signOut,
    clearError,
  } = useClipboardWorkspace();

  const [draftText, setDraftText] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [previewItem, setPreviewItem] = useState<ItemDto | null>(null);
  const [shareItem, setShareItem] = useState<ItemDto | null>(null);
  const dragDepthRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const usagePercent = quotaBytes > 0 ? (usedBytes / quotaBytes) * 100 : 0;
  const userInitial = (userName.trim() || userEmail.trim() || "U")[0]?.toUpperCase() ?? "U";

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!draftText.trim()) return;
    const ok = await submitText(draftText);
    if (ok) {
      setDraftText("");
    }
  };

  const handleGlobalPaste = useCallback(
    (event: globalThis.ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditable =
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "INPUT" ||
        target?.isContentEditable;

      const files = event.clipboardData?.files;
      if (files && files.length > 0) {
        event.preventDefault();
        void uploadFiles(files);
        return;
      }

      if (isEditable) {
        return;
      }

      const text = event.clipboardData?.getData("text/plain");
      if (text && text.trim()) {
        event.preventDefault();
        void submitText(text);
      }
    },
    [submitText, uploadFiles],
  );

  useEffect(() => {
    window.addEventListener("paste", handleGlobalPaste);
    return () => {
      window.removeEventListener("paste", handleGlobalPaste);
    };
  }, [handleGlobalPaste]);

  useEffect(() => {
    if (!previewItem) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPreviewItem(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [previewItem]);

  const handleTextareaPaste = (
    event: ReactClipboardEvent<HTMLTextAreaElement>,
  ) => {
    const files = event.clipboardData?.files;
    if (files && files.length > 0) {
      event.preventDefault();
      void uploadFiles(files);
    }
  };

  const handleDragEnter = (event: DragEvent<HTMLElement>) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (event: DragEvent<HTMLElement>) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
  };

  const handleDragLeave = (event: DragEvent<HTMLElement>) => {
    if (dragDepthRef.current === 0) return;
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    if (event.dataTransfer.files.length > 0) {
      void uploadFiles(event.dataTransfer.files);
    }
  };

  const statusColor =
    connectionStatus === "connected"
      ? "bg-[var(--state-ok)]"
      : connectionStatus === "connecting"
        ? "bg-[var(--state-warn)] animate-pulse"
        : "bg-[var(--state-err)]";

  const statusLabel =
    connectionStatus === "connected"
      ? "실시간 연결됨"
      : connectionStatus === "connecting"
        ? "연결 중"
        : "연결 끊김";

  return (
    <main
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)]"
    >
      {/* Full-viewport drag overlay */}
      {isDragging && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-3 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-[var(--accent-signal)] bg-[var(--accent-signal-tint)]/85 backdrop-blur-xs"
        >
          <CloudUpload
            className="h-16 w-16 text-[var(--accent-signal)]"
            strokeWidth={1.5}
          />
        </div>
      )}

      {/* Minimal sticky top rail */}
      <header className="sticky top-0 z-20 h-14 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/90 backdrop-blur-xs">
        <div className="mx-auto flex h-full w-full max-w-2xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-2.5">
            <DropbayMark className="h-[22px] w-[22px] shrink-0" />
            <span
              title={statusLabel}
              aria-label={statusLabel}
              className={cn("h-2 w-2 shrink-0 rounded-full", statusColor)}
            />
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-16">
                <ProgressBar percent={usagePercent} tone="neutral" />
              </div>
              <span className="font-mono text-[11px] tabular-nums text-[var(--ink-secondary)]">
                {formatBytes(usedBytes)} / {formatBytes(quotaBytes)}
              </span>
            </div>

            <span
              title={`${userName} · ${userEmail}`}
              aria-label={`${userName} (${userEmail})`}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-white text-[11px] font-semibold text-[var(--ink-primary)] select-none"
            >
              {userInitial}
            </span>

            <IconButton
              variant="ghost"
              icon={<LogOut className="h-4 w-4" aria-hidden="true" />}
              label="로그아웃"
              onClick={() => void signOut()}
            />
          </div>
        </div>
      </header>

      {/* Unified compose strip */}
      <section className="mx-auto w-full max-w-2xl space-y-3 px-4 pt-5">
        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="rounded-xl border border-[var(--border-hairline)] bg-white px-3.5 py-2.5 transition-colors focus-within:border-[var(--accent-signal)]"
        >
          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={draftText}
              onChange={(event) => setDraftText(event.target.value)}
              onPaste={handleTextareaPaste}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                  event.preventDefault();
                  if (draftText.trim()) {
                    void submitText(draftText).then((ok) => {
                      if (ok) setDraftText("");
                    });
                  }
                }
              }}
              aria-label="클립보드 텍스트 입력"
              className="min-w-0 flex-1 resize-none bg-transparent py-1 text-sm leading-relaxed text-[var(--ink-primary)] focus:outline-none"
            />

            <div className="flex shrink-0 items-center gap-1 pb-0.5">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(event) => {
                  if (event.target.files) {
                    void uploadFiles(event.target.files);
                    event.target.value = "";
                  }
                }}
              />
              <IconButton
                variant="ghost"
                icon={<Paperclip className="h-4 w-4" aria-hidden="true" />}
                label="파일 첨부"
                onClick={() => fileInputRef.current?.click()}
              />
              <IconButton
                variant="ghost"
                icon={<ClipboardPaste className="h-4 w-4" aria-hidden="true" />}
                label="클립보드 붙여넣기"
                onClick={() => void pasteFromClipboard()}
              />
              <IconButton
                type="submit"
                variant="signal"
                disabled={!draftText.trim()}
                icon={<ArrowUp className="h-4 w-4" aria-hidden="true" />}
                label="텍스트 전송"
              />
            </div>
          </div>
        </form>

        {uploadProgress !== null && (
          <div className="flex items-center gap-3 rounded-xl border border-[var(--border-hairline)] bg-white px-3.5 py-2.5">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-medium text-[var(--ink-primary)]">
                  {uploadingName}
                </span>
                <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--ink-secondary)]">
                  {uploadProgress}%
                </span>
              </div>
              <ProgressBar percent={uploadProgress} tone="accent" />
            </div>
            <IconButton
              variant="ghost"
              icon={<X className="h-4 w-4" aria-hidden="true" />}
              label="업로드 취소"
              onClick={cancelUpload}
            />
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-[var(--state-err)]"
          >
            <div className="flex min-w-0 items-center gap-2">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={clearError}
              aria-label="오류 닫기"
              title="오류 닫기"
              className="rounded p-1 hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </section>

      {/* Hairline-divided item list */}
      <section className="mx-auto w-full max-w-2xl flex-1 px-4 py-4 pb-10">
        {loading ? (
          <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-white">
            {[0, 1, 2].map((index) => (
              <div
                key={index}
                className="flex items-center justify-between gap-4 px-4 py-4"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="h-10 w-10 shrink-0 animate-pulse rounded-lg bg-[var(--bg-well)]" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="h-3.5 w-2/3 animate-pulse rounded bg-[var(--bg-well)]" />
                    <div className="h-2.5 w-1/4 animate-pulse rounded bg-[var(--bg-well)]/70" />
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <div className="h-8 w-8 animate-pulse rounded-lg bg-[var(--bg-well)]/70" />
                  <div className="h-8 w-8 animate-pulse rounded-lg bg-[var(--bg-well)]/70" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-[var(--border-hairline)] py-16">
            <Layers
              className="h-9 w-9 text-[var(--ink-muted)]"
              strokeWidth={1.4}
              aria-hidden="true"
            />
            <div className="flex items-center gap-2">
              <IconButton
                variant="solid"
                icon={<ClipboardPaste className="h-4 w-4" aria-hidden="true" />}
                label="클립보드 붙여넣기"
                onClick={() => void pasteFromClipboard()}
              />
              <IconButton
                variant="solid"
                icon={<Upload className="h-4 w-4" aria-hidden="true" />}
                label="파일 업로드"
                onClick={() => fileInputRef.current?.click()}
              />
            </div>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-white">
            {items.map((item) => (
              <article
                key={item.id}
                className="px-4 py-3.5 transition-colors hover:bg-[var(--bg-canvas)]/45"
              >
                {item.kind === "text" ? (
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-4 text-sm leading-relaxed whitespace-pre-wrap break-words text-[var(--ink-primary)]">
                        {item.textBody}
                      </p>
                      <div className="mt-1.5 flex items-center gap-3 font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                        <span>{formatBytes(item.sizeBytes)}</span>
                        <span>{formatCompactDuration(item.expiresAt)}</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <IconButton
                        variant="ghost"
                        icon={
                          copiedItemId === item.id ? (
                            <Check
                              className="h-4 w-4 text-[var(--state-ok)]"
                              aria-hidden="true"
                            />
                          ) : (
                            <Copy className="h-4 w-4" aria-hidden="true" />
                          )
                        }
                        label={copiedItemId === item.id ? "복사됨" : "복사"}
                        onClick={() => void copyItemText(item)}
                      />
                      <IconButton
                        variant="ghost"
                        icon={<Share2 className="h-4 w-4" aria-hidden="true" />}
                        label="공유"
                        onClick={() => setShareItem(item)}
                      />
                      <IconButton
                        variant="danger"
                        icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                        label="삭제"
                        onClick={() => void deleteItem(item.id)}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      {item.isInlinePreview ? (
                        <button
                          type="button"
                          onClick={() => setPreviewItem(item)}
                          aria-label={`${item.fileName ?? "이미지"} 미리보기`}
                          title={`${item.fileName ?? "이미지"} 미리보기`}
                          className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-well)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]"
                        >
                          <img
                            src={`/api/items/${encodeURIComponent(item.id)}/download?inline=1&redirect=1`}
                            alt={item.fileName ?? "preview"}
                            className="h-full w-full object-cover"
                          />
                        </button>
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-well)]/80 text-[var(--ink-secondary)]">
                          <FileKindIcon
                            mimeType={item.mimeType}
                            fileName={item.fileName}
                            className="h-5 w-5"
                          />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-[var(--ink-primary)]">
                          {item.fileName ?? "file"}
                        </p>
                        <div className="mt-0.5 flex items-center gap-3 font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                          <span>{formatBytes(item.sizeBytes)}</span>
                          <span>{formatCompactDuration(item.expiresAt)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <IconButton
                        variant="ghost"
                        icon={<Download className="h-4 w-4" aria-hidden="true" />}
                        label="다운로드"
                        onClick={() => void downloadItem(item.id)}
                      />
                      <IconButton
                        variant="ghost"
                        icon={<Share2 className="h-4 w-4" aria-hidden="true" />}
                        label="공유"
                        onClick={() => setShareItem(item)}
                      />
                      <IconButton
                        variant="danger"
                        icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                        label="삭제"
                        onClick={() => void deleteItem(item.id)}
                      />
                    </div>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Minimal dark image lightbox */}
      {previewItem && previewItem.isInlinePreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewItem.fileName ?? "이미지 미리보기"}
          onClick={() => setPreviewItem(null)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#18181B]/90 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="relative flex max-h-[90vh] max-w-4xl flex-col items-center gap-3"
          >
            <div className="flex w-full items-center justify-between gap-4 text-xs text-white/80">
              <span className="truncate font-mono">{previewItem.fileName}</span>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void downloadItem(previewItem.id)}
                  aria-label="다운로드"
                  title="다운로드"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  aria-label="미리보기 닫기"
                  title="미리보기 닫기"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <img
              src={`/api/items/${encodeURIComponent(previewItem.id)}/download?inline=1&redirect=1`}
              alt={previewItem.fileName ?? "preview"}
              className="max-h-[80vh] max-w-full rounded-xl object-contain"
            />
          </div>
        </div>
      )}

      <ShareModal item={shareItem} onClose={() => setShareItem(null)} />
    </main>
  );
}
