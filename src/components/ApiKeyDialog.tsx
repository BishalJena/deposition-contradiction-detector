"use client";

import React, { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { LlmProviderName } from "@/lib/llm/provider";
import { CheckCircle2, KeyRound, Loader2, XCircle } from "lucide-react";

export interface SessionProviderState {
  provider: LlmProviderName;
  apiKey: string;
}

interface ApiKeyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  envConfiguredProviders: LlmProviderName[];
  activeEnvProvider: { provider: LlmProviderName; model: string } | null;
  sessionConfig: SessionProviderState | null;
  onSaveSession: (config: SessionProviderState | null) => void;
}

const PROVIDER_LABELS: Record<LlmProviderName, string> = {
  anthropic: "Anthropic (Claude Sonnet)",
  gemini: "Google Gemini (2.5 Flash)",
  openai: "OpenAI (GPT-4o)",
  openrouter: "OpenRouter",
};

export function ApiKeyDialog({
  open,
  onOpenChange,
  envConfiguredProviders,
  activeEnvProvider,
  sessionConfig,
  onSaveSession,
}: ApiKeyDialogProps) {
  const [provider, setProvider] = useState<LlmProviderName>(
    sessionConfig?.provider ?? activeEnvProvider?.provider ?? "anthropic"
  );
  const [apiKey, setApiKey] = useState(sessionConfig?.apiKey ?? "");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  // Sync dialog fields with latest env/session state each time the dialog opens
  useEffect(() => {
    if (!open) return;
    setProvider(sessionConfig?.provider ?? activeEnvProvider?.provider ?? "anthropic");
    setApiKey(sessionConfig?.apiKey ?? "");
    setTestResult(null);
  }, [open, sessionConfig, activeEnvProvider]);

  const handleVerify = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/verify-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          apiKey: apiKey.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        provider?: string;
        model?: string;
        error?: string;
      };
      if (data.ok) {
        setTestResult({
          ok: true,
          msg: `Connected to ${data.provider} (${data.model})`,
        });
      } else {
        setTestResult({
          ok: false,
          msg: data.error ?? "Authentication failed.",
        });
      }
    } catch {
      setTestResult({ ok: false, msg: "Could not reach verification endpoint." });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    if (apiKey.trim()) {
      onSaveSession({ provider, apiKey: apiKey.trim() });
    } else if (envConfiguredProviders.includes(provider)) {
      onSaveSession({ provider, apiKey: "" });
    } else {
      onSaveSession(null);
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-slate-600" />
            LLM Provider &amp; API Key
          </DialogTitle>
          <DialogDescription>
            The LLM is used strictly for verbatim candidate extraction. All confidence scores
            and guardrails run deterministically in local code.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {envConfiguredProviders.length > 0 ? (
            <div className="rounded-md border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900">
              <span className="font-semibold">Server environment ready:</span>{" "}
              {envConfiguredProviders.map((p) => PROVIDER_LABELS[p]).join(", ")}
            </div>
          ) : (
            <div className="rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
              No API key found in <code className="font-mono">.env.local</code>. Enter a
              session-only key below (held in memory only, never saved to disk).
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700">Provider</label>
            <Select value={provider} onValueChange={(v) => setProvider(v as LlmProviderName)}>
              <SelectTrigger className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(PROVIDER_LABELS) as LlmProviderName[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {PROVIDER_LABELS[key]}
                    {envConfiguredProviders.includes(key) ? " · env configured" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700">
              Session API Key{" "}
              <span className="font-normal text-slate-400">(optional if configured in env)</span>
            </label>
            <Input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={
                envConfiguredProviders.includes(provider)
                  ? "Using server environment key…"
                  : "Paste API key for this browser session…"
              }
              autoComplete="off"
            />
          </div>

          {testResult && (
            <div
              className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${
                testResult.ok
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-rose-200 bg-rose-50 text-rose-900"
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              ) : (
                <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
              )}
              <span>{testResult.msg}</span>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" size="sm" onClick={handleVerify} disabled={testing}>
            {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Test Connection
          </Button>
          <Button type="button" size="sm" onClick={handleSave}>
            Save Settings
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
