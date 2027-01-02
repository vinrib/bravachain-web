import * as fs from "node:fs";
import * as path from "node:path";
import * as ts from "typescript";
import { describe, it, expect } from "vitest";
import pt from "./pt.json";
import en from "./en.json";
import es from "./es.json";
import { ACTIVITIES } from "@/lib/onboarding/activities";

/**
 * The Bravachain web app never approves/reviews on the user's behalf (only
 * Avenia decides) and never offers currency exchange (its margin is the
 * "Comissão Bravachain", not a spread/câmbio). Guards against either leaking
 * back into any locale string or any visible component/app copy.
 *
 * The compliance-review queue (clients, owners, documents) was removed
 * entirely per board directive (2026-10-31) — Bravachain never approves,
 * rejects, limits, or "reviews" a client or operation; only Avenia decides.
 * Reintroducing it requires a new ADR. See also `lib/admin/no-review-queue.test.ts`,
 * which locks down the route tree itself.
 */
const FORBIDDEN = [
  "spread",
  "câmbio",
  "cambio",
  "taxa de conversão",
  "convertid", // convertido(s), convertida(s), also in Spanish
  "being converted",
  "estamos analisando",
  "aprovamos",
  "reprovamos",
  "clientes em revisão",
  "fila de revisão",
  "revisão de compliance",
  "aprovar cliente",
  "reprovar cliente",
];

function hasForbiddenTerm(text: string, term: string): boolean {
  // "spread" is only forbidden as a standalone word, since internal API
  // fields (e.g. lib/statement/types.ts) legitimately use it as an identifier.
  if (term === "spread") return /\bspread\b/i.test(text);
  return text.toLowerCase().includes(term.toLowerCase());
}

function collectLeafStrings(value: unknown, path: string, out: Array<{ path: string; text: string }>) {
  if (typeof value === "string") {
    out.push({ path, text: value });
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      collectLeafStrings(child, path ? `${path}.${key}` : key, out);
    }
  }
}

describe.each([
  ["pt.json", pt],
  ["en.json", en],
  ["es.json", es],
])("locale %s has no forbidden copy", (_name, messages) => {
  const strings: Array<{ path: string; text: string }> = [];
  collectLeafStrings(messages, "", strings);

  it("contains translatable strings to check", () => {
    expect(strings.length).toBeGreaterThan(0);
  });

  for (const term of FORBIDDEN) {
    it(`never contains "${term}"`, () => {
      const hits = strings.filter(({ text }) => hasForbiddenTerm(text, term));
      expect(hits.map((h) => h.path)).toEqual([]);
    });
  }
});

// The company verification texts follow a stricter list than the older copy.
const COMPANY_VERIFICATION_FORBIDDEN =
  /c[âa]mbio|convers[ãa]o|conversi[óo]n|conversion|exchange|\bspread\b|markup|margem|margen|\bmargin\b|banco central|central bank|\bACAM\b|outputPurposeCode|\bTICKET\b|\bKYB\b|aprovamos|analisamos|liberamos|aprobamos|analizamos|liberamos|\bwe (approve|review|release)|segundos|seconds|garantido|garantizado|guaranteed/i;

describe.each([
  ["pt.json", pt],
  ["en.json", en],
  ["es.json", es],
])("company verification copy in %s", (_name, messages) => {
  it("has no forbidden term", () => {
    const strings: Array<{ path: string; text: string }> = [];
    collectLeafStrings(
      (messages as Record<string, unknown>).companyVerification,
      "companyVerification",
      strings,
    );
    expect(strings.length).toBeGreaterThan(0);
    expect(strings.filter(({ text }) => COMPANY_VERIFICATION_FORBIDDEN.test(text))).toEqual([]);
  });

  it("has no forbidden term, nor a deadline for Avenia's review, in the registration", () => {
    const strings: Array<{ path: string; text: string }> = [];
    collectLeafStrings(
      (messages as Record<string, unknown>).companyRegistration,
      "companyRegistration",
      strings,
    );
    expect(strings.length).toBeGreaterThan(0);
    expect(strings.filter(({ text }) => COMPANY_VERIFICATION_FORBIDDEN.test(text))).toEqual([]);
    expect(
      strings.filter(({ text }) => /dias? úteis|business days?|días? hábiles|\bhoras?\b|\bhours?\b/i.test(text)),
    ).toEqual([]);
  });

  it("has no forbidden term, nor any time promised, in the sending abroad", () => {
    const strings: Array<{ path: string; text: string }> = [];
    collectLeafStrings((messages as Record<string, unknown>).sendAbroad, "sendAbroad", strings);
    expect(strings.length).toBeGreaterThan(100);
    const forbidden = [
      COMPANY_VERIFICATION_FORBIDDEN,
      /cambia(l|is|ri[ao]s?)\b|\bforeign currency\b|\bdivisas?\b/i,
      /bravachain (n[ãa]o )?(aprova|rejeita|limita|analisa|approves|rejects|limits|reviews|aprueba|rechaza)/i,
      // `\b` does not know accents: it finds "dia" in "custódia".
      /(?<!\p{L})(dias?|days?|días?|horas?|hours?|minutos?|minutes?|instantes?|instantâneo|instantly)(?!\p{L})/iu,
      /e-?mail|correo/i,
    ];
    expect(strings.filter(({ text }) => forbidden.some((term) => term.test(text)))).toEqual([]);
  });

  it("has no forbidden term, nor any time promised, in the payment received from abroad", () => {
    const strings: Array<{ path: string; text: string }> = [];
    collectLeafStrings(messages.inboundReceipt, "inboundReceipt", strings);
    expect(strings.length).toBeGreaterThan(20);
    expect(
      strings.filter(
        ({ text }) =>
          COMPANY_VERIFICATION_FORBIDDEN.test(text) ||
          /(?<!\p{L})(dias?|days?|días?|horas|hours?|minut[oe]s?|instant)(?!\p{L})/iu.test(text),
      ),
    ).toEqual([]);
  });

  it("ties the approval to Pix withdrawals only, never to sending", () => {
    const { blockedTitle, rule, released, howItWorks, notice } = messages.companyVerification;
    const texts = [
      blockedTitle,
      rule,
      released.title,
      released.body,
      howItWorks.step3,
      notice.prefix,
    ];
    expect(texts.filter((text) => !/\bPix\b/.test(text))).toEqual([]);
    expect(texts.filter((text) => /envio|envío|\bsend/i.test(text))).toEqual([]);
  });

  it("has no forbidden term in the dashboard identity badge", () => {
    const { identityVerified } = messages.home;
    expect(identityVerified).toBeTruthy();
    expect(identityVerified).not.toMatch(COMPANY_VERIFICATION_FORBIDDEN);
  });
});

