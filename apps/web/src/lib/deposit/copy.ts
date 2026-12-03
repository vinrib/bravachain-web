/**
 * Copy and configuration for the Depósito screen (pt-BR).
 *
 * Notice: DEPOSIT_PAYER_OWNERSHIP_NOTICE is intentionally empty by default.
 * The "Titularidade da conta pagadora" box is only rendered when this constant
 * is populated with the final product/legal copy (never a placeholder).
 */
export const DEPOSIT_PAYER_OWNERSHIP_NOTICE = "";

export interface DepositPresetChip {
  value: number;
  label: string;
  inputValue: string;
  ariaLabel: string;
}

export const DEPOSIT_PRESET_CHIPS: readonly DepositPresetChip[] = [
  {
    value: 500,
    label: "R$ 500",
    inputValue: "500,00",
    ariaLabel: "Preencher R$ 500,00",
  },
  {
    value: 1000,
    label: "R$ 1.000",
    inputValue: "1.000,00",
    ariaLabel: "Preencher R$ 1.000,00",
  },
  {
    value: 5000,
    label: "R$ 5.000",
    inputValue: "5.000,00",
    ariaLabel: "Preencher R$ 5.000,00",
  },
] as const;

export const DEPOSIT_COPY = {
  title: "Depósito",
  subtitlePrefix: "Adicione reais ao seu saldo com um PIX. Para receber do exterior, use as ",
  subtitleLink: "Instruções de recebimento",
  subtitleSuffix: ".",
  balanceLabel: "Saldo atual",
  balanceSubLabel: "em reais",
  amountLabel: "Quanto você quer depositar?",
  amountPlaceholder: "0,00",
  amountInvalidError: "Informe um valor válido.",
  creditNotice: "O valor é creditado no seu saldo em reais após a confirmação do PIX.",
  ownershipNoticeLabel: "Titularidade da conta pagadora:",
  submitCta: "Gerar PIX",
  defaultDescription: "Depósito Bravachain",
  recentTitle: "Depósitos recentes",
  recentViewStatement: "Ver extrato",
  recentEmpty: "Nenhum depósito ainda.",
  recentLoadError: "Não foi possível carregar os depósitos recentes.",
  recentRetry: "Tentar novamente",
  status: {
    credited: "Saldo creditado",
    waiting: "Aguardando pagamento",
    expired: "Expirado",
    failed: "Falhou",
  },
} as const;
