"use client";

import React, { useState } from "react";
import { Save, UserPlus } from "lucide-react";
import { useExpenseStore } from "@/lib/storage/store";
import { PolicyConfig, TripCountry } from "@/lib/storage/types";

export default function PoliciesPage() {
  const { state, isHydrated, updatePolicy, addEmployee, isSyncing } = useExpenseStore();
  const policyKey = `${isHydrated ? "ready" : "ssr"}:${JSON.stringify(state.policy)}`;

  return (
    <PoliciesPageContent
      key={policyKey}
      state={state}
      updatePolicy={updatePolicy}
      addEmployee={addEmployee}
      isSyncing={isSyncing}
    />
  );
}

function PoliciesPageContent({
  state,
  updatePolicy,
  addEmployee,
  isSyncing,
}: {
  state: ReturnType<typeof useExpenseStore>["state"];
  updatePolicy: ReturnType<typeof useExpenseStore>["updatePolicy"];
  addEmployee: ReturnType<typeof useExpenseStore>["addEmployee"];
  isSyncing: boolean;
}) {
  const [autoApproveCapEur, setAutoApproveCapEur] = useState(
    String(state.policy.autoApproveCapEur)
  );
  const [vatThresholdEur, setVatThresholdEur] = useState(
    String(state.policy.vatRequiredThresholdEur)
  );
  const [flagWeekend, setFlagWeekend] = useState(state.policy.flagWeekendChargesOutsideTrip);
  const [fxRates, setFxRates] = useState({
    EUR: String(state.policy.fxToEur.EUR),
    MDL: String(state.policy.fxToEur.MDL),
    RON: String(state.policy.fxToEur.RON),
    USD: String(state.policy.fxToEur.USD),
  });
  const [perDiem, setPerDiem] = useState({
    Moldova: String(state.policy.perDiemRatesEur.Moldova),
    Romania: String(state.policy.perDiemRatesEur.Romania),
    "EU Standard": String(state.policy.perDiemRatesEur["EU Standard"]),
    US: String(state.policy.perDiemRatesEur.US),
  });
  const [keywordsText, setKeywordsText] = useState(state.policy.prohibitedKeywords.join(", "));

  const [empName, setEmpName] = useState("");
  const [empEmail, setEmpEmail] = useState("");
  const [empDept, setEmpDept] = useState("Platform Engineering");
  const [empCostCenter, setEmpCostCenter] = useState("CC-220");
  const [empCountry, setEmpCountry] = useState<TripCountry>("EU Standard");

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    const keywords = keywordsText
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean);

    const nextPolicy: PolicyConfig = {
      autoApproveCapEur: Math.max(1, Number(autoApproveCapEur) || 150),
      vatRequiredThresholdEur: Math.max(0, Number(vatThresholdEur) || 50),
      flagWeekendChargesOutsideTrip: flagWeekend,
      fxToEur: {
        EUR: Math.max(0.0001, Number(fxRates.EUR) || 1),
        MDL: Math.max(0.0001, Number(fxRates.MDL) || 0.051),
        RON: Math.max(0.0001, Number(fxRates.RON) || 0.201),
        USD: Math.max(0.0001, Number(fxRates.USD) || 0.92),
      },
      perDiemRatesEur: {
        Moldova: Math.max(1, Number(perDiem.Moldova) || 35),
        Romania: Math.max(1, Number(perDiem.Romania) || 50),
        "EU Standard": Math.max(1, Number(perDiem["EU Standard"]) || 75),
        US: Math.max(1, Number(perDiem.US) || 95),
      },
      prohibitedKeywords: keywords.length > 0 ? keywords : ["alcohol", "minibar"],
    };

    await updatePolicy(nextPolicy);
  };

  const handleAddEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empName.trim() || !empEmail.trim()) return;
    await addEmployee({
      fullName: empName.trim(),
      email: empEmail.trim(),
      department: empDept.trim() || "Operations",
      costCenter: empCostCenter.trim() || "CC-100",
      defaultCountry: empCountry,
    });
    setEmpName("");
    setEmpEmail("");
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
          Per-Diem Caps, FX Reference Table & Employee Ledger
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Configure deterministic reimbursement thresholds, country meal caps, EUR conversion rates,
          prohibited keywords, and employee cost centers.
        </p>
      </div>

      <form onSubmit={handleSavePolicy} className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="ui-card space-y-4 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Reimbursement Thresholds & Prohibited Keywords
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="auto-cap-input" className="block text-sm font-medium text-slate-800">
                Auto-Approve Ceiling (EUR)
              </label>
              <input
                id="auto-cap-input"
                type="number"
                step="0.01"
                min="1"
                value={autoApproveCapEur}
                onChange={(e) => setAutoApproveCapEur(e.target.value)}
                className="font-mono-tabular mt-1.5 w-full rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="vat-threshold-input" className="block text-sm font-medium text-slate-800">
                VAT Reference Required Above (EUR)
              </label>
              <input
                id="vat-threshold-input"
                type="number"
                step="0.01"
                min="0"
                value={vatThresholdEur}
                onChange={(e) => setVatThresholdEur(e.target.value)}
                className="font-mono-tabular mt-1.5 w-full rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={flagWeekend}
              onChange={(e) => setFlagWeekend(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-700"
            />
            Exclude weekend charges outside approved trip dates
          </label>

          <div>
            <label htmlFor="prohibited-kw-input" className="block text-sm font-medium text-slate-800">
              Prohibited Line-Item Keywords (comma-separated)
            </label>
            <textarea
              id="prohibited-kw-input"
              rows={3}
              value={keywordsText}
              onChange={(e) => setKeywordsText(e.target.value)}
              className="font-mono-tabular mt-1.5 w-full rounded-lg border border-slate-500 bg-white px-3 py-2 text-xs text-slate-900"
            />
          </div>
        </section>

        <section className="ui-card space-y-5 rounded-xl p-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Country Per-Diem Meal Caps (EUR / Day)
            </h2>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(["Moldova", "Romania", "EU Standard", "US"] as const).map((country) => {
                const inputId = `per-diem-${country.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
                return (
                  <div key={country}>
                    <label htmlFor={inputId} className="block text-xs font-medium text-slate-700">
                      {country}
                    </label>
                    <input
                      id={inputId}
                      type="number"
                      step="0.5"
                      min="1"
                      value={perDiem[country]}
                      onChange={(e) =>
                        setPerDiem((prev) => ({ ...prev, [country]: e.target.value }))
                      }
                      className="font-mono-tabular mt-1 w-full rounded-lg border border-slate-500 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4">
            <h2 className="text-base font-semibold text-slate-900">
              FX Reference Rates (1 Unit to EUR)
            </h2>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(["EUR", "MDL", "RON", "USD"] as const).map((curr) => {
                const fxId = `fx-rate-${curr.toLowerCase()}`;
                return (
                  <div key={curr}>
                    <label htmlFor={fxId} className="block text-xs font-medium text-slate-700">
                      {curr} to EUR
                    </label>
                    <input
                      id={fxId}
                      type="number"
                      step="0.0001"
                      min="0.0001"
                      disabled={curr === "EUR"}
                      value={fxRates[curr]}
                      onChange={(e) =>
                        setFxRates((prev) => ({ ...prev, [curr]: e.target.value }))
                      }
                      className="font-mono-tabular mt-1 w-full rounded-lg border border-slate-500 bg-white px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end border-t border-slate-200 pt-4">
            <button
              type="submit"
              disabled={isSyncing}
              className="btn-nowrap inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-teal-800 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
            >
              <Save className="h-4 w-4" strokeWidth={1.75} />
              Save Policy Configuration
            </button>
          </div>
        </section>
      </form>

      <section className="ui-card overflow-hidden rounded-xl">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">Corporate Employee Ledger</h2>
        </div>

        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Corporate employee ledger table">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Cost Center</th>
                <th className="px-4 py-3">Default Travel Zone</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.employees.map((emp) => (
                <tr key={emp.id} className="hover:bg-slate-50/80">
                  <td className="px-4 py-3 font-medium text-slate-900">{emp.fullName}</td>
                  <td className="font-mono-tabular px-4 py-3 text-xs text-slate-600">{emp.email}</td>
                  <td className="px-4 py-3 text-slate-700">{emp.department}</td>
                  <td className="font-mono-tabular px-4 py-3 text-xs text-slate-700">
                    {emp.costCenter}
                  </td>
                  <td className="px-4 py-3 text-slate-700">{emp.defaultCountry}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <form
          onSubmit={handleAddEmployee}
          className="grid grid-cols-1 gap-3 border-t border-slate-200 bg-slate-50/60 p-5 sm:grid-cols-6"
        >
          <input
            type="text"
            required
            value={empName}
            onChange={(e) => setEmpName(e.target.value)}
            placeholder="Full name"
            aria-label="Employee full name"
            className="rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500"
          />
          <input
            type="email"
            required
            value={empEmail}
            onChange={(e) => setEmpEmail(e.target.value)}
            placeholder="Work email"
            aria-label="Employee work email"
            className="rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500"
          />
          <input
            type="text"
            value={empDept}
            onChange={(e) => setEmpDept(e.target.value)}
            placeholder="Department"
            aria-label="Employee department"
            className="rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500"
          />
          <input
            type="text"
            value={empCostCenter}
            onChange={(e) => setEmpCostCenter(e.target.value)}
            placeholder="Cost center"
            aria-label="Employee cost center"
            className="font-mono-tabular rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500"
          />
          <select
            value={empCountry}
            onChange={(e) => setEmpCountry(e.target.value as TripCountry)}
            aria-label="Default travel zone"
            className="rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="Moldova">Moldova</option>
            <option value="Romania">Romania</option>
            <option value="EU Standard">EU Standard</option>
            <option value="US">US</option>
          </select>
          <button
            type="submit"
            disabled={isSyncing}
            className="btn-nowrap inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-slate-800 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
          >
            <UserPlus className="h-4 w-4" strokeWidth={1.75} />
            Add Employee
          </button>
        </form>
      </section>
    </div>
  );
}
