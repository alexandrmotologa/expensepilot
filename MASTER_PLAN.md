# `expensepilot`: Architecture, Engineering & Vercel Deployment Master Plan

> **Employee Travel, Per-Diem & Corporate Receipt Policy Compliance Autopilot**  
> **Target Positioning:** FinTech AI Engineer, Enterprise Workflow Automation Engineer, Applied AI Full-Stack Developer  
> **Ecosystem Synergy:** Handles internal **employee expense reports, per-diem allowances & receipt audits** (`0%` overlap with `reconcileai` vendor 3-way AP invoice matching or `hr-autopilot` leave/payroll liquidation)

---

## 1. Executive Summary & Strategic Positioning

### 1.1 Real-World Business Problem
Finance and operations teams waste hours every month auditing employee travel and corporate card expense claims:
1. **Multi-Currency & Per-Diem Errors**: Employees submit receipts in `MDL`, `EUR`, `RON`, or `USD` alongside multi-day business trips, miscalculating country-specific daily per-diem allowances.
2. **Policy Violations Hidden in Line Items**: Non-reimbursable items (alcohol, personal upgrades, weekend charges outside travel dates, missing VAT receipts, or duplicate claims across months) slip through manual spot checks.
3. **Slow Reimbursements & Accounting Friction**: Valid low-risk claims under policy caps wait weeks behind manual reviews because finance has no automated triage separating clean expenses from policy anomalies.

