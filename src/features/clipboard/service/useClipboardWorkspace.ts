"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LIMITS, getUtf8ByteLength } from "@/domain/limits";
import type { ItemDto } from "@/domain/schemas";
import {
  authClient,
  browserClipboard,
  httpClipboardApi,
  type RealtimeConnectionStatus,
} from "@/platform/api";
import { mergeRealtimeEvent } from "../model/formatters";

export function useAuthActions() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signInWithGoogle = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await authClient.signInWithGoogle();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "로그인 중 오류가 발생했습니다.",
      );
      setBusy(false);
    }
  }, []);

  const signInDev = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await authClient.signInDev();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "테스트 로그인에 실패했습니다.",
      );
      setBusy(false);
    }
  }, []);

  return { busy, error, signInWithGoogle, signInDev };
}

export function useClipboardWorkspace() {
  const [items, setItems] = useState<ItemDto[]>([]);
  const [usedBytes, setUsedBytes] = useState(0);
  const [quotaBytes, setQuotaBytes] = useState<number>(
    LIMITS.AUTH_ACCOUNT_QUOTA_BYTES,
  );
  const [loading, setLoading] = useState(true);
  const [connectionStatus, setConnectionStatus] =
    useState<RealtimeConnectionStatus>("connecting");
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadingName, setUploadingName] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedItemId, setCopiedItemId] = useState<string | null>(null);

  const uploadAbortRef = useRef<AbortController | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshItems = useCallback(async () => {
    try {
      const data = await httpClipboardApi.listItems();
      setItems(data.items);
      setUsedBytes(data.usedBytes);
      setQuotaBytes(data.quotaBytes);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "목록을 불러오지 못했습니다.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshItems();

    const unsubscribe = httpClipboardApi.subscribeEvents({
      onStatusChange: setConnectionStatus,
      onEvent: (event) => {
        if (event.type === "resync") {
          void refreshItems();
          return;
        }
        setItems((prev) => mergeRealtimeEvent(prev, event));
        setUsedBytes(event.usedBytes);
      },
    });

    return () => {
      unsubscribe();
      uploadAbortRef.current?.abort();
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, [refreshItems]);

  const submitText = useCallback(async (rawText: string): Promise<boolean> => {
    const text = rawText.trim();
    if (!text) {
      return false;
    }

    if (getUtf8ByteLength(text) > LIMITS.AUTH_TEXT_MAX_BYTES) {
      setErrorMessage("텍스트는 100KB 이하만 전송할 수 있습니다.");
      return false;
    }

    setErrorMessage(null);
    try {
      const result = await httpClipboardApi.createTextItem(text);
      setItems((prev) =>
        mergeRealtimeEvent(prev, {
          type: "item.created",
          item: result.item,
          usedBytes: result.usedBytes,
        }),
      );
      setUsedBytes(result.usedBytes);
      return true;
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "텍스트 전송에 실패했습니다.",
      );
      return false;
    }
  }, []);

  const uploadFiles = useCallback(async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) {
      return;
    }

    setErrorMessage(null);

    for (const file of files) {
      if (file.size <= 0) {
        setErrorMessage("빈 파일은 업로드할 수 없습니다.");
        continue;
      }
      if (file.size > LIMITS.AUTH_FILE_MAX_BYTES) {
        setErrorMessage("파일 크기는 최대 2GB까지 지원합니다.");
        continue;
      }

      const controller = new AbortController();
      uploadAbortRef.current = controller;
      setUploadingName(file.name || "file");
      setUploadProgress(0);

      try {
        const result = await httpClipboardApi.uploadFile(file, {
          onProgress: setUploadProgress,
          signal: controller.signal,
        });
        setItems((prev) =>
          mergeRealtimeEvent(prev, {
            type: "item.created",
            item: result.item,
            usedBytes: result.usedBytes,
          }),
        );
        setUsedBytes(result.usedBytes);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          setErrorMessage("업로드가 취소되었습니다.");
          break;
        }
        setErrorMessage(
          err instanceof Error ? err.message : "파일 업로드에 실패했습니다.",
        );
      } finally {
        uploadAbortRef.current = null;
        setUploadingName(null);
        setUploadProgress(null);
      }
    }
  }, []);

  const cancelUpload = useCallback(() => {
    uploadAbortRef.current?.abort();
  }, []);

  const deleteItem = useCallback(async (itemId: string) => {
    setErrorMessage(null);
    try {
      const result = await httpClipboardApi.deleteItem(itemId);
      setItems((prev) =>
        mergeRealtimeEvent(prev, {
          type: "item.deleted",
          itemId: result.itemId,
          usedBytes: result.usedBytes,
        }),
      );
      setUsedBytes(result.usedBytes);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "삭제에 실패했습니다.",
      );
    }
  }, []);

  const copyItemText = useCallback(async (item: ItemDto) => {
    if (!item.textBody) {
      return;
    }
    const ok = await browserClipboard.copyText(item.textBody);
    if (!ok) {
      setErrorMessage("클립보드 복사에 실패했습니다.");
      return;
    }
    setCopiedItemId(item.id);
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = setTimeout(() => {
      setCopiedItemId(null);
    }, 1500);
  }, []);

  const downloadItem = useCallback(async (itemId: string) => {
    setErrorMessage(null);
    try {
      const { url } = await httpClipboardApi.getDownloadUrl(itemId, false);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "다운로드 URL 생성에 실패했습니다.",
      );
    }
  }, []);

  const getPreviewUrl = useCallback(
    async (itemId: string): Promise<string | null> => {
      try {
        const { url } = await httpClipboardApi.getDownloadUrl(itemId, true);
        return url;
      } catch {
        return null;
      }
    },
    [],
  );

  const pasteFromClipboard = useCallback(async () => {
    const text = await browserClipboard.readText();
    if (!text) {
      setErrorMessage("클립보드에서 텍스트를 읽을 수 없습니다. 입력창에 직접 붙여넣어 주세요.");
      return;
    }
    await submitText(text);
  }, [submitText]);

  const signOut = useCallback(async () => {
    await authClient.signOut();
  }, []);

  const clearError = useCallback(() => {
    setErrorMessage(null);
  }, []);

  return {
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
    getPreviewUrl,
    pasteFromClipboard,
    signOut,
    clearError,
  };
}
