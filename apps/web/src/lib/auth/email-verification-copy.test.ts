import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it, expect } from "vitest";

describe("Web 16 email verification copy guard", () => {
  it("contains no forbidden terms or promised delivery timeframes in new email verification files", () => {
    const filesToCheck = [
      path.join(__dirname, "..", "..", "components", "auth", "confirm-email-screen.tsx"),
      path.join(__dirname, "..", "..", "components", "auth", "verify-email-view.tsx"),
      path.join(__dirname, "..", "..", "components", "auth", "turnstile-widget.tsx"),
      path.join(__dirname, "..", "..", "components", "auth", "register-form.tsx"),
      path.join(__dirname, "email-verification.ts"),
    ];

    const forbiddenPatterns: Array<{ label: string; regex: RegExp }> = [
      { label: "spread", regex: /\bspread\b/i },
      { label: "câmbio", regex: /c[aâ]mbio/i },
      { label: "taxa de conversão", regex: /taxa de convers[aã]o/i },
      { label: "em tempo real", regex: /em tempo real/i },
      { label: "instantâneo", regex: /instant[aâ]neo/i },
      { label: "aprovamos", regex: /\baprovamos\b/i },
      { label: "reprovamos", regex: /\breprovamos\b/i },
      { label: "limitamos", regex: /\blimitamos\b/i },
      { label: "retemos", regex: /\bretemos\b/i },
      { label: "prazo prometido (em até N)", regex: /em at[eé]\s+\d+/i },
      {
        label: "prazo prometido (N segundos/minutos/horas/dias)",
        regex: /\b\d+\s*(segundos?|minutos?|horas?|dias?)\b/i,
      },
    ];

    for (const file of filesToCheck) {
      const content = fs.readFileSync(file, "utf-8");
      for (const { label, regex } of forbiddenPatterns) {
        expect(
          regex.test(content),
          `Found forbidden pattern "${label}" in ${path.basename(file)}`,
        ).toBe(false);
      }
    }
  });
});
