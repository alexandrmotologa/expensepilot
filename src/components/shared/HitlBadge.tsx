"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, Clock3, ShieldAlert } from "lucide-react";
import { formatStatusLabel, formatVerdictLabel } from "@/lib/domain/labels";
import { ClaimStatus, ClaimVerdict } from "@/lib/storage/types";

export function VerdictBadge({ verdict }: { verdict: ClaimVerdict }) {
  if (verdict === "AUTO_APPROVED") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800 whitespace-nowrap shrink-0">
        <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        {formatVerdictLabel(verdict)}
      </span>
    );
  }
  if (verdict === "NEEDS_FINANCE_REVIEW") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900 whitespace-nowrap shrink-0">
        <Clock3 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        {formatVerdictLabel(verdict)}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-800 whitespace-nowrap shrink-0">
      <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
      {formatVerdictLabel(verdict)}
    </span>
  );
}

export function StatusBadge({ status }: { status: ClaimStatus }) {
  const label = formatStatusLabel(status);
  if (status === "approved_full") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 whitespace-nowrap shrink-0">
        {label}
      </span>
    );
  }
  if (status === "approved_subset") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-800 whitespace-nowrap shrink-0">
        {label}
      </span>
    );
  }
  if (status === "rejected") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-800 whitespace-nowrap shrink-0">
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800 whitespace-nowrap shrink-0">
      <AlertTriangle className="h-3 w-3 text-amber-700" strokeWidth={1.75} aria-hidden="true" />
      {label}
    </span>
  );
}
