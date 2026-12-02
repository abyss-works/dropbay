"use client";

import { KeyRound, LogIn, Share2 } from "lucide-react";
import { useAuthActions } from "@/features/clipboard/service/useClipboardWorkspace";

type HomeShellViewProps = {
  googleAuthEnabled: boolean;
  devAuthEnabled: boolean;
};

/**
 * Minimal authentication gate shown to unauthenticated visitors.
 */
export function HomeShellView({
  googleAuthEnabled,
  devAuthEnabled,
}: HomeShellViewProps) {
  const { busy, error, signInWithGoogle, signInDev } = useAuthActions();

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-between px-6 py-12">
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

      <section className="my-10 space-y-4">
        <div className="rounded-2xl border border-neutral-200 bg-white p-6 text-center shadow-xs">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700">
            <LogIn className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="text-sm font-semibold text-neutral-900">
            로그인하여 기기 간 클립보드 동기화
          </h2>

          <div className="mt-5 space-y-2.5">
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
              <p className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2.5 text-xs text-neutral-500">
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

        <div className="rounded-2xl border border-neutral-200 bg-neutral-50/70 p-4">
          <div className="flex items-center justify-between text-xs text-neutral-500">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              공유 코드 받기
            </span>
            <span>3단계 준비 중</span>
          </div>
        </div>
      </section>

      <footer className="border-t border-neutral-200 pt-4 text-center text-xs text-neutral-400">
        dropbay
      </footer>
    </main>
  );
}
