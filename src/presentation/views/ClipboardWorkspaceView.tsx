"use client";

import {
  Check,
  ClipboardPaste,
  Copy,
  Download,
  FileIcon,
  FileUp,
  LogOut,
  Send,
  Share2,
  Trash2,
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
import {
  formatBytes,
  formatRemainingTime,
} from "@/features/clipboard/model/formatters";
import { useClipboardWorkspace } from "@/features/clipboard/service/useClipboardWorkspace";
import { IconButton } from "../ui/IconButton";
import { ProgressBar } from "../ui/ProgressBar";
import { cn } from "../ui/cn";
import { ShareModal } from "./ShareModal";

type ClipboardWorkspaceViewProps = {
  userEmail: string;
  userName: string;
};

/**
 * Icon-centric single-screen personal clipboard & direct file transfer workspace.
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const usagePercent = quotaBytes > 0 ? (usedBytes / quotaBytes) * 100 : 0;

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

  const handleTextareaPaste = (
    event: ReactClipboardEvent<HTMLTextAreaElement>,
  ) => {
    const files = event.clipboardData?.files;
    if (files && files.length > 0) {
      event.preventDefault();
      void uploadFiles(files);
    }
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer.files.length > 0) {
      void uploadFiles(event.dataTransfer.files);
    }
  };

  const statusColor =
    connectionStatus === "connected"
      ? "bg-emerald-500"
      : connectionStatus === "connecting"
        ? "bg-amber-400"
        : "bg-rose-500";

  const statusLabel =
    connectionStatus === "connected"
      ? "실시간 연결됨"
      : connectionStatus === "connecting"
        ? "연결 중"
        : "연결 끊김";

  return (
    <main
      onDragOver={(event) => {
        event.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={cn(
        "mx-auto flex min-h-screen w-full max-w-xl flex-col px-4 py-4 transition-colors",
        isDragging && "bg-neutral-100",
      )}
    >
      <header className="sticky top-0 z-10 -mx-4 border-b border-neutral-200 bg-white/90 px-4 py-3 backdrop-blur-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              title={statusLabel}
              aria-label={statusLabel}
              className={cn("h-2.5 w-2.5 shrink-0 rounded-full", statusColor)}
            />
            <span className="truncate text-sm font-semibold text-neutral-900">
              dropbay
            </span>
            <span
              className="hidden truncate text-xs text-neutral-500 sm:inline"
              title={userEmail}
            >
              {userName}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="w-28 sm:w-36">
              <div className="mb-1 flex justify-between text-[11px] text-neutral-500">
                <span>{formatBytes(usedBytes)}</span>
                <span>{formatBytes(quotaBytes)}</span>
              </div>
              <ProgressBar percent={usagePercent} tone="neutral" />
            </div>
            <IconButton
              icon={<LogOut className="h-4 w-4" aria-hidden="true" />}
              label="로그아웃"
              onClick={() => void signOut()}
            />
          </div>
        </div>
      </header>

      <section className="mt-4 space-y-3">
        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="rounded-2xl border border-neutral-200 bg-white p-3 shadow-xs"
        >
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
            placeholder="텍스트 붙여넣기 또는 파일 드롭 (Ctrl+V)"
            aria-label="클립보드 텍스트 입력"
            className="w-full resize-none bg-transparent text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none"
          />

          <div className="mt-2 flex items-center justify-between gap-2 border-t border-neutral-100 pt-2">
            <div className="flex items-center gap-1.5">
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
                icon={<FileUp className="h-4 w-4" aria-hidden="true" />}
                label="파일 선택"
                onClick={() => fileInputRef.current?.click()}
              />
              <IconButton
                icon={<ClipboardPaste className="h-4 w-4" aria-hidden="true" />}
                label="클립보드 붙여넣기"
                onClick={() => void pasteFromClipboard()}
              />
            </div>

            <IconButton
              type="submit"
              tone="primary"
              disabled={!draftText.trim()}
              icon={<Send className="h-4 w-4" aria-hidden="true" />}
              label="텍스트 전송"
            />
          </div>
        </form>

        {uploadProgress !== null && (
          <div className="flex items-center gap-3 rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex items-center justify-between text-xs text-neutral-600">
                <span className="truncate font-medium">{uploadingName}</span>
                <span>{uploadProgress}%</span>
              </div>
              <ProgressBar percent={uploadProgress} />
            </div>
            <IconButton
              icon={<X className="h-4 w-4" aria-hidden="true" />}
              label="업로드 취소"
              onClick={cancelUpload}
            />
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={clearError}
              aria-label="오류 닫기"
              className="rounded p-1 hover:bg-rose-100"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </section>

      <section className="mt-4 flex-1 space-y-2.5 pb-8">
        {loading ? (
          <div className="py-12 text-center text-xs text-neutral-400">
            불러오는 중...
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-neutral-200 py-12 text-center text-xs text-neutral-400">
            전송된 항목이 없습니다.
          </div>
        ) : (
          items.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl border border-neutral-200 bg-white p-3.5 shadow-2xs"
            >
              {item.kind === "text" ? (
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-4 whitespace-pre-wrap break-words text-sm text-neutral-900">
                      {item.textBody}
                    </p>
                    <p className="mt-1.5 text-[11px] text-neutral-400">
                      {formatBytes(item.sizeBytes)} ·{" "}
                      {formatRemainingTime(item.expiresAt)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <IconButton
                      icon={
                        copiedItemId === item.id ? (
                          <Check
                            className="h-4 w-4 text-emerald-600"
                            aria-hidden="true"
                          />
                        ) : (
                          <Copy className="h-4 w-4" aria-hidden="true" />
                        )
                      }
                      label="복사"
                      onClick={() => void copyItemText(item)}
                    />
                    <IconButton
                      icon={<Share2 className="h-4 w-4" aria-hidden="true" />}
                      label="공유"
                      onClick={() => setShareItem(item)}
                    />
                    <IconButton
                      icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                      label="삭제"
                      tone="danger"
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
                        className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-neutral-200 bg-neutral-100"
                        aria-label={`${item.fileName ?? "이미지"} 미리보기`}
                      >
                        <img
                          src={`/api/items/${encodeURIComponent(item.id)}/download?inline=1&redirect=1`}
                          alt={item.fileName ?? "미리보기"}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-600">
                        <FileIcon className="h-5 w-5" aria-hidden="true" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-neutral-900">
                        {item.fileName ?? "파일"}
                      </p>
                      <p className="mt-0.5 text-[11px] text-neutral-400">
                        {formatBytes(item.sizeBytes)} ·{" "}
                        {formatRemainingTime(item.expiresAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <IconButton
                      icon={<Download className="h-4 w-4" aria-hidden="true" />}
                      label="다운로드"
                      onClick={() => void downloadItem(item.id)}
                    />
                    <IconButton
                      icon={<Share2 className="h-4 w-4" aria-hidden="true" />}
                      label="공유"
                      onClick={() => setShareItem(item)}
                    />
                    <IconButton
                      icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                      label="삭제"
                      tone="danger"
                      onClick={() => void deleteItem(item.id)}
                    />
                  </div>
                </div>
              )}
            </article>
          ))
        )}
      </section>

      {previewItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewItem.fileName ?? "이미지 미리보기"}
          onClick={() => setPreviewItem(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-2xl bg-neutral-950 p-2"
          >
            <div className="mb-2 flex items-center justify-between px-2 text-xs text-neutral-300">
              <span className="truncate">{previewItem.fileName}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void downloadItem(previewItem.id)}
                  className="rounded-md bg-white/10 px-2 py-1 hover:bg-white/20"
                >
                  다운로드
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  aria-label="미리보기 닫기"
                  className="rounded-md p-1 hover:bg-white/20"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <img
              src={`/api/items/${encodeURIComponent(previewItem.id)}/download?inline=1&redirect=1`}
              alt={previewItem.fileName ?? "이미지 미리보기"}
              className="max-h-[80vh] max-w-full rounded-lg object-contain"
            />
          </div>
        </div>
      )}

      <ShareModal item={shareItem} onClose={() => setShareItem(null)} />
    </main>
  );
}
