import { NextResponse } from "next/server";
import { z } from "zod";
import { parseTranscript, runDeterministicPipeline } from "@/lib/engine";
import {
  extractCandidatesWithProvider,
  ProviderKeyMismatchError,
  resolveProvider,
  sanitizeErrorMessage,
  type LlmProviderName,
} from "@/lib/llm/provider";
import { DEPOSITION_PRESETS } from "@/data/presets";

const MAX_BODY_BYTES = 750_000;

const AnalyzeRequestSchema = z.object({
  transcript1: z.string().min(10, "Deposition 1 is too short to analyze.").max(250_000),
  transcript2: z.string().min(10, "Deposition 2 is too short to analyze.").max(250_000),
  label1: z.string().max(120).optional(),
  label2: z.string().max(120).optional(),
  mode: z.enum(["live", "sample_preview"]).optional().default("live"),
  presetId: z.string().max(64).optional(),
  providerOverride: z
    .object({
      provider: z.enum(["anthropic", "gemini", "openai", "openrouter"]).optional(),
      apiKey: z.string().max(300).optional(),
      model: z.string().max(120).optional(),
    })
    .optional(),
});

export async function POST(req: Request) {
  let rawKey: string | undefined;
  try {
    const contentLength = Number(req.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return NextResponse.json(
        { error: "PAYLOAD_TOO_LARGE", message: "Request body exceeds maximum size limit." },
        { status: 413 }
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: "INVALID_JSON", message: "Request body must be valid JSON." },
        { status: 400 }
      );
    }

    const parsed = AnalyzeRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "INVALID_INPUT",
          message: parsed.error.issues[0]?.message ?? "Invalid request payload.",
        },
        { status: 400 }
      );
    }

    const { transcript1, transcript2, label1, label2, mode, presetId, providerOverride } =
      parsed.data;
    rawKey = providerOverride?.apiKey;

    const parsedT1 = parseTranscript(transcript1, label1?.trim() || "Deposition 1");
    const parsedT2 = parseTranscript(transcript2, label2?.trim() || "Deposition 2");

    if (mode === "sample_preview") {
      const preset = DEPOSITION_PRESETS.find((p) => p.id === presetId);
      if (!preset) {
        return NextResponse.json(
          {
            error: "INVALID_SAMPLE",
            message: "Sample preview is only available for built-in legal presets.",
          },
          { status: 400 }
        );
      }

      const result = runDeterministicPipeline({
        transcript1: parsedT1,
        transcript2: parsedT2,
        candidates: preset.sampleCandidates,
        mode: "sample_preview",
        provider: "offline-sample",
        model: "deterministic-v2",
      });
      return NextResponse.json(result);
    }

    const resolved = resolveProvider(
      providerOverride
        ? {
            provider: providerOverride.provider as LlmProviderName | undefined,
            apiKey: providerOverride.apiKey,
            model: providerOverride.model,
          }
        : undefined
    );

    if (!resolved) {
      return NextResponse.json(
        {
          error: "NO_API_KEY",
          message:
            "No LLM API key is configured. Add ANTHROPIC_API_KEY, GEMINI_API_KEY, OPENAI_API_KEY, or OPENROUTER_API_KEY to .env.local or enter a session key in API Settings.",
        },
        { status: 401 }
      );
    }

    rawKey = resolved.apiKey;
    const extraction = await extractCandidatesWithProvider(parsedT1, parsedT2, resolved);

    const result = runDeterministicPipeline({
      transcript1: parsedT1,
      transcript2: parsedT2,
      candidates: extraction.candidates,
      mode: "live",
      provider: extraction.provider,
      model: extraction.model,
    });

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof ProviderKeyMismatchError) {
      return NextResponse.json(
        { error: "PROVIDER_KEY_MISMATCH", message: err.message },
        { status: 400 }
      );
    }

    const errName = err instanceof Error ? err.name : "";
    if (errName === "AbortError" || errName === "APIUserAbortError") {
      return NextResponse.json(
        {
          error: "PROVIDER_TIMEOUT",
          message: "The LLM provider timed out before completing extraction. Please retry.",
        },
        { status: 504 }
      );
    }

    const status = (err as { status?: number })?.status;
    const safeMsg = sanitizeErrorMessage(err, rawKey);

    if (status === 401 || status === 403) {
      return NextResponse.json(
        {
          error: "AUTH_FAILED",
          message: `API authentication failed. Verify your API key and quota. (${safeMsg})`,
        },
        { status: 401 }
      );
    }
    if (status === 429) {
      return NextResponse.json(
        {
          error: "RATE_LIMITED",
          message: "Provider rate limit reached. Please retry in a few seconds.",
        },
        { status: 429 }
      );
    }

    return NextResponse.json(
      {
        error: "ANALYSIS_FAILED",
        message: safeMsg || "Failed to analyze depositions.",
      },
      { status: 500 }
    );
  }
}
