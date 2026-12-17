// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const replaceMock = vi.fn();
const refreshMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: replaceMock,
    refresh: refreshMock,
    push: vi.fn(),
  }),
}));

const signupMock = vi.fn();

vi.mock("@/lib/client-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client-api")>();
  return {
    ...actual,
    signup: (...args: unknown[]) => signupMock(...args),
  };
});

import { RegisterForm } from "./register-form";

describe("RegisterForm — alphanumeric CNPJ", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    signupMock.mockResolvedValue({
      ok: true,
      authenticated: true,
      data: {
        emailVerificationRequired: true,
      },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("configures the CNPJ input for alphanumeric entry", () => {
    render(<RegisterForm />);
    const input = screen.getByLabelText("CNPJ") as HTMLInputElement;
    expect(input.getAttribute("inputmode")).toBe("text");
    expect(input.getAttribute("autocapitalize")).toBe("characters");
    expect(input.getAttribute("autocomplete")).toBe("off");
    expect(input.getAttribute("spellcheck")).toBe("false");
  });

  it("accepts canonical 12ABC34501DE35, masks input, enables submit, and posts canonical documentNumber", async () => {
    render(<RegisterForm />);

    const cnpjInput = screen.getByLabelText("CNPJ") as HTMLInputElement;
    const submitBtn = screen.getByRole("button", { name: "Criar conta" }) as HTMLButtonElement;

    fireEvent.change(screen.getByLabelText("Razão social"), {
      target: { value: "Exportadora Alfa Ltda" },
    });
    fireEvent.change(cnpjInput, { target: { value: "12ABC34501DE35" } });
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "contato@alfa.com" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: "SenhaForte123" },
    });

    expect(cnpjInput.value).toBe("12.ABC.345/01DE-35");
    expect(submitBtn.disabled).toBe(false);

    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(signupMock).toHaveBeenCalledTimes(1);
    });
    expect(signupMock).toHaveBeenCalledWith(
      expect.objectContaining({
        documentNumber: "12ABC34501DE35",
        accountType: "COMPANY",
      }),
    );
  });

  it("accepts masked 12.ABC.345/01DE-35 and posts canonical 12ABC34501DE35", async () => {
    render(<RegisterForm />);

    const cnpjInput = screen.getByLabelText("CNPJ") as HTMLInputElement;
    const submitBtn = screen.getByRole("button", { name: "Criar conta" }) as HTMLButtonElement;

    fireEvent.change(screen.getByLabelText("Razão social"), {
      target: { value: "Exportadora Alfa Ltda" },
    });
    fireEvent.change(cnpjInput, { target: { value: "12.ABC.345/01DE-35" } });
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "contato@alfa.com" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: "SenhaForte123" },
    });

    expect(cnpjInput.value).toBe("12.ABC.345/01DE-35");
    expect(submitBtn.disabled).toBe(false);

    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(signupMock).toHaveBeenCalledTimes(1);
    });
    expect(signupMock).toHaveBeenCalledWith(
      expect.objectContaining({
        documentNumber: "12ABC34501DE35",
      }),
    );
  });

  it("keeps existing error message for invalid alphanumeric CNPJ", () => {
    render(<RegisterForm />);

    fireEvent.change(screen.getByLabelText("Razão social"), {
      target: { value: "Exportadora Alfa Ltda" },
    });
    fireEvent.change(screen.getByLabelText("CNPJ"), {
      target: { value: "12ABC34501DE36" },
    });
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "contato@alfa.com" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: "SenhaForte123" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

    expect(screen.getByText("CNPJ inválido.")).toBeTruthy();
    expect(signupMock).not.toHaveBeenCalled();
  });
});
