"use client";

import { ShieldAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
    },
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let turnstileScriptPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.resolve();
  }
  if (window.turnstile) {
    return Promise.resolve();
  }
  if (turnstileScriptPromise) {
    return turnstileScriptPromise;
  }

  turnstileScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${TURNSTILE_SCRIPT_SRC}"]`,
    );
    if (existing) {
      if (window.turnstile) {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => {
          existing.remove();
          turnstileScriptPromise = null;
          reject(new Error("Failed to load Turnstile script"));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      turnstileScriptPromise = null;
      reject(new Error("Failed to load Turnstile script"));
    };
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

type TurnstileWidgetProps = {
  siteKey: string;
  resetSignal: number;
  onTokenChange: (token: string | null) => void;
};

/**
 * Lazily loads Cloudflare Turnstile explicit script and renders a widget
 * when a non-empty siteKey is provided at runtime.
 */
export function TurnstileWidget({
  siteKey,
  resetSignal,
  onTokenChange,
}: TurnstileWidgetProps) {
  const normalizedSiteKey = siteKey.trim();
  const [hasError, setHasError] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);

  useEffect(() => {
    onTokenChangeRef.current = onTokenChange;
  }, [onTokenChange]);

  useEffect(() => {
    if (!normalizedSiteKey) {
      return;
    }

    let cancelled = false;

    void loadTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current) {
          return;
        }
        if (!window.turnstile) {
          setHasError(true);
          onTokenChangeRef.current(null);
          return;
        }
        setHasError(false);
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: normalizedSiteKey,
          callback: (token: string) => {
            setHasError(false);
            onTokenChangeRef.current(token);
          },
          "expired-callback": () => {
            onTokenChangeRef.current(null);
          },
          "error-callback": () => {
            setHasError(true);
            onTokenChangeRef.current(null);
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          setHasError(true);
          onTokenChangeRef.current(null);
        }
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current !== null && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
      onTokenChangeRef.current(null);
    };
  }, [normalizedSiteKey]);

  useEffect(() => {
    if (!normalizedSiteKey || resetSignal === 0) {
      return;
    }
    onTokenChangeRef.current(null);
    if (widgetIdRef.current !== null && window.turnstile) {
      window.turnstile.reset(widgetIdRef.current);
    }
  }, [normalizedSiteKey, resetSignal]);

  if (!normalizedSiteKey) {
    return null;
  }

  return (
    <div className="flex flex-col items-center gap-1.5 pt-1">
      <div ref={containerRef} className="flex justify-center" />
      {hasError && (
        <div
          role="alert"
          aria-label="Turnstile 보안 확인 오류 — 새로고침 필요"
          title="Turnstile 보안 확인 오류 — 새로고침 필요"
          className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-medium text-[var(--state-err)]"
        >
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Turnstile</span>
        </div>
      )}
    </div>
  );
}
