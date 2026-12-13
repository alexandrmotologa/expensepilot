"use client";

import React, { useState } from "react";
import { RotateCcw, Save, X } from "lucide-react";
import { useEscapeClose } from "@/lib/hooks/useEscapeClose";
import { useExpenseStore } from "@/lib/storage/store";
import { AiProviderChoice } from "@/lib/storage/types";

export function SettingsModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  useEscapeClose(isOpen, onClose);

  if (!isOpen) return null;

  return <SettingsDialogContent onClose={onClose} />;
}

function SettingsDialogContent({ onClose }: { onClose: () => void }) {
  const {
    aiSettings,
    updateAiSettings,
    storageMode,
    workspaceId,
    resetWorkspace,
    pushToast,
    isSyncing,
  } = useExpenseStore();

  const [provider, setProvider] = useState<AiProviderChoice>(aiSettings.provider);
  const [apiKey, setApiKey] = useState(aiSettings.apiKey);
  const [model, setModel] = useState(aiSettings.model);
  const [webhookUrl, setWebhookUrl] = useState(aiSettings.webhookUrl);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateAiSettings({
      provider,
      apiKey: apiKey.trim(),
      model: model.trim(),
      webhookUrl: webhookUrl.trim(),
    });
    pushToast("success", "Extraction and outbox preferences saved.");
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="settings-modal-title" className="text-base font-semibold text-slate-900">
              Workspace & AI Parser Settings
            </h2>
            <p className="text-xs text-slate-600">
              Storage: {storageMode === "supabase" ? "Supabase Postgres" : "Browser Local Storage"} (Session {workspaceId})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings modal"
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 p-5">
          <div>
            <label htmlFor="ai-provider-select" className="block text-sm font-medium text-slate-800">
              Receipt Extraction Engine
            </label>
            <select
              id="ai-provider-select"
              value={provider}
              onChange={(e) => setProvider(e.target.value as AiProviderChoice)}
              className="mt-1.5 w-full rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="auto">Auto (Server Key with Deterministic Fallback)</option>
              <option value="gemini">Google Gemini (BYOK or Server)</option>
              <option value="openai">OpenAI (BYOK or Server)</option>
              <option value="anthropic">Anthropic Claude (BYOK or Server)</option>
              <option value="deterministic">Deterministic Parser Only (Offline)</option>
            </select>
            <p className="mt-1 text-xs text-slate-600">
              Deterministic FX, per-diem, and SHA-256 policy rules always run regardless of parser mode.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ai-key-input" className="block text-sm font-medium text-slate-800">
                Optional BYOK API Key
              </label>
              <input
                id="ai-key-input"
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Stored locally in browser"
                className="mt-1.5 w-full rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500"
              />
            </div>
            <div>
              <label htmlFor="ai-model-input" className="block text-sm font-medium text-slate-800">
                Optional Model Override
              </label>
              <input
                id="ai-model-input"
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="e.g. gemini-2.5-flash"
                className="mt-1.5 w-full rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="webhook-url-input" className="block text-sm font-medium text-slate-800">
              Outbox Notification Webhook URL
            </label>
            <input
              id="webhook-url-input"
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://hooks.slack.com/services/..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500"
            />
            <p className="mt-1 text-xs text-slate-600">
              Public HTTPS endpoints only. Localhost, private IPs, and metadata addresses are blocked.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => {
                void resetWorkspace().then(() => onClose());
              }}
              className="btn-nowrap inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
              Restore Sample Claims
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="btn-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn-nowrap inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-teal-800 active:scale-[0.98] cursor-pointer"
              >
                <Save className="h-4 w-4" strokeWidth={1.75} />
                Save Preferences
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
