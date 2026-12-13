import { createSeedState } from "../data/seed";
import { formatStatusLabel, formatVerdictLabel } from "../domain/labels";
import { evaluateExpenseClaim } from "../domain/policy-engine";
import { round2 } from "../domain/fx";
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

const STORAGE_KEY_PREFIX = "expensepilot_workspace_v1_";
const SESSION_WORKSPACE_KEY = "expensepilot_session_workspace_id";

export function getOrCreateSessionWorkspaceId(): string {
  if (typeof window === "undefined") return "default";
  try {
    const existing = window.sessionStorage.getItem(SESSION_WORKSPACE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,32}$/.test(existing)) {
      return existing;
    }
    const generated = `ws_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    window.sessionStorage.setItem(SESSION_WORKSPACE_KEY, generated);
    return generated;
  } catch {
    return "default";
  }
}

export function loadLocalState(workspaceId = "default"): ExpenseAppState {
  if (typeof window === "undefined") {
    return createSeedState();
  }
  try {
    const raw = window.localStorage.getItem(`${STORAGE_KEY_PREFIX}${workspaceId}`);
    if (!raw) {
      const seeded = createSeedState();
      saveLocalState(seeded, workspaceId);
      return seeded;
    }
    const parsed = ExpenseAppStateSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      const seeded = createSeedState();
      saveLocalState(seeded, workspaceId);
      return seeded;
    }
    return parsed.data;
  } catch {
    return createSeedState();
  }
}

export function saveLocalState(state: ExpenseAppState, workspaceId = "default"): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${STORAGE_KEY_PREFIX}${workspaceId}`, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in private browsing modes
  }
}

function nextClaimId(claims: ExpenseClaim[]): string {
  const maxNum = claims.reduce((max, c) => {
    const m = c.id.match(/(\d+)$/);
    const n = m ? Number(m[1]) : 0;
    return n > max ? n : max;
  }, 104);
  return `EXP-2026-${maxNum + 1}`;
}

