"use client";

import React, { useState } from "react";
import type { AnalysisResult, AnalyzedContradiction } from "@/lib/engine/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ScoreBreakdown } from "@/components/ScoreBreakdown";
import {
  AlertTriangle,
  BookmarkCheck,
  Bookmark,
  ChevronDown,
  ChevronRight,
  Filter,
  ShieldAlert,
  X,
  RotateCcw,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type WorklistFilter = "ALL" | "DIRECT" | "INFERENTIAL";

interface FindingsWorklistProps {
  result: AnalysisResult;
  selectedId: string | null;
  onSelect: (id: string) => void;
  filter: WorklistFilter;
  onFilterChange: (f: WorklistFilter) => void;
  markedIds: Set<string>;
  dismissedIds: Set<string>;
  expandedScoreIds: Set<string>;
  onToggleMark: (id: string) => void;
  onToggleDismiss: (id: string) => void;
  onToggleScoreExpand: (id: string) => void;
}

export function FindingsWorklist({
  result,
  selectedId,
  onSelect,
  filter,
  onFilterChange,
  markedIds,
  dismissedIds,
  expandedScoreIds,
  onToggleMark,
  onToggleDismiss,
  onToggleScoreExpand,
}: FindingsWorklistProps) {
  const [fpOpen, setFpOpen] = useState(false);
  const [quarantineOpen, setQuarantineOpen] = useState(false);

  const nonDismissedActionable = result.actionable.filter((i) => !dismissedIds.has(i.id));
  const activeDirectCount = nonDismissedActionable.filter((i) => i.type === "DIRECT").length;
  const activeInferentialCount = nonDismissedActionable.filter(
    (i) => i.type === "INFERENTIAL"
  ).length;

  const visibleActionable = result.actionable.filter((item) => {
    if (filter === "DIRECT") return item.type === "DIRECT";
    if (filter === "INFERENTIAL") return item.type === "INFERENTIAL";
    return true;
  });

  const activeItems = visibleActionable.filter((i) => !dismissedIds.has(i.id));
  const dismissedItems = visibleActionable.filter((i) => dismissedIds.has(i.id));

  return (
    <div className="flex h-full flex-col border-r border-slate-200 bg-[#FAFAFA]">
      {/* Quiet hairline status summary (no KPI card bloat) */}
      <div className="border-b border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
          <span className="font-medium text-slate-900">
            {nonDismissedActionable.length} actionable{" "}
            <span className="font-normal text-slate-400">
              · {activeDirectCount} direct · {activeInferentialCount} inferential
            </span>
          </span>
          {result.falsePositives.length > 0 && (
            <span className="text-[11px] text-slate-400">
              {result.falsePositives.length} filtered
            </span>
          )}
        </div>

        {/* Functional filter pills with active counts */}
        <div className="mt-2.5 flex items-center gap-1.5">
          {(
            [
              { key: "ALL", label: "All", count: nonDismissedActionable.length },
              { key: "DIRECT", label: "Direct", count: activeDirectCount },
              { key: "INFERENTIAL", label: "Inferential", count: activeInferentialCount },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => onFilterChange(tab.key)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900",
                filter === tab.key
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900"
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  "text-[11px]",
                  filter === tab.key ? "text-slate-300" : "text-slate-400"
                )}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable findings queue */}
      <div className="flex-1 overflow-y-auto p-3">
        {activeItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center">
            <p className="text-sm font-medium text-slate-800">
              No actionable contradictions in this view
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Reviewed {result.transcript1.turns.length} + {result.transcript2.turns.length} turns
              across both depositions.
              {result.falsePositives.length > 0 && (
                <>
                  {" "}
                  <button
                    type="button"
                    onClick={() => setFpOpen(true)}
                    className="font-medium text-slate-700 underline underline-offset-2 hover:text-slate-950"
                  >
                    Inspect {result.falsePositives.length} filtered candidate(s)
                  </button>
                  .
                </>
              )}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {activeItems.map((item) => (
              <FindingCard
                key={item.id}
                item={item}
                isSelected={selectedId === item.id}
                isMarked={markedIds.has(item.id)}
                isScoreExpanded={expandedScoreIds.has(item.id)}
                onSelect={() => onSelect(item.id)}
                onToggleMark={() => onToggleMark(item.id)}
                onToggleDismiss={() => onToggleDismiss(item.id)}
                onToggleScoreExpand={() => onToggleScoreExpand(item.id)}
              />
            ))}
          </div>
        )}

        {/* Dismissed by lawyer */}
        {dismissedItems.length > 0 && (
          <div className="mt-4 space-y-1.5 border-t border-slate-200 pt-3">
            <div className="px-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Dismissed by counsel ({dismissedItems.length})
            </div>
            {dismissedItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-md border border-slate-200/80 bg-white/60 px-3 py-2 text-xs text-slate-500"
              >
                <button
                  type="button"
                  onClick={() => onSelect(item.id)}
                  className="truncate text-left hover:text-slate-900"
                >
                  {item.topic}{" "}
                  <span className="font-mono text-[11px] text-slate-400">
                    ({item.confidence.score}%)
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleDismiss(item.id)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900"
                >
                  <RotateCcw className="h-3 w-3" />
                  Restore
                </button>
              </div>
            ))}
          </div>
        )}

        {/* False positives — collapsed by default, kept completely out of the lawyer's way */}
        {result.falsePositives.length > 0 && (
          <div className="mt-4 border-t border-slate-200 pt-3">
            <Collapsible open={fpOpen} onOpenChange={setFpOpen}>
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs font-medium text-slate-500 transition-colors hover:bg-slate-200/60 hover:text-slate-800"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Filter className="h-3.5 w-3.5 text-slate-400" />
                    {result.falsePositives.length} item
                    {result.falsePositives.length === 1 ? "" : "s"} filtered as false positive
                    {result.falsePositives.length === 1 ? "" : "s"}
                  </span>
                  {fpOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent className="mt-2 space-y-1.5">
                {result.falsePositives.map((fp) => {
                  const isSel = selectedId === fp.id;
                  return (
                    <button
                      key={fp.id}
                      type="button"
                      onClick={() => onSelect(fp.id)}
                      className={cn(
                        "w-full rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900",
                        isSel
                          ? "border-slate-400 bg-white shadow-sm"
                          : "border-slate-200/80 bg-white/70 hover:border-slate-300 hover:bg-white"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-medium text-slate-700">
                          {fp.topic}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                          {fp.confidence.score}% · Filtered
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-500">
                        {fp.guardrail?.reason ?? fp.explanation}
                      </p>
                    </button>
                  );
                })}
              </CollapsibleContent>
            </Collapsible>
          </div>
        )}

        {/* Quarantined unverified quotes (if any) */}
        {result.quarantined.length > 0 && (
          <div className="mt-2">
            <Collapsible open={quarantineOpen} onOpenChange={setQuarantineOpen}>
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs font-medium text-slate-400 transition-colors hover:bg-slate-200/60 hover:text-slate-700"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    {result.quarantined.length} unverified quote(s) quarantined
                  </span>
                  {quarantineOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent className="mt-1.5 space-y-1.5">
                {result.quarantined.map((q) => (
                  <div
                    key={q.id}
                    className="rounded-md border border-slate-200 bg-white/60 px-3 py-2 text-[11px] text-slate-500"
                  >
                    <div className="font-medium text-slate-700">{q.topic} (0% · Blocked)</div>
                    <p className="mt-0.5">
                      Excluded because extracted quote text did not match the source transcript.
                    </p>
                  </div>
                ))}
              </CollapsibleContent>
            </Collapsible>
          </div>
        )}
      </div>
    </div>
  );
}

interface FindingCardProps {
  item: AnalyzedContradiction;
  isSelected: boolean;
  isMarked: boolean;
  isScoreExpanded: boolean;
  onSelect: () => void;
  onToggleMark: () => void;
  onToggleDismiss: () => void;
  onToggleScoreExpand: () => void;
}

function FindingCard({
  item,
  isSelected,
  isMarked,
  isScoreExpanded,
  onSelect,
  onToggleMark,
  onToggleDismiss,
  onToggleScoreExpand,
}: FindingCardProps) {
  const isDirect = item.type === "DIRECT";

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className={cn(
        "group rounded-lg border bg-white p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900",
        isSelected
          ? "border-slate-900 shadow-sm ring-1 ring-slate-900/10"
          : "border-slate-200/90 hover:border-slate-300"
      )}
    >
      {/* Top Row: Type + Confidence */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              "h-2 w-2 rounded-full",
              isDirect ? "bg-rose-600" : "bg-amber-500"
            )}
          />
          <Badge variant={isDirect ? "direct" : "inferential"}>
            {isDirect ? "Direct" : "Inferential"}
          </Badge>
          {item.scopeCaveat && item.subtype === "scope_tension" && (
            <span
              title={item.scopeCaveat}
              className="inline-flex items-center gap-0.5 rounded border border-amber-200 bg-amber-50/60 px-1.5 py-0.5 text-[10px] font-medium text-amber-800"
            >
              <AlertTriangle className="h-2.5 w-2.5" />
              Scope
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleScoreExpand();
          }}
          className={cn(
            "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums transition-colors",
            item.confidence.tier === "HIGH"
              ? "border-slate-300 bg-slate-900 text-white hover:bg-slate-800"
              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
          )}
          title="Inspect deterministic confidence breakdown"
        >
          {item.confidence.score}%
          <ChevronDown
            className={cn(
              "h-3 w-3 transition-transform",
              isScoreExpanded && "rotate-180"
            )}
          />
        </button>
      </div>

      {/* Topic */}
      <div className="mt-2 flex items-start justify-between gap-2">
        <h3 className="min-w-0 break-words text-sm font-semibold tracking-tight text-slate-900">
          {item.topic}
        </h3>
        {isMarked && (
          <Badge variant="verified" className="shrink-0">
            Marked
          </Badge>
        )}
      </div>

      {/* Compact Verbatim Diff */}
      <div className="mt-2 space-y-1.5 text-xs leading-snug">
        <div className="rounded bg-slate-50 px-2 py-1.5 text-slate-700">
          <span className="mr-1.5 font-mono text-[10px] font-semibold text-slate-400">
            D1 · {item.grounding1.citation}
          </span>
          <span className="line-clamp-2">&ldquo;{item.claim1}&rdquo;</span>
        </div>
        <div className="rounded bg-slate-50 px-2 py-1.5 text-slate-700">
          <span className="mr-1.5 font-mono text-[10px] font-semibold text-slate-400">
            D2 · {item.grounding2.citation}
          </span>
          <span className="line-clamp-2">&ldquo;{item.claim2}&rdquo;</span>
        </div>
      </div>

      {/* 1-line summary */}
      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-500">
        {item.explanation}
      </p>

      {/* Expandable 5-bar confidence formula */}
      {isScoreExpanded && (
        <div className="mt-3" onClick={(e) => e.stopPropagation()}>
          <ScoreBreakdown confidence={item.confidence} compact />
        </div>
      )}

      {/* Quiet Triage Row: one primary action + quiet dismiss + Why X%? */}
      <div
        className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant={isMarked ? "default" : "outline"}
            size="xs"
            onClick={onToggleMark}
            className={cn(isMarked && "bg-emerald-700 hover:bg-emerald-800")}
          >
            {isMarked ? (
              <>
                <BookmarkCheck className="h-3.5 w-3.5" />
                Marked
              </>
            ) : (
              <>
                <Bookmark className="h-3.5 w-3.5" />
                Mark
              </>
            )}
          </Button>
          <button
            type="button"
            onClick={onToggleDismiss}
            aria-label="Dismiss finding from active worklist"
            title="Dismiss from active worklist"
            className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleScoreExpand}
          className="text-[11px] font-medium text-slate-500 transition-colors hover:text-slate-900"
        >
          {isScoreExpanded ? "Hide math" : `Why ${item.confidence.score}%?`}
        </button>
      </div>
    </div>
  );
}
