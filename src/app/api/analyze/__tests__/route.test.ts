import { describe, expect, it } from "vitest";
import { POST } from "../route";
import { MARCUS_WEBB_TRANSCRIPT_1, MARCUS_WEBB_TRANSCRIPT_2 } from "@/data/presets";

function makeRequest(body: string | object, headers: Record<string, string> = {}): Request {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  return new Request("http://localhost:3000/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: raw,
  });
}

describe("POST /api/analyze Route Hardening", () => {
  it("returns 400 INVALID_JSON on malformed JSON body", async () => {
    const res = await POST(makeRequest("{broken json"));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("INVALID_JSON");
  });

  it("returns 413 PAYLOAD_TOO_LARGE when Content-Length exceeds limit", async () => {
    const res = await POST(
      makeRequest({ transcript1: "x", transcript2: "y" }, { "content-length": "900000" })
    );
    expect(res.status).toBe(413);
    const data = await res.json();
    expect(data.error).toBe("PAYLOAD_TOO_LARGE");
  });

  it("returns 400 INVALID_INPUT when transcripts are too short", async () => {
    const res = await POST(makeRequest({ transcript1: "short", transcript2: "tiny" }));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("INVALID_INPUT");
  });

  it("returns 400 INVALID_SAMPLE when sample_preview is requested with unknown presetId", async () => {
    const res = await POST(
      makeRequest({
        transcript1: MARCUS_WEBB_TRANSCRIPT_1,
        transcript2: MARCUS_WEBB_TRANSCRIPT_2,
        mode: "sample_preview",
        presetId: "nonexistent-case",
      })
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("INVALID_SAMPLE");
  });

  it("returns 400 PROVIDER_KEY_MISMATCH when an Anthropic key is paired with OpenAI provider", async () => {
    const res = await POST(
      makeRequest({
        transcript1: MARCUS_WEBB_TRANSCRIPT_1,
        transcript2: MARCUS_WEBB_TRANSCRIPT_2,
        mode: "live",
        providerOverride: {
          provider: "openai",
          apiKey: "sk-ant-api03-fakekey1234567890",
        },
      })
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("PROVIDER_KEY_MISMATCH");
  });

  it("returns 200 with deterministic AnalysisResult for valid sample_preview", async () => {
    const res = await POST(
      makeRequest({
        transcript1: MARCUS_WEBB_TRANSCRIPT_1,
        transcript2: MARCUS_WEBB_TRANSCRIPT_2,
        mode: "sample_preview",
        presetId: "marcus-webb",
      })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.stats.directCount).toBe(2);
    expect(data.stats.inferentialCount).toBe(3);
    expect(data.stats.falsePositiveCount).toBe(1);
    expect(data.falsePositives[0].confidence.score).toBeLessThanOrEqual(20);
  });
});
