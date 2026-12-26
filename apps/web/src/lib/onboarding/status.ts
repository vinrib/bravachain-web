"use client";

import { useCallback, useEffect, useState } from "react";
import { endpoints } from "@bravachain/api-client";
import { apiFetch } from "@/lib/client-api";

/**
 * GET /v1/onboarding/status (OnboardingController) — KYB status + documentos.
 *
 * O endpoint não tem schema no openapi committado, então o contrato abaixo é
 * o shape real informado pelo backend. Valores de `KybStatus` confirmados:
 * APPROVED, REJECTED e RESUBMIT. PENDING (antes do envio), SUBMITTED e
 * UNDER_REVIEW (em análise na Avenia) são os estados do ciclo de envio.
 */
export type KybStatus =
  | "PENDING"
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "RESUBMIT";

export interface OnboardingDocument {
  id: string;
  type: string;
  fileName: string;
  fileSizeKb: number;
  uploadedAt: string;
}

export interface OnboardingStatus {
  kybStatus: KybStatus;
  kybSubmittedAt: string | null;
  kybApprovedAt: string | null;
  kybRejectedReason: string | null;
  documents: OnboardingDocument[];
  missingDocuments: string[];
}

/** Nomes legíveis dos tipos de documento do KYB. Chaves desconhecidas caem
 *  no humanize (sem inventar rótulo). */
const DOC_TYPE_LABELS: Record<string, string> = {
  SOCIAL_CONTRACT: "Contrato social",
  ARTICLES_OF_ASSOCIATION: "Contrato social",
  CNPJ_CARD: "Cartão CNPJ",
  CNPJ: "Cartão CNPJ",
  PROOF_OF_ADDRESS: "Comprovante de endereço",
  ADDRESS: "Comprovante de endereço",
  IDENTITY: "Documento de identidade",
  ID: "Documento de identidade",
  SELFIE: "Selfie de verificação",
  REPRESENTATIVE: "Representante legal",
  POWER_OF_ATTORNEY: "Procuração",
};

function humanizeDocType(type: string): string {
  const cleaned = type.replace(/[_-]+/g, " ").trim().toLowerCase();
  if (!cleaned) return "Documento";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/** Rótulo legível de um tipo de documento (usado em `documents` e
 *  `missingDocuments`). */
export function documentTypeLabel(type: string): string {
  return DOC_TYPE_LABELS[type.toUpperCase()] ?? DOC_TYPE_LABELS[type] ?? humanizeDocType(type);
}

export function getOnboardingStatus(): Promise<OnboardingStatus> {
  return apiFetch<OnboardingStatus>(endpoints.onboarding.status);
}

export interface OnboardingStatusState {
  /** Last body read (kept while re-reading); `null` when the last read failed. */
  data: OnboardingStatus | null;
  /** Whether the latest read finished, with or without success. */
  settled: boolean;
  loading: boolean;
  /** What the last read failed with, for the screens that tell a 403 apart. */
  failure: unknown;
  reload: () => void;
}

/** Reads the endpoint on mount and on `reload`. While `enabled` is false
 *  nothing is requested. */
export function useOnboardingStatus(enabled = true): OnboardingStatusState {
  const [nonce, setNonce] = useState(0);
  const [last, setLast] = useState<{
    nonce: number;
    data: OnboardingStatus | null;
    failure: unknown;
  } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    getOnboardingStatus().then(
      (data) => {
        if (active) setLast({ nonce, data, failure: null });
      },
      (failure: unknown) => {
        if (active) setLast({ nonce, data: null, failure });
      },
    );
    return () => {
      active = false;
    };
  }, [enabled, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const settled = last?.nonce === nonce;

  return {
    data: last?.data ?? null,
    settled,
    loading: enabled && !settled,
    failure: last?.failure ?? null,
    reload,
  };
}
