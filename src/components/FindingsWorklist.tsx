"use client";

import React, { useState } from "react";
import type { AnalysisResult, AnalyzedContradiction } from "@/lib/engine/types";
import { DEPOSITION_PRESETS } from "@/data/presets";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Check,
  ChevronDown,
  ChevronRight,
  FilePenLine,
  RotateCcw,
  Scale,
  ShieldAlert,
  SlidersHorizontal,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type WorklistFilter = "ALL" | "DIRECT" | "INFERENTIAL";

interface FindingsWorklistProps {
  presetId: string;
  onPresetChange: (id: string) => void;
  providerBadge: string;
  hasKey: boolean;
  onOpenApiDialog: () => void;
  onOpenEditSheet: () => void;
  result: AnalysisResult | null;
  elapsedLabel: string | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  filter: WorklistFilter;
  onFilterChange: (f: WorklistFilter) => void;
  markedIds: Set<string>;
  dismissedIds: Set<string>;
  promotedFpIds: Set<string>;
  onRestoreDismissed: (id: string) => void;
  isStale: boolean;
}

function conciseSubtitle(item: AnalyzedContradiction, isPromoted: boolean): string {
  const typeWord = isPromoted
    ? "Promoted"
    : item.type === "DIRECT"
      ? "Direct"
      : "Inferential";
  const c1 = item.grounding1.citation.split("·")[0]?.trim() || "D1";
  const c2 = item.grounding2.citation.split("·")[0]?.trim() || "D2";
  if (item.subtype === "scope_tension") {
    return `${typeWord} · Scope shift`;
  }
  return `${typeWord} · ${c1} → ${c2}`;
}

