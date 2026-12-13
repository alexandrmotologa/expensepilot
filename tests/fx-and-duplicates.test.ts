import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  computeReceiptFingerprint,
  findDuplicateClaim,
  normalizeMerchantName,
  sha256Hex,
} from "../src/lib/domain/duplicates";
import {
  convertFromEur,
  convertToEur,
  DEFAULT_FX_TO_EUR,
  round2,
} from "../src/lib/domain/fx";
import { createSeedState } from "../src/lib/data/seed";

describe("FX Conversion & Rounding", () => {
  it("rounds floating-point edge numbers cleanly without drift", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(19.994)).toBe(19.99);
    expect(round2(19.995)).toBe(20);
  });

  it("converts EUR, MDL, RON, and USD accurately", () => {
    expect(convertToEur(100, "EUR", DEFAULT_FX_TO_EUR).amountEur).toBe(100);
    expect(convertToEur(1000, "MDL", DEFAULT_FX_TO_EUR).amountEur).toBe(51);
    expect(convertToEur(500, "RON", DEFAULT_FX_TO_EUR).amountEur).toBe(100.5);
    expect(convertToEur(100, "USD", DEFAULT_FX_TO_EUR).amountEur).toBe(92);
    expect(convertFromEur(92, "USD", DEFAULT_FX_TO_EUR)).toBe(100);
  });
});

describe("SHA-256 Receipt Fingerprinting & Normalization", () => {
  it("matches Node.js crypto SHA-256 output identically", () => {
    const samples = [
      "radisson blu leogrand chisinau|2026-11-05|4200.00|MDL",
      "motel one berlin mitte|2026-11-19|424.00|EUR",
      "",
    ];
    for (const sample of samples) {
      const expected = createHash("sha256").update(sample, "utf8").digest("hex");
      expect(sha256Hex(sample)).toBe(expected);
    }
  });

  it("normalizes merchant legal suffixes and diacritics", () => {
    expect(normalizeMerchantName("Radisson Blu Leogrand Chișinău S.R.L.")).toBe(
      "radisson blu leogrand chisinau"
    );
    expect(normalizeMerchantName("Motel One Berlin GmbH")).toBe("motel one berlin");
  });

  it("produces identical fingerprints for equivalent merchant names and detects non-rejected duplicates", () => {
    const seed = createSeedState();
    const fpA = computeReceiptFingerprint({
      merchant: "Radisson Blu Leogrand Chisinau SRL",
      receiptDate: "2026-11-05",
      originalTotal: 4200,
      originalCurrency: "MDL",
    });
    const fpB = computeReceiptFingerprint({
      merchant: "radisson blu leogrand chișinău",
      receiptDate: "2026-11-05",
      originalTotal: 4200.0,
      originalCurrency: "MDL",
    });
    expect(fpA).toBe(fpB);

    const match = findDuplicateClaim(fpB, seed.claims);
    expect(match).not.toBeNull();
    expect(match?.id).toBe("EXP-2026-102");
  });
});
