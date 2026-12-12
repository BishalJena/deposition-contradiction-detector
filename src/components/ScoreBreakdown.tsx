"use client";

import React from "react";
import type { DeterministicScore } from "@/lib/engine/types";
import { ChevronDown, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

interface ScoreBreakdownProps {
  confidence: DeterministicScore;
  expanded: boolean;
  onToggleExpand: () => void;
}

const SEGMENT_COLORS = [
  "bg-[#0B1220]",
  "bg-slate-600",
  "bg-slate-500",
  "bg-slate-400",
];

function tierCopy(tier: DeterministicScore["tier"]): string {
  if (tier === "HIGH") return "High confidence";
  if (tier === "MEDIUM") return "Medium confidence";
  return "Low confidence";
}

export function ScoreBreakdown({
  confidence,
  expanded,
  onToggleExpand,
}: ScoreBreakdownProps) {
  const positiveSum = confidence.factors.reduce(
    (acc, f) => acc + (f.points > 0 ? f.points : 0),
    0
  );
  const penaltyAbs = confidence.factors.reduce(
    (acc, f) => acc + (f.points < 0 ? Math.abs(f.points) : 0),
    0
  );
  const denom = Math.max(100, positiveSum + penaltyAbs);

  return (
    <section
      aria-label="Deterministic confidence breakdown"
      className="rounded-xl border border-[#EEF0F3] bg-[#F8F9FB] transition-colors"
    >
      <button
        type="button"
        onClick={onToggleExpand}
        aria-expanded={expanded}
        className="pressable flex w-full flex-col gap-3 rounded-xl px-5 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1220]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-[17px] font-semibold tracking-[-0.02em] tabular-nums text-[#0B1220]">
              {confidence.score}%
            </span>
            <span className="text-xs font-medium text-slate-600">
              {tierCopy(confidence.tier)}
            </span>
            <span className="hidden text-xs text-slate-400 sm:inline">
              · Computed strictly from transcript text
            </span>
          </div>

          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0B1220]">
            {expanded ? "Hide math" : "Inspect math"}
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 text-slate-500 transition-transform duration-150",
                expanded && "rotate-180"
              )}
            />
          </span>
        </div>

        {/* 5-segment tactile proportional meter */}
        <div className="flex h-1.5 w-full items-center gap-[3px] overflow-hidden rounded-full bg-slate-200/70">
          {confidence.factors.map((factor, idx) => {
            const magnitude = Math.abs(factor.points);
            if (magnitude === 0) return null;
            const widthPct = Math.max(2, (magnitude / denom) * 100);
            const isPenalty = factor.points < 0;
            return (
              <div
                key={factor.id}
                title={`${factor.name}: ${factor.points > 0 ? `+${factor.points}` : factor.points}`}
                className={cn(
                  "h-full rounded-full",
                  isPenalty ? "bg-rose-600" : SEGMENT_COLORS[idx % SEGMENT_COLORS.length]
                )}
                style={{ width: `${widthPct}%` }}
              />
            );
          })}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-slate-200/70 px-5 pb-4 pt-3.5">
          <div className="space-y-3">
            {confidence.factors.map((factor) => {
              const isPenalty = factor.minPoints < 0;
              const pointsLabel = isPenalty
                ? factor.points === 0
                  ? "0"
                  : `${factor.points}`
                : `+${factor.points} / ${factor.maxPoints}`;

              return (
                <div
                  key={factor.id}
                  className="flex items-start justify-between gap-4 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-semibold text-[#0B1220]">{factor.name}</div>
                    <p className="text-[11px] leading-snug text-slate-500">{factor.detail}</p>
                    {factor.evidence.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {factor.evidence.map((ev, i) => (
                          <span
                            key={i}
                            className="rounded-md border border-slate-200/80 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600"
                          >
                            {ev}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <span
                    className={cn(
                      "shrink-0 font-mono text-xs font-semibold tabular-nums",
                      isPenalty && factor.points < 0
                        ? "text-rose-700"
                        : factor.points > 0
                          ? "text-[#0B1220]"
                          : "text-slate-400"
                    )}
                  >
                    {pointsLabel}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-3 text-[11px]">
            <span className="font-mono tabular-nums text-slate-600">
              Raw {confidence.rawTotal} × {confidence.groundingMultiplier.toFixed(2)} grounding
              {confidence.hardCapApplied !== null
                ? ` · cap ${confidence.hardCapApplied}%`
                : ""}{" "}
              = {confidence.score}%
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Zero LLM score, label, or boolean pass-through
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
