export const EPISTEMIC_HEDGES = [
  "maybe",
  "might",
  "i think",
  "i believe",
  "i guess",
  "i mean",
  "around",
  "about",
  "roughly",
  "approximately",
  "don't remember",
  "do not remember",
  "don't know",
  "do not know",
  "can't recall",
  "cannot recall",
  "to the best of my recollection",
  "or something",
  "probably",
  "possibly",
  "kind of",
  "sort of",
  "not sure",
  "i don't think",
  "i may have",
  "as far as i recall",
  "if i remember",
] as const;

export const TOTALIZER_PHRASES = [
  "all evening",
  "all night",
  "all day",
  "the whole time",
  "the entire time",
  "the entire drive",
  "never heard",
  "never been",
  "never met",
  "never drove",
  "never signed",
  "never spoke",
  "never saw",
  "no, never",
  "don't even know",
  "do not even know",
  "zero contact",
  "no one",
  "nobody",
  "nothing",
  "alone",
  "definitely",
  "certainly",
  "100 percent",
  "always",
  "never",
] as const;

const META_NEGATION_RE =
  /\b(?:i didn't say|i did not say|i never said|not saying|didn't claim)\b[^.!?]*/gi;

const EPISTEMIC_NEGATION_RE =
  /\b(?:don't remember|do not remember|didn't remember|don't think|do not think|can't recall|cannot recall|not sure|don't recall|do not recall|don't know exactly|do not know exactly)\b/gi;

const FACTUAL_NEGATION_RE =
  /\b(no|never|not|didn't|did not|don't|do not|hadn't|had not|wasn't|was not|weren't|were not|haven't|have not|none|nobody|nothing|nowhere|zero)\b/i;

const DEPARTURE_EXCEPTION_RE =
  /\b(went out|stepped out|left|briefly|drove|driven|visited|met|waved|saw|spoke|talked|knew of|lived|signed|paid|attended|stayed up|up until|awake|coworker|passenger|working out of|negotiating)\b/i;

const RECONCILIATION_RE =
  /\b(might have done both|could have done both|did both|done both|both of those|both could be true|as well as|in addition to)\b/i;

const MEMORY_DECAY_RE =
  /\b(almost a year ago|years? ago|months? ago|long time ago|a while ago|hard to remember)\b/i;

const VOLUNTEERED_BROAD_DENIAL_RE =
  /\b(never heard of|don't even know where|do not even know where|never even heard)\b/i;

const SCOPE_DEFENSE_RE = /\b(i didn't say i'd never|i never said i'd never|i didn't say)\b/i;

export interface ScopeShiftResult {
  detected: boolean;
  reason: string | null;
  kind: "speak_vs_see" | "building_vs_area" | "met_vs_know" | null;
  volunteeredDenialOverridesScope: boolean;
}

const SCOPE_SHIFT_PATTERNS: Array<
  [RegExp, RegExp, ScopeShiftResult["kind"], string]
> = [
  [
    /\b(?:speak|spoke|spoken|talk|talked)\b/i,
    /\b(?:see|saw|seen|spot|spotted)\b/i,
    "speak_vs_see",
    "Question scope shifted: speaking to anyone vs. being seen by anyone",
  ],
  [
    /\b(?:warehouse|building|office|house|apartment|store|facility)\b/i,
    /\b(?:area|neighborhood|part of town|vicinity|general area)\b/i,
    "building_vs_area",
    "Question scope shifted: specific building vs. general area",
  ],
  [
    /\b(?:met|meet|meeting|face to face)\b/i,
    /\b(?:know|knew|known|heard of)\b/i,
    "met_vs_know",
    "Question scope shifted: meeting in person vs. knowing of",
  ],
];

const CLOSED_CLASS_OPPOSITIONS: string[][] = [
  ["red", "green", "yellow", "blue", "black", "white", "grey", "gray", "silver"],
  ["north", "south", "east", "west"],
  ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"],
  ["drove", "walked", "train", "subway", "bus", "uber", "taxi", "flew", "bicycle"],
  ["asleep", "sleeping", "awake"],
];

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function findHedges(text: string): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];
  for (const phrase of EPISTEMIC_HEDGES) {
    // Avoid matching "about" in non-approximate phrases like "about the incident" / "about him"
    if (phrase === "about") {
      if (/\babout\s+(?:\d|a\s+|an\s+|one|two|three|four|five|six|seven|eight|nine|ten|half|midnight|noon|\$)/i.test(lower)) {
        found.push(phrase);
      }
      continue;
    }
    const re = new RegExp(`\\b${escapeRegex(phrase)}\\b`, "i");
    if (re.test(lower)) {
      found.push(phrase);
    }
  }
  return found;
}

