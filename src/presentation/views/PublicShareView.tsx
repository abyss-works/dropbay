"use client";

import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileIcon,
  Lock,
  Share2,
} from "lucide-react";
import type { FormEvent } from "react";
import type { PublicShareMetaDto } from "@/domain/schemas";
import {
  formatBytes,
  formatRemainingTime,
} from "@/features/clipboard/model/formatters";
import { formatPublicShareStatusMessage } from "@/features/share/model/shareFormatters";
import { usePublicLinkReceive } from "@/features/share/service/usePublicReceive";

type PublicShareViewProps = {
  token: string;
  initialMeta: PublicShareMetaDto;
};

/**
 * Minimal public receiver view for `/s/[token]` links.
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

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-between px-6 py-10">
      <header className="flex items-center justify-between border-b border-neutral-200 pb-4">
        <a href="/" className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-neutral-900 text-white">
            <Share2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-neutral-900">
            dropbay
          </span>
        </a>
        {initialMeta.expiresAt && initialMeta.status === "active" && (
          <span className="text-xs text-neutral-400">
            {formatRemainingTime(initialMeta.expiresAt)}
          </span>
        )}
      </header>

      <section className="my-8 flex-1">
        {initialMeta.status !== "active" ? (
          <div className="rounded-2xl border border-neutral-200 bg-white p-6 text-center shadow-xs">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-neutral-100 text-neutral-500">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
            </div>
            <h1 className="text-sm font-semibold text-neutral-900">
              {formatPublicShareStatusMessage(initialMeta.status)}
            </h1>
            <a
              href="/"
              className="mt-4 inline-flex items-center justify-center rounded-xl bg-neutral-900 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800"
            >
              홈으로 이동
            </a>
          </div>
        ) : !redeemed && initialMeta.requiresPin ? (
          <form
            onSubmit={handlePinSubmit}
            className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs"
          >
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </div>
            <h1 className="text-center text-sm font-semibold text-neutral-900">
              PIN 보호된 공유 항목
            </h1>
            <p className="mt-1 text-center text-xs text-neutral-500">
              내용을 확인하려면 4~8자리 PIN을 입력하세요.
            </p>
            <input
              type="password"
              inputMode="numeric"
              pattern="\d{4,8}"
              maxLength={8}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="PIN 입력"
              aria-label="공유 PIN 입력"
              className="mt-4 w-full rounded-xl border border-neutral-200 px-3 py-2 text-center text-sm tracking-widest text-neutral-900 focus:border-neutral-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !pin.trim()}
              className="mt-3 w-full rounded-xl bg-neutral-900 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
            >
              {loading ? "확인 중..." : "잠금 해제"}
            </button>
            {error && (
              <p role="alert" className="mt-3 text-center text-xs text-rose-600">
                {error}
              </p>
            )}
          </form>
        ) : loading && !redeemed ? (
          <div className="rounded-2xl border border-neutral-200 bg-white p-8 text-center text-xs text-neutral-500">
            공유 항목을 불러오는 중...
          </div>
        ) : error && !redeemed ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center">
            <p role="alert" className="text-xs text-rose-700">
              {error}
            </p>
            <a
              href="/"
              className="mt-4 inline-flex rounded-xl bg-neutral-900 px-4 py-2 text-xs font-medium text-white"
            >
              홈으로 이동
            </a>
          </div>
        ) : redeemed ? (
          <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs">
            {redeemed.kind === "text" ? (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-neutral-500">
                    텍스트 ({formatBytes(redeemed.sizeBytes)})
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyRedeemedText()}
                    className="inline-flex items-center gap-1 rounded-lg bg-neutral-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-neutral-800"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {copied ? "복사됨" : "복사"}
                  </button>
                </div>
                <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-neutral-50 p-3 text-sm text-neutral-900">
                  {redeemed.textBody}
                </pre>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-600">
                    <FileIcon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-neutral-900">
                      {redeemed.fileName ?? "파일"}
                    </p>
                    <p className="text-xs text-neutral-500">
                      {formatBytes(redeemed.sizeBytes)}
                    </p>
                  </div>
                </div>

                {redeemed.isInlinePreview && redeemed.previewUrl && (
                  <img
                    src={redeemed.previewUrl}
                    alt={redeemed.fileName ?? "미리보기"}
                    className="max-h-72 w-full rounded-xl border border-neutral-100 object-contain"
                  />
                )}

                {redeemed.downloadUrl && (
                  <a
                    href={redeemed.downloadUrl}
                    download={redeemed.fileName ?? undefined}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-neutral-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-neutral-800"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    파일 다운로드
                  </a>
                )}
              </div>
            )}
          </div>
        ) : null}
      </section>

      <footer className="border-t border-neutral-200 pt-4 text-center text-xs text-neutral-400">
        dropbay
      </footer>
    </main>
  );
}
