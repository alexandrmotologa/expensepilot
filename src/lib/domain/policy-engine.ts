import {
  ClaimStatus,
  ClaimVerdict,
  EmployeeProfile,
  EvaluatedLineItem,
  ExpenseClaim,
  LineItemInput,
  PolicyConfig,
  PolicyFlag,
  PolicyFlagCode,
  SubmitClaimPayload,
  TripCountry,
} from "../storage/types";
import { computeReceiptFingerprint, findDuplicateClaim } from "./duplicates";
import { convertToEur, round2 } from "./fx";

export const DEFAULT_POLICY_CONFIG: PolicyConfig = {
  autoApproveCapEur: 150,
  vatRequiredThresholdEur: 50,
  flagWeekendChargesOutsideTrip: true,
  fxToEur: {
    EUR: 1,
    MDL: 0.051,
    RON: 0.201,
    USD: 0.92,
  },
  perDiemRatesEur: {
    Moldova: 35,
    Romania: 50,
    "EU Standard": 75,
    US: 95,
  },
  prohibitedKeywords: [
    "alcohol",
    "bar",
    "minibar",
    "beer",
    "wine",
    "cocktail",
    "spirits",
    "vodka",
    "whiskey",
    "tobacco",
    "cigarette",
    "casino",
    "gambling",
    "spa",
    "massage",
    "seat upgrade",
    "first class upgrade",
    "pay-per-view",
    "personal",
    "gift",
  ],
};

function parseUtcDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function calculateTripDays(tripStart: string, tripEnd: string): number {
  const start = parseUtcDate(tripStart);
  const end = parseUtcDate(tripEnd);
  const diffMs = end.getTime() - start.getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return 1;
  return Math.max(1, Math.floor(diffMs / 86_400_000) + 1);
}

export function isWeekendIsoDate(isoDate: string): boolean {
  const day = parseUtcDate(isoDate).getUTCDay();
  return day === 0 || day === 6;
}

