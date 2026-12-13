import { createSeedState } from "../data/seed";
import {
  applyAddEmployee,
  applyDecideClaim,
  applySubmitClaim,
  applyUpdateOutboxStatus,
  applyUpdatePolicy,
  FinanceDecisionAction,
} from "./local-store";
import {
  AuditEvent,
  EmployeeProfile,
  ExpenseAppState,
  ExpenseAppStateSchema,
  ExpenseClaim,
  OutboxMessage,
  PolicyConfig,
  SubmitClaimPayload,
} from "./types";

export interface SupabaseServerConfig {
  url: string;
  apiKey: string;
  serverSecret: string;
}

export function getSupabaseConfig(): SupabaseServerConfig | null {
  const url = process.env.SUPABASE_URL?.trim();
  const apiKey = process.env.SUPABASE_API_KEY?.trim();
  const serverSecret = process.env.EXPENSEPILOT_SERVER_DB_SECRET?.trim();
  if (!url || !apiKey || !serverSecret) return null;
  return { url: url.replace(/\/$/, ""), apiKey, serverSecret };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export function sanitizeWorkspaceId(raw?: string | null): string {
  const clean = (raw ?? "default").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32);
  return clean || "default";
}

export async function sbFetch<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    throw new Error("Supabase server configuration is not available.");
  }

  const headers = new Headers(init.headers);
  headers.set("apikey", cfg.apiKey);
  headers.set("Authorization", `Bearer ${cfg.apiKey}`);
  headers.set("x-expensepilot-server-secret", cfg.serverSecret);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Supabase REST ${res.status}: ${errText.slice(0, 200)}`);
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

interface WorkspaceRow {
  id: string;
  version: number;
  policy: PolicyConfig;
  metrics: ExpenseAppState["metrics"];
}

interface EmployeeRow {
  workspace_id: string;
  id: string;
  full_name: string;
  email: string;
  department: string;
  cost_center: string;
  default_country: EmployeeProfile["defaultCountry"];
  sort_order: number;
}

interface ClaimRow {
  workspace_id: string;
  id: string;
  employee_id: string;
  employee_name: string;
  department: string;
  trip_title: string;
  destination_country: ExpenseClaim["destinationCountry"];
  trip_start: string;
  trip_end: string;
  merchant: string;
  receipt_date: string;
  receipt_hash: string;
  original_currency: ExpenseClaim["originalCurrency"];
  original_total: number | string;
  total_eur: number | string;
  compliant_eur: number | string;
  deducted_eur: number | string;
  per_diem_cap_eur: number | string;
  meals_claimed_eur: number | string;
  approved_eur: number | string | null;
  vat_number_present: boolean;
  line_items: ExpenseClaim["lineItems"];
  flags: ExpenseClaim["flags"];
  verdict: ExpenseClaim["verdict"];
  status: ExpenseClaim["status"];
  notes: string;
  submitted_via: ExpenseClaim["submittedVia"];
  ai_engine: ExpenseClaim["aiEngine"];
  decided_by: string | null;
  decided_at: string | null;
  decision_note: string | null;
  created_at: string;
}

interface AuditRow {
  workspace_id: string;
  id: string;
  timestamp: string;
  actor: AuditEvent["actor"];
  actor_name: string;
  workflow: AuditEvent["workflow"];
  summary: string;
  minutes_saved: number;
}

interface OutboxRow {
  workspace_id: string;
  id: string;
  timestamp: string;
  channel: OutboxMessage["channel"];
  recipient: string;
  subject: string;
  body_preview: string;
  payload_json: Record<string, unknown>;
  delivery_status: OutboxMessage["deliveryStatus"];
  workflow: string;
}

function toEmployeeRow(workspaceId: string, emp: EmployeeProfile, sortOrder: number): EmployeeRow {
  return {
    workspace_id: workspaceId,
    id: emp.id,
    full_name: emp.fullName,
    email: emp.email,
    department: emp.department,
    cost_center: emp.costCenter,
    default_country: emp.defaultCountry,
    sort_order: sortOrder,
  };
}

function fromEmployeeRow(row: EmployeeRow): EmployeeProfile {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    department: row.department,
    costCenter: row.cost_center,
    defaultCountry: row.default_country,
  };
}

function toClaimRow(workspaceId: string, claim: ExpenseClaim): ClaimRow {
  return {
    workspace_id: workspaceId,
    id: claim.id,
    employee_id: claim.employeeId,
    employee_name: claim.employeeName,
    department: claim.department,
    trip_title: claim.tripTitle,
    destination_country: claim.destinationCountry,
    trip_start: claim.tripStart,
    trip_end: claim.tripEnd,
    merchant: claim.merchant,
    receipt_date: claim.receiptDate,
    receipt_hash: claim.receiptHash,
    original_currency: claim.originalCurrency,
    original_total: claim.originalTotal,
    total_eur: claim.totalEur,
    compliant_eur: claim.compliantEur,
    deducted_eur: claim.deductedEur,
    per_diem_cap_eur: claim.perDiemCapEur,
    meals_claimed_eur: claim.mealsClaimedEur,
    approved_eur: claim.approvedEur,
    vat_number_present: claim.vatNumberPresent,
    line_items: claim.lineItems,
    flags: claim.flags,
    verdict: claim.verdict,
    status: claim.status,
    notes: claim.notes,
    submitted_via: claim.submittedVia,
    ai_engine: claim.aiEngine,
    decided_by: claim.decidedBy,
    decided_at: claim.decidedAt,
    decision_note: claim.decisionNote,
    created_at: claim.createdAt,
  };
}

function fromClaimRow(row: ClaimRow): ExpenseClaim {
  return {
    id: row.id,
    employeeId: row.employee_id,
    employeeName: row.employee_name,
    department: row.department,
    tripTitle: row.trip_title,
    destinationCountry: row.destination_country,
    tripStart: row.trip_start,
    tripEnd: row.trip_end,
    merchant: row.merchant,
    receiptDate: row.receipt_date,
    receiptHash: row.receipt_hash,
    originalCurrency: row.original_currency,
    originalTotal: Number(row.original_total),
    totalEur: Number(row.total_eur),
    compliantEur: Number(row.compliant_eur),
    deductedEur: Number(row.deducted_eur),
    perDiemCapEur: Number(row.per_diem_cap_eur),
    mealsClaimedEur: Number(row.meals_claimed_eur),
    approvedEur: row.approved_eur !== null ? Number(row.approved_eur) : null,
    vatNumberPresent: row.vat_number_present,
    lineItems: row.line_items ?? [],
    flags: row.flags ?? [],
    verdict: row.verdict,
    status: row.status,
    notes: row.notes ?? "",
    submittedVia: row.submitted_via,
    aiEngine: row.ai_engine,
    decidedBy: row.decided_by,
    decidedAt: row.decided_at,
    decisionNote: row.decision_note,
    createdAt: row.created_at,
  };
}

function toAuditRow(workspaceId: string, ev: AuditEvent): AuditRow {
  return {
    workspace_id: workspaceId,
    id: ev.id,
    timestamp: ev.timestamp,
    actor: ev.actor,
    actor_name: ev.actorName,
    workflow: ev.workflow,
    summary: ev.summary,
    minutes_saved: ev.minutesSaved,
  };
}

function fromAuditRow(row: AuditRow): AuditEvent {
  return {
    id: row.id,
    timestamp: row.timestamp,
    actor: row.actor,
    actorName: row.actor_name,
    workflow: row.workflow,
    summary: row.summary,
    minutesSaved: Number(row.minutes_saved ?? 0),
  };
}

function toOutboxRow(workspaceId: string, msg: OutboxMessage): OutboxRow {
  return {
    workspace_id: workspaceId,
    id: msg.id,
    timestamp: msg.timestamp,
    channel: msg.channel,
    recipient: msg.recipient,
    subject: msg.subject,
    body_preview: msg.bodyPreview,
    payload_json: msg.payloadJson,
    delivery_status: msg.deliveryStatus,
    workflow: msg.workflow,
  };
}

function fromOutboxRow(row: OutboxRow): OutboxMessage {
  return {
    id: row.id,
    timestamp: row.timestamp,
    channel: row.channel,
    recipient: row.recipient,
    subject: row.subject,
    bodyPreview: row.body_preview,
    payloadJson: row.payload_json ?? {},
    deliveryStatus: row.delivery_status,
    workflow: row.workflow,
  };
}

async function replaceWorkspaceData(workspaceId: string, state: ExpenseAppState): Promise<void> {
  await sbFetch("expensepilot_workspaces?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({
      id: workspaceId,
      version: state.version,
      policy: state.policy,
      metrics: state.metrics,
      updated_at: new Date().toISOString(),
    }),
  });

  await Promise.all([
    sbFetch(`expensepilot_employees?workspace_id=eq.${encodeURIComponent(workspaceId)}`, {
      method: "DELETE",
    }),
    sbFetch(`expensepilot_claims?workspace_id=eq.${encodeURIComponent(workspaceId)}`, {
      method: "DELETE",
    }),
    sbFetch(`expensepilot_audit_log?workspace_id=eq.${encodeURIComponent(workspaceId)}`, {
      method: "DELETE",
    }),
    sbFetch(`expensepilot_outbox?workspace_id=eq.${encodeURIComponent(workspaceId)}`, {
      method: "DELETE",
    }),
  ]);

  if (state.employees.length > 0) {
    await sbFetch("expensepilot_employees", {
      method: "POST",
      body: JSON.stringify(state.employees.map((e, idx) => toEmployeeRow(workspaceId, e, idx))),
    });
  }

  if (state.claims.length > 0) {
    await sbFetch("expensepilot_claims", {
      method: "POST",
      body: JSON.stringify(state.claims.map((c) => toClaimRow(workspaceId, c))),
    });
  }

  if (state.auditLog.length > 0) {
    await sbFetch("expensepilot_audit_log", {
      method: "POST",
      body: JSON.stringify(state.auditLog.map((a) => toAuditRow(workspaceId, a))),
    });
  }

  if (state.outbox.length > 0) {
    await sbFetch("expensepilot_outbox", {
      method: "POST",
      body: JSON.stringify(state.outbox.map((m) => toOutboxRow(workspaceId, m))),
    });
  }
}

export async function loadWorkspaceFromSupabase(rawWorkspaceId?: string | null): Promise<ExpenseAppState> {
  const workspaceId = sanitizeWorkspaceId(rawWorkspaceId);
  const wsRows = await sbFetch<WorkspaceRow[]>(
    `expensepilot_workspaces?id=eq.${encodeURIComponent(workspaceId)}&select=*`
  );

  if (!wsRows || wsRows.length === 0) {
    const seeded = createSeedState();
    await replaceWorkspaceData(workspaceId, seeded);
    return seeded;
  }

  const ws = wsRows[0];
  const [empRows, claimRows, auditRows, outboxRows] = await Promise.all([
    sbFetch<EmployeeRow[]>(
      `expensepilot_employees?workspace_id=eq.${encodeURIComponent(workspaceId)}&order=sort_order.asc`
    ),
    sbFetch<ClaimRow[]>(
      `expensepilot_claims?workspace_id=eq.${encodeURIComponent(workspaceId)}&order=created_at.desc`
    ),
    sbFetch<AuditRow[]>(
      `expensepilot_audit_log?workspace_id=eq.${encodeURIComponent(workspaceId)}&order=timestamp.desc&limit=80`
    ),
    sbFetch<OutboxRow[]>(
      `expensepilot_outbox?workspace_id=eq.${encodeURIComponent(workspaceId)}&order=timestamp.desc&limit=50`
    ),
  ]);

  const assembled: ExpenseAppState = {
    version: ws.version,
    employees: empRows.map(fromEmployeeRow),
    claims: claimRows.map(fromClaimRow),
    policy: ws.policy,
    auditLog: auditRows.map(fromAuditRow),
    outbox: outboxRows.map(fromOutboxRow),
    metrics: ws.metrics,
  };

  const validated = ExpenseAppStateSchema.safeParse(assembled);
  if (!validated.success) {
    const seeded = createSeedState();
    await replaceWorkspaceData(workspaceId, seeded);
    return seeded;
  }

  return validated.data;
}

export async function mutateWorkspaceInSupabase(
  rawWorkspaceId: string | undefined,
  action:
    | { type: "submit_claim"; payload: SubmitClaimPayload }
    | { type: "decide_claim"; claimId: string; decision: FinanceDecisionAction; decidedBy?: string; note?: string }
    | { type: "update_policy"; policy: PolicyConfig }
    | { type: "add_employee"; employee: Omit<EmployeeProfile, "id"> }
    | { type: "update_outbox_status"; outboxId: string; deliveryStatus: OutboxMessage["deliveryStatus"] }
    | { type: "reset_workspace" }
): Promise<{ state: ExpenseAppState; createdClaim?: ExpenseClaim }> {
  const workspaceId = sanitizeWorkspaceId(rawWorkspaceId);

  if (action.type === "reset_workspace") {
    const seeded = createSeedState();
    await replaceWorkspaceData(workspaceId, seeded);
    return { state: seeded };
  }

  const current = await loadWorkspaceFromSupabase(workspaceId);

  if (action.type === "submit_claim") {
    const { nextState, createdClaim } = applySubmitClaim(current, action.payload);
    await replaceWorkspaceData(workspaceId, nextState);
    return { state: nextState, createdClaim };
  }

  if (action.type === "decide_claim") {
    const { nextState } = applyDecideClaim(current, {
      claimId: action.claimId,
      decision: action.decision,
      decidedBy: action.decidedBy,
      note: action.note,
    });
    await replaceWorkspaceData(workspaceId, nextState);
    return { state: nextState };
  }

  if (action.type === "update_policy") {
    const nextState = applyUpdatePolicy(current, action.policy);
    await replaceWorkspaceData(workspaceId, nextState);
    return { state: nextState };
  }

  if (action.type === "add_employee") {
    const nextState = applyAddEmployee(current, action.employee);
    await replaceWorkspaceData(workspaceId, nextState);
    return { state: nextState };
  }

  const nextState = applyUpdateOutboxStatus(current, action.outboxId, action.deliveryStatus);
  await replaceWorkspaceData(workspaceId, nextState);
  return { state: nextState };
}
