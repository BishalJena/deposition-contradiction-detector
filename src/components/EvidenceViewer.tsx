"use client";

import React, { useEffect, useRef, useState } from "react";
import type {
  AnalyzedContradiction,
  ContradictionType,
  ParsedTranscript,
  QuoteGrounding,
} from "@/lib/engine/types";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScoreBreakdown } from "@/components/ScoreBreakdown";
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  GitCompareArrows,
  Scale,
  ShieldAlert,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface EvidenceViewerProps {
  selected: AnalyzedContradiction | null;
  transcript1: ParsedTranscript;
  transcript2: ParsedTranscript;
  allFindings: AnalyzedContradiction[];
  onSelectFinding: (id: string) => void;
}

function typeBadgeVariant(type: ContradictionType) {
  if (type === "DIRECT") return "direct" as const;
  if (type === "INFERENTIAL") return "inferential" as const;
  return "falsePositive" as const;
}

function typeDisplayLabel(type: ContradictionType) {
  if (type === "DIRECT") return "Direct Contradiction";
  if (type === "INFERENTIAL") return "Inferential Contradiction";
  return "Filtered False Positive";
}

function highlightClassForType(type: ContradictionType) {
  if (type === "DIRECT")
    return "rounded bg-rose-100/90 px-1 py-0.5 text-rose-950 ring-1 ring-rose-300/70";
  if (type === "INFERENTIAL")
    return "rounded bg-amber-100/90 px-1 py-0.5 text-amber-950 ring-1 ring-amber-300/70";
  return "rounded bg-slate-200/80 px-1 py-0.5 text-slate-900 ring-1 ring-slate-300";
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

function renderHighlightedText(
  fullText: string,
  highlightQuote: string,
  type: ContradictionType,
  matchedText?: string
): React.ReactNode {
  if (!fullText) return fullText;
  const targets = [matchedText, highlightQuote].filter(
    (s): s is string => Boolean(s && s.trim().length >= 2)
  );

  for (const target of targets) {
    // 1. Direct case-insensitive substring match
    const idx = fullText.toLowerCase().indexOf(target.toLowerCase());
    if (idx !== -1) {
      return (
        <>
          {fullText.slice(0, idx)}
          <mark className={cn("font-medium", highlightClassForType(type))}>
            {fullText.slice(idx, idx + target.length)}
          </mark>
          {fullText.slice(idx + target.length)}
        </>
      );
    }

    // 2. Normalized index-mapped match (handles NORMALIZED smart-quotes/em-dashes & collapsed whitespace)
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
            <mark className={cn("font-medium", highlightClassForType(type))}>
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
  if (g.quality === "EXACT") return "Verbatim verified";
  if (g.quality === "NORMALIZED") return "Normalized match";
  if (g.quality === "FUZZY") return "Fuzzy span match";
  return "Unverified";
}

export function EvidenceViewer({
  selected,
  transcript1,
  transcript2,
  allFindings,
  onSelectFinding,
}: EvidenceViewerProps) {
  const [viewMode, setViewMode] = useState<"excerpts" | "full">("excerpts");
  const [activeTranscriptTab, setActiveTranscriptTab] = useState<"t1" | "t2">("t1");
  const activeTurnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (viewMode === "full" && activeTurnRef.current) {
      activeTurnRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [selected?.id, viewMode, activeTranscriptTab]);

  if (!selected) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-10 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400">
          <Scale className="h-5 w-5" />
        </div>
        <h3 className="mt-4 text-sm font-semibold text-slate-900">
          Select a finding to inspect testimony
        </h3>
        <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
          Click any contradiction in the worklist—or press{" "}
          <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px]">
            j
          </kbd>{" "}
          /{" "}
          <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px]">
            k
          </kbd>{" "}
          —to view the exact cited Q&amp;A passages side-by-side with full confidence math.
        </p>
      </div>
    );
  }

  const activeTranscript = activeTranscriptTab === "t1" ? transcript1 : transcript2;
  const activeGrounding =
    activeTranscriptTab === "t1" ? selected.grounding1 : selected.grounding2;

  return (
    <div className="flex h-full flex-col bg-white">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-3.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={typeBadgeVariant(selected.type)}>
              {typeDisplayLabel(selected.type)}
            </Badge>
            <span className="font-mono text-xs font-semibold tabular-nums text-slate-800">
              {selected.confidence.score}% · {selected.confidence.tier}
            </span>
            {selected.guardrail?.applied && (
              <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                Guardrail: {selected.guardrail.rule}
              </span>
            )}
          </div>
          <h2 className="mt-1 truncate text-base font-semibold tracking-tight text-slate-950">
            {selected.topic}
          </h2>
        </div>

        <Tabs
          value={viewMode}
          onValueChange={(v) => setViewMode(v as "excerpts" | "full")}
        >
          <TabsList>
            <TabsTrigger value="excerpts" className="gap-1.5">
              <GitCompareArrows className="h-3.5 w-3.5" />
              Cited Excerpts
            </TabsTrigger>
            <TabsTrigger value="full" className="gap-1.5">
              <FileText className="h-3.5 w-3.5" />
              Full Transcripts
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-6 py-5">
        {viewMode === "excerpts" ? (
          <div className="mx-auto max-w-[74ch] space-y-5">
            {/* Deposition 1 Excerpt */}
            <ExcerptCard
              title={transcript1.label}
              depositionDate={transcript1.depositionDate}
              question={selected.question1}
              answer={selected.answer1}
              quote={selected.claim1}
              grounding={selected.grounding1}
              type={selected.type}
              accentBorder={
                selected.type === "DIRECT"
                  ? "border-l-rose-500"
                  : selected.type === "INFERENTIAL"
                    ? "border-l-amber-500"
                    : "border-l-slate-400"
              }
            />

            {/* Deposition 2 Excerpt */}
            <ExcerptCard
              title={transcript2.label}
              depositionDate={transcript2.depositionDate}
              question={selected.question2}
              answer={selected.answer2}
              quote={selected.claim2}
              grounding={selected.grounding2}
              type={selected.type}
              accentBorder={
                selected.type === "DIRECT"
                  ? "border-l-rose-500"
                  : selected.type === "INFERENTIAL"
                    ? "border-l-amber-500"
                    : "border-l-slate-400"
              }
            />

            {/* Legal Analysis & Cross-Examination Notes */}
            <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Legal Analysis
              </div>
              <p className="text-sm leading-relaxed text-slate-800">{selected.explanation}</p>

              {selected.inferenceBridge && (
                <div className="rounded-md border border-amber-200/80 bg-amber-50/60 p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
                    Cross-Examination Foundation (Logical Bridge)
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-amber-950">
                    {selected.inferenceBridge}
                  </p>
                </div>
              )}

              {selected.scopeCaveat && (
                <div className="flex items-start gap-2 rounded-md border border-amber-200/80 bg-amber-50/40 p-3 text-xs text-amber-950">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <div>
                    <span className="font-semibold">Question Scope Note: </span>
                    {selected.scopeCaveat}
                  </div>
                </div>
              )}

              {selected.guardrail?.applied && (
                <div className="flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                  <div>
                    <span className="font-semibold">
                      Deterministic Override ({selected.guardrail.fromType} →{" "}
                      {selected.guardrail.toType}):{" "}
                    </span>
                    {selected.guardrail.reason}
                  </div>
                </div>
              )}
            </div>

            {/* Full 5-Factor Confidence Breakdown */}
            <ScoreBreakdown confidence={selected.confidence} />
          </div>
        ) : (
          <div className="mx-auto max-w-[78ch] space-y-4">
            {/* Switch between Deposition 1 and Deposition 2 */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Select deposition transcript"
                className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTranscriptTab === "t1"}
                  onClick={() => setActiveTranscriptTab("t1")}
                  className={cn(
                    "rounded px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900",
                    activeTranscriptTab === "t1"
                      ? "bg-white text-slate-950 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  {transcript1.label} ({selected.grounding1.citation})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTranscriptTab === "t2"}
                  onClick={() => setActiveTranscriptTab("t2")}
                  className={cn(
                    "rounded px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900",
                    activeTranscriptTab === "t2"
                      ? "bg-white text-slate-950 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  {transcript2.label} ({selected.grounding2.citation})
                </button>
              </div>
              <span className="font-mono text-[11px] text-slate-400">
                Format: {activeTranscript.format} · {activeTranscript.turns.length} turns
              </span>
            </div>

            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
              {activeTranscript.turns.map((turn) => {
                const isSelectedTurn = activeGrounding.turnIndex === turn.index;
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
                      "px-5 py-4 transition-colors",
                      isSelectedTurn && "animate-highlight-flash bg-slate-50/90",
                      turn.role === "non_testimony" && "bg-slate-50/50 text-slate-400"
                    )}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-medium text-slate-400">
                        {turn.label} · L{turn.startLine}
                        {turn.endLine !== turn.startLine ? `–${turn.endLine}` : ""}
                      </span>
                      {turnFindings.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {turnFindings.map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => onSelectFinding(f.id)}
                              className={cn(
                                "rounded border px-1.5 py-0.5 text-[10px] font-medium transition-opacity hover:opacity-80",
                                f.type === "DIRECT"
                                  ? "border-rose-200 bg-rose-50 text-rose-800"
                                  : f.type === "INFERENTIAL"
                                    ? "border-amber-200 bg-amber-50 text-amber-800"
                                    : "border-slate-200 bg-slate-100 text-slate-600"
                              )}
                            >
                              {f.topic} ({f.confidence.score}%)
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {turn.question && (
                      <p className="mb-1.5 font-serif text-[14.5px] leading-relaxed text-slate-500">
                        <span className="mr-1.5 font-mono text-xs font-semibold text-slate-400">
                          Q.
                        </span>
                        {turn.question}
                      </p>
                    )}

                    <p className="font-serif text-[15px] leading-[1.65] text-slate-900">
                      {turn.role === "qa" && (
                        <span className="mr-1.5 font-mono text-xs font-semibold text-slate-500">
                          A.
                        </span>
                      )}
                      {isSelectedTurn
                        ? renderHighlightedText(
                            turn.answer,
                            activeTranscriptTab === "t1" ? selected.claim1 : selected.claim2,
                            selected.type,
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

interface ExcerptCardProps {
  title: string;
  depositionDate: string | null;
  question: string;
  answer: string;
  quote: string;
  grounding: QuoteGrounding;
  type: ContradictionType;
  accentBorder: string;
}

function ExcerptCard({
  title,
  depositionDate,
  question,
  answer,
  quote,
  grounding,
  type,
  accentBorder,
}: ExcerptCardProps) {
  return (
    <div
      className={cn(
        "rounded-lg border border-slate-200 border-l-[3px] bg-white p-4 shadow-sm",
        accentBorder
      )}
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-900">{title}</span>
          {depositionDate && !title.includes(depositionDate) && (
            <span className="text-xs text-slate-400">· {depositionDate}</span>
          )}
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] text-slate-500">
          <span>{grounding.citation}</span>
          <span className="inline-flex items-center gap-1 text-emerald-700">
            <CheckCircle2 className="h-3 w-3" />
            {groundingLabel(grounding)}
          </span>
        </div>
      </div>

      {question && (
        <p className="mb-2 font-serif text-[14px] leading-relaxed text-slate-500">
          <span className="mr-1.5 font-mono text-[11px] font-semibold uppercase text-slate-400">
            Q:
          </span>
          {question}
        </p>
      )}

      <p className="font-serif text-[15.5px] leading-[1.68] text-slate-900">
        <span className="mr-1.5 font-mono text-[11px] font-semibold uppercase text-slate-500">
          A:
        </span>
        {renderHighlightedText(answer, quote, type, grounding.matchedText)}
      </p>
    </div>
  );
}
