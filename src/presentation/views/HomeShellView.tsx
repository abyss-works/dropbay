"use client";

import {
  Check,
  Copy,
  Download,
  FileUp,
  KeyRound,
  LogIn,
  Send,
  Share2,
  X,
} from "lucide-react";
import { useRef, type FormEvent } from "react";
import { formatBytes } from "@/features/clipboard/model/formatters";
import { useAuthActions } from "@/features/clipboard/service/useClipboardWorkspace";
import { formatShareCodeDisplay } from "@/features/share/model/shareFormatters";
import { useAnonDrop } from "@/features/share/service/useAnonDrop";
import { useCodeReceive } from "@/features/share/service/usePublicReceive";
import { TurnstileWidget } from "../components/TurnstileWidget";
import { ProgressBar } from "../ui/ProgressBar";

type HomeShellViewProps = {
  googleAuthEnabled: boolean;
  devAuthEnabled: boolean;
  turnstileSiteKey: string;
};

/**
 * Unauthenticated entry view with login gate, 6-digit code receiver, and temporary anon drop.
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleReceiveSubmit = (event: FormEvent) => {
    event.preventDefault();
    void receive.submit();
  };

  const handleAnonTextSubmit = (event: FormEvent) => {
    event.preventDefault();
    void anonDrop.submitText();
  };

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-between px-6 py-10">
      <header className="flex items-center justify-between border-b border-neutral-200 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-neutral-900 text-white">
            <Share2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight text-neutral-900">
              dropbay
            </h1>
            <p className="text-xs text-neutral-500">내 기기 클립보드 · 파일 전송</p>
          </div>
        </div>
      </header>

      <section className="my-8 space-y-4">
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-neutral-700" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-neutral-900">
              6자리 코드로 받기
            </h2>
          </div>

          {!receive.redeemed ? (
            <form onSubmit={handleReceiveSubmit} className="space-y-2.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="text"
                  maxLength={7}
                  value={receive.code}
                  onChange={(e) => receive.setCode(e.target.value)}
                  placeholder="예: 123456"
                  aria-label="6자리 공유 코드"
                  className="min-w-0 flex-1 rounded-xl border border-neutral-200 px-3 py-2 font-mono text-sm tracking-widest text-neutral-900 placeholder:font-sans placeholder:tracking-normal focus:border-neutral-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={receive.loading || receive.code.length !== 6}
                  className="shrink-0 rounded-xl bg-neutral-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-neutral-800 disabled:opacity-50"
                >
                  {receive.loading ? "확인 중" : "받기"}
                </button>
              </div>

              {receive.pinRequired && (
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4,8}"
                  maxLength={8}
                  value={receive.pin}
                  onChange={(e) => receive.setPin(e.target.value)}
                  placeholder="PIN 4~8자리 입력"
                  aria-label="공유 코드 PIN"
                  className="w-full rounded-xl border border-amber-300 bg-amber-50/50 px-3 py-2 text-xs text-neutral-900 focus:border-amber-500 focus:outline-none"
                />
              )}

              {receive.error && (
                <p role="alert" className="text-xs text-rose-600">
                  {receive.error}
                </p>
              )}
            </form>
          ) : (
            <div className="space-y-3 rounded-xl border border-neutral-100 bg-neutral-50 p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-neutral-500">
                  {receive.redeemed.kind === "text"
                    ? `텍스트 · ${formatBytes(receive.redeemed.sizeBytes)}`
                    : `${receive.redeemed.fileName ?? "파일"} · ${formatBytes(receive.redeemed.sizeBytes)}`}
                </span>
                <button
                  type="button"
                  onClick={receive.reset}
                  aria-label="받은 항목 닫기"
                  className="rounded p-1 text-neutral-400 hover:bg-neutral-200 hover:text-neutral-700"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              {receive.redeemed.kind === "text" ? (
                <div className="space-y-2">
                  <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white p-2.5 text-xs text-neutral-900">
                    {receive.redeemed.textBody}
                  </pre>
                  <button
                    type="button"
                    onClick={() => void receive.copyRedeemedText()}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800"
                  >
                    {receive.copied ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {receive.copied ? "복사됨" : "텍스트 복사"}
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {receive.redeemed.isInlinePreview &&
                    receive.redeemed.previewUrl && (
                      <img
                        src={receive.redeemed.previewUrl}
                        alt={receive.redeemed.fileName ?? "미리보기"}
                        className="max-h-48 w-full rounded-lg border border-neutral-200 bg-white object-contain"
                      />
                    )}
                  {receive.redeemed.downloadUrl && (
                    <a
                      href={receive.redeemed.downloadUrl}
                      download={receive.redeemed.fileName ?? undefined}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-neutral-900 px-3 py-2 text-xs font-medium text-white hover:bg-neutral-800"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      파일 다운로드
                    </a>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-neutral-900">
              비로그인 임시 보내기
            </h2>
            <span className="text-[11px] text-neutral-400">10분 유효</span>
          </div>

          {anonDrop.result ? (
            <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-emerald-800">
                  공유 코드가 발급되었습니다
                </span>
                <button
                  type="button"
                  onClick={anonDrop.reset}
                  aria-label="임시 전송 결과 닫기"
                  className="rounded p-1 text-emerald-700 hover:bg-emerald-100"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-xl font-bold tracking-widest text-emerald-950">
                  {formatShareCodeDisplay(anonDrop.result.code)}
                </span>
                <button
                  type="button"
                  onClick={() => void anonDrop.copyCode()}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                >
                  {anonDrop.copied ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {anonDrop.copied ? "복사됨" : "복사"}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-neutral-100 p-1">
                <button
                  type="button"
                  onClick={() => anonDrop.setMode("text")}
                  className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                    anonDrop.mode === "text"
                      ? "bg-white text-neutral-900 shadow-2xs"
                      : "text-neutral-500 hover:text-neutral-800"
                  }`}
                >
                  텍스트 (최대 20KB)
                </button>
                <button
                  type="button"
                  onClick={() => anonDrop.setMode("file")}
                  className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                    anonDrop.mode === "file"
                      ? "bg-white text-neutral-900 shadow-2xs"
                      : "text-neutral-500 hover:text-neutral-800"
                  }`}
                >
                  파일 (최대 20MB)
                </button>
              </div>

              {anonDrop.mode === "text" ? (
                <form onSubmit={handleAnonTextSubmit} className="space-y-2">
                  <textarea
                    rows={3}
                    value={anonDrop.textBody}
                    onChange={(e) => anonDrop.setTextBody(e.target.value)}
                    placeholder="임시로 보낼 텍스트를 입력하세요"
                    aria-label="비로그인 임시 텍스트"
                    className="w-full resize-none rounded-xl border border-neutral-200 p-2.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={
                      anonDrop.busy ||
                      !anonDrop.textBody.trim() ||
                      (turnstileRequired && !anonDrop.turnstileToken)
                    }
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-neutral-900 px-3 py-2 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    {anonDrop.busy ? "생성 중..." : "코드 생성"}
                  </button>
                </form>
              ) : (
                <div className="space-y-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        void anonDrop.submitFile(file);
                        e.target.value = "";
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={
                      anonDrop.busy ||
                      (turnstileRequired && !anonDrop.turnstileToken)
                    }
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-neutral-300 bg-neutral-50 px-4 py-4 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
                  >
                    <FileUp className="h-4 w-4" aria-hidden="true" />
                    {anonDrop.busy ? "업로드 중..." : "파일 선택 (최대 20MB)"}
                  </button>

                  {anonDrop.uploadProgress !== null && (
                    <div className="flex items-center gap-2">
                      <div className="flex-1">
                        <ProgressBar percent={anonDrop.uploadProgress} />
                      </div>
                      <button
                        type="button"
                        onClick={anonDrop.cancelUpload}
                        className="text-xs text-neutral-500 hover:text-neutral-800"
                      >
                        취소
                      </button>
                    </div>
                  )}
                </div>
              )}

              {turnstileRequired && (
                <TurnstileWidget
                  siteKey={turnstileSiteKey}
                  resetSignal={anonDrop.turnstileResetSignal}
                  onTokenChange={anonDrop.setTurnstileToken}
                />
              )}

              {anonDrop.error && (
                <p role="alert" className="text-xs text-rose-600">
                  {anonDrop.error}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-5 text-center shadow-xs">
          <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700">
            <LogIn className="h-4 w-4" aria-hidden="true" />
          </div>
          <h2 className="text-sm font-semibold text-neutral-900">
            로그인하여 기기 간 클립보드 동기화
          </h2>

          <div className="mt-4 space-y-2">
            {googleAuthEnabled ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void signInWithGoogle()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 disabled:opacity-50"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Google로 계속하기
              </button>
            ) : (
              <p className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-500">
                Google OAuth 설정이 아직 구성되지 않았습니다.
              </p>
            )}

            {devAuthEnabled && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void signInDev()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 py-2 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 disabled:opacity-50"
              >
                테스트 세션으로 로그인
              </button>
            )}
          </div>

          {error && (
            <p role="alert" className="mt-3 text-xs text-rose-600">
              {error}
            </p>
          )}
        </div>
      </section>

      <footer className="border-t border-neutral-200 pt-4 text-center text-xs text-neutral-400">
        dropbay
      </footer>
    </main>
  );
}
