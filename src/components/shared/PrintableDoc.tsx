"use client";

import React from "react";
import { Download, Printer, X } from "lucide-react";
import { buildExpenseVoucherMarkdown } from "@/lib/domain/voucher";
import { useEscapeClose } from "@/lib/hooks/useEscapeClose";
import { ExpenseClaim } from "@/lib/storage/types";
import { triggerTextDownload } from "@/lib/utils/download";

export function PrintableDoc({
  claim,
  onClose,
}: {
  claim: ExpenseClaim | null;
  onClose: () => void;
}) {
  useEscapeClose(Boolean(claim), onClose);

  if (!claim) return null;

  const markdown = buildExpenseVoucherMarkdown(claim);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voucher-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div>
            <h2 id="voucher-modal-title" className="text-base font-semibold text-slate-900">
              A4 Expense Settlement Voucher ({claim.id})
            </h2>
            <p className="text-xs text-slate-600">
              {claim.employeeName} | {claim.merchant}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-nowrap inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-teal-800 active:scale-[0.98] cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" strokeWidth={1.75} />
              Print A4
            </button>
            <button
              type="button"
              onClick={() =>
                triggerTextDownload(markdown, `${claim.id}-voucher.md`, "text/markdown;charset=utf-8")
              }
              className="btn-nowrap inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 active:scale-[0.98] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
              Download .md
            </button>
            <button
              type="button"
              onClick={() =>
                triggerTextDownload(markdown, `${claim.id}-voucher.txt`, "text/plain;charset=utf-8")
              }
              className="btn-nowrap inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 active:scale-[0.98] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
              Download .txt
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close voucher modal"
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto bg-slate-50 p-5 sm:p-6">
          <pre className="print-document mx-auto rounded-lg border border-slate-200 bg-white p-6 font-mono-tabular text-xs leading-relaxed text-slate-800 whitespace-pre-wrap">
            {markdown}
          </pre>
        </div>
      </div>
    </div>
  );
}
