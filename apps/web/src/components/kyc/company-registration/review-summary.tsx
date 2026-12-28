import { useLocale, useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { countryName } from "@/lib/countries";
import { ACTIVITIES } from "@/lib/onboarding/activities";
import { LEGAL_NATURES } from "@/lib/onboarding/choices";
import { cardsFor } from "@/lib/onboarding/company-files";
import type {
  CompanyDocument,
  CompanyFields,
  DeclarationFields,
  Person,
} from "@/lib/onboarding/dossier";
import {
  cnpjRule,
  dateRule,
  hiddenCpf,
  percentRule,
  postalCodeRule,
} from "@/lib/onboarding/fields";
import { COMPANY_FILE_TYPES, type CompanyFileType } from "@/lib/onboarding/files";
import { isAdministrator, isPartner } from "@/lib/onboarding/people";
import type { RegistrationStep } from "@/lib/onboarding/registration-steps";
import { countryOf } from "@/lib/onboarding/requirements";

type EditableStep = Extract<RegistrationStep, "empresa" | "atividade" | "socios" | "documentos">;

const CARDS = cardsFor({ virtual: true, indirect: true, thirdParties: true });

export interface ReviewData {
  company: CompanyFields;
  declarations: DeclarationFields;
  people: Person[];
  documents: CompanyDocument[];
}

/** What was filled in, step by step, each with the way back to it. */
export function ReviewSummary({
  data: { company, declarations, people, documents },
  today,
  busy,
  onEdit,
}: {
  data: ReviewData;
  today: string;
  busy: boolean;
  onEdit: (step: RegistrationStep) => void;
}) {
  const t = useTranslations("companyRegistration");
  const locale = useLocale();
  const block = { busy, onEdit };

  /** The text of a stored choice, or the choice itself when it is not known here. */
  const option = (group: "accountPurposes" | "fundSources" | "avgMonthlyRevenueBand" | "monthlyTxCountBand", value: string) => {
    const key = `activity.${group}.options.${value}` as "activity.accountPurposes.options.payroll";
    return t.has(key) ? t(key) : value;
  };
  const band = (group: "avgMonthlyRevenueBand" | "monthlyTxCountBand") => {
    const value = declarations[group];
    return value && option(group, value);
  };

  const nature = LEGAL_NATURES.find((item) => item.value === company.naturezaJuridica);
  const activity = ACTIVITIES.find((item) => item.value === company.naicsCode);
  const address = [
    company.addressStreet,
    company.addressCity,
    company.addressState,
    company.addressPostalCode &&
      postalCodeRule(countryOf(company)).format(company.addressPostalCode),
    company.addressCountry && countryName(company.addressCountry, locale),
  ];

  const documentName = (type: CompanyFileType) => {
    const card = CARDS.find((item) => item.type === type);
    if (card) return t(`documents.names.${card.key}`);
    return t(`documents.files.${type as "CONTRATO_SOCIAL"}`);
  };
  const sent = COMPANY_FILE_TYPES.filter((type) => documents.some((item) => item.type === type));

  const roleOf = ({ fields }: Person) => {
    const partner = isPartner(fields);
    const administrator = isAdministrator(fields);
    if (partner && administrator) return t("people.rowRoles.both");
    if (partner) return t("people.rowRoles.partner");
    return administrator ? t("people.rowRoles.administrator") : null;
  };

  return (
    <div className="grid items-start gap-3 lg:grid-cols-2 lg:gap-[18px]">
      <Block step="empresa" {...block}>
        <Rows
          rows={[
            [t("company.legalName"), company.razaoSocial],
            [t("company.cnpj"), company.cnpj && cnpjRule.format(company.cnpj)],
            [
              t("company.openingDate"),
              company.dataConstituicao && dateRule(today).format(company.dataConstituicao),
            ],
            [t("company.address"), address.filter(Boolean).join(", ")],
            [
              t("company.legalNature"),
              nature ? t(`company.natures.${nature.key}`) : company.naturezaJuridica,
            ],
            [
              t("company.activity"),
              activity ? `${activity.label} (${activity.value})` : company.naicsCode,
            ],
          ]}
        />
      </Block>

      <Block step="atividade" {...block}>
        <Rows
          rows={[
            [
              t("activity.accountPurposes.label"),
              declarations.accountPurposes.map((item) => option("accountPurposes", item)).join(", "),
            ],
            [
              t("activity.fundSources.label"),
              declarations.fundSources.map((item) => option("fundSources", item)).join(", "),
            ],
            [t("activity.avgMonthlyRevenueBand.label"), band("avgMonthlyRevenueBand")],
            [t("activity.monthlyTxCountBand.label"), band("monthlyTxCountBand")],
            [
              t("activity.clientCountries"),
              declarations.mainClientCountries.map((code) => countryName(code, locale)).join(", "),
            ],
          ]}
        />
      </Block>

      <Block step="socios" {...block}>
        {people.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("people.empty")}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {people.map((person) => {
              const { fullName, cpf, ownershipPercent } = person.fields;
              const details = [
                roleOf(person),
                isPartner(person.fields) &&
                  ownershipPercent &&
                  `${percentRule(locale).format(ownershipPercent)}%`,
                cpf && `${t("people.cpf")} ${hiddenCpf(cpf)}`,
              ].filter(Boolean);
              return (
                <li key={person.id}>
                  <p className="break-words text-sm font-semibold text-foreground">
                    {fullName ?? t("people.noName")}
                  </p>
                  {details.length > 0 && (
                    <p className="text-[13px] text-muted-foreground">{details.join(" · ")}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Block>

      <Block step="documentos" {...block}>
        {sent.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("review.noFiles")}</p>
        ) : (
          <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
            {sent.map((type) => (
              <li key={type}>{documentName(type)}</li>
            ))}
          </ul>
        )}
      </Block>
    </div>
  );
}

function Block({
  step,
  busy,
  onEdit,
  children,
}: {
  step: EditableStep;
  busy: boolean;
  onEdit: (step: RegistrationStep) => void;
  children: React.ReactNode;
}) {
  const t = useTranslations("companyRegistration");
  const name = t(`steps.${step}`);
  return (
    <section aria-label={name} className="min-w-0">
      <Card className="flex flex-col gap-3 p-4 md:px-[22px] md:py-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[17px] font-bold text-foreground">{name}</h2>
          <Button
            variant="ghost"
            size="sm"
            className="-my-2 -mr-3 px-3"
            disabled={busy}
            aria-label={t("review.editStep", { step: name })}
            onClick={() => onEdit(step)}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            {t("review.edit")}
          </Button>
        </div>
        {children}
      </Card>
    </section>
  );
}

function Rows({ rows }: { rows: Array<[label: string, value: string | null]> }) {
  const t = useTranslations("companyRegistration.review");
  return (
    <dl className="flex flex-col gap-2.5">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="text-[13px] text-muted-foreground">{label}</dt>
          <dd className="break-words text-sm font-medium text-foreground">
            {value || t("notInformed")}
          </dd>
        </div>
      ))}
    </dl>
  );
}
