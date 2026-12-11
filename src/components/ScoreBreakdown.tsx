"use client";

import React from "react";
import type { DeterministicScore } from "@/lib/engine/types";
import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

interface ScoreBreakdownProps {
  confidence: DeterministicScore;
  compact?: boolean;
}

export function ScoreBreakdown({ confidence, compact = false }: ScoreBreakdownProps) {
  return (
    <div
      className={cn(
        "rounded-lg border border-slate-200/90 bg-slate-50/70",
        compact ? "p-3" : "p-4"
      )}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
          <ShieldCheck className="h-3.5 w-3.5 text-slate-500" />
          Deterministic Confidence Formula
        </div>
        <span className="font-mono text-xs font-semibold tabular-nums text-slate-900">
          {confidence.score}% · {confidence.tier}
        </span>
      </div>

      <div className="space-y-2.5">
        {confidence.factors.map((factor) => {
          const isPenalty = factor.minPoints < 0;
          const pct = isPenalty
            ? Math.min(100, (Math.abs(factor.points) / Math.abs(factor.minPoints)) * 100)
            : factor.maxPoints > 0
              ? Math.min(100, (Math.max(0, factor.points) / factor.maxPoints) * 100)
              : 0;

          const pointsLabel = isPenalty
            ? factor.points === 0
              ? "0"
              : `${factor.points}`
            : `+${factor.points}/${factor.maxPoints}`;

          return (
            <div key={factor.id} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-medium text-slate-800">{factor.name}</span>
                <span
                  className={cn(
                    "font-mono text-[11px] font-semibold tabular-nums",
                    isPenalty && factor.points < 0
                      ? "text-rose-700"
                      : factor.points > 0
                        ? "text-slate-900"
                        : "text-slate-400"
                  )}
                >
                  {pointsLabel}
                </span>
              </div>

              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-300",
                    isPenalty
                      ? factor.points < 0
                        ? "bg-rose-500"
                        : "bg-slate-300"
                      : "bg-slate-800"
                  )}
                  style={{ width: `${pct}%` }}
                />
              </div>

              <p className="text-[11px] leading-snug text-slate-500">{factor.detail}</p>

              {!compact && factor.evidence.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {factor.evidence.map((ev, i) => (
                    <span
                      key={i}
                      className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600"
                    >
                      {ev}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5 text-[11px] text-slate-500">
        <span className="font-mono tabular-nums">
          Raw {confidence.rawTotal} × {confidence.groundingMultiplier.toFixed(2)} grounding
          {confidence.hardCapApplied !== null ? ` · cap ${confidence.hardCapApplied}%` : ""}
        </span>
        <span>Zero LLM score pass-through</span>
      </div>
    </div>
  );
}
