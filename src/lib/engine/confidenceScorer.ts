import type {
  ConfidenceTier,
  DeterministicScore,
  QuoteGrounding,
  ScoreFactor,
} from "./types";
import {
  compareTemporalAndNumeric,
  type TemporalNumericComparison,
} from "./temporalAndNumeric";
import {
  computeContentOverlap,
  detectMemoryDecay,
  detectReconciliation,
  detectScopeDefense,
  detectScopeShift,
  extractNamedAnchors,
  findClosedClassOpposition,
  findHedges,
  findTotalizers,
  hasFactualNegation,
  hasUniversalQuantifierViolation,
  type ScopeShiftResult,
} from "./linguistics";

/**
 * Inputs to the deterministic confidence scorer.
 * HARD RULE #3: ZERO LLM classifications, scores, or structural booleans are accepted here.
 * Every single signal (predicate alignment, compossibility, polarity, hedging, temporal/numeric
 * deltas, scope shifts, and grounding) is derived 100% deterministically from the transcript text.
 */
export interface ConfidenceScoringInput {
  claim1: string;
  claim2: string;
  question1: string;
  answer1: string;
  question2: string;
  answer2: string;
  grounding1: QuoteGrounding;
  grounding2: QuoteGrounding;
}

export interface DeterministicSignals {
  temporalNumeric: TemporalNumericComparison;
  hedges1: string[];
  hedges2: string[];
  totalizers1: { unhedged: string[]; hedged: string[] };
  totalizers2: { unhedged: string[]; hedged: string[] };
  hasUnhedgedTotalizer: boolean;
  polarityFlip: boolean;
  quantifierViolation: boolean;
  closedClassOpposition: string | null;
  reconciliationMatch: string | null;
  memoryDecayMatch: string | null;
  scopeDefenseDetected: boolean;
  scopeShift: ScopeShiftResult;
  deterministicSamePredicate: boolean;
  deterministicCompossible: boolean;
  hasNoStructuralConflict: boolean;
  isImpreciseTimeFP: boolean;
  isImpreciseNumFP: boolean;
  isReconciledFP: boolean;
  isUnhedgedSmallNumGap: boolean;
  isBothHedgedWithoutTotalizer: boolean;
}

