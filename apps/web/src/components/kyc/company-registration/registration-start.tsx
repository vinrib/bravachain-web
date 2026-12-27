import { useTranslations } from "next-intl";
import { Clock, FileText, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const COMPANY_ITEMS = [
  "data",
  "contract",
  "cnpjCard",
  "address",
  "balance",
  "orgChart",
  "revenue",
] as const;
const PEOPLE_ITEMS = ["identity", "address"] as const;

const ICON = "shrink-0 text-[#0b6b4f] dark:text-primary";

function Checklist({
  title,
  items,
  className,
}: {
  title: string;
  items: string[];
  className?: string;
}) {
  return (
    <section className={cn("min-w-0", className)}>
      <Card className="h-full p-4 md:px-[22px] md:py-5">
        <h2 className="text-[17px] font-bold text-foreground">{title}</h2>
        <ul className="mt-3.5 space-y-2.5">
          {items.map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-[14.5px] leading-snug text-foreground">
              <FileText className={cn(ICON, "mt-px h-[17px] w-[17px]")} aria-hidden="true" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

/**
 * "Antes de começar". On mobile the explanation comes before the lists and is
 * not in a card, so its wrappers are `contents` there and `order` places it.
 */
export function RegistrationStart({
  resume,
  busy,
  onResume,
}: {
  /** Given only when there is saved data and the progress is known. */
  resume: { done: number; total: number } | null;
  busy: boolean;
  onResume: () => void;
}) {
  const t = useTranslations("companyRegistration");

  return (
    <>
      {resume && (
        <section className="flex flex-wrap items-center gap-3.5 rounded-2xl bg-[#e4f4ec] px-[18px] py-4 text-[#0a4a37] ring-1 ring-inset ring-[#bce3d0] dark:bg-[#0e2f24] dark:ring-[#1e5a45] dark:text-[#c9efdc]">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white dark:bg-card">
            <Save className={cn(ICON, "h-5 w-5")} aria-hidden="true" />
          </span>
          <div className="min-w-[200px] flex-1">
            <h2 className="text-[15.5px] font-bold">{t("resume.title")}</h2>
            <p className="mt-0.5 text-sm">{t("resume.progress", resume)}</p>
          </div>
          <Button className="text-[15px]" disabled={busy} onClick={onResume}>
            {t("resume.action")}
          </Button>
        </section>
      )}

      <div className="flex flex-col gap-3 md:grid md:grid-cols-2 md:gap-[18px]">
        <Checklist
          className="order-3 md:order-none"
          title={t("start.company.title")}
          items={COMPANY_ITEMS.map((item) => t(`start.company.${item}`))}
        />

        <div className="contents md:flex md:flex-col md:gap-3.5">
          <Checklist
            className="order-4 md:order-none"
            title={t("start.people.title")}
            items={PEOPLE_ITEMS.map((item) => t(`start.people.${item}`))}
          />

          <Card className="contents md:flex md:flex-1 md:flex-col md:gap-3.5 md:px-[22px] md:py-5">
            <div className="order-1 flex items-start gap-3 md:order-none">
              <Clock className={cn(ICON, "mt-px h-[22px] w-[22px]")} aria-hidden="true" />
              <div>
                <p className="text-base font-bold text-foreground">{t("start.time.title")}</p>
                <p className="mt-0.5 text-[14.5px] text-muted-foreground">{t("start.time.body")}</p>
              </div>
            </div>
            <div className="order-2 rounded-[14px] border border-border bg-background/40 px-4 py-3.5 text-[14.5px] md:order-none">
              <p className="font-bold text-foreground">{t("start.why.title")}</p>
              <p className="mt-1 leading-normal text-muted-foreground">{t("start.why.body")}</p>
            </div>
            <p className="order-5 text-[13.5px] leading-normal text-muted-foreground md:order-none">
              {t("start.review")}
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
