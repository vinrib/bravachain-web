import { cn } from "@/lib/utils";
import { statusClasses, type StatusTone } from "@/lib/statement/status";

/**
 * Status etiqueta (Processando / Concluído / Falhou / Em verificação…) — a pill
 * with a colored dot, matching the design. Tone drives the colors; label is the
 * pt-BR text. Reused across Extrato, Recebimentos and Saque.
 */
export function StatusBadge({
  label,
  tone,
  className,
  solid = false,
}: {
  label: string;
  tone: StatusTone;
  className?: string;
  /** Filled "success" pill (Extrato and its receipt). Other tones do not change. */
  solid?: boolean;
}) {
  const { pill, dot } = statusClasses(tone);
  if (solid && tone === "success") {
    // White on #0b6b4f is 6.5:1, in both themes.
    return (
      <span
        className={cn(
          "inline-flex items-center whitespace-nowrap rounded-full bg-[#0b6b4f] px-2.5 py-1 text-xs font-medium text-white",
          className,
        )}
      >
        {label}
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium",
        pill,
        className,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", dot)} />
      {label}
    </span>
  );
}
