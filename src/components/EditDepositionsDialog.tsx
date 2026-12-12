"use client";

import React, { useMemo, useRef } from "react";
import { parseTranscript } from "@/lib/engine/transcriptParser";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FileUp, Play, ShieldCheck, Sparkles } from "lucide-react";

interface EditDepositionsDialogProps {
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
}

export function EditDepositionsDialog({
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
}: EditDepositionsDialogProps) {
  const file1Ref = useRef<HTMLInputElement | null>(null);
  const file2Ref = useRef<HTMLInputElement | null>(null);

  const meta1 = useMemo(
    () => parseTranscript(transcript1, label1 || "Deposition 1"),
    [transcript1, label1]
  );
  const meta2 = useMemo(
    () => parseTranscript(transcript2, label2 || "Deposition 2"),
    [transcript2, label2]
  );

  const handleUpload = (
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

  const canAnalyze = Boolean(transcript1.trim() && transcript2.trim() && !isAnalyzing);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88vh] max-w-5xl flex-col gap-0 overflow-hidden p-0">
        {/* Header */}
        <DialogHeader className="border-b border-[#EEF0F3] px-6 py-4">
          <DialogTitle>Edit Source Depositions</DialogTitle>
          <DialogDescription>
            Paste or upload two sworn transcripts from the same witness. Auto-detects{" "}
            <code className="font-mono">Q:/A:</code>, court-reporter numbered lines, speaker
            blocks, or plain prose.
          </DialogDescription>
        </DialogHeader>

        {/* Two-column document editors */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto bg-[#F8F9FB] p-6 md:grid-cols-2">
          {/* Deposition 1 */}
          <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-sm">
            <div className="flex items-center justify-between gap-2 border-b border-[#EEF0F3] px-4 py-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-700">
                    01 · Earlier
                  </span>
                  <Input
                    value={label1}
                    onChange={(e) => onLabel1Change(e.target.value)}
                    aria-label="Deposition 1 label"
                    placeholder="Deposition 1 label"
                    className="h-7 border-transparent bg-transparent px-1.5 text-xs font-semibold shadow-none hover:border-slate-200 focus-visible:border-slate-300 focus-visible:bg-white"
                  />
                </div>
                <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                  {meta1.format} · {meta1.turns.filter((t) => t.role !== "non_testimony").length} turns · {meta1.wordCount} words
                </div>
              </div>
              <input
                ref={file1Ref}
                type="file"
                accept=".txt,.md,text/plain"
                className="hidden"
                onChange={(e) => handleUpload(e, onTranscript1Change, onLabel1Change)}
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
              placeholder="Paste earlier sworn deposition transcript..."
              className="min-h-[340px] flex-1 resize-none rounded-none border-0 bg-white p-4 font-serif text-[14px] leading-[1.66] shadow-none focus-visible:ring-0"
            />
          </div>

          {/* Deposition 2 */}
          <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-sm">
            <div className="flex items-center justify-between gap-2 border-b border-[#EEF0F3] px-4 py-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#0B1220] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-white">
                    02 · Later
                  </span>
                  <Input
                    value={label2}
                    onChange={(e) => onLabel2Change(e.target.value)}
                    aria-label="Deposition 2 label"
                    placeholder="Deposition 2 label"
                    className="h-7 border-transparent bg-transparent px-1.5 text-xs font-semibold shadow-none hover:border-slate-200 focus-visible:border-slate-300 focus-visible:bg-white"
                  />
                </div>
                <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                  {meta2.format} · {meta2.turns.filter((t) => t.role !== "non_testimony").length} turns · {meta2.wordCount} words
                </div>
              </div>
              <input
                ref={file2Ref}
                type="file"
                accept=".txt,.md,text/plain"
                className="hidden"
                onChange={(e) => handleUpload(e, onTranscript2Change, onLabel2Change)}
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
              placeholder="Paste later sworn deposition transcript from the same witness..."
              className="min-h-[340px] flex-1 resize-none rounded-none border-0 bg-white p-4 font-serif text-[14px] leading-[1.66] shadow-none focus-visible:ring-0"
            />
          </div>
        </div>

        {/* Footer with ONE primary CTA */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EEF0F3] bg-white px-6 py-3.5">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
            <span>LLM extracts verbatim quotes only · All scoring runs deterministically</span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!canAnalyze}
              onClick={() => {
                onOpenChange(false);
                onAnalyze();
              }}
            >
              {isAnalyzing ? (
                <>
                  <Sparkles className="h-3.5 w-3.5 animate-pulse" />
                  Analyzing…
                </>
              ) : (
                <>
                  <Play className="h-3 w-3" />
                  Analyze Depositions
                  <kbd className="ml-1 rounded bg-white/15 px-1 font-mono text-[10px]">⌘↵</kbd>
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
