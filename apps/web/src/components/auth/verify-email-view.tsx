"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, AlertTriangle, ArrowRight } from "lucide-react";
import { endpoints } from "@bravachain/api-client";
import { apiFetch, ApiError, verifyEmail } from "@/lib/client-api";
import { featureFlags } from "@/lib/feature-flags";
import { KYB_LINKS_STORAGE_KEY } from "@/lib/kyb-handoff";
import { normalizeKycState } from "@/lib/models";
import { clearPendingVerificationEmail } from "@/lib/auth/email-verification";
import { VERIFICATION_PATH } from "@/lib/onboarding/registration-steps";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

type VerifyState =
  | { kind: "loading" }
  | { kind: "success"; message: string }
  | { kind: "invalid"; message: string }
  | { kind: "unauthorized"; message: string }
  | { kind: "rate_limited"; message: string }
  | { kind: "error"; message: string };

export function VerifyEmailView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const startedRef = useRef(false);

  const [state, setState] = useState<VerifyState>({ kind: "loading" });
  const [startingKyb, setStartingKyb] = useState(false);
  const [kybError, setKybError] = useState<string | null>(null);
  const [needsLoginForKyb, setNeedsLoginForKyb] = useState(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const token = searchParams.get("token")?.trim() ?? "";

    // Strip the secret token from the browser URL immediately.
    if (typeof window !== "undefined" && window.location.search.includes("token=")) {
      const cleanUrl = window.location.pathname;
      window.history.replaceState({}, "", cleanUrl);
    }

    if (!token) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState({
        kind: "invalid",
        message: "Link inválido ou expirado. Solicite um novo e-mail de confirmação.",
      });
      return;
    }

    verifyEmail(token)
      .then((res) => {
        clearPendingVerificationEmail();
        setState({
          kind: "success",
          message: res.message || "E-mail confirmado com sucesso.",
        });
      })
      .catch((err) => {
        if (err instanceof ApiError) {
          if (err.status === 401) {
            setState({
              kind: "unauthorized",
              message: "Sua sessão expirou. Entre na sua conta e tente novamente.",
            });
            return;
          }
          if (err.status === 429) {
            setState({
              kind: "rate_limited",
              message: "Muitas tentativas. Tente novamente em instantes.",
            });
            return;
          }
          if (err.status === 400 || err.code === "EMAIL_VERIFICATION_TOKEN_INVALID") {
            setState({
              kind: "invalid",
              message: "Link inválido ou expirado. Solicite um novo e-mail de confirmação.",
            });
            return;
          }
        }
        setState({
          kind: "error",
          message: "Não foi possível confirmar seu e-mail agora. Tente novamente.",
        });
      });
  }, [searchParams]);

  useEffect(() => {
    if (state.kind !== "loading") {
      headingRef.current?.focus();
    }
  }, [state.kind]);

  async function handleStartKyb() {
    if (startingKyb) return;
    setStartingKyb(true);
    setKybError(null);
    setNeedsLoginForKyb(false);
    try {
      // A company only starts by its registration, which opens from that page.
      if (featureFlags.cadastroEmpresa) {
        const { accountKind } = normalizeKycState(await apiFetch(endpoints.kyc.status));
        if (accountKind !== "INDIVIDUAL") {
          router.replace(VERIFICATION_PATH);
          router.refresh();
          return;
        }
      }
      const res = await apiFetch<Record<string, unknown>>(endpoints.kyc.submit, {
        method: "POST",
        body: JSON.stringify({}),
      });
      const links = {
        basicCompanyDataUrl: (res?.basicCompanyDataUrl as string | null | undefined) ?? null,
        authorizedRepresentativeUrl:
          (res?.authorizedRepresentativeUrl as string | null | undefined) ?? null,
        kycUrl: (res?.kycUrl as string | null | undefined) ?? null,
      };
      if (links.basicCompanyDataUrl || links.authorizedRepresentativeUrl || links.kycUrl) {
        sessionStorage.setItem(KYB_LINKS_STORAGE_KEY, JSON.stringify(links));
      }
      router.replace("/configuracoes/verificacao");
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 403 && err.code === "EMAIL_NOT_VERIFIED") {
          router.replace("/confirmar-email?reason=email_not_verified");
          return;
        }
        if (err.status === 401) {
          setNeedsLoginForKyb(true);
          setKybError("Entre na sua conta para iniciar a verificação.");
          return;
        }
        if (err.status === 429) {
          setKybError("Muitas tentativas. Tente novamente em instantes.");
          return;
        }
      }
      setKybError("Não foi possível iniciar a verificação da conta.");
    } finally {
      setStartingKyb(false);
    }
  }

  return (
    <div className="w-full max-w-md min-w-0">
      <div className="rounded-2xl border border-border bg-card p-6 sm:p-8 shadow-sm">
        {state.kind === "loading" && (
          <div role="status" className="flex flex-col items-center py-6 text-center">
            <Spinner size="lg" />
            <p className="mt-4 text-sm text-muted-foreground">Confirmando seu e-mail…</p>
          </div>
        )}

        {state.kind === "success" && (
          <div className="space-y-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <div role="status">
              <h1
                ref={headingRef}
                tabIndex={-1}
                className="text-xl font-bold text-foreground outline-none"
              >
                E-mail confirmado
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {state.message} Agora você pode iniciar a verificação da empresa.
              </p>
            </div>

            {kybError && (
              <div
                role="alert"
                className="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
              >
                {kybError}
              </div>
            )}

            {needsLoginForKyb ? (
              <Button asChild size="lg" className="w-full gap-2">
                <Link href="/login?next=/configuracoes/verificacao">
                  Entrar para iniciar verificação
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <Button
                type="button"
                size="lg"
                className="w-full gap-2"
                onClick={handleStartKyb}
                disabled={startingKyb}
              >
                {startingKyb ? (
                  <Spinner size="sm" />
                ) : (
                  <>
                    Iniciar verificação da conta
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </Button>
            )}
          </div>
        )}

        {(state.kind === "invalid" ||
          state.kind === "unauthorized" ||
          state.kind === "rate_limited" ||
          state.kind === "error") && (
          <div className="space-y-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <div role="alert">
              <h1
                ref={headingRef}
                tabIndex={-1}
                className="text-xl font-bold text-foreground outline-none"
              >
                {state.kind === "invalid"
                  ? "Link inválido ou expirado"
                  : state.kind === "unauthorized"
                    ? "Sessão expirada"
                    : "Não foi possível confirmar"}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">{state.message}</p>
            </div>

            {state.kind === "unauthorized" ? (
              <Button asChild size="lg" className="w-full">
                <Link href="/login">Entrar na conta</Link>
              </Button>
            ) : (
              <Button asChild size="lg" className="w-full">
                <Link href="/confirmar-email">Reenviar e-mail de confirmação</Link>
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
