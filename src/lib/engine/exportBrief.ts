import type { AnalysisResult, AnalyzedContradiction } from "./types";

export function generateImpeachmentBriefMarkdown(
  result: AnalysisResult,
  markedIds: Set<string>,
  dismissedIds: Set<string>
): string {
  const witness =
    result.transcript1.witnessName ?? result.transcript2.witnessName ?? "Deponent";
  const date1 = result.transcript1.depositionDate ?? result.transcript1.label;
  const date2 = result.transcript2.depositionDate ?? result.transcript2.label;

  // If the lawyer explicitly marked items, export only marked items; otherwise export all non-dismissed actionable items
  const selected: AnalyzedContradiction[] =
    markedIds.size > 0
      ? result.actionable.filter((item) => markedIds.has(item.id))
      : result.actionable.filter((item) => !dismissedIds.has(item.id));

  const direct = selected.filter((i) => i.type === "DIRECT");
  const inferential = selected.filter((i) => i.type === "INFERENTIAL");

  const lines: string[] = [
    `# Impeachment Preparation Brief — ${witness}`,
    "",
    `- **Deposition 1:** ${date1} (${result.transcript1.turns.length} Q&A turns)`,
    `- **Deposition 2:** ${date2} (${result.transcript2.turns.length} Q&A turns)`,
    `- **Prepared:** ${new Date(result.analyzedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}`,
    `- **Included Contradictions:** ${selected.length} (${direct.length} Direct, ${inferential.length} Inferential)`,
    "",
    "---",
    "",
  ];

  const renderSection = (title: string, items: AnalyzedContradiction[]) => {
    if (items.length === 0) return;
    lines.push(`## ${title}`, "");
    items.forEach((item, idx) => {
      lines.push(
        `### ${idx + 1}. ${item.topic} — ${item.confidence.score}% Confidence (${item.confidence.tier})`,
        ""
      );
      lines.push(`- **${date1} (${item.grounding1.citation}):** "${item.claim1}"`);
      if (item.question1) lines.push(`  - *Question asked:* ${item.question1}`);
      lines.push(`- **${date2} (${item.grounding2.citation}):** "${item.claim2}"`);
      if (item.question2) lines.push(`  - *Question asked:* ${item.question2}`);
      lines.push(`- **Analysis:** ${item.explanation}`);
      if (item.inferenceBridge) {
        lines.push(`- **Cross-Examination Setup (Logical Bridge):** ${item.inferenceBridge}`);
      }
      if (item.scopeCaveat) {
        lines.push(`- **Scope Caveat:** ${item.scopeCaveat}`);
      }
      lines.push(`- **Deterministic Score Formula:** ${item.confidence.summary}`);
      lines.push("");
    });
  };

  renderSection("Direct Contradictions (Immediate Impeachment)", direct);
  renderSection("Inferential Contradictions (Requires Foundation Questions)", inferential);

  lines.push("---", "");
  lines.push(
    `*Audit note: ${result.falsePositives.length} candidate item(s) excluded as false positives (imprecise language or reconciled non-exclusive statements)${
      result.quarantined.length > 0
        ? `, and ${result.quarantined.length} unverified quote(s) quarantined`
        : ""
    }. All confidence scores were computed deterministically from transcript text without LLM score pass-through.*`
  );

  return lines.join("\n");
}
