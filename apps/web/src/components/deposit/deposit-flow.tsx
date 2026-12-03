"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { QRCodeSVG } from "qrcode.react";
import { Check, Clock, Copy, Home, Info, Receipt, Zap } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { createPixQrCode } from "@/lib/deposit/api";
import {
  DEPOSIT_COPY,
  DEPOSIT_PAYER_OWNERSHIP_NOTICE,
  DEPOSIT_PRESET_CHIPS,
} from "@/lib/deposit/copy";
import { mapCreateError } from "@/lib/deposit/errors";
import { usePixStatus } from "@/lib/deposit/use-pix-status";
import {
  remainingSeconds,
  formatCountdown,
} from "@/lib/deposit/status";
import { formatBrlDecimal } from "@/lib/deposit/money";
import type { PixQrCode } from "@/lib/deposit/types";

export function parseDepositAmount(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed || trimmed.includes("-")) return null;
  const cleaned = trimmed.replace(/[^\d.,]/g, "");
  if (!cleaned) return null;
  const normalized = cleaned.includes(",")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : cleaned;
  const n = Number(normalized);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function DepositFlow({
  ownershipNotice = DEPOSIT_PAYER_OWNERSHIP_NOTICE,
}: {
  /** Override for tests; defaults to DEPOSIT_PAYER_OWNERSHIP_NOTICE (empty). */
  ownershipNotice?: string;
} = {}) {
  const [qr, setQr] = useState<PixQrCode | null>(null);
  if (qr) return <PixGenerated qr={qr} onReset={() => setQr(null)} />;
  return <DepositForm onGenerated={setQr} ownershipNotice={ownershipNotice} />;
}

