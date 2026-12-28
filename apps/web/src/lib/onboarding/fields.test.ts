import { afterEach, describe, expect, it } from "vitest";
import {
  addMonths,
  amountRule,
  cnpjRule,
  countRule,
  cpfRule,
  dateRule,
  emailRule,
  expiryDateRule,
  maskText,
  naicsRule,
  percentRule,
  phoneRule,
  postalCodeRule,
  textRule,
  todayInSaoPaulo,
  type FieldRule,
} from "./fields";

const parse = <V,>(rule: FieldRule<V>, text: string) => {
  const parsed = rule.parse(text);
  return parsed.ok ? parsed.value : parsed.error.key;
};

it.each([
  ["2026-06-27", "2026-12-27"],
  ["2026-07-15", "2027-01-15"],
  ["2026-08-31", "2027-02-28"],
  ["2027-08-31", "2028-02-29"],
])("six months after %s is %s", (from, to) => {
  expect(addMonths(from, 6)).toBe(to);
});

describe("CNPJ", () => {
  it.each([
    ["11.222.333/0001-81", "11222333000181"],
    ["11222333000181", "11222333000181"],
    ["12.ABC.345/01DE-35", "12ABC34501DE35"],
    ["12abc34501de35", "12ABC34501DE35"],
  ])("accepts %s and sends it bare, in capitals", (text, value) => {
    expect(parse(cnpjRule, text)).toBe(value);
  });

  it.each([
    "11.222.333/0001-82",
    "11.222.333/0001-91",
    "12.ABC.345/01DE-36",
    "12.ABC.345/01DE-3A",
    "11.222.333/0001-8",
    "00.000.000/0000-00",
  ])("refuses %s", (text) => {
    expect(parse(cnpjRule, text)).toBe("cnpj");
  });

  it("is masked as typed, letters included", () => {
    expect(cnpjRule.mask!("12a", false)).toBe("12.A");
    expect(cnpjRule.mask!("12abc34501de35999", false)).toBe("12.ABC.345/01DE-35");
    expect(cnpjRule.format("12ABC34501DE35")).toBe("12.ABC.345/01DE-35");
  });
});

describe("date", () => {
  const rule = dateRule("2026-12-27");
  const original = process.env.TZ;
  afterEach(() => {
    process.env.TZ = original;
  });

  it.each([
    ["America/Rio_Branco", 300],
    ["Pacific/Tongatapu", -780],
  ])("does not move a day in %s", (zone, offset) => {
    process.env.TZ = zone;
    expect(new Date(2019, 2, 8).getTimezoneOffset()).toBe(offset);
    expect(parse(rule, "08/03/2019")).toBe("2019-03-08");
    expect(rule.format("2019-03-08")).toBe("08/03/2019");
    expect(todayInSaoPaulo(new Date("2026-12-28T02:59:00Z"))).toBe("2026-12-27");
    expect(todayInSaoPaulo(new Date("2026-12-28T03:00:00Z"))).toBe("2026-12-28");
  });

  it.each(["31/02/2020", "29/02/2019", "00/01/2020", "01/13/2020", "08/03/19", "08/03", "01/01/0000"])(
    "refuses %s, which does not exist or is not whole",
    (text) => {
      expect(parse(rule, text)).toBe("date");
    },
  );

  it("accepts today and leap days, not the future", () => {
    expect(parse(rule, "27/12/2026")).toBe("2026-12-27");
    expect(parse(rule, "29/02/2020")).toBe("2020-02-29");
    expect(parse(rule, "28/12/2026")).toBe("futureDate");
  });

  it("puts the bars while typing", () => {
    expect(rule.mask!("0803", false)).toBe("08/03");
    expect(rule.mask!("08032019", false)).toBe("08/03/2019");
  });
});

describe("amounts in dollars", () => {
  const rule = (over: Partial<Parameters<typeof amountRule>[0]> = {}) =>
    amountRule({ locale: "pt", min: 0, stored: null, ...over });
  const typed = (text: string, pasted = false, locale = "pt") =>
    rule({ locale }).mask!(text, pasted);

  it("groups the thousands while typing, in the language of the screen", () => {
    expect(typed("2400000")).toBe("2.400.000");
    expect(typed("2.4000")).toBe("24.000");
    expect(typed("2400000", false, "en")).toBe("2,400,000");
    expect(typed("007")).toBe("7");
    expect(typed("0")).toBe("0");
  });

  it("tells 0 from empty", () => {
    expect(parse(rule(), "0")).toBe("0");
    expect(parse(rule(), "")).toBeNull();
    expect(parse(rule({ min: 1 }), "0")).toBe("zero");
    expect(parse(rule({ min: 1 }), "1")).toBe("1");
  });

  it("goes up to the limit without losing a digit", () => {
    expect(parse(rule(), "9.007.199.254.740.991")).toBe("9007199254740991");
    expect(parse(rule(), "9.007.199.254.740.992")).toBe("amountMax");
    expect(parse(rule(), "10.000.000.000.000.000")).toBe("amountMax");
  });

  it("never turns cents into units", () => {
    expect(typed("1000,50")).toBe("1.000,50");
    expect(parse(rule(), "1.000,50")).toBe("cents");
    expect(typed("2400000.50", true)).toBe("2.400.000,50");
    expect(typed("2,400,000.50", true, "en")).toBe("2,400,000.50");
    expect(typed("2.400.000", true)).toBe("2.400.000");
  });

  it("shows the cents that were saved, and leaves them alone", () => {
    const saved = rule({ stored: "2400000.5" });
    expect(saved.format("2400000.5")).toBe("2.400.000,50");
    expect(parse(saved, "2.400.000,50")).toBe("2400000.5");
    expect(parse(saved, "2.400.000,51")).toBe("cents");
  });
});

