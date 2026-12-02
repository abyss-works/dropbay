"use client";

import { Check, Copy, KeyRound, Link2, Lock, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { ItemDto } from "@/domain/schemas";
import { formatRemainingTime } from "@/features/clipboard/model/formatters";
import {
  formatDownloadQuota,
  formatShareCodeDisplay,
  type LinkTtlPreset,
} from "@/features/share/model/shareFormatters";
import { useShareModal } from "@/features/share/service/useShareModal";
import { IconButton } from "../ui/IconButton";

type ShareModalProps = {
  item: ItemDto | null;
  onClose: () => void;
};

/**
 * Modal for creating, viewing, and revoking 6-digit codes and public share links.
 */
export function ShareModal({ item, onClose }: ShareModalProps) {
  const {
    shares,
    loading,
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
  const [maxDownloadsInput, setMaxDownloadsInput] = useState<string>("");
  const [pinInput, setPinInput] = useState<string>("");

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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="항목 공유"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-5 shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-neutral-900">공유 설정</h2>
            <p className="truncate text-xs text-neutral-500">
              {item.kind === "text"
                ? item.textBody?.slice(0, 40) || "텍스트"
                : item.fileName || "파일"}
            </p>
          </div>
          <IconButton
            icon={<X className="h-4 w-4" aria-hidden="true" />}
            label="공유 창 닫기"
            onClick={onClose}
          />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl bg-neutral-100 p-1">
          <button
            type="button"
            onClick={() => setTab("code")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors ${
              tab === "code"
                ? "bg-white text-neutral-900 shadow-2xs"
                : "text-neutral-500 hover:text-neutral-800"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            6자리 코드
          </button>
          <button
            type="button"
            onClick={() => setTab("link")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors ${
              tab === "link"
                ? "bg-white text-neutral-900 shadow-2xs"
                : "text-neutral-500 hover:text-neutral-800"
            }`}
          >
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            공유 링크
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
          {tab === "link" && (
            <div>
              <span className="mb-1.5 block text-xs font-medium text-neutral-700">
                유효 기간
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(["1h", "24h", "7d"] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTtlPreset(preset)}
                    className={`rounded-lg border px-2 py-1.5 text-xs font-medium ${
                      ttlPreset === preset
                        ? "border-neutral-900 bg-neutral-900 text-white"
                        : "border-neutral-200 text-neutral-600 hover:bg-neutral-50"
                    }`}
                  >
                    {preset === "1h" ? "1시간" : preset === "24h" ? "24시간" : "7일"}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="mb-1 block text-xs text-neutral-600">
                최대 횟수 (선택)
              </span>
              <input
                type="number"
                min={1}
                max={1000}
                placeholder="무제한"
                value={maxDownloadsInput}
                onChange={(e) => setMaxDownloadsInput(e.target.value)}
                className="w-full rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs text-neutral-900 focus:border-neutral-400 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-neutral-600">
                PIN 4~8자리 (선택)
              </span>
              <input
                type="password"
                inputMode="numeric"
                pattern="\d{4,8}"
                maxLength={8}
                placeholder="미설정"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                className="w-full rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs text-neutral-900 focus:border-neutral-400 focus:outline-none"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={creating}
            className="w-full rounded-xl bg-neutral-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-neutral-800 disabled:opacity-50"
          >
            {creating
              ? "생성 중..."
              : tab === "code"
                ? "6자리 코드 생성 (10분 유효)"
                : "공유 링크 생성"}
          </button>
        </form>

        {createdShare && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
            <p className="text-[11px] font-medium text-emerald-800">
              {createdShare.mode === "code"
                ? "공유 코드가 생성되었습니다"
                : "공유 링크가 생성되었습니다"}
            </p>
            {createdShare.code && (
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span className="font-mono text-lg font-bold tracking-widest text-emerald-950">
                  {formatShareCodeDisplay(createdShare.code)}
                </span>
                <button
                  type="button"
                  onClick={() => void copyValue("created", createdShare.code ?? "")}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                >
                  {copiedKey === "created" ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  복사
                </button>
              </div>
            )}
            {createdShare.shareUrl && (
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span className="truncate text-xs text-emerald-900">
                  {createdShare.shareUrl}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void copyValue("created", createdShare.shareUrl ?? "")
                  }
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                >
                  {copiedKey === "created" ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  복사
                </button>
              </div>
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="mt-3 text-xs text-rose-600">
            {error}
          </p>
        )}

        <div className="mt-4 border-t border-neutral-100 pt-3">
          <h3 className="mb-2 text-xs font-medium text-neutral-600">
            활성 공유 ({shares.length})
          </h3>
          {loading ? (
            <p className="text-xs text-neutral-400">불러오는 중...</p>
          ) : shares.length === 0 ? (
            <p className="text-xs text-neutral-400">활성 공유가 없습니다.</p>
          ) : (
            <ul className="max-h-40 space-y-1.5 overflow-y-auto">
              {shares.map((share) => (
                <li
                  key={share.id}
                  className="flex items-center justify-between rounded-lg border border-neutral-100 bg-neutral-50 px-2.5 py-1.5 text-xs"
                >
                  <div className="flex items-center gap-2 text-neutral-700">
                    {share.mode === "code" ? (
                      <KeyRound className="h-3.5 w-3.5 text-neutral-500" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5 text-neutral-500" />
                    )}
                    <span>{share.mode === "code" ? "코드" : "링크"}</span>
                    {share.hasPin && (
                      <Lock
                        className="h-3 w-3 text-amber-600"
                        aria-label="PIN 보호"
                      />
                    )}
                    <span className="text-[11px] text-neutral-400">
                      {formatDownloadQuota(share.downloadCount, share.maxDownloads)} ·{" "}
                      {formatRemainingTime(share.expiresAt)}
                    </span>
                  </div>
                  <IconButton
                    icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                    label="공유 철회"
                    tone="danger"
                    onClick={() => void revokeShare(share.id)}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
