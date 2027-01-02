/**
 * Backend endpoint paths, centralized.
 *
 * Reconciled against the backend OpenAPI (generated from src, NestJS, no global
 * prefix). The frontend uses the `public-api` surface (`/v1/*`) for auth,
 * wallet and withdrawals; KYC status/submit live under `/kyc` (no version
 * prefix). This is the single place to adjust if the backend routes change.
 */
export const endpoints = {
  auth: {
    /** POST { email, password } -> { user, accessToken, refreshToken } */
    login: "/v1/auth/login",
    /**
     * POST { name, email, password, documentNumber, accountType }
     * -> { user, accessToken, refreshToken, kycUrl, basicCompanyDataUrl,
     *      authorizedRepresentativeUrl } (Avenia links per account type)
     */
    signup: "/v1/auth/signup",
    /** POST { refreshToken } -> { user, accessToken, refreshToken } (rotation) */
    refresh: "/v1/auth/refresh",
    /**
     * POST { email } -> 200 { message } ALWAYS (never reveals whether the
     * account exists); 429 when rate-limited.
     *
     * NOTE: present on the backend (main @ 8c74ac1, in production) but not yet
     * reflected in the committed `openapi.json`. Do not hand-edit that schema;
     * regenerate it from the backend when convenient.
     */
    forgotPassword: "/v1/auth/forgot-password",
    /**
     * POST { token, newPassword } -> 200 { message: "Senha redefinida com
     * sucesso." }; 401 when the token is invalid, expired, or already used.
     *
     * NOTE: same stale-schema caveat as `forgotPassword` above.
     */
    resetPassword: "/v1/auth/reset-password",
    /** POST { token } (optional Bearer) -> { verified: true, emailVerifiedAt, message } */
    verifyEmail: "/v1/auth/verify-email",
    /** POST { email, captchaToken? } -> 200 { message } ALWAYS (no enumeration) */
    resendVerification: "/v1/auth/resend-verification",
    /** POST (Bearer) -> { message } — invalidates the stored refresh token */
    logout: "/v1/auth/logout",
    /** GET (Bearer) -> { id, email, name, kycStatus, role } */
    me: "/auth/me",
    /** GET (Bearer) -> { id, email, name, emailVerified, emailVerifiedAt, kycStatus } */
    meV1: "/v1/auth/me",
    /**
     * TOTP two-step login (ADMIN accounts with MFA active). Added by backend
     * PR #84 (in production). Field names follow the contract in `mfa-types.ts`;
     * reconcile with the backend OpenAPI once its Swagger is regeneratable.
     *
     * POST { mfaToken, code } | { mfaToken, recoveryCode } -> normal token pair
     */
    mfaVerify: "/v1/auth/mfa/verify",
    /** GET (Bearer, ADMIN) -> { enabled, enabledAt, recoveryCodesRemaining } (own MFA) */
    mfaStatus: "/v1/auth/mfa/status",
    /** POST (Bearer, ADMIN) -> { otpauthUri, qrDataUrl, secret } (enroll start) */
    mfaEnrollStart: "/v1/auth/mfa/enroll/start",
    /** POST (Bearer, ADMIN) { code } -> { recoveryCodes: string[] } (one time) */
    mfaEnrollConfirm: "/v1/auth/mfa/enroll/confirm",
    /** POST (Bearer, ADMIN) { code } -> { recoveryCodes } — new set, invalidates old */
    mfaRegenerate: "/v1/auth/mfa/recovery-codes/regenerate",
  },
  /**
   * ADMIN-only area: admin-user management (list/search/promote/demote, MFA
   * reset) and the admin's own MFA enrollment. All require Bearer + ADMIN on
   * the backend; the web gates by role too. There is no client or operation
   * review/decision route here — Bravachain does not approve, reject, or
   * limit clients or operations; only Avenia decides. The compliance-review
   * queue (clients, owners, documents) was removed entirely per board
   * directive (2026-10-31); reintroducing it requires a new ADR.
   */
  admin: {
    /** GET ?role=ADMIN&page&pageSize -> { items, page, pageSize, total } */
    users: "/v1/admin/users",
    /** GET ?email= (min 3) -> { items } (max 5) */
    usersSearch: "/v1/admin/users/search",
    /** POST { role: USER|ADMIN, reason } — 404 when ADMIN_ROLE_MANAGEMENT_ENABLED off */
    userRole: (userId: string) => `/v1/admin/users/${userId}/role`,
    /** POST { reason } — reset another admin's MFA */
    userMfaReset: (userId: string) => `/v1/admin/users/${userId}/mfa/reset`,
  },
  kyc: {
    /** GET -> { ready, localKycStatus, identityStatus?, ... } */
    status: "/kyc/status",
    /**
     * POST { name, redirectUrl?, documentNumber?, accountType? }
     * -> Avenia links (kycUrl for PF; basicCompanyDataUrl +
     *    authorizedRepresentativeUrl for PJ) + attemptId
     */
    submit: "/kyc/submit",
  },
  wallet: {
    /** GET (Bearer) -> { userId, accounts: [{ id, currency, balance, ... }] } */
    balance: "/v1/wallet",
    /** GET (Bearer) -> ledger entries (extrato) */
    history: "/v1/wallet/history",
  },
  statement: {
    /** GET (Bearer) ?startDate&endDate&type=ALL|INBOUND|WITHDRAWAL&page&limit(≤100)
     *  -> { summary, transactions[], pagination } */
    list: "/v1/statement",
    /** GET (Bearer) ?...&format=csv|pdf -> file (attachment) */
    export: "/v1/statement/export",
    /** GET (Bearer) type=inbound|withdrawal -> detail */
    detail: (type: string, id: string) => `/v1/statement/${type}/${id}`,
    /** GET (Bearer) -> application/pdf (attachment); 404 when the row has no `inbound` */
    inboundReceipt: (id: string) =>
      `/v1/statement/inbound/${encodeURIComponent(id)}/receipt`,
  },
  receipts: {
    /** GET (Bearer + KYB) ?page&limit -> { summary, receipts[], pagination } (só saques PIX concluídos) */
    list: "/v1/receipts",
    /** GET (Bearer) -> comprovante completo */
    detail: (withdrawalId: string) => `/v1/receipts/${withdrawalId}`,
    /** GET (Bearer) -> application/pdf (attachment) */
    pdf: (withdrawalId: string) => `/v1/receipts/${withdrawalId}/pdf`,
    /** POST (Bearer) { recipientEmail } -> { sent, recipientEmail } */
    sendEmail: (withdrawalId: string) => `/v1/receipts/${withdrawalId}/send-email`,
  },
  withdrawals: {
    /**
     * POST (Bearer, KYB-approved) { amountBrla, pixKey, pixKeyType } ->
     * 201 { withdrawalId, status: 'PROCESSING' } (accepted, under way) |
     * 202 { withdrawalId, status: 'PENDING', message } (accepted, provider
     * outcome not known yet — not an error, do not retry) | 503
     * WITHDRAW_PROVIDER_ERROR (definitive rejection; the amount is returned).
     * Poll GET below for status.
     */
    createPix: "/v1/withdraw/pix",
    /**
     * POST (Bearer) { amountBrla, pixKeyType? } -> { amountBrla, feeBrl,
     * netAmountBrl, currency }. Prévia de tarifa/líquido; NÃO executa o saque.
     */
    previewPix: "/v1/withdraw/pix/preview",
    /** GET (Bearer) -> últimos saques */
    list: "/v1/withdraw/pix",
  },
  /**
   * "Enviar ao exterior" (SWIFT). All require Bearer + approved KYB, and answer
   * 404 `{ code: "feature_disabled" }` while the API has them turned off.
   */
  swiftPayout: {
    /** GET -> { brlUnlocked?, usdUnlocked?, eurUnlocked?, swiftUsdUnlocked? } */
    availability: "/v1/withdraw/swift/availability",
    /** POST { outputCurrency, outputAmount, purposeCode? } -> quote. Moves nothing. */
    quote: "/v1/withdraw/swift/quote",
    /** GET ?band= -> { purposeCodes: [{ code, group, description, bands }] } */
    purposeCodes: (band: string | null) =>
      `/v1/withdraw/swift/purpose-codes${band ? `?band=${encodeURIComponent(band)}` : ""}`,
    /** POST (Idempotency-Key) -> { beneficiaryId } */
    beneficiaries: "/v1/withdraw/swift/beneficiaries",
    /** POST multipart (`file`, PDF) -> { documentId, ready } */
    documents: "/v1/withdraw/swift/documents",
    /** POST (Idempotency-Key): MOVES MONEY -> 201 | 202 PENDING | 200 repeated;
     *  GET ?page&limit -> { items, pagination } */
    root: "/v1/withdraw/swift",
    /** GET -> one send */
    detail: (id: string) => `/v1/withdraw/swift/${encodeURIComponent(id)}`,
    /** GET -> application/pdf, only when COMPLETED */
    receipt: (id: string) => `/v1/withdraw/swift/${encodeURIComponent(id)}/receipt`,
  },
  /**
   * Inbound remittance (Wire-In). All require Bearer + approved KYB except
   * `pay`/`payPdf`, which are public (share link for the importer).
   *
   * NOTE: present on the backend (`main`) but the committed `openapi.json` does
   * not type these request/response bodies; see apps/web/src/lib/receive/types.ts
   * for the manually-typed shapes. Do not hand-edit openapi.json.
   */
  profile: {
    /** GET -> { companyDisplayName, companyLogoUrl (signed 24h) };
     *  POST multipart (logo + companyDisplayName) to update. */
    branding: "/v1/profile/branding",
  },
  onboarding: {
    /** GET (OnboardingController) -> { legalName, cnpj, cnae } (each string | null). */
    company: "/v1/onboarding/company",
    /** GET (OnboardingController) -> KYB status + documents sent/pending. */
    status: "/v1/onboarding/status",
    /** POST multipart (`file`, PDF/JPEG/PNG up to 10 MB) -> { documentId, type, fileName, fileSizeKb }. */
    uploadDocument: (type: string) =>
      `/v1/onboarding/documents/${encodeURIComponent(type)}`,
    /** GET (KybDossierController) -> the whole company registration. 404
     *  `{ code: "feature_disabled" }` while the API has it turned off. */
    dossier: "/v1/onboarding/dossier",
    /** GET -> what is missing per rail (brl/usd/eur/intl). */
    dossierCompleteness: "/v1/onboarding/dossier/completeness",
    /** POST, no body -> { pronto: true }. Creates the account at Avenia: only on a
     *  click. 409 `dossier_incomplete` | `account_needs_support`, 403
     *  `EMAIL_NOT_VERIFIED`, 503 `account_unavailable`. */
    dossierAccount: "/v1/onboarding/dossier/account",
    /** GET -> the terms of Avenia. 409 `account_not_ready`, 503 `terms_unavailable`. */
    dossierTerms: "/v1/onboarding/dossier/terms",
    /** POST { versao: number, aceito: true }. 409 `terms_version_changed`, 503 `terms_accept_failed`. */
    dossierTermsAccept: "/v1/onboarding/dossier/terms/accept",
    /** GET -> { situacao, mensagem, atualizadoEm, podeReenviar }; POST
     *  { declaracao: true, termosVersao } -> 202 with the same body. */
    dossierSubmission: "/v1/onboarding/dossier/submission",
    /** POST, as the one above, after a submission that can be sent again. */
    dossierSubmissionResend: "/v1/onboarding/dossier/submission/resend",
    /** PUT partial (absent = unchanged, null = clear) -> dossier + `lockedFields`.
     *  Every write answers 409 `dossier_locked` once the registration was sent. */
    dossierCompany: "/v1/onboarding/dossier/company",
    /** PUT partial (absent = unchanged, null = clear) -> dossier. */
    dossierDeclarations: "/v1/onboarding/dossier/declarations",
    /** POST (`fullName` required) -> { id }. 409: the CPF is of another person here. */
    dossierPeople: "/v1/onboarding/dossier/people",
    /** PATCH partial (absent = unchanged, null = clear) -> { id }; DELETE. */
    dossierPerson: (id: string) => `/v1/onboarding/dossier/people/${encodeURIComponent(id)}`,
    /** POST multipart (`file`); the person and the date go in the query. */
    dossierPersonDocument: (type: string, personId: string, issuedAt?: string | null) => {
      const query = new URLSearchParams({ personId, ...(issuedAt ? { issuedAt } : {}) });
      return `/v1/onboarding/dossier/documents/${encodeURIComponent(type)}?${query}`;
    },
    /** POST multipart (`file`), with no person; the date it asks for goes in the query. */
    dossierCompanyDocument: (
      type: string,
      date: { issuedAt?: string; referenceDate?: string } = {},
    ) => {
      const query = new URLSearchParams(date).toString();
      return `/v1/onboarding/dossier/documents/${encodeURIComponent(type)}${query && `?${query}`}`;
    },
  },
  /**
   * Read-only Avenia sub-account operational limits (GET /v1/limits).
   * Requires Bearer + approved KYB. Bravachain never defines or enforces limits.
   */
  limits: {
    root: "/v1/limits",
  },
  /**
   * ACAM (BCB international-transfer) purpose-code catalog (Avenia passthrough).
   * Optional `?band=UP_TO_50K|ABOVE_50K`. Never hardcoded on the frontend.
   */
  purposeCodes: {
    /** GET (Bearer) ?band=UP_TO_50K|ABOVE_50K -> { purposeCodes: [...] } */
    catalog: "/v1/purpose-codes",
  },
  receive: {
    /** GET (Bearer + KYB) ?page&limit&purposeCodeStatus -> paginated InboundRemittance list */
    list: "/v1/receive",
    /** GET (Bearer + KYB) -> { accounts: DedicatedAccount[], pendingCurrencies } */
    accounts: "/v1/receive/accounts",
    /**
     * GET (Bearer + KYB) ?purposeCodeStatus=AWAITING|INFORMED&page&limit
     * -> { items: ReceivePurposeCodeItem[], pagination }.
     */
    purposeCodes: "/v1/receive/purpose-codes",
    /**
     * PATCH (Bearer + KYB + Idempotency-Key) { purposeCode } -> { ticketId, status: "INFORMED", purposeCode, ticket }.
     * Avenia validates the code (400/404/409 repassed).
     */
    informPurposeCode: (ticketId: string) =>
      `/v1/receive/${encodeURIComponent(ticketId)}/purpose-code`,
    /** POST (Idempotency-Key) { method, amount, pixKey? } -> CreateReceiveResponse */
    requestPayment: "/v1/receive/request-payment",
    /** GET -> { pixKey }; PUT { pixKey } -> { pixKey, message }; DELETE -> { pixKey:null, message } */
    pixKey: "/v1/receive/pix-key",
    /** GET -> formatted bank-transfer instructions */
    instructions: (ticketId: string) => `/v1/receive/${ticketId}/instructions`,
    /** GET -> { ticketId, method, status, ... } */
    status: (ticketId: string) => `/v1/receive/${ticketId}/status`,
    /** GET (public) -> instructions + exporter + createdAt; 404/410 */
    pay: (shareToken: string) => `/v1/receive/pay/${shareToken}`,
    /** GET (public) -> application/pdf */
    payPdf: (shareToken: string) => `/v1/receive/pay/${shareToken}/pdf`,
    /** POST -> renews the share link (+30d). Uses InboundRemittance.id, NOT ticketId. */
    renewToken: (id: string) => `/v1/receive/${id}/renew-token`,
  },
  /**
   * Deposit via PIX. POST creates a QR (Idempotency-Key); GET polls status.
   * Responses are not typed in the committed openapi.json.
   */
  deposit: {
    /** POST (Idempotency-Key) { valor, descricao } -> { txid, pixCopiaECola, expiresAt, status, ... } */
    pixQrCode: "/v1/pix/qrcode",
    /** GET -> { txid, status, ... } */
    pixStatus: (txid: string) => `/v1/pix/status/${txid}`,
  },
  /**
   * Outbound remittance ("Enviar"): send BRL/USD/EUR to a beneficiary, settled
   * by Avenia. Contract from the API 13/14 final report; not yet on `main`, so
   * the frontend uses typed mocks (apps/web/src/lib/send) until it lands. All
   * require Bearer; `create` carries an Idempotency-Key (UUID v4, reused on
   * retry). Do not hand-edit openapi.json — regenerate when the routes ship.
   */
  send: {
    /** GET -> { channels: [{ currency, available, ... }] } (available gates each card) */
    channels: "/v1/send/channels",
    /** GET -> saved beneficiaries; POST -> create; DELETE (id) -> remove */
    beneficiaries: "/v1/send/beneficiaries",
    /** DELETE (Bearer) -> removes one saved beneficiary */
    beneficiary: (id: string) => `/v1/send/beneficiaries/${id}`,
    /** GET -> two-level purpose codes (finalidade); the official list comes from Avenia */
    purposeCodes: "/v1/send/purpose-codes",
    /**
     * POST { currency, sendAmount|receiveAmount, ... } -> { quoteId, lines,
     * referenceRate, expiresAt, isEstimate, balanceBrl, enoughBalance,
     * invoiceRequired }. A line with value 0 is not displayed.
     */
    quote: "/v1/send/quote",
    /** POST (Idempotency-Key) { quoteId, beneficiaryId, ... } -> created send; GET -> list */
    root: "/v1/send",
    /** GET (Bearer) -> one send detail */
    detail: (id: string) => `/v1/send/${id}`,
    /** GET (Bearer) -> receipt payload for the send */
    receipt: (id: string) => `/v1/send/${id}/receipt`,
  },
  /**
   * FX rates (Cotações). Responses are not typed in the committed openapi.json;
   * the frontend normalizers (apps/web/src/lib/rates) map the real keys.
   */
  rates: {
    /** GET -> { USD_BRL, EUR_BRL } live rates (no pair param). */
    live: "/v1/rates/live",
    /** GET ?pair=USD_BRL|EUR_BRL&period=1D|1W|1M|3M|1Y -> { pair, period, dataPoints, stats } */
    history: "/v1/rates/history",
    /** GET ?pair&amount -> { pair, amount, result, rate } */
    convert: "/v1/rates/convert",
    /** GET list; POST create; PATCH {id}; DELETE {id} — rate alerts (Bearer). */
    alerts: "/v1/rates/alerts",
    alert: (id: string) => `/v1/rates/alerts/${id}`,
  },
  /**
   * Financial dashboard. All GET (Bearer) with ?period=30d|90d|12m|ytd.
   * NOTE: responses are not typed in the committed openapi.json — the frontend
   * normalizers (apps/web/src/lib/dashboard) map the real keys defensively.
   */
  dashboard: {
    summary: "/v1/dashboard/financial/summary",
    tpv: "/v1/dashboard/financial/tpv",
    rates: "/v1/dashboard/financial/rates",
    rails: "/v1/dashboard/financial/rails",
    /** Combined payload (if used). */
    financial: "/v1/dashboard/financial",
  },
} as const;

export type Endpoints = typeof endpoints;