### 1.2 Ecosystem Positioning (`0% Overlap`)
Clear functional boundaries with companion repositories:
- **[`reconcileai`](https://github.com/alexandrmotologa/reconcileai)** (Go + React 19): Enterprise Accounts Payable engine matching external vendor Invoices against Purchase Orders and Goods Receipts (3-way AP matching). Does not handle employee T&E receipts, per-diem caps, or partial employee reimbursement.
- **[`hr-autopilot`](https://github.com/alexandrmotologa/hr-autopilot)** (Next.js + TypeScript): Employee onboarding, leave overlap detection, and offboarding exit liquidation. Does not parse travel receipts, convert multi-currency line items, or audit expense policies.
- **[`claimguard`](https://github.com/alexandrmotologa/claimguard)** (Go + React 19): Wire-speed semantic claim verification and anti-hallucination LLM streaming reverse proxy. Unrelated to corporate expense accounting.
- **[`formpilot`](https://github.com/alexandrmotologa/formpilot)** / **[`skupilot`](https://github.com/alexandrmotologa/skupilot)** / **[`auditforge`](https://github.com/alexandrmotologa/auditforge)**: Sales CRM reverse-ETL, e-commerce catalog enrichment, and cryptographic Merkle audit logs respectively.
- **`expensepilot`** *(This Project)*: Employee **T&E (Travel & Expense) Policy Engine** combining real receipt PDF/DOCX/TXT parsing, deterministic multi-currency FX conversion (`EUR`/`MDL`/`USD`/`RON`), Moldova/Romania/EU/US per-diem allowance calculators, SHA-256 duplicate receipt hash detection, weekend/prohibited-item policy flags, automatic partial subset calculation, human finance sign-off gates, printable A4 vouchers, and payroll accounting CSV export.

### 1.3 Portfolio, GitHub & LinkedIn Positioning
- **GitHub Metadata Coupling (12 Topics across 4 dimensions)**:
  - *Primary Domain*: `fintech`, `expense-automation`, `policy-compliance`
  - *Protocols / Formats*: `csv-export`, `pdf-parsing`, `json-schema`
  - *Engineering Patterns*: `deterministic-rules`, `human-in-the-loop`, `duplicate-detection`
  - *Stack / Category*: `nextjs`, `typescript`, `supabase`
- **90-Second Demo Hook**: Upload a real multi-line travel receipt PDF, watch `expensepilot` convert currencies, flag a weekend taxi + prohibited bar item, verify Moldova/EU per-diem caps, auto-approve compliant claims, hold flagged claims for Finance sign-off, settle the compliant subset in one click, and export clean payroll CSV entries.

---

## 2. System Architecture

```
+-----------------------------------------------------------------------+
|                    Employee Expense Submission Layer                   |
|   Receipt Upload (PDF/DOCX/TXT) + Natural-Language Trip Summary       |
+-----------------------------------------------------------------------+
                                   |
                                   v
+-----------------------------------------------------------------------+
|               Receipt Extraction & Policy Audit Engine                |
|                                                                       |
|  +-----------------------------+     +-----------------------------+  |
|  | Receipt & Trip Parser       |---->| Deterministic Policy Engine |  |
|  | - unpdf / mammoth / LLM     |     | - FX Table (EUR/MDL/USD/RON)|  |
|  | - Extracts merchant, date,  |     | - Per-Diem Calculator (MD/EU)|  |
|  |   currency, line items, tax |     | - Duplicate SHA-256 Check   |  |
|  +-----------------------------+     | - Prohibited Item & Weekend |  |
|                                      +-----------------------------+  |
|                                                    |                  |
|                                                    v                  |
|  +-----------------------------------------------------------------+  |
|  |             Three-Tier Triage Verdict & Ledger                  |  |
|  |  - AUTO_APPROVED (Compliant & <= Auto-Approve Cap)              |  |
|  |  - NEEDS_FINANCE_REVIEW (Over Per-Diem / Weekend / High Amount) |  |
|  |  - POLICY_VIOLATION (Duplicate Receipt / Prohibited Line Item)  |  |
|  +-----------------------------------------------------------------+  |
+-------------------------------------|---------------------------------+
                                      |
             +------------------------+------------------------+
             v                                                 v
+-------------------------------+         +-----------------------------+
|  Supabase Postgres + Outbox   |         |  Finance Gate & ERP Export  |
|  - Expense Claims & FX Rates  |         |  - Approve / Partial Deduct |
|  - Receipt Fingerprint Registry         |  - Printable A4 Voucher     |
|  - Slack / Email / Webhook    |         |  - Payroll Reimbursement CSV|
+-------------------------------+         +-----------------------------+
```

---

## 3. Mathematical, Algorithmic & Domain Rules

### 3.1 Multi-Currency Normalization & Split Reimbursement
Every line item $l_j$ with amount $a_j$, currency $u_j$, category (`lodging | transport | meals | conference | supplies | other`), and eligibility status `eligible | partial | excluded`:
$$\text{AmountEur}(l_j) = \text{round}_2\left(a_j \cdot \text{FX}[u_j \to \text{EUR}]\right)$$
$$\text{TripDays} = \max\left(1, \text{diffDays}(\text{tripStart}, \text{tripEnd}) + 1\right)$$
$$\text{PerDiemCapEur} = \text{round}_2\left(\text{TripDays} \cdot \text{DailyRate}[\text{country}]\right)$$
$$\text{ReimbursableEur} = \sum_{j : l_j \text{ eligible and non-meal}} \text{AmountEur}(l_j) + \min\left(\text{PerDiemCapEur}, \sum_{j : l_j \text{ eligible meal}} \text{AmountEur}(l_j)\right)$$
- **Automatic Partial Deduction**: When a receipt contains both valid hotel/transport charges AND disallowed items (e.g., minibar alcohol, weekend taxi outside the approved trip window, or meals exceeding the country per-diem cap), the engine calculates the exact **compliant reimbursable subset** (`compliantEur`) vs. **excluded portion** (`deductedEur = round2(totalEur - compliantEur)`) so Finance can settle the valid portion in one click without recalculating manually.

### 3.2 Duplicate Receipt & Date Boundary Guard
- Computes a normalized fingerprint `sha256(merchantNorm | receiptDate | totalOriginal.toFixed(2) | originalCurrency)` against all non-rejected claims in the workspace. Exact or near-exact duplicate submissions trigger `"DUPLICATE_RECEIPT"` and block partial/full approval until Finance reviews or rejects.
- Merchant normalization strips diacritics, lowercases text, removes common legal suffixes (`srl`, `sa`, `gmbh`, `llc`, `ltd`, `inc`), and collapses punctuation/whitespace.
- Cross-checks both the receipt header date and individual line-item dates against the approved trip window (`tripStart..tripEnd`) in UTC calendar days:
  - Charges outside `tripStart..tripEnd` trigger `"OUTSIDE_TRIP_WINDOW"`.
  - Saturday or Sunday charges outside `tripStart..tripEnd` additionally trigger `"WEEKEND_OUTSIDE_TRIP"` and are marked `excluded` from the compliant subset.
  - Meals exceeding `PerDiemCapEur` trigger `"OVER_PER_DIEM"` and cap the compliant meal allowance at `PerDiemCapEur`.
  - Line items matching prohibited keyword boundaries (`alcohol`, `bar`, `minibar`, `beer`, `wine`, `cocktail`, `spirits`, `vodka`, `whiskey`, `tobacco`, `cigarette`, `casino`, `spa`, `massage`, `seat upgrade`, `first class upgrade`, `pay-per-view`, `personal`, `gift`) trigger `"PROHIBITED_ITEM"` and are marked `excluded`.

### 3.3 Edge Cases & Precision Guards
- **IEEE-754 Rounding**: All monetary calculations use `round2(n) = Math.round((n + Number.EPSILON) * 100) / 100` to avoid drift across multi-currency line summation.
- **Mixed-Currency Line Items**: A single claim can mix line items in `EUR`, `MDL`, `RON`, and `USD`. Each line item converts independently via `fxToEur` while keeping `originalAmount` and `originalCurrency` intact for auditability.
- **Zero Compliant Balance**: If every line item is excluded or the claim is flagged as `"DUPLICATE_RECEIPT"`, `"Approve Compliant Subset"` is disabled so Finance cannot disburse `0.00 EUR` or pay a duplicate claim.
- **CSV Formula Injection Prevention**: Exported accounting CSV rows escape quotes per RFC 4180 and neutralize leading `=`, `+`, `-`, `@` characters in text cells.
- **Missing VAT / Receipt Metadata**: Claims above the configurable VAT-required threshold lacking a receipt number or VAT marker trigger `"MISSING_VAT_RECEIPT"` for Finance inspection.

### 3.4 Security & Cost Guardrails
- `20,000`-char ceiling and `4 MB` upload cap on PDF/DOCX/TXT receipts, `1,000`-char limit on manual expense notes.
- Per-IP sliding-window and daily rate limiting (`5 / 2 min`, `25 / day`, `120 / day` global) + SSRF-safe webhook dispatch blocking loopback, private IPv4/IPv6 ranges, and metadata hosts.

---

## 4. Core Workflows, Human Gates & UI Routes

1. **`/` - Finance Operations Command Center**:
   - Clickable KPI cards: Claims Pending Review, Total Reimbursable This Month (EUR), Policy Violations Blocked, Finance Hours Saved.
   - Autopilot vs. Human Responsibility Matrix + Audit Trail + Integration Outbox.
2. **`/submit` - Employee Expense Intake & Policy Checker**:
   - Empty-by-default intake + quick sample presets (*Bucharest Client Trip - Clean*, *Berlin Conference - Mixed Receipt Violation*, *Duplicate Hotel Claim*) + real PDF/DOCX/TXT receipt upload.
   - Live breakdown: extracted line items, FX conversion to EUR, per-diem allowance math, compliant vs. excluded EUR split, SHA-256 fingerprint, and verdict badge.
3. **`/approvals` - Finance Triage Queue & Settlement Export**:
   - Filter by verdict/status (`All`, `Flagged`, `Pending Review`, `Approved`, `Rejected`).
   - Finance Manager can **Approve Full**, **Approve Compliant Subset** (auto-deducting ineligible items and excess per-diem), or **Reject with Policy Citation**, generating a printable A4 Expense Voucher (`.md`/`.txt`/Print) and accounting payroll CSV export.
4. **`/policies` - Per-Diem Caps, FX Rates & Ledger**:
   - Configure auto-approve ceiling (default `150 EUR`), per-diem rates (`Moldova`, `Romania`, `EU Standard`, `US`), prohibited keyword list, and editable FX reference table (`EUR`, `MDL`, `RON`, `USD`).

---

## 5. Additional High-Impact Features & UX Polish
- **One-Click "Approve Compliant Subset"**: Lets Finance settle valid portions of a mixed receipt instantly without rejecting the entire employee trip.
- **English-Only SaaS UI (`EN`) + Multi-Currency Receipt Parsing**: Clean English UI without `[EN | RO]` switcher boilerplate, while recognizing receipts in `EUR`, `MDL`, `RON`, and `USD` across regional European trips.
- **Authentic Product Chrome**: No `"2-Min Demo Guide"` drawer, no side Q&A chatbot drawer, and no `"Reset Demo"` button in the top navigation bar (session-scoped state in Supabase / `localStorage`, with optional sample restore tucked inside Settings).
- **Responsive & Accessible**: Verified `320px`-`1920px`, zero text wrapping on buttons/tabs, Escape + click-outside modal close, `accesslumens` WCAG AA `0 Critical / 0 Serious`.

---

## 6. Directory Structure & Persistence

```text
expensepilot/
├── src/
│   ├── app/
│   │   ├── page.tsx                         # Finance Command Center
│   │   ├── submit/page.tsx                  # Receipt Upload, FX & Policy Audit
│   │   ├── approvals/page.tsx               # Finance Queue, Partial Deduct & CSV
│   │   ├── policies/page.tsx                # Per-Diem Caps, FX Rates & Ledger
│   │   └── api/
│   │       ├── health/route.ts
│   │       ├── workspace/route.ts
│   │       ├── webhooks/dispatch/route.ts
│   │       └── ai/
│   │           ├── parse-receipt-file/route.ts
│   │           └── parse-expense/route.ts
│   ├── components/
│   │   ├── layout/                          # AppShell, SettingsModal
│   │   └── shared/                          # HitlBadge, ActionLoader, PrintableDoc, AuditOutbox
│   └── lib/
│       ├── ai/                              # client.ts, fallback.ts, rate-limit.ts, request-config.ts
│       ├── domain/                          # fx.ts, policy-engine.ts, duplicates.ts, voucher.ts
│       ├── data/seed.ts                     # Realistic claims, employees, per-diem & FX seed
│       ├── storage/                         # types.ts, supabase-server.ts, local-store.ts, store.tsx
│       └── utils/                           # download.ts, security.ts
├── docs/
│   ├── ARCHITECTURE.md
│   ├── API.md
│   ├── supabase_schema.sql
│   └── images/
├── tests/
├── .env.example
├── package.json
├── README.md
└── MASTER_PLAN.md
```
