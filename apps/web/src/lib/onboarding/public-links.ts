/**
 * Links and version that come from the environment. Each variable is written in
 * full: Next.js only puts in the bundle the ones it can read in the code.
 */

/** Only https: anything else would be a broken link, or a dangerous one. */
export function httpsUrl(value: string | undefined): string | null {
  const url = value?.trim() ?? "";
  if (!URL.canParse(url)) return null;
  return new URL(url).protocol === "https:" ? url : null;
}

export interface PlatformTerms {
  termsUrl: string;
  privacyUrl: string;
  version: string;
}

/** The terms of Bravachain, or `null` when anything of them is not configured. */
export function platformTerms(): PlatformTerms | null {
  const termsUrl = httpsUrl(process.env.NEXT_PUBLIC_BRAVACHAIN_TERMS_URL);
  const privacyUrl = httpsUrl(process.env.NEXT_PUBLIC_BRAVACHAIN_PRIVACY_URL);
  const version = process.env.NEXT_PUBLIC_BRAVACHAIN_TERMS_VERSION?.trim();
  return termsUrl && privacyUrl && version ? { termsUrl, privacyUrl, version } : null;
}

/** The help center; `null` while there is no address for it. */
export const helpCenterUrl = () => httpsUrl(process.env.NEXT_PUBLIC_BRAVACHAIN_HELP_URL);
