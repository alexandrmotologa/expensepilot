"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { createSeedState } from "../data/seed";
import {
  applyAddEmployee,
  applyDecideClaim,
  applySubmitClaim,
  applyUpdateOutboxStatus,
  applyUpdatePolicy,
  FinanceDecisionAction,
  getOrCreateSessionWorkspaceId,
  loadLocalState,
  saveLocalState,
} from "./local-store";
import {
  AiProviderChoice,
  EmployeeProfile,
  ExpenseAppState,
  ExpenseClaim,
  OutboxMessage,
  PolicyConfig,
  SubmitClaimPayload,
} from "./types";

export interface ClientAiSettings {
  provider: AiProviderChoice;
  apiKey: string;
  model: string;
  webhookUrl: string;
}

const DEFAULT_AI_SETTINGS: ClientAiSettings = {
  provider: "auto",
  apiKey: "",
  model: "",
  webhookUrl: "",
};

const AI_SETTINGS_STORAGE_KEY = "expensepilot_client_settings_v1";

export interface ToastNotice {
  id: string;
  tone: "success" | "warning" | "error" | "info";
  message: string;
}

interface ExpenseContextValue {
  state: ExpenseAppState;
  workspaceId: string;
  storageMode: "supabase" | "local";
  isHydrated: boolean;
  isSyncing: boolean;
  aiSettings: ClientAiSettings;
  updateAiSettings: (next: ClientAiSettings) => void;
  buildAiHeaders: () => Record<string, string>;
  submitClaim: (payload: SubmitClaimPayload) => Promise<ExpenseClaim>;
  decideClaim: (params: {
    claimId: string;
    decision: FinanceDecisionAction;
    decidedBy?: string;
    note?: string;
  }) => Promise<void>;
  updatePolicy: (policy: PolicyConfig) => Promise<void>;
  addEmployee: (employee: Omit<EmployeeProfile, "id">) => Promise<void>;
  dispatchOutboxMessage: (msg: OutboxMessage) => Promise<void>;
  resetWorkspace: () => Promise<void>;
  toasts: ToastNotice[];
  pushToast: (tone: ToastNotice["tone"], message: string) => void;
  dismissToast: (id: string) => void;
}

const ExpenseContext = createContext<ExpenseContextValue | null>(null);

