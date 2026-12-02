"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CreatedShareDto, ShareSummaryDto } from "@/domain/schemas";
import { browserClipboard, httpShareApi } from "@/platform/api";
import { ttlPresetToSeconds, type LinkTtlPreset } from "../model/shareFormatters";

export function useShareModal(itemId: string | null) {
  const [shares, setShares] = useState<ShareSummaryDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdShare, setCreatedShare] = useState<CreatedShareDto | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadShares = useCallback(async (targetItemId: string) => {
    setLoading(true);
    setError(null);
    try {
      const list = await httpShareApi.listItemShares(targetItemId);
      setShares(list);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "공유 목록을 불러오지 못했습니다.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setCreatedShare(null);
    setError(null);
    if (itemId) {
      void loadShares(itemId);
    } else {
      setShares([]);
    }
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, [itemId, loadShares]);

  const createCodeShare = useCallback(
    async (params: { maxDownloads?: number | null; pin?: string | null }) => {
      if (!itemId) return;
      setCreating(true);
      setError(null);
      try {
        const created = await httpShareApi.createShare({
          itemId,
          mode: "code",
          maxDownloads: params.maxDownloads ?? null,
          pin: params.pin || null,
        });
        setCreatedShare(created);
        setShares((prev) => [created, ...prev]);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "공유 코드 생성에 실패했습니다.",
        );
      } finally {
        setCreating(false);
      }
    },
    [itemId],
  );

  const createLinkShare = useCallback(
    async (params: {
      ttlPreset: LinkTtlPreset;
      maxDownloads?: number | null;
      pin?: string | null;
    }) => {
      if (!itemId) return;
      setCreating(true);
      setError(null);
      try {
        const created = await httpShareApi.createShare({
          itemId,
          mode: "link",
          ttlSeconds: ttlPresetToSeconds(params.ttlPreset),
          maxDownloads: params.maxDownloads ?? null,
          pin: params.pin || null,
        });
        setCreatedShare(created);
        setShares((prev) => [created, ...prev]);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "공유 링크 생성에 실패했습니다.",
        );
      } finally {
        setCreating(false);
      }
    },
    [itemId],
  );

  const revokeShare = useCallback(async (shareId: string) => {
    setError(null);
    try {
      await httpShareApi.revokeShare(shareId);
      setShares((prev) => prev.filter((item) => item.id !== shareId));
      setCreatedShare((prev) => (prev?.id === shareId ? null : prev));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "공유 철회에 실패했습니다.",
      );
    }
  }, []);

  const copyValue = useCallback(async (key: string, value: string) => {
    const ok = await browserClipboard.copyText(value);
    if (!ok) {
      setError("클립보드 복사에 실패했습니다.");
      return;
    }
    setCopiedKey(key);
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = setTimeout(() => {
      setCopiedKey(null);
    }, 1500);
  }, []);

  return {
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
  };
}
