import { useTranslations } from "next-intl";
import { ChevronLeft, Info, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Id of the reason why the main button is off, for its `aria-describedby`. */
export const BLOCKED_ID = "cadastro-blocked";

/** The buttons under every step. `children` is the main one. */
export function StepBar({
  isStart = false,
  busy,
  backOnPhone = true,
  blocked,
  onBack,
  onSaveForLater,
  children,
}: {
  isStart?: boolean;
  busy: boolean;
  backOnPhone?: boolean;
  /** Why the main button is off. */
  blocked: string | null;
  onBack: () => void;
  onSaveForLater: () => void;
  children?: React.ReactNode;
}) {
  const t = useTranslations("companyRegistration.actions");
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3.5 md:flex-row md:items-center md:gap-3">
      {!isStart && (
        <Button
          variant="secondary"
          size="lg"
          className={cn("order-last px-5 text-[15px] md:order-none", !backOnPhone && "max-md:hidden")}
          disabled={busy}
          onClick={onBack}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          {t("back")}
        </Button>
      )}
      {blocked && (
        <p
          id={BLOCKED_ID}
          className="flex min-w-0 items-start gap-2 text-sm text-muted-foreground md:flex-1"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{blocked}</span>
        </p>
      )}
      <Button
        variant="secondary"
        size="lg"
        className={
          isStart
            ? "order-2 px-5 text-[15px] md:hidden"
            : "order-2 px-5 text-[15px] md:order-none md:ml-auto"
        }
        disabled={busy}
        onClick={onSaveForLater}
      >
        <Save className="h-4 w-4" aria-hidden="true" />
        {t("saveForLater")}
      </Button>
      {children}
    </div>
  );
}