describe("the other fields", () => {
  it("postal code: 8 digits in Brazil, free elsewhere", () => {
    const br = postalCodeRule("BR");
    expect(br.mask!("69900000", false)).toBe("69900-000");
    expect(parse(br, "69900-000")).toBe("69900000");
    expect(br.format("69900000")).toBe("69900-000");
    expect(parse(br, "69900-00")).toBe("postalCode");
    const gb = postalCodeRule("GB");
    expect(gb.mask).toBeUndefined();
    expect(parse(gb, "SW1A 1AA")).toBe("SW1A 1AA");
    expect(gb.format("SW1A 1AA")).toBe("SW1A 1AA");
  });

  it("employees: a whole number, 0 included", () => {
    expect(parse(countRule, "0")).toBe(0);
    expect(parse(countRule, "18")).toBe(18);
    expect(parse(countRule, "")).toBeNull();
    for (const text of ["1,5", "1.000", "-1", "dez"]) expect(parse(countRule, text)).toBe("integer");
    expect(parse(countRule, "10000000")).toBe(10_000_000);
    expect(parse(countRule, "10000001")).toBe("tooMany");
  });

  it("e-mail", () => {
    expect(parse(emailRule, " contato@nova.com.br ")).toBe("contato@nova.com.br");
    for (const text of ["contato", "contato@", "contato@nova", "a b@nova.com", "a@nova..com"]) {
      expect(parse(emailRule, text)).toBe("email");
    }
  });

  it("activity code: 6 digits", () => {
    expect(parse(naicsRule, "423430")).toBe("423430");
    expect(parse(naicsRule, "42343")).toBe("naics");
  });

  it("text: counted without the spaces around it", () => {
    const rule = textRule(5);
    expect(parse(rule, "  abcde  ")).toBe("abcde");
    expect(parse(rule, "abcdef")).toBe("tooLong");
    expect(parse(rule, "   ")).toBeNull();
  });
});

describe("a person", () => {
  it("CPF: checked, masked and sent bare", () => {
    expect(parse(cpfRule, "123.456.789-09")).toBe("12345678909");
    expect(cpfRule.mask!("12345678909", false)).toBe("123.456.789-09");
    expect(cpfRule.format("12345678909")).toBe("123.456.789-09");
    for (const text of ["123.456.789-00", "123.456.789-19", "123.456.789", "111.111.111-11"]) {
      expect(parse(cpfRule, text)).toBe("cpf");
    }
  });

  it("ownership: above 0 and up to 100, with two decimals, in the language of the screen", () => {
    const pt = percentRule("pt");
    expect(parse(pt, "40")).toBe("40");
    expect(parse(pt, "33,33")).toBe("33.33");
    expect(parse(pt, "100")).toBe("100");
    expect(pt.format("33.30")).toBe("33,3");
    expect(percentRule("en").format("33.33")).toBe("33.33");
    for (const text of ["0", "0,00", "100,01", "101", "33,333", "dez", ","]) {
      expect(parse(pt, text)).toBe("percent");
    }
  });

  it("phone: a country code or an area code, kept as typed", () => {
    expect(parse(phoneRule, "(68) 99999-0000")).toBe("(68) 99999-0000");
    expect(parse(phoneRule, "+1 415 555 0100")).toBe("+1 415 555 0100");
    for (const text of ["9999", "telefone", "1234567890123456"]) {
      expect(parse(phoneRule, text)).toBe("phone");
    }
  });

  it("expiry date: past or future, up to the limit of the API", () => {
    const rule = expiryDateRule("2026-12-27");
    expect(parse(rule, "10/05/2031")).toBe("2031-05-10");
    expect(parse(rule, "10/05/2020")).toBe("2020-05-10");
    expect(parse(rule, "31/12/2056")).toBe("2056-12-31");
    expect(parse(rule, "01/01/2057")).toBe("farDate");
    expect(parse(rule, "31/02/2031")).toBe("date");
  });
});

describe("caret under a mask", () => {
  const amount = amountRule({ locale: "pt", min: 0, stored: null });

  it.each([
    // "|" is the caret in what the browser left; the separators move, it does not.
    ["2.4900|.000", "24.900|.000"],
    ["1000|", "1.000|"],
    ["1.00|", "100|"],
    ["|400.000", "|400.000"],
    ["12|34", "1.2|34"],
  ])("%s becomes %s", (before, after) => {
    const caret = before.indexOf("|");
    const result = maskText(amount, before.replace("|", ""), caret, false);
    expect(`${result.text.slice(0, result.caret)}|${result.text.slice(result.caret)}`).toBe(after);
  });
});
