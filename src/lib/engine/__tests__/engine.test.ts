import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  parseTranscript,
  groundQuote,
  compareTemporalAndNumeric,
  computeDeterministicConfidence,
  detectScopeShift,
  runDeterministicPipeline,
  generateImpeachmentBriefMarkdown,
} from "../index";
import {
  DEPOSITION_PRESETS,
  MARCUS_WEBB_TRANSCRIPT_1,
  MARCUS_WEBB_TRANSCRIPT_2,
} from "@/data/presets";

describe("Hard Rule #3 Firewall: Deterministic engine is 100% LLM-independent", () => {
  it("contains zero imports of any LLM SDK or src/lib/llm inside src/lib/engine", () => {
    const engineDir = path.resolve(__dirname, "..");
    const files = fs
      .readdirSync(engineDir)
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));

    for (const file of files) {
      const src = fs.readFileSync(path.join(engineDir, file), "utf8");
      expect(src).not.toMatch(/@anthropic-ai\/sdk|@google\/genai|openai|\/llm\//i);
    }
  });

  it("produces 0.0 points of drift when flipping proposedType AND all LLM booleans simultaneously", () => {
    const t1 = parseTranscript(MARCUS_WEBB_TRANSCRIPT_1, "March 2023");
    const t2 = parseTranscript(MARCUS_WEBB_TRANSCRIPT_2, "September 2023");

    for (const cand of DEPOSITION_PRESETS[0].sampleCandidates) {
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
        provider: "test",
        model: "test",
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
        provider: "test",
        model: "test",
      });

      const scoreA = (a.actionable[0] ?? a.falsePositives[0] ?? a.quarantined[0]).confidence.score;
      const scoreB = (b.actionable[0] ?? b.falsePositives[0] ?? b.quarantined[0]).confidence.score;
      expect(scoreA).toBe(scoreB);
    }
  });
});

describe("Multi-Strategy Transcript Parser", () => {
  it("parses standard Q:/A: transcripts with witness metadata and exact line numbers", () => {
    const parsed = parseTranscript(MARCUS_WEBB_TRANSCRIPT_1, "Deposition 1");
    expect(parsed.format).toBe("qa_colon");
    expect(parsed.witnessName).toBe("Marcus Webb");
    expect(parsed.depositionDate).toBe("March 14, 2023");
    expect(parsed.turns.length).toBe(6);
    expect(parsed.turns[0].question).toContain("evening of November 3rd");
    expect(parsed.turns[0].answer).toContain("at home all evening");
  });

  it("parses court-reporter numbered Q./A. transcripts and strips page headers & objections", () => {
    const raw = `Deposition of David Park — May 2, 2023\nPage 14\nVERITEXT LEGAL SOLUTIONS\n 1  Q.  What color was the light?\n 2  A.  The light was green.\nPage 15\n 3      MR. HALE: Objection to form.\n 4  Q.  Were you alone?\n 5  A.  No, I was completely alone.`;
    const parsed = parseTranscript(raw, "May 2023");
    expect(parsed.format).toBe("numbered_qa");
    const qaTurns = parsed.turns.filter((t) => t.role === "qa");
    expect(qaTurns.length).toBe(2);
    expect(qaTurns[0].answer).toBe("The light was green.");
    expect(qaTurns[0].answer).not.toContain("Page 15");
    expect(qaTurns[0].answer).not.toContain("VERITEXT");
  });

  it("parses speaker-block transcripts (BY MR. / THE WITNESS:)", () => {
    const raw = `Deposition of Jane Roe — April 1, 2024\n\nBY MR. ADAMS: Did you attend the meeting?\nTHE WITNESS: No, I was out of state.\nBY MR. ADAMS: Did you sign the minutes?\nTHE WITNESS: No, never.`;
    const parsed = parseTranscript(raw, "April 2024");
    expect(parsed.format).toBe("speaker_blocks");
    expect(parsed.turns.length).toBe(2);
    expect(parsed.turns[0].answer).toContain("out of state");
  });

  it("falls back gracefully on unstructured prose without returning 0 turns", () => {
    const raw = `The witness stated she was in Boston all weekend.\n\nShe later noted she never left her hotel room.`;
    const parsed = parseTranscript(raw, "Unstructured");
    expect(parsed.format).toBe("unstructured");
    expect(parsed.turns.length).toBe(2);
  });
});

