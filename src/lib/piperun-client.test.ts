import { describe, expect, test } from "bun:test";
import { retryDelayMs } from "./piperun-client";

describe("retryDelayMs", () => {
  test("usa o Retry-After em segundos", () => {
    expect(retryDelayMs(0, "12")).toBe(12_000);
  });

  test("usa o Retry-After em data HTTP", () => {
    const now = Date.parse("2026-11-30T10:00:00Z");
    expect(retryDelayMs(0, "Mon, 30 Nov 2026 10:00:05 GMT", now)).toBe(5_000);
  });

  test("limita a espera a 30s", () => {
    expect(retryDelayMs(0, "120")).toBe(30_000);
    expect(retryDelayMs(10, null)).toBe(30_000);
  });

  test("sem Retry-After, cresce em dobro a partir de 1s", () => {
    for (const [attempt, base] of [
      [0, 1000],
      [1, 2000],
      [2, 4000],
    ] as const) {
      const ms = retryDelayMs(attempt, null);
      expect(ms).toBeGreaterThanOrEqual(base);
      expect(ms).toBeLessThan(base + 500);
    }
  });

  test("Retry-After inválido cai no padrão", () => {
    const ms = retryDelayMs(0, "abc");
    expect(ms).toBeGreaterThanOrEqual(1000);
    expect(ms).toBeLessThan(1500);
  });
});
