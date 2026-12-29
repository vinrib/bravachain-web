"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowRight, Users, RefreshCw } from "lucide-react";
import { endpoints } from "@bravachain/api-client";
import type { KycState } from "@/lib/models";
import { kycStateFromSubmit, normalizeKycState } from "@/lib/models";
import { apiFetch, ApiError } from "@/lib/client-api";
import { featureFlags } from "@/lib/feature-flags";
import { consumeKybLinksHandoff } from "@/lib/kyb-handoff";
import type { AsyncState } from "@/lib/hooks";
import { approvedVariant } from "@/lib/onboarding/company-verification";
import { kycStatusMeta } from "@/components/kyc/status-meta";
import { VerificationLinkCard } from "@/components/kyc/link-card";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { ErrorState } from "@/components/ui/state";

export interface IdentityVerification {
  /** The status read, or what the last submit / signup handoff returned. */
  state: KycState | null;
  /** True while `state` comes from a submit or handoff not yet in the status read. */
  overridden: boolean;
  starting: boolean;
  startError: string | null;
  handleStart: () => Promise<void>;
  /** Drops any override and reads the status again. */
  reload: () => void;
}

/** Starts the Avenia verification and keeps the links it returns. */
export function useIdentityVerification(kyc: AsyncState<KycState>): IdentityVerification {
  const router = useRouter();
  const [override, setOverride] = useState<KycState | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const state = kyc.data?.status === "approved" ? kyc.data : (override ?? kyc.data);

  useEffect(() => {
    const links = consumeKybLinksHandoff();
    if (links?.basicCompanyDataUrl || links?.authorizedRepresentativeUrl || links?.kycUrl) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOverride(normalizeKycState(links));
    }
  }, []);

  function reload() {
    setOverride(null);
    kyc.reload();
  }

  async function handleStart() {
    setStarting(true);
    setStartError(null);
    try {
      const me = await apiFetch<{ name?: string; email?: string }>(endpoints.auth.me);
      const res = await apiFetch(endpoints.kyc.submit, {
        method: "POST",
        body: JSON.stringify({
          name: me?.name ?? me?.email ?? "Empresa",
          accountType: "COMPANY",
        }),
      });
      const next = kycStateFromSubmit(res);
      if (next) {
        setOverride(next);
      } else {
        // An override from an earlier submit must not hide the fresh read.
        reload();
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403 && err.code === "EMAIL_NOT_VERIFIED") {
        router.replace("/confirmar-email?reason=email_not_verified");
        return;
      }
      setStartError("Não foi possível iniciar a verificação.");
    } finally {
      setStarting(false);
    }
  }

  return { state, overridden: override !== null, starting, startError, handleStart, reload };
}

/** The verification flow (status + Avenia links). Lives under
 *  /configuracoes/verificacao. */
export function VerificationPanel({ kyc }: { kyc: AsyncState<KycState> }) {
  const t = useTranslations("companyVerification.approved");
  const identity = useIdentityVerification(kyc);
  const { state, overridden } = identity;

  if (kyc.loading && !overridden) {
    return (
      <div className="flex h-48 items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  if (kyc.error && !overridden) {
    return (
      <ErrorState
        message="Não foi possível carregar o status da verificação."
        onRetry={kyc.reload}
      />
    );
  }

  const status = state?.status ?? "not_started";
  const meta = kycStatusMeta[status];
  // The account type comes from the status read: a submit answer may omit it.
  const approved = approvedVariant(kyc.data?.accountKind ?? null, null);
  const { title, description } =
    status === "approved"
      ? { title: t(`${approved}.title`), description: t(`${approved}.description`) }
      : kycStatusMeta[status];

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex items-start gap-4 py-6">
          <meta.Icon className="h-8 w-8 shrink-0 text-primary" />
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-foreground">{title}</h2>
              <Badge variant={meta.badge}>{meta.label}</Badge>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            {status === "rejected" && state?.rejectionReason && (
              <p className="mt-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {state.rejectionReason}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {status === "approved" && (
        <Button asChild size="lg" className="w-full gap-2">
          <Link href="/">
            Ir para o início
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      )}

      {/* The type is `null` when the API could not read it: it may be a company. */}
      <IdentityActions
        identity={identity}
        canStart={!featureFlags.cadastroEmpresa || kyc.data?.accountKind === "INDIVIDUAL"}
      />
    </div>
  );
}

/**
 * What the client can do about the identity step: start it, or open its links.
 * Without `canStart`, only the links Avenia already gave.
 */
export function IdentityActions({
  identity,
  canStart = true,
}: {
  identity: IdentityVerification;
  canStart?: boolean;
}) {
  const { state, starting, startError, handleStart } = identity;
  const status = state?.status ?? "not_started";
  const hasPjLinks = Boolean(state?.basicCompanyDataUrl || state?.authorizedRepresentativeUrl);
  const hasPfLink = Boolean(state?.kycUrl);
  const showLinks = (hasPjLinks || hasPfLink) && status !== "approved" && status !== "rejected";

  return (
    <>
      {canStart && (status === "not_started" || status === "rejected") && (
        <div className="space-y-3">
          {startError && (
            <div role="alert" className="rounded-lg bg-destructive/10 px-3 py-2">
              <p className="text-sm text-destructive">{startError}</p>
            </div>
          )}
          <Button size="lg" className="w-full gap-2" onClick={handleStart} disabled={starting}>
            {starting ? (
              <Spinner size="sm" />
            ) : (
              <>
                {status === "rejected" ? <RefreshCw className="h-4 w-4" /> : null}
                {status === "rejected" ? "Tentar novamente" : "Iniciar verificação da conta"}
              </>
            )}
          </Button>
        </div>
      )}

      {showLinks && (
        <div className="space-y-4">
          {hasPjLinks ? (
            <>
              <div className="flex items-start gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4">
                <Users className="h-5 w-5 shrink-0 text-primary" />
                <p className="text-sm text-muted-foreground">
                  A verificação da empresa tem <strong className="text-foreground">duas etapas</strong> e
                  cada link pode ser enviado a uma pessoa diferente: uma preenche os
                  <strong className="text-foreground"> dados da empresa</strong>, e o
                  <strong className="text-foreground"> representante legal</strong> faz a verificação
                  de identidade. As duas precisam ser concluídas.
                </p>
              </div>

              {state?.basicCompanyDataUrl && (
                <VerificationLinkCard
                  step={1}
                  title="Dados da empresa"
                  audience="Administrador da empresa"
                  description="Preenchimento das informações cadastrais da empresa (razão social, endereço, documentos)."
                  url={state.basicCompanyDataUrl}
                />
              )}
              {state?.authorizedRepresentativeUrl && (
                <VerificationLinkCard
                  step={2}
                  title="Representante legal"
                  audience="Representante legal"
                  description="Verificação de identidade da pessoa autorizada a representar a empresa."
                  url={state.authorizedRepresentativeUrl}
                />
              )}
            </>
          ) : (
            state?.kycUrl && (
              <VerificationLinkCard
                title="Verificação de identidade"
                description="Conclua a verificação de identidade para finalizar o cadastro."
                url={state.kycUrl}
              />
            )
          )}

          <div className="flex flex-col items-center gap-2 pt-2">
            <Button asChild variant="secondary" className="gap-2">
              <Link href="/cadastro/retorno">
                Já concluí a verificação
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <p className="text-xs text-muted-foreground">
              Após concluir nos links acima, verifique o status por aqui.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
