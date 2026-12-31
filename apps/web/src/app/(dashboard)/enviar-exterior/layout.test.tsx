import { afterEach, describe, expect, it, vi } from "vitest";

const flags = vi.hoisted(() => ({ enviarExterior: false }));
vi.mock("@/lib/feature-flags", () => ({ featureFlags: flags }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import EnviarExteriorLayout from "./layout";

afterEach(() => {
  flags.enviarExterior = false;
});

describe("/enviar-exterior", () => {
  it("does not exist while its flag is off", () => {
    expect(() => EnviarExteriorLayout({ children: "x" })).toThrow("NEXT_NOT_FOUND");
  });

  it("exists when it is on", () => {
    flags.enviarExterior = true;
    expect(() => EnviarExteriorLayout({ children: "x" })).not.toThrow();
  });
});