describe("Multiplicative Quote Grounding Gate & Disambiguation", () => {
  const t1 = parseTranscript(MARCUS_WEBB_TRANSCRIPT_1, "March 2023");

  it("grounds exact quotes with multiplier 1.0", () => {
    const g = groundQuote("I was at home all evening.", t1, 1);
    expect(g.quality).toBe("EXACT");
    expect(g.multiplier).toBe(1.0);
    expect(g.turnIndex).toBe(1);
    expect(g.startChar).toBeGreaterThanOrEqual(0);
  });

  it("grounds smart-quote & em-dash variants via NORMALIZED tier (0.95)", () => {
    const g = groundQuote(
      "No. I\u2019d never heard of him before this whole thing started.",
      t1,
      6
    );
    expect(g.quality).toBe("NORMALIZED");
    expect(g.multiplier).toBe(0.95);
    expect(g.turnIndex).toBe(6);
  });

  it("disambiguates duplicate short quotes across turns using preferredTurnIndex", () => {
    const raw = `Q: Did you sign it?\nA: No.\n\nQ: Did you email him?\nA: No.`;
    const parsed = parseTranscript(raw, "T1");
    const g1 = groundQuote("No.", parsed, 1);
    const g2 = groundQuote("No.", parsed, 2);
    expect(g1.turnIndex).toBe(1);
    expect(g2.turnIndex).toBe(2);
    expect(g1.startChar).not.toBe(g2.startChar);
  });

  it("hard-quarantines hallucinated quotes with multiplier 0.0 and final score 0", () => {
    const t2 = parseTranscript(MARCUS_WEBB_TRANSCRIPT_2, "Sept 2023");
    const res = runDeterministicPipeline({
      transcript1: t1,
      transcript2: t2,
      candidates: [
        {
          id: "hallucinated-1",
          claim1Quote: "I definitely stole the warehouse keys at midnight.",
          claim2Quote: "I handed the warehouse keys to Daniel Cho personally.",
          turnIndex1: 1,
          turnIndex2: 1,
          topic: "Fabricated Claim",
          proposedType: "DIRECT",
          samePredicate: true,
          mutuallyExclusive: true,
          compossible: false,
          explanation: "Hallucinated by LLM.",
          inferenceBridge: null,
        },
      ],
      mode: "live",
      provider: "test",
      model: "test",
    });

    expect(res.actionable.length).toBe(0);
    expect(res.quarantined.length).toBe(1);
    expect(res.quarantined[0].confidence.score).toBe(0);
    expect(res.quarantined[0].isQuarantined).toBe(true);
  });
});

