"use client";

import React, { useEffect, useRef, useState } from "react";
import type {
  AnalyzedContradiction,
  ContradictionType,
  ParsedTranscript,
  QuoteGrounding,
} from "@/lib/engine/types";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ScoreBreakdown } from "@/components/ScoreBreakdown";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Bookmark,
  BookmarkCheck,
  Download,
  Keyboard,
  Scale,
  ShieldAlert,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface EvidenceViewerProps {
  selected: AnalyzedContradiction | null;
  transcript1: ParsedTranscript;
  transcript2: ParsedTranscript;
  allFindings: AnalyzedContradiction[];
  elapsedLabel: string | null;
  isMarked: boolean;
  isPromotedFp: boolean;
  isMathExpanded: boolean;
  onToggleMark: (id: string) => void;
  onDismiss: (id: string) => void;
  onTogglePromoteFp: (id: string) => void;
  onToggleMath: () => void;
  onSelectFinding: (id: string) => void;
  markedCount: number;
  hasExportable: boolean;
  isStale: boolean;
  onOpenExport: () => void;
  onOpenShortcuts: () => void;
  isSampleMode: boolean;
}

function normalizeForHighlight(raw: string): { norm: string; map: number[] } {
  let norm = "";
  const map: number[] = [];
  let lastSpace = true;
  for (let i = 0; i < raw.length; i++) {
    let ch = raw[i];
    if (ch === "\u2018" || ch === "\u2019") ch = "'";
    else if (ch === "\u201C" || ch === "\u201D") ch = '"';
    else if (ch === "\u2013" || ch === "\u2014") ch = "-";
    else ch = ch.normalize("NFKC").toLowerCase();

    if (/\s/.test(ch)) {
      if (!lastSpace) {
        norm += " ";
        map.push(i);
        lastSpace = true;
      }
    } else {
      for (let j = 0; j < ch.length; j++) {
        norm += ch[j];
        map.push(i);
      }
      lastSpace = false;
    }
  }
  return { norm: norm.trimEnd(), map };
}

function highlightClassForType(type: ContradictionType, isPromoted: boolean) {
  if (type === "DIRECT") {
    return "rounded-[4px] bg-[#FFE4E6]/90 px-1 py-0.5 text-[#0B1220] decoration-[#BE123C]/40";
  }
  if (type === "INFERENTIAL" || isPromoted) {
    return "rounded-[4px] bg-[#FEF3C7]/95 px-1 py-0.5 text-[#0B1220]";
  }
  return "rounded-[4px] bg-slate-200/80 px-1 py-0.5 text-slate-900";
}

function renderHighlightedText(
  fullText: string,
  highlightQuote: string,
  type: ContradictionType,
  isPromoted: boolean,
  matchedText?: string
): React.ReactNode {
  if (!fullText) return fullText;
  const targets = [matchedText, highlightQuote].filter(
    (s): s is string => Boolean(s && s.trim().length >= 2)
  );

  for (const target of targets) {
    const idx = fullText.toLowerCase().indexOf(target.toLowerCase());
    if (idx !== -1) {
      return (
        <>
          {fullText.slice(0, idx)}
          <mark className={cn("font-normal", highlightClassForType(type, isPromoted))}>
            {fullText.slice(idx, idx + target.length)}
          </mark>
          {fullText.slice(idx + target.length)}
        </>
      );
    }

    const { norm: normFull, map } = normalizeForHighlight(fullText);
    const { norm: normTarget } = normalizeForHighlight(target);
    if (normTarget.length >= 2) {
      const nIdx = normFull.indexOf(normTarget);
      if (nIdx !== -1 && nIdx + normTarget.length - 1 < map.length) {
        const start = map[nIdx];
        const end = map[nIdx + normTarget.length - 1] + 1;
        return (
          <>
            {fullText.slice(0, start)}
            <mark className={cn("font-normal", highlightClassForType(type, isPromoted))}>
              {fullText.slice(start, end)}
            </mark>
            {fullText.slice(end)}
          </>
        );
      }
    }
  }

  return fullText;
}

function groundingLabel(g: QuoteGrounding): string {
  if (g.quality === "EXACT") return "Verbatim";
  if (g.quality === "NORMALIZED") return "Normalized";
  if (g.quality === "FUZZY") return "Fuzzy match";
  return "Unverified";
}

