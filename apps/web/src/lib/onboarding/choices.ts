/** Closed lists of the registration, in screen order. The values are the API's. */

/** `value` is what is stored, in any language; `key` is the text shown. */
export const LEGAL_NATURES = [
  { value: "Sociedade Limitada", key: "ltda" },
  { value: "Sociedade Anônima", key: "sa" },
  { value: "Sociedade Limitada Unipessoal", key: "slu" },
  { value: "Eireli", key: "eireli" },
  { value: "Empresário Individual", key: "ei" },
] as const;

export const BRAZILIAN_STATES = (
  "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO"
).split(" ");

export const ACCOUNT_PURPOSES = [
  "receive_payments_for_goods_and_services",
  "purchase_goods_and_services",
  "payroll",
  "ecommerce_retail_payments",
  "treasury_management",
  "investment_purposes",
  "third_party_money_transmission",
  "charitable_donations",
  "protect_wealth",
  "tax_optimization",
  "personal_or_living_expenses",
  "payments_to_friends_or_family_abroad",
  "other",
] as const;

export const FUND_SOURCES = [
  "sales_of_goods_and_services",
  "owners_capital",
  "business_loans",
  "inter_company_funds",
  "investment_proceeds",
  "sale_of_assets",
  "third_party_funds",
  "treasury_reserves",
  "grants",
  "legal_settlement",
  "pension_retirement",
] as const;

export const REVENUE_BANDS = [
  "LT_10K",
  "FROM_10K_TO_50K",
  "FROM_50K_TO_250K",
  "FROM_250K_TO_1M",
  "GT_1M",
] as const;

export const TX_COUNT_BANDS = [
  "LT_10",
  "FROM_10_TO_50",
  "FROM_50_TO_200",
  "FROM_200_TO_1000",
  "GT_1000",
] as const;

export const OFFICER_TITLES = [
  "CEO",
  "COO",
  "CFO",
  "CTO",
  "CCO",
  "DIRECTOR",
  "PRESIDENT",
  "VICE_PRESIDENT",
  "MANAGING_DIRECTOR",
  "MANAGING_PARTNER",
  "OWNER",
  "FOUNDER",
  "MANAGER",
  "AUTHORIZED_SIGNATORY",
  "CHAIRMAN",
  "BOARD_MEMBER",
  "GENERAL_PARTNER",
  "PARTNER",
  "SECRETARY",
  "TREASURER",
  "GENERAL_COUNSEL",
  "COMPTROLLER",
  "MEMBER",
] as const;

/** The first of a stored list is the principal; a new choice goes to the end. */
export function toggleChoice(chosen: readonly string[], value: string): string[] {
  return chosen.includes(value) ? chosen.filter((item) => item !== value) : [...chosen, value];
}

export function setPrincipal(chosen: readonly string[], value: string): string[] {
  return [value, ...chosen.filter((item) => item !== value)];
}
