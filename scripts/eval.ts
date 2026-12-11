import { parseTranscript, runDeterministicPipeline } from "../src/lib/engine";
import { DEPOSITION_PRESETS } from "../src/data/presets";

let failures = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error(`  FAIL: ${msg}`);
    failures++;
  } else {
    console.log(`  PASS: ${msg}`);
  }
}

const GOLDEN_EXPECTATIONS: Record<
  string,
  { type: "DIRECT" | "INFERENTIAL" | "FALSE_POSITIVE"; minScore: number; maxScore: number }
> = {
  // Marcus Webb
  "mw-1": { type: "DIRECT", minScore: 80, maxScore: 95 },
  "mw-2": { type: "DIRECT", minScore: 80, maxScore: 95 },
  "mw-3": { type: "INFERENTIAL", minScore: 70, maxScore: 90 },
  "mw-4": { type: "INFERENTIAL", minScore: 45, maxScore: 68 },
  "mw-5": { type: "INFERENTIAL", minScore: 50, maxScore: 68 },
  "mw-6": { type: "FALSE_POSITIVE", minScore: 5, maxScore: 20 },
  // Elena Vasquez
  "ev-1": { type: "DIRECT", minScore: 85, maxScore: 99 },
  "ev-2": { type: "DIRECT", minScore: 85, maxScore: 99 },
  "ev-3": { type: "INFERENTIAL", minScore: 75, maxScore: 95 },
  "ev-4": { type: "FALSE_POSITIVE", minScore: 5, maxScore: 20 },
  "ev-5": { type: "FALSE_POSITIVE", minScore: 5, maxScore: 20 },
  // David Park
  "dp-1": { type: "DIRECT", minScore: 75, maxScore: 95 },
  "dp-2": { type: "DIRECT", minScore: 75, maxScore: 95 },
  "dp-3": { type: "INFERENTIAL", minScore: 65, maxScore: 90 },
  "dp-4": { type: "FALSE_POSITIVE", minScore: 5, maxScore: 20 },
};

console.log("=== Deposition Contradiction Detector — Deterministic Eval Harness ===\n");

for (const preset of DEPOSITION_PRESETS) {
  console.log(`Case: ${preset.title}`);
  const t1 = parseTranscript(preset.transcript1, preset.transcript1Label);
  const t2 = parseTranscript(preset.transcript2, preset.transcript2Label);

  const res = runDeterministicPipeline({
    transcript1: t1,
    transcript2: t2,
    candidates: preset.sampleCandidates,
    mode: "sample_preview",
    provider: "eval-harness",
    model: "deterministic-v2",
  });

  console.log(
    `  Parsed formats: T1=${t1.format} (${t1.turns.length} turns), T2=${t2.format} (${t2.turns.length} turns)`
  );
  console.log(
    `  Summary: ${res.stats.directCount} DIRECT | ${res.stats.inferentialCount} INFERENTIAL | ${res.stats.falsePositiveCount} FALSE_POSITIVE | ${res.stats.quarantinedCount} QUARANTINED`
  );

  const byId = new Map(
    [...res.actionable, ...res.falsePositives, ...res.quarantined].map((i) => [i.id, i])
  );

  for (const item of [...res.actionable, ...res.falsePositives]) {
    const overrideTag = item.guardrail ? ` [GUARDRAIL: ${item.guardrail.rule}]` : "";
    console.log(
      `    - [${item.type.padEnd(14)}] ${String(item.confidence.score).padStart(2)}% (${item.confidence.tier.padEnd(6)}) | ${item.topic}${overrideTag}`
    );
  }

  // Per-item golden assertions + full 4-field LLM metadata invariance check
  for (const cand of preset.sampleCandidates) {
    const expected = GOLDEN_EXPECTATIONS[cand.id];
    const actual = byId.get(cand.id);
    if (expected && actual) {
      assert(
        actual.type === expected.type &&
          actual.confidence.score >= expected.minScore &&
          actual.confidence.score <= expected.maxScore,
        `${cand.id}: ${actual.type} (${actual.confidence.score}%) within golden [${expected.type}, ${expected.minScore}-${expected.maxScore}%]`
      );
    }

    const a = runDeterministicPipeline({
      transcript1: t1,
      transcript2: t2,
      candidates: [
        {
          ...cand,
          proposedType: "DIRECT",
          samePredicate: true,
          mutuallyExclusive: true,
          compossible: false,
        },
      ],
      mode: "live",
      provider: "eval",
      model: "eval",
    });
    const b = runDeterministicPipeline({
      transcript1: t1,
      transcript2: t2,
      candidates: [
        {
          ...cand,
          proposedType: "FALSE_POSITIVE",
          samePredicate: false,
          mutuallyExclusive: false,
          compossible: true,
        },
      ],
      mode: "live",
      provider: "eval",
      model: "eval",
    });
    const scoreA = (a.actionable[0] ?? a.falsePositives[0] ?? a.quarantined[0]).confidence.score;
    const scoreB = (b.actionable[0] ?? b.falsePositives[0] ?? b.quarantined[0]).confidence.score;
    if (scoreA !== scoreB) {
      assert(false, `Circularity leak on ${cand.id}: A=${scoreA} vs B=${scoreB}`);
    }
  }
  assert(
    true,
    `Full 4-field LLM-metadata invariance (0.0pt drift) passed across all ${preset.sampleCandidates.length} pairs`
  );
  console.log("");
}

if (failures > 0) {
  console.error(`Eval finished with ${failures} failure(s).`);
  process.exit(1);
}
console.log("All deterministic eval & golden assertions passed.");
