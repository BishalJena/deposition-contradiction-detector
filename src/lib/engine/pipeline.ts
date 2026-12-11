import type {
  AnalysisResult,
  AnalyzedContradiction,
  ParsedTranscript,
  SanitizedCandidate,
} from "./types";
import { groundQuote } from "./grounding";
import { computeDeterministicConfidence } from "./confidenceScorer";
import { applyDeterministicGuardrails } from "./classifier";

export function runDeterministicPipeline(params: {
  transcript1: ParsedTranscript;
  transcript2: ParsedTranscript;
  candidates: SanitizedCandidate[];
  mode: "live" | "sample_preview";
  provider: string;
  model: string;
}): AnalysisResult {
  const { transcript1, transcript2, candidates, mode, provider, model } = params;

  const analyzed: AnalyzedContradiction[] = [];
  const seenSpanKeys = new Set<string>();

  for (const cand of candidates) {
    const grounding1 = groundQuote(cand.claim1Quote, transcript1, cand.turnIndex1);
    const grounding2 = groundQuote(cand.claim2Quote, transcript2, cand.turnIndex2);

    // Deduplicate identical grounded span pairs ONLY when on the same turn & same topic
    // (prevents dropping distinct turns whose short quote like "No." matched an earlier turn)
    const spanKey =
      grounding1.startChar >= 0 && grounding2.startChar >= 0
        ? `${grounding1.startChar}:${grounding1.endChar}|${grounding2.startChar}:${grounding2.endChar}|${cand.turnIndex1 ?? ""}:${cand.turnIndex2 ?? ""}`
        : `${cand.claim1Quote.toLowerCase().trim()}|${cand.claim2Quote.toLowerCase().trim()}`;
    if (seenSpanKeys.has(spanKey)) continue;
    seenSpanKeys.add(spanKey);

    const turn1 =
      grounding1.turnIndex !== null
        ? transcript1.turns.find((t) => t.index === grounding1.turnIndex)
        : cand.turnIndex1 !== null
          ? transcript1.turns.find((t) => t.index === cand.turnIndex1)
          : undefined;

    const turn2 =
      grounding2.turnIndex !== null
        ? transcript2.turns.find((t) => t.index === grounding2.turnIndex)
        : cand.turnIndex2 !== null
          ? transcript2.turns.find((t) => t.index === cand.turnIndex2)
          : undefined;

    const claim1 = grounding1.matchedText || cand.claim1Quote;
    const claim2 = grounding2.matchedText || cand.claim2Quote;
    const question1 = turn1?.question ?? "";
    const answer1 = turn1?.answer ?? claim1;
    const question2 = turn2?.question ?? "";
    const answer2 = turn2?.answer ?? claim2;

    // HARD RULE #3: Zero LLM booleans or type labels passed into confidence scoring
    const { confidence, signals } = computeDeterministicConfidence({
      claim1,
      claim2,
      question1,
      answer1,
      question2,
      answer2,
      grounding1,
      grounding2,
    });

    const classification = applyDeterministicGuardrails({
      proposedType: cand.proposedType,
      grounding1,
      grounding2,
      confidence,
      signals,
    });

    analyzed.push({
      id: cand.id,
      type: classification.finalType,
      subtype: classification.subtype,
      topic: cand.topic,
      claim1,
      claim2,
      question1,
      answer1,
      question2,
      answer2,
      grounding1,
      grounding2,
      explanation: cand.explanation,
      inferenceBridge:
        classification.finalType === "INFERENTIAL" ? cand.inferenceBridge : null,
      scopeCaveat: classification.scopeCaveat,
      confidence,
      guardrail: classification.guardrail,
      isQuarantined: classification.isQuarantined,
    });
  }

  // Sort actionable: DIRECT before INFERENTIAL, then highest deterministic confidence first
  const typePriority: Record<string, number> = {
    DIRECT: 0,
    INFERENTIAL: 1,
    FALSE_POSITIVE: 2,
  };

  const actionable = analyzed
    .filter((item) => !item.isQuarantined && item.type !== "FALSE_POSITIVE")
    .sort((a, b) => {
      const pDiff = typePriority[a.type] - typePriority[b.type];
      if (pDiff !== 0) return pDiff;
      return b.confidence.score - a.confidence.score;
    });

  const falsePositives = analyzed
    .filter((item) => !item.isQuarantined && item.type === "FALSE_POSITIVE")
    .sort((a, b) => b.confidence.score - a.confidence.score);

  const quarantined = analyzed.filter((item) => item.isQuarantined);

  const directCount = actionable.filter((a) => a.type === "DIRECT").length;
  const inferentialCount = actionable.filter((a) => a.type === "INFERENTIAL").length;
  const highConfidenceCount = actionable.filter((a) => a.confidence.tier === "HIGH").length;

  return {
    id: `analysis_${Date.now()}`,
    analyzedAt: new Date().toISOString(),
    mode,
    provider,
    model,
    transcript1,
    transcript2,
    actionable,
    falsePositives,
    quarantined,
    stats: {
      totalCandidates: analyzed.length,
      directCount,
      inferentialCount,
      falsePositiveCount: falsePositives.length,
      quarantinedCount: quarantined.length,
      highConfidenceCount,
    },
  };
}