/**
 * Finds totalizers/absolutes on a claim while:
 * 1) Ignoring meta-negations ("I didn't say I'd never...") and epistemic negations ("definitely don't recall")
 * 2) Distinguishing UNHEDGED absolutes from hedged ones ("maybe I never signed it").
 */
export function findTotalizers(claim: string): {
  unhedged: string[];
  hedged: string[];
} {
  const stripped = claim
    .replace(META_NEGATION_RE, " ")
    .replace(/\b(?:definitely|certainly)\s+(?:don't|do not|can't|cannot)\s+(?:remember|recall|know)\b/gi, " ");
  const lower = stripped.toLowerCase();
  const unhedged: string[] = [];
  const hedged: string[] = [];

  for (const phrase of TOTALIZER_PHRASES) {
    const re = new RegExp(`\\b${escapeRegex(phrase)}\\b`, "ig");
    let m: RegExpExecArray | null;
    while ((m = re.exec(lower)) !== null) {
      if (
        phrase === "never" &&
        (unhedged.some((p) => p.includes("never")) || hedged.some((p) => p.includes("never")))
      ) {
        break;
      }
      // Avoid matching "alone" in "left me alone"
      if (phrase === "alone" && /\bleft\s+\w+\s+alone\b/i.test(lower)) {
        continue;
      }

      const prefix = lower.slice(Math.max(0, m.index - 32), m.index);
      const precededByHedge = EPISTEMIC_HEDGES.some((h) =>
        new RegExp(`\\b${escapeRegex(h)}\\b`, "i").test(prefix)
      );

      if (precededByHedge) {
        if (!hedged.includes(phrase)) hedged.push(phrase);
      } else {
        if (!unhedged.includes(phrase)) unhedged.push(phrase);
        break;
      }
    }
  }

  return { unhedged, hedged };
}

export function hasFactualNegation(claim: string): boolean {
  const cleaned = claim
    .replace(META_NEGATION_RE, " ")
    .replace(EPISTEMIC_NEGATION_RE, " ")
    .replace(/\bno\s+problem\b/gi, " ");
  return FACTUAL_NEGATION_RE.test(cleaned);
}

export function hasUniversalQuantifierViolation(claim1: string, claim2: string): boolean {
  const t1 = findTotalizers(claim1);
  const t2 = findTotalizers(claim2);
  const hasTot1 = t1.unhedged.length > 0;
  const hasTot2 = t2.unhedged.length > 0;

  if (hasTot1 && DEPARTURE_EXCEPTION_RE.test(claim2)) return true;
  if (hasTot2 && DEPARTURE_EXCEPTION_RE.test(claim1)) return true;
  return false;
}

export function findClosedClassOpposition(claim1: string, claim2: string): string | null {
  const l1 = claim1.toLowerCase();
  const l2 = claim2.toLowerCase();

  for (const group of CLOSED_CLASS_OPPOSITIONS) {
    const hits1 = group.filter((w) => new RegExp(`\\b${w}\\b`, "i").test(l1));
    const hits2 = group.filter((w) => new RegExp(`\\b${w}\\b`, "i").test(l2));
    if (hits1.length > 0 && hits2.length > 0) {
      const disjoint1 = hits1.filter((w) => !hits2.includes(w));
      const disjoint2 = hits2.filter((w) => !hits1.includes(w));
      if (disjoint1.length > 0 && disjoint2.length > 0) {
        return `"${disjoint1[0]}" vs "${disjoint2[0]}"`;
      }
    }
  }
  return null;
}

export function detectReconciliation(answer2: string): string | null {
  const m = answer2.match(RECONCILIATION_RE);
  return m ? m[0] : null;
}