export function extractDeterministicSignals(
  input: ConfidenceScoringInput
): DeterministicSignals {
  const temporalNumeric = compareTemporalAndNumeric(
    input.claim1,
    input.answer1,
    input.question1,
    input.claim2,
    input.answer2,
    input.question2
  );

  // Scan FULL witness answers for epistemic hedges
  const hedges1 = findHedges(input.answer1 || input.claim1);
  const hedges2 = findHedges(input.answer2 || input.claim2);

  // Scan CLAIMS only for totalizers so unrelated clauses don't leak (e.g. pizza clause vs "all evening")
  const totalizers1 = findTotalizers(input.claim1);
  const totalizers2 = findTotalizers(input.claim2);
  const hasUnhedgedTotalizer =
    totalizers1.unhedged.length > 0 || totalizers2.unhedged.length > 0;

  const neg1 = hasFactualNegation(input.claim1);
  const neg2 = hasFactualNegation(input.claim2);
  const polarityFlip = neg1 !== neg2;

  const quantifierViolation = hasUniversalQuantifierViolation(input.claim1, input.claim2);
  const closedClassOpposition = findClosedClassOpposition(input.claim1, input.claim2);
  const reconciliationMatch = detectReconciliation(input.answer2 || input.claim2);
  const memoryDecayMatch = detectMemoryDecay(
    input.answer1 || input.claim1,
    input.answer2 || input.claim2
  );
  const scopeDefenseDetected = detectScopeDefense(
    input.answer1 || input.claim1,
    input.answer2 || input.claim2
  );
  const scopeShift = detectScopeShift(
    input.question1,
    input.question2,
    input.claim1,
    input.claim2
  );

  const anyHedge = hedges1.length > 0 || hedges2.length > 0;
  const bothHedged = hedges1.length > 0 && hedges2.length > 0;

  // Deterministic same-predicate check (zero LLM boolean dependency!)
  const qOverlap = computeContentOverlap(input.question1, input.question2);
  const qaOverlap = computeContentOverlap(
    `${input.question1} ${input.claim1}`,
    `${input.question2} ${input.claim2}`
  );
  const anchors1 = extractNamedAnchors(`${input.question1} ${input.answer1 || input.claim1}`);
  const anchors2 = extractNamedAnchors(`${input.question2} ${input.answer2 || input.claim2}`);
  const anchors2Set = new Set(anchors2.map((a) => a.toLowerCase()));
  const hasSharedAnchor = anchors1.some((a) => anchors2Set.has(a.toLowerCase()));
  const sharedDimension =
    temporalNumeric.timeDeltaMinutes !== null || temporalNumeric.numericPctDelta !== null;

  const deterministicSamePredicate =
    (!scopeShift.detected || scopeShift.volunteeredDenialOverridesScope) &&
    (qOverlap >= 0.2 || qaOverlap >= 0.18 || hasSharedAnchor || sharedDimension || (!input.question1 && !input.question2));

  // Deterministic structural incompatibility check
  const hasLargeTimeConflict =
    temporalNumeric.meridiemMismatch ||
    (temporalNumeric.timeDeltaMinutes !== null && temporalNumeric.timeDeltaMinutes >= 45);
  const hasMaterialNumericConflict =
    temporalNumeric.numericPctDelta !== null &&
    (temporalNumeric.numericPctDelta > 0.1 || (!anyHedge && temporalNumeric.numericPctDelta > 0));

  const hasDeterministicConflict =
    polarityFlip ||
    quantifierViolation ||
    Boolean(closedClassOpposition) ||
    hasLargeTimeConflict ||
    hasMaterialNumericConflict;

  // Compossible when either no conflict exists, or scope shifted without a volunteered broad denial
  const deterministicCompossible =
    !hasDeterministicConflict ||
    (scopeShift.detected && !scopeShift.volunteeredDenialOverridesScope);

  // Consistent testimony check (catches non-contradictory statements like "in Seattle at a conference" vs "attended a conference in Seattle")
  const hasNoStructuralConflict =
    !hasDeterministicConflict &&
    temporalNumeric.timeDeltaMinutes === null &&
    temporalNumeric.numericPctDelta === null &&
    qaOverlap >= 0.25;

  // Guardrail triggers (100% text-derived)
  const isImpreciseTimeFP =
    deterministicSamePredicate &&
    temporalNumeric.timeDeltaMinutes !== null &&
    !temporalNumeric.meridiemMismatch &&
    temporalNumeric.timeDeltaMinutes <= 20 &&
    anyHedge &&
    !hasUnhedgedTotalizer;

  const isImpreciseNumFP =
    deterministicSamePredicate &&
    temporalNumeric.numericPctDelta !== null &&
    temporalNumeric.numericPctDelta <= 0.1 &&
    anyHedge &&
    !hasUnhedgedTotalizer;

  const isReconciledFP =
    reconciliationMatch !== null && deterministicCompossible && !hasUnhedgedTotalizer;

  const isUnhedgedSmallNumGap =
    deterministicSamePredicate &&
    temporalNumeric.numericPctDelta !== null &&
    temporalNumeric.numericPctDelta > 0 &&
    temporalNumeric.numericPctDelta <= 0.05 &&
    !anyHedge &&
    !hasUnhedgedTotalizer;

  const isBothHedgedWithoutTotalizer = bothHedged && !hasUnhedgedTotalizer;

  return {
    temporalNumeric,
    hedges1,
    hedges2,
    totalizers1,
    totalizers2,
    hasUnhedgedTotalizer,
    polarityFlip,
    quantifierViolation,
    closedClassOpposition,
    reconciliationMatch,
    memoryDecayMatch,
    scopeDefenseDetected,
    scopeShift,
    deterministicSamePredicate,
    deterministicCompossible,
    hasNoStructuralConflict,
    isImpreciseTimeFP,
    isImpreciseNumFP,
    isReconciledFP,
    isUnhedgedSmallNumGap,
    isBothHedgedWithoutTotalizer,
  };
}

function scoreToTier(score: number): ConfidenceTier {
  if (score >= 75) return "HIGH";
  if (score >= 45) return "MEDIUM";
  return "LOW";
}

