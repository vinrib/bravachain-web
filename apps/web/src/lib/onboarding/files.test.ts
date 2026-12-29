import { describe, expect, it } from "vitest";
import {
  acceptedTypes,
  ADDRESS_PROOF,
  COMPANY_FILE_TYPES,
  fileProblem,
  ID_DOCUMENT_KINDS,
  ID_DOCUMENTS,
  POWERS_PROOF,
} from "./files";

const PDF = "application/pdf";
const IMAGES = ["image/jpeg", "image/png"];

describe("acceptedTypes", () => {
  it.each(COMPANY_FILE_TYPES)("takes only a PDF as %s", (type) => {
    expect(acceptedTypes(type)).toEqual([PDF]);
  });

  it.each(ID_DOCUMENT_KINDS.flatMap((kind) => ID_DOCUMENTS[kind].map((file) => file.type)))(
    "takes only an image as %s",
    (type) => {
      expect(acceptedTypes(type)).toEqual(IMAGES);
    },
  );

  it.each([ADDRESS_PROOF, POWERS_PROOF] as const)("takes a PDF or an image as %s", (type) => {
    expect(acceptedTypes(type)).toEqual([PDF, ...IMAGES]);
  });
});

describe("fileProblem", () => {
  it.each([
    ["a.png", "image/png"],
    ["a.jpg", "image/jpeg"],
    // Some systems do not tell the type of the file.
    ["a.png", ""],
  ])("refuses the image %s (%s) as a document of the company", (name, type) => {
    expect(fileProblem("CARTAO_CNPJ", new File(["x"], name, { type }))).toBe("wrongType");
  });

  it("takes a PDF without a type as a document of the company", () => {
    expect(fileProblem("CARTAO_CNPJ", new File(["x"], "a.PDF"))).toBeNull();
  });
});
