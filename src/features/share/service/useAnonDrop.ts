"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LIMITS, getUtf8ByteLength } from "@/domain/limits";
import {
  browserClipboard,
  httpShareApi,
  type AnonDropResult,
} from "@/platform/api";

export function useAnonDrop(options?: { requireTurnstile?: boolean }) {
  const requireTurnstile = options?.requireTurnstile ?? false;
  const [mode, setMode] = useState<"text" | "file">("text");
  const [textBody, setTextBody] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnonDropResult | null>(null);
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const submitText = useCallback(async () => {
    const trimmed = textBody.trim();
    if (!trimmed) {
      setError("전송할 텍스트를 입력해 주세요.");
      return;
    }
    if (getUtf8ByteLength(trimmed) > LIMITS.ANON_TEXT_MAX_BYTES) {
      setError("비로그인 텍스트는 최대 20KB까지 전송할 수 있습니다.");
      return;
    }
    if (requireTurnstile && !turnstileToken) {
      setError("봇 검증을 완료한 뒤 다시 시도해 주세요.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const created = await httpShareApi.createAnonTextDrop(
        trimmed,
        turnstileToken ?? undefined,
      );
      setResult(created);
      setTextBody("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "임시 텍스트 전송에 실패했습니다.",
      );
    } finally {
      setBusy(false);
      if (requireTurnstile) {
        setTurnstileToken(null);
        setTurnstileResetSignal((prev) => prev + 1);
      }
    }
  }, [requireTurnstile, textBody, turnstileToken]);

  const submitFile = useCallback(
    async (file: File) => {
      if (file.size <= 0) {
        setError("빈 파일은 업로드할 수 없습니다.");
        return;
      }
      if (file.size > LIMITS.ANON_FILE_MAX_BYTES) {
        setError("비로그인 파일은 최대 20MB까지 전송할 수 있습니다.");
        return;
      }
      if (requireTurnstile && !turnstileToken) {
        setError("봇 검증을 완료한 뒤 다시 시도해 주세요.");
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      setBusy(true);
      setUploadProgress(0);
      setError(null);

      try {
        const created = await httpShareApi.uploadAnonFileDrop(file, {
          onProgress: setUploadProgress,
          signal: controller.signal,
          turnstileToken: turnstileToken ?? undefined,
        });
        setResult(created);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          setError("업로드가 취소되었습니다.");
        } else {
          setError(
            err instanceof Error
              ? err.message
              : "임시 파일 전송에 실패했습니다.",
          );
        }
      } finally {
        abortRef.current = null;
        setBusy(false);
        setUploadProgress(null);
        if (requireTurnstile) {
          setTurnstileToken(null);
          setTurnstileResetSignal((prev) => prev + 1);
        }
      }
    },
    [requireTurnstile, turnstileToken],
  );

  const cancelUpload = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const copyCode = useCallback(async () => {
    if (!result?.code) return;
    const ok = await browserClipboard.copyText(result.code);
    if (!ok) {
      setError("코드 복사에 실패했습니다.");
      return;
    }
    setCopied(true);
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = setTimeout(() => {
      setCopied(false);
    }, 1500);
  }, [result]);

  const reset = useCallback(() => {
    setResult(null);
    setError(null);
    setCopied(false);
    setTurnstileToken(null);
  }, []);

  return {
    mode,
    setMode,
    textBody,
    setTextBody,
    turnstileToken,
    setTurnstileToken,
    turnstileResetSignal,
    busy,
    uploadProgress,
    error,
    result,
    copied,
    submitText,
    submitFile,
    cancelUpload,
    copyCode,
    reset,
  };
}
