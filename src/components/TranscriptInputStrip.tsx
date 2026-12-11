"use client";

import React, { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ChevronDown, ChevronRight, FileUp, Play, Sparkles } from "lucide-react";

interface TranscriptInputStripProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label1: string;
  label2: string;
  transcript1: string;
  transcript2: string;
  onLabel1Change: (v: string) => void;
  onLabel2Change: (v: string) => void;
  onTranscript1Change: (v: string) => void;
  onTranscript2Change: (v: string) => void;
  onAnalyze: () => void;
  isAnalyzing: boolean;
  isStale: boolean;
}

function countWords(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

export function TranscriptInputStrip({
  open,
  onOpenChange,
  label1,
  label2,
  transcript1,
  transcript2,
  onLabel1Change,
  onLabel2Change,
  onTranscript1Change,
  onTranscript2Change,
  onAnalyze,
  isAnalyzing,
  isStale,
}: TranscriptInputStripProps) {
  const file1Ref = useRef<HTMLInputElement | null>(null);
  const file2Ref = useRef<HTMLInputElement | null>(null);

  const handleFileUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    setText: (v: string) => void,
    setLabel: (v: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setText(reader.result);
        setLabel(file.name.replace(/\.(txt|md)$/i, ""));
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const w1 = countWords(transcript1);
  const w2 = countWords(transcript2);

  return (
    <div className="no-print border-b border-slate-200 bg-white">
      {/* Compact collapsed bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2">
        <button
          type="button"
          onClick={() => onOpenChange(!open)}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 transition-colors hover:text-slate-950"
        >
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
          )}
          <span>Source Depositions</span>
          <span className="font-normal text-slate-400 tabular-nums">
            {label1} ({w1} words) · {label2} ({w2} words)
          </span>
          {isStale && (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
              Modified
            </span>
          )}
        </button>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => onOpenChange(!open)}
          >
            {open ? "Hide transcripts" : "Edit / Upload"}
          </Button>
          <Button
            type="button"
            size="xs"
            onClick={onAnalyze}
            disabled={isAnalyzing || !transcript1.trim() || !transcript2.trim()}
          >
            {isAnalyzing ? (
              <>
                <Sparkles className="h-3.5 w-3.5 animate-pulse" />
                Analyzing…
              </>
            ) : (
              <>
                <Play className="h-3 w-3" />
                {isStale ? "Re-analyze" : "Analyze Depositions"}
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Expandable two-column deposition editor */}
      {open && (
        <div className="grid grid-cols-1 gap-4 border-t border-slate-100 bg-slate-50/70 px-5 py-4 md:grid-cols-2">
          {/* Deposition 1 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Input
                value={label1}
                onChange={(e) => onLabel1Change(e.target.value)}
                aria-label="Deposition 1 label"
                placeholder="Deposition 1 label (e.g. March 14, 2023)"
                className="h-8 text-xs font-medium"
              />
              <input
                ref={file1Ref}
                type="file"
                accept=".txt,.md,text/plain"
                className="hidden"
                onChange={(e) => handleFileUpload(e, onTranscript1Change, onLabel1Change)}
              />
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => file1Ref.current?.click()}
              >
                <FileUp className="h-3.5 w-3.5" />
                Upload
              </Button>
            </div>
            <Textarea
              value={transcript1}
              onChange={(e) => onTranscript1Change(e.target.value)}
              placeholder="Paste earlier deposition transcript (Q:/A:, Q./A., numbered court-reporter lines, or plain text)..."
              className="min-h-[210px] resize-y bg-white font-serif text-[13.5px] leading-relaxed"
            />
          </div>

          {/* Deposition 2 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Input
                value={label2}
                onChange={(e) => onLabel2Change(e.target.value)}
                aria-label="Deposition 2 label"
                placeholder="Deposition 2 label (e.g. September 9, 2023)"
                className="h-8 text-xs font-medium"
              />
              <input
                ref={file2Ref}
                type="file"
                accept=".txt,.md,text/plain"
                className="hidden"
                onChange={(e) => handleFileUpload(e, onTranscript2Change, onLabel2Change)}
              />
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => file2Ref.current?.click()}
              >
                <FileUp className="h-3.5 w-3.5" />
                Upload
              </Button>
            </div>
            <Textarea
              value={transcript2}
              onChange={(e) => onTranscript2Change(e.target.value)}
              placeholder="Paste later deposition transcript from the same witness..."
              className="min-h-[210px] resize-y bg-white font-serif text-[13.5px] leading-relaxed"
            />
          </div>
        </div>
      )}
    </div>
  );
}
