"use client";

/**
 * Client-side calls for the Recebimentos feature. All go through the
 * authenticated BFF proxy (`/api/backend/...`), which attaches the bearer
 * token server-side; the browser never sees it. The Idempotency-Key header is
 * forwarded by the proxy to the backend.
 */
import { endpoints } from "@bravachain/api-client";
import { apiFetch } from "@/lib/client-api";
import type {
  AccountsResponse,
  CreateReceiveBody,
  CreateReceiveResponse,
  InformPurposeCodeBody,
  InformPurposeCodeResponse,
  Instructions,
  PixKeyResponse,
  PurposeCodeCatalogResponse,
  PurposeCodeQueueStatus,
  ReceivePurposeCodeListResponse,
  ReceiveStatus,
} from "./types";

export function getAccounts(): Promise<AccountsResponse> {
  return apiFetch<AccountsResponse>(endpoints.receive.accounts);
}

export function getPixKey(): Promise<PixKeyResponse> {
  return apiFetch<PixKeyResponse>(endpoints.receive.pixKey);
}

export function savePixKey(pixKey: string): Promise<PixKeyResponse> {
  return apiFetch<PixKeyResponse>(endpoints.receive.pixKey, {
    method: "PUT",
    body: JSON.stringify({ pixKey }),
  });
}

export function deletePixKey(): Promise<PixKeyResponse> {
  return apiFetch<PixKeyResponse>(endpoints.receive.pixKey, { method: "DELETE" });
}

export function createReceive(
  body: CreateReceiveBody,
  idempotencyKey: string,
): Promise<CreateReceiveResponse> {
  return apiFetch<CreateReceiveResponse>(endpoints.receive.requestPayment, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(body),
  });
}

export function getInstructions(ticketId: string): Promise<Instructions> {
  return apiFetch<Instructions>(endpoints.receive.instructions(ticketId));
}

export function getStatus(ticketId: string): Promise<ReceiveStatus> {
  return apiFetch<ReceiveStatus>(endpoints.receive.status(ticketId));
}

/** Blocked by feature flag until the backend exposes InboundRemittance.id. */
export function renewShareToken(id: string): Promise<unknown> {
  return apiFetch(endpoints.receive.renewToken(id), { method: "POST" });
}

/**
 * Fetches Avenia's official BCB purpose-code catalog via the BFF.
 * Never hardcoded on the frontend; optional `band` comes straight from the API.
 */
export function getPurposeCodeCatalog(
  band?: string | null,
): Promise<PurposeCodeCatalogResponse> {
  const qs = new URLSearchParams();
  if (band && band.trim()) qs.set("band", band.trim());
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<PurposeCodeCatalogResponse>(
    `${endpoints.purposeCodes.catalog}${suffix}`,
  );
}

/**
 * Paginated list of inbound USD/EUR deposits tracked for BCB purpose code (ACAM).
 * Only passes `purposeCodeStatus` when set to `AWAITING` or `INFORMED`.
 */
export function listReceivePurposeCodes(params?: {
  purposeCodeStatus?: PurposeCodeQueueStatus;
  page?: number;
  limit?: number;
}): Promise<ReceivePurposeCodeListResponse> {
  const qs = new URLSearchParams();
  if (params?.purposeCodeStatus) {
    qs.set("purposeCodeStatus", params.purposeCodeStatus);
  }
  if (params?.page !== undefined) qs.set("page", String(params.page));
  if (params?.limit !== undefined) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<ReceivePurposeCodeListResponse>(
    `${endpoints.receive.purposeCodes}${suffix}`,
  );
}

/**
 * Relays the client's chosen purpose code to Avenia for a pending receive ticket.
 * Requires a per-attempt UUID v4 `Idempotency-Key` (reused on retry of the same attempt).
 */
export function informReceivePurposeCode(
  ticketId: string,
  body: InformPurposeCodeBody,
  idempotencyKey: string,
): Promise<InformPurposeCodeResponse> {
  return apiFetch<InformPurposeCodeResponse>(
    endpoints.receive.informPurposeCode(ticketId),
    {
      method: "PATCH",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(body),
    },
  );
}
