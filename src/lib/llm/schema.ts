import { z } from "zod";
import type { SanitizedCandidate } from "@/lib/engine/types";

const FORBIDDEN_SCORE_KEY_RE =
  /confidence|score|prob|certainty|severity|rating|weight|likelihood/i;

export const RawCandidateItemSchema = z
  .object({
    claim1Quote: z.string().min(2).max(1200),
    claim2Quote: z.string().min(2).max(1200),
    turnIndex1: z.number().int().positive().nullable().optional(),
    turnIndex2: z.number().int().positive().nullable().optional(),
    topic: z.string().min(2).max(120),
    proposedType: z.enum(["DIRECT", "INFERENTIAL", "FALSE_POSITIVE"]),
    samePredicate: z.boolean().default(true),
    mutuallyExclusive: z.boolean().default(false),
    compossible: z.boolean().default(false),
    explanation: z.string().min(4).max(1000),
    inferenceBridge: z.string().max(600).nullable().optional(),
  })
  .strict();

export const RawExtractionPayloadSchema = z
  .object({
    candidates: z.array(RawCandidateItemSchema).max(40),
  })
  .strict();

export interface SanitizationReport {
  candidates: SanitizedCandidate[];
  strippedForbiddenKeys: string[];
  droppedMalformedCount: number;
}

function stripForbiddenKeysDeep(
  value: unknown,
  stripped: string[],
  pathPrefix = ""
): unknown {
  if (Array.isArray(value)) {
    return value.map((item, idx) =>
      stripForbiddenKeysDeep(item, stripped, `${pathPrefix}[${idx}]`)
    );
  }
  if (value !== null && typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      const fullPath = pathPrefix ? `${pathPrefix}.${key}` : key;
      if (FORBIDDEN_SCORE_KEY_RE.test(key)) {
        stripped.push(fullPath);
        continue;
      }
      clean[key] = stripForbiddenKeysDeep(val, stripped, fullPath);
    }
    return clean;
  }
  return value;
}

/**
 * Security & Hard-Rule #3 Boundary Firewall.
 * 1) Recursively strips any forbidden numeric/confidence/score/severity keys the LLM might emit.
 * 2) Validates every remaining candidate strictly with Zod `.strict()`.
 * 3) Returns strictly typed SanitizedCandidate[] with zero score/confidence properties.
 */
export function sanitizeCandidates(rawPayload: unknown): SanitizationReport {
  const strippedForbiddenKeys: string[] = [];
  const cleaned = stripForbiddenKeysDeep(rawPayload, strippedForbiddenKeys);

  const rawList: unknown[] = Array.isArray(cleaned)
    ? cleaned
    : cleaned &&
        typeof cleaned === "object" &&
        Array.isArray((cleaned as { candidates?: unknown }).candidates)
      ? (cleaned as { candidates: unknown[] }).candidates
      : [];

  const candidates: SanitizedCandidate[] = [];
  let droppedMalformedCount = 0;

  rawList.forEach((item, idx) => {
    // Allow unknown non-score extra keys to be stripped cleanly after forbidden-key removal
    if (!item || typeof item !== "object") {
      droppedMalformedCount++;
      return;
    }
    const obj = item as Record<string, unknown>;
    const rawType = obj.proposedType ?? obj.type;
    const normalizedType =
      typeof rawType === "string" ? rawType.trim().toUpperCase().replace(/\s+/g, "_") : rawType;
    const t1Raw =
      typeof obj.turnIndex1 === "number" && Number.isFinite(obj.turnIndex1)
        ? Math.trunc(obj.turnIndex1)
        : null;
    const t2Raw =
      typeof obj.turnIndex2 === "number" && Number.isFinite(obj.turnIndex2)
        ? Math.trunc(obj.turnIndex2)
        : null;

    const projected = {
      claim1Quote: obj.claim1Quote ?? obj.claim1 ?? obj.quote1,
      claim2Quote: obj.claim2Quote ?? obj.claim2 ?? obj.quote2,
      turnIndex1: t1Raw !== null && t1Raw > 0 ? t1Raw : null,
      turnIndex2: t2Raw !== null && t2Raw > 0 ? t2Raw : null,
      topic: obj.topic,
      proposedType: normalizedType,
      samePredicate:
        typeof obj.samePredicate === "boolean" ? obj.samePredicate : true,
      mutuallyExclusive:
        typeof obj.mutuallyExclusive === "boolean" ? obj.mutuallyExclusive : false,
      compossible:
        typeof obj.compossible === "boolean" ? obj.compossible : false,
      explanation: obj.explanation,
      inferenceBridge:
        typeof obj.inferenceBridge === "string" && obj.inferenceBridge.trim()
          ? obj.inferenceBridge.trim()
          : null,
    };

    const parsed = RawCandidateItemSchema.safeParse(projected);
    if (!parsed.success) {
      droppedMalformedCount++;
      return;
    }

    candidates.push({
      id: `cand_${idx + 1}`,
      claim1Quote: parsed.data.claim1Quote.trim(),
      claim2Quote: parsed.data.claim2Quote.trim(),
      turnIndex1: parsed.data.turnIndex1 ?? null,
      turnIndex2: parsed.data.turnIndex2 ?? null,
      topic: parsed.data.topic.trim(),
      proposedType: parsed.data.proposedType,
      samePredicate: parsed.data.samePredicate,
      mutuallyExclusive: parsed.data.mutuallyExclusive,
      compossible: parsed.data.compossible,
      explanation: parsed.data.explanation.trim(),
      inferenceBridge: parsed.data.inferenceBridge ?? null,
    });
  });

  return {
    candidates,
    strippedForbiddenKeys,
    droppedMalformedCount,
  };
}
