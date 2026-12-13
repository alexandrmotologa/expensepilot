"use client";

import React from "react";

export function ActionLoader({
  label,
  detail,
}: {
  label: string;
  detail?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-lg border border-teal-200 bg-teal-50/80 px-4 py-3 text-sm text-teal-950"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium">{label}</span>
        {detail ? <span className="text-xs text-teal-800">{detail}</span> : null}
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-teal-100">
        <div className="ep-progress-indeterminate h-full w-1/2 rounded-full bg-teal-700" />
      </div>
    </div>
  );
}
