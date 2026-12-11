import type {
  ContradictionSubtype,
  ContradictionType,
  DeterministicScore,
  GuardrailOverride,
  QuoteGrounding,
} from "./types";
import type { DeterministicSignals } from "./confidenceScorer";

export interface ClassificationOutcome {
  finalType: ContradictionType;
  subtype: ContradictionSubtype;
  scopeCaveat: string | null;
  guardrail: GuardrailOverride | null;
  isQuarantined: boolean;
}

export function applyDeterministicGuardrails(params: {
  proposedType: ContradictionType;
  grounding1: QuoteGrounding;
  grounding2: QuoteGrounding;
  confidence: DeterministicScore;
  signals: DeterministicSignals;
}): ClassificationOutcome {
  const { proposedType, grounding1, grounding2, confidence, signals } = params;

  // 1. Hard Grounding Quarantine
  if (grounding1.quality === "UNGROUNDED" || grounding2.quality === "UNGROUNDED") {
    return {
      finalType: "FALSE_POSITIVE",
      subtype: "unverified",
      scopeCaveat: null,
      isQuarantined: true,
      guardrail: {
        applied: true,
        fromType: proposedType,
        toType: "FALSE_POSITIVE",
        rule: "UNGROUNDED_QUOTE_QUARANTINE",
        reason: "One or both extracted quotes could not be verified in the source transcripts.",
      },
    };
  }

  // 2. Imprecise Language (Clock Time within <=20m + hedge, same predicate, no totalizer)
  if (signals.isImpreciseTimeFP) {
    return {
      finalType: "FALSE_POSITIVE",
      subtype: "imprecise_language",
      scopeCaveat: null,
      isQuarantined: false,
      guardrail:
        proposedType !== "FALSE_POSITIVE"
          ? {
              applied: true,
              fromType: proposedType,
              toType: "FALSE_POSITIVE",
              rule: "TEMPORAL_PRECISION_TOLERANCE",
              reason: `Suppressed as imprecise language: ${signals.temporalNumeric.timeDeltaMinutes}-minute difference with hedged phrasing.`,
            }
          : null,
    };
  }

  // 3. Imprecise Language (Numeric quantity within <=10% + hedge, same predicate, no totalizer)
  if (signals.isImpreciseNumFP) {
    const pct = ((signals.temporalNumeric.numericPctDelta ?? 0) * 100).toFixed(1);
    return {
      finalType: "FALSE_POSITIVE",
      subtype: "imprecise_language",
      scopeCaveat: null,
      isQuarantined: false,
      guardrail:
        proposedType !== "FALSE_POSITIVE"
          ? {
              applied: true,
              fromType: proposedType,
              toType: "FALSE_POSITIVE",
              rule: "NUMERIC_PRECISION_TOLERANCE",
              reason: `Suppressed as approximate estimate: ${pct}% variance with hedged phrasing.`,
            }
          : null,
    };
  }

  // 4. Compossible Witness Reconciliation ("I might have done both")
  if (signals.isReconciledFP) {
    return {
      finalType: "FALSE_POSITIVE",
      subtype: "reconciled",
      scopeCaveat: null,
      isQuarantined: false,
      guardrail:
        proposedType !== "FALSE_POSITIVE"
          ? {
              applied: true,
              fromType: proposedType,
              toType: "FALSE_POSITIVE",
              rule: "COMPOSSIBLE_RECONCILIATION",
              reason: `Suppressed: witness explicitly reconciled non-exclusive actions ("${signals.reconciliationMatch}").`,
            }
          : null,
    };
  }

  // 5. Consistent Testimony Suppression (no negation, totalizer, or numeric/time discrepancy)
  if (signals.hasNoStructuralConflict) {
    return {
      finalType: "FALSE_POSITIVE",
      subtype: "imprecise_language",
      scopeCaveat: null,
      isQuarantined: false,
      guardrail:
        proposedType !== "FALSE_POSITIVE"
          ? {
              applied: true,
              fromType: proposedType,
              toType: "FALSE_POSITIVE",
              rule: "CONSISTENT_TESTIMONY_SUPPRESSION",
              reason: "Suppressed: both statements are factually consistent with no contradiction signal.",
            }
          : null,
    };
  }

  let finalType: ContradictionType = proposedType;
  let guardrail: GuardrailOverride | null = null;
  let scopeCaveat: string | null = null;

  // 6. Question-Scope Shift Guardrails (makes boundary cases 100% deterministic across LLM runs!)
  if (signals.scopeShift.detected) {
    scopeCaveat = signals.scopeShift.volunteeredDenialOverridesScope
      ? `${signals.scopeShift.reason} — however, the witness volunteered a broader denial that directly anchors this contradiction.`
      : `${signals.scopeShift.reason} — verify context before relying on this for direct impeachment.`;

    // Specific building vs general area (e.g. Hargrove St warehouse vs area) ALWAYS requires an
    // inference bridge (driving through area -> knowing where it is) -> deterministically INFERENTIAL.
    // Unmitigated scope shifts (e.g. speak vs see) also demote DIRECT -> INFERENTIAL.
    if (
      finalType === "DIRECT" &&
      (!signals.scopeShift.volunteeredDenialOverridesScope ||
        signals.scopeShift.kind === "building_vs_area")
    ) {
      finalType = "INFERENTIAL";
      guardrail = {
        applied: true,
        fromType: "DIRECT",
        toType: "INFERENTIAL",
        rule:
          signals.scopeShift.kind === "building_vs_area"
            ? "GEOGRAPHIC_SCOPE_INFERENCE"
            : "QUESTION_SCOPE_SHIFT",
        reason:
          signals.scopeShift.kind === "building_vs_area"
            ? "Classified as INFERENTIAL: Q1 asked about a specific building while Q2 asked about the general area; impeachment bridges through the witness's volunteered geographic denial."
            : (signals.scopeShift.reason ?? "Demoted from DIRECT due to question scope shift."),
      };
    }
  }

  // 7. Totalizer / Meridiem Rescue (100% deterministic, zero LLM boolean veto!)
  if (
    finalType === "FALSE_POSITIVE" &&
    confidence.score >= 70 &&
    (signals.quantifierViolation || signals.temporalNumeric.meridiemMismatch)
  ) {
    finalType = "DIRECT";
    guardrail = {
      applied: true,
      fromType: "FALSE_POSITIVE",
      toType: "DIRECT",
      rule: "TOTALIZER_CONFLICT_OVERRIDE",
      reason:
        "Promoted to DIRECT: deterministic check found an unhedged totalizer violation or AM/PM conflict.",
    };
  } else if (
    finalType === "INFERENTIAL" &&
    signals.deterministicSamePredicate &&
    !signals.scopeShift.detected &&
    signals.quantifierViolation &&
    signals.hasUnhedgedTotalizer &&
    confidence.score >= 75
  ) {
    finalType = "DIRECT";
    guardrail = {
      applied: true,
      fromType: "INFERENTIAL",
      toType: "DIRECT",
      rule: "TOTALIZER_DIRECT_PROMOTION",
      reason:
        "Promoted to DIRECT: an unhedged universal claim (e.g. 'all evening', 'never') is directly broken on the same predicate with no question-scope shift.",
    };
  }

  // 8. Informative legal subtype
  let subtype: ContradictionSubtype = "factual_conflict";
  if (finalType === "FALSE_POSITIVE") {
    subtype = signals.reconciliationMatch ? "reconciled" : "imprecise_language";
  } else if (
    signals.temporalNumeric.meridiemMismatch ||
    (signals.temporalNumeric.timeDeltaMinutes !== null &&
      signals.temporalNumeric.timeDeltaMinutes >= 45)
  ) {
    subtype = "temporal_conflict";
  } else if (
    signals.temporalNumeric.numericPctDelta !== null &&
    signals.temporalNumeric.numericPctDelta > 0
  ) {
    subtype = "numeric_conflict";
  } else if (signals.scopeShift.detected && !signals.scopeShift.volunteeredDenialOverridesScope) {
    subtype = "scope_tension";
  } else if (signals.scopeShift.volunteeredDenialOverridesScope) {
    subtype = "knowledge_conflict";
  }

  return {
    finalType,
    subtype,
    scopeCaveat,
    guardrail,
    isQuarantined: false,
  };
}