describe("24-Hour Meridiem-Aware & Cross-Midnight Temporal/Numeric Engine", () => {
  it("distinguishes 8:00 AM vs 8:05 PM as a 715-minute meridiem conflict, NOT 5 minutes", () => {
    const cmp = compareTemporalAndNumeric(
      "At 8:00 AM sharp.",
      "At 8:00 AM sharp.",
      "What time did it arrive?",
      "At 8:05 PM that evening.",
      "At 8:05 PM that evening.",
      "What time did it arrive?"
    );
    expect(cmp.meridiemMismatch).toBe(true);
    expect(cmp.timeDeltaMinutes).toBe(715);
  });

  it("handles cross-midnight 11:50 PM vs 12:05 AM as a 15-minute imprecise FP, NOT a 1425m conflict", () => {
    const t1 = parseTranscript("Q: What time did you lock up?\nA: Around 11:50 PM.", "T1");
    const t2 = parseTranscript("Q: What time did you lock up?\nA: About 12:05 AM.", "T2");
    const cmp = compareTemporalAndNumeric(
      "Around 11:50 PM.",
      "Around 11:50 PM.",
      "What time did you lock up?",
      "About 12:05 AM.",
      "About 12:05 AM.",
      "What time did you lock up?"
    );
    expect(cmp.timeDeltaMinutes).toBe(15);
    expect(cmp.meridiemMismatch).toBe(false);

    const res = runDeterministicPipeline({
      transcript1: t1,
      transcript2: t2,
      candidates: [
        {
          id: "cross-midnight",
          claim1Quote: "Around 11:50 PM.",
          claim2Quote: "About 12:05 AM.",
          turnIndex1: 1,
          turnIndex2: 1,
          topic: "Store Closing Time",
          proposedType: "DIRECT",
          samePredicate: true,
          mutuallyExclusive: true,
          compossible: false,
          explanation: "15-minute cross-midnight gap.",
          inferenceBridge: null,
        },
      ],
      mode: "live",
      provider: "test",
      model: "test",
    });

    expect(res.actionable.length).toBe(0);
    expect(res.falsePositives.length).toBe(1);
    expect(res.falsePositives[0].confidence.score).toBeLessThanOrEqual(20);
    expect(res.falsePositives[0].guardrail?.rule).toBe("TEMPORAL_PRECISION_TOLERANCE");
  });

  it("does NOT trigger false meridiemMismatch on multi-time claims like '10am and 7pm' vs '7:05pm'", () => {
    const cmp = compareTemporalAndNumeric(
      "I was at work at 10:00 AM and got home around 7:00 PM.",
      "I was at work at 10:00 AM and got home around 7:00 PM.",
      "Walk through your day.",
      "I got home at 7:05 PM.",
      "I got home at 7:05 PM.",
      "What time did you get home?"
    );
    expect(cmp.timeDeltaMinutes).toBe(5);
    expect(cmp.meridiemMismatch).toBe(false);
  });

  it("parses 24-hour clock times (14:30 vs 18:45 = 255 min)", () => {
    const cmp = compareTemporalAndNumeric(
      "The badge log shows 14:30.",
      "The badge log shows 14:30.",
      "What time was entry?",
      "I entered at 18:45.",
      "I entered at 18:45.",
      "What time was entry?"
    );
    expect(cmp.timeDeltaMinutes).toBe(255);
  });

  it("infers PM from sleep/evening context so 10:30 vs midnight is 90 minutes, not 810", () => {
    const cmp = compareTemporalAndNumeric(
      "Around 10, maybe 10:30.",
      "Around 10, maybe 10:30. I had work the next morning.",
      "What time did you go to sleep?",
      "Midnight maybe.",
      "It was late. Midnight maybe.",
      "What time did you go to sleep?"
    );
    expect(cmp.meridiemMismatch).toBe(false);
    expect(cmp.timeDeltaMinutes).toBe(90);
  });

  it("computes 5-minute delta for 'Around 8' vs '8:05' and suppresses as FP <= 20%", () => {
    const t1 = parseTranscript("Q: What time did you arrive?\nA: Around 8.", "T1");
    const t2 = parseTranscript("Q: What time did you arrive?\nA: 8:05.", "T2");
    const res = runDeterministicPipeline({
      transcript1: t1,
      transcript2: t2,
      candidates: [
        {
          id: "imprecise-time",
          claim1Quote: "Around 8.",
          claim2Quote: "8:05.",
          turnIndex1: 1,
          turnIndex2: 1,
          topic: "Arrival Time",
          proposedType: "DIRECT",
          samePredicate: true,
          mutuallyExclusive: false,
          compossible: true,
          explanation: "5-minute difference.",
          inferenceBridge: null,
        },
      ],
      mode: "live",
      provider: "test",
      model: "test",
    });

    expect(res.actionable.length).toBe(0);
    expect(res.falsePositives.length).toBe(1);
    expect(res.falsePositives[0].confidence.score).toBeLessThanOrEqual(20);
    expect(res.falsePositives[0].guardrail?.rule).toBe("TEMPORAL_PRECISION_TOLERANCE");
  });

  it("parses bare '50k' currency and separates hedged vs unhedged '$50,000' vs '$48,500'", () => {
    const cmpBare = compareTemporalAndNumeric(
      "Around 50k.",
      "Around 50k.",
      "How much?",
      "$48,500.",
      "$48,500.",
      "How much?"
    );
    expect(cmpBare.numericUnit).toBe("usd");
    expect(cmpBare.numericPctDelta).toBeCloseTo(0.03, 2);

    const tExact1 = parseTranscript("Q: How much?\nA: I paid $50,000.", "T1");
    const tExact2 = parseTranscript("Q: How much?\nA: I paid $48,500.", "T2");
    const resExact = runDeterministicPipeline({
      transcript1: tExact1,
      transcript2: tExact2,
      candidates: [
        {
          id: "num-exact",
          claim1Quote: "I paid $50,000.",
          claim2Quote: "I paid $48,500.",
          turnIndex1: 1,
          turnIndex2: 1,
          topic: "Invoice",
          proposedType: "INFERENTIAL",
          samePredicate: true,
          mutuallyExclusive: false,
          compossible: false,
          explanation: "Exact $1,500 discrepancy.",
          inferenceBridge: "Both figures were stated as exact totals.",
        },
      ],
      mode: "live",
      provider: "test",
      model: "test",
    });
    expect(resExact.actionable.length).toBe(1);
    expect(resExact.actionable[0].confidence.score).toBeGreaterThanOrEqual(45);
    expect(resExact.actionable[0].confidence.score).toBeLessThanOrEqual(65);
  });
});

