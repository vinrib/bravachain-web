import { notFound } from "next/navigation";
import { featureFlags } from "@/lib/feature-flags";

/**
 * Gates `/recebimentos/finalidade` behind NEXT_PUBLIC_FEATURE_FINALIDADE_RECEBIMENTO
 * (default OFF), in addition to the parent `/recebimentos` layout flag.
 */
export default function FinalidadeRecebimentoLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!featureFlags.finalidadeRecebimento) notFound();
  return <>{children}</>;
}