export function applySubmitClaim(
  state: ExpenseAppState,
  payload: SubmitClaimPayload,
  nowIso = new Date().toISOString()
): { nextState: ExpenseAppState; createdClaim: ExpenseClaim } {
  const employee =
    state.employees.find((e) => e.id === payload.employeeId) ?? state.employees[0];
  if (!employee) {
    throw new Error("No employee profile found in workspace.");
  }

  const id = nextClaimId(state.claims);
  const createdClaim = evaluateExpenseClaim({
    id,
    employee,
    payload,
    existingClaims: state.claims,
    policy: state.policy,
    createdAt: nowIso,
  });

  const minutesSaved = createdClaim.verdict === "AUTO_APPROVED" ? 11 : 9;

  const auditEvent: AuditEvent = {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: nowIso,
    actor: "autopilot",
    actorName: "ExpensePilot Policy Engine",
    workflow: createdClaim.verdict === "AUTO_APPROVED" ? "settlement" : "triage",
    summary:
      createdClaim.verdict === "AUTO_APPROVED"
        ? `Auto-approved ${createdClaim.id} (${employee.fullName}, ${createdClaim.totalEur.toFixed(2)} EUR) at ${createdClaim.merchant}.`
        : `${formatVerdictLabel(createdClaim.verdict)} on ${createdClaim.id} (${employee.fullName}): ${createdClaim.compliantEur.toFixed(2)} EUR compliant, ${createdClaim.deductedEur.toFixed(2)} EUR excluded.`,
    minutesSaved,
  };

  const outboxAdditions: OutboxMessage[] = [];
  if (createdClaim.verdict !== "AUTO_APPROVED") {
    outboxAdditions.push({
      id: `out_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: nowIso,
      channel: "slack",
      recipient: "#finance-expense-triage",
      subject: `${formatVerdictLabel(createdClaim.verdict)} on ${createdClaim.id} (${employee.fullName})`,
      bodyPreview: `Total ${createdClaim.totalEur.toFixed(2)} EUR. Compliant subset: ${createdClaim.compliantEur.toFixed(2)} EUR; Excluded: ${createdClaim.deductedEur.toFixed(2)} EUR.`,
      payloadJson: {
        claimId: createdClaim.id,
        employee: employee.fullName,
        verdict: formatVerdictLabel(createdClaim.verdict),
        totalEur: createdClaim.totalEur,
        compliantEur: createdClaim.compliantEur,
        deductedEur: createdClaim.deductedEur,
        receiptHash: createdClaim.receiptHash,
      },
      deliveryStatus: "queued",
      workflow: "triage",
    });
  }

  const nextState: ExpenseAppState = {
    ...state,
    claims: [createdClaim, ...state.claims],
    auditLog: [auditEvent, ...state.auditLog].slice(0, 80),
    outbox: [...outboxAdditions, ...state.outbox].slice(0, 50),
    metrics: {
      automatedChecksCount: state.metrics.automatedChecksCount + 1,
      minutesSavedTotal: state.metrics.minutesSavedTotal + minutesSaved,
      blockedViolationsEur: round2(
        state.metrics.blockedViolationsEur + createdClaim.deductedEur
      ),
    },
  };

  return { nextState, createdClaim };
}

export type FinanceDecisionAction = "approve_full" | "approve_subset" | "reject";

export function applyDecideClaim(
  state: ExpenseAppState,
  params: {
    claimId: string;
    decision: FinanceDecisionAction;
    decidedBy?: string;
    note?: string;
  },
  nowIso = new Date().toISOString()
): { nextState: ExpenseAppState; updatedClaim: ExpenseClaim } {
  const existing = state.claims.find((c) => c.id === params.claimId);
  if (!existing) {
    throw new Error(`Claim ${params.claimId} was not found.`);
  }

  const isDuplicate = existing.flags.some((f) => f.code === "DUPLICATE_RECEIPT");
  if (params.decision === "approve_subset" && (existing.compliantEur <= 0 || isDuplicate)) {
    throw new Error(
      isDuplicate
        ? "Duplicate receipts cannot be settled via partial subset approval."
        : "Compliant subset is 0.00 EUR; reject this claim instead."
    );
  }

  const actorName = params.decidedBy?.trim() || "Finance Controller";
  let nextStatus = existing.status;
  let nextApprovedEur = existing.approvedEur;
  let defaultNote = "";

  if (params.decision === "approve_full") {
    nextStatus = "approved_full";
    nextApprovedEur = existing.totalEur;
    defaultNote = `Approved full claim amount of ${existing.totalEur.toFixed(2)} EUR.`;
  } else if (params.decision === "approve_subset") {
    nextStatus = "approved_subset";
    nextApprovedEur = existing.compliantEur;
    defaultNote = `Approved compliant subset of ${existing.compliantEur.toFixed(2)} EUR; deducted ${existing.deductedEur.toFixed(2)} EUR of non-compliant charges.`;
  } else {
    nextStatus = "rejected";
    nextApprovedEur = 0;
    defaultNote = `Rejected under corporate T&E policy (${existing.flags.map((f) => f.code).join(", ") || "Finance review"}).`;
  }

  const decisionNote = params.note?.trim() || defaultNote;

  const updatedClaim: ExpenseClaim = {
    ...existing,
    status: nextStatus,
    approvedEur: nextApprovedEur,
    decidedBy: actorName,
    decidedAt: nowIso,
    decisionNote,
  };

  const auditEvent: AuditEvent = {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: nowIso,
    actor: "finance_manager",
    actorName,
    workflow: "settlement",
    summary: `${formatStatusLabel(nextStatus)} for ${existing.id} (${existing.employeeName}): ${
      nextApprovedEur !== null ? `${nextApprovedEur.toFixed(2)} EUR` : "0.00 EUR"
    }.`,
    minutesSaved: 6,
  };

  const outboxMsg: OutboxMessage = {
    id: `out_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: nowIso,
    channel: "email",
    recipient: `${existing.employeeName} <payroll-notify@northbridge.eu>`,
    subject: `${existing.id} ${formatStatusLabel(nextStatus)}`,
    bodyPreview: decisionNote,
    payloadJson: {
      claimId: existing.id,
      status: formatStatusLabel(nextStatus),
      approvedEur: nextApprovedEur,
      deductedEur: existing.deductedEur,
    },
    deliveryStatus: "queued",
    workflow: "settlement",
  };

  const nextState: ExpenseAppState = {
    ...state,
    claims: state.claims.map((c) => (c.id === existing.id ? updatedClaim : c)),
    auditLog: [auditEvent, ...state.auditLog].slice(0, 80),
    outbox: [outboxMsg, ...state.outbox].slice(0, 50),
    metrics: {
      ...state.metrics,
      minutesSavedTotal: state.metrics.minutesSavedTotal + 6,
    },
  };

  return { nextState, updatedClaim };
}

export function applyUpdatePolicy(
  state: ExpenseAppState,
  nextPolicy: PolicyConfig,
  nowIso = new Date().toISOString()
): ExpenseAppState {
  const auditEvent: AuditEvent = {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: nowIso,
    actor: "finance_manager",
    actorName: "Finance Controller",
    workflow: "policy",
    summary: `Updated policy caps (auto-approve ${nextPolicy.autoApproveCapEur.toFixed(2)} EUR, Romania ${nextPolicy.perDiemRatesEur.Romania} EUR/d, EU ${nextPolicy.perDiemRatesEur["EU Standard"]} EUR/d) and FX reference rates.`,
    minutesSaved: 4,
  };

  return {
    ...state,
    policy: nextPolicy,
    auditLog: [auditEvent, ...state.auditLog].slice(0, 80),
  };
}

export function applyAddEmployee(
  state: ExpenseAppState,
  employee: Omit<EmployeeProfile, "id">,
  nowIso = new Date().toISOString()
): ExpenseAppState {
  const id = `emp_${employee.fullName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")}_${Date.now().toString(36).slice(-3)}`;

  const created: EmployeeProfile = {
    id,
    ...employee,
  };

  const auditEvent: AuditEvent = {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: nowIso,
    actor: "finance_manager",
    actorName: "Finance Controller",
    workflow: "policy",
    summary: `Added employee ${created.fullName} (${created.department}, cost center ${created.costCenter}) to expense ledger.`,
    minutesSaved: 3,
  };

  return {
    ...state,
    employees: [...state.employees, created],
    auditLog: [auditEvent, ...state.auditLog].slice(0, 80),
  };
}

export function applyUpdateOutboxStatus(
  state: ExpenseAppState,
  outboxId: string,
  deliveryStatus: OutboxMessage["deliveryStatus"]
): ExpenseAppState {
  return {
    ...state,
    outbox: state.outbox.map((m) =>
      m.id === outboxId ? { ...m, deliveryStatus } : m
    ),
  };
}
