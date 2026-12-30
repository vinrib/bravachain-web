"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useLocale } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { controlClass, controlFocusClass, Field, fieldAria } from "@/components/ui/field";
import { pickLocalizedCatalogText } from "@/lib/receive/purpose-format";
import { getPurposeCodes } from "@/lib/send-abroad/api";
import type { PurposeCode } from "@/lib/send-abroad/types";
import { cn } from "@/lib/utils";
import { Loading, Notice, StepActions } from "./parts";
import { useRequest } from "./use-request";

export interface Purpose {
  code: string;
  description: PurposeCode["description"];
  /** Range of the payment when it was chosen; `null` if it was not known. */
  band: string | null;
}

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

function matches({ code, group, description }: PurposeCode, query: string): boolean {
  const texts = [code, ...Object.values(group), ...Object.values(description)];
  return texts.some((text) => typeof text === "string" && plain(text).includes(query));
}

export function PurposeStep({
  band,
  value,
  cleared,
  onChange,
  onBack,
  onNext,
}: {
  band: string | null;
  value: Purpose | null;
  /** The earlier choice was of another range. */
  cleared: boolean;
  onChange: (value: Purpose) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const t = useTranslations("sendAbroad");
  const { locale } = useLocale();
  const [query, setQuery] = useState("");
  const { state, reload } = useRequest(`codes:${band}`, (signal) => getPurposeCodes(band, signal));

  const groups = useMemo(() => {
    const byName = new Map<string, PurposeCode[]>();
    const wanted = plain(query.trim());
    for (const item of state.status === "ready" ? state.data : []) {
      if (!matches(item, wanted)) continue;
      const name = pickLocalizedCatalogText(item.group, locale) || "—";
      byName.set(name, [...(byName.get(name) ?? []), item]);
    }
    return [...byName];
  }, [state, query, locale]);

  const hint = { hint: `${t("purpose.hint")} ${t("purpose.source")}` };
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (value) onNext();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-foreground">{t("purpose.title")}</h2>
        {(band === "UP_TO_50K" || band === "ABOVE_50K") && (
          <span className="rounded-full bg-muted px-3 py-1 text-[13px] font-semibold text-foreground">
            {t("purpose.band", { band: t(`purpose.${band}`) })}
          </span>
        )}
      </div>
      {cleared && <Notice>{t("purpose.changed")}</Notice>}

      <Field id="purpose-search" label={t("purpose.search")} {...hint}>
        <input
          {...fieldAria("purpose-search", hint)}
          type="search"
          className={cn(controlClass, controlFocusClass, "h-12 w-full px-3.5")}
          value={query}
          autoComplete="off"
          onChange={(event) => setQuery(event.target.value)}
        />
      </Field>

      {state.status === "loading" && <Loading />}
      {state.status === "error" && (
        <Notice
          tone="alert"
          action={
            <Button type="button" variant="secondary" onClick={reload}>
              {t("retry")}
            </Button>
          }
        >
          {t(`errors.${state.reason}`)}
        </Notice>
      )}
      {state.status === "ready" && groups.length === 0 && (
        <p className="py-4 text-sm text-muted-foreground">{t("purpose.none")}</p>
      )}
      {groups.length > 0 && (
        <div
          role="radiogroup"
          aria-label={t("purpose.title")}
          className="relative max-h-[420px] space-y-4 overflow-y-auto rounded-xl border border-border p-3"
        >
          {groups.map(([name, items]) => (
            <div key={name}>
              <p className="flex justify-between gap-3 px-2 pb-1 text-[13px] text-muted-foreground">
                <span className="font-bold text-foreground">{name}</span>
                {t("purpose.codes", { count: items.length })}
              </p>
              {items.map((item) => (
                <label
                  key={item.code}
                  className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2.5 text-sm hover:bg-muted has-[:checked]:bg-primary/10"
                >
                  <input
                    type="radio"
                    name="purpose"
                    className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                    checked={value?.code === item.code}
                    onChange={() =>
                      onChange({ code: item.code, description: item.description, band })
                    }
                  />
                  <span className="min-w-0 flex-1 text-foreground">
                    {pickLocalizedCatalogText(item.description, locale)}
                  </span>
                  <span className="shrink-0 font-mono text-[13px] text-muted-foreground">
                    {item.code}
                  </span>
                </label>
              ))}
            </div>
          ))}
        </div>
      )}

      <StepActions onBack={onBack} hint={value ? null : t("purpose.choose")}>
        <Button type="submit" disabled={!value}>
          {t("continue")}
        </Button>
      </StepActions>
    </form>
  );
}
