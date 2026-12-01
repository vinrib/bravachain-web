"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Script from "next/script";
import { getTurnstileSiteKey } from "@/lib/auth/email-verification";

interface TurnstileRenderOptions {
  sitekey: string;
  callback: (token: string) => void;
  "expired-callback"?: () => void;
  "error-callback"?: () => void;
  theme?: "light" | "dark" | "auto";
  size?: "normal" | "flexible" | "compact";
}

interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export interface TurnstileWidgetProps {
  /** Called when a valid token is produced, or null when expired/reset/errored. */
  onTokenChange: (token: string | null) => void;
  /** Increment to force the widget to reset (e.g. after CAPTCHA_INVALID). */
  resetKey?: number;
}

const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/**
 * Cloudflare Turnstile widget.
 *
 * Renders nothing and loads no external script when
 * `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is not configured, keeping compatibility
 * when the backend captcha flag is off.
 */
export function TurnstileWidget({ onTokenChange, resetKey = 0 }: TurnstileWidgetProps) {
  const siteKey = getTurnstileSiteKey();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);
  const [scriptReady, setScriptReady] = useState(
    () => typeof window !== "undefined" && Boolean(window.turnstile),
  );
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    onTokenChangeRef.current = onTokenChange;
  }, [onTokenChange]);

  const renderWidget = useCallback(() => {
    if (!siteKey || !containerRef.current || !window.turnstile) return;
    if (widgetIdRef.current) return;
    try {
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        theme: "auto",
        size: "flexible",
        callback: (token: string) => {
          setLoadError(false);
          onTokenChangeRef.current(token);
        },
        "expired-callback": () => {
          onTokenChangeRef.current(null);
        },
        "error-callback": () => {
          onTokenChangeRef.current(null);
          setLoadError(true);
        },
      });
    } catch {
      onTokenChangeRef.current(null);
      queueMicrotask(() => setLoadError(true));
    }
  }, [siteKey]);

  useEffect(() => {
    if (!siteKey || !scriptReady) return;
    renderWidget();
    return () => {
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore teardown errors.
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, scriptReady, renderWidget]);

  useEffect(() => {
    if (resetKey === 0) return;
    onTokenChangeRef.current(null);
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // Ignore reset errors.
      }
    }
  }, [resetKey]);

  if (!siteKey) return null;

  return (
    <div className="w-full max-w-full overflow-x-auto">
      <Script
        src={TURNSTILE_SCRIPT_SRC}
        strategy="afterInteractive"
        onLoad={() => {
          setLoadError(false);
          setScriptReady(true);
        }}
        onError={() => {
          onTokenChangeRef.current(null);
          setLoadError(true);
        }}
      />
      <div
        ref={containerRef}
        data-testid="turnstile-widget"
        className="min-h-[65px] w-full max-w-full"
      />
      {loadError && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          Não foi possível carregar a verificação de segurança. Recarregue a página ou tente
          novamente.
        </p>
      )}
    </div>
  );
}
