import { ExpenseClaim } from "../storage/types";
import {
  formatCategoryLabel,
  formatEligibilityLabel,
  formatFlagLabel,
  formatStatusLabel,
  formatVerdictLabel,
} from "./labels";

export function buildExpenseVoucherMarkdown(claim: ExpenseClaim): string {
  const approvedDisplay =
    claim.approvedEur !== null ? `${claim.approvedEur.toFixed(2)} EUR` : "Pending Finance Sign-Off";

  const lineRows = claim.lineItems
    .map(
      (item, idx) =>
        `| ${idx + 1} | ${item.date} | ${item.description.replace(/\|/g, "/")} | ${formatCategoryLabel(item.category)} | ${item.amount.toFixed(2)} ${item.currency} | ${item.fxRateToEur.toFixed(4)} | ${item.amountEur.toFixed(2)} EUR | ${formatEligibilityLabel(item.eligibility)} |`
    )
    .join("\n");

  const flagSection =
    claim.flags.length === 0
      ? "- None. All items passed deterministic policy and per-diem checks."
      : claim.flags
          .map(
            (flag) =>
              `- **${formatFlagLabel(flag.code)}**: ${flag.message} (Affected: ${flag.affectedAmountEur.toFixed(2)} EUR)`
          )
          .join("\n");

  return [
    "# EXPENSE SETTLEMENT VOUCHER (A4)",
    "",
    `**Claim ID:** ${claim.id}`,
    `**Status:** ${formatStatusLabel(claim.status)}`,
    `**Policy Verdict:** ${formatVerdictLabel(claim.verdict)}`,
    `**Employee:** ${claim.employeeName} (${claim.department})`,
    `**Trip:** ${claim.tripTitle} (${claim.destinationCountry})`,
    `**Approved Trip Window:** ${claim.tripStart} to ${claim.tripEnd}`,
    `**Merchant / Receipt Date:** ${claim.merchant} (${claim.receiptDate})`,
    `**VAT / Fiscal Reference Present:** ${claim.vatNumberPresent ? "Yes" : "No"}`,
    `**Receipt SHA-256 Fingerprint:** \`${claim.receiptHash}\``,
    "",
    "## Financial Summary",
    "",
    `- Original Receipt Total: ${claim.originalTotal.toFixed(2)} ${claim.originalCurrency}`,
    `- Normalized Total (EUR): ${claim.totalEur.toFixed(2)} EUR`,
    `- Destination Per-Diem Cap: ${claim.perDiemCapEur.toFixed(2)} EUR (Meals claimed: ${claim.mealsClaimedEur.toFixed(2)} EUR)`,
    `- Compliant Subset (EUR): ${claim.compliantEur.toFixed(2)} EUR`,
    `- Excluded / Deducted (EUR): ${claim.deductedEur.toFixed(2)} EUR`,
    `- Final Approved Settlement: ${approvedDisplay}`,
    "",
    "## Itemized Audit Table",
    "",
    "| # | Date | Description | Category | Original | FX Rate | EUR | Eligibility |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    lineRows,
    "",
    "## Policy Audit Findings",
    "",
    flagSection,
    "",
    "## Sign-Off Record",
    "",
    `- **Decided By:** ${claim.decidedBy ?? "Awaiting Finance Manager"}`,
    `- **Decided At:** ${claim.decidedAt ?? "Pending"}`,
    `- **Decision Note:** ${claim.decisionNote ?? "N/A"}`,
  ].join("\n");
}

function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = raw === null || raw === undefined ? "" : String(raw);
  // Neutralize leading spreadsheet formula characters before RFC-4180 quoting
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildPayrollCsv(claims: ExpenseClaim[]): string {
  const headers = [
    "ClaimID",
    "Employee",
    "Department",
    "TripTitle",
    "DestinationCountry",
    "TripStart",
    "TripEnd",
    "Merchant",
    "ReceiptDate",
    "OriginalTotal",
    "OriginalCurrency",
    "TotalEUR",
    "CompliantEUR",
    "DeductedEUR",
    "PerDiemCapEUR",
    "ApprovedEUR",
    "Status",
    "Verdict",
    "ReceiptSHA256",
    "DecidedBy",
    "DecidedAt",
  ];

  const rows = claims.map((claim) =>
    [
      claim.id,
      claim.employeeName,
      claim.department,
      claim.tripTitle,
      claim.destinationCountry,
      claim.tripStart,
      claim.tripEnd,
      claim.merchant,
      claim.receiptDate,
      claim.originalTotal.toFixed(2),
      claim.originalCurrency,
      claim.totalEur.toFixed(2),
      claim.compliantEur.toFixed(2),
      claim.deductedEur.toFixed(2),
      claim.perDiemCapEur.toFixed(2),
      claim.approvedEur !== null ? claim.approvedEur.toFixed(2) : "0.00",
      formatStatusLabel(claim.status),
      formatVerdictLabel(claim.verdict),
      claim.receiptHash,
      claim.decidedBy ?? "",
      claim.decidedAt ?? "",
    ]
      .map(escapeCsvCell)
      .join(",")
  );

  return [headers.join(","), ...rows].join("\r\n");
}