describe("Consistent Witness, Scope-Shift & Vacuous Input Guards", () => {
  it("suppresses completely consistent testimony as FALSE_POSITIVE with score <= 20%", () => {
    const t1 = parseTranscript(
      "Q: Where were you on June 2nd?\nA: I was in Seattle at a medical conference.",
      "T1"
    );
    const t2 = parseTranscript(
      "Q: Where were you on June 2nd?\nA: I attended a medical conference in Seattle.",
      "T2"
    );
    const res = runDeterministicPipeline({
      transcript1: t1,
      transcript2: t2,
      candidates: [
        {
          id: "consistent-1",
          claim1Quote: "I was in Seattle at a medical conference.",
          claim2Quote: "I attended a medical conference in Seattle.",
          turnIndex1: 1,
          turnIndex2: 1,
          topic: "Location on June 2nd",
          proposedType: "FALSE_POSITIVE",
          samePredicate: true,
          mutuallyExclusive: false,
          compossible: true,
          explanation: "Consistent testimony.",
          inferenceBridge: null,
        },
      ],
      mode: "live",
      provider: "test",
      model: "test",
    });

    expect(res.actionable.length).toBe(0);
    expect(res.falsePositives.length).toBe(1);
    expect(res.falsePositives[0].confidence.score).toBeLessThanOrEqual(20);
  });

  it("does NOT falsely trigger speak_vs_see scope shift when both verbs appear in the same question", () => {
    const shift = detectScopeShift(
      "Did you see him speak to anyone?",
      "Did you see anyone that night?",
      "No.",
      "Yes."
    );
    expect(shift.detected).toBe(false);
  });

  it("handles empty candidate lists cleanly (identical / consistent transcripts)", () => {
    const t1 = parseTranscript(MARCUS_WEBB_TRANSCRIPT_1, "T1");
    const res = runDeterministicPipeline({
      transcript1: t1,
      transcript2: t1,
      candidates: [],
      mode: "live",
      provider: "test",
      model: "test",
    });
    expect(res.actionable.length).toBe(0);
    expect(res.falsePositives.length).toBe(0);
    expect(res.stats.totalCandidates).toBe(0);
  });
});

