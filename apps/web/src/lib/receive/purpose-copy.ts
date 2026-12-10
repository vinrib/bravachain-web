/**
 * Centralized pt-BR copy for the "Finalidade do recebimento" flow
 * (ACAM / BCB purpose codes for USD/EUR inbound deposits).
 *
 * Regulatory guardrails:
 * - Avenia validates and decides; Bravachain only collects and forwards the code.
 * - Never claim or imply that Bravachain approves, rejects, validates, limits,
 *   or holds any operation.
 * - Never invent deadlines, penalties, or regulatory consequences.
 * - Never use prohibited terms from `bravachain-api/src/common/client-text-policy.ts`.
 */
export const RECEIVE_PURPOSE_COPY = {
  nav: {
    menuLabel: "Recebimentos",
    pendingBadgeSingular: "1 depósito aguardando finalidade",
    pendingBadgePluralSuffix: "depósitos aguardando finalidade",
    shortcutTitle: "Finalidade dos recebimentos",
    shortcutDesc:
      "Consulte depósitos internacionais e informe o código de finalidade exigido pela Avenia.",
  },
  page: {
    backLabel: "Receber",
    title: "Finalidade do recebimento",
    subtitle:
      "Informe a finalidade dos recebimentos do exterior que exigem esse dado.",
    loadingLabel: "Carregando recebimentos…",
    errorTitle: "Não foi possível carregar os recebimentos",
    errorBody: "Tente carregar a lista novamente em instantes.",
    retryAction: "Tentar novamente",
    emptyAll:
      "Nenhum recebimento com finalidade a informar ou informada no momento.",
    emptyAwaiting: "Nenhum recebimento aguardando finalidade.",
    emptyInformed: "Nenhuma finalidade informada ainda.",
    emptyFilter: "Nenhum recebimento encontrado para este filtro.",
    listRegionLabel: "Lista de recebimentos e finalidade",
  },
  banner: {
    singlePending: "1 depósito aguardando finalidade",
    multiplePendingSuffix: "depósitos aguardando finalidade",
    body: "Informe o código de finalidade de cada operação. Depois de informado, ele não pode ser alterado.",
    action: "Informar finalidade",
    zeroPendingLive: "Nenhum depósito aguardando finalidade.",
  },
  filters: {
    groupLabel: "Filtrar por situação da finalidade",
    all: "Todos",
    awaiting: "Aguardando finalidade",
    informed: "Informadas",
  },
  table: {
    dateRef: "Data / Referência",
    currency: "Moeda",
    amount: "Valor de referência",
    purpose: "Finalidade",
    bandPrefix: "Faixa:",
    bandUpTo50k: "até US$ 50 mil",
    bandAbove50k: "acima de US$ 50 mil",
    detailAction: "Ver detalhe",
    paginationPrev: "Anterior",
    paginationNext: "Próxima",
    paginationOf: "de",
    paginationPage: "Página",
  },
  status: {
    awaitingBadge: "Aguardando finalidade",
    awaitingAction: "Informar finalidade",
    informedBadge: "Informada",
    informedAtPrefix: "Informada em",
    notApplicable: "Não se aplica",
    creditedBadge: "Creditado",
  },
  drawer: {
    title: "Finalidade da operação",
    sequencePrefix: "Operação",
    sequenceOf: "de",
    backAriaLabel: "Voltar",
    closeAriaLabel: "Fechar",
    intro:
      "A Avenia, que liquida a operação, exige essa informação para recebimentos do exterior.",
    fieldLabel: "Finalidade",
    catalogLoadingLabel: "Carregando lista de finalidades",
    catalogError: "Não foi possível carregar a lista de finalidades.",
    catalogRetry: "Tentar novamente",
    accountantHint:
      "Em caso de dúvida sobre qual código usar, consulte seu contador ou assessor. A Bravachain não indica códigos.",
    selectedPreviewPrefix: "Você vai informar:",
    irreversibleTitle: "A escolha é definitiva",
    irreversibleBody:
      "Depois de informado, o código desta operação não pode ser alterado. Confira com atenção antes de confirmar.",
    irreversibleCheckbox: "Entendi que o código não poderá ser alterado.",
    footerDisclaimer:
      "A lista é a publicada pela Avenia para a faixa da operação. A escolha é sua: a Bravachain não indica nenhum código.",
    submitAction: "Informar finalidade",
    submittingAction: "Enviando…",
    cancelAction: "Cancelar",
    disabledHint: "Escolha um código e marque a confirmação para continuar.",
  },
  selector: {
    placeholder: "Selecione a finalidade",
    languageGroupLabel: "Idioma das descrições",
    searchPlaceholder: "Buscar por categoria, código ou finalidade",
    searchAriaLabel: "Buscar por categoria, código ou finalidade",
    clearSearchAriaLabel: "Limpar busca",
    listboxLabel: "Códigos de finalidade",
    closeAriaLabel: "Fechar seletor de finalidade",
    backToCategories: "Voltar às categorias",
    noResults: "Nenhum código encontrado para essa busca.",
    emptyCatalog: "Nenhum código disponível na lista da Avenia.",
    providerTag: "Avenia",
    singleResultLive: "1 código encontrado.",
    multipleResultsLiveSuffix: "códigos encontrados.",
    categoriesLiveSuffix: "categorias disponíveis.",
  },
  outcomes: {
    successTitle: "Finalidade informada",
    successBodyPrefix: "O código",
    successBodySuffix:
      "foi registrado na Avenia para esta operação. Ele não pode mais ser alterado.",
    nextAction: "Informar a próxima",
    finishAction: "Concluir",
    invalidCode:
      "A Avenia não aceitou esse código de finalidade para esta operação. Escolha um código válido para a faixa informada.",
    notFound: "Operação não encontrada.",
    backToList: "Voltar para recebimentos",
    conflict:
      "A Avenia já tem um código de finalidade diferente informado para esta operação. Atualize a lista para ver o código registrado. Se precisar corrigi-lo, fale com o suporte.",
    refreshList: "Atualizar lista",
    unavailable:
      "Não foi possível enviar o código de finalidade para a Avenia agora. Tente novamente em instantes.",
    retrySubmit: "Tentar novamente",
    editSelection: "Alterar código",
  },
  detail: {
    sectionTitle: "Finalidade da operação",
    awaitingPrompt:
      "Informe o código de finalidade para concluir o registro desta operação na Avenia.",
    informedFootnote: "O código não pode ser alterado.",
  },
  kyb: {
    title: "Verificação necessária",
    body: "Conclua a verificação (KYB) da empresa para consultar e informar a finalidade dos recebimentos.",
    action: "Concluir verificação",
  },
} as const;
