"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Mail, CheckCircle2, AlertCircle } from "lucide-react";
import { isValidEmail } from "@bravachain/shared";
import { logout, resendVerification } from "@/lib/client-api";
import {
  clearPendingVerificationEmail,
  getTurnstileSiteKey,
  mapAuthError,
  readPendingVerificationEmail,
  RESEND_UNIFORM_MESSAGE,
  savePendingVerificationEmail,
} from "@/lib/auth/email-verification";
import { TurnstileWidget } from "@/components/auth/turnstile-widget";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

export interface ConfirmEmailScreenProps {
  /** Optional initial e-mail (e.g. passed from parent or test). */
  initialEmail?: string;
}

export function ConfirmEmailScreen({ initialEmail }: ConfirmEmailScreenProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  const queryEmail = searchParams.get("email")?.trim() ?? "";
  const reason = searchParams.get("reason");
  const hasTurnstile = Boolean(getTurnstileSiteKey());

  const [email, setEmail] = useState(() => initialEmail ?? queryEmail);
  const [editingEmail, setEditingEmail] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const [status, setStatus] = useState<"idle" | "loading" | "sent" | "error">("idle");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [switchingAccount, setSwitchingAccount] = useState(false);

  useEffect(() => {
    headingRef.current?.focus();
    if (!email) {
      const stored = readPendingVerificationEmail();
      if (stored) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setEmail(stored);
      }
    }
  }, [email]);

  const effectiveEmail = email.trim();
  const showEmailInput = editingEmail || !effectiveEmail;

  async function handleResend(e?: React.FormEvent) {
    e?.preventDefault();
    if (status === "loading") return;

    if (!isValidEmail(effectiveEmail)) {
      setStatus("error");
      setFeedback("Informe um e-mail válido para reenviar o link.");
      return;
    }

    if (hasTurnstile && !captchaToken) {
      setStatus("error");
      setFeedback("Complete a verificação de segurança antes de reenviar.");
      return;
    }

    setStatus("loading");
    setFeedback(null);
    try {
      const res = await resendVerification(
        effectiveEmail,
        hasTurnstile ? (captchaToken ?? undefined) : undefined,
      );
      savePendingVerificationEmail(effectiveEmail);
      setStatus("sent");
      setFeedback(res.message || RESEND_UNIFORM_MESSAGE);
      setEditingEmail(false);
      if (hasTurnstile) {
        setCaptchaResetKey((k) => k + 1);
      }
    } catch (err) {
      const mapped = mapAuthError(err, "Não foi possível reenviar o e-mail agora.");
      setStatus("error");
      setFeedback(mapped.message);
      if (mapped.shouldResetCaptcha) {
        setCaptchaResetKey((k) => k + 1);
      }
    }
  }

  async function handleChangeEmail() {
    if (switchingAccount) return;
    setSwitchingAccount(true);
    clearPendingVerificationEmail();
    try {
      await logout();
    } catch {
      // Best-effort: even if not signed in, proceed to /register.
    } finally {
      setSwitchingAccount(false);
      router.replace("/register");
      router.refresh();
    }
  }

  return (
    <div className="w-full max-w-md min-w-0">
      <div className="rounded-2xl border border-border bg-card p-6 sm:p-8 shadow-sm">
        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Mail className="h-6 w-6" aria-hidden="true" />
        </div>

        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-xl font-bold text-foreground outline-none"
        >
          Confirme seu e-mail
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Enviamos um link de confirmação para o e-mail cadastrado. Sua conta ainda não está ativa
          até que você confirme o endereço pelo link recebido.
        </p>

        {reason === "email_not_verified" && (
          <div
            role="status"
            className="mt-4 flex items-start gap-2.5 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2.5 text-sm text-foreground"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>Confirme seu e-mail antes de iniciar a verificação da conta.</span>
          </div>
        )}

        <form onSubmit={handleResend} className="mt-5 space-y-4" noValidate>
          {showEmailInput ? (
            <Input
              label="E-mail cadastrado"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="empresa@email.com"
              autoComplete="email"
            />
          ) : (
            <div className="rounded-lg border border-border bg-muted/40 px-3.5 py-2.5">
              <p className="text-xs text-muted-foreground">E-mail informado</p>
              <p className="mt-0.5 break-all text-sm font-medium text-foreground">
                {effectiveEmail}
              </p>
            </div>
          )}

          {hasTurnstile && (
            <TurnstileWidget
              onTokenChange={setCaptchaToken}
              resetKey={captchaResetKey}
            />
          )}

          {status === "sent" && feedback && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg bg-primary/10 px-3 py-2.5 text-sm text-foreground"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{feedback}</span>
            </div>
          )}

          {status === "error" && feedback && (
            <div
              role="alert"
              className="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
            >
              {feedback}
            </div>
          )}

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={status === "loading"}
          >
            {status === "loading" ? <Spinner size="sm" /> : "Reenviar e-mail"}
          </Button>
        </form>

        <div className="mt-5 flex flex-col gap-2 border-t border-border pt-4 text-center text-sm text-muted-foreground">
          {!showEmailInput && (
            <button
              type="button"
              onClick={() => {
                setEditingEmail(true);
                setFeedback(null);
                setStatus("idle");
              }}
              className="font-medium text-primary hover:underline"
            >
              Informar outro e-mail para reenvio
            </button>
          )}
          <button
            type="button"
            onClick={handleChangeEmail}
            disabled={switchingAccount}
            className="font-medium text-muted-foreground hover:text-foreground hover:underline disabled:opacity-60"
          >
            Errou o e-mail no cadastro? Voltar para cadastrar novamente
          </button>
        </div>
      </div>
    </div>
  );
}
