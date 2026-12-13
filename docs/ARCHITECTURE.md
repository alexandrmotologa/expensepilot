# ExpensePilot Architecture

## System Overview

ExpensePilot separates ingestion, deterministic policy evaluation, persistence, and finance settlement into clear boundaries:

```text
Employee Receipt (PDF / DOCX / TXT / Text)
  |
  v
Receipt Extraction Layer (/api/ai/parse-receipt-file, /api/ai/parse-expense)
  - unpdf / mammoth / UTF-8 reader (4 MB max, 20,000 chars max)
  - LLM structured JSON extraction (OpenAI / Anthropic / Gemini)
  - Deterministic parser fallback when no key or rate limit is hit
  |
  v
Deterministic Policy Engine (src/lib/domain/)
  - fx.ts: EUR / MDL / RON / USD normalization with round2 precision
  - duplicates.ts: merchant normalization + SHA-256 receipt fingerprint
  - policy-engine.ts: per-diem caps, trip-window bounds, weekend & prohibited-item checks,
    partial compliant subset calculation, three-tier verdict assignment
  |
  v
Workspace Persistence (src/lib/storage/)
  - Supabase Postgres via REST + RLS secret header (x-expensepilot-server-secret)
  - Per-session workspace isolation + localStorage fallback
  |
  v
Finance Gate & Accounting Output
  - /approvals: Approve Full, Approve Compliant Subset, Reject with Citation
  - voucher.ts: Printable A4 Expense Voucher (.md / .txt / Print)
  - csv.ts: RFC-4180 Payroll CSV export with formula-injection neutralization
  - /api/webhooks/dispatch: SSRF-safe Slack / Telegram / Webhook outbox
```

## Policy Evaluation Pipeline

1. **Line-Item Normalization**: Each line item converts from its source currency (`EUR`, `MDL`, `RON`, `USD`) into `EUR` using the workspace FX rate table.
2. **Prohibited Keyword Scan**: Descriptions are tokenized and matched using word boundaries against the configurable prohibited keyword list (for example `alcohol`, `minibar`, `beer`, `wine`, `spa`, `seat upgrade`).
3. **Date Window & Weekend Guard**: Receipt and line-item dates are checked against `tripStart..tripEnd` in UTC calendar days. Weekend charges outside the approved trip window are flagged and excluded from the compliant subset.
4. **Country Per-Diem Cap**: Inclusive trip duration (`diffDays(tripStart, tripEnd) + 1`) multiplies by the country daily rate (`Moldova`, `Romania`, `EU Standard`, `US`). Eligible meal claims above this cap are capped at `PerDiemCapEur`, with the excess reflected in `deductedEur`.
5. **SHA-256 Duplicate Fingerprint**: `sha256(merchantNorm | receiptDate | originalTotal.toFixed(2) | originalCurrency)` is compared against existing non-rejected claims in the workspace.
6. **Three-Tier Verdict**:
   - `POLICY_VIOLATION`: Duplicate receipt, prohibited line item, or zero compliant amount.
   - `NEEDS_FINANCE_REVIEW`: Outside trip window, over per-diem cap, missing VAT receipt above threshold, or total exceeding `autoApproveCapEur`.
   - `AUTO_APPROVED`: Fully compliant and within `autoApproveCapEur`.

## Persistence & Isolation

- When `SUPABASE_URL`, `SUPABASE_API_KEY`, and `EXPENSEPILOT_SERVER_DB_SECRET` are configured, `/api/workspace` persists claims, employees, policy configs, audit events, and outbox dispatches in isolated `public.expensepilot_*` tables.
- Row Level Security policies verify `expensepilot_internal.verify_server_secret()` via `x-expensepilot-server-secret`.
- When Supabase variables are absent, the client operates seamlessly against browser `localStorage`.
