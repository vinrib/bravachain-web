"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight, RefreshCw, Banknote } from "lucide-react";
import { isKycResolved } from "@bravachain/shared";
import { useKycState } from "@/lib/hooks";
import { approvedVariant, useCompanyVerification } from "@/lib/onboarding/company-verification";
import { kycStatusMeta } from "@/components/kyc/status-meta";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { ErrorState } from "@/components/ui/state";

const POLL_INTERVAL_MS = 15_000;
const POLL_LIMIT_MS = 30 * 60_000;

export default function KycRetornoPage() {
  const t = useTranslations("companyVerification.approved");
  const { data, loading, error, reload } = useKycState();
  const status = data?.status;
  const isCompany = data?.accountKind === "COMPANY";
  const company = useCompanyVerification(isCompany && status === "approved");

  const processing = status === "under_review" || status === "pending";
  const pollDeadline = useRef<number | null>(null);

  // While verification is still processing, poll for a resolution. The next read
  // is only scheduled once the previous one settles (`loading` back to false), so
  // reads never overlap. The deadline lives in a ref: it is set once per visit and
  // no response pushes it forward. A hidden tab schedules nothing and reads at once
  // when it is visible again; hidden time still counts towards the deadline.
  useEffect(() => {
    if (!processing || loading) return;
    const deadline = (pollDeadline.current ??= Date.now() + POLL_LIMIT_MS);
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (
      document.visibilityState === "visible" &&
      Date.now() + POLL_INTERVAL_MS <= deadline
    ) {
      timer = setTimeout(reload, POLL_INTERVAL_MS);
    }
    function onVisibility() {
      clearTimeout(timer);
      if (document.visibilityState === "visible" && Date.now() <= deadline) reload();
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [processing, loading, reload]);

  if (loading && !data) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3">
        <Spinner size="lg" />
        <p className="text-sm text-muted-foreground">Verificando o status…</p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="mx-auto max-w-lg">
        <ErrorState
          message="Não foi possível carregar o status da verificação."
          onRetry={reload}
        />
      </div>
    );
  }

  const { Icon } = kycStatusMeta[status ?? "not_started"];
  const approved = approvedVariant(data?.accountKind ?? null, company.data?.step ?? null);
  const { title, description, label, badge } =
    status === "approved"
      ? {
          title: t(`${approved}.title`),
          description: t(`${approved}.description`),
          label: t(`${approved}.badge`),
          badge: approved === "companyMissing" ? ("warning" as const) : ("success" as const),
        }
      : kycStatusMeta[status ?? "not_started"];
  const canWithdraw = approved === "bothSteps" || approved === "individual";
  const resolved = status ? isKycResolved(status) : false;

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
          <div
            className={
              status === "approved"
                ? "rounded-full bg-success/10 p-4"
                : status === "rejected"
                  ? "rounded-full bg-destructive/10 p-4"
                  : "rounded-full bg-muted p-4"
            }
          >
            <Icon
              className={
                status === "approved"
                  ? "h-9 w-9 text-success"
                  : status === "rejected"
                    ? "h-9 w-9 text-destructive"
                    : "h-9 w-9 text-muted-foreground"
              }
            />
          </div>

          <div>
            <div className="flex items-center justify-center gap-2">
              <h1 className="text-xl font-bold text-foreground">{title}</h1>
              <Badge variant={badge}>{label}</Badge>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">{description}</p>
            {status === "rejected" && data?.rejectionReason && (
              <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {data.rejectionReason}
              </p>
            )}
          </div>

          {/* Actions per outcome */}
          <div className="mt-2 flex w-full flex-col gap-2">
            {status === "approved" && (
              <>
                {canWithdraw && (
                  <Button asChild size="lg" className="w-full gap-2">
                    <Link href="/saque">
                      <Banknote className="h-4 w-4" />
                      Fazer um saque
                    </Link>
                  </Button>
                )}
                {isCompany && approved !== "bothSteps" && (
                  <Button asChild size="lg" className="w-full gap-2">
                    <Link href="/configuracoes/verificacao">
                      {t("companyAction")}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                )}
                <Button asChild variant="secondary" size="lg" className="w-full">
                  <Link href="/">Ir para o início</Link>
                </Button>
              </>
            )}

            {status === "rejected" && (
              <Button asChild size="lg" className="w-full gap-2">
                <Link href="/configuracoes/verificacao">
                  <RefreshCw className="h-4 w-4" />
                  Refazer verificação
                </Link>
              </Button>
            )}

            {status === "pending" && (
              <Button asChild size="lg" className="w-full gap-2">
                <Link href="/configuracoes/verificacao">
                  Voltar à verificação
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            )}

            {processing && (
              <Button
                variant="ghost"
                size="sm"
                className="w-full gap-2"
                onClick={reload}
                disabled={loading}
              >
                <RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
                Atualizar status
              </Button>
            )}

            {!resolved && status !== "pending" && (
              <Button asChild variant="ghost" size="sm" className="w-full">
                <Link href="/">Voltar ao início</Link>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {processing && (
        <p className="text-center text-xs text-muted-foreground">
          Esta página atualiza automaticamente enquanto a análise estiver em andamento.
        </p>
      )}
    </div>
  );
}
