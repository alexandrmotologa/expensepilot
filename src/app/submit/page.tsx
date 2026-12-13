"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileUp,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { ActionLoader } from "@/components/shared/ActionLoader";
import { VerdictBadge } from "@/components/shared/HitlBadge";
import { SAMPLE_RECEIPT_PRESETS } from "@/lib/data/seed";
import {
  formatAiEngineLabel,
  formatAiNoticeMessage,
  formatEligibilityLabel,
  formatFlagLabel,
} from "@/lib/domain/labels";
import { computePerDiemCapEur, evaluateExpenseClaim } from "@/lib/domain/policy-engine";
import { useExpenseStore } from "@/lib/storage/store";
import {
  AiEngineUsed,
  AiNoticeReason,
  Currency,
  ExpenseCategory,
  ExpenseClaim,
  LineItemInput,
  ParsedExpenseInput,
  TripCountry,
} from "@/lib/storage/types";

function createEmptyLineItem(currency: Currency, date: string): LineItemInput {
  return {
    id: `li_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    description: "",
    category: "meals",
    amount: 0,
    currency,
    date,
  };
}

export default function SubmitExpensePage() {
  const { state, submitClaim, buildAiHeaders, pushToast, isSyncing } = useExpenseStore();

  const todayIso = new Date().toISOString().slice(0, 10);
  const defaultEmployee = state.employees[0];

  const [employeeId, setEmployeeId] = useState<string>(defaultEmployee?.id ?? "emp_elena_moraru");
  const [rawReceiptText, setRawReceiptText] = useState<string>("");
  const [tripTitle, setTripTitle] = useState<string>("");
  const [destinationCountry, setDestinationCountry] = useState<TripCountry>("Romania");
  const [tripStart, setTripStart] = useState<string>(todayIso);
  const [tripEnd, setTripEnd] = useState<string>(todayIso);
  const [merchant, setMerchant] = useState<string>("");
  const [receiptDate, setReceiptDate] = useState<string>(todayIso);
  const [originalCurrency, setOriginalCurrency] = useState<Currency>("EUR");
  const [vatNumberPresent, setVatNumberPresent] = useState<boolean>(true);
  const [notes, setNotes] = useState<string>("");
  const [submittedVia, setSubmittedVia] = useState<"manual" | "file_upload" | "sample_preset">(
    "manual"
  );
  const [aiEngine, setAiEngine] = useState<AiEngineUsed>("deterministic-fallback");
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [lineItems, setLineItems] = useState<LineItemInput[]>([
    createEmptyLineItem("EUR", todayIso),
  ]);

  const [isParsing, setIsParsing] = useState(false);
  const [parseStatusLabel, setParseStatusLabel] = useState("");
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [createdClaim, setCreatedClaim] = useState<ExpenseClaim | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const selectedEmployee =
    state.employees.find((e) => e.id === employeeId) ?? state.employees[0];

  const applyParsedToForm = (
    parsed: ParsedExpenseInput,
    engine: AiEngineUsed,
    via: "manual" | "file_upload" | "sample_preset",
    noticeReason?: AiNoticeReason
  ) => {
    setMerchant(parsed.merchant);
    setReceiptDate(parsed.receiptDate);
    setOriginalCurrency(parsed.originalCurrency);
    setTripTitle(parsed.tripTitle);
    setDestinationCountry(parsed.destinationCountry);
    setTripStart(parsed.tripStart);
    setTripEnd(parsed.tripEnd);
    setVatNumberPresent(parsed.vatNumberPresent);
    setNotes(parsed.notes ?? "");
    setSubmittedVia(via);
    setAiEngine(engine);
    setAiNotice(formatAiNoticeMessage(noticeReason));
    setLineItems(
      parsed.lineItems.map((item, idx) => ({
        id: `parsed_${Date.now()}_${idx}`,
        description: item.description,
        category: item.category,
        amount: item.amount,
        currency: item.currency,
        date: item.date ?? parsed.receiptDate,
      }))
    );
    setCreatedClaim(null);
    setFormError(null);
  };

  const handleParseText = async (
    textToParse: string,
    via: "manual" | "sample_preset" = "manual"
  ) => {
    const trimmed = textToParse.trim();
    if (trimmed.length < 5) {
      setFormError("Paste at least 5 characters of receipt text or upload a file first.");
      return;
    }

    setIsParsing(true);
    setParseStatusLabel("Extracting line items and currencies...");
    setFormError(null);

    try {
      const res = await fetch("/api/ai/parse-expense", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildAiHeaders(),
        },
        body: JSON.stringify({ rawText: trimmed.slice(0, 20_000) }),
      });

      const json = (await res.json()) as {
        data?: ParsedExpenseInput;
        engine?: AiEngineUsed;
        noticeReason?: AiNoticeReason;
        error?: string;
      };

      if (!res.ok || !json.data) {
        throw new Error(json.error ?? "Failed to parse receipt text.");
      }

      applyParsedToForm(
        json.data,
        json.engine ?? "deterministic-fallback",
        via,
        json.noticeReason
      );
      pushToast("info", `Parsed ${json.data.lineItems.length} line items from receipt.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not parse receipt text.";
      setFormError(msg);
      pushToast("error", msg);
    } finally {
      setIsParsing(false);
      setParseStatusLabel("");
    }
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setIsParsing(true);
    setParseStatusLabel(`Reading ${file.name} (${Math.ceil(file.size / 1024)} KB)...`);
    setFormError(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/ai/parse-receipt-file", {
        method: "POST",
        headers: buildAiHeaders(),
        body: formData,
      });

      const json = (await res.json()) as {
        fileName?: string;
        extractedText?: string;
        data?: ParsedExpenseInput;
        engine?: AiEngineUsed;
        noticeReason?: AiNoticeReason;
        error?: string;
      };

      if (!res.ok || !json.data) {
        throw new Error(json.error ?? "Could not extract text from uploaded receipt.");
      }

      setUploadedFileName(json.fileName ?? file.name);
      if (json.extractedText) {
        setRawReceiptText(json.extractedText);
      }
      applyParsedToForm(
        json.data,
        json.engine ?? "deterministic-fallback",
        "file_upload",
        json.noticeReason
      );
      pushToast("success", `Extracted ${json.data.lineItems.length} line items from ${file.name}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "File upload failed.";
      setFormError(msg);
      pushToast("error", msg);
    } finally {
      setIsParsing(false);
      setParseStatusLabel("");
    }
  };

  const validLineItems = useMemo(
    () => lineItems.filter((item) => item.description.trim().length > 0 && item.amount > 0),
    [lineItems]
  );

  const livePreview = useMemo(() => {
    if (!selectedEmployee || validLineItems.length === 0 || !merchant.trim()) {
      return null;
    }
    return evaluateExpenseClaim({
      id: "PREVIEW",
      employee: selectedEmployee,
      existingClaims: state.claims,
      policy: state.policy,
      payload: {
        employeeId: selectedEmployee.id,
        tripTitle: tripTitle.trim() || "Business Trip",
        destinationCountry,
        tripStart,
        tripEnd,
        merchant: merchant.trim(),
        receiptDate,
        originalCurrency,
        vatNumberPresent,
        notes,
        submittedVia,
        aiEngine,
        lineItems: validLineItems,
      },
    });
  }, [
    selectedEmployee,
    validLineItems,
    merchant,
    state.claims,
    state.policy,
    tripTitle,
    destinationCountry,
    tripStart,
    tripEnd,
    receiptDate,
    originalCurrency,
    vatNumberPresent,
    notes,
    submittedVia,
    aiEngine,
  ]);

  const perDiemInfo = useMemo(
    () => computePerDiemCapEur(destinationCountry, tripStart, tripEnd, state.policy),
    [destinationCountry, tripStart, tripEnd, state.policy]
  );

  const hasInvertedTripDates = Boolean(tripStart && tripEnd && tripEnd < tripStart);

  const handleResetForm = () => {
    setRawReceiptText("");
    setTripTitle("");
    setDestinationCountry(selectedEmployee?.defaultCountry ?? "Romania");
    setTripStart(todayIso);
    setTripEnd(todayIso);
    setMerchant("");
    setReceiptDate(todayIso);
    setOriginalCurrency("EUR");
    setVatNumberPresent(true);
    setNotes("");
    setSubmittedVia("manual");
    setAiEngine("deterministic-fallback");
    setAiNotice(null);
    setLineItems([createEmptyLineItem("EUR", todayIso)]);
    setUploadedFileName(null);
    setCreatedClaim(null);
    setFormError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (hasInvertedTripDates) {
      setFormError("Approved trip end date cannot be earlier than the trip start date.");
      return;
    }
    if (!merchant.trim() || merchant.trim().length < 2) {
      setFormError("Enter the merchant or hotel name.");
      return;
    }
    if (!tripTitle.trim() || tripTitle.trim().length < 2) {
      setFormError("Enter the trip title or business purpose.");
      return;
    }
    if (validLineItems.length === 0) {
      setFormError("Add at least one line item with a description and positive amount.");
      return;
    }

    try {
      const saved = await submitClaim({
        employeeId: selectedEmployee.id,
        tripTitle: tripTitle.trim(),
        destinationCountry,
        tripStart,
        tripEnd,
        merchant: merchant.trim(),
        receiptDate,
        originalCurrency,
        vatNumberPresent,
        notes: notes.slice(0, 1000),
        submittedVia,
        aiEngine,
        lineItems: validLineItems,
      });
      setCreatedClaim(saved);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to submit claim.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            Employee Expense Intake & Policy Checker
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Upload a receipt (PDF, DOCX, TXT) or paste expense lines for live FX conversion,
            per-diem validation, and SHA-256 duplicate screening.
          </p>
        </div>
        <Link
          href="/approvals"
          className="btn-nowrap inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
        >
          View Approvals Queue
          <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
        </Link>
      </div>

      <section className="ui-card rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Quick Sample Presets</h2>
          <span className="text-xs text-slate-500">
            Optional scenarios to test clean, mixed-violation, and duplicate rules
          </span>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
          {SAMPLE_RECEIPT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              disabled={isParsing}
              onClick={() => {
                setEmployeeId(preset.employeeId);
                setRawReceiptText(preset.rawText);
                setUploadedFileName(null);
                void handleParseText(preset.rawText, "sample_preset");
              }}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-left transition hover:border-teal-300 hover:bg-teal-50/40 active:scale-[0.99] disabled:opacity-50 cursor-pointer whitespace-normal"
            >
              <div className="text-sm font-medium text-slate-900">{preset.label}</div>
              <div className="mt-1 text-xs leading-relaxed text-slate-600">{preset.subtitle}</div>
            </button>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form onSubmit={handleSubmit} className="space-y-6 lg:col-span-7">
          <section className="ui-card space-y-4 rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">1. Receipt Document & Text</h2>
              {uploadedFileName ? (
                <span className="rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-800">
                  Loaded: {uploadedFileName}
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="btn-nowrap inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 cursor-pointer">
                <FileUp className="h-4 w-4 text-teal-700" strokeWidth={1.75} aria-hidden="true" />
                Upload PDF / DOCX / TXT
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    void handleFileUpload(file);
                    e.target.value = "";
                  }}
                />
              </label>

              <button
                type="button"
                disabled={isParsing || rawReceiptText.trim().length < 5}
                onClick={() => void handleParseText(rawReceiptText, "manual")}
                className="btn-nowrap inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-slate-800 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Parse Receipt Text
              </button>
            </div>

            <div>
              <label htmlFor="raw-receipt-textarea" className="block text-xs font-medium text-slate-700">
                Receipt Content or Trip Summary (max 20,000 chars)
              </label>
              <textarea
                id="raw-receipt-textarea"
                rows={5}
                maxLength={20000}
                value={rawReceiptText}
                onChange={(e) => setRawReceiptText(e.target.value)}
                placeholder="Paste raw receipt text, hotel folio lines, or upload a file above..."
                className="font-mono-tabular mt-1.5 w-full rounded-lg border border-slate-500 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 placeholder:text-slate-500"
              />
            </div>

            {isParsing ? <ActionLoader label={parseStatusLabel || "Parsing receipt..."} /> : null}

            {aiNotice ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                {aiNotice}
              </div>
            ) : null}
          </section>

          <section className="ui-card space-y-4 rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">2. Claim & Trip Details</h2>
              <span className="text-xs text-slate-500">Parser: {formatAiEngineLabel(aiEngine)}</span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="employee-select" className="block text-sm font-medium text-slate-800">
                  Employee
                </label>
                <select
                  id="employee-select"
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {state.employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} ({emp.department})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="country-select" className="block text-sm font-medium text-slate-800">
                  Destination Country
                </label>
                <select
                  id="country-select"
                  value={destinationCountry}
                  onChange={(e) => setDestinationCountry(e.target.value as TripCountry)}
                  className="mt-1.5 w-full rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="Moldova">Moldova ({state.policy.perDiemRatesEur.Moldova} EUR/day)</option>
                  <option value="Romania">Romania ({state.policy.perDiemRatesEur.Romania} EUR/day)</option>
                  <option value="EU Standard">
                    EU Standard ({state.policy.perDiemRatesEur["EU Standard"]} EUR/day)
                  </option>
                  <option value="US">US ({state.policy.perDiemRatesEur.US} EUR/day)</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="trip-title-input" className="block text-sm font-medium text-slate-800">
                  Trip Title / Business Purpose
                </label>
                <input
                  id="trip-title-input"
                  type="text"
                  required
                  value={tripTitle}
                  onChange={(e) => setTripTitle(e.target.value)}
                  placeholder="e.g. Bucharest Enterprise Renewal Meeting"
                  className="mt-1.5 w-full rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500"
                />
              </div>

              <div>
                <label htmlFor="trip-start-input" className="block text-sm font-medium text-slate-800">
                  Approved Trip Start
                </label>
                <input
                  id="trip-start-input"
                  type="date"
                  required
                  value={tripStart}
                  onChange={(e) => setTripStart(e.target.value)}
                  className="font-mono-tabular mt-1.5 w-full rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="trip-end-input" className="block text-sm font-medium text-slate-800">
                  Approved Trip End
                </label>
                <input
                  id="trip-end-input"
                  type="date"
                  required
                  value={tripEnd}
                  onChange={(e) => setTripEnd(e.target.value)}
                  className="font-mono-tabular mt-1.5 w-full rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900"
                />
                {hasInvertedTripDates ? (
                  <p role="alert" className="mt-1 text-xs font-medium text-rose-700">
                    Trip end date cannot be earlier than trip start date.
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="merchant-input" className="block text-sm font-medium text-slate-800">
                  Merchant / Vendor Name
                </label>
                <input
                  id="merchant-input"
                  type="text"
                  required
                  value={merchant}
                  onChange={(e) => setMerchant(e.target.value)}
                  placeholder="e.g. Motel One Berlin Mitte GmbH"
                  className="mt-1.5 w-full rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500"
                />
              </div>

              <div>
                <label htmlFor="receipt-date-input" className="block text-sm font-medium text-slate-800">
                  Receipt Date
                </label>
                <input
                  id="receipt-date-input"
                  type="date"
                  required
                  value={receiptDate}
                  onChange={(e) => setReceiptDate(e.target.value)}
                  className="font-mono-tabular mt-1.5 w-full rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="currency-select" className="block text-sm font-medium text-slate-800">
                  Primary Receipt Currency
                </label>
                <select
                  id="currency-select"
                  value={originalCurrency}
                  onChange={(e) => setOriginalCurrency(e.target.value as Currency)}
                  className="mt-1.5 w-full rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="EUR">EUR (1.0000)</option>
                  <option value="RON">RON ({state.policy.fxToEur.RON})</option>
                  <option value="MDL">MDL ({state.policy.fxToEur.MDL})</option>
                  <option value="USD">USD ({state.policy.fxToEur.USD})</option>
                </select>
              </div>

              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-sm text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vatNumberPresent}
                    onChange={(e) => setVatNumberPresent(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-700"
                  />
                  VAT / Fiscal ID verified on receipt
                </label>
              </div>
            </div>

            <div className="space-y-3 border-t border-slate-200 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">Line Items</h3>
                <button
                  type="button"
                  onClick={() =>
                    setLineItems((prev) => [
                      ...prev,
                      createEmptyLineItem(originalCurrency, receiptDate),
                    ])
                  }
                  className="btn-nowrap inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Add Line Item
                </button>
              </div>

              <div className="space-y-2.5">
                {lineItems.map((item, idx) => (
                  <div
                    key={item.id}
                    className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-12"
                  >
                    <div className="sm:col-span-4">
                      <label htmlFor={`li-desc-${item.id}`} className="block text-xs font-medium text-slate-700">
                        Description #{idx + 1}
                      </label>
                      <input
                        id={`li-desc-${item.id}`}
                        type="text"
                        value={item.description}
                        onChange={(e) => {
                          const val = e.target.value;
                          setLineItems((prev) =>
                            prev.map((row) =>
                              row.id === item.id ? { ...row, description: val } : row
                            )
                          );
                        }}
                        placeholder="Hotel room, taxi, dinner..."
                        className="mt-1 w-full rounded-md border border-slate-500 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label htmlFor={`li-cat-${item.id}`} className="block text-xs font-medium text-slate-700">Category</label>
                      <select
                        id={`li-cat-${item.id}`}
                        value={item.category}
                        onChange={(e) => {
                          const val = e.target.value as ExpenseCategory;
                          setLineItems((prev) =>
                            prev.map((row) =>
                              row.id === item.id ? { ...row, category: val } : row
                            )
                          );
                        }}
                        className="mt-1 w-full rounded-md border border-slate-500 bg-white px-2 py-1.5 text-xs text-slate-900"
                      >
                        <option value="lodging">Lodging</option>
                        <option value="transport">Transport</option>
                        <option value="meals">Meals</option>
                        <option value="conference">Conference</option>
                        <option value="supplies">Supplies</option>
                        <option value="other">Other</option>
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label htmlFor={`li-amt-${item.id}`} className="block text-xs font-medium text-slate-700">Amount</label>
                      <input
                        id={`li-amt-${item.id}`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.amount || ""}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setLineItems((prev) =>
                            prev.map((row) =>
                              row.id === item.id
                                ? { ...row, amount: Number.isFinite(val) ? val : 0 }
                                : row
                            )
                          );
                        }}
                        className="font-mono-tabular mt-1 w-full rounded-md border border-slate-500 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                      />
                    </div>

                    <div className="sm:col-span-1">
                      <label htmlFor={`li-cur-${item.id}`} className="block text-xs font-medium text-slate-700">Curr.</label>
                      <select
                        id={`li-cur-${item.id}`}
                        value={item.currency}
                        onChange={(e) => {
                          const val = e.target.value as Currency;
                          setLineItems((prev) =>
                            prev.map((row) =>
                              row.id === item.id ? { ...row, currency: val } : row
                            )
                          );
                        }}
                        className="mt-1 w-full rounded-md border border-slate-500 bg-white px-1.5 py-1.5 text-xs text-slate-900"
                      >
                        <option value="EUR">EUR</option>
                        <option value="RON">RON</option>
                        <option value="MDL">MDL</option>
                        <option value="USD">USD</option>
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label htmlFor={`li-date-${item.id}`} className="block text-xs font-medium text-slate-700">Item Date</label>
                      <input
                        id={`li-date-${item.id}`}
                        type="date"
                        value={item.date ?? receiptDate}
                        onChange={(e) => {
                          const val = e.target.value;
                          setLineItems((prev) =>
                            prev.map((row) => (row.id === item.id ? { ...row, date: val } : row))
                          );
                        }}
                        className="font-mono-tabular mt-1 w-full rounded-md border border-slate-500 bg-white px-2 py-1.5 text-xs text-slate-900"
                      />
                    </div>

                    <div className="flex items-end justify-end sm:col-span-1">
                      <button
                        type="button"
                        disabled={lineItems.length <= 1}
                        aria-label={`Remove line item ${idx + 1}`}
                        onClick={() =>
                          setLineItems((prev) => prev.filter((row) => row.id !== item.id))
                        }
                        className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="notes-input" className="block text-sm font-medium text-slate-800">
                Employee Notes (max 1,000 chars)
              </label>
              <textarea
                id="notes-input"
                rows={2}
                maxLength={1000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional context for Finance Controller..."
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500"
              />
            </div>

            {formError ? (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
              >
                {formError}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4">
              <button
                type="button"
                disabled={isSyncing || isParsing}
                onClick={handleResetForm}
                className="btn-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                Clear Form
              </button>
              <button
                type="submit"
                disabled={isSyncing || isParsing || hasInvertedTripDates}
                className="btn-nowrap inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-teal-800 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                Submit Expense Claim
              </button>
            </div>
          </section>
        </form>

        <aside className="space-y-5 lg:col-span-5">
          <section className="ui-card rounded-xl p-5">
            <h2 className="text-base font-semibold text-slate-900">Live Deterministic Policy Audit</h2>
            <p className="mt-1 text-xs text-slate-600">
              {destinationCountry} per-diem allowance: {perDiemInfo.tripDays} days x{" "}
              {perDiemInfo.dailyRateEur.toFixed(2)} EUR ={" "}
              <span className="font-mono-tabular font-semibold text-slate-900">
                {perDiemInfo.perDiemCapEur.toFixed(2)} EUR
              </span>
            </p>

            {!livePreview ? (
              <div className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-4 text-sm text-slate-600">
                Enter a merchant and at least one line item (or pick a sample preset above) to
                inspect FX conversion, SHA-256 duplicate screening, and partial subset eligibility.
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <VerdictBadge verdict={livePreview.verdict} />
                  <span className="font-mono-tabular text-xs text-slate-500">
                    SHA-256: {livePreview.receiptHash.slice(0, 14)}...
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-center">
                  <div>
                    <div className="text-[11px] font-medium text-slate-600">Total EUR</div>
                    <div className="font-mono-tabular mt-0.5 text-sm font-semibold text-slate-900">
                      {livePreview.totalEur.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-emerald-800">Compliant</div>
                    <div className="font-mono-tabular mt-0.5 text-sm font-semibold text-emerald-800">
                      {livePreview.compliantEur.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-rose-700">Deducted</div>
                    <div className="font-mono-tabular mt-0.5 text-sm font-semibold text-rose-700">
                      {livePreview.deductedEur.toFixed(2)}
                    </div>
                  </div>
                </div>

                {livePreview.flags.length > 0 ? (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                      Policy Findings
                    </h3>
                    {livePreview.flags.map((flag, i) => (
                      <div
                        key={`${flag.code}_${i}`}
                        className={`rounded-lg border px-3 py-2 text-xs ${
                          flag.severity === "blocker"
                            ? "border-rose-200 bg-rose-50 text-rose-900"
                            : flag.severity === "warning"
                              ? "border-amber-200 bg-amber-50 text-amber-900"
                              : "border-slate-200 bg-slate-50 text-slate-800"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                          <span>{formatFlagLabel(flag.code)}</span>
                        </div>
                        <p className="mt-1 leading-relaxed">{flag.message}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-900">
                    All line items comply with trip dates, per-diem caps, and auto-approve limits.
                  </div>
                )}

                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-700">
                    Itemized FX & Eligibility Preview
                  </h3>
                  <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                    {livePreview.lineItems.map((item) => (
                      <li key={item.id} className="p-2.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-medium text-slate-900">{item.description}</span>
                          <span className="font-mono-tabular shrink-0 font-semibold text-slate-900">
                            {item.amountEur.toFixed(2)} EUR
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-slate-600">
                          <span className="font-mono-tabular">
                            {item.date} | {item.amount.toFixed(2)} {item.currency} x{" "}
                            {item.fxRateToEur.toFixed(3)}
                          </span>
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
                        </div>
                        {item.exclusionReason ? (
                          <p className="mt-1 text-[11px] text-rose-700">{item.exclusionReason}</p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </section>

          {createdClaim ? (
            <section className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-sm text-teal-950">
              <div className="font-semibold">Claim {createdClaim.id} Recorded</div>
              <p className="mt-1 text-xs leading-relaxed text-teal-900">
                Compliant subset: {createdClaim.compliantEur.toFixed(2)} EUR. Excluded:{" "}
                {createdClaim.deductedEur.toFixed(2)} EUR.
              </p>
              <Link
                href={`/approvals?highlight=${encodeURIComponent(createdClaim.id)}`}
                className="btn-nowrap mt-3 inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
              >
                Open in Finance Approvals
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Link>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
