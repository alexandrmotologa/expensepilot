# ExpensePilot

Employee travel, per-diem allowance, and corporate receipt compliance autopilot. Built with Next.js 16, React 19, TypeScript, Zod, and Supabase Postgres.

[Architecture](docs/ARCHITECTURE.md) | [API Reference](docs/API.md) | [Database Schema](docs/supabase_schema.sql) | [Master Plan](MASTER_PLAN.md) | [MIT License](LICENSE)

## Overview

Finance teams spend hours manually auditing employee travel claims across currencies (`EUR`, `MDL`, `RON`, `USD`), verifying country per-diem limits, and checking line items for prohibited expenses or duplicate submissions. ExpensePilot automates receipt extraction from PDF, DOCX, and TXT files, applies deterministic policy rules, separates compliant reimbursable subsets from disallowed items, and exports A4 expense vouchers and accounting payroll CSV files.

### Portfolio Positioning (0% Overlap)

ExpensePilot covers internal employee Travel and Expense (T&E) policy compliance:

- `reconcileai`: External vendor 3-way Accounts Payable matching (Invoices, Purchase Orders, Goods Receipts).
- `hr-autopilot`: HR onboarding, leave overlap detection, and offboarding liquidation.
- `expensepilot`: Internal employee receipt parsing, multi-currency FX conversion, country per-diem math, duplicate receipt SHA-256 detection, and partial subset settlement.

## Core Capabilities

- **Receipt Ingestion (PDF, DOCX, TXT)**: Extracts merchant, receipt date, currency, line items, and trip dates using `unpdf` and `mammoth`, paired with OpenAI, Anthropic, or Gemini structured JSON parsing and a deterministic fallback parser.
- **Multi-Currency FX Normalization**: Converts line items from `EUR`, `MDL`, `RON`, and `USD` into `EUR` using configurable reference rates with exact line-by-line audit math.
- **Per-Diem Allowance Engine**: Computes trip duration in UTC calendar days and caps eligible meal claims against country-specific daily allowances (`Moldova`, `Romania`, `EU Standard`, `US`).
- **SHA-256 Duplicate Detection**: Normalizes merchant names, dates, amounts, and currencies into a deterministic SHA-256 fingerprint to catch duplicate claims across submissions.
- **Automatic Partial Deduction**: When a receipt mixes valid business charges with prohibited items (alcohol, minibar, upgrades), weekend out-of-window taxis, or excess meals, ExpensePilot computes the exact compliant subset so Finance can settle valid portions in one click.
- **Human-in-the-Loop Triage & Exports**: Three-tier verdicts (`Auto-Approved`, `Needs Finance Review`, `Policy Violation`), printable A4 vouchers, RFC-4180 payroll CSV export, and SSRF-protected webhook notifications.

## Architecture & Security

- **Server-Side Persistence**: Isolated `expensepilot_*` tables in Supabase Postgres protected by a server secret header and Row Level Security, with per-session isolation and `localStorage` fallback when unconfigured.
- **Input & Abuse Controls**: `4 MB` file upload limit, `20,000`-character receipt text cap, `1,000`-character manual note limit, sliding-window rate limiting (`5` requests per `2` minutes, `25` per day per IP, `120` per day global), and strict public-URL SSRF checks for outbox webhooks.

## Local Development

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. All core features, deterministic receipt parsing, FX conversion, partial subset calculation, A4 voucher printing, and CSV export work locally without external API keys.

### Verification

```bash
npm test
npm run typecheck
npm run lint
npm run build
```
