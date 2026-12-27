import { notFound } from "next/navigation";
import { CompanyRegistration } from "@/components/kyc/company-registration/company-registration";
import { featureFlags } from "@/lib/feature-flags";
import { parseStep } from "@/lib/onboarding/registration-steps";

/** Gated by NEXT_PUBLIC_FEATURE_CADASTRO_EMPRESA (default OFF). */
export default async function EmpresaCadastroPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  if (!featureFlags.cadastroEmpresa) notFound();
  const { etapa } = await searchParams;
  return <CompanyRegistration step={parseStep(etapa)} />;
}
