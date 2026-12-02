import { describe, expect, test } from "bun:test";
import {
  calcularLag,
  chaveTelefone,
  faixaOnTime,
  formatarMinutos,
  inicioContagem,
  resumirLag,
} from "./lag-time";

describe("lag time", () => {
  test("faixas: 10 muito bom, 30 bom, acima ruim", () => {
    expect(faixaOnTime(0)).toBe("muitoBom");
    expect(faixaOnTime(10)).toBe("muitoBom");
    expect(faixaOnTime(11)).toBe("bom");
    expect(faixaOnTime(30)).toBe("bom");
    expect(faixaOnTime(31)).toBe("ruim");
    expect(faixaOnTime(null)).toBe("semContato");
  });

  test("telefone casa com ou sem DDI e 9º dígito", () => {
    expect(chaveTelefone("5582993089537")).toBe(chaveTelefone("(82) 9308-9537"));
    expect(chaveTelefone("82993089537")).toBe("8293089537");
    expect(chaveTelefone("55")).toBeNull();
  });

  test("fora do expediente conta da próxima abertura", () => {
    // terça 22h → quarta 09:00
    expect(inicioContagem("2026-12-01 22:00:00").toISOString()).toBe("2026-12-02T09:00:00.000Z");
    // terça 07:30 → terça 09:00
    expect(inicioContagem("2026-12-01 07:30:00").toISOString()).toBe("2026-12-01T09:00:00.000Z");
    // sábado 10h → segunda 09:00
    expect(inicioContagem("2026-12-05 10:00:00").toISOString()).toBe("2026-12-07T09:00:00.000Z");
    // dentro do expediente: o próprio horário
    expect(inicioContagem("2026-12-01 09:40:00").toISOString()).toBe("2026-12-01T09:40:00.000Z");
  });

  test("entrou 9:40, ligaram 9:52 → 12 min; ligação antes de entrar não conta", () => {
    const lags = calcularLag(
      [
        { id: 1, telefone: "5511987654321", criadoEm: "2026-12-01 09:40:00" },
        { id: 2, telefone: "5521912345678", criadoEm: "2026-12-01 10:00:00" },
        { id: 3, telefone: null, criadoEm: "2026-12-01 10:00:00" },
      ],
      [
        { numero: "11987654321", data: "2026-12-01 10:30:00", agente: "B" },
        { numero: "5511987654321", data: "2026-12-01 09:52:00", agente: "A" },
        { numero: "5521912345678", data: "2026-12-01 09:00:00", agente: "A" },
      ],
    );
    expect(lags[0]).toMatchObject({ minutos: 12, faixa: "bom", agente: "A" });
    expect(lags[1]).toMatchObject({ minutos: null, faixa: "semContato" });
    expect(lags[2]!.faixa).toBe("semContato");
    const r = resumirLag(lags);
    expect(r).toMatchObject({ total: 3, comContato: 1, mediaMin: 12, pctAte10: 0, pctAte30: 33 });
  });

  test("formata minutos", () => {
    expect(formatarMinutos(12)).toBe("12 min");
    expect(formatarMinutos(65)).toBe("1h 05min");
    expect(formatarMinutos(null)).toBe("—");
  });
});
