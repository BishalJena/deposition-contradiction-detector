export type ContradictionType = "DIRECT" | "INFERENTIAL" | "FALSE_POSITIVE";

export type ConfidenceTier = "HIGH" | "MEDIUM" | "LOW";

export type GroundingQuality = "EXACT" | "NORMALIZED" | "FUZZY" | "UNGROUNDED";

export type ContradictionSubtype =
  | "factual_conflict"
  | "temporal_conflict"
  | "numeric_conflict"
  | "knowledge_conflict"
  | "scope_tension"
  | "imprecise_language"
  | "reconciled"
  | "unverified";

export type TurnRole = "qa" | "unstructured" | "non_testimony";

export interface TranscriptTurn {
  index: number;
  label: string;
  question: string;
  answer: string;
  rawText: string;
  startLine: number;
  endLine: number;
  startChar: number;
  endChar: number;
  role: TurnRole;
}

export interface ParsedTranscript {
  label: string;
  witnessName: string | null;
  depositionDate: string | null;
  rawText: string;
  format: "numbered_qa" | "qa_colon" | "speaker_blocks" | "unstructured";
  turns: TranscriptTurn[];
  wordCount: number;
  lineCount: number;
}

/**
 * Sanitized candidate extracted by the LLM layer.
 * Hard Rule #3: NO numeric confidence, score, probability, or severity fields exist here.
 */
export interface SanitizedCandidate {
  id: string;
  claim1Quote: string;
  claim2Quote: string;
  turnIndex1: number | null;
  turnIndex2: number | null;
  topic: string;
  proposedType: ContradictionType;
  samePredicate: boolean;
  mutuallyExclusive: boolean;
  compossible: boolean;
  explanation: string;
  inferenceBridge: string | null;
}

export interface QuoteGrounding {
  quality: GroundingQuality;
  multiplier: number;
  matchedText: string;
  startChar: number;
  endChar: number;
  startLine: number;
  endLine: number;
  turnIndex: number | null;
  citation: string;
}

export interface ScoreFactor {
  id:
    | "conflict_evidence"
    | "epistemic_certainty"
    | "factual_specificity"
    | "scope_alignment"
    | "mitigations";
  name: string;
  points: number;
  maxPoints: number;
  minPoints: number;
  detail: string;
  evidence: string[];
}

export interface DeterministicScore {
  score: number;
  tier: ConfidenceTier;
  rawTotal: number;
  groundingMultiplier: number;
  hardCapApplied: number | null;
  factors: ScoreFactor[];
  summary: string;
}

export interface GuardrailOverride {
  applied: boolean;
  fromType: ContradictionType;
  toType: ContradictionType;
  rule: string;
  reason: string;
}

export interface AnalyzedContradiction {
  id: string;
  type: ContradictionType;
  subtype: ContradictionSubtype;
  topic: string;
  claim1: string;
  claim2: string;
  question1: string;
  answer1: string;
  question2: string;
  answer2: string;
  grounding1: QuoteGrounding;
  grounding2: QuoteGrounding;
  explanation: string;
  inferenceBridge: string | null;
  scopeCaveat: string | null;
  confidence: DeterministicScore;
  guardrail: GuardrailOverride | null;
  isQuarantined: boolean;
}

export interface AnalysisStats {
  totalCandidates: number;
  directCount: number;
  inferentialCount: number;
  falsePositiveCount: number;
  quarantinedCount: number;
  highConfidenceCount: number;
}

export interface AnalysisResult {
  id: string;
  analyzedAt: string;
  mode: "live" | "sample_preview";
  provider: string;
  model: string;
  transcript1: ParsedTranscript;
  transcript2: ParsedTranscript;
  actionable: AnalyzedContradiction[];
  falsePositives: AnalyzedContradiction[];
  quarantined: AnalyzedContradiction[];
  stats: AnalysisStats;
}
