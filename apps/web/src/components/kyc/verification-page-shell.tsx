import { Spinner } from "@/components/ui/spinner";

/** Heading + column of /configuracoes/verificacao, for every account type. */
export function VerificationPageShell({
  title = "Verificação",
  subtitle = "Status da verificação da empresa e documentos.",
  children,
}: {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-serif text-[30px] font-bold text-foreground">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}

export function VerificationLoading() {
  return (
    <VerificationPageShell>
      <div className="flex h-48 items-center justify-center">
        <Spinner size="lg" />
      </div>
    </VerificationPageShell>
  );
}