export function FindingsWorklist({
  presetId,
  onPresetChange,
  providerBadge,
  hasKey,
  onOpenApiDialog,
  onOpenEditSheet,
  result,
  elapsedLabel,
  selectedId,
  onSelect,
  filter,
  onFilterChange,
  markedIds,
  dismissedIds,
  promotedFpIds,
  onRestoreDismissed,
  isStale,
}: FindingsWorklistProps) {
  const [fpOpen, setFpOpen] = useState(false);
  const [dismissedOpen, setDismissedOpen] = useState(false);

  const promotedItems = result
    ? result.falsePositives.filter((fp) => promotedFpIds.has(fp.id))
    : [];
  const suppressedFps = result
    ? result.falsePositives.filter((fp) => !promotedFpIds.has(fp.id))
    : [];

  const allActivePool = result ? [...result.actionable, ...promotedItems] : [];
  const nonDismissed = allActivePool.filter((i) => !dismissedIds.has(i.id));
  const dismissedItems = allActivePool.filter((i) => dismissedIds.has(i.id));

  const directCount = nonDismissed.filter((i) => i.type === "DIRECT").length;
  const inferentialCount = nonDismissed.filter((i) => i.type === "INFERENTIAL").length;

  const visibleRows = nonDismissed.filter((item) => {
    if (filter === "DIRECT") return item.type === "DIRECT";
    if (filter === "INFERENTIAL") return item.type === "INFERENTIAL";
    return true;
  });

  const witnessLabel =
    result?.transcript1.witnessName ??
    result?.transcript2.witnessName ??
    DEPOSITION_PRESETS.find((p) => p.id === presetId)?.witnessName ??
    "Custom Comparison";

  const dateSpanLabel =
    result?.transcript1.depositionDate && result?.transcript2.depositionDate
      ? `${result.transcript1.depositionDate} → ${result.transcript2.depositionDate}${
          elapsedLabel ? ` · ${elapsedLabel}` : ""
        }`
      : result
        ? `${result.transcript1.turns.length} + ${result.transcript2.turns.length} turns`
        : "Two sworn transcripts";

  return (
    <aside
      aria-label="Deposition navigation and findings index"
      className="flex h-full flex-col justify-between bg-[#F2F3F5] px-3.5 py-4"
    >
      {/* UPPER SPINE: Brand + Case + Filter + Scannable Rows */}
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        {/* Brand + Live Provider Status */}
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 items-center justify-center rounded-md bg-[#0B1220] text-white shadow-sm">
              <Scale className="h-3 w-3" />
            </div>
            <span className="text-[13px] font-semibold tracking-[-0.02em] text-[#0B1220]">
              Deposition
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenApiDialog}
            className="pressable inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/80 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-white hover:text-[#0B1220] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1220]"
            title="Configure LLM provider & API key"
          >
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                hasKey ? "bg-emerald-500" : "bg-amber-400"
              )}
            />
            <span className="capitalize">{providerBadge}</span>
          </button>
        </div>

        {/* Section 1: CASE */}
        <div className="space-y-1.5">
          <div className="px-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
            Case
          </div>
          <Select value={presetId} onValueChange={onPresetChange}>
            <SelectTrigger className="h-auto w-full rounded-xl border-slate-200/80 bg-white px-3 py-2.5 text-left shadow-[0_1px_3px_rgba(11,18,32,0.05)]">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold tracking-[-0.015em] text-[#0B1220]">
                  <SelectValue>{witnessLabel}</SelectValue>
                </div>
                <div className="mt-0.5 truncate text-[11px] font-normal text-slate-400">
                  {dateSpanLabel}
                </div>
              </div>
            </SelectTrigger>
            <SelectContent>
              {DEPOSITION_PRESETS.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  <div className="flex flex-col">
                    <span className="font-medium text-[#0B1220]">{p.title}</span>
                    <span className="text-[10px] text-slate-400">{p.subtitle}</span>
                  </div>
                </SelectItem>
              ))}
              <SelectItem value="custom">New Blank Comparison…</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Section 2: CONTRADICTIONS */}
        {result && (
          <div className="flex min-h-0 flex-1 flex-col gap-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                Contradictions
              </span>
              <span className="font-mono text-[10px] tabular-nums text-slate-400">
                {nonDismissed.length} active
              </span>
            </div>

            {/* Apple-style Recessed Segmented Control */}
            <div
              role="tablist"
              aria-label="Filter contradictions by type"
              className="grid grid-cols-3 rounded-lg bg-[#E6E8ED] p-0.5"
            >
              {(
                [
                  { key: "ALL", label: "All", count: nonDismissed.length },
                  { key: "DIRECT", label: "Direct", count: directCount },
                  { key: "INFERENTIAL", label: "Infer", count: inferentialCount },
                ] as const
              ).map((tab) => {
                const active = filter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onFilterChange(tab.key)}
                    className={cn(
                      "pressable flex items-center justify-center gap-1 rounded-md py-1 text-[11px] tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1220]",
                      active
                        ? "bg-white font-semibold text-[#0B1220] shadow-[0_1px_2px_rgba(11,18,32,0.08)]"
                        : "font-medium text-slate-600 hover:text-[#0B1220]"
                    )}
                  >
                    <span>{tab.label}</span>
                    <span className={cn("font-mono text-[10px]", active ? "text-slate-500" : "text-slate-400")}>
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Scannable 2-Line Zero-Duplication Findings List */}
            <div
              className={cn(
                "flex-1 space-y-0.5 overflow-y-auto pr-0.5",
                isStale && "opacity-55"
              )}
            >
              {visibleRows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300/90 bg-white/50 px-3.5 py-5 text-center">
                  <p className="text-xs font-medium text-slate-700">
                    No contradictions in this filter
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {suppressedFps.length > 0
                      ? `${suppressedFps.length} item(s) filtered below.`
                      : "Witness testimony was consistent."}
                  </p>
                </div>
              ) : (
                visibleRows.map((item) => {
                  const isSel = selectedId === item.id;
                  const isMarked = markedIds.has(item.id);
                  const isPromoted = promotedFpIds.has(item.id);
                  const dotColor =
                    item.type === "DIRECT"
                      ? "bg-[#BE123C]"
                      : item.type === "INFERENTIAL"
                        ? "bg-[#B45309]"
                        : "bg-slate-400";

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelect(item.id)}
                      aria-current={isSel ? "true" : undefined}
                      className={cn(
                        "hover-surface flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1220]",
                        isSel
                          ? "bg-white shadow-[0_1px_3px_rgba(11,18,32,0.08)]"
                          : "bg-transparent"
                      )}
                    >
                      <span className={cn("h-2 w-2 shrink-0 rounded-full", dotColor)} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={cn(
                              "truncate text-[13px] tracking-[-0.01em]",
                              isSel
                                ? "font-semibold text-[#0B1220]"
                                : "font-medium text-slate-800"
                            )}
                          >
                            {item.topic}
                          </span>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {isMarked && (
                              <Check
                                aria-label="Marked for brief"
                                className="h-3 w-3 text-emerald-700"
                              />
                            )}
                            <span
                              className={cn(
                                "font-mono text-[11px] tabular-nums",
                                isSel
                                  ? "font-semibold text-[#0B1220]"
                                  : "font-medium text-slate-400"
                              )}
                            >
                              {item.confidence.score}%
                            </span>
                          </div>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-slate-400">
                          {conciseSubtitle(item, isPromoted)}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}

              {/* Dismissed items (quietly collapsible) */}
              {dismissedItems.length > 0 && (
                <div className="pt-2">
                  <Collapsible open={dismissedOpen} onOpenChange={setDismissedOpen}>
                    <CollapsibleTrigger asChild>
                      <button
                        type="button"
                        className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-400 hover:text-slate-700"
                      >
                        <span>Dismissed ({dismissedItems.length})</span>
                        {dismissedOpen ? (
                          <ChevronDown className="h-3 w-3" />
                        ) : (
                          <ChevronRight className="h-3 w-3" />
                        )}
                      </button>
                    </CollapsibleTrigger>
                    <CollapsibleContent className="mt-1 space-y-1">
                      {dismissedItems.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-white/50 px-2.5 py-1.5 text-[11px] text-slate-500"
                        >
                          <button
                            type="button"
                            onClick={() => onSelect(item.id)}
                            className="truncate text-left hover:text-[#0B1220]"
                          >
                            {item.topic}
                          </button>
                          <button
                            type="button"
                            onClick={() => onRestoreDismissed(item.id)}
                            className="inline-flex shrink-0 items-center gap-1 font-medium text-slate-500 hover:text-[#0B1220]"
                          >
                            <RotateCcw className="h-2.5 w-2.5" />
                            Undo
                          </button>
                        </div>
                      ))}
                    </CollapsibleContent>
                  </Collapsible>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* LOWER SPINE: Filtered False Positives + Edit Source Transcripts */}
      <div className="mt-3 space-y-1.5 border-t border-slate-200/80 pt-3">
        <div className="px-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
          Filtered &amp; Source
        </div>

        {/* Suppressed False Positives — collapsed by default, 1 click to audit */}
        {result && suppressedFps.length > 0 && (
          <Collapsible open={fpOpen} onOpenChange={setFpOpen}>
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="pressable flex w-full items-center justify-between rounded-lg bg-[#E6E8ED]/70 px-2.5 py-2 text-left text-xs font-medium text-slate-600 hover:bg-[#E6E8ED] hover:text-[#0B1220] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1220]"
              >
                <span className="inline-flex items-center gap-2">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-slate-400" />
                  <span>
                    {suppressedFps.length} filtered false positive
                    {suppressedFps.length === 1 ? "" : "s"}
                  </span>
                </span>
                {fpOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                )}
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="mt-1 space-y-1">
              {suppressedFps.map((fp) => {
                const isSel = selectedId === fp.id;
                return (
                  <button
                    key={fp.id}
                    type="button"
                    onClick={() => onSelect(fp.id)}
                    className={cn(
                      "hover-surface flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1220]",
                      isSel
                        ? "bg-white font-semibold text-[#0B1220] shadow-[0_1px_3px_rgba(11,18,32,0.08)]"
                        : "text-slate-600"
                    )}
                  >
                    <span className="truncate">{fp.topic}</span>
                    <span className="shrink-0 font-mono text-[10px] tabular-nums text-slate-400">
                      {fp.confidence.score}%
                    </span>
                  </button>
                );
              })}
            </CollapsibleContent>
          </Collapsible>
        )}

        {/* Quarantined unverified quotes (if any) */}
        {result && result.quarantined.length > 0 && (
          <div className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-400">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
            <span>{result.quarantined.length} unverified quote(s) blocked</span>
          </div>
        )}

        {/* Edit / Upload Source Transcripts */}
        <button
          type="button"
          onClick={onOpenEditSheet}
          className="pressable hover-surface flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1220]"
        >
          <span className="inline-flex items-center gap-2">
            <FilePenLine className="h-3.5 w-3.5 text-slate-500" />
            <span>Edit / upload transcripts</span>
          </span>
          <kbd className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
            ⌘E
          </kbd>
        </button>
      </div>
    </aside>
  );
}