it("has no forbidden term in the activities of the registration, which are not in the locales", () => {
  expect(ACTIVITIES.length).toBeGreaterThan(0);
  expect(ACTIVITIES.filter(({ label }) => COMPANY_VERIFICATION_FORBIDDEN.test(label))).toEqual([]);
});

// --- Visible UI text (components + app) ------------------------------------
//
// Scans .tsx files under src/components and src/app for string literals and
// JSX text, skipping imports, type positions, and object/interface property
// names/keys, so internal field names (e.g. the `spread` field in
// lib/statement/types.ts) and code comments can never trigger a false
// positive — only text that would actually render to a user is checked.

function listTsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listTsxFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

function collectVisibleStrings(sourceFile: ts.SourceFile): Array<{ text: string; line: number }> {
  const results: Array<{ text: string; line: number }> = [];

  function record(node: ts.Node, text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
    results.push({ text: trimmed, line });
  }

  function visit(node: ts.Node): void {
    if (
      ts.isImportDeclaration(node) ||
      ts.isImportEqualsDeclaration(node) ||
      ts.isExportDeclaration(node) ||
      ts.isInterfaceDeclaration(node) ||
      ts.isTypeAliasDeclaration(node) ||
      ts.isTypeNode(node)
    ) {
      return;
    }

    if (ts.isJsxText(node)) {
      record(node, node.getText(sourceFile));
      return;
    }

    // Skip property/field *names* (identifiers or string-literal keys), but
    // still walk into their values.
    if (ts.isPropertyAssignment(node)) {
      visit(node.initializer);
      return;
    }
    if (ts.isPropertyDeclaration(node)) {
      if (node.initializer) visit(node.initializer);
      return;
    }
    if (ts.isPropertySignature(node)) {
      return;
    }

    if (ts.isStringLiteralLike(node)) {
      record(node, node.text);
      return;
    }

    if (ts.isTemplateExpression(node)) {
      record(node.head, node.head.text);
      for (const span of node.templateSpans) {
        record(span.literal, span.literal.text);
        visit(span.expression);
      }
      return;
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return results;
}

const UI_ROOTS = [path.join(__dirname, "..", "components"), path.join(__dirname, "..", "app")];

const uiStrings = UI_ROOTS.flatMap((root) => listTsxFiles(root)).flatMap((file) => {
  const content = fs.readFileSync(file, "utf-8");
  const sourceFile = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  return collectVisibleStrings(sourceFile).map(({ text, line }) => ({
    path: `${path.relative(path.join(__dirname, ".."), file)}:${line}`,
    text,
  }));
});

describe("component and app visible text has no forbidden copy", () => {
  it("contains visible strings to check", () => {
    expect(uiStrings.length).toBeGreaterThan(0);
  });

  for (const term of FORBIDDEN) {
    it(`never contains "${term}"`, () => {
      const hits = uiStrings.filter(({ text }) => hasForbiddenTerm(text, term));
      expect(hits.map((h) => h.path)).toEqual([]);
    });
  }
});

function keyPaths(value: unknown, path: string, out: string[]) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      keyPaths(child, path ? `${path}.${key}` : key, out);
    }
  } else {
    out.push(path);
  }
}

describe("pt/en/es locales have the same keys", () => {
  const ptKeys = [] as string[];
  const enKeys = [] as string[];
  const esKeys = [] as string[];
  keyPaths(pt, "", ptKeys);
  keyPaths(en, "", enKeys);
  keyPaths(es, "", esKeys);

  it("en has no keys missing from pt, and vice versa", () => {
    const ptSet = new Set(ptKeys);
    const enSet = new Set(enKeys);
    expect(enKeys.filter((k) => !ptSet.has(k))).toEqual([]);
    expect(ptKeys.filter((k) => !enSet.has(k))).toEqual([]);
  });

  it("es has no keys missing from pt, and vice versa", () => {
    const ptSet = new Set(ptKeys);
    const esSet = new Set(esKeys);
    expect(esKeys.filter((k) => !ptSet.has(k))).toEqual([]);
    expect(ptKeys.filter((k) => !esSet.has(k))).toEqual([]);
  });
});
