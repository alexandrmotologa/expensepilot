import { describe, expect, it } from "vitest";
import { parseExpenseFallback } from "../src/lib/ai/fallback";
import { evaluateRateLimitStep } from "../src/lib/ai/rate-limit";
import { SAMPLE_RECEIPT_PRESETS } from "../src/lib/data/seed";
import {
  validatePublicWebhookUrl,
  validateReceiptFileMagicBytes,
} from "../src/lib/utils/security";

describe("Deterministic Receipt Fallback Parser", () => {
  it("parses Bucharest clean RON receipt preset accurately", () => {
    const preset = SAMPLE_RECEIPT_PRESETS[0];
    const parsed = parseExpenseFallback(preset.rawText);

    expect(parsed.merchant).toContain("CFR Calatori");
    expect(parsed.destinationCountry).toBe("Romania");
    expect(parsed.originalCurrency).toBe("RON");
    expect(parsed.vatNumberPresent).toBe(true);
    expect(parsed.tripStart).toBe("2026-11-11");
    expect(parsed.tripEnd).toBe("2026-11-13");
    expect(parsed.lineItems).toHaveLength(3);
    expect(parsed.lineItems[0].category).toBe("transport");
    expect(parsed.lineItems[1].amount).toBe(195);
  });

  it("parses free-form multi-currency receipt lines without pipe syntax", () => {
    const raw = [
      "Hotel Dacia Chisinau SRL",
      "Date: 15.11.2026",
      "Cod fiscal: MD100260008811",
      "Accommodation 2 nights 2400.00 MDL",
      "Airport taxi 250.00 MDL",
      "Minibar beer 120.00 MDL",
    ].join("\n");

    const parsed = parseExpenseFallback(raw);
    expect(parsed.destinationCountry).toBe("Moldova");
    expect(parsed.receiptDate).toBe("2026-11-15");
    expect(parsed.vatNumberPresent).toBe(true);
    expect(parsed.lineItems).toHaveLength(3);
    expect(parsed.lineItems[0].category).toBe("lodging");
    expect(parsed.lineItems[1].category).toBe("transport");
    expect(parsed.lineItems[2].category).toBe("meals");
  });
});

describe("Anti-SSRF Webhook Validation", () => {
  it("blocks localhost, metadata endpoints, private IPv4/IPv6, and integer IP obfuscation", () => {
    expect(validatePublicWebhookUrl("http://localhost:3000/hook").ok).toBe(false);
    expect(validatePublicWebhookUrl("http://127.0.0.1:8080/hook").ok).toBe(false);
    expect(validatePublicWebhookUrl("http://169.254.169.254/latest/meta-data").ok).toBe(false);
    expect(validatePublicWebhookUrl("http://10.0.0.5/internal").ok).toBe(false);
    expect(validatePublicWebhookUrl("http://[::1]/hook").ok).toBe(false);
    expect(validatePublicWebhookUrl("http://2130706433/hook").ok).toBe(false);
    expect(validatePublicWebhookUrl("ftp://hooks.slack.com/services/a/b").ok).toBe(false);
  });

  it("allows valid public HTTPS webhook URLs", () => {
    const res = validatePublicWebhookUrl("https://hooks.slack.com/services/T000/B000/XXXX");
    expect(res.ok).toBe(true);
  });
});

describe("Rate Limiter Evaluation", () => {
  it("enforces 2-minute burst cap and resets after window expires", () => {
    const base = Date.UTC(2026, 10, 15, 10, 0, 0);
    let hits: number[] = [];
    let dayKey = "2026-11-15";
    let dayCount = 0;

    for (let i = 0; i < 5; i++) {
      const step = evaluateRateLimitStep({
        windowHits: hits,
        dayKey,
        dayCount,
        nowMs: base + i * 1000,
      });
      expect(step.info.allowed).toBe(true);
      hits = step.nextWindowHits;
      dayKey = step.nextDayKey;
      dayCount = step.nextDayCount;
    }

    const blocked = evaluateRateLimitStep({
      windowHits: hits,
      dayKey,
      dayCount,
      nowMs: base + 10_000,
    });
    expect(blocked.info.allowed).toBe(false);
    expect(blocked.info.limitReason).toBe("2m_burst");

    const afterWindow = evaluateRateLimitStep({
      windowHits: hits,
      dayKey,
      dayCount,
      nowMs: base + 125_000,
    });
    expect(afterWindow.info.allowed).toBe(true);
  });
});

describe("Receipt Upload Magic Bytes Validation", () => {
  it("accepts valid PDF and DOCX binary headers and rejects spoofed extensions", () => {
    expect(
      validateReceiptFileMagicBytes("receipt.pdf", Buffer.from("%PDF-1.4\n1 0 obj")).ok
    ).toBe(true);
    expect(
      validateReceiptFileMagicBytes("spoofed.pdf", Buffer.from("plain text pretending to be pdf"))
        .ok
    ).toBe(false);

    expect(
      validateReceiptFileMagicBytes("folio.docx", Buffer.from([0x50, 0x4b, 0x03, 0x04])).ok
    ).toBe(true);
    expect(
      validateReceiptFileMagicBytes("spoofed.docx", Buffer.from("<html>not a zip</html>")).ok
    ).toBe(false);

    expect(validateReceiptFileMagicBytes("notes.txt", Buffer.from("Taxi 20 EUR")).ok).toBe(true);
  });
});
