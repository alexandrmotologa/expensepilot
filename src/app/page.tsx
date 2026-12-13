"use client";

import React from "react";
import Link from "next/link";
import {
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  Clock,
  FilePlus2,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { AuditOutbox } from "@/components/shared/AuditOutbox";
import { StatusBadge, VerdictBadge } from "@/components/shared/HitlBadge";
import { round2 } from "@/lib/domain/fx";
import { useExpenseStore } from "@/lib/storage/store";

export default function CommandCenterPage() {
  const { state, isHydrated } = useExpenseStore();

  const pendingClaims = state.claims.filter((c) => c.status === "pending_review");
  const pendingEur = round2(pendingClaims.reduce((sum, c) => sum + c.totalEur, 0));

  const approvedClaims = state.claims.filter(
    (c) => c.status === "approved_full" || c.status === "approved_subset"
  );
  const approvedEur = round2(
    approvedClaims.reduce((sum, c) => sum + (c.approvedEur ?? c.compliantEur), 0)
  );

  const violationsCount = state.claims.filter((c) => c.verdict === "POLICY_VIOLATION").length;
  const blockedEur = round2(state.claims.reduce((sum, c) => sum + c.deductedEur, 0));
  const hoursSaved = (state.metrics.minutesSavedTotal / 60).toFixed(1);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            Finance Operations Command Center
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
            Automated receipt extraction, multi-currency FX conversion, per-diem compliance checks,
            and finance settlement tracking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/approvals"
            className="btn-nowrap inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 active:scale-[0.98]"
          >
            Review Queue
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>
          <Link
            href="/submit"
            className="btn-nowrap inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-teal-800 active:scale-[0.98]"
          >
            <FilePlus2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Submit Expense
          </Link>
        </div>
      </div>

      <section aria-label="Key expense operations metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link
          href="/approvals?filter=pending_review"
          className="ui-card group rounded-xl p-5 transition hover:border-teal-300"
        >
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-sm font-medium">Claims Pending Review</span>
            <Clock className="h-4 w-4 text-amber-700" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <p className="font-mono-tabular mt-3 text-2xl font-semibold text-slate-900">
            {isHydrated ? pendingClaims.length : "-"}
          </p>
          <p className="font-mono-tabular mt-1 text-xs text-slate-600">
            {pendingEur.toFixed(2)} EUR awaiting sign-off
          </p>
        </Link>

        <Link
          href="/approvals?filter=approved"
          className="ui-card group rounded-xl p-5 transition hover:border-teal-300"
        >
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-sm font-medium">Approved Reimbursable</span>
            <Wallet className="h-4 w-4 text-teal-700" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <p className="font-mono-tabular mt-3 text-2xl font-semibold text-slate-900">
            {approvedEur.toFixed(2)} EUR
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Across {approvedClaims.length} settled {approvedClaims.length === 1 ? "claim" : "claims"}
          </p>
        </Link>

        <Link
          href="/approvals?filter=flagged"
          className="ui-card group rounded-xl p-5 transition hover:border-teal-300"
        >
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-sm font-medium">Violations & Deductions</span>
            <AlertOctagon className="h-4 w-4 text-rose-700" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <p className="font-mono-tabular mt-3 text-2xl font-semibold text-slate-900">
            {blockedEur.toFixed(2)} EUR
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {violationsCount} {violationsCount === 1 ? "claim" : "claims"} with policy violations
          </p>
        </Link>

        <Link
          href="/policies"
          className="ui-card group rounded-xl p-5 transition hover:border-teal-300"
        >
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-sm font-medium">Finance Hours Saved</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-700" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <p className="font-mono-tabular mt-3 text-2xl font-semibold text-slate-900">
            {hoursSaved} hrs
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {state.metrics.automatedChecksCount} automated policy audits
          </p>
        </Link>
      </section>

      <section className="ui-card overflow-hidden rounded-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">Recent Expense Claims Ledger</h2>
          <Link
            href="/approvals"
            className="text-sm font-medium text-teal-800 hover:text-teal-900"
          >
            Open Triage & CSV Export
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="px-4 py-3">Claim</th>
                <th className="px-4 py-3">Employee & Trip</th>
                <th className="px-4 py-3">Country</th>
                <th className="px-4 py-3 text-right">Claimed (EUR)</th>
                <th className="px-4 py-3 text-right">Compliant</th>
                <th className="px-4 py-3 text-right">Excluded</th>
                <th className="px-4 py-3">Verdict</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.claims.slice(0, 6).map((claim) => (
                <tr key={claim.id} className="hover:bg-slate-50/80">
                  <td className="px-4 py-3 align-top whitespace-nowrap">
                    <Link
                      href={`/approvals?highlight=${encodeURIComponent(claim.id)}`}
                      className="font-mono-tabular font-medium text-teal-800 hover:underline"
                    >
                      {claim.id}
                    </Link>
                    <div className="font-mono-tabular text-xs text-slate-500">
                      {claim.receiptDate}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="font-medium text-slate-900">{claim.employeeName}</div>
                    <div className="text-xs text-slate-600">{claim.merchant}</div>
                  </td>
                  <td className="px-4 py-3 align-top text-slate-700 whitespace-nowrap">{claim.destinationCountry}</td>
                  <td className="font-mono-tabular px-4 py-3 text-right align-top text-slate-900 whitespace-nowrap">
                    <div>{claim.totalEur.toFixed(2)} EUR</div>
                    {claim.originalCurrency !== "EUR" ? (
                      <div className="text-xs text-slate-500">
                        {claim.originalTotal.toFixed(2)} {claim.originalCurrency}
                      </div>
                    ) : null}
                  </td>
                  <td className="font-mono-tabular px-4 py-3 text-right align-top font-medium text-emerald-800 whitespace-nowrap">
                    {claim.compliantEur.toFixed(2)} EUR
                  </td>
                  <td className="font-mono-tabular px-4 py-3 text-right align-top text-rose-700 whitespace-nowrap">
                    {claim.deductedEur > 0 ? `-${claim.deductedEur.toFixed(2)} EUR` : "0.00 EUR"}
                  </td>
                  <td className="px-4 py-3 align-top">
                    <VerdictBadge verdict={claim.verdict} />
                  </td>
                  <td className="px-4 py-3 align-top">
                    <StatusBadge status={claim.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="ui-card rounded-xl p-5">
        <div className="mb-4 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-teal-700" strokeWidth={1.75} aria-hidden="true" />
          <h2 className="text-base font-semibold text-slate-900">
            Autopilot vs. Finance Controller Responsibility Matrix
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <h3 className="text-sm font-semibold text-slate-900">Automated Policy Engine</h3>
            <ul className="mt-2.5 space-y-1.5 text-sm text-slate-700">
              <li>Parses PDF, DOCX, and TXT receipts with strict Zod validation.</li>
              <li>Normalizes MDL, RON, USD, and EUR amounts using configured FX rates.</li>
              <li>Computes SHA-256 receipt fingerprints to block duplicate claims.</li>
              <li>Isolates compliant subsets when mixed receipts contain prohibited or out-of-window items.</li>
              <li>Auto-approves clean claims at or below {state.policy.autoApproveCapEur.toFixed(2)} EUR.</li>
            </ul>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <h3 className="text-sm font-semibold text-slate-900">Human Finance Sign-Off Gates</h3>
            <ul className="mt-2.5 space-y-1.5 text-sm text-slate-700">
              <li>Reviews claims exceeding {state.policy.autoApproveCapEur.toFixed(2)} EUR or country per-diem limits.</li>
              <li>Approves full claim or settles the exact compliant subset in one click.</li>
              <li>Rejects duplicate submissions or unverified claims with policy citations.</li>
              <li>Generates printable A4 vouchers and payroll accounting CSV batches.</li>
              <li>Governs FX reference rates, country per-diem caps, and prohibited keywords.</li>
            </ul>
          </div>
        </div>
      </section>

      <AuditOutbox />
    </div>
  );
}
