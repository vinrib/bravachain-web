import { LineChart, CircleArrowDown, Building2, FileCheck2 } from "lucide-react";
import { featureFlags } from "@/lib/feature-flags";
import { RECEIVE_PURPOSE_COPY } from "@/lib/receive/purpose-copy";
import { sendHref } from "@/lib/send-abroad/entry-point";
import { PixIcon } from "@/components/icons/pix-icon";
import {
  HomeIcon,
  BankIcon,
  StatementIcon,
  RatesIcon,
  ReceiveIcon,
  DepositCardIcon,
  SendIcon,
  SettingsIcon,
} from "@/components/icons/nav-icons";

export interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const send = sendHref();

/**
 * Single source of truth for the dashboard navigation.
 * Order (flags on): Início, Dados de conta, Depósito, Instruções de recebimento,
 * Saque PIX, Extrato, Cotações, Dashboard financeiro. Configurações lives in the
 * sidebar footer (filtered out of the main loop there). Icons are custom SVGs
 * (see components/icons/nav-icons); Saque keeps the PIX mark and Dashboard the
 * line-chart.
 */
export const navItems: NavItem[] = [
  { href: "/", label: "Início", icon: HomeIcon },
  // Behind NEXT_PUBLIC_FEATURE_DADOS_CONTA (default off). Second option.
  ...(featureFlags.dadosConta
    ? [{ href: "/dados-de-conta", label: "Dados de conta", icon: BankIcon }]
    : []),
  // Behind NEXT_PUBLIC_FEATURE_DEPOSITO (default off).
  ...(featureFlags.deposito
    ? [{ href: "/deposito", label: "Depósito", icon: DepositCardIcon }]
    : []),
  // Behind NEXT_PUBLIC_FEATURE_RECEBIMENTOS (default off). "Recebimentos" foi
  // removido; o recebimento acontece via "Receber" (/instrucoes-de-recebimento).
  ...(featureFlags.recebimentos
    ? [
        {
          href: "/instrucoes-de-recebimento",
          label: "Receber",
          icon: ReceiveIcon,
        },
        ...(featureFlags.finalidadeRecebimento
          ? [
              {
                href: "/recebimentos/finalidade",
                label: RECEIVE_PURPOSE_COPY.nav.menuLabel,
                icon: FileCheck2,
              },
            ]
          : []),
      ]
    : []),
  // Behind NEXT_PUBLIC_FEATURE_ENVIAR and NEXT_PUBLIC_FEATURE_ENVIAR_EXTERIOR
  // (default off); one item only. "Enviar" (seta para cima) vai logo abaixo de
  // "Instruções de recebimento" e acima de "Saque PIX".
  ...(send ? [{ href: send, label: "Enviar", icon: SendIcon }] : []),
  { href: "/saque", label: "Saque PIX", icon: PixIcon },
  { href: "/extrato", label: "Extrato", icon: StatementIcon },
  // Behind NEXT_PUBLIC_FEATURE_COTACOES (default off).
  ...(featureFlags.cotacoes
    ? [{ href: "/cotacoes", label: "Cotações", icon: RatesIcon }]
    : []),
  // Behind NEXT_PUBLIC_FEATURE_DASHBOARD (default off).
  ...(featureFlags.dashboard
    ? [{ href: "/financeiro", label: "Dashboard financeiro", icon: LineChart }]
    : []),
  // Behind NEXT_PUBLIC_FEATURE_EMPRESA (default off).
  ...(featureFlags.empresa
    ? [{ href: "/empresa", label: "Empresa", icon: Building2 }]
    : []),
  // Settings lives in the sidebar footer; also surfaced in the mobile "Mais" sheet.
  { href: "/configuracoes", label: "Configurações", icon: SettingsIcon },
];

export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export interface MobileNavLink {
  key: string;
  href: string;
  /** Key relative to the `home.nav` locale namespace (e.g. `t(labelKey)` with `useTranslations("home.nav")`). */
  labelKey: string;
  /** Rendered `aria-hidden` — the slot's visible label already names the link. */
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}

/**
 * The four link slots of the mobile bottom bar (Web 14 — Marcia Alves mockup):
 * Início, Pagamentos, Extrato, Empresa. The elevated central "+" is NOT a link
 * (it opens the quick-actions sheet) and is rendered by `BottomNav` between
 * slots 2 and 3, so the bar reads Início · Pagamentos · (+) · Extrato · Empresa.
 *
 * Deliberately separate from `navItems` above — the sidebar keeps every flagged
 * route and its own labels; this bar is these four fixed slots only, labeled via
 * the `home.nav` locale namespace. Routes chosen per the task: Pagamentos →
 * `/saque` (Saque PIX) and Empresa → `/empresa` when `featureFlags.empresa` is
 * on, falling back to `/configuracoes` while the flag is off.
 */
export const mobileNavLinks: MobileNavLink[] = [
  { key: "home", href: "/", labelKey: "home", icon: HomeIcon },
  { key: "pagamentos", href: "/saque", labelKey: "pagamentos", icon: CircleArrowDown },
  { key: "extrato", href: "/extrato", labelKey: "extrato", icon: StatementIcon },
  {
    key: "empresa",
    href: featureFlags.empresa ? "/empresa" : "/configuracoes",
    labelKey: "empresa",
    icon: Building2,
  },
];
