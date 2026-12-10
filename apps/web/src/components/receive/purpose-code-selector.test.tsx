// @vitest-environment jsdom
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { PurposeCodeSelector } from "./purpose-code-selector";
import type { PurposeCodeCatalogItem } from "@/lib/receive/types";

const FIXTURE_UP_TO_50K: PurposeCodeCatalogItem[] = [
  {
    code: "12995",
    group: { pt: "Comércio exterior", en: "Foreign trade", es: "Comercio exterior" },
    description: {
      pt: "Compra ou venda de mercadoria",
      en: "Purchase or sale of goods",
      es: "Compra o venta de mercancía",
    },
    bands: ["UP_TO_50K"],
  },
  {
    code: "46002",
    group: { pt: "Serviços", en: "Services", es: "Servicios" },
    description: {
      pt: "Serviço de computação e informação",
      en: "Computer and information services",
      es: "Servicios de computación",
    },
    bands: ["UP_TO_50K"],
  },
  {
    code: "91992",
    group: { pt: "Outros", en: "Others", es: "Otros" },
    description: { pt: "Demais", en: "Miscellaneous", es: "Demás" },
    bands: ["UP_TO_50K"],
  },
];

const FIXTURE_ABOVE_50K: PurposeCodeCatalogItem[] = [
  {
    code: "12005",
    group: { pt: "Comércio exterior", en: "Foreign trade", es: "Comercio exterior" },
    description: {
      pt: "Exportação de mercadorias",
      en: "Export of goods",
      es: "Exportación de mercancías",
    },
    bands: ["ABOVE_50K"],
  },
  {
    code: "47025",
    group: { pt: "Serviços diversos", en: "Miscellaneous services", es: "Servicios diversos" },
    description: {
      pt: "Serviços de computação",
      en: "Computer services",
      es: "Servicios de computación",
    },
    bands: ["ABOVE_50K"],
  },
  {
    code: "72409",
    group: { pt: "Capitais estrangeiros", en: "Foreign capital", es: "Capitales extranjeros" },
    description: {
      pt: "Aumento/redução de capital",
      en: "Capital increase/reduction",
      es: "Aumento/reducción de capital",
    },
    bands: ["ABOVE_50K"],
  },
];

afterEach(() => {
  cleanup();
});

