"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AnalysisResult } from "@/lib/engine/types";
import { generateImpeachmentBriefMarkdown } from "@/lib/engine/exportBrief";
import type { LlmProviderName } from "@/lib/llm/provider";
import { DEPOSITION_PRESETS } from "@/data/presets";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { FindingsWorklist, type WorklistFilter } from "@/components/FindingsWorklist";
import { EvidenceViewer } from "@/components/EvidenceViewer";
import { EditDepositionsDialog } from "@/components/EditDepositionsDialog";
import { ApiKeyDialog, type SessionProviderState } from "@/components/ApiKeyDialog";
import { BriefExportDialog } from "@/components/BriefExportDialog";
import { ShortcutsDialog } from "@/components/ShortcutsDialog";
import { AlertCircle, KeyRound, Loader2, Sparkles } from "lucide-react";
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

interface UndoToastState {
  id: number;
  message: string;
  onUndo: () => void;
}

function computeElapsedLabel(date1: string | null, date2: string | null): string | null {
  if (!date1 || !date2) return null;
  const d1 = Date.parse(date1);
  const d2 = Date.parse(date2);
  if (Number.isNaN(d1) || Number.isNaN(d2)) return null;
  const days = Math.abs(Math.round((d2 - d1) / (1000 * 60 * 60 * 24)));
  if (days >= 330) {
    const yrs = Math.round((days / 365) * 10) / 10;
    return yrs === 1 ? "1 year" : `${yrs} years`;
  }
  if (days >= 45) {
    const months = Math.round(days / 30);
    return `${months} months`;
  }
  if (days >= 14) {
    return `${Math.round(days / 7)} weeks`;
  }
  if (days > 0) {
    return `${days} days`;
  }
  return null;
}

