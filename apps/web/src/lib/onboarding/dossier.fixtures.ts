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

/** A person with nothing but the name, with the given fields replaced. */
export function personBody(over: Fields = {}) {
  const address = { street: null, city: null, state: null, postalCode: null, country: null };
  const { endereco, ...rest } = over;
  return {
    id: "p1",
    fullName: "Ana Ribeiro",
    cpf: null,
    dateOfBirth: null,
    roles: [] as unknown,
    ownershipPercent: null,
    ownershipIsIndirect: false,
    officerTitle: null,
    nationality: null,
    birthCountry: null,
    email: null,
    phone: null,
    endereco: { ...address, ...(endereco as Fields | undefined) },
    docType: null,
    docNumber: null,
    docIssuerCountry: null,
    docExpiryDate: null,
    acceptsTerms: false,
    documentos: [] as unknown[],
    ...rest,
  };
}

/** A document as it is inside a person. */
export const documentBody = (type: string, over: Fields = {}) => ({
  id: `doc-${type}`,
  type,
  personId: "p1",
  issuedAt: null,
  referenceDate: null,
  sizeBytes: 10,
  mimeType: "image/png",
  status: "READY",
  createdAt: "2026-12-01T10:00:00.000Z",
  ...over,
});

/** The body of `/submission`, in any situation. */
export const submissionBody = (situacao = "nao_enviado", over: Fields = {}) => ({
  situacao,
  mensagem: situacao === "nao_enviado" ? null : `Mensagem da API: ${situacao}`,
  atualizadoEm: situacao === "nao_enviado" ? null : "2026-12-20T01:30:00.000Z",
  podeReenviar: false,
  ...over,
});

/** The body of `/terms`, out of order as the API may send it. */
export const termsBody = (over: Fields = {}) => ({
  obrigatorio: true,
  versao: "v1",
  aceito: false,
  aceitoEm: null,
  documentos: [
    { ordem: 2, nome: "Privacidade", url: "https://avenia.invalid/privacidade" },
    { ordem: 1, nome: "Termos de uso", url: "https://avenia.invalid/termos" },
  ],
  ...over,
});

export const missing = (etapa: string, chave = "item", pessoaId?: string) => ({
  chave,
  rotulo: "Item",
  etapa,
  ...(pessoaId ? { pessoaId } : {}),
});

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
