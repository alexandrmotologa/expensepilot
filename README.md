<p align="center">
  <img src="docs/images/logo.png?raw=true" alt="ExpensePilot Logo" width="130" style="border-radius: 24px;" />
</p>

<h1 align="center">ExpensePilot</h1>

<p align="center">
  <strong>Employee travel, per-diem allowance, and corporate receipt compliance autopilot.</strong>
</p>

<p align="center">
  <a href="https://expensepilot-one.vercel.app"><img src="https://img.shields.io/badge/demo-live-0f766e?style=flat-square" alt="Live Demo" /></a>
  <img src="https://img.shields.io/badge/Next.js-16-0f172a?style=flat-square" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178c6?style=flat-square" alt="TypeScript 5.8" />
  <img src="https://img.shields.io/badge/PostgreSQL-Supabase_RLS-3ecf8e?style=flat-square" alt="Supabase RLS" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT License" /></a>
</p>

<p align="center">
  <a href="https://expensepilot-one.vercel.app">Live App</a> &bull;
  <a href="docs/ARCHITECTURE.md">Architecture</a> &bull;
  <a href="docs/API.md">API Reference</a> &bull;
  <a href="docs/supabase_schema.sql">SQL Schema</a> &bull;
  <a href="MASTER_PLAN.md">Master Plan</a>
</p>

---

## Live Workflow Demo

<p align="center">
  <img src="docs/images/expensepilot_demo.gif" alt="ExpensePilot end-to-end receipt parsing, policy violation detection, and compliant subset approval demo" width="880" />
</p>

## Overview

Finance teams spend hours manually auditing employee travel claims across currencies (`EUR`, `MDL`, `RON`, `USD`), verifying country per-diem limits, and checking receipt line items for prohibited expenses or duplicate submissions. ExpensePilot extracts structured data from `PDF`, `DOCX`, and `TXT` receipts, applies deterministic policy and FX rules, separates compliant reimbursable subsets from disallowed charges, and exports printable A4 expense vouchers and accounting payroll CSV batches.

### Ecosystem Positioning (0% Overlap)

| Repository | Scope | Role in Ecosystem |
| :--- | :--- | :--- |
| [`reconcileai`](https://github.com/alexandrmotologa/reconcileai) | External Vendor AP | Matches supplier invoices against Purchase Orders and Goods Receipts (`3-way AP matching`). |
| [`hr-autopilot`](https://github.com/alexandrmotologa/hr-autopilot) | HR Operations | Manages CV onboarding, leave overlap analysis, and employee offboarding liquidation. |
| **`expensepilot`** | **Employee T&E Compliance** | **Parses employee receipts (`PDF`/`DOCX`/`TXT`), normalizes `EUR`/`MDL`/`RON`/`USD`, enforces country per-diem caps, detects SHA-256 duplicates, and settles compliant subsets.** |

## Core Capabilities

- **Receipt Ingestion (`PDF`, `DOCX`, `TXT`, `MD`)**: Validates binary magic bytes (`%PDF-` and ZIP/PK container headers), extracts text via `unpdf` and `mammoth`, parses line items via OpenAI, Anthropic, or Gemini with strict Zod validation, and automatically switches to a deterministic parser when no API key is present or rate limits trigger.
- **Multi-Currency FX Normalization**: Converts line items in `EUR`, `MDL`, `RON`, and `USD` into `EUR` using configurable reference rates and `round2` precision while preserving original currencies for audit traceability.
- **Country Per-Diem Cap Engine**: Computes inclusive trip duration in UTC calendar days and caps eligible meal charges against configured daily limits (`Moldova`, `Romania`, `EU Standard`, `US`).
- **SHA-256 Duplicate Detection**: Normalizes merchant legal suffixes (`SRL`, `SA`, `GmbH`, `LLC`, `Inc`) and diacritics into a synchronous TypeScript SHA-256 fingerprint (`merchantNorm|receiptDate|total|currency`) to block repeat claims.
- **Automatic Partial Subset Deduction**: When a single receipt mixes valid lodging or transit with prohibited items (alcohol, minibar, spa, seat upgrades), weekend charges outside the approved trip window, or meals over per-diem, ExpensePilot calculates the exact reimbursable subset (`compliantEur`) and excluded balance (`deductedEur`).
- **Human-in-the-Loop Triage & ERP Exports**: Three-tier triage verdicts (`Auto-Approved`, `Needs Finance Review`, `Policy Violation`), one-click **Approve Compliant Subset**, printable A4 expense vouchers (`.md` / `.txt` / Print), RFC-4180 payroll CSV export with formula-injection neutralization, and SSRF-safe Slack/Telegram webhook dispatch.

## Interface Tour

<table>
  <tr>
    <td width="50%">
      <strong>Finance Command Center</strong><br />
      <img src="docs/images/command_center.png" alt="ExpensePilot Command Center with pending metrics, recent claims ledger, and responsibility matrix" />
    </td>
    <td width="50%">
      <strong>Receipt Intake & Live Policy Audit</strong><br />
      <img src="docs/images/submit_policy_audit.png" alt="ExpensePilot receipt upload form and live deterministic policy breakdown showing compliant vs excluded amounts" />
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>Finance Approvals & Partial Deduction</strong><br />
      <img src="docs/images/approvals_partial_deduct.png" alt="ExpensePilot approval triage queue with one-click Approve Compliant Subset and A4 Voucher controls" />
    </td>
    <td width="50%">
      <strong>Per-Diem Caps, FX Rates & Ledger</strong><br />
      <img src="docs/images/policies_fx.png" alt="ExpensePilot policy thresholds, country per-diem limits, EUR conversion rates, and employee ledger" />
    </td>
  </tr>
</table>

<p align="center">
  <strong>Mobile Responsive Layout (390px)</strong><br />
  <img src="docs/images/mobile_responsive.png" alt="ExpensePilot responsive mobile view at 390px width" width="320" />
</p>

## Architecture & Security

- **Server-Side Persistence (`Supabase Postgres`)**: Workspaces, employees, claims, audit logs, outbox events, and rate-limit buckets store in isolated `public.expensepilot_*` tables protected by Row Level Security and the `x-expensepilot-server-secret` header, with automatic browser `localStorage` fallback when unconfigured.
- **Input & Abuse Controls**: `4 MB` upload cap with binary header inspection, `20,000`-character receipt text limit, `1,000`-character note ceiling, sliding-window AI rate limiting (`5 / 2 min` and `25 / day` per IP, `120 / day` global), and strict public-URL SSRF filtering on webhook dispatches (blocking loopback, private IPv4/IPv6 ranges, integer IP literals, metadata endpoints, and HTTP redirects).

## Local Development & Verification

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. Deterministic receipt parsing, multi-currency FX math, partial subset calculation, A4 voucher printing, and payroll CSV export run out of the box with zero external API keys required.

```bash
npm test       # Vitest domain, fallback, duplicate SHA-256, FX, magic-byte & SSRF suites
npm run typecheck
npm run lint
npm run build
```