export function DepositionWorkspace() {
  const defaultPreset = DEPOSITION_PRESETS[0];

  const [presetId, setPresetId] = useState<string>(defaultPreset.id);
  const [label1, setLabel1] = useState(defaultPreset.transcript1Label);
  const [label2, setLabel2] = useState(defaultPreset.transcript2Label);
  const [transcript1, setTranscript1] = useState(defaultPreset.transcript1);
  const [transcript2, setTranscript2] = useState(defaultPreset.transcript2);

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
  const [promotedFpIds, setPromotedFpIds] = useState<Set<string>>(new Set());
  const [mathExpanded, setMathExpanded] = useState(false);
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);

  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [sessionConfig, setSessionConfig] = useState<SessionProviderState | null>(null);
  const [editSheetOpen, setEditSheetOpen] = useState(false);
  const [apiDialogOpen, setApiDialogOpen] = useState(false);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const initialBootRef = useRef(false);
  const requestSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentFingerprint = `${transcript1}\u0000${transcript2}`;
  const isStale = Boolean(
    result && analyzedFingerprint && analyzedFingerprint !== currentFingerprint
  );
  const anyDialogOpen = editSheetOpen || apiDialogOpen || exportDialogOpen || shortcutsOpen;

  const showUndoToast = useCallback((message: string, onUndo: () => void) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setUndoToast({ id: Date.now(), message, onUndo });
    toastTimerRef.current = setTimeout(() => setUndoToast(null), 4200);
  }, []);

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
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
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
        setPromotedFpIds(new Set());
        setMathExpanded(false);
        setFilter("ALL");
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

  // Boot health check + auto-analyze Marcus Webb when a key is present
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
      setEditSheetOpen(true);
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
    const promoted = result.falsePositives.filter((fp) => promotedFpIds.has(fp.id));
    return [...result.actionable, ...promoted].filter((item) => {
      if (dismissedIds.has(item.id)) return false;
      if (filter === "DIRECT") return item.type === "DIRECT";
      if (filter === "INFERENTIAL") return item.type === "INFERENTIAL";
      return true;
    });
  }, [result, dismissedIds, promotedFpIds, filter]);

  const selectedFinding = useMemo(
    () => allFindings.find((f) => f.id === selectedId) ?? null,
    [allFindings, selectedId]
  );

  const elapsedLabel = useMemo(
    () =>
      computeElapsedLabel(
        result?.transcript1.depositionDate ?? null,
        result?.transcript2.depositionDate ?? null
      ),
    [result]
  );

  const printBriefMarkdown = useMemo(() => {
    if (!result) return "";
    return generateImpeachmentBriefMarkdown(result, markedIds, dismissedIds);
  }, [result, markedIds, dismissedIds]);

  const toggleMark = useCallback(
    (id: string) => {
      const target = allFindings.find((f) => f.id === id);
      setMarkedIds((prev) => {
        const next = new Set(prev);
        const willMark = !next.has(id);
        if (willMark) next.add(id);
        else next.delete(id);

        if (target) {
          showUndoToast(
            willMark
              ? `Marked “${target.topic}” for Impeachment Brief`
              : `Removed “${target.topic}” from Brief`,
            () => {
              setMarkedIds((cur) => {
                const reverted = new Set(cur);
                if (willMark) reverted.delete(id);
                else reverted.add(id);
                return reverted;
              });
              setUndoToast(null);
            }
          );
        }
        return next;
      });
    },
    [allFindings, showUndoToast]
  );

  const handleDismiss = useCallback(
    (id: string) => {
      const target = allFindings.find((f) => f.id === id);
      setDismissedIds((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });

      if (selectedId === id) {
        const idx = activeNavigable.findIndex((i) => i.id === id);
        const remaining = activeNavigable.filter((i) => i.id !== id);
        const replacement = remaining[idx] ?? remaining[idx - 1] ?? null;
        setSelectedId(replacement?.id ?? null);
      }

      if (target) {
        showUndoToast(`Dismissed “${target.topic}”`, () => {
          setDismissedIds((cur) => {
            const reverted = new Set(cur);
            reverted.delete(id);
            return reverted;
          });
          setSelectedId(id);
          setUndoToast(null);
        });
      }
    },
    [allFindings, selectedId, activeNavigable, showUndoToast]
  );

  const handleRestoreDismissed = useCallback((id: string) => {
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setSelectedId(id);
  }, []);

  const handleTogglePromoteFp = useCallback(
    (id: string) => {
      const target = allFindings.find((f) => f.id === id);
      setPromotedFpIds((prev) => {
        const next = new Set(prev);
        const willPromote = !next.has(id);
        if (willPromote) next.add(id);
        else next.delete(id);

        if (target) {
          showUndoToast(
            willPromote
              ? `Promoted “${target.topic}” into active review`
              : `Returned “${target.topic}” to filtered false positives`,
            () => {
              setPromotedFpIds((cur) => {
                const reverted = new Set(cur);
                if (willPromote) reverted.delete(id);
                else reverted.add(id);
                return reverted;
              });
              setUndoToast(null);
            }
          );
        }
        return next;
      });
    },
    [allFindings, showUndoToast]
  );

  const handleSelectFinding = useCallback((id: string) => {
    setSelectedId(id);
    setMobilePane("evidence");
  }, []);

  // Zero-latency keyboard shortcuts (j/k, m, x, e, Cmd+E, Cmd+Enter, ?)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "e") {
        e.preventDefault();
        setEditSheetOpen((v) => !v);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        setEditSheetOpen(false);
        void runAnalysis();
        return;
      }

      if (anyDialogOpen) return;

      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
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
        handleDismiss(selectedId);
      } else if (e.key === "e" && selectedId) {
        e.preventDefault();
        setMathExpanded((v) => !v);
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
    handleDismiss,
  ]);

  const hasKey = Boolean(sessionConfig?.apiKey || health?.activeProvider);
  const providerBadge = sessionConfig?.apiKey
    ? sessionConfig.provider
    : sessionConfig?.provider
      ? sessionConfig.provider
      : health?.activeProvider
        ? health.activeProvider.provider
        : "No key";

  const hasExportable = Boolean(
    result && !isStale && result.actionable.some((i) => !dismissedIds.has(i.id))
  );

  return (
    <TooltipProvider delayDuration={200}>
      {/* Dedicated multi-page print brief (visible ONLY in window.print()) */}
      {result && (
        <div className="print-only p-8 font-serif text-sm leading-relaxed text-[#0B1220]">
          <pre className="whitespace-pre-wrap font-serif text-[13px] leading-relaxed">
            {printBriefMarkdown}
          </pre>
        </div>
      )}

      {/* Recessed macOS Structural Shell (#F2F3F5) + Floating Elevated Document Surface */}
      <div className="no-print relative flex h-screen flex-col overflow-hidden bg-[#F2F3F5]">
        {/* Mobile / Tablet Pane Switcher (<1024px) */}
        {result && (
          <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 bg-[#F2F3F5] px-4 py-2 lg:hidden">
            <div className="inline-flex w-full rounded-lg bg-[#E6E8ED] p-0.5">
              <button
                type="button"
                onClick={() => setMobilePane("worklist")}
                className={cn(
                  "flex-1 rounded-md py-1 text-xs font-medium",
                  mobilePane === "worklist"
                    ? "bg-white font-semibold text-[#0B1220] shadow-sm"
                    : "text-slate-600"
                )}
              >
                Findings ({activeNavigable.length})
              </button>
              <button
                type="button"
                onClick={() => setMobilePane("evidence")}
                className={cn(
                  "flex-1 rounded-md py-1 text-xs font-medium",
                  mobilePane === "evidence"
                    ? "bg-white font-semibold text-[#0B1220] shadow-sm"
                    : "text-slate-600"
                )}
              >
                Evidence
              </button>
            </div>
          </div>
        )}

        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[296px_minmax(0,1fr)]">
          {/* LEFT SPINE: Recessed macOS Sidebar */}
          <div
            className={cn(
              "h-full min-h-0 overflow-hidden",
              result && mobilePane === "evidence" && "hidden lg:block"
            )}
          >
            <FindingsWorklist
              presetId={presetId}
              onPresetChange={handlePresetChange}
              providerBadge={providerBadge}
              hasKey={hasKey}
              onOpenApiDialog={() => setApiDialogOpen(true)}
              onOpenEditSheet={() => setEditSheetOpen(true)}
              result={result}
              elapsedLabel={elapsedLabel}
              selectedId={selectedId}
              onSelect={handleSelectFinding}
              filter={filter}
              onFilterChange={setFilter}
              markedIds={markedIds}
              dismissedIds={dismissedIds}
              promotedFpIds={promotedFpIds}
              onRestoreDismissed={handleRestoreDismissed}
              isStale={isStale}
            />
          </div>

          {/* RIGHT STAGE: Elevated Floating White Document Surface */}
          <main
            className={cn(
              "relative h-full min-h-0 p-2 lg:pl-0",
              result && mobilePane === "worklist" && "hidden lg:block"
            )}
          >
            <div className="relative flex h-full flex-col overflow-hidden rounded-[14px] border border-slate-200/90 bg-white shadow-[0_4px_20px_rgba(11,18,32,0.05)]">
              {/* Error strip */}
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

              {/* Stale transcript guard */}
              {isStale && (
                <div className="flex items-center justify-between gap-3 border-b border-amber-200 bg-amber-50/95 px-5 py-2.5 text-xs text-amber-950">
                  <span className="font-medium">
                    Source depositions were modified after this run. Re-analyze to refresh findings.
                  </span>
                  <Button type="button" size="xs" onClick={() => void runAnalysis()}>
                    Re-analyze Now
                  </Button>
                </div>
              )}

              {/* Staged pipeline loader */}
              {isAnalyzing && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-white/85 backdrop-blur-sm">
                  <div className="w-full max-w-sm rounded-2xl border border-slate-200/90 bg-white p-6 shadow-[0_12px_32px_rgba(11,18,32,0.1)]">
                    <div className="flex items-center gap-2.5 text-sm font-semibold text-[#0B1220]">
                      <Loader2 className="h-4 w-4 animate-spin text-slate-700" />
                      Analyzing Depositions
                    </div>
                    <div className="mt-4 space-y-2">
                      {PIPELINE_STEPS.map((step, i) => (
                        <div
                          key={step}
                          className={cn(
                            "flex items-center gap-2 text-xs",
                            i === pipelineStepIdx
                              ? "font-medium text-[#0B1220]"
                              : i < pipelineStepIdx
                                ? "text-emerald-700"
                                : "text-slate-400"
                          )}
                        >
                          <span
                            className={cn(
                              "h-1.5 w-1.5 rounded-full",
                              i === pipelineStepIdx
                                ? "bg-[#0B1220]"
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

              {/* Content states */}
              {!result && needsKeyPrompt && !isAnalyzing ? (
                <div className="flex h-full items-center justify-center p-6">
                  <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-[#F8F9FB] p-6">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm">
                      <KeyRound className="h-5 w-5" />
                    </div>
                    <h2 className="mt-4 text-base font-semibold tracking-[-0.02em] text-[#0B1220]">
                      Connect an LLM API Key for Live Analysis
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      Add{" "}
                      <code className="rounded bg-white px-1 py-0.5 font-mono">
                        ANTHROPIC_API_KEY
                      </code>
                      ,{" "}
                      <code className="rounded bg-white px-1 py-0.5 font-mono">
                        GEMINI_API_KEY
                      </code>
                      , or{" "}
                      <code className="rounded bg-white px-1 py-0.5 font-mono">
                        OPENAI_API_KEY
                      </code>{" "}
                      to <code className="rounded bg-white px-1 py-0.5 font-mono">.env.local</code>,
                      or enter a session key below.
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
                      Paste or upload two depositions to begin
                    </p>
                    <Button type="button" size="sm" onClick={() => setEditSheetOpen(true)}>
                      Open Transcript Editor
                    </Button>
                  </div>
                </div>
              ) : (
                <div className={cn("h-full min-h-0 flex-1", isStale && "pointer-events-none opacity-55")}>
                  <EvidenceViewer
                    selected={selectedFinding}
                    transcript1={result.transcript1}
                    transcript2={result.transcript2}
                    allFindings={allFindings}
                    elapsedLabel={elapsedLabel}
                    isMarked={Boolean(selectedFinding && markedIds.has(selectedFinding.id))}
                    isPromotedFp={Boolean(
                      selectedFinding && promotedFpIds.has(selectedFinding.id)
                    )}
                    isMathExpanded={mathExpanded}
                    onToggleMark={toggleMark}
                    onDismiss={handleDismiss}
                    onTogglePromoteFp={handleTogglePromoteFp}
                    onToggleMath={() => setMathExpanded((v) => !v)}
                    onSelectFinding={handleSelectFinding}
                    markedCount={markedIds.size}
                    hasExportable={hasExportable}
                    isStale={isStale}
                    onOpenExport={() => setExportDialogOpen(true)}
                    onOpenShortcuts={() => setShortcutsOpen(true)}
                    isSampleMode={result.mode === "sample_preview"}
                  />
                </div>
              )}

              {/* Floating Pill Forgiveness Undo Toast (Apple §16 Agency & Forgiveness) */}
              {undoToast && (
                <div
                  key={undoToast.id}
                  role="status"
                  aria-live="polite"
                  className="animate-fluid-toast absolute bottom-5 left-1/2 z-30 flex items-center gap-3 rounded-full bg-[#0B1220] px-4 py-2 text-xs text-white shadow-[0_10px_30px_rgba(11,18,32,0.22)]"
                >
                  <span className="font-medium">{undoToast.message}</span>
                  <button
                    type="button"
                    onClick={undoToast.onUndo}
                    className="pressable font-semibold text-sky-300 hover:text-sky-200 focus-visible:outline-none"
                  >
                    Undo
                  </button>
                </div>
              )}
            </div>
          </main>
        </div>

        {/* Depth-Focused Elevated Modals */}
        <EditDepositionsDialog
          open={editSheetOpen}
          onOpenChange={setEditSheetOpen}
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
        />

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
