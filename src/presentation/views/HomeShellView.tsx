import { ClipboardPaste, FileUp, KeyRound, Share2 } from "lucide-react";

/**
 * Minimal icon-centric shell for Slice 1.
 * Unwired interactive actions are explicitly marked as Slice 2 pending.
 */
export function HomeShellView() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-between px-6 py-12">
      <header className="flex items-center justify-between border-b border-neutral-200 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-neutral-900 text-white">
            <Share2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-neutral-900">
              dropbay
            </h1>
            <p className="text-xs text-neutral-500">
              빠른 클립보드·파일 전송
            </p>
          </div>
        </div>
        <span className="rounded-full border border-neutral-200 bg-neutral-50 px-3 py-1 text-xs font-medium text-neutral-600">
          기본 골격 준비됨
        </span>
      </header>

      <section className="my-10 space-y-6">
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50/70 p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-white shadow-xs">
            <ClipboardPaste
              className="h-6 w-6 text-neutral-700"
              aria-hidden="true"
            />
          </div>
          <h2 className="text-base font-medium text-neutral-900">
            텍스트 붙여넣기 또는 파일 올리기
          </h2>
          <p className="mt-1 text-sm text-neutral-500">
            업로드·실시간 동기화 기능은 2단계 준비 중입니다.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled
              aria-disabled="true"
              className="inline-flex cursor-not-allowed items-center gap-2 rounded-lg border border-neutral-200 bg-white px-4 py-2 text-sm font-medium text-neutral-400"
            >
              <FileUp className="h-4 w-4" aria-hidden="true" />
              파일 선택 (2단계 준비 중)
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-6">
          <div className="flex items-center gap-2 text-sm font-medium text-neutral-800">
            <KeyRound className="h-4 w-4 text-neutral-500" aria-hidden="true" />
            6자리 코드로 받기
          </div>
          <div className="mt-3 flex gap-2">
            <input
              type="text"
              disabled
              aria-label="6자리 공유 코드"
              placeholder="2단계 준비 중"
              className="w-full cursor-not-allowed rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2 text-sm text-neutral-400"
            />
            <button
              type="button"
              disabled
              aria-disabled="true"
              className="shrink-0 cursor-not-allowed rounded-lg bg-neutral-200 px-4 py-2 text-sm font-medium text-neutral-500"
            >
              열기 (2단계 준비 중)
            </button>
          </div>
        </div>
      </section>

      <footer className="border-t border-neutral-200 pt-4 text-xs text-neutral-500">
        dropbay · 상태 확인: <code className="font-mono">/api/health</code>
      </footer>
    </main>
  );
}