describe("PurposeCodeSelector", () => {
  it("exposes combobox/listbox ARIA attributes, supports Arrow/Home/End/Enter, and selects a code", () => {
    const onSelect = vi.fn();
    render(
      <PurposeCodeSelector
        items={FIXTURE_UP_TO_50K}
        band="UP_TO_50K"
        selectedCode={null}
        onSelect={onSelect}
        invalid
        describedBy="err-msg"
      />,
    );

    const trigger = screen.getByRole("combobox");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("aria-haspopup")).toBe("listbox");
    expect(trigger.getAttribute("aria-invalid")).toBe("true");
    expect(trigger.getAttribute("aria-describedby")).toBe("err-msg");

    // Open via keyboard ArrowDown
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const listboxId = trigger.getAttribute("aria-controls");
    expect(listboxId).toBeTruthy();
    const listbox = screen.getByRole("listbox");
    expect(listbox.id).toBe(listboxId);

    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(3);

    // Move to last option via End, then back to first via Home, then down once to index 1 ("46002")
    const search = screen.getByLabelText(/buscar por categoria/i);
    fireEvent.keyDown(search, { key: "End" });
    expect(trigger.getAttribute("aria-activedescendant")).toBe(options[2]?.id);

    fireEvent.keyDown(search, { key: "Home" });
    expect(trigger.getAttribute("aria-activedescendant")).toBe(options[0]?.id);

    fireEvent.keyDown(search, { key: "ArrowDown" });
    expect(trigger.getAttribute("aria-activedescendant")).toBe(options[1]?.id);

    fireEvent.keyDown(search, { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith("46002");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("closes on Escape without propagating and returns focus to trigger", async () => {
    const parentEsc = vi.fn();
    render(
      <div onKeyDown={(e) => e.key === "Escape" && parentEsc()}>
        <PurposeCodeSelector
          items={FIXTURE_UP_TO_50K}
          band="UP_TO_50K"
          selectedCode={null}
          onSelect={vi.fn()}
        />
      </div>,
    );

    const trigger = screen.getByRole("combobox");
    fireEvent.click(trigger);
    const search = screen.getByLabelText(/buscar por categoria/i);

    fireEvent.keyDown(search, { key: "Escape" });

    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(parentEsc).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });
  });

  it("uses category drill-down and multilingual search for ABOVE_50K", () => {
    const onSelect = vi.fn();
    render(
      <PurposeCodeSelector
        items={FIXTURE_ABOVE_50K}
        band="ABOVE_50K"
        selectedCode={null}
        onSelect={onSelect}
      />,
    );

    fireEvent.click(screen.getByRole("combobox"));

    // Starts at categories level
    expect(screen.getByRole("option", { name: "Comércio exterior" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Serviços diversos" })).toBeTruthy();
    expect(screen.queryByText(/47025/)).toBeNull();

    // Drill into category
    fireEvent.click(screen.getByRole("option", { name: "Serviços diversos" }));
    expect(screen.getByText(/47025/)).toBeTruthy();

    // Switch display language to EN
    fireEvent.click(screen.getByRole("button", { name: "EN" }));
    expect(screen.getByText(/Computer services/)).toBeTruthy();

    // Search by English text across all categories
    const search = screen.getByLabelText(/buscar por categoria/i);
    fireEvent.change(search, { target: { value: "Export of goods" } });
    expect(screen.getByText(/12005/)).toBeTruthy();
    expect(screen.queryByText(/47025/)).toBeNull();

    // Search with no matches announces empty message
    fireEvent.change(search, { target: { value: "zzzz-inexistente" } });
    expect(screen.getAllByText(/nenhum código encontrado/i).length).toBeGreaterThan(0);

    // Search by code and click to select
    fireEvent.change(search, { target: { value: "72409" } });
    fireEvent.click(screen.getByRole("option", { name: /72409/ }));
    expect(onSelect).toHaveBeenCalledWith("72409");
  });

  it("supports ArrowUp wrap-around, keyboard drill-down on ABOVE_50K, and updates aria-live region", () => {
    const onSelect = vi.fn();
    const { container } = render(
      <PurposeCodeSelector
        items={FIXTURE_ABOVE_50K}
        band="ABOVE_50K"
        selectedCode={null}
        onSelect={onSelect}
      />,
    );

    const trigger = screen.getByRole("combobox");
    fireEvent.keyDown(trigger, { key: "ArrowUp" });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    const liveRegion = container.querySelector('[aria-live="polite"]');
    expect(liveRegion?.textContent).toMatch(/3 categorias disponíveis/i);

    const search = screen.getByLabelText(/buscar por categoria/i);
    const categoryOptions = screen.getAllByRole("option");
    expect(categoryOptions).toHaveLength(3);
    expect(search.getAttribute("aria-activedescendant")).toBe(
      categoryOptions[0]?.id,
    );

    // ArrowUp wraps from first (0) to last (2: Capitais estrangeiros)
    fireEvent.keyDown(search, { key: "ArrowUp" });
    expect(search.getAttribute("aria-activedescendant")).toBe(
      categoryOptions[2]?.id,
    );
    expect(trigger.getAttribute("aria-activedescendant")).toBe(
      categoryOptions[2]?.id,
    );

    // ArrowUp moves to index 1 (Serviços diversos)
    fireEvent.keyDown(search, { key: "ArrowUp" });
    expect(search.getAttribute("aria-activedescendant")).toBe(
      categoryOptions[1]?.id,
    );

    // Enter drills into category 1
    fireEvent.keyDown(search, { key: "Enter" });
    expect(liveRegion?.textContent).toMatch(/1 código encontrado/i);

    // Enter selects the code inside that category
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith("47025");

    // Reopen and verify aria-live announcements during search filtering
    fireEvent.click(trigger);
    const searchAgain = screen.getByLabelText(/buscar por categoria/i);
    fireEvent.change(searchAgain, { target: { value: "12005" } });
    expect(container.querySelector('[aria-live="polite"]')?.textContent).toMatch(
      /1 código encontrado/i,
    );

    fireEvent.change(searchAgain, { target: { value: "nao-existe-xyz" } });
    expect(container.querySelector('[aria-live="polite"]')?.textContent).toMatch(
      /nenhum código encontrado/i,
    );
  });

  it("renders empty state with zero fallback codes when API catalog is empty", () => {
    render(
      <PurposeCodeSelector
        items={[]}
        band="UP_TO_50K"
        selectedCode={null}
        onSelect={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("combobox"));
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(
      screen.getAllByText(/nenhum código disponível na lista da avenia/i).length,
    ).toBeGreaterThan(0);
  });

  it("never hardcodes any BCB purpose code or catalog description in production source files", () => {
    const prodFiles = [
      path.join(__dirname, "purpose-code-selector.tsx"),
      path.join(__dirname, "inform-purpose-drawer.tsx"),
      path.join(__dirname, "purpose-codes-view.tsx"),
      path.join(__dirname, "..", "..", "lib", "receive", "purpose-copy.ts"),
      path.join(__dirname, "..", "..", "lib", "receive", "purpose-format.ts"),
    ];
    const knownCodes = [
      "12995",
      "46002",
      "46978",
      "46992",
      "32999",
      "37994",
      "67995",
      "91992",
      "12005",
      "12012",
      "12029",
      "47025",
      "72409",
    ];
    const knownDescriptions = [
      "Compra ou venda de mercadoria",
      "Exportação de mercadorias",
      "Operações de back to back",
    ];

    for (const file of prodFiles) {
      const src = fs.readFileSync(file, "utf8");
      for (const code of knownCodes) {
        expect(src, `${path.basename(file)} must not hardcode ${code}`).not.toContain(
          code,
        );
      }
      for (const desc of knownDescriptions) {
        expect(src, `${path.basename(file)} must not hardcode "${desc}"`).not.toContain(
          desc,
        );
      }
    }
  });
});