function DepositForm({
  onGenerated,
  ownershipNotice,
}: {
  onGenerated: (qr: PixQrCode) => void;
  ownershipNotice: string;
}) {
  const inputId = useId();
  const [amountInput, setAmountInput] = useState("");
  const [errors, setErrors] = useState<{ amount?: string; form?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  // Idempotency-Key: one per attempt (same body → same key on re-click).
  const idemRef = useRef<{ sig: string; key: string } | null>(null);

  const parsedAmount = useMemo(() => parseDepositAmount(amountInput), [amountInput]);
  const isDisabled = submitting || parsedAmount === null;
  const trimmedOwnershipNotice = ownershipNotice.trim();

  function keyFor(sig: string): string {
    if (idemRef.current?.sig === sig) return idemRef.current.key;
    const key = crypto.randomUUID();
    idemRef.current = { sig, key };
    return key;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const valor = parseDepositAmount(amountInput);
    if (valor === null) {
      setErrors({ amount: DEPOSIT_COPY.amountInvalidError });
      return;
    }
    setErrors({});
    const desc = DEPOSIT_COPY.defaultDescription;
    const sig = `${valor}|${desc}`;
    setSubmitting(true);
    try {
      const qr = await createPixQrCode({ valor, descricao: desc }, keyFor(sig));
      onGenerated(qr);
    } catch (err) {
      setErrors({ form: mapCreateError(err) });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="min-w-0">
      <CardContent className="p-6 sm:p-7">
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <div>
            <label
              htmlFor={inputId}
              className="block text-[13.5px] font-semibold text-foreground"
            >
              {DEPOSIT_COPY.amountLabel}
            </label>
            <div
              className={cn(
                "mt-3 flex items-baseline gap-2.5 border-b-2 pb-2 transition-colors",
                errors.amount
                  ? "border-destructive"
                  : parsedAmount !== null
                    ? "border-foreground"
                    : "border-border focus-within:border-foreground",
              )}
              style={{
                borderBottomColor: errors.amount
                  ? "var(--destructive)"
                  : parsedAmount !== null
                    ? "var(--foreground)"
                    : undefined,
              }}
            >
              <span
                aria-hidden="true"
                className="select-none font-serif text-2xl font-bold text-muted-foreground"
              >
                R$
              </span>
              <input
                id={inputId}
                value={amountInput}
                onChange={(e) => {
                  setAmountInput(e.target.value);
                  setErrors((p) => ({ ...p, amount: undefined }));
                }}
                inputMode="decimal"
                placeholder={DEPOSIT_COPY.amountPlaceholder}
                aria-invalid={Boolean(errors.amount)}
                className="min-w-0 w-full bg-transparent font-serif text-4xl font-bold leading-none tabular-nums text-foreground outline-none placeholder:text-muted-foreground/40 sm:text-[42px]"
              />
            </div>
            {errors.amount && (
              <p className="mt-1.5 text-sm text-destructive" role="alert">
                {errors.amount}
              </p>
            )}
          </div>

          {/* Preset amount chips: fill the input only, never submit directly. */}
          <div className="flex flex-wrap gap-2.5" role="group" aria-label="Valores sugeridos">
            {DEPOSIT_PRESET_CHIPS.map((chip) => {
              const selected = parsedAmount === chip.value;
              return (
                <button
                  key={chip.value}
                  type="button"
                  aria-label={chip.ariaLabel}
                  aria-pressed={selected}
                  onClick={() => {
                    setAmountInput(chip.inputValue);
                    setErrors((p) => ({ ...p, amount: undefined }));
                  }}
                  className={cn(
                    "inline-flex min-h-[40px] items-center justify-center whitespace-nowrap rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                    selected
                      ? "border-[#011a0f] bg-[#011a0f] text-white dark:border-primary dark:bg-primary dark:text-primary-foreground"
                      : "border-border bg-card text-foreground hover:bg-muted",
                  )}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          {/* Credit confirmation info line */}
          <div className="flex items-start gap-2 text-xs font-medium text-[#0b6b4f] dark:text-[#7be0b0] sm:text-[13px]">
            <Zap
              className="mt-0.5 h-4 w-4 shrink-0 text-[#12a46b] dark:text-[#7be0b0]"
              aria-hidden="true"
            />
            <span>{DEPOSIT_COPY.creditNotice}</span>
          </div>

          {/* Payer ownership notice: only rendered when configured (non-empty). */}
          {trimmedOwnershipNotice.length > 0 && (
            <div
              data-testid="deposit-ownership-notice"
              className="flex items-start gap-2.5 rounded-xl bg-muted px-3.5 py-3 text-xs text-muted-foreground"
            >
              <Info
                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="min-w-0 leading-relaxed">
                <span className="font-semibold text-foreground">
                  {DEPOSIT_COPY.ownershipNoticeLabel}
                </span>{" "}
                {trimmedOwnershipNotice}
              </p>
            </div>
          )}

          {errors.form && (
            <div className="rounded-lg bg-destructive/10 px-3 py-2" role="alert">
              <p className="text-sm text-destructive">{errors.form}</p>
            </div>
          )}

          <Button
            type="submit"
            size="lg"
            className={cn(
              "w-full text-sm font-semibold",
              isDisabled &&
                "bg-[#d6d3cb] text-[#6d7470] shadow-none disabled:opacity-100 dark:bg-muted dark:text-muted-foreground",
            )}
            disabled={isDisabled}
            aria-disabled={isDisabled}
          >
            {submitting ? <Spinner size="sm" /> : DEPOSIT_COPY.submitCta}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function PixGenerated({ qr, onReset }: { qr: PixQrCode; onReset: () => void }) {
  const t = useTranslations("depositPix");
  const [secs, setSecs] = useState<number | null>(() => remainingSeconds(qr.expiresAt));
  const [copied, setCopied] = useState(false);
  // Client-side expiry: only when there's a valid expiresAt that has passed.
  const expired = secs !== null && secs <= 0;
  const { ui, notFound, data } = usePixStatus(qr.txid, qr.status, expired);

  // NEW optional estimate (before payment): shown only when BOTH fields come.
  const estFee = formatBrlDecimal(qr.estimatedFee);
  const estNet = formatBrlDecimal(qr.estimatedNetAmount);
  const estimateLine =
    estFee && estNet
      ? `${t("estimate.fee")}: ${estFee} · ${t("estimate.youReceive")}: ${estNet}`
      : null;

  // NEW optional settlement breakdown (on confirmation): only present parts.
  const paidFmt = formatBrlDecimal(data?.requestedAmount);
  const feeFmt = formatBrlDecimal(data?.feeBrl);
  const creditedFmt = formatBrlDecimal(data?.creditedAmount);
  const settledLine = [
    paidFmt && `${t("settled.paid")} ${paidFmt}`,
    feeFmt && `${t("settled.fee")} ${feeFmt}`,
    creditedFmt && `${t("settled.credited")} ${creditedFmt}`,
  ]
    .filter((p): p is string => Boolean(p))
    .join(" · ");

  // Countdown tick (only when there is an expiresAt and it hasn't passed).
  useEffect(() => {
    if (secs === null || expired) return;
    const id = setInterval(() => setSecs(remainingSeconds(qr.expiresAt)), 1000);
    return () => clearInterval(id);
  }, [qr.expiresAt, secs, expired]);

  async function copy() {
    if (!qr.pixCopiaECola) return;
    try {
      await navigator.clipboard.writeText(qr.pixCopiaECola);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* leave the code visible for manual copy */
    }
  }

  // Terminal states.
  if (ui === "paid") {
    return (
      <Result
        tone="success"
        title="Pagamento confirmado!"
        body="O saldo já está disponível na sua conta."
      >
        {settledLine && (
          <p className="text-sm font-medium tabular-nums text-foreground">{settledLine}</p>
        )}
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild><Link href="/extrato"><Receipt className="h-4 w-4" />Ver extrato</Link></Button>
          <Button asChild variant="secondary"><Link href="/"><Home className="h-4 w-4" />Ir para o início</Link></Button>
        </div>
      </Result>
    );
  }
  if (ui === "failed") {
    return (
      <Result tone="error" title="Pagamento não concluído" body="O PIX não foi confirmado.">
        <Button onClick={onReset}>Gerar novo PIX</Button>
      </Result>
    );
  }
  if (notFound) {
    return (
      <Result tone="error" title="Depósito não encontrado" body="Não localizamos este depósito.">
        <Button onClick={onReset}>Gerar novo PIX</Button>
      </Result>
    );
  }
  if (expired) {
    return (
      <Result tone="neutral" title="PIX expirado" body="O prazo para pagamento acabou.">
        <Button onClick={onReset}>Gerar novo PIX</Button>
      </Result>
    );
  }

  // Waiting for payment.
  return (
    <Card>
      <CardContent className="space-y-5 pt-6">
        <div className="text-center">
          <p className="text-sm text-muted-foreground">Valor a pagar</p>
          <p className="font-serif text-3xl font-bold tabular-nums text-foreground">
            {qr.valor !== null
              ? qr.valor.toLocaleString("pt-BR", {
                  style: "currency",
                  currency: "BRL",
                })
              : "—"}
          </p>
          {estimateLine && (
            <p className="mt-1 text-xs text-muted-foreground">{estimateLine}</p>
          )}
        </div>

        <div className="flex flex-col items-center gap-4">
          {qr.pixCopiaECola ? (
            <div className="rounded-2xl bg-white p-4">
              <QRCodeSVG value={qr.pixCopiaECola} size={200} level="M" />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">QR indisponível.</p>
          )}

          <Button
            type="button"
            size="lg"
            variant="secondary"
            className="w-full gap-2"
            onClick={copy}
            disabled={!qr.pixCopiaECola}
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Código copiado" : "Copiar código PIX"}
          </Button>
        </div>

        {secs !== null ? (
          <div
            className="flex items-center justify-center gap-2 text-sm text-muted-foreground"
            role="timer"
            aria-live="polite"
            aria-label={`Expira em ${formatCountdown(secs)}`}
          >
            <Clock className="h-4 w-4" />
            Expira em{" "}
            <span className="font-medium tabular-nums text-foreground">
              {formatCountdown(secs)}
            </span>
          </div>
        ) : (
          <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Clock className="h-4 w-4" />
            Aguardando pagamento
          </p>
        )}

        <p className="text-center text-sm text-muted-foreground">
          Pague no app do seu banco. O saldo entra quando o pagamento for confirmado.
        </p>
      </CardContent>
    </Card>
  );
}

function Result({
  tone,
  title,
  body,
  children,
}: {
  tone: "success" | "error" | "neutral";
  title: string;
  body: string;
  children: React.ReactNode;
}) {
  const ring =
    tone === "success"
      ? "bg-[#12a46b]/10 text-[#0b6b4f] dark:text-[#7be0b0]"
      : tone === "error"
        ? "bg-destructive/10 text-destructive"
        : "bg-muted text-muted-foreground";
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
        <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ${ring}`}>
          {tone === "success" ? <Check className="h-6 w-6" /> : <Clock className="h-6 w-6" />}
        </span>
        <div>
          <h2 className="text-lg font-semibold text-foreground">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{body}</p>
        </div>
        {children}
      </CardContent>
    </Card>
  );
}