export function ExpenseProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ExpenseAppState>(() => createSeedState());
  const [workspaceId, setWorkspaceId] = useState<string>("default");
  const [storageMode, setStorageMode] = useState<"supabase" | "local">("local");
  const [isHydrated, setIsHydrated] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [aiSettings, setAiSettings] = useState<ClientAiSettings>(DEFAULT_AI_SETTINGS);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const pushToast = useCallback((tone: ToastNotice["tone"], message: string) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function hydrate() {
      const wsId = getOrCreateSessionWorkspaceId();
      let loadedSettings: ClientAiSettings | null = null;
      try {
        const savedSettings = window.localStorage.getItem(AI_SETTINGS_STORAGE_KEY);
        if (savedSettings) {
          const parsed = JSON.parse(savedSettings) as Partial<ClientAiSettings>;
          loadedSettings = {
            provider: parsed.provider ?? "auto",
            apiKey: parsed.apiKey ?? "",
            model: parsed.model ?? "",
            webhookUrl: parsed.webhookUrl ?? "",
          };
        }
      } catch {
        // ignore malformed settings
      }

      try {
        const res = await fetch(`/api/workspace?workspaceId=${encodeURIComponent(wsId)}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const json = (await res.json()) as {
            mode?: "supabase" | "local";
            state?: ExpenseAppState | null;
          };
          if (!cancelled && json.mode === "supabase" && json.state) {
            setWorkspaceId(wsId);
            if (loadedSettings) setAiSettings(loadedSettings);
            setStorageMode("supabase");
            setState(json.state);
            setIsHydrated(true);
            return;
          }
        }
      } catch {
        // Fallback to localStorage
      }

      if (!cancelled) {
        setWorkspaceId(wsId);
        if (loadedSettings) setAiSettings(loadedSettings);
        setStorageMode("local");
        setState(loadLocalState(wsId));
        setIsHydrated(true);
      }
    }

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  const updateAiSettings = useCallback((next: ClientAiSettings) => {
    setAiSettings(next);
    try {
      window.localStorage.setItem(AI_SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const buildAiHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {
      "x-expensepilot-ai-provider": aiSettings.provider,
    };
    if (aiSettings.apiKey.trim()) {
      headers["x-expensepilot-ai-key"] = aiSettings.apiKey.trim();
    }
    if (aiSettings.model.trim()) {
      headers["x-expensepilot-ai-model"] = aiSettings.model.trim();
    }
    return headers;
  }, [aiSettings]);

  const mutateSupabaseOrLocal = useCallback(
    async <T,>(
      actionBody: unknown,
      localUpdater: (prev: ExpenseAppState) => { nextState: ExpenseAppState; result?: T }
    ): Promise<T | undefined> => {
      setIsSyncing(true);
      try {
        if (storageMode === "supabase") {
          const res = await fetch("/api/workspace", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ workspaceId, action: actionBody }),
          });
          if (res.ok) {
            const json = (await res.json()) as {
              state: ExpenseAppState;
              createdClaim?: T;
            };
            setState(json.state);
            return json.createdClaim;
          }
        }

        let captured: T | undefined;
        setState((prev) => {
          const updated = localUpdater(prev);
          captured = updated.result;
          saveLocalState(updated.nextState, workspaceId);
          return updated.nextState;
        });
        return captured;
      } finally {
        setIsSyncing(false);
      }
    },
    [storageMode, workspaceId]
  );

  const submitClaim = useCallback(
    async (payload: SubmitClaimPayload): Promise<ExpenseClaim> => {
      const created = await mutateSupabaseOrLocal<ExpenseClaim>(
        { type: "submit_claim", payload },
        (prev) => {
          const { nextState, createdClaim } = applySubmitClaim(prev, payload);
          return { nextState, result: createdClaim };
        }
      );
      if (!created) {
        throw new Error("Could not persist expense claim.");
      }
      if (created.verdict === "AUTO_APPROVED") {
        pushToast("success", `Claim ${created.id} auto-approved (${created.totalEur.toFixed(2)} EUR).`);
      } else if (created.verdict === "NEEDS_FINANCE_REVIEW") {
        pushToast("warning", `Claim ${created.id} queued for Finance review.`);
      } else {
        pushToast(
          "error",
          `Policy violation flagged on ${created.id}. Compliant subset: ${created.compliantEur.toFixed(2)} EUR.`
        );
      }
      return created;
    },
    [mutateSupabaseOrLocal, pushToast]
  );

  const decideClaim = useCallback(
    async (params: {
      claimId: string;
      decision: FinanceDecisionAction;
      decidedBy?: string;
      note?: string;
    }) => {
      await mutateSupabaseOrLocal(
        { type: "decide_claim", ...params },
        (prev) => ({
          nextState: applyDecideClaim(prev, params).nextState,
        })
      );
      pushToast("success", `Updated settlement status for ${params.claimId}.`);
    },
    [mutateSupabaseOrLocal, pushToast]
  );

  const updatePolicy = useCallback(
    async (policy: PolicyConfig) => {
      await mutateSupabaseOrLocal(
        { type: "update_policy", policy },
        (prev) => ({
          nextState: applyUpdatePolicy(prev, policy),
        })
      );
      pushToast("success", "Corporate policy caps and FX rates saved.");
    },
    [mutateSupabaseOrLocal, pushToast]
  );

  const addEmployee = useCallback(
    async (employee: Omit<EmployeeProfile, "id">) => {
      await mutateSupabaseOrLocal(
        { type: "add_employee", employee },
        (prev) => ({
          nextState: applyAddEmployee(prev, employee),
        })
      );
      pushToast("success", `Added ${employee.fullName} to employee ledger.`);
    },
    [mutateSupabaseOrLocal, pushToast]
  );

  const dispatchOutboxMessage = useCallback(
    async (msg: OutboxMessage) => {
      setIsSyncing(true);
      try {
        const res = await fetch("/api/webhooks/dispatch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            webhookUrl: aiSettings.webhookUrl.trim() || undefined,
            event: {
              id: msg.id,
              channel: msg.channel,
              recipient: msg.recipient,
              subject: msg.subject,
              bodyPreview: msg.bodyPreview,
              payloadJson: msg.payloadJson,
            },
          }),
        });
        const json = (await res.json()) as {
          deliveryStatus?: OutboxMessage["deliveryStatus"];
          reason?: string;
        };
        const status: OutboxMessage["deliveryStatus"] =
          json.deliveryStatus ?? (res.ok ? "delivered" : "failed");

        await mutateSupabaseOrLocal(
          { type: "update_outbox_status", outboxId: msg.id, deliveryStatus: status },
          (prev) => ({
            nextState: applyUpdateOutboxStatus(prev, msg.id, status),
          })
        );

        if (status === "failed") {
          pushToast("error", json.reason ?? "Webhook delivery failed.");
        } else {
          pushToast(
            "info",
            status === "delivered"
              ? "Outbox notification dispatched."
              : "Logged outbox event locally (no external webhook URL configured)."
          );
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [aiSettings.webhookUrl, mutateSupabaseOrLocal, pushToast]
  );

  const resetWorkspace = useCallback(async () => {
    await mutateSupabaseOrLocal({ type: "reset_workspace" }, () => ({
      nextState: createSeedState(),
    }));
    pushToast("info", "Restored sample claims and default policy settings.");
  }, [mutateSupabaseOrLocal, pushToast]);

  return (
    <ExpenseContext.Provider
      value={{
        state,
        workspaceId,
        storageMode,
        isHydrated,
        isSyncing,
        aiSettings,
        updateAiSettings,
        buildAiHeaders,
        submitClaim,
        decideClaim,
        updatePolicy,
        addEmployee,
        dispatchOutboxMessage,
        resetWorkspace,
        toasts,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </ExpenseContext.Provider>
  );
}

export function useExpenseStore(): ExpenseContextValue {
  const ctx = useContext(ExpenseContext);
  if (!ctx) {
    throw new Error("useExpenseStore must be used inside ExpenseProvider");
  }
  return ctx;
}
