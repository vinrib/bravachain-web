import { notFound } from "next/navigation";
import { featureFlags } from "@/lib/feature-flags";
import { PurposeCodesView } from "@/components/receive/purpose-codes-view";

export default function FinalidadeRecebimentoPage() {
  if (!featureFlags.finalidadeRecebimento) notFound();
  return <PurposeCodesView />;
}
