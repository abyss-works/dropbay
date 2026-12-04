"use client";

import {
  AlertCircle,
  ArrowDownToLine,
  ArrowRight,
  ArrowUp,
  ArrowUpFromLine,
  Check,
  ClipboardPaste,
  Clock,
  CloudUpload,
  Copy,
  Download,
  FileUp,
  KeyRound,
  Loader2,
  Lock,
  RotateCcw,
  Type,
  Unlock,
  X,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from "react";
import { formatBytes } from "@/features/clipboard/model/formatters";
import { useAuthActions } from "@/features/clipboard/service/useClipboardWorkspace";
import { formatShareCodeDisplay } from "@/features/share/model/shareFormatters";
import { useAnonDrop } from "@/features/share/service/useAnonDrop";
import { useCodeReceive } from "@/features/share/service/usePublicReceive";
import { DropbayMark, GoogleMark } from "../ui/BrandMark";
import { CodeSlotInput } from "../ui/CodeSlotInput";
import { FileKindIcon } from "../ui/FileKindIcon";
import { IconButton } from "../ui/IconButton";
import { CircularProgress } from "../ui/ProgressBar";
import { TurnstileWidget } from "../ui/TurnstileWidget";
import { cn } from "../ui/cn";

type HomeShellViewProps = {
  googleAuthEnabled: boolean;
  devAuthEnabled: boolean;
  turnstileSiteKey: string;
};

/**
 * Unauthenticated Swiss Tactile Drafting Surface entry view:
 * 2-pane Send (anon drop) and Receive (6-slot code) instrument with minimal top rail.
 */
export function HomeShellView({
  googleAuthEnabled,
  devAuthEnabled,
  turnstileSiteKey,
}: HomeShellViewProps) {
  const { busy, error, signInWithGoogle, signInDev } = useAuthActions();
  const receive = useCodeReceive();
  const turnstileRequired = turnstileSiteKey.trim().length > 0;
  const anonDrop = useAnonDrop({ requireTurnstile: turnstileRequired });

  const [mobilePane, setMobilePane] = useState<"send" | "receive">("send");
  const [isDragOver, setIsDragOver] = useState(false);
  const dragDepthRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const didInitModeRef = useRef(false);

  useEffect(() => {
    if (!didInitModeRef.current) {
      didInitModeRef.current = true;
      anonDrop.setMode("file");
    }
  }, [anonDrop]);

  const handleReceiveSubmit = (event: FormEvent) => {
    event.preventDefault();
    void receive.submit();
  };

  const handleAnonTextSubmit = (event: FormEvent) => {
    event.preventDefault();
    void anonDrop.submitText();
  };

  const handlePasteText = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        anonDrop.setTextBody(text);
      }
    } catch {
      // Clipboard API permission denied or unavailable; user can paste directly into textarea.
    }
  };

  const turnstileBlocked = turnstileRequired && !anonDrop.turnstileToken;
  const sendDropBlocked =
    anonDrop.busy || Boolean(anonDrop.result) || turnstileBlocked;

  const handleSendDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (sendDropBlocked || !event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setIsDragOver(true);
  };

  const handleSendDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (sendDropBlocked || !event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
  };

  const handleSendDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (dragDepthRef.current === 0) return;
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragOver(false);
    }
  };

  const handleSendDrop = (event: DragEvent<HTMLDivElement>) => {
    dragDepthRef.current = 0;
    setIsDragOver(false);
    if (sendDropBlocked || !event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    const file = event.dataTransfer.files?.[0];
    if (!file || sendDropBlocked) return;
    anonDrop.setMode("file");
    void anonDrop.submitFile(file);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <header className="h-14 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/90 backdrop-blur-xs">
        <div className="mx-auto flex h-full w-full max-w-[760px] items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <DropbayMark className="h-[22px] w-[22px] shrink-0" />
            <span className="text-[15px] font-semibold tracking-tight text-[var(--ink-primary)]">
              dropbay
            </span>
          </div>

          <div className="flex items-center gap-2">
            {error && (
              <span
                role="alert"
                aria-label={error}
                title={error}
                className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-medium text-[var(--state-err)]"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="max-w-[180px] truncate">{error}</span>
              </span>
            )}
            {googleAuthEnabled && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void signInWithGoogle()}
                aria-label="Google 로그인"
                title="Google 로그인"
                className="inline-flex h-9 items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-white px-3.5 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)]/30 hover:bg-[var(--bg-canvas)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <GoogleMark className="h-4 w-4 shrink-0" />
                <span>Google</span>
              </button>
            )}
            {devAuthEnabled && (
              <IconButton
                variant="ghost"
                disabled={busy}
                icon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
                label="개발 세션 로그인"
                onClick={() => void signInDev()}
              />
            )}
          </div>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-6">
        <div className="w-full max-w-[760px] overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-white">
          {/* Mobile 2-icon mode switch so Send / Receive fit without scrolling */}
          <div className="grid grid-cols-2 gap-1 border-b border-[var(--border-hairline)] bg-[var(--bg-well)]/55 p-1 md:hidden">
            <button
              type="button"
              onClick={() => setMobilePane("send")}
              aria-label="임시 보내기"
              title="임시 보내기"
              aria-pressed={mobilePane === "send"}
              className={cn(
                "flex h-10 items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]",
                mobilePane === "send"
                  ? "bg-white text-[var(--ink-primary)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]",
              )}
            >
              <ArrowUpFromLine className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setMobilePane("receive")}
              aria-label="코드로 받기"
              title="코드로 받기"
              aria-pressed={mobilePane === "receive"}
              className={cn(
                "flex h-10 items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]",
                mobilePane === "receive"
                  ? "bg-white text-[var(--ink-primary)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]",
              )}
            >
              <ArrowDownToLine className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          <div className="grid md:grid-cols-2 md:divide-x md:divide-[var(--border-hairline)]">
            {/* Left Pane: Send / Anon Drop */}
            <section
              onDragEnter={handleSendDragEnter}
              onDragOver={handleSendDragOver}
              onDragLeave={handleSendDragLeave}
              onDrop={handleSendDrop}
              className={cn(
                "flex min-h-[340px] flex-col justify-between p-6",
                mobilePane !== "send" && "hidden md:flex",
              )}
            >
              {anonDrop.result ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-6 py-4">
                  <span className="font-mono text-[44px] leading-none font-semibold tracking-[0.06em] tabular-nums text-[var(--ink-primary)]">
                    {formatShareCodeDisplay(anonDrop.result.code)}
                  </span>

                  <div className="flex items-center gap-2">
                    <IconButton
                      variant="signal"
                      icon={
                        anonDrop.copied ? (
                          <Check className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Copy className="h-4 w-4" aria-hidden="true" />
                        )
                      }
                      label={anonDrop.copied ? "복사됨" : "코드 복사"}
                      onClick={() => void anonDrop.copyCode()}
                    />
                    <span className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      10m
                    </span>
                    <IconButton
                      variant="solid"
                      icon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
                      label="새로 보내기"
                      onClick={anonDrop.reset}
                    />
                  </div>
                </div>
              ) : (
                <div className="flex flex-1 flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <div className="inline-flex items-center gap-1 rounded-xl bg-[var(--bg-well)]/75 p-1">
                      <button
                        type="button"
                        onClick={() => anonDrop.setMode("file")}
                        aria-label="파일 보내기"
                        title="파일 보내기"
                        aria-pressed={anonDrop.mode === "file"}
                        className={cn(
                          "inline-flex h-8 w-9 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]",
                          anonDrop.mode === "file"
                            ? "bg-white text-[var(--ink-primary)]"
                            : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
                        )}
                      >
                        <FileUp className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => anonDrop.setMode("text")}
                        aria-label="텍스트 보내기"
                        title="텍스트 보내기"
                        aria-pressed={anonDrop.mode === "text"}
                        className={cn(
                          "inline-flex h-8 w-9 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]",
                          anonDrop.mode === "text"
                            ? "bg-white text-[var(--ink-primary)]"
                            : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
                        )}
                      >
                        <Type className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>

                    <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      10m
                    </span>
                  </div>

                  {anonDrop.mode === "file" ? (
                    <div className="flex flex-1 flex-col">
                      <input
                        ref={fileInputRef}
                        type="file"
                        className="hidden"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) {
                            void anonDrop.submitFile(file);
                            event.target.value = "";
                          }
                        }}
                      />

                      {anonDrop.uploadProgress !== null ? (
                        <div className="flex flex-1 flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-[var(--accent-signal)] bg-[var(--accent-signal-tint)]/55 p-6">
                          <CircularProgress value={anonDrop.uploadProgress} />
                          <IconButton
                            variant="solid"
                            icon={<X className="h-4 w-4" aria-hidden="true" />}
                            label="업로드 취소"
                            onClick={anonDrop.cancelUpload}
                          />
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={anonDrop.busy || turnstileBlocked}
                          onClick={() => fileInputRef.current?.click()}
                          aria-label="파일 선택 또는 드롭 (최대 20MB)"
                          title="파일 선택 또는 드롭 (최대 20MB)"
                          className={cn(
                            "flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed p-6 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)] disabled:cursor-not-allowed disabled:opacity-45",
                            isDragOver
                              ? "border-[var(--accent-signal)] bg-[var(--accent-signal-tint)] text-[var(--accent-signal)]"
                              : "border-[#C9C6BC] bg-[var(--bg-well)]/55 text-[var(--ink-secondary)] hover:border-[var(--ink-primary)]/40 hover:bg-[var(--bg-well)]/80 hover:text-[var(--ink-primary)]",
                          )}
                        >
                          <CloudUpload
                            className="h-9 w-9"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                          <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                            20MB
                          </span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <form
                      onSubmit={handleAnonTextSubmit}
                      className="flex flex-1 flex-col rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/55 p-3 transition-colors focus-within:border-[var(--accent-signal)] focus-within:bg-white"
                    >
                      <textarea
                        rows={5}
                        value={anonDrop.textBody}
                        onChange={(event) => anonDrop.setTextBody(event.target.value)}
                        onKeyDown={(event) => {
                          if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                            event.preventDefault();
                            if (
                              !anonDrop.busy &&
                              anonDrop.textBody.trim() &&
                              !turnstileBlocked
                            ) {
                              void anonDrop.submitText();
                            }
                          }
                        }}
                        aria-label="비로그인 임시 텍스트"
                        className="min-h-[148px] w-full flex-1 resize-none bg-transparent text-sm leading-relaxed text-[var(--ink-primary)] focus:outline-none"
                      />
                      <div className="mt-2 flex items-center justify-end gap-1.5 pt-2">
                        <IconButton
                          variant="ghost"
                          icon={<ClipboardPaste className="h-4 w-4" aria-hidden="true" />}
                          label="클립보드 붙여넣기"
                          onClick={() => void handlePasteText()}
                        />
                        <IconButton
                          type="submit"
                          variant="signal"
                          disabled={
                            anonDrop.busy ||
                            !anonDrop.textBody.trim() ||
                            turnstileBlocked
                          }
                          icon={
                            anonDrop.busy ? (
                              <Loader2
                                className="h-4 w-4 animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <ArrowUp className="h-4 w-4" aria-hidden="true" />
                            )
                          }
                          label="임시 코드 생성"
                        />
                      </div>
                    </form>
                  )}

                  {turnstileRequired && (
                    <TurnstileWidget
                      siteKey={turnstileSiteKey}
                      resetSignal={anonDrop.turnstileResetSignal}
                      onTokenChange={anonDrop.setTurnstileToken}
                    />
                  )}

                  {anonDrop.error && (
                    <div
                      role="alert"
                      className="inline-flex items-center gap-1.5 self-start rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs text-[var(--state-err)]"
                    >
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{anonDrop.error}</span>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Right Pane: Receive / 6-Slot Code */}
            <section
              className={cn(
                "flex min-h-[340px] flex-col justify-center p-6",
                mobilePane !== "receive" && "hidden md:flex",
              )}
            >
              {!receive.redeemed ? (
                <form
                  onSubmit={handleReceiveSubmit}
                  className="flex flex-1 flex-col items-center justify-center gap-5"
                >
                  <ArrowDownToLine
                    className="h-6 w-6 text-[var(--ink-muted)]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />

                  <CodeSlotInput
                    value={receive.code}
                    onChange={receive.setCode}
                    onSubmit={() => void receive.submit()}
                    disabled={receive.loading}
                  />

                  {receive.pinRequired ? (
                    <div className="flex w-full max-w-[272px] items-center gap-2">
                      <div className="flex h-10 flex-1 items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/60 px-3 focus-within:border-[var(--accent-signal)] focus-within:bg-white">
                        <Lock
                          className="h-4 w-4 shrink-0 text-[var(--ink-muted)]"
                          aria-hidden="true"
                        />
                        <input
                          type="password"
                          inputMode="numeric"
                          pattern="\d{4,8}"
                          maxLength={8}
                          value={receive.pin}
                          onChange={(event) => receive.setPin(event.target.value)}
                          placeholder="••••"
                          aria-label="공유 코드 PIN"
                          className="min-w-0 flex-1 bg-transparent font-mono text-sm tracking-[0.2em] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
                        />
                      </div>
                      <IconButton
                        type="submit"
                        variant="signal"
                        disabled={receive.loading || !receive.pin.trim()}
                        icon={
                          receive.loading ? (
                            <Loader2
                              className="h-4 w-4 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <Unlock className="h-4 w-4" aria-hidden="true" />
                          )
                        }
                        label="PIN 확인"
                        className="h-10 w-10"
                      />
                    </div>
                  ) : (
                    <button
                      type="submit"
                      disabled={receive.loading || receive.code.length !== 6}
                      aria-label="코드로 받기"
                      title="코드로 받기"
                      className="inline-flex h-11 w-full max-w-[272px] items-center justify-center rounded-xl bg-[var(--accent-signal)] text-white transition-colors hover:bg-[var(--accent-signal-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)] disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      {receive.loading ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  )}

                  {receive.error && (
                    <div
                      role="alert"
                      className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs text-[var(--state-err)]"
                    >
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{receive.error}</span>
                    </div>
                  )}
                </form>
              ) : (
                <div className="flex flex-1 flex-col justify-between gap-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                      {formatBytes(receive.redeemed.sizeBytes)}
                    </span>
                    <IconButton
                      variant="ghost"
                      icon={<X className="h-4 w-4" aria-hidden="true" />}
                      label="받은 항목 닫기"
                      onClick={receive.reset}
                    />
                  </div>

                  {receive.redeemed.kind === "text" ? (
                    <div className="flex flex-1 flex-col gap-3">
                      <pre className="max-h-52 flex-1 overflow-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/55 p-3 font-sans text-sm leading-relaxed whitespace-pre-wrap break-words text-[var(--ink-primary)]">
                        {receive.redeemed.textBody}
                      </pre>
                      <button
                        type="button"
                        onClick={() => void receive.copyRedeemedText()}
                        aria-label={receive.copied ? "복사됨" : "텍스트 복사"}
                        title={receive.copied ? "복사됨" : "텍스트 복사"}
                        className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-[var(--accent-signal)] text-white transition-colors hover:bg-[var(--accent-signal-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]"
                      >
                        {receive.copied ? (
                          <Check className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Copy className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  ) : receive.redeemed.isInlinePreview &&
                    receive.redeemed.previewUrl ? (
                    <div className="flex flex-1 flex-col items-center justify-center gap-3">
                      <div className="relative flex w-full items-center justify-center overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2">
                        <img
                          src={receive.redeemed.previewUrl}
                          alt={receive.redeemed.fileName ?? "preview"}
                          className="max-h-48 w-full rounded-lg object-contain"
                        />
                        {receive.redeemed.downloadUrl && (
                          <a
                            href={receive.redeemed.downloadUrl}
                            download={receive.redeemed.fileName ?? undefined}
                            aria-label="다운로드"
                            title="다운로드"
                            className="absolute right-2.5 bottom-2.5 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--accent-signal)] text-white shadow-sm transition-colors hover:bg-[var(--accent-signal-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]"
                          >
                            <Download className="h-4 w-4" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                      {receive.redeemed.fileName && (
                        <span className="max-w-full truncate text-xs text-[var(--ink-secondary)]">
                          {receive.redeemed.fileName}
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-1 flex-col items-center justify-center gap-4">
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--bg-well)] text-[var(--ink-secondary)]">
                        <FileKindIcon
                          mimeType={receive.redeemed.mimeType}
                          fileName={receive.redeemed.fileName}
                          className="h-6 w-6"
                        />
                      </div>
                      <div className="max-w-full text-center">
                        <p className="truncate text-sm font-medium text-[var(--ink-primary)]">
                          {receive.redeemed.fileName ?? "file"}
                        </p>
                      </div>
                      {receive.redeemed.downloadUrl && (
                        <a
                          href={receive.redeemed.downloadUrl}
                          download={receive.redeemed.fileName ?? undefined}
                          aria-label="파일 다운로드"
                          title="파일 다운로드"
                          className="inline-flex h-10 w-full max-w-[240px] items-center justify-center rounded-xl bg-[var(--accent-signal)] text-white transition-colors hover:bg-[var(--accent-signal-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-signal)]"
                        >
                          <Download className="h-4 w-4" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
