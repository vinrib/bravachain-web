/** Bodies of `/v1/onboarding/dossier*` as the API sends them. Tests only. */

type Fields = Record<string, unknown>;

/** An untouched dossier, with the given fields replaced. */
export function dossierBody(over: { empresa?: Fields; declaracoes?: Fields } = {}) {
  const address = { street: null, city: null, state: null, postalCode: null, country: null };
  const { endereco, ...empresa } = over.empresa ?? {};
  return {
    empresa: {
      razaoSocial: null,
      cnpj: null,
      cnae: null,
      dataConstituicao: null,
      naturezaJuridica: null,
      naicsCode: null,
      businessDescription: null,
      website: null,
      socialMediaUrl: null,
      companyEmail: null,
      employeeCount: null,
      endereco: endereco === null ? null : { ...address, ...(endereco as Fields | undefined) },
      addressIsVirtual: null,
      ...empresa,
    },
    declaracoes: {
      accountPurposes: [],
      fundSources: [],
      avgMonthlyRevenueBand: null,
      annualRevenueUsd: null,
      estimatedMonthlyVolumeUsd: null,
      expectedMonthlyDepositsBand: null,
      monthlyTxCountBand: null,
      openingReason: null,
      bearerShares: null,
      actsForThirdParties: null,
      belongsToFoundation: null,
      isRegulated: null,
      licenseType: null,
      licenseCountry: null,
      notRegulatedJustification: null,
      mainClientCountries: [],
      issuedToken: null,
      tokenSaleInfo: null,
      accountUseDescription: null,
      ...over.declaracoes,
    },
    pessoas: [] as unknown[],
    documentosEmpresa: [] as unknown[],
  };
}

export const missing = (etapa: string, chave = "item") => ({ chave, rotulo: "Item", etapa });

type Missing = ReturnType<typeof missing>[];

/** A completeness body; a rail is complete unless something is given for it. */
export function completenessBody(
  over: { brl?: Missing; usd?: Missing; eur?: Missing; intl?: Missing } = {},
) {
  const rail = (faltando: Missing = []) => ({ completo: faltando.length === 0, faltando });
  return {
    rails: {
      brl: rail(over.brl),
      usd: rail(over.usd),
      eur: rail(over.eur),
      intl: rail(over.intl),
    },
    avisos: [] as unknown[],
  };
}
