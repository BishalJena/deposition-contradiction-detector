"use client";

import React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Keyboard } from "lucide-react";

interface ShortcutsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const SHORTCUTS = [
  { keys: ["j", "↓"], label: "Next contradiction" },
  { keys: ["k", "↑"], label: "Previous contradiction" },
  { keys: ["m"], label: "Mark / unmark for impeachment" },
  { keys: ["x"], label: "Dismiss selected finding" },
  { keys: ["e"], label: "Toggle confidence formula breakdown" },
  { keys: ["⌘", "Enter"], label: "Analyze depositions" },
  { keys: ["?"], label: "Toggle keyboard shortcuts" },
];

export function ShortcutsDialog({ open, onOpenChange }: ShortcutsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[380px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-slate-600" />
            Keyboard Shortcuts
          </DialogTitle>
          <DialogDescription>
            Navigate findings rapidly during deposition review.
          </DialogDescription>
        </DialogHeader>
        <div className="divide-y divide-slate-100">
          {SHORTCUTS.map((s) => (
            <div key={s.label} className="flex items-center justify-between py-2 text-xs">
              <span className="text-slate-700">{s.label}</span>
              <div className="flex items-center gap-1">
                {s.keys.map((k) => (
                  <kbd
                    key={k}
                    className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-700"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
