"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { AnalysisResult } from "@/lib/engine/types";
import { generateImpeachmentBriefMarkdown } from "@/lib/engine/exportBrief";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Check, Copy, Download, FileText, Printer } from "lucide-react";

interface BriefExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  result: AnalysisResult | null;
  markedIds: Set<string>;
  dismissedIds: Set<string>;
}

export function BriefExportDialog({
  open,
  onOpenChange,
  result,
  markedIds,
  dismissedIds,
}: BriefExportDialogProps) {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const markdown = useMemo(() => {
    if (!result) return "";
    return generateImpeachmentBriefMarkdown(result, markedIds, dismissedIds);
  }, [result, markedIds, dismissedIds]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = markdown;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    if (!result) return;
    const witness = (
      result.transcript1.witnessName ??
      result.transcript2.witnessName ??
      "deposition"
    )
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-");
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `impeachment-brief-${witness}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const scopeLabel =
    markedIds.size > 0
      ? `Exporting ${markedIds.size} marked contradiction${markedIds.size === 1 ? "" : "s"}`
      : "Exporting all active actionable contradictions";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-slate-600" />
            Impeachment Preparation Brief
          </DialogTitle>
          <DialogDescription>
            {scopeLabel}. Filtered false positives are excluded automatically.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[55vh] overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/80 p-4">
          <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-800">
            {markdown}
          </pre>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.print()}
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </Button>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Markdown
                </>
              )}
            </Button>
            <Button type="button" size="sm" onClick={handleDownload}>
              <Download className="h-3.5 w-3.5" />
              Download .md
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
