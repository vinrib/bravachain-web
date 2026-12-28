import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { helpCenterUrl, platformTerms } from "./public-links";

const TERMS = "NEXT_PUBLIC_BRAVACHAIN_TERMS_URL";
const PRIVACY = "NEXT_PUBLIC_BRAVACHAIN_PRIVACY_URL";
const VERSION = "NEXT_PUBLIC_BRAVACHAIN_TERMS_VERSION";
const HELP = "NEXT_PUBLIC_BRAVACHAIN_HELP_URL";

beforeEach(() => {
  vi.stubEnv(TERMS, "https://exemplo.invalid/termos");
  vi.stubEnv(PRIVACY, "https://exemplo.invalid/privacidade");
  vi.stubEnv(VERSION, " 2026-12 ");
});
afterEach(() => vi.unstubAllEnvs());

describe("terms of the platform", () => {
  it("reads the links and the version", () => {
    expect(platformTerms()).toEqual({
      termsUrl: "https://exemplo.invalid/termos",
      privacyUrl: "https://exemplo.invalid/privacidade",
      version: "2026-12",
    });
  });

  it.each([TERMS, PRIVACY, VERSION])("has none without %s", (name) => {
    vi.stubEnv(name, undefined);
    expect(platformTerms()).toBeNull();
    vi.stubEnv(name, "  ");
    expect(platformTerms()).toBeNull();
  });

  it.each(["2026-12", "v1.0_b", "3", "a".repeat(32)])("takes the version %s", (version) => {
    vi.stubEnv(VERSION, version);
    expect(platformTerms()?.version).toBe(version);
  });

  it.each(["2026/12", "versão-1", "v 1", "v1\nv2", "a".repeat(33)])(
    "has none with the version %j, which the API refuses",
    (version) => {
      vi.stubEnv(VERSION, version);
      expect(platformTerms()).toBeNull();
    },
  );

  it.each([TERMS, PRIVACY])("has none when %s is not https", (name) => {
    for (const url of ["http://exemplo.invalid", "javascript:alert(1)", "/termos", "https://"]) {
      vi.stubEnv(name, url);
      expect(platformTerms()).toBeNull();
    }
  });
});

describe("help center", () => {
  it("only has a link that is https", () => {
    vi.stubEnv(HELP, undefined);
    expect(helpCenterUrl()).toBeNull();
    vi.stubEnv(HELP, "http://exemplo.invalid/ajuda");
    expect(helpCenterUrl()).toBeNull();
    vi.stubEnv(HELP, "https://exemplo.invalid/ajuda");
    expect(helpCenterUrl()).toBe("https://exemplo.invalid/ajuda");
  });
});