export function isDateInsideWindow(isoDate: string, start: string, end: string): boolean {
  return isoDate >= start && isoDate <= end;
}

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function findProhibitedKeyword(
  description: string,
  prohibitedKeywords: string[]
): string | null {
  const normalized = description
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  for (const rawKeyword of prohibitedKeywords) {
    const kw = rawKeyword.trim().toLowerCase();
    if (!kw) continue;
    const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(kw)}([^a-z0-9]|$)`, "i");
    if (pattern.test(normalized)) {
      return rawKeyword;
    }
  }
  return null;
}

export function computePerDiemCapEur(
  country: TripCountry,
  tripStart: string,
  tripEnd: string,
  policy: PolicyConfig
): { tripDays: number; dailyRateEur: number; perDiemCapEur: number } {
  const tripDays = calculateTripDays(tripStart, tripEnd);
  const dailyRateEur = policy.perDiemRatesEur[country] ?? 75;
  return {
    tripDays,
    dailyRateEur,
    perDiemCapEur: round2(tripDays * dailyRateEur),
  };
}

export interface EvaluateExpenseParams {
  id: string;
  employee: EmployeeProfile;
  payload: SubmitClaimPayload;
  existingClaims: ExpenseClaim[];
  policy: PolicyConfig;
  createdAt?: string;
  excludeClaimId?: string;
}

export function evaluateExpenseClaim(params: EvaluateExpenseParams): ExpenseClaim {
  const { id, employee, payload, existingClaims, policy, excludeClaimId } = params;
  const createdAt = params.createdAt ?? new Date().toISOString();

  const normalizedStart =
    payload.tripStart <= payload.tripEnd ? payload.tripStart : payload.tripEnd;
  const normalizedEnd =
    payload.tripStart <= payload.tripEnd ? payload.tripEnd : payload.tripStart;

  const { tripDays, dailyRateEur, perDiemCapEur } = computePerDiemCapEur(
    payload.destinationCountry,
    normalizedStart,
    normalizedEnd,
    policy
  );

  // Convert every line item and evaluate item-level eligibility
  const evaluatedItems: EvaluatedLineItem[] = [];
  let originalTotalInPrimary = 0;
  let totalEur = 0;
  let eligibleNonMealEur = 0;
  let eligibleMealsEur = 0;

  let prohibitedEur = 0;
  let outsideWindowEur = 0;
  let weekendOutsideEur = 0;
  const matchedProhibitedKeywords: string[] = [];

  for (const item of payload.lineItems as LineItemInput[]) {
    const itemDate = item.date ?? payload.receiptDate;
    const { amountEur, fxRateToEur } = convertToEur(item.amount, item.currency, policy.fxToEur);
    totalEur = round2(totalEur + amountEur);

    if (item.currency === payload.originalCurrency) {
      originalTotalInPrimary = round2(originalTotalInPrimary + item.amount);
    } else {
      const ratePrimary = policy.fxToEur[payload.originalCurrency] || 1;
      originalTotalInPrimary = round2(originalTotalInPrimary + amountEur / ratePrimary);
    }

    const itemFlags: PolicyFlagCode[] = [];
    let eligibility: EvaluatedLineItem["eligibility"] = "eligible";
    let exclusionReason: string | null = null;

    const prohibitedMatch = findProhibitedKeyword(item.description, policy.prohibitedKeywords);
    if (prohibitedMatch) {
      itemFlags.push("PROHIBITED_ITEM");
      eligibility = "excluded";
      exclusionReason = `Prohibited expense category (${prohibitedMatch})`;
      prohibitedEur = round2(prohibitedEur + amountEur);
      if (!matchedProhibitedKeywords.includes(prohibitedMatch)) {
        matchedProhibitedKeywords.push(prohibitedMatch);
      }
    }

    const insideWindow = isDateInsideWindow(itemDate, normalizedStart, normalizedEnd);
    if (!insideWindow) {
      itemFlags.push("OUTSIDE_TRIP_WINDOW");
      const isWeekend = isWeekendIsoDate(itemDate);
      if (isWeekend && policy.flagWeekendChargesOutsideTrip) {
        itemFlags.push("WEEKEND_OUTSIDE_TRIP");
        eligibility = "excluded";
        exclusionReason = exclusionReason
          ? `${exclusionReason}; weekend charge outside approved trip window (${itemDate})`
          : `Weekend charge outside approved trip window (${itemDate})`;
        weekendOutsideEur = round2(weekendOutsideEur + amountEur);
      } else if (eligibility === "eligible") {
        eligibility = "excluded";
        exclusionReason = `Charge dated ${itemDate} falls outside trip window (${normalizedStart} to ${normalizedEnd})`;
      }
      outsideWindowEur = round2(outsideWindowEur + amountEur);
    }

    if (eligibility === "eligible") {
      if (item.category === "meals") {
        eligibleMealsEur = round2(eligibleMealsEur + amountEur);
      } else {
        eligibleNonMealEur = round2(eligibleNonMealEur + amountEur);
      }
    }

    evaluatedItems.push({
      ...item,
      date: itemDate,
      amountEur,
      fxRateToEur,
      eligibility,
      exclusionReason,
      flagCodes: itemFlags,
    });
  }

  // Cap eligible meals against country per-diem allowance
  const cappedMealsEur = round2(Math.min(perDiemCapEur, eligibleMealsEur));
  const overPerDiemEur = round2(Math.max(0, eligibleMealsEur - perDiemCapEur));

  if (overPerDiemEur > 0) {
    // Mark meal lines as partial when aggregate eligible meals exceed the per-diem cap
    for (const item of evaluatedItems) {
      if (item.category === "meals" && item.eligibility === "eligible") {
        item.eligibility = "partial";
        item.flagCodes.push("OVER_PER_DIEM");
        item.exclusionReason = `Meals exceed ${payload.destinationCountry} per-diem cap of ${perDiemCapEur.toFixed(2)} EUR (${tripDays} days at ${dailyRateEur.toFixed(2)} EUR/day)`;
      }
    }
  }

  const receiptHash = computeReceiptFingerprint({
    merchant: payload.merchant,
    receiptDate: payload.receiptDate,
    originalTotal: originalTotalInPrimary,
    originalCurrency: payload.originalCurrency,
  });

  const duplicateMatch = findDuplicateClaim(receiptHash, existingClaims, excludeClaimId);

  const flags: PolicyFlag[] = [];

  if (duplicateMatch) {
    flags.push({
      code: "DUPLICATE_RECEIPT",
      severity: "blocker",
      message: `Matches existing claim ${duplicateMatch.id} (${duplicateMatch.merchant}, ${duplicateMatch.receiptDate}) by SHA-256 fingerprint.`,
      affectedAmountEur: totalEur,
    });
  }

  if (prohibitedEur > 0) {
    flags.push({
      code: "PROHIBITED_ITEM",
      severity: "blocker",
      message: `Contains prohibited line items (${matchedProhibitedKeywords.join(", ")}) totaling ${prohibitedEur.toFixed(2)} EUR.`,
      affectedAmountEur: prohibitedEur,
    });
  }

  const nonWeekendOutsideEur = round2(Math.max(0, outsideWindowEur - weekendOutsideEur));

  if (weekendOutsideEur > 0) {
    flags.push({
      code: "WEEKEND_OUTSIDE_TRIP",
      severity: "warning",
      message: `Weekend charges outside approved trip dates (${normalizedStart} to ${normalizedEnd}) totaling ${weekendOutsideEur.toFixed(2)} EUR.`,
      affectedAmountEur: weekendOutsideEur,
    });
  }
  if (nonWeekendOutsideEur > 0) {
    flags.push({
      code: "OUTSIDE_TRIP_WINDOW",
      severity: "warning",
      message: `Weekday charges fall outside approved trip dates (${normalizedStart} to ${normalizedEnd}) totaling ${nonWeekendOutsideEur.toFixed(2)} EUR.`,
      affectedAmountEur: nonWeekendOutsideEur,
    });
  }

  if (overPerDiemEur > 0) {
    flags.push({
      code: "OVER_PER_DIEM",
      severity: "warning",
      message: `Eligible meals (${eligibleMealsEur.toFixed(2)} EUR) exceed ${payload.destinationCountry} cap of ${perDiemCapEur.toFixed(2)} EUR by ${overPerDiemEur.toFixed(2)} EUR.`,
      affectedAmountEur: overPerDiemEur,
    });
  }

  if (!payload.vatNumberPresent && totalEur >= policy.vatRequiredThresholdEur) {
    flags.push({
      code: "MISSING_VAT_RECEIPT",
      severity: "warning",
      message: `Claim is ${totalEur.toFixed(2)} EUR (>= ${policy.vatRequiredThresholdEur.toFixed(2)} EUR threshold) without a verified VAT fiscal reference.`,
      affectedAmountEur: totalEur,
    });
  }

  const compliantEur = duplicateMatch
    ? 0
    : round2(eligibleNonMealEur + cappedMealsEur);
  const deductedEur = round2(Math.max(0, totalEur - compliantEur));

  if (totalEur > policy.autoApproveCapEur && flags.length === 0) {
    flags.push({
      code: "OVER_AUTO_APPROVE_CAP",
      severity: "info",
      message: `Total (${totalEur.toFixed(2)} EUR) exceeds the ${policy.autoApproveCapEur.toFixed(2)} EUR auto-approve threshold and requires Finance sign-off.`,
      affectedAmountEur: totalEur,
    });
  }

  let verdict: ClaimVerdict = "AUTO_APPROVED";
  if (duplicateMatch || prohibitedEur > 0 || compliantEur <= 0) {
    verdict = "POLICY_VIOLATION";
  } else if (
    outsideWindowEur > 0 ||
    overPerDiemEur > 0 ||
    (!payload.vatNumberPresent && totalEur >= policy.vatRequiredThresholdEur) ||
    totalEur > policy.autoApproveCapEur
  ) {
    verdict = "NEEDS_FINANCE_REVIEW";
  }

  const status: ClaimStatus =
    verdict === "AUTO_APPROVED" ? "approved_full" : "pending_review";
  const approvedEur = verdict === "AUTO_APPROVED" ? totalEur : null;

  return {
    id,
    employeeId: employee.id,
    employeeName: employee.fullName,
    department: employee.department,
    tripTitle: payload.tripTitle.trim(),
    destinationCountry: payload.destinationCountry,
    tripStart: normalizedStart,
    tripEnd: normalizedEnd,
    merchant: payload.merchant.trim(),
    receiptDate: payload.receiptDate,
    receiptHash,
    originalCurrency: payload.originalCurrency,
    originalTotal: round2(originalTotalInPrimary),
    totalEur,
    compliantEur,
    deductedEur,
    perDiemCapEur,
    mealsClaimedEur: eligibleMealsEur,
    approvedEur,
    vatNumberPresent: payload.vatNumberPresent,
    lineItems: evaluatedItems,
    flags,
    verdict,
    status,
    notes: payload.notes.trim(),
    submittedVia: payload.submittedVia,
    aiEngine: payload.aiEngine,
    decidedBy: verdict === "AUTO_APPROVED" ? "ExpensePilot Policy Engine" : null,
    decidedAt: verdict === "AUTO_APPROVED" ? createdAt : null,
    decisionNote:
      verdict === "AUTO_APPROVED"
        ? `Auto-approved within ${policy.autoApproveCapEur.toFixed(2)} EUR ceiling and ${payload.destinationCountry} per-diem limits.`
        : null,
    createdAt,
  };
}
