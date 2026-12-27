// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SearchCombobox } from "./search-combobox";

const OPTIONS = [
  { value: "BR", label: "Brasil" },
  { value: "CN", label: "China" },
  { value: "US", label: "Estados Unidos" },
  { value: "PY", label: "Paraguai" },
];

const onSelect = vi.fn();
const onClear = vi.fn();

function Host({ initial = "", clearable = false }: { initial?: string; clearable?: boolean }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <label htmlFor="country">País</label>
      <SearchCombobox
        id="country"
        options={OPTIONS}
        value={value}
        shownValue={OPTIONS.find((option) => option.value === value)?.label ?? value}
        onSelect={(next) => {
          onSelect(next);
          setValue(next);
        }}
        onClear={
          clearable
            ? () => {
                onClear();
                setValue("");
              }
            : undefined
        }
        labels={{ empty: "Nenhum resultado", results: (count) => `${count} resultados` }}
      />
    </>
  );
}

const input = () => screen.getByRole("combobox", { name: "País" }) as HTMLInputElement;
const options = () => screen.queryAllByRole("option").map((option) => option.textContent);
const press = (key: string) => fireEvent.keyDown(input(), { key });
const type = (value: string) => fireEvent.change(input(), { target: { value } });
/** What a screen reader is told to read. */
const active = () => {
  const id = input().getAttribute("aria-activedescendant");
  return id ? document.getElementById(id)?.textContent : null;
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("SearchCombobox", () => {
  it("is closed until asked for", () => {
    render(<Host />);
    fireEvent.focus(input());
    expect(input().getAttribute("aria-expanded")).toBe("false");
    expect(options()).toEqual([]);
  });

  it("goes through the options with the arrows, Home and End, all around", () => {
    render(<Host />);
    press("ArrowDown");
    expect(input().getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(input().getAttribute("aria-controls")!)?.role ?? "listbox").toBe("listbox");
    expect(active()).toBe("Brasil");
    press("ArrowDown");
    expect(active()).toBe("China");
    press("End");
    expect(active()).toBe("Paraguai");
    press("ArrowDown");
    expect(active()).toBe("Brasil");
    press("ArrowUp");
    expect(active()).toBe("Paraguai");
    press("Home");
    expect(active()).toBe("Brasil");
  });

  it("filters without accents and chooses with Enter", () => {
    render(<Host />);
    type("estados");
    expect(options()).toEqual(["Estados Unidos"]);
    expect(active()).toBe("Estados Unidos");
    press("Enter");
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("US");
    expect(input().value).toBe("Estados Unidos");
    expect(options()).toEqual([]);
  });

  it("closes with Escape and gives the chosen one back on a second", () => {
    render(<Host initial="BR" />);
    type("chi");
    press("Escape");
    expect(options()).toEqual([]);
    expect(input().value).toBe("chi");
    press("Escape");
    expect(input().value).toBe("Brasil");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("says when nothing is found, and Enter then chooses nothing", () => {
    render(<Host />);
    type("xyz");
    expect(screen.getByText("Nenhum resultado")).toBeTruthy();
    press("Enter");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("chooses with a click", () => {
    render(<Host />);
    fireEvent.click(input());
    fireEvent.click(screen.getByRole("option", { name: "China" }));
    expect(onSelect).toHaveBeenCalledWith("CN");
  });

  it("does not lose the choice when left with something half typed", () => {
    render(<Host initial="BR" clearable />);
    type("chi");
    fireEvent.blur(input());
    expect(input().value).toBe("Brasil");
    expect(onClear).not.toHaveBeenCalled();
  });

  it("clears only when emptied, and only where that is allowed", () => {
    const view = render(<Host initial="BR" clearable />);
    type("");
    fireEvent.blur(input());
    expect(onClear).toHaveBeenCalledOnce();
    view.unmount();
    render(<Host initial="BR" />);
    type("");
    fireEvent.blur(input());
    expect(input().value).toBe("Brasil");
  });

  it("marks the chosen option", () => {
    render(<Host initial="CN" />);
    fireEvent.click(input());
    expect(screen.getByRole("option", { selected: true }).textContent).toBe("China");
  });
});