export function computeDeterministicConfidence(
  input: ConfidenceScoringInput,
  precomputedSignals?: DeterministicSignals
): { confidence: DeterministicScore; signals: DeterministicSignals } {
  const signals = precomputedSignals ?? extractDeterministicSignals(input);

  // Multiplicative Grounding Gate: hallucinated quotes cannot score > 0
  const g1 = input.grounding1.multiplier;
  const g2 = input.grounding2.multiplier;
  if (g1 === 0 || g2 === 0) {
    const missing = [
      g1 === 0 ? "Deposition 1 quote not found in transcript" : null,
      g2 === 0 ? "Deposition 2 quote not found in transcript" : null,
    ].filter((x): x is string => x !== null);

    return {
      signals,
      confidence: {
        score: 0,
        tier: "LOW",
        rawTotal: 0,
        groundingMultiplier: 0,
        hardCapApplied: 0,
        factors: [
          {
            id: "conflict_evidence",
            name: "Conflict Evidence",
            points: 0,
            maxPoints: 45,
            minPoints: 0,
            detail: "Blocked by grounding gate (unverified quote)",
            evidence: missing,
          },
          {
            id: "epistemic_certainty",
            name: "Statement Certainty",
            points: 0,
            maxPoints: 25,
            minPoints: 0,
            detail: "Not scored for unverified quotes",
            evidence: [],
          },
          {
            id: "factual_specificity",
            name: "Factual Specificity",
            points: 0,
            maxPoints: 15,
            minPoints: 0,
            detail: "Not scored for unverified quotes",
            evidence: [],
          },
          {
            id: "scope_alignment",
            name: "Scope Alignment",
            points: 0,
            maxPoints: 15,
            minPoints: 0,
            detail: "Not scored for unverified quotes",
            evidence: [],
          },
          {
            id: "mitigations",
            name: "Mitigations & Guardrails",
            points: 0,
            maxPoints: 0,
            minPoints: -45,
            detail: "Quarantined — quote verification failed",
            evidence: missing,
          },
        ],
        summary: "Quarantined (0%): one or both quotes could not be grounded in the transcript.",
      },
    };
  }

  const groundingMultiplier = Number(((g1 + g2) / 2).toFixed(2));
  const { temporalNumeric } = signals;

  // -------------------------------------------------------------------------
  // Factor 1: Deterministic Conflict Evidence (0..45)
  // -------------------------------------------------------------------------
  let f1Points = 16;
  let f1Detail = "Indirect factual tension across statements";
  const f1Evidence: string[] = [];

  if (
    signals.isImpreciseTimeFP ||
    signals.isImpreciseNumFP ||
    signals.isReconciledFP ||
    signals.hasNoStructuralConflict
  ) {
    f1Points = 4;
    f1Detail = signals.hasNoStructuralConflict
      ? "Statements are lexically consistent with no factual negation or delta"
      : "No material contradiction — minor variance or reconciled claims";
    if (signals.isImpreciseTimeFP && temporalNumeric.timeDeltaMinutes !== null) {
      f1Evidence.push(`${temporalNumeric.timeDeltaMinutes}m time delta within tolerance`);
    }
    if (signals.isImpreciseNumFP && temporalNumeric.numericPctDelta !== null) {
      f1Evidence.push(
        `${(temporalNumeric.numericPctDelta * 100).toFixed(1)}% numeric variance within tolerance`
      );
    }
    if (signals.reconciliationMatch) {
      f1Evidence.push(`reconciled via "${signals.reconciliationMatch}"`);
    }
    if (signals.hasNoStructuralConflict) {
      f1Evidence.push("no negation, totalizer, or numeric/time discrepancy");
    }
  } else if (
    temporalNumeric.meridiemMismatch ||
    (temporalNumeric.timeDeltaMinutes !== null && temporalNumeric.timeDeltaMinutes >= 360)
  ) {
    f1Points = 45;
    f1Detail = temporalNumeric.meridiemMismatch
      ? "Explicit AM/PM meridiem conflict"
      : `Major clock-time conflict (${temporalNumeric.timeDeltaMinutes}m gap)`;
    f1Evidence.push(`${temporalNumeric.timeDeltaMinutes}m delta`);
  } else if (signals.quantifierViolation) {
    f1Points = signals.polarityFlip ? 42 : 40;
    f1Detail = "Universal quantifier / absolute claim broken by exception";
    f1Evidence.push(
      ...[...signals.totalizers1.unhedged, ...signals.totalizers2.unhedged].map(
        (t) => `totalizer "${t}"`
      )
    );
  } else if (signals.polarityFlip) {
    const bothSidesHedged = signals.hedges1.length > 0 && signals.hedges2.length > 0;
    f1Points = bothSidesHedged && !signals.hasUnhedgedTotalizer ? 24 : 40;
    f1Detail =
      bothSidesHedged && !signals.hasUnhedgedTotalizer
        ? "Polarity opposition weakened by uncertainty on both sides"
        : "Direct factual negation vs. affirmative assertion";
    f1Evidence.push("factual polarity flip");
  } else if (temporalNumeric.timeDeltaMinutes !== null && temporalNumeric.timeDeltaMinutes >= 60) {
    f1Points = 28;
    f1Detail = `Substantial temporal discrepancy (${temporalNumeric.timeDeltaMinutes} min apart)`;
    f1Evidence.push(`${temporalNumeric.timeDeltaMinutes}m delta`);
  } else if (temporalNumeric.timeDeltaMinutes !== null && temporalNumeric.timeDeltaMinutes > 20) {
    f1Points = 18;
    f1Detail = `Moderate temporal shift (${temporalNumeric.timeDeltaMinutes} min apart)`;
    f1Evidence.push(`${temporalNumeric.timeDeltaMinutes}m delta`);
  } else if (temporalNumeric.numericPctDelta !== null && temporalNumeric.numericPctDelta > 0.1) {
    f1Points = 36;
    f1Detail = `Material numeric discrepancy (${(temporalNumeric.numericPctDelta * 100).toFixed(1)}%)`;
    if (temporalNumeric.numericPairSummary) f1Evidence.push(temporalNumeric.numericPairSummary);
  } else if (signals.isUnhedgedSmallNumGap && temporalNumeric.numericPctDelta !== null) {
    f1Points = 22;
    f1Detail = `Exact unhedged numeric mismatch (${(temporalNumeric.numericPctDelta * 100).toFixed(1)}%)`;
    if (temporalNumeric.numericPairSummary) f1Evidence.push(temporalNumeric.numericPairSummary);
  } else if (signals.closedClassOpposition) {
    f1Points = 34;
    f1Detail = `Mutually exclusive factual attribute (${signals.closedClassOpposition})`;
    f1Evidence.push(signals.closedClassOpposition);
  }

  // -------------------------------------------------------------------------
  // Factor 2: Per-Statement Epistemic Certainty (0..25, 0..12.5 per side)
  // -------------------------------------------------------------------------
  const asymmetricAdmission =
    signals.totalizers1.unhedged.length > 0 &&
    signals.totalizers2.unhedged.length === 0 &&
    f1Points >= 38;

  const side1Base = 10.5 + (signals.totalizers1.unhedged.length > 0 ? 2.0 : 0);
  const side1Score = Math.max(2.0, Math.min(12.5, side1Base - signals.hedges1.length * 2.5));

  const side2Base = 10.5 + (signals.totalizers2.unhedged.length > 0 ? 2.0 : 0);
  const side2HedgeWeight = asymmetricAdmission ? 1.25 : 2.5;
  const side2Score = Math.max(
    2.0,
    Math.min(12.5, side2Base - signals.hedges2.length * side2HedgeWeight)
  );

  const f2Points = Math.round(side1Score + side2Score);
  const f2Evidence: string[] = [
    ...signals.totalizers1.unhedged.map((t) => `T1 absolute: "${t}"`),
    ...signals.totalizers2.unhedged.map((t) => `T2 absolute: "${t}"`),
    ...signals.hedges1.map((h) => `T1 hedge: "${h}"`),
    ...signals.hedges2.map((h) => `T2 hedge: "${h}"`),
  ];
  const f2Detail = asymmetricAdmission
    ? "Absolute initial testimony contradicted by hedged later admission (half hedge penalty)"
    : signals.hedges1.length + signals.hedges2.length === 0
      ? "Both statements delivered without epistemic hedging"
      : `${signals.hedges1.length + signals.hedges2.length} hedge phrase(s) detected across witness answers`;

  // -------------------------------------------------------------------------
  // Factor 3: Concrete Factual Specificity (0..15)
  // -------------------------------------------------------------------------
  const anchors1 = extractNamedAnchors(`${input.question1} ${input.answer1 || input.claim1}`);
  const anchors2 = extractNamedAnchors(`${input.question2} ${input.answer2 || input.claim2}`);
  const anchors2Lower = new Set(anchors2.map((a) => a.toLowerCase()));
  const sharedAnchors = anchors1.filter((a) => anchors2Lower.has(a.toLowerCase()));

  let f3Points = 3;
  const f3Evidence: string[] = [];

  if (sharedAnchors.length > 0) {
    f3Points += 5;
    f3Evidence.push(...sharedAnchors.slice(0, 3).map((a) => `entity: ${a}`));
  } else if (anchors1.length + anchors2.length > 0) {
    f3Points += 3;
    f3Evidence.push(...[...anchors1, ...anchors2].slice(0, 2).map((a) => `anchor: ${a}`));
  }

  if (temporalNumeric.times1.length > 0 && temporalNumeric.times2.length > 0) {
    const exactBoth = signals.hedges1.length === 0 && signals.hedges2.length === 0;
    f3Points += exactBoth ? 7 : 5;
    f3Evidence.push(
      `times: ${temporalNumeric.times1[0].raw} vs ${temporalNumeric.times2[0].raw}`
    );
  } else if (temporalNumeric.times1.length > 0 || temporalNumeric.times2.length > 0) {
    f3Points += 3;
    const t = temporalNumeric.times1[0] ?? temporalNumeric.times2[0];
    f3Evidence.push(`time: ${t.raw}`);
  }

  if (temporalNumeric.quantities1.length > 0 || temporalNumeric.quantities2.length > 0) {
    f3Points += 5;
    const q =
      temporalNumeric.numericPairSummary ??
      (temporalNumeric.quantities1[0] ?? temporalNumeric.quantities2[0]).raw;
    f3Evidence.push(`quantity: ${q}`);
  }

  if (signals.hasUnhedgedTotalizer || signals.closedClassOpposition) {
    f3Points += 4;
  }

  f3Points = Math.min(15, f3Points);
  const f3Detail =
    f3Evidence.length > 0
      ? `Anchored by ${f3Evidence.length} concrete factual reference(s)`
      : "General testimony without specific named/numeric anchors";

  // -------------------------------------------------------------------------
  // Factor 4: Question Scope Alignment & Shift Audit (0..15)
  // -------------------------------------------------------------------------
  const overlap = computeContentOverlap(
    `${input.question1} ${input.answer1 || input.claim1}`,
    `${input.question2} ${input.answer2 || input.claim2}`
  );
  let f4Points = Math.min(15, 10 + Math.round(overlap * 8) + (sharedAnchors.length > 0 ? 2 : 0));
  const f4Evidence: string[] = [];
  let f4Detail = "Questions address aligned factual scope";

  if (signals.scopeShift.detected) {
    if (signals.scopeShift.volunteeredDenialOverridesScope) {
      f4Points = Math.max(0, f4Points - 3);
      f4Detail = `${signals.scopeShift.reason} (mitigated by volunteered broad denial)`;
      f4Evidence.push("scope shift (-3, volunteered denial)");
    } else {
      f4Points = Math.max(0, f4Points - 8);
      f4Detail = signals.scopeShift.reason ?? "Material question-scope shift between depositions";
      f4Evidence.push("material scope shift (-8)");
    }
  } else {
    f4Evidence.push(
      sharedAnchors.length > 0
        ? `shared referent (${sharedAnchors[0]})`
        : `contextual alignment (${Math.round(overlap * 100)}% lexical overlap + paraphrase floor)`
    );
  }

  // -------------------------------------------------------------------------
  // Factor 5: Deterministic Mitigations & Hard Caps (-45..0)
  // -------------------------------------------------------------------------
  let f5Points = 0;
  let hardCap: number | null = null;
  const f5Evidence: string[] = [];

  if (signals.isImpreciseTimeFP) {
    f5Points -= 35;
    hardCap = 20;
    f5Evidence.push(
      `imprecise time within 20m tolerance (${temporalNumeric.timeDeltaMinutes}m + hedge): -35, cap 20%`
    );
  }
  if (signals.isImpreciseNumFP) {
    f5Points -= 35;
    hardCap = 20;
    f5Evidence.push(
      `imprecise quantity within 10% tolerance (${((temporalNumeric.numericPctDelta ?? 0) * 100).toFixed(1)}% + hedge): -35, cap 20%`
    );
  }
  if (signals.isReconciledFP) {
    f5Points -= 30;
    hardCap = 20;
    f5Evidence.push(
      `compossible witness reconciliation ("${signals.reconciliationMatch}"): -30, cap 20%`
    );
  }
  if (signals.hasNoStructuralConflict && hardCap === null) {
    f5Points -= 32;
    hardCap = 20;
    f5Evidence.push("consistent testimony (no factual negation or numeric/time delta): -32, cap 20%");
  }
  if (signals.isUnhedgedSmallNumGap) {
    f5Points -= 12;
    hardCap = hardCap === null ? 65 : Math.min(hardCap, 65);
    f5Evidence.push("small unhedged numeric gap (<=5%): -12, soft cap 65%");
  }
  if (signals.isBothHedgedWithoutTotalizer && hardCap === null) {
    f5Points -= 12;
    f5Evidence.push("both statements hedged with no absolute claim: -12");
  }
  if (
    signals.scopeShift.detected &&
    !signals.scopeShift.volunteeredDenialOverridesScope &&
    signals.deterministicCompossible
  ) {
    f5Points -= 12;
    hardCap = hardCap === null ? 68 : Math.min(hardCap, 68);
    f5Evidence.push(
      `material question-scope shift on compossible claims (${signals.scopeShift.reason}): -12, cap 68%`
    );
  }
  if (signals.scopeDefenseDetected) {
    f5Points -= 5;
    f5Evidence.push('witness scope-narrowing defense ("didn\'t say"): -5');
  }
  if (signals.memoryDecayMatch && !signals.hasUnhedgedTotalizer) {
    f5Points -= 6;
    f5Evidence.push(`elapsed-time disclaimer ("${signals.memoryDecayMatch}"): -6`);
  }

  f5Points = Math.max(-45, f5Points);
  const f5Detail =
    f5Evidence.length > 0
      ? f5Evidence[0]
      : "No false-positive or mitigation deductions applied";

  // -------------------------------------------------------------------------
  // Final Score Aggregation
  // -------------------------------------------------------------------------
  const rawTotal = f1Points + f2Points + f3Points + f4Points + f5Points;
  const maxAllowed = hardCap ?? 99;
  const clampedPreGate = Math.max(5, Math.min(maxAllowed, rawTotal));
  const finalScore = Math.max(
    5,
    Math.min(maxAllowed, Math.round(clampedPreGate * groundingMultiplier))
  );
  const tier = scoreToTier(finalScore);

  const factors: ScoreFactor[] = [
    {
      id: "conflict_evidence",
      name: "Conflict Evidence",
      points: f1Points,
      maxPoints: 45,
      minPoints: 0,
      detail: f1Detail,
      evidence: f1Evidence,
    },
    {
      id: "epistemic_certainty",
      name: "Statement Certainty",
      points: f2Points,
      maxPoints: 25,
      minPoints: 0,
      detail: f2Detail,
      evidence: f2Evidence,
    },
    {
      id: "factual_specificity",
      name: "Factual Specificity",
      points: f3Points,
      maxPoints: 15,
      minPoints: 0,
      detail: f3Detail,
      evidence: f3Evidence,
    },
    {
      id: "scope_alignment",
      name: "Scope Alignment",
      points: f4Points,
      maxPoints: 15,
      minPoints: 0,
      detail: f4Detail,
      evidence: f4Evidence,
    },
    {
      id: "mitigations",
      name: "Mitigations & Guardrails",
      points: f5Points,
      maxPoints: 0,
      minPoints: -45,
      detail: f5Detail,
      evidence: f5Evidence,
    },
  ];

  const gateNote =
    groundingMultiplier < 1
      ? ` × ${groundingMultiplier.toFixed(2)} grounding gate`
      : " (verbatim grounded)";
  const capNote = hardCap !== null ? ` [capped at ${hardCap}%]` : "";
  const floorNote = rawTotal < 5 ? " [floor 5%]" : "";
  const summary = `${finalScore}% (${tier}): ${f1Points} conflict + ${f2Points} certainty + ${f3Points} specificity + ${f4Points} scope ${f5Points < 0 ? `${f5Points} mitigations` : "+ 0 mitigations"}${gateNote}${capNote}${floorNote}`;

  return {
    signals,
    confidence: {
      score: finalScore,
      tier,
      rawTotal,
      groundingMultiplier,
      hardCapApplied: hardCap,
      factors,
      summary,
    },
  };
}