describe("Marcus Webb Benchmark End-to-End Ordering & Consistency", () => {
  const preset = DEPOSITION_PRESETS[0];
  const t1 = parseTranscript(preset.transcript1, preset.transcript1Label);
  const t2 = parseTranscript(preset.transcript2, preset.transcript2Label);
  const result = runDeterministicPipeline({
    transcript1: t1,
    transcript2: t2,
    candidates: preset.sampleCandidates,
    mode: "sample_preview",
    provider: "deterministic",
    model: "benchmark",
  });

  it("classifies 2 DIRECT, 3 INFERENTIAL, and suppresses 1 FALSE_POSITIVE out of actionable list", () => {
    expect(result.stats.directCount).toBe(2);
    expect(result.stats.inferentialCount).toBe(3);
    expect(result.stats.falsePositiveCount).toBe(1);
    expect(result.stats.quarantinedCount).toBe(0);
  });

  it("deterministically classifies Hargrove Street as INFERENTIAL even if LLM proposes DIRECT", () => {
    const hargrove = preset.sampleCandidates.find((c) => c.id === "mw-3")!;
    const res = runDeterministicPipeline({
      transcript1: t1,
      transcript2: t2,
      candidates: [{ ...hargrove, proposedType: "DIRECT" }],
      mode: "live",
      provider: "test",
      model: "test",
    });
    expect(res.actionable[0].type).toBe("INFERENTIAL");
    expect(res.actionable[0].guardrail?.rule).toBe("GEOGRAPHIC_SCOPE_INFERENCE");
  });

  it("ranks the 2 DIRECT contradictions (Whereabouts & Daniel Cho) above bedtime and neighbor Tom", () => {
    const whereabouts = result.actionable.find((i) => i.id === "mw-1")!;
    const danielCho = result.actionable.find((i) => i.id === "mw-2")!;
    const bedtime = result.actionable.find((i) => i.id === "mw-4")!;
    const tom = result.actionable.find((i) => i.id === "mw-5")!;
    const pizzaFP = result.falsePositives.find((i) => i.id === "mw-6")!;

    expect(whereabouts.type).toBe("DIRECT");
    expect(danielCho.type).toBe("DIRECT");
    expect(whereabouts.confidence.score).toBeGreaterThan(bedtime.confidence.score);
    expect(danielCho.confidence.score).toBeGreaterThan(tom.confidence.score);
    expect(tom.confidence.tier).toBe("MEDIUM");
    expect(pizzaFP.confidence.score).toBeLessThanOrEqual(20);
  });

  it("excludes false positives from exported Impeachment Brief and documents exclusion count", () => {
    const md = generateImpeachmentBriefMarkdown(result, new Set(), new Set());
    expect(md).toContain("Marcus Webb");
    expect(md).toContain("Direct Contradictions");
    expect(md).not.toContain("Pizza vs. Groceries");
    expect(md).toContain("1 candidate item(s) excluded as false positives");
  });
});

describe("Paraphrased Questions & Doubly-Hedged Assertions", () => {
  it("scores unhedged paraphrased direct contradiction above doubly-hedged 'maybe never' pair", () => {
    const gExact = {
      quality: "EXACT" as const,
      multiplier: 1,
      matchedText: "x",
      startChar: 0,
      endChar: 1,
      startLine: 1,
      endLine: 1,
      turnIndex: 1,
      citation: "Q1/A1 · L1",
    };

    const paraphrased = computeDeterministicConfidence({
      claim1: "No, I never drove that car.",
      claim2: "I was behind the wheel the whole time.",
      question1: "Were you driving the vehicle?",
      answer1: "No, I never drove that car.",
      question2: "Who was behind the wheel?",
      answer2: "I was behind the wheel the whole time.",
      grounding1: gExact,
      grounding2: gExact,
    });

    const doublyHedged = computeDeterministicConfidence({
      claim1: "I think maybe I never signed it.",
      claim2: "I believe I might have signed it.",
      question1: "Did you sign the document?",
      answer1: "I think maybe I never signed it.",
      question2: "Did you sign the document?",
      answer2: "I believe I might have signed it.",
      grounding1: gExact,
      grounding2: gExact,
    });

    expect(paraphrased.confidence.score).toBeGreaterThanOrEqual(80);
    expect(doublyHedged.confidence.score).toBeLessThan(65);
    expect(paraphrased.confidence.score - doublyHedged.confidence.score).toBeGreaterThanOrEqual(25);
  });
});
