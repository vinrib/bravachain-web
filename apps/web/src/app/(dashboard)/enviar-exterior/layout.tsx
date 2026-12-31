import { notFound } from "next/navigation";
import { featureFlags } from "@/lib/feature-flags";

/** Gated by NEXT_PUBLIC_FEATURE_ENVIAR_EXTERIOR (default OFF): 404s the whole tree. */
export default function EnviarExteriorLayout({ children }: { children: React.ReactNode }) {
  if (!featureFlags.enviarExterior) notFound();
  return <>{children}</>;
}
