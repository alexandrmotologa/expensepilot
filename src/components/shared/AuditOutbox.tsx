"use client";

import React from "react";
import { BellRing, CheckCircle2, Send, Terminal } from "lucide-react";
import { useExpenseStore } from "@/lib/storage/store";

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-GB", {
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso.slice(0, 16);
  }
}

export function AuditOutbox() {
  const { state, dispatchOutboxMessage, isSyncing } = useExpenseStore();

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <section className="ui-card rounded-xl p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-slate-600" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">Policy & Settlement Audit Log</h2>
          </div>
          <span className="font-mono-tabular text-xs text-slate-500">
            {state.auditLog.length} events
          </span>
        </div>

        <ul className="divide-y divide-slate-100">
          {state.auditLog.slice(0, 6).map((event) => (
            <li key={event.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span className="font-medium text-slate-700">{event.actorName}</span>
                <span className="font-mono-tabular">{formatShortTime(event.timestamp)}</span>
              </div>
              <p className="mt-1 text-sm leading-relaxed text-slate-700">{event.summary}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="ui-card rounded-xl p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BellRing className="h-4 w-4 text-slate-600" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">Finance Notification Outbox</h2>
          </div>
          <span className="font-mono-tabular text-xs text-slate-500">
            {state.outbox.length} queued
          </span>
        </div>

        {state.outbox.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 p-4 text-sm text-slate-600">
            No pending finance alerts. Flagged claims and settlement confirmations appear here.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {state.outbox.slice(0, 5).map((msg) => (
              <li key={msg.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-900">{msg.subject}</p>
                    <p className="mt-0.5 text-xs text-slate-600">{msg.recipient}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                        msg.deliveryStatus === "delivered"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : msg.deliveryStatus === "failed"
                            ? "border-rose-200 bg-rose-50 text-rose-800"
                            : "border-slate-200 bg-slate-100 text-slate-700"
                      }`}
                    >
                      {msg.deliveryStatus === "delivered"
                        ? "Delivered"
                        : msg.deliveryStatus === "failed"
                          ? "Failed"
                          : msg.deliveryStatus === "logged_local"
                            ? "Logged Local"
                            : "Queued"}
                    </span>
                    <button
                      type="button"
                      disabled={isSyncing}
                      onClick={() => void dispatchOutboxMessage(msg)}
                      className="btn-nowrap inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                    >
                      {msg.deliveryStatus === "delivered" ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" strokeWidth={1.75} />
                      ) : (
                        <Send className="h-3.5 w-3.5 text-slate-600" strokeWidth={1.75} />
                      )}
                      Dispatch
                    </button>
                  </div>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{msg.bodyPreview}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