export function detectMemoryDecay(answer1: string, answer2: string): string | null {
  const m = `${answer1} ${answer2}`.match(MEMORY_DECAY_RE);
  return m ? m[0] : null;
}

export function detectScopeDefense(answer1: string, answer2: string): boolean {
  return SCOPE_DEFENSE_RE.test(`${answer1} ${answer2}`);
}

export function detectScopeShift(
  question1: string,
  question2: string,
  claim1: string,
  claim2: string
): ScopeShiftResult {
  const volunteered = VOLUNTEERED_BROAD_DENIAL_RE.test(`${claim1} ${claim2}`);
  for (const [r1, r2, kind, reason] of SCOPE_SHIFT_PATTERNS) {
    // Guard: ignore pattern if BOTH verbs appear in the SAME question (e.g. "Did you see him speak?")
    const q1Both = r1.test(question1) && r2.test(question1);
    const q2Both = r1.test(question2) && r2.test(question2);
    if (q1Both || q2Both) continue;

    if ((r1.test(question1) && r2.test(question2)) || (r2.test(question1) && r1.test(question2))) {
      return {
        detected: true,
        reason,
        kind,
        volunteeredDenialOverridesScope: volunteered,
      };
    }
  }
  return {
    detected: false,
    reason: null,
    kind: null,
    volunteeredDenialOverridesScope: false,
  };
}

const STOPWORDS = new Set([
  "the", "a", "an", "is", "was", "were", "are", "be", "been", "to", "of", "in", "on", "at",
  "for", "with", "by", "about", "you", "your", "did", "do", "have", "had", "has", "that",
  "this", "it", "and", "or", "before", "any", "ever", "me", "through", "again", "what",
  "where", "who", "when", "how", "they", "them", "their", "she", "he", "him", "her", "we",
  "us", "our", "from", "into", "over", "then", "than", "just", "very", "also", "some",
  "said", "say", "yes", "no", "well", "like", "could", "would", "there",
]);

const NON_NAME_STARTERS = new Set([
  "The", "This", "That", "There", "These", "Those", "Where", "When", "What", "Who", "How",
  "Why", "Did", "Have", "Had", "Were", "Was", "Are", "Around", "About", "After", "Before",
  "Yes", "No", "Only", "My", "His", "Her", "Our", "Their", "Deposition", "Witness", "March",
  "April", "May", "June", "July", "August", "September", "October", "November", "December",
  "January", "February", "Regarding", "Approximately", "Roughly",
]);

export function extractNamedAnchors(text: string): string[] {
  const anchors = new Set<string>();

  // Multi-word capitalized proper names (e.g. "Daniel Cho", "Hargrove Street", "Alaska Airlines", "Acme Corp")
  const multiProper = text.match(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+\b/g) || [];
  for (const p of multiProper) {
    const firstWord = p.split(/\s+/)[0];
    if (!NON_NAME_STARTERS.has(firstWord)) {
      anchors.add(p);
    }
  }

  // Dates ("November 3rd", "March 14, 2023")
  const dates =
    text.match(
      /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:st|nd|rd|th)?(?:,\s*\d{4})?\b/gi
    ) || [];
  for (const d of dates) anchors.add(d);

  // Mid-sentence single proper nouns + acronyms (e.g. "Tom", "Portland", "Chicago", "CFO", "Seattle")
  const midProper = text.match(/(?<=[a-z,;(\s]\s+)(?:[A-Z][a-z]{2,}|[A-Z]{2,5})\b/g) || [];
  for (const p of midProper) {
    if (!STOPWORDS.has(p.toLowerCase()) && !NON_NAME_STARTERS.has(p)) {
      anchors.add(p);
    }
  }

  return Array.from(anchors);
}

export function computeContentOverlap(text1: string, text2: string): number {
  const tok = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 2 && !STOPWORDS.has(w))
    );
  const s1 = tok(text1);
  const s2 = tok(text2);
  if (s1.size === 0 || s2.size === 0) return 0;
  let inter = 0;
  for (const w of s1) {
    if (s2.has(w)) inter++;
  }
  const union = new Set([...s1, ...s2]).size;
  return union === 0 ? 0 : inter / union;
}
