// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import DashboardLayout from "./layout";

vi.mock("@/components/layout/sidebar", () => ({ Sidebar: () => null }));
vi.mock("@/components/layout/bottom-nav", () => ({ BottomNav: () => null }));

afterEach(cleanup);

describe("DashboardLayout", () => {
  // O <main> é o contêiner que rola. Sem `relative`, um filho `sr-only`
  // (position: absolute) se posiciona em relação ao documento, escapa do
  // overflow-hidden e, ao receber foco, o navegador rola a janela inteira:
  // o conteúdo some da tela e sobra um vazio. jsdom não calcula layout,
  // então o que dá para travar aqui é a classe.
  it("posiciona o <main> que rola, para conter os elementos sr-only", () => {
    render(
      <DashboardLayout>
        <span>conteúdo</span>
      </DashboardLayout>,
    );

    const main = screen.getByRole("main");
    expect(main.classList.contains("overflow-y-auto")).toBe(true);
    expect(main.classList.contains("relative")).toBe(true);
  });
});
