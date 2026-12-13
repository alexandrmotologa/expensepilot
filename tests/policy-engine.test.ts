import { describe, expect, it } from "vitest";
import { createSeedState } from "../src/lib/data/seed";
import {
  DEFAULT_POLICY_CONFIG,
  calculateTripDays,
  evaluateExpenseClaim,
} from "../src/lib/domain/policy-engine";
import { buildExpenseVoucherMarkdown, buildPayrollCsv } from "../src/lib/domain/voucher";
import { applyDecideClaim, applySubmitClaim } from "../src/lib/storage/local-store";

describe("Deterministic T&E Policy Engine", () => {
  it("computes inclusive UTC trip days across month boundaries", () => {
    expect(calculateTripDays("2026-11-29", "2026-12-01")).toBe(3);
    expect(calculateTripDays("2026-11-05", "2026-11-05")).toBe(1);
  });

  it("auto-approves a compliant trip under 150 EUR and per-diem limits", () => {
    const seed = createSeedState();
    const emp = seed.employees[0];
    const result = evaluateExpenseClaim({
      id: "EXP-TEST-1",
      employee: emp,
      existingClaims: [],
      policy: DEFAULT_POLICY_CONFIG,
      payload: {
        employeeId: emp.id,
        tripTitle: "Bucharest Enterprise Review",
        destinationCountry: "Romania",
        tripStart: "2026-11-11",
        tripEnd: "2026-11-13",
        merchant: "CFR Calatori",
        receiptDate: "2026-11-12",
        originalCurrency: "RON",
        vatNumberPresent: true,
        notes: "Clean rail and lunch claim.",
        submittedVia: "manual",
        aiEngine: "deterministic-fallback",
        lineItems: [
          {
            id: "1",
            description: "High-speed rail ticket",
            category: "transport",
            amount: 240,
            currency: "RON",
            date: "2026-11-11",
          },
          {
            id: "2",
            description: "Working lunch",
            category: "meals",
            amount: 195,
            currency: "RON",
            date: "2026-11-12",
          },
        ],
      },
    });

    expect(result.verdict).toBe("AUTO_APPROVED");
    expect(result.status).toBe("approved_full");
    expect(result.totalEur).toBe(87.44);
    expect(result.compliantEur).toBe(87.44);
    expect(result.deductedEur).toBe(0);
    expect(result.flags).toHaveLength(0);
  });

  it("isolates compliant subset and deducts minibar alcohol + weekend out-of-window taxi", () => {
    const seed = createSeedState();
    const emp = seed.employees[1];
    const result = evaluateExpenseClaim({
      id: "EXP-TEST-2",
      employee: emp,
      existingClaims: [],
      policy: DEFAULT_POLICY_CONFIG,
      payload: {
        employeeId: emp.id,
        tripTitle: "Berlin KubeSummit",
        destinationCountry: "EU Standard",
        tripStart: "2026-11-18",
        tripEnd: "2026-11-20",
        merchant: "Motel One Berlin Mitte GmbH",
        receiptDate: "2026-11-19",
        originalCurrency: "EUR",
        vatNumberPresent: true,
        notes: "Mixed receipt",
        submittedVia: "file_upload",
        aiEngine: "deterministic-fallback",
        lineItems: [
          {
            id: "1",
            description: "Standard business room 2 nights",
            category: "lodging",
            amount: 290,
            currency: "EUR",
            date: "2026-11-18",
          },
          {
            id: "2",
            description: "Conference working dinner",
            category: "meals",
            amount: 58,
            currency: "EUR",
            date: "2026-11-19",
          },
          {
            id: "3",
            description: "Room minibar craft beer and spirits",
            category: "meals",
            amount: 34,
            currency: "EUR",
            date: "2026-11-19",
          },
          {
            id: "4",
            description: "Sunday weekend taxi to airport",
            category: "transport",
            amount: 42,
            currency: "EUR",
            date: "2026-11-22",
          },
        ],
      },
    });

    expect(result.verdict).toBe("POLICY_VIOLATION");
    expect(result.status).toBe("pending_review");
    expect(result.totalEur).toBe(424);
    expect(result.compliantEur).toBe(348);
    expect(result.deductedEur).toBe(76);
    expect(result.flags.map((f) => f.code)).toContain("PROHIBITED_ITEM");
    expect(result.flags.map((f) => f.code)).toContain("WEEKEND_OUTSIDE_TRIP");
  });

  it("caps excessive meals at destination per-diem allowance", () => {
    const seed = createSeedState();
    const emp = seed.employees[3];
    const result = evaluateExpenseClaim({
      id: "EXP-TEST-3",
      employee: emp,
      existingClaims: [],
      policy: DEFAULT_POLICY_CONFIG,
      payload: {
        employeeId: emp.id,
        tripTitle: "Chisinau Workshop",
        destinationCountry: "Moldova",
        tripStart: "2026-11-04",
        tripEnd: "2026-11-05",
        merchant: "Chisinau Dining SRL",
        receiptDate: "2026-11-05",
        originalCurrency: "EUR",
        vatNumberPresent: true,
        notes: "2 days in Moldova (cap 70 EUR)",
        submittedVia: "manual",
        aiEngine: "deterministic-fallback",
        lineItems: [
          {
            id: "1",
            description: "Workshop lunches and dinners",
            category: "meals",
            amount: 110,
            currency: "EUR",
            date: "2026-11-05",
          },
        ],
      },
    });

    expect(result.perDiemCapEur).toBe(70);
    expect(result.compliantEur).toBe(70);
    expect(result.deductedEur).toBe(40);
    expect(result.verdict).toBe("NEEDS_FINANCE_REVIEW");
    expect(result.flags.map((f) => f.code)).toContain("OVER_PER_DIEM");
  });

  it("blocks duplicate receipts and prevents partial subset approval on duplicates", () => {
    const seed = createSeedState();
    const { nextState, createdClaim } = applySubmitClaim(seed, {
      employeeId: "emp_victor_rotaru",
      tripTitle: "Chisinau Repeat Submission",
      destinationCountry: "Moldova",
      tripStart: "2026-11-04",
      tripEnd: "2026-11-06",
      merchant: "Radisson Blu Leogrand Chisinau",
      receiptDate: "2026-11-05",
      originalCurrency: "MDL",
      vatNumberPresent: true,
      notes: "Duplicate check",
      submittedVia: "manual",
      aiEngine: "deterministic-fallback",
      lineItems: [
        {
          id: "dup_1",
          description: "Conference hall day pass",
          category: "conference",
          amount: 2400,
          currency: "MDL",
          date: "2026-11-05",
        },
        {
          id: "dup_2",
          description: "Team working lunch",
          category: "meals",
          amount: 1800,
          currency: "MDL",
          date: "2026-11-05",
        },
      ],
    });

    expect(createdClaim.verdict).toBe("POLICY_VIOLATION");
    expect(createdClaim.compliantEur).toBe(0);
    expect(createdClaim.flags.some((f) => f.code === "DUPLICATE_RECEIPT")).toBe(true);

    expect(() =>
      applyDecideClaim(nextState, {
        claimId: createdClaim.id,
        decision: "approve_subset",
      })
    ).toThrow(/Duplicate receipts/i);
  });

  it("settles compliant subset on mixed violation and generates clean voucher + CSV", () => {
    const seed = createSeedState();
    const mixed = seed.claims.find((c) => c.id === "EXP-2026-103");
    expect(mixed).toBeDefined();

    const { updatedClaim } = applyDecideClaim(seed, {
      claimId: "EXP-2026-103",
      decision: "approve_subset",
      decidedBy: "Maria Ionescu",
    });

    expect(updatedClaim.status).toBe("approved_subset");
    expect(updatedClaim.approvedEur).toBe(374);

    const voucher = buildExpenseVoucherMarkdown(updatedClaim);
    expect(voucher).toContain("EXPENSE SETTLEMENT VOUCHER (A4)");
    expect(voucher).toContain("Approved Compliant Subset");
    expect(voucher).toContain("374.00 EUR");

    const csv = buildPayrollCsv([
      {
        ...updatedClaim,
        merchant: "=CMD|' /C calc'!A0",
      },
    ]);
    expect(csv).toContain("'=CMD|' /C calc'!A0");
    expect(csv).toContain("ReceiptSHA256");
  });

  it("emits both WEEKEND_OUTSIDE_TRIP and OUTSIDE_TRIP_WINDOW when both occur outside trip dates", () => {
    const seed = createSeedState();
    const emp = seed.employees[1];
    const result = evaluateExpenseClaim({
      id: "EXP-TEST-MIXED-WINDOW",
      employee: emp,
      existingClaims: [],
      policy: DEFAULT_POLICY_CONFIG,
      payload: {
        employeeId: emp.id,
        tripTitle: "Berlin Midweek Review",
        destinationCountry: "EU Standard",
        tripStart: "2026-11-18",
        tripEnd: "2026-11-19",
        merchant: "Berlin Transit & Hotel",
        receiptDate: "2026-11-19",
        originalCurrency: "EUR",
        vatNumberPresent: true,
        notes: "Includes weekday and weekend out-of-window rides",
        submittedVia: "manual",
        aiEngine: "deterministic-fallback",
        lineItems: [
          {
            id: "w1",
            description: "Hotel stay",
            category: "lodging",
            amount: 120,
            currency: "EUR",
            date: "2026-11-18",
          },
          {
            id: "w2",
            description: "Friday airport taxi",
            category: "transport",
            amount: 35,
            currency: "EUR",
            date: "2026-11-20",
          },
          {
            id: "w3",
            description: "Saturday weekend taxi",
            category: "transport",
            amount: 45,
            currency: "EUR",
            date: "2026-11-21",
          },
        ],
      },
    });

    const weekendFlag = result.flags.find((f) => f.code === "WEEKEND_OUTSIDE_TRIP");
    const weekdayFlag = result.flags.find((f) => f.code === "OUTSIDE_TRIP_WINDOW");
    expect(weekendFlag?.affectedAmountEur).toBe(45);
    expect(weekdayFlag?.affectedAmountEur).toBe(35);
    expect(result.compliantEur).toBe(120);
    expect(result.deductedEur).toBe(80);
  });

  it("keeps seed metrics consistent with evaluated seed claims", () => {
    const seed = createSeedState();
    const sumDeducted = Number(
      seed.claims.reduce((s, c) => s + c.deductedEur, 0).toFixed(2)
    );
    expect(seed.metrics.blockedViolationsEur).toBe(sumDeducted);
    const cleanAudit = seed.auditLog.find((a) => a.id === "aud_seed_1");
    expect(cleanAudit?.summary).toContain("80.41 EUR");
  });
});
