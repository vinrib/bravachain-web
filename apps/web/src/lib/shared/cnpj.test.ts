import { describe, it, expect } from "vitest";
import {
  normalizeCnpj,
  isValidCNPJ,
  formatCNPJ,
  formatCNPJDisplay,
  detectDocumentKind,
  formatCpfCnpj,
  isValidCpfCnpj,
  detectPixKeyType,
  normalizePixKey,
  isValidPixKey,
} from "@bravachain/shared";

describe("@bravachain/shared — alphanumeric CNPJ", () => {
  describe("normalizeCnpj", () => {
    it("strips dots, slashes, hyphens and spaces and uppercases", () => {
      expect(normalizeCnpj("12.ABC.345/01DE-35")).toBe("12ABC34501DE35");
      expect(normalizeCnpj(" 12.abc.345 / 01de - 35 ")).toBe("12ABC34501DE35");
      expect(normalizeCnpj("11.222.333/0001-81")).toBe("11222333000181");
      expect(normalizeCnpj("12abc34501de35")).toBe("12ABC34501DE35");
    });
  });

  describe("isValidCNPJ", () => {
    it("accepts valid numeric and alphanumeric vectors (masked or canonical)", () => {
      expect(isValidCNPJ("11222333000181")).toBe(true);
      expect(isValidCNPJ("11.222.333/0001-81")).toBe(true);
      expect(isValidCNPJ("12ABC34501DE35")).toBe(true);
      expect(isValidCNPJ("12.ABC.345/01DE-35")).toBe(true);
      expect(isValidCNPJ("12.abc.345/01de-35")).toBe(true);
      expect(isValidCNPJ(" 12.ABC.345 / 01DE - 35 ")).toBe(true);
    });

    it("rejects wrong check digits, wrong lengths, letters in DV, and 14 identical chars", () => {
      expect(isValidCNPJ("12ABC34501DE36")).toBe(false);
      expect(isValidCNPJ("12ABC34501DE45")).toBe(false);
      expect(isValidCNPJ("11222333000182")).toBe(false);
      expect(isValidCNPJ("12ABC34501DE3")).toBe(false);
      expect(isValidCNPJ("12ABC34501DE350")).toBe(false);
      expect(isValidCNPJ("12ABC34501DE3A")).toBe(false);
      expect(isValidCNPJ("12ABC34501DEAB")).toBe(false);
      expect(isValidCNPJ("00000000000000")).toBe(false);
      expect(isValidCNPJ("11111111111111")).toBe(false);
      expect(isValidCNPJ("AAAAAAAAAAAAAA")).toBe(false);
      expect(isValidCNPJ("12@ABC34501DE35")).toBe(false);
    });
  });

  describe("formatCNPJ (progressive typing)", () => {
    it("masks progressively letter by letter, uppercasing and keeping last 2 positions numeric-only", () => {
      const steps: Array<[string, string]> = [
        ["1", "1"],
        ["12", "12"],
        ["12a", "12.A"],
        ["12.Ab", "12.AB"],
        ["12.ABc", "12.ABC"],
        ["12.ABC3", "12.ABC.3"],
        ["12.ABC.34", "12.ABC.34"],
        ["12.ABC.345", "12.ABC.345"],
        ["12.ABC.3450", "12.ABC.345/0"],
        ["12.ABC.345/01", "12.ABC.345/01"],
        ["12.ABC.345/01d", "12.ABC.345/01D"],
        ["12.ABC.345/01De", "12.ABC.345/01DE"],
        ["12.ABC.345/01DEX", "12.ABC.345/01DE"],
        ["12.ABC.345/01DE3", "12.ABC.345/01DE-3"],
        ["12.ABC.345/01DE-3X", "12.ABC.345/01DE-3"],
        ["12.ABC.345/01DE-35", "12.ABC.345/01DE-35"],
        ["12.ABC.345/01DE-359", "12.ABC.345/01DE-35"],
      ];
      for (const [input, expected] of steps) {
        expect(formatCNPJ(input)).toBe(expected);
      }
      expect(formatCNPJ("11222333000181")).toBe("11.222.333/0001-81");
    });
  });

  describe("formatCNPJDisplay", () => {
    it("masks canonical and already-masked numeric/alphanumeric CNPJs and preserves out-of-pattern trimmed", () => {
      expect(formatCNPJDisplay("12ABC34501DE35")).toBe("12.ABC.345/01DE-35");
      expect(formatCNPJDisplay("12.ABC.345/01DE-35")).toBe("12.ABC.345/01DE-35");
      expect(formatCNPJDisplay("11222333000181")).toBe("11.222.333/0001-81");
      expect(formatCNPJDisplay("  12345  ")).toBe("12345");
      expect(formatCNPJDisplay("12ABC34501DEAB")).toBe("12ABC34501DEAB");
      expect(formatCNPJDisplay("123456780001999")).toBe("123456780001999");
      expect(formatCNPJDisplay("  invalid  ")).toBe("invalid");
    });
  });

  describe("detectDocumentKind", () => {
    it("routes letters (including 11 digits + 3 letters) to cnpj and <=11 digits without letters to cpf", () => {
      expect(detectDocumentKind("12345678901")).toBe("cpf");
      expect(detectDocumentKind("123.456.789-01")).toBe("cpf");
      expect(detectDocumentKind("11222333000181")).toBe("cnpj");
      expect(detectDocumentKind("12ABC34501DE35")).toBe("cnpj");
      expect(detectDocumentKind("12.ABC.345/01DE-35")).toBe("cnpj");
      expect(detectDocumentKind("12A34567B8C901")).toBe("cnpj");
      expect(detectDocumentKind("52A99822B4C725")).toBe("cnpj");
    });
  });

  describe("formatCpfCnpj & isValidCpfCnpj", () => {
    it("formats alphanumeric CNPJ (including 11 digits + 3 letters) as CNPJ, never CPF", () => {
      expect(formatCpfCnpj("12345678901")).toBe("123.456.789-01");
      expect(formatCpfCnpj("12ABC34501DE35")).toBe("12.ABC.345/01DE-35");
      expect(formatCpfCnpj("12A34567B8C901")).toBe("12.A34.567/B8C9-01");
    });

    it("validates CPF, numeric CNPJ, and alphanumeric CNPJ without misrouting 11-digit+3-letter inputs to CPF", () => {
      expect(isValidCpfCnpj("52998224725")).toBe(true);
      expect(isValidCpfCnpj("11222333000181")).toBe(true);
      expect(isValidCpfCnpj("12ABC34501DE35")).toBe(true);
      expect(isValidCpfCnpj("12.ABC.345/01DE-35")).toBe(true);
      expect(isValidCpfCnpj("52A99822B4C725")).toBe(false);
    });
  });

  describe("Pix key helpers remain completely unchanged", () => {
    it("preserves exact detectPixKeyType, normalizePixKey and isValidPixKey behavior", () => {
      expect(detectPixKeyType("11222333000181")).toBe("cnpj");
      expect(normalizePixKey("11222333000181")).toBe("11222333000181");
      expect(isValidPixKey("11222333000181")).toBe(true);

      expect(detectPixKeyType("11.222.333/0001-81")).toBe("cnpj");
      expect(normalizePixKey("11.222.333/0001-81")).toBe("11222333000181");

      // Alphanumeric CNPJ is NOT accepted by Pix flow in this PR (unchanged)
      expect(detectPixKeyType("12ABC34501DE35")).toBeNull();
      expect(normalizePixKey("12ABC34501DE35")).toBe("12ABC34501DE35");
      expect(isValidPixKey("12ABC34501DE35")).toBe(false);

      expect(detectPixKeyType("12.ABC.345/01DE-35")).toBeNull();
      expect(normalizePixKey("12.ABC.345/01DE-35")).toBe("12.ABC.345/01DE-35");
      expect(isValidPixKey("12.ABC.345/01DE-35")).toBe(false);

      expect(detectPixKeyType("11111111111111")).toBeNull();
      expect(detectPixKeyType("contato@empresa.com")).toBe("email");
      expect(normalizePixKey("CONTATO@Empresa.com")).toBe("contato@empresa.com");
      expect(detectPixKeyType("+5511999998888")).toBe("phone");
      expect(normalizePixKey("+5511999998888")).toBe("+5511999998888");
    });
  });
});