export function EvidenceViewer({
  selected,
  transcript1,
  transcript2,
  allFindings,
  elapsedLabel,
  isMarked,
  isPromotedFp,
  isMathExpanded,
  onToggleMark,
  onDismiss,
  onTogglePromoteFp,
  onToggleMath,
  onSelectFinding,
  markedCount,
  hasExportable,
  isStale,
  onOpenExport,
  onOpenShortcuts,
  isSampleMode,
}: EvidenceViewerProps) {
  const [viewMode, setViewMode] = useState<"compare" | "full">("compare");
  const [activeTranscriptTab, setActiveTranscriptTab] = useState<"t1" | "t2">("t1");
  const activeTurnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (viewMode === "full" && activeTurnRef.current) {
      activeTurnRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [selected?.id, viewMode, activeTranscriptTab]);

  const activeTranscript = activeTranscriptTab === "t1" ? transcript1 : transcript2;
  const activeGrounding =
    selected ? (activeTranscriptTab === "t1" ? selected.grounding1 : selected.grounding2) : null;

  const isSuppressedFp = selected?.type === "FALSE_POSITIVE" && !isPromotedFp;

  const semanticDot =
    selected?.type === "DIRECT"
      ? "bg-[#BE123C]"
      : selected?.type === "INFERENTIAL" || isPromotedFp
        ? "bg-[#B45309]"
        : "bg-slate-400";

  const semanticText =
    selected?.type === "DIRECT"
      ? "text-[#BE123C]"
      : selected?.type === "INFERENTIAL" || isPromotedFp
        ? "text-[#B45309]"
        : "text-slate-500";

  const semanticTopBorder =
    selected?.type === "DIRECT"
      ? "border-t-[#BE123C]"
      : selected?.type === "INFERENTIAL" || isPromotedFp
        ? "border-t-[#B45309]"
        : "border-t-slate-400";

  const typeLabel = !selected
    ? ""
    : isPromotedFp
      ? "Promoted for Review"
      : selected.type === "DIRECT"
        ? "Direct Contradiction"
        : selected.type === "INFERENTIAL"
          ? "Inferential Contradiction"
          : "Suppressed False Positive";

  return (
    <div className="flex h-full flex-col bg-white">
      {/* Translucent Floating Document Toolbar (Apple §12 — ONE primary CTA) */}
      <header className="glass-toolbar sticky top-0 z-10 flex h-[54px] shrink-0 items-center justify-between gap-3 border-b border-[#EEF0F3] px-6">
        <div className="flex items-center gap-3">
          <div
            role="tablist"
            aria-label="Document view mode"
            className="inline-flex rounded-lg bg-[#F2F3F5] p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "compare"}
              onClick={() => setViewMode("compare")}
              className={cn(
                "pressable rounded-md px-3 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1220]",
                viewMode === "compare"
                  ? "bg-white font-semibold text-[#0B1220] shadow-[0_1px_2px_rgba(11,18,32,0.08)]"
                  : "font-medium text-slate-600 hover:text-[#0B1220]"
              )}
            >
              Compare
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "full"}
              onClick={() => setViewMode("full")}
              className={cn(
                "pressable rounded-md px-3 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1220]",
                viewMode === "full"
                  ? "bg-white font-semibold text-[#0B1220] shadow-[0_1px_2px_rgba(11,18,32,0.08)]"
                  : "font-medium text-slate-600 hover:text-[#0B1220]"
              )}
            >
              Full Transcripts
            </button>
          </div>

          {isSampleMode && (
            <span className="hidden rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 md:inline-flex">
              Offline Sample Preview
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenShortcuts}
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
            className="pressable hidden items-center gap-1.5 rounded-lg border border-[#EEF0F3] bg-[#F8F9FB] px-2.5 py-1 font-mono text-[11px] text-slate-400 hover:text-slate-700 sm:inline-flex"
          >
            <Keyboard className="h-3 w-3" />
            <span>j / k</span>
          </button>

          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Button
                  type="button"
                  size="sm"
                  disabled={!hasExportable}
                  onClick={onOpenExport}
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Brief
                  {markedCount > 0 && (
                    <span className="ml-0.5 rounded bg-white/20 px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums">
                      {markedCount}
                    </span>
                  )}
                </Button>
              </span>
            </TooltipTrigger>
            {!hasExportable && (
              <TooltipContent>
                {isStale
                  ? "Re-analyze modified transcripts before exporting"
                  : "No active actionable contradictions to export"}
              </TooltipContent>
            )}
          </Tooltip>
        </div>
      </header>

      {/* Main Scrollable Editorial Surface */}
      <div className="flex-1 overflow-y-auto px-6 py-7 sm:px-10">
        {!selected ? (
          <div className="flex h-full flex-col items-center justify-center py-16 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-200 bg-[#F8F9FB] text-slate-400">
              <Scale className="h-5 w-5" />
            </div>
            <h3 className="mt-4 text-sm font-semibold text-[#0B1220]">
              Select a contradiction to inspect testimony
            </h3>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
              Choose any item in the sidebar or press{" "}
              <kbd className="rounded border border-slate-200 bg-[#F8F9FB] px-1.5 py-0.5 font-mono text-[10px]">
                j
              </kbd>{" "}
              /{" "}
              <kbd className="rounded border border-slate-200 bg-[#F8F9FB] px-1.5 py-0.5 font-mono text-[10px]">
                k
              </kbd>{" "}
              to compare both sworn depositions side-by-side.
            </p>
          </div>
        ) : viewMode === "compare" ? (
          <div className="mx-auto max-w-[880px] space-y-7">
            {/* TIER 1: Hero Finding Header + Single-Location Triage */}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className={cn("h-2 w-2 rounded-full", semanticDot)} />
                  <span className={cn("font-semibold", semanticText)}>{typeLabel}</span>
                  {elapsedLabel && (
                    <span className="text-slate-400">· Sworn {elapsedLabel} apart</span>
                  )}
                  {selected.guardrail?.applied && (
                    <span className="rounded-md bg-[#F2F3F5] px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                      {selected.guardrail.rule}
                    </span>
                  )}
                </div>
                <h1 className="text-[24px] font-semibold leading-[1.18] tracking-[-0.025em] text-[#0B1220] sm:text-[26px]">
                  {selected.topic}
                </h1>
              </div>

              {/* Action Controls: Context-aware for Actionable vs Suppressed FP */}
              <div className="flex items-center gap-2">
                {selected.type === "FALSE_POSITIVE" ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onTogglePromoteFp(selected.id)}
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" />
                    {isPromotedFp ? "Return to filtered" : "Promote to review"}
                  </Button>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant={isMarked ? "default" : "outline"}
                      size="sm"
                      onClick={() => onToggleMark(selected.id)}
                      className={cn(
                        isMarked &&
                          "border-emerald-200 bg-emerald-50 text-emerald-800 shadow-none hover:bg-emerald-100/80"
                      )}
                    >
                      {isMarked ? (
                        <>
                          <BookmarkCheck className="h-3.5 w-3.5 text-emerald-700" />
                          Marked for brief
                        </>
                      ) : (
                        <>
                          <Bookmark className="h-3.5 w-3.5" />
                          Mark for brief
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => onDismiss(selected.id)}
                    >
                      Dismiss
                    </Button>
                  </>
                )}
              </div>
            </div>

            {/* TIER 2: Unmistakable Side-by-Side Comparison (01 Earlier vs. 02 Later) */}
            <section aria-label="Side-by-side sworn testimony comparison">
              <div className="relative grid grid-cols-1 overflow-hidden rounded-2xl border border-slate-200/90 md:grid-cols-2">
                {/* Clean centered circular directional connector on the vertical divider (zero header overlap) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 top-1/2 z-10 hidden h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400 shadow-sm md:flex"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                </div>

                {/* COLUMN 01 — EARLIER BASELINE (Calm recessed cool paper) */}
                <div className="flex flex-col gap-4 border-b border-slate-200/80 bg-[#F9FAFB] p-6 md:border-b-0 md:border-r md:pr-9">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-700">
                        01 · Earlier
                      </span>
                      <span className="text-xs font-semibold text-[#0B1220]">
                        {transcript1.depositionDate ?? transcript1.label}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400">
                      {selected.grounding1.citation}
                      <BadgeCheck
                        aria-label={groundingLabel(selected.grounding1)}
                        className="h-3.5 w-3.5 text-emerald-600"
                      />
                    </span>
                  </div>

                  {selected.question1 && (
                    <div className="flex gap-3">
                      <span className="w-6 shrink-0 pt-0.5 font-mono text-[10px] text-slate-400">
                        {selected.grounding1.startLine > 1
                          ? `L${selected.grounding1.startLine - 1}`
                          : "Q"}
                      </span>
                      <p className="font-serif text-[14px] italic leading-[1.58] text-slate-500">
                        Q. {selected.question1}
                      </p>
                    </div>
                  )}

                  <div className="flex gap-3">
                    <span className="w-6 shrink-0 pt-1 font-mono text-[10px] text-slate-400">
                      {selected.grounding1.startLine > 0 ? `L${selected.grounding1.startLine}` : "A"}
                    </span>
                    <p className="font-serif text-[16px] leading-[1.68] text-[#0B1220]">
                      <span className="mr-1.5 font-sans text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        A.
                      </span>
                      {renderHighlightedText(
                        selected.answer1,
                        selected.claim1,
                        selected.type,
                        isPromotedFp,
                        selected.grounding1.matchedText
                      )}
                    </p>
                  </div>
                </div>

                {/* COLUMN 02 — LATER TESTIMONY (Pure white + semantic top bar) */}
                <div
                  className={cn(
                    "flex flex-col gap-4 border-t-[2px] bg-white p-6 md:pl-9",
                    semanticTopBorder
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide",
                          selected.type === "DIRECT"
                            ? "bg-[#FFF1F2] text-[#BE123C]"
                            : selected.type === "INFERENTIAL" || isPromotedFp
                              ? "bg-[#FFFBEB] text-[#B45309]"
                              : "bg-slate-100 text-slate-600"
                        )}
                      >
                        02 · Later
                      </span>
                      <span className="text-xs font-semibold text-[#0B1220]">
                        {transcript2.depositionDate ?? transcript2.label}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400">
                      {selected.grounding2.citation}
                      <BadgeCheck
                        aria-label={groundingLabel(selected.grounding2)}
                        className="h-3.5 w-3.5 text-emerald-600"
                      />
                    </span>
                  </div>

                  {selected.question2 && (
                    <div className="flex gap-3">
                      <span className="w-6 shrink-0 pt-0.5 font-mono text-[10px] text-slate-400">
                        {selected.grounding2.startLine > 1
                          ? `L${selected.grounding2.startLine - 1}`
                          : "Q"}
                      </span>
                      <p className="font-serif text-[14px] italic leading-[1.58] text-slate-500">
                        Q. {selected.question2}
                      </p>
                    </div>
                  )}

                  <div className="flex gap-3">
                    <span className="w-6 shrink-0 pt-1 font-mono text-[10px] text-slate-400">
                      {selected.grounding2.startLine > 0 ? `L${selected.grounding2.startLine}` : "A"}
                    </span>
                    <p className="font-serif text-[16px] leading-[1.68] text-[#0B1220]">
                      <span className="mr-1.5 font-sans text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        A.
                      </span>
                      {renderHighlightedText(
                        selected.answer2,
                        selected.claim2,
                        selected.type,
                        isPromotedFp,
                        selected.grounding2.matchedText
                      )}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* TIER 3: Synthesis (Sans-serif editorial hierarchy distinct from serif testimony) */}
            <section aria-label="Legal analysis" className="space-y-3.5">
              <div className="space-y-1.5">
                <h2 className="text-[10px] font-semibold uppercase tracking-[0.09em] text-slate-400">
                  {isSuppressedFp ? "Why this was filtered out" : "Impeachment Summary"}
                </h2>
                <p className="text-[14px] leading-[1.65] text-slate-700">
                  {selected.explanation}
                </p>
              </div>

              {selected.inferenceBridge && !isSuppressedFp && (
                <div className="rounded-xl border border-[#FEF3C7] bg-[#FFFBEB] px-4 py-3.5">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.09em] text-[#B45309]">
                    Cross-Examination Bridge
                  </div>
                  <p className="mt-1 text-[13px] leading-[1.6] text-[#0B1220]">
                    {selected.inferenceBridge}
                  </p>
                </div>
              )}

              {selected.scopeCaveat && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200/70 bg-amber-50/40 px-4 py-3 text-xs leading-relaxed text-amber-950">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B45309]" />
                  <div>
                    <span className="font-semibold">Question Scope Note: </span>
                    {selected.scopeCaveat}
                  </div>
                </div>
              )}

              {selected.guardrail?.applied && (
                <div className="flex items-start gap-2.5 rounded-xl border border-slate-200/80 bg-[#F8F9FB] px-4 py-3 text-xs leading-relaxed text-slate-600">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <div>
                    <span className="font-semibold text-[#0B1220]">
                      Deterministic Guardrail ({selected.guardrail.fromType} →{" "}
                      {selected.guardrail.toType}):{" "}
                    </span>
                    {selected.guardrail.reason}
                  </div>
                </div>
              )}
            </section>

            {/* TIER 4: Audit — Single Progressive-Disclosure Confidence Module */}
            <ScoreBreakdown
              confidence={selected.confidence}
              expanded={isMathExpanded}
              onToggleExpand={onToggleMath}
            />
          </div>
        ) : (
          /* FULL TRANSCRIPTS VIEW */
          <div className="mx-auto max-w-[780px] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Choose deposition transcript"
                className="inline-flex rounded-lg bg-[#F2F3F5] p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTranscriptTab === "t1"}
                  onClick={() => setActiveTranscriptTab("t1")}
                  className={cn(
                    "pressable rounded-md px-3 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1220]",
                    activeTranscriptTab === "t1"
                      ? "bg-white font-semibold text-[#0B1220] shadow-[0_1px_2px_rgba(11,18,32,0.08)]"
                      : "font-medium text-slate-600 hover:text-[#0B1220]"
                  )}
                >
                  01 · {transcript1.depositionDate ?? transcript1.label} ({selected.grounding1.citation})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTranscriptTab === "t2"}
                  onClick={() => setActiveTranscriptTab("t2")}
                  className={cn(
                    "pressable rounded-md px-3 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1220]",
                    activeTranscriptTab === "t2"
                      ? "bg-white font-semibold text-[#0B1220] shadow-[0_1px_2px_rgba(11,18,32,0.08)]"
                      : "font-medium text-slate-600 hover:text-[#0B1220]"
                  )}
                >
                  02 · {transcript2.depositionDate ?? transcript2.label} ({selected.grounding2.citation})
                </button>
              </div>
              <span className="font-mono text-[11px] text-slate-400">
                {activeTranscript.format} ·{" "}
                {activeTranscript.turns.filter((t) => t.role !== "non_testimony").length} turns
              </span>
            </div>

            <div className="divide-y divide-[#EEF0F3] rounded-2xl border border-slate-200/90 bg-white">
              {activeTranscript.turns.map((turn) => {
                const isSelectedTurn = activeGrounding?.turnIndex === turn.index;
                const turnFindings = allFindings.filter((f) =>
                  activeTranscriptTab === "t1"
                    ? f.grounding1.turnIndex === turn.index
                    : f.grounding2.turnIndex === turn.index
                );

                return (
                  <div
                    key={turn.index}
                    ref={isSelectedTurn ? activeTurnRef : undefined}
                    className={cn(
                      "px-6 py-4",
                      isSelectedTurn && "bg-[#F8F9FB]",
                      turn.role === "non_testimony" && "bg-slate-50/50 text-slate-400"
                    )}
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-medium text-slate-400">
                        {turn.label} · L{turn.startLine}
                        {turn.endLine !== turn.startLine ? `–${turn.endLine}` : ""}
                      </span>
                      {turnFindings.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {turnFindings.map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => onSelectFinding(f.id)}
                              className={cn(
                                "pressable rounded-md border px-2 py-0.5 text-[10px] font-medium",
                                f.type === "DIRECT"
                                  ? "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]"
                                  : f.type === "INFERENTIAL"
                                    ? "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]"
                                    : "border-slate-200 bg-slate-100 text-slate-600"
                              )}
                            >
                              {f.topic} · {f.confidence.score}%
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {turn.question && (
                      <p className="mb-2 font-serif text-[14px] italic leading-relaxed text-slate-500">
                        Q. {turn.question}
                      </p>
                    )}

                    <p className="font-serif text-[15.5px] leading-[1.68] text-[#0B1220]">
                      {turn.role === "qa" && (
                        <span className="mr-1.5 font-sans text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          A.
                        </span>
                      )}
                      {isSelectedTurn && activeGrounding
                        ? renderHighlightedText(
                            turn.answer,
                            activeTranscriptTab === "t1" ? selected.claim1 : selected.claim2,
                            selected.type,
                            isPromotedFp,
                            activeGrounding.matchedText
                          )
                        : turn.answer}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
