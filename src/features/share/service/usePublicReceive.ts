"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PublicShareMetaDto, RedeemedShareDto } from "@/domain/schemas";
import {
  ApiRequestError,
  browserClipboard,
  httpShareApi,
} from "@/platform/api";
import { sanitizeCodeInput } from "../model/shareFormatters";

export function useCodeReceive() {
  const [code, setCodeState] = useState("");
  const [pin, setPin] = useState("");
  const [pinRequired, setPinRequired] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [redeemed, setRedeemed] = useState<RedeemedShareDto | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const setCode = useCallback((raw: string) => {
    setCodeState(sanitizeCodeInput(raw));
  }, []);

  const submit = useCallback(async () => {
    if (code.length !== 6) {
      setError("6자리 코드를 입력해 주세요.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await httpShareApi.redeemCode(
        code,
        pinRequired && pin ? pin : undefined,
      );
      setRedeemed(data);
      setPinRequired(false);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "PIN_REQUIRED") {
        setPinRequired(true);
        setError("PIN 보호가 설정된 코드입니다. PIN을 입력해 주세요.");
      } else {
        setError(
          err instanceof Error ? err.message : "공유 코드를 확인하지 못했습니다.",
        );
      }
    } finally {
      setLoading(false);
    }
  }, [code, pin, pinRequired]);

  const copyRedeemedText = useCallback(async () => {
    if (!redeemed?.textBody) return;
    const ok = await browserClipboard.copyText(redeemed.textBody);
    if (!ok) {
      setError("클립보드 복사에 실패했습니다.");
      return;
    }
    setCopied(true);
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = setTimeout(() => {
      setCopied(false);
    }, 1500);
  }, [redeemed]);

  const reset = useCallback(() => {
    setCodeState("");
    setPin("");
    setPinRequired(false);
    setError(null);
    setRedeemed(null);
    setCopied(false);
  }, []);

  return {
    code,
    setCode,
    pin,
    setPin,
    pinRequired,
    loading,
    error,
    redeemed,
    copied,
    submit,
    copyRedeemedText,
    reset,
  };
}

export function usePublicLinkReceive(
  token: string,
  initialMeta: PublicShareMetaDto,
) {
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(
    initialMeta.status === "active" && !initialMeta.requiresPin,
  );
  const [error, setError] = useState<string | null>(null);
  const [redeemed, setRedeemed] = useState<RedeemedShareDto | null>(null);
  const [copied, setCopied] = useState(false);
  const autoFetchedRef = useRef(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const unlock = useCallback(
    async (providedPin?: string) => {
      setLoading(true);
      setError(null);
      try {
        const data = await httpShareApi.accessLink(token, providedPin);
        setRedeemed(data);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "공유 항목을 열 수 없습니다.",
        );
      } finally {
        setLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    if (
      initialMeta.status === "active" &&
      !initialMeta.requiresPin &&
      !autoFetchedRef.current
    ) {
      autoFetchedRef.current = true;
      void unlock();
    }
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, [initialMeta.requiresPin, initialMeta.status, unlock]);

  const copyRedeemedText = useCallback(async () => {
    if (!redeemed?.textBody) return;
    const ok = await browserClipboard.copyText(redeemed.textBody);
    if (!ok) {
      setError("클립보드 복사에 실패했습니다.");
      return;
    }
    setCopied(true);
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = setTimeout(() => {
      setCopied(false);
    }, 1500);
  }, [redeemed]);

  return {
    pin,
    setPin,
    loading,
    error,
    redeemed,
    copied,
    unlock,
    copyRedeemedText,
  };
}
