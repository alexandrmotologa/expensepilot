"use client";

import React, { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Check,
  CheckCheck,
  Download,
  FileText,
  Search,
  XCircle,
} from "lucide-react";
import { StatusBadge, VerdictBadge } from "@/components/shared/HitlBadge";
import { PrintableDoc } from "@/components/shared/PrintableDoc";
import {
  formatCategoryLabel,
  formatEligibilityLabel,
  formatFlagLabel,
} from "@/lib/domain/labels";
import { buildPayrollCsv } from "@/lib/domain/voucher";
import { useExpenseStore } from "@/lib/storage/store";
import { ExpenseClaim } from "@/lib/storage/types";
import { triggerTextDownload } from "@/lib/utils/download";

type FilterTab = "all" | "pending_review" | "flagged" | "approved" | "rejected";

function ApprovalsContent() {
  const searchParams = useSearchParams();
  const initialFilter = (searchParams.get("filter") as FilterTab | null) ?? "all";
  const highlightId = searchParams.get("highlight") ?? "";

  const { state, decideClaim, isSyncing, pushToast } = useExpenseStore();
  const [filter, setFilter] = useState<FilterTab>(
    ["all", "pending_review", "flagged", "approved", "rejected"].includes(initialFilter)
      ? initialFilter
      : "all"
  );
  const [search, setSearch] = useState("");
  const [voucherClaim, setVoucherClaim] = useState<ExpenseClaim | null>(null);
  const [notesByClaim, setNotesByClaim] = useState<Record<string, string>>({});

  const filteredClaims = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.claims.filter((claim) => {
      if (filter === "pending_review" && claim.status !== "pending_review") return false;
      if (
        filter === "flagged" &&
        claim.verdict !== "POLICY_VIOLATION" &&
        claim.verdict !== "NEEDS_FINANCE_REVIEW"
      ) {
        return false;
      }
      if (
        filter === "approved" &&
        claim.status !== "approved_full" &&
        claim.status !== "approved_subset"
      ) {
        return false;
      }
      if (filter === "rejected" && claim.status !== "rejected") return false;

      if (!q) return true;
      return (
        claim.id.toLowerCase().includes(q) ||
        claim.employeeName.toLowerCase().includes(q) ||
        claim.merchant.toLowerCase().includes(q) ||
        claim.tripTitle.toLowerCase().includes(q)
      );
    });
  }, [state.claims, filter, search]);

  const handleExportCsv = () => {
    const csv = buildPayrollCsv(filteredClaims);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerTextDownload(csv, `expensepilot-payroll-${stamp}.csv`, "text/csv;charset=utf-8");
    pushToast("success", `Exported ${filteredClaims.length} claims to payroll CSV.`);
  };

  const tabs: Array<{ id: FilterTab; label: string }> = [
    { id: "all", label: "All Claims" },
    { id: "pending_review", label: "Pending Review" },
    { id: "flagged", label: "Flagged" },
    { id: "approved", label: "Approved" },
    { id: "rejected", label: "Rejected" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            Finance Triage Queue & Settlement Export
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Approve full claims, settle compliant subsets in one click, reject policy violations,
            and export A4 vouchers or payroll CSV batches.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filteredClaims.length === 0}
          className="btn-nowrap inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
        >
          <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          Export Payroll CSV ({filteredClaims.length})
        </button>
      </div>

      <div className="ui-card flex flex-col gap-3 rounded-xl p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Claim filters">
          {tabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`btn-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  active
                    ? "bg-teal-700 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by ID, employee, merchant..."
            aria-label="Filter claims"
            className="w-full rounded-lg border border-slate-500 bg-white py-1.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-500"
          />
        </div>
      </div>

      {filteredClaims.length === 0 ? (
        <div className="ui-card rounded-xl p-8 text-center text-sm text-slate-600">
          No expense claims match the selected filter.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredClaims.map((claim) => {
            const isDuplicate = claim.flags.some((f) => f.code === "DUPLICATE_RECEIPT");
            const canApproveSubset =
              claim.compliantEur > 0 && !isDuplicate && claim.deductedEur > 0;
            const isHighlighted = highlightId === claim.id;

            return (
              <article
                key={claim.id}
                className={`ui-card overflow-hidden rounded-xl transition ${
                  isHighlighted ? "ring-2 ring-teal-600" : ""
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 bg-slate-50/70 px-5 py-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular text-sm font-semibold text-slate-900">
                        {claim.id}
                      </span>
                      <VerdictBadge verdict={claim.verdict} />
                      <StatusBadge status={claim.status} />
                    </div>
                    <div className="text-sm font-medium text-slate-900">
                      {claim.employeeName} ({claim.department}) | {claim.merchant}
                    </div>
                    <div className="font-mono-tabular text-xs text-slate-600">
                      {claim.tripTitle} | {claim.destinationCountry} ({claim.tripStart} to{" "}
                      {claim.tripEnd}) | SHA-256: {claim.receiptHash.slice(0, 12)}...
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setVoucherClaim(claim)}
                      className="btn-nowrap inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 active:scale-[0.98] cursor-pointer"
                    >
                      <FileText className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      A4 Voucher<span className="sr-only"> for {claim.id}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 border-b border-slate-100 px-5 py-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
                  <div>
                    <div className="text-slate-500">Original Total</div>
                    <div className="font-mono-tabular mt-0.5 font-semibold text-slate-900">
                      {claim.originalTotal.toFixed(2)} {claim.originalCurrency}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Normalized EUR</div>
                    <div className="font-mono-tabular mt-0.5 font-semibold text-slate-900">
                      {claim.totalEur.toFixed(2)} EUR
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Meals / Per-Diem Cap</div>
                    <div className="font-mono-tabular mt-0.5 font-semibold text-slate-800">
                      {claim.mealsClaimedEur.toFixed(2)} / {claim.perDiemCapEur.toFixed(2)} EUR
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Compliant Subset</div>
                    <div className="font-mono-tabular mt-0.5 font-semibold text-emerald-800">
                      {claim.compliantEur.toFixed(2)} EUR
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Excluded / Deducted</div>
                    <div className="font-mono-tabular mt-0.5 font-semibold text-rose-700">
                      {claim.deductedEur.toFixed(2)} EUR
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Final Approved</div>
                    <div className="font-mono-tabular mt-0.5 font-semibold text-teal-800">
                      {claim.approvedEur !== null ? `${claim.approvedEur.toFixed(2)} EUR` : "Pending"}
                    </div>
                  </div>
                </div>

                {claim.flags.length > 0 ? (
                  <div className="space-y-1.5 border-b border-slate-100 bg-amber-50/40 px-5 py-3">
                    {claim.flags.map((flag, idx) => (
                      <div
                        key={`${claim.id}_flag_${idx}`}
                        className="flex flex-wrap items-center gap-2 text-xs text-slate-800"
                      >
                        <AlertTriangle
                          className={`h-3.5 w-3.5 shrink-0 ${
                            flag.severity === "blocker" ? "text-rose-700" : "text-amber-700"
                          }`}
                          strokeWidth={1.75}
                        />
                        <span className="font-semibold">{formatFlagLabel(flag.code)}:</span>
                        <span>{flag.message}</span>
                      </div>
                    ))}
                  </div>
                ) : null}

                <div className="overflow-x-auto px-5 py-3" tabIndex={0} role="region" aria-label={`Line items for claim ${claim.id}`}>
                  <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-3">Date</th>
                        <th className="py-2 pr-3">Description</th>
                        <th className="py-2 pr-3">Category</th>
                        <th className="py-2 pr-3 text-right">Original</th>
                        <th className="py-2 pr-3 text-right">EUR</th>
                        <th className="py-2">Eligibility</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {claim.lineItems.map((item) => (
                        <tr key={item.id}>
                          <td className="font-mono-tabular py-2 pr-3 text-slate-600">{item.date}</td>
                          <td className="py-2 pr-3 text-slate-900">
                            <div>{item.description}</div>
                            {item.exclusionReason ? (
                              <div className="text-[11px] text-rose-700">{item.exclusionReason}</div>
                            ) : null}
                          </td>
                          <td className="py-2 pr-3 text-slate-600">
                            {formatCategoryLabel(item.category)}
                          </td>
                          <td className="font-mono-tabular py-2 pr-3 text-right text-slate-700">
                            {item.amount.toFixed(2)} {item.currency}
                          </td>
                          <td className="font-mono-tabular py-2 pr-3 text-right font-medium text-slate-900">
                            {item.amountEur.toFixed(2)} EUR
                          </td>
                          <td className="py-2">
                            <span
                              className={`font-medium ${
                                item.eligibility === "eligible"
                                  ? "text-emerald-700"
                                  : item.eligibility === "partial"
                                    ? "text-amber-800"
                                    : "text-rose-700"
                              }`}
                            >
                              {formatEligibilityLabel(item.eligibility)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50/50 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex-1">
                    {claim.status === "pending_review" ? (
                      <input
                        type="text"
                        value={notesByClaim[claim.id] ?? ""}
                        onChange={(e) =>
                          setNotesByClaim((prev) => ({ ...prev, [claim.id]: e.target.value }))
                        }
                        placeholder="Optional Finance note or policy citation..."
                        aria-label={`Finance note for ${claim.id}`}
                        className="w-full max-w-md rounded-lg border border-slate-500 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-500"
                      />
                    ) : (
                      <p className="text-xs text-slate-600">
                        <span className="font-medium text-slate-800">Decision:</span>{" "}
                        {claim.decisionNote ?? "Settled"}{" "}
                        {claim.decidedBy ? `(${claim.decidedBy})` : ""}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canApproveSubset ? (
                      <button
                        type="button"
                        disabled={isSyncing || claim.status === "approved_subset"}
                        onClick={() =>
                          void decideClaim({
                            claimId: claim.id,
                            decision: "approve_subset",
                            note: notesByClaim[claim.id],
                          })
                        }
                        className="btn-nowrap inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-teal-800 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Approve Compliant Subset ({claim.compliantEur.toFixed(2)} EUR)
                        <span className="sr-only"> for {claim.id}</span>
                      </button>
                    ) : null}

                    {!isDuplicate ? (
                      <button
                        type="button"
                        disabled={isSyncing || claim.status === "approved_full"}
                        onClick={() =>
                          void decideClaim({
                            claimId: claim.id,
                            decision: "approve_full",
                            note: notesByClaim[claim.id],
                          })
                        }
                        className="btn-nowrap inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900 transition hover:bg-emerald-100 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Approve Full ({claim.totalEur.toFixed(2)} EUR)
                        <span className="sr-only"> for {claim.id}</span>
                      </button>
                    ) : null}

                    <button
                      type="button"
                      disabled={isSyncing || claim.status === "rejected"}
                      onClick={() =>
                        void decideClaim({
                          claimId: claim.id,
                          decision: "reject",
                          note: notesByClaim[claim.id],
                        })
                      }
                      className="btn-nowrap inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-900 transition hover:bg-rose-100 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Reject<span className="sr-only"> {claim.id}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <PrintableDoc claim={voucherClaim} onClose={() => setVoucherClaim(null)} />
    </div>
  );
}

export default function ApprovalsPage() {
  return (
    <Suspense
      fallback={
        <div className="ui-card rounded-xl p-6 text-sm text-slate-600">
          Loading finance approvals queue...
        </div>
      }
    >
      <ApprovalsContent />
    </Suspense>
  );
}
