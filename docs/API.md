# ExpensePilot API Reference

All routes are served under `/api` via Next.js App Router handlers.

## `GET /api/health`

Returns application liveness and integration configuration flags (without exposing secret values).

Response `200`:

```json
{
  "ok": true,
  "service": "expensepilot",
  "supabaseConfigured": true,
  "aiProvidersConfigured": {
    "openai": false,
    "anthropic": false,
    "gemini": true
  },
  "timestamp": "2026-12-13T20:00:00.000Z"
}
```

## `GET /api/workspace?workspaceId=<id>`

Loads workspace state (`employees`, `claims`, `policy`, `auditLog`, `outbox`, `metrics`). Creates realistic initial seed records for new workspaces in Supabase when configured.

## `POST /api/workspace`

Executes validated workspace mutations and returns updated state.

Supported `action` values:
- `submit_claim`: Evaluates a new expense claim through the deterministic policy engine, checks duplicates, persists the claim, logs an audit event, and queues an outbox notice when flagged.
- `decide_claim`: Finance Manager decision (`approve_full`, `approve_subset`, `reject`) with optional policy citation note.
- `update_policy`: Updates `autoApproveCapEur`, `vatRequiredThresholdEur`, `fxToEur`, `perDiemRatesEur`, or `prohibitedKeywords`.
- `add_employee`: Adds an employee profile to the corporate directory.
- `update_outbox_status`: Updates delivery status after webhook dispatch.
- `reset_workspace`: Restores default realistic sample claims and policy settings.

## `POST /api/ai/parse-expense`

Accepts JSON `{ rawText: string }` (max `20,000` characters).

Optional BYOK headers:
- `x-expensepilot-ai-provider`: `auto | openai | anthropic | gemini | deterministic`
- `x-expensepilot-ai-key`: User-supplied provider key
- `x-expensepilot-ai-model`: Model override

Returns structured receipt fields (`merchant`, `receiptDate`, `originalCurrency`, `tripCountry`, `tripStart`, `tripEnd`, `vatNumberPresent`, `lineItems`, `notes`) validated with Zod, along with `engine` (`openai | anthropic | gemini | deterministic-fallback`) and rate-limit metadata.

## `POST /api/ai/parse-receipt-file`

Accepts `multipart/form-data` with field `file` (`PDF`, `DOCX`, `TXT`, or `MD`, max `4 MB`). Validates binary magic bytes (`%PDF-` and ZIP `PK` headers), extracts text with `unpdf` or `mammoth`, caps text at `20,000` characters, and returns the same structured extraction payload plus `fileName` and `extractedText`.

## `POST /api/webhooks/dispatch`

Dispatches an outbox event to Telegram (`TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID`) and/or a validated public HTTP(S) webhook URL. Rejects private, loopback, link-local, or numeric-obfuscated IP targets (`400`) and enforces per-IP rate limiting (`20` per `2` minutes, `100` per day).
