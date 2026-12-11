"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AnalysisResult } from "@/lib/engine/types";
import { generateImpeachmentBriefMarkdown } from "@/lib/engine/exportBrief";
import type { LlmProviderName } from "@/lib/llm/provider";
import { DEPOSITION_PRESETS } from "@/data/presets";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { TranscriptInputStrip } from "@/components/TranscriptInputStrip";
import { FindingsWorklist, type WorklistFilter } from "@/components/FindingsWorklist";
import { EvidenceViewer } from "@/components/EvidenceViewer";
import { ApiKeyDialog, type SessionProviderState } from "@/components/ApiKeyDialog";
import { BriefExportDialog } from "@/components/BriefExportDialog";
import { ShortcutsDialog } from "@/components/ShortcutsDialog";
import {
  AlertCircle,
  Download,
  KeyRound,
  Keyboard,
  Loader2,
  Scale,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";

const PIPELINE_STEPS = [
  "Parsing Q&A turns & line offsets…",
  "Extracting verbatim candidate claims…",
  "Running grounding gate & precision guardrails…",
  "Computing 5-factor deterministic confidence…",
];

interface HealthPayload {
  ok: boolean;
  configuredProviders: LlmProviderName[];
  activeProvider: {
    provider: LlmProviderName;
    model: string;
    source: string;
  } | null;
}

export function DepositionWorkspace() {
  const defaultPreset = DEPOSITION_PRESETS[0];

  const [presetId, setPresetId] = useState<string>(defaultPreset.id);
  const [label1, setLabel1] = useState(defaultPreset.transcript1Label);
  const [label2, setLabel2] = useState(defaultPreset.transcript2Label);
  const [transcript1, setTranscript1] = useState(defaultPreset.transcript1);
  const [transcript2, setTranscript2] = useState(defaultPreset.transcript2);
  const [inputsOpen, setInputsOpen] = useState(false);

  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [analyzedFingerprint, setAnalyzedFingerprint] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [pipelineStepIdx, setPipelineStepIdx] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsKeyPrompt, setNeedsKeyPrompt] = useState(false);

  const [filter, setFilter] = useState<WorklistFilter>("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<"worklist" | "evidence">("worklist");
  const [markedIds, setMarkedIds] = useState<Set<string>>(new Set());
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [expandedScoreIds, setExpandedScoreIds] = useState<Set<string>>(new Set());

  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [sessionConfig, setSessionConfig] = useState<SessionProviderState | null>(null);
  const [apiDialogOpen, setApiDialogOpen] = useState(false);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const initialBootRef = useRef(false);
  const requestSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  const currentFingerprint = `${transcript1}\u0000${transcript2}`;
  const isStale = Boolean(result && analyzedFingerprint && analyzedFingerprint !== currentFingerprint);
  const anyDialogOpen = apiDialogOpen || exportDialogOpen || shortcutsOpen;

  useEffect(() => {
    if (!isAnalyzing) {
      setPipelineStepIdx(0);
      return;
    }
    const id = setInterval(() => {
      setPipelineStepIdx((prev) => (prev + 1) % PIPELINE_STEPS.length);
    }, 1800);
    return () => clearInterval(id);
  }, [isAnalyzing]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const runAnalysis = useCallback(
    async (opts?: {
      t1?: string;
      t2?: string;
      l1?: string;
      l2?: string;
      mode?: "live" | "sample_preview";
      targetPresetId?: string;
      overrideCfg?: SessionProviderState | null;
    }) => {
      const t1 = opts?.t1 ?? transcript1;
      const t2 = opts?.t2 ?? transcript2;
      const l1 = opts?.l1 ?? label1;
      const l2 = opts?.l2 ?? label2;
      const mode = opts?.mode ?? "live";
      const activePreset = opts?.targetPresetId ?? presetId;
      const activeOverride =
        opts?.overrideCfg !== undefined ? opts.overrideCfg : sessionConfig;

      if (!t1.trim() || !t2.trim()) {
        setErrorMsg("Please provide both deposition transcripts before analyzing.");
        return;
      }

      // Cancel any in-flight request and stamp sequence ID to eliminate race overwrites
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const seq = ++requestSeqRef.current;

      setIsAnalyzing(true);
      setErrorMsg(null);
      setNeedsKeyPrompt(false);

      try {
        const res = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            transcript1: t1,
            transcript2: t2,
            label1: l1,
            label2: l2,
            mode,
            presetId: activePreset !== "custom" ? activePreset : undefined,
            providerOverride: activeOverride
              ? {
                  provider: activeOverride.provider,
                  apiKey: activeOverride.apiKey || undefined,
                }
              : undefined,
          }),
        });

        const data = await res.json();
        if (seq !== requestSeqRef.current) return;

        if (!res.ok) {
          if (data.error === "NO_API_KEY") {
            setNeedsKeyPrompt(true);
            setErrorMsg(null);
          } else {
            setErrorMsg(data.message ?? "Analysis failed.");
          }
          return;
        }

        const analysis = data as AnalysisResult;
        setResult(analysis);
        setAnalyzedFingerprint(`${t1}\u0000${t2}`);
        setMarkedIds(new Set());
        setDismissedIds(new Set());
        setExpandedScoreIds(new Set());
        setFilter("ALL");
        setInputsOpen(false);
        const firstId =
          analysis.actionable[0]?.id ?? analysis.falsePositives[0]?.id ?? null;
        setSelectedId(firstId);
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        if (seq !== requestSeqRef.current) return;
        setErrorMsg("Network error reaching /api/analyze.");
      } finally {
        if (seq === requestSeqRef.current) {
          setIsAnalyzing(false);
        }
      }
    },
    [transcript1, transcript2, label1, label2, presetId, sessionConfig]
  );

  // Initial health check + auto-analyze Marcus Webb on first load when an API key is available
  useEffect(() => {
    if (initialBootRef.current) return;
    initialBootRef.current = true;

    (async () => {
      try {
        const res = await fetch("/api/health");
        const data = (await res.json()) as HealthPayload;
        setHealth(data);
        if (data.activeProvider) {
          await runAnalysis({
            t1: defaultPreset.transcript1,
            t2: defaultPreset.transcript2,
            l1: defaultPreset.transcript1Label,
            l2: defaultPreset.transcript2Label,
            mode: "live",
            targetPresetId: defaultPreset.id,
          });
        } else {
          setNeedsKeyPrompt(true);
        }
      } catch {
        setNeedsKeyPrompt(true);
      }
    })();
  }, [defaultPreset, runAnalysis]);

  const handlePresetChange = (nextId: string) => {
    setPresetId(nextId);
    setErrorMsg(null);
    setMobilePane("worklist");

    if (nextId === "custom") {
      abortControllerRef.current?.abort();
      requestSeqRef.current++;
      setIsAnalyzing(false);
      setLabel1("Deposition 1");
      setLabel2("Deposition 2");
      setTranscript1("");
      setTranscript2("");
      setResult(null);
      setSelectedId(null);
      setInputsOpen(true);
      return;
    }

    const preset = DEPOSITION_PRESETS.find((p) => p.id === nextId);
    if (!preset) return;

    setLabel1(preset.transcript1Label);
    setLabel2(preset.transcript2Label);
    setTranscript1(preset.transcript1);
    setTranscript2(preset.transcript2);

    const hasKey = Boolean(sessionConfig?.apiKey || health?.activeProvider);
    if (hasKey) {
      void runAnalysis({
        t1: preset.transcript1,
        t2: preset.transcript2,
        l1: preset.transcript1Label,
        l2: preset.transcript2Label,
        mode: "live",
        targetPresetId: preset.id,
      });
    } else {
      setResult(null);
      setSelectedId(null);
      setNeedsKeyPrompt(true);
    }
  };

  const allFindings = useMemo(() => {
    if (!result) return [];
    return [...result.actionable, ...result.falsePositives];
  }, [result]);

  const activeNavigable = useMemo(() => {
    if (!result) return [];
    return result.actionable.filter((item) => {
      if (dismissedIds.has(item.id)) return false;
      if (filter === "DIRECT") return item.type === "DIRECT";
      if (filter === "INFERENTIAL") return item.type === "INFERENTIAL";
      return true;
    });
  }, [result, dismissedIds, filter]);

  const selectedFinding = useMemo(
    () => allFindings.find((f) => f.id === selectedId) ?? null,
    [allFindings, selectedId]
  );

  const printBriefMarkdown = useMemo(() => {
    if (!result) return "";
    return generateImpeachmentBriefMarkdown(result, markedIds, dismissedIds);
  }, [result, markedIds, dismissedIds]);

  const toggleMark = useCallback((id: string) => {
    setMarkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleDismiss = useCallback(
    (id: string) => {
      setDismissedIds((prev) => {
        const next = new Set(prev);
        const isDismissing = !next.has(id);
        if (isDismissing) {
          next.add(id);
          if (selectedId === id) {
            const idx = activeNavigable.findIndex((i) => i.id === id);
            const remaining = activeNavigable.filter((i) => i.id !== id);
            const replacement = remaining[idx] ?? remaining[idx - 1] ?? null;
            setSelectedId(replacement?.id ?? null);
          }
        } else {
          next.delete(id);
        }
        return next;
      });
    },
    [selectedId, activeNavigable]
  );

  const toggleScoreExpand = useCallback((id: string) => {
    setExpandedScoreIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleSelectFinding = useCallback((id: string) => {
    setSelectedId(id);
    setMobilePane("evidence");
  }, []);

  // Keyboard shortcuts (j/k, m, x, e, Cmd+Enter, ?) — blocked while dialogs open or results stale
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (anyDialogOpen) return;

      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        void runAnalysis();
        return;
      }

      if (isTyping) return;

      if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }

      if (isStale || activeNavigable.length === 0) return;
      const curIdx = activeNavigable.findIndex((item) => item.id === selectedId);
      const isActionableSelected = curIdx !== -1;

      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        const nextIdx = curIdx < 0 ? 0 : Math.min(activeNavigable.length - 1, curIdx + 1);
        setSelectedId(activeNavigable[nextIdx].id);
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        const prevIdx = curIdx <= 0 ? 0 : curIdx - 1;
        setSelectedId(activeNavigable[prevIdx].id);
      } else if (e.key === "m" && isActionableSelected && selectedId) {
        e.preventDefault();
        toggleMark(selectedId);
      } else if (e.key === "x" && isActionableSelected && selectedId) {
        e.preventDefault();
        toggleDismiss(selectedId);
      } else if (e.key === "e" && isActionableSelected && selectedId) {
        e.preventDefault();
        toggleScoreExpand(selectedId);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    anyDialogOpen,
    isStale,
    activeNavigable,
    selectedId,
    runAnalysis,
    toggleMark,
    toggleDismiss,
    toggleScoreExpand,
  ]);

  const activeProviderBadge = sessionConfig?.apiKey
    ? `${sessionConfig.provider} · session key`
    : sessionConfig?.provider
      ? `${sessionConfig.provider} · env`
      : health?.activeProvider
        ? `${health.activeProvider.provider}`
        : "No key";

  const hasExportable = Boolean(
    result && !isStale && result.actionable.some((i) => !dismissedIds.has(i.id))
  );

  return (
    <TooltipProvider delayDuration={200}>
      {/* Dedicated multi-page print sheet (visible ONLY during window.print()) */}
      {result && (
        <div className="print-only p-8 font-serif text-sm leading-relaxed text-slate-900">
          <pre className="whitespace-pre-wrap font-serif text-[13px] leading-relaxed">
            {printBriefMarkdown}
          </pre>
        </div>
      )}

      <div className="no-print flex h-screen flex-col overflow-hidden bg-[#FAFAFA]">
        {/* Top Bar */}
        <header className="flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-white">
                <Scale className="h-3.5 w-3.5" />
              </div>
              <span className="hidden text-sm font-semibold tracking-tight text-slate-950 sm:inline">
                Deposition Checker
              </span>
            </div>

            <span className="text-slate-300">/</span>

            <Select value={presetId} onValueChange={handlePresetChange}>
              <SelectTrigger className="w-[210px] sm:w-[270px]">
                <SelectValue placeholder="Select deposition case" />
              </SelectTrigger>
              <SelectContent>
                {DEPOSITION_PRESETS.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.title}
                  </SelectItem>
                ))}
                <SelectItem value="custom">New Blank Comparison…</SelectItem>
              </SelectContent>
            </Select>

            {result?.mode === "sample_preview" && (
              <span className="hidden rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 md:inline-flex">
                Offline Sample Preview · Deterministic Engine
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
              className="hidden sm:inline-flex"
            >
              <Keyboard className="h-4 w-4" />
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setApiDialogOpen(true)}
              className="gap-1.5 text-xs"
            >
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  activeProviderBadge === "No key" ? "bg-amber-400" : "bg-emerald-500"
                )}
              />
              <KeyRound className="h-3.5 w-3.5 text-slate-500" />
              <span className="hidden capitalize sm:inline">{activeProviderBadge}</span>
            </Button>

            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button
                    type="button"
                    size="sm"
                    variant="default"
                    disabled={!hasExportable}
                    onClick={() => setExportDialogOpen(true)}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export Brief
                    {markedIds.size > 0 && (
                      <span className="ml-0.5 rounded bg-white/20 px-1 font-mono text-[10px] tabular-nums">
                        {markedIds.size}
                      </span>
                    )}
                  </Button>
                </span>
              </TooltipTrigger>
              {!hasExportable && (
                <TooltipContent>
                  {isStale
                    ? "Re-analyze modified transcripts before exporting"
                    : "Run analysis with actionable findings to export a brief"}
                </TooltipContent>
              )}
            </Tooltip>
          </div>
        </header>

        {/* Collapsible Transcript Input Strip */}
        <TranscriptInputStrip
          open={inputsOpen}
          onOpenChange={setInputsOpen}
          label1={label1}
          label2={label2}
          transcript1={transcript1}
          transcript2={transcript2}
          onLabel1Change={setLabel1}
          onLabel2Change={setLabel2}
          onTranscript1Change={setTranscript1}
          onTranscript2Change={setTranscript2}
          onAnalyze={() => void runAnalysis()}
          isAnalyzing={isAnalyzing}
          isStale={isStale}
        />

        {/* Error banner */}
        {errorMsg && (
          <div className="flex items-center justify-between gap-3 border-b border-rose-200 bg-rose-50 px-5 py-2.5 text-xs text-rose-900">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setApiDialogOpen(true)}
            >
              API Settings
            </Button>
          </div>
        )}

        {/* Main Workspace Area */}
        <main className="relative flex-1 overflow-hidden">
          {isAnalyzing && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-white/85 backdrop-blur-sm">
              <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900">
                  <Loader2 className="h-4 w-4 animate-spin text-slate-700" />
                  Analyzing Depositions
                </div>
                <div className="mt-4 space-y-2">
                  {PIPELINE_STEPS.map((step, i) => (
                    <div
                      key={step}
                      className={cn(
                        "flex items-center gap-2 text-xs transition-colors",
                        i === pipelineStepIdx
                          ? "font-medium text-slate-900"
                          : i < pipelineStepIdx
                            ? "text-emerald-700"
                            : "text-slate-400"
                      )}
                    >
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          i === pipelineStepIdx
                            ? "bg-slate-900"
                            : i < pipelineStepIdx
                              ? "bg-emerald-500"
                              : "bg-slate-300"
                        )}
                      />
                      {step}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {!result && needsKeyPrompt && !isAnalyzing ? (
            <div className="flex h-full items-center justify-center p-6">
              <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
                  <KeyRound className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-base font-semibold text-slate-950">
                  Connect an LLM API Key for Live Analysis
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  Add{" "}
                  <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">
                    ANTHROPIC_API_KEY
                  </code>
                  ,{" "}
                  <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">
                    GEMINI_API_KEY
                  </code>
                  , or{" "}
                  <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">
                    OPENAI_API_KEY
                  </code>{" "}
                  to <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">.env.local</code>
                  , or enter a session key below.
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <Button type="button" size="sm" onClick={() => setApiDialogOpen(true)}>
                    <KeyRound className="h-3.5 w-3.5" />
                    Enter Session API Key
                  </Button>
                  {presetId !== "custom" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        void runAnalysis({
                          mode: "sample_preview",
                          targetPresetId: presetId,
                        })
                      }
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Inspect Offline Sample
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ) : !result ? (
            <div className="flex h-full items-center justify-center p-6 text-center">
              <div className="max-w-sm space-y-3">
                <p className="text-sm font-medium text-slate-800">
                  Paste or upload two depositions above to begin
                </p>
                <Button type="button" size="sm" onClick={() => void runAnalysis()}>
                  Analyze Depositions
                </Button>
              </div>
            </div>
          ) : (
            <div className="relative flex h-full flex-col">
              {/* Stale-state guard overlay */}
              {isStale && (
                <div className="z-10 flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50/95 px-5 py-2 text-xs text-amber-950 backdrop-blur-sm">
                  <span className="font-medium">
                    Transcripts were modified after this analysis. Findings below may be out of
                    date.
                  </span>
                  <Button type="button" size="xs" onClick={() => void runAnalysis()}>
                    Re-analyze Now
                  </Button>
                </div>
              )}

              {/* Mobile / Tablet Pane Switcher (<1024px) so Evidence Viewer is always reachable */}
              <div className="flex items-center border-b border-slate-200 bg-white px-4 py-1.5 lg:hidden">
                <div className="inline-flex w-full rounded-md bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setMobilePane("worklist")}
                    className={cn(
                      "flex-1 rounded py-1 text-xs font-medium transition-colors",
                      mobilePane === "worklist"
                        ? "bg-white text-slate-950 shadow-sm"
                        : "text-slate-600"
                    )}
                  >
                    Findings ({result.actionable.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobilePane("evidence")}
                    className={cn(
                      "flex-1 rounded py-1 text-xs font-medium transition-colors",
                      mobilePane === "evidence"
                        ? "bg-white text-slate-950 shadow-sm"
                        : "text-slate-600"
                    )}
                  >
                    Evidence &amp; Context
                  </button>
                </div>
              </div>

              {/* Asymmetric Split Workspace: ~420px Worklist | Flexible Evidence Pane */}
              <div
                className={cn(
                  "grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[420px_minmax(0,1fr)]",
                  isStale && "pointer-events-none opacity-60"
                )}
              >
                <div
                  className={cn(
                    "h-full min-h-0 overflow-hidden",
                    mobilePane === "evidence" && "hidden lg:block"
                  )}
                >
                  <FindingsWorklist
                    result={result}
                    selectedId={selectedId}
                    onSelect={handleSelectFinding}
                    filter={filter}
                    onFilterChange={setFilter}
                    markedIds={markedIds}
                    dismissedIds={dismissedIds}
                    expandedScoreIds={expandedScoreIds}
                    onToggleMark={toggleMark}
                    onToggleDismiss={toggleDismiss}
                    onToggleScoreExpand={toggleScoreExpand}
                  />
                </div>

                <div
                  className={cn(
                    "h-full min-h-0 overflow-hidden",
                    mobilePane === "worklist" && "hidden lg:block"
                  )}
                >
                  <EvidenceViewer
                    selected={selectedFinding}
                    transcript1={result.transcript1}
                    transcript2={result.transcript2}
                    allFindings={allFindings}
                    onSelectFinding={handleSelectFinding}
                  />
                </div>
              </div>
            </div>
          )}
        </main>

        {/* Modals */}
        <ApiKeyDialog
          open={apiDialogOpen}
          onOpenChange={setApiDialogOpen}
          envConfiguredProviders={health?.configuredProviders ?? []}
          activeEnvProvider={health?.activeProvider ?? null}
          sessionConfig={sessionConfig}
          onSaveSession={(cfg) => {
            setSessionConfig(cfg);
            const canRun = Boolean(
              cfg && (cfg.apiKey || health?.configuredProviders.includes(cfg.provider))
            );
            if (canRun) {
              setNeedsKeyPrompt(false);
              // Immediately run analysis when returning from the No-API-Key screen
              if (!result && transcript1.trim() && transcript2.trim()) {
                void runAnalysis({ overrideCfg: cfg });
              }
            }
          }}
        />

        <BriefExportDialog
          open={exportDialogOpen}
          onOpenChange={setExportDialogOpen}
          result={result}
          markedIds={markedIds}
          dismissedIds={dismissedIds}
        />

        <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      </div>
    </TooltipProvider>
  );
}
