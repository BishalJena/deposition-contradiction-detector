import { describe, expect, it } from "vitest";
import { sanitizeCandidates } from "../schema";
import {
  chunkTurnsByWords,
  ProviderKeyMismatchError,
  resolveProvider,
  sanitizeErrorMessage,
} from "../provider";
import { buildSinglePassUserPrompt } from "../prompts";
import { parseTranscript, runDeterministicPipeline } from "@/lib/engine";
import { MARCUS_WEBB_TRANSCRIPT_1, MARCUS_WEBB_TRANSCRIPT_2 } from "@/data/presets";

describe("LLM Boundary Firewall (Hard Rule #3 Enforcement)", () => {
  it("strips injected confidence, score, probability, and severity keys recursively", () => {
    const poisonedPayload = {
      overallConfidence: 0.97,
      candidates: [
        {
          claim1Quote: "I was at home all evening.",
          claim2Quote:
            "I think I went out briefly to get some groceries, maybe around 7:30, but came right back.",
          turnIndex1: 1,
          turnIndex2: 1,
          topic: "Evening Whereabouts",
          proposedType: "direct", // lowercase normalization check
          explanation: "Contradicts staying home all evening.",
          inferenceBridge: null,
          confidence: 0.99,
          confidenceScore: 99,
          llm_score: 100,
          probability: 0.98,
          severity: "HIGH",
          certaintyRating: 95,
          nested: { hiddenScore: 88 },
        },
      ],
    };

    const report = sanitizeCandidates(poisonedPayload);
    expect(report.candidates.length).toBe(1);
    expect(report.candidates[0].proposedType).toBe("DIRECT");
    expect(report.strippedForbiddenKeys.length).toBeGreaterThanOrEqual(7);

    const serializedKeys = Object.keys(report.candidates[0]).join(" ");
    expect(serializedKeys).not.toMatch(/confidence|score|prob|severity|rating|certainty/i);

    const t1 = parseTranscript(MARCUS_WEBB_TRANSCRIPT_1, "March");
    const t2 = parseTranscript(MARCUS_WEBB_TRANSCRIPT_2, "Sept");

    const cleanReport = sanitizeCandidates({
      candidates: [
        {
          claim1Quote: "I was at home all evening.",
          claim2Quote:
            "I think I went out briefly to get some groceries, maybe around 7:30, but came right back.",
          turnIndex1: 1,
          turnIndex2: 1,
          topic: "Evening Whereabouts",
          proposedType: "DIRECT",
          explanation: "Contradicts staying home all evening.",
          inferenceBridge: null,
        },
      ],
    });

    const poisonedRun = runDeterministicPipeline({
      transcript1: t1,
      transcript2: t2,
      candidates: report.candidates,
      mode: "live",
      provider: "test",
      model: "test",
    });

    const cleanRun = runDeterministicPipeline({
      transcript1: t1,
      transcript2: t2,
      candidates: cleanReport.candidates,
      mode: "live",
      provider: "test",
      model: "test",
    });

    expect(poisonedRun.actionable[0].confidence.score).toBe(
      cleanRun.actionable[0].confidence.score
    );
  });

  it("coerces 0-based turnIndex to null instead of dropping valid candidates", () => {
    const report = sanitizeCandidates({
      candidates: [
        {
          claim1Quote: "I was at home all evening.",
          claim2Quote: "I went out around 7:30.",
          turnIndex1: 0,
          turnIndex2: -1,
          topic: "Whereabouts",
          proposedType: "DIRECT",
          explanation: "Direct conflict.",
        },
      ],
    });
    expect(report.candidates.length).toBe(1);
    expect(report.candidates[0].turnIndex1).toBeNull();
    expect(report.candidates[0].turnIndex2).toBeNull();
  });

  it("scrubs API key secrets (even short ones) from error messages", () => {
    const fakeKey = "AIzaSyFakeSecretKeyValue1234567890";
    const err = new Error(`Request failed with key ${fakeKey} and sk-ant-api03-abcdef123456`);
    const safe = sanitizeErrorMessage(err, fakeKey);
    expect(safe).not.toContain(fakeKey);
    expect(safe).not.toContain("sk-ant-api03");
    expect(safe).toContain("[REDACTED]");
  });

  it("rejects mismatched provider + key prefix to prevent forwarding secrets to wrong host", () => {
    expect(() =>
      resolveProvider({
        provider: "openai",
        apiKey: "sk-ant-api03-fakekey1234567890",
      })
    ).toThrow(ProviderKeyMismatchError);
  });

  it("escapes XML attribute injection in transcript labels and includes explicit JSON contract", () => {
    const t1 = parseTranscript(MARCUS_WEBB_TRANSCRIPT_1, 'Dep 1"><script>evil</script>');
    const t2 = parseTranscript(MARCUS_WEBB_TRANSCRIPT_2, "Dep 2");
    const prompt = buildSinglePassUserPrompt(t1, t2);
    expect(prompt).not.toContain('"><script>');
    expect(prompt).toContain('"claim1Quote"');
    expect(prompt).toContain('"proposedType"');
  });

  it("chunks long transcripts cleanly while preserving [Turn N] markers", () => {
    const turns = Array.from(
      { length: 60 },
      (_, i) =>
        `Q: Question number ${i + 1} regarding the contract and events of November 3rd in detail?\nA: ${"Detailed sworn testimony statement ".repeat(15)}for turn ${i + 1}.`
    ).join("\n\n");
    const parsed = parseTranscript(turns, "Long Dep");
    const chunks = chunkTurnsByWords(parsed, 1000);
    expect(chunks.length).toBeGreaterThanOrEqual(3);
    expect(chunks[0]).toContain("[Turn 1 |");
    expect(chunks[chunks.length - 1]).toContain("[Turn 60 |");
  });
});
