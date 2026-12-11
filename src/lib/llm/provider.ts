import Anthropic from "@anthropic-ai/sdk";
import type { ParsedTranscript, SanitizedCandidate } from "@/lib/engine/types";
import {
  EXTRACTION_SYSTEM_PROMPT,
  CLAIM_LEDGER_SYSTEM_PROMPT,
  buildSinglePassUserPrompt,
  buildChunkLedgerPrompt,
  buildLedgerComparisonPrompt,
} from "./prompts";
import { sanitizeCandidates, type SanitizationReport } from "./schema";

export type LlmProviderName = "anthropic" | "gemini" | "openai" | "openrouter";

export interface ProviderOverride {
  provider?: LlmProviderName;
  apiKey?: string;
  model?: string;
}

export interface ResolvedProvider {
  provider: LlmProviderName;
  apiKey: string;
  model: string;
  source: "session_override" | "env";
}

export interface ExtractionResult {
  candidates: SanitizedCandidate[];
  provider: LlmProviderName;
  model: string;
  usedChunkedLedger: boolean;
  sanitization: Omit<SanitizationReport, "candidates">;
}

export class ProviderKeyMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderKeyMismatchError";
  }
}

const DEFAULT_MODELS: Record<LlmProviderName, string> = {
  anthropic: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-20250514",
  gemini: process.env.GEMINI_MODEL || "gemini-2.5-flash",
  openai: process.env.OPENAI_MODEL || "gpt-4o",
  openrouter: process.env.OPENROUTER_MODEL || "anthropic/claude-sonnet-4",
};

const LONG_TRANSCRIPT_WORD_THRESHOLD = 6000;
const REQUEST_TIMEOUT_MS = 65_000;
const MAX_RETRIES = 3;
const CHUNK_CONCURRENCY_LIMIT = 3;

export function listConfiguredEnvProviders(): LlmProviderName[] {
  const out: LlmProviderName[] = [];
  if (process.env.ANTHROPIC_API_KEY?.trim()) out.push("anthropic");
  if (process.env.GEMINI_API_KEY?.trim()) out.push("gemini");
  if (process.env.OPENAI_API_KEY?.trim()) out.push("openai");
  if (process.env.OPENROUTER_API_KEY?.trim()) out.push("openrouter");
  return out;
}

function getEnvKeyForProvider(p: LlmProviderName): string | null {
  const map: Record<LlmProviderName, string | undefined> = {
    anthropic: process.env.ANTHROPIC_API_KEY,
    gemini: process.env.GEMINI_API_KEY,
    openai: process.env.OPENAI_API_KEY,
    openrouter: process.env.OPENROUTER_API_KEY,
  };
  const val = map[p]?.trim();
  return val ? val : null;
}

export function detectProviderFromKeyPrefix(key: string): LlmProviderName | null {
  if (key.startsWith("sk-ant-")) return "anthropic";
  if (key.startsWith("sk-or-")) return "openrouter";
  if (key.startsWith("AIza")) return "gemini";
  if (key.startsWith("sk-")) return "openai";
  return null;
}

export function resolveProvider(override?: ProviderOverride): ResolvedProvider | null {
  if (override?.apiKey?.trim()) {
    const key = override.apiKey.trim();
    const detected = detectProviderFromKeyPrefix(key);
    if (override.provider && detected && detected !== override.provider) {
      throw new ProviderKeyMismatchError(
        `The provided API key looks like a ${detected} key, but provider "${override.provider}" is selected. Select ${detected} to avoid forwarding your key to the wrong API host.`
      );
    }
    const provider: LlmProviderName = override.provider ?? detected ?? "anthropic";
    return {
      provider,
      apiKey: key,
      model: override.model?.trim() || DEFAULT_MODELS[provider],
      source: "session_override",
    };
  }

  const preferred = override?.provider;
  const order: LlmProviderName[] = preferred
    ? [preferred, "anthropic", "gemini", "openai", "openrouter"]
    : ["anthropic", "gemini", "openai", "openrouter"];

  const seen = new Set<LlmProviderName>();
  for (const p of order) {
    if (seen.has(p)) continue;
    seen.add(p);
    const envKey = getEnvKeyForProvider(p);
    if (envKey) {
      return {
        provider: p,
        apiKey: envKey,
        model: override?.model?.trim() || DEFAULT_MODELS[p],
        source: "env",
      };
    }
  }
  return null;
}

export function sanitizeErrorMessage(err: unknown, secretKey?: string): string {
  let msg = err instanceof Error ? err.message : String(err);
  if (secretKey && secretKey.length > 0) {
    msg = msg.split(secretKey).join("[REDACTED]");
  }
  msg = msg.replace(
    /\b(sk-ant-[A-Za-z0-9_-]+|sk-or-[A-Za-z0-9_-]+|sk-[A-Za-z0-9_-]{12,}|AIza[A-Za-z0-9_-]{12,})\b/g,
    "[REDACTED]"
  );
  return msg;
}

async function withRetries<T>(fn: () => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const status = (err as { status?: number })?.status;
      const retryable =
        status === 429 || status === 500 || status === 502 || status === 503 || status === 529;
      if (!retryable || attempt === MAX_RETRIES) {
        throw err;
      }
      const backoffMs = Math.min(8000, 600 * Math.pow(2, attempt) + Math.random() * 400);
      await new Promise((r) => setTimeout(r, backoffMs));
    }
  }
  throw lastErr;
}

function extractJsonFromText(text: string): unknown {
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    try {
      const startObj = cleaned.indexOf("{");
      const endObj = cleaned.lastIndexOf("}");
      if (startObj !== -1 && endObj > startObj) {
        return JSON.parse(cleaned.slice(startObj, endObj + 1));
      }
      const startArr = cleaned.indexOf("[");
      const endArr = cleaned.lastIndexOf("]");
      if (startArr !== -1 && endArr > startArr) {
        return JSON.parse(cleaned.slice(startArr, endArr + 1));
      }
    } catch {
      // Fall through to clean error below
    }
    throw new Error("Model did not return valid JSON.");
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;

  async function runNext(): Promise<void> {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await worker(items[idx]);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => runNext());
  await Promise.all(workers);
  return results;
}

// Strict JSON Schema compatible across Anthropic Messages API, Bedrock, Vertex, and OpenAI
// (NO multi-type union arrays like ["integer", "null"]; optional fields omitted from `required`)
const ANTHROPIC_TOOL_SCHEMA = {
  type: "object" as const,
  properties: {
    candidates: {
      type: "array",
      items: {
        type: "object",
        properties: {
          claim1Quote: { type: "string", description: "Exact verbatim quote from Deposition 1" },
          claim2Quote: { type: "string", description: "Exact verbatim quote from Deposition 2" },
          turnIndex1: { type: "integer", description: "1-based turn number in Deposition 1" },
          turnIndex2: { type: "integer", description: "1-based turn number in Deposition 2" },
          topic: { type: "string", description: "Short factual topic label (2-6 words)" },
          proposedType: { type: "string", enum: ["DIRECT", "INFERENTIAL", "FALSE_POSITIVE"] },
          explanation: { type: "string", description: "Concise legal explanation" },
          inferenceBridge: {
            type: "string",
            description: "Required for INFERENTIAL: 1-sentence logical premise linking both claims",
          },
        },
        required: [
          "claim1Quote",
          "claim2Quote",
          "topic",
          "proposedType",
          "explanation",
        ],
      },
    },
  },
  required: ["candidates"],
};

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    candidates: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          claim1Quote: { type: "STRING" },
          claim2Quote: { type: "STRING" },
          turnIndex1: { type: "INTEGER", nullable: true },
          turnIndex2: { type: "INTEGER", nullable: true },
          topic: { type: "STRING" },
          proposedType: { type: "STRING", enum: ["DIRECT", "INFERENTIAL", "FALSE_POSITIVE"] },
          explanation: { type: "STRING" },
          inferenceBridge: { type: "STRING", nullable: true },
        },
        required: [
          "claim1Quote",
          "claim2Quote",
          "topic",
          "proposedType",
          "explanation",
        ],
      },
    },
  },
  required: ["candidates"],
};

async function callProviderJson(
  resolved: ResolvedProvider,
  systemPrompt: string,
  userPrompt: string,
  useContradictionSchema: boolean
): Promise<unknown> {
  return withRetries(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      if (resolved.provider === "anthropic") {
        const client = new Anthropic({ apiKey: resolved.apiKey, maxRetries: 0 });
        if (useContradictionSchema) {
          const response = await client.messages.create(
            {
              model: resolved.model,
              max_tokens: 8192,
              temperature: 0,
              system: systemPrompt,
              tools: [
                {
                  name: "report_contradictions",
                  description:
                    "Report extracted deposition contradiction candidates (no confidence scores).",
                  input_schema: ANTHROPIC_TOOL_SCHEMA,
                },
              ],
              tool_choice: { type: "tool", name: "report_contradictions" },
              messages: [{ role: "user", content: userPrompt }],
            },
            { signal: controller.signal }
          );
          if (response.stop_reason === "max_tokens") {
            throw new Error(
              "Model output reached token limit before finishing structured tool call. Try splitting longer transcripts."
            );
          }
          const toolBlock = response.content.find((b) => b.type === "tool_use");
          if (!toolBlock || toolBlock.type !== "tool_use") {
            throw new Error("Claude did not return structured tool output.");
          }
          return toolBlock.input;
        }

        const response = await client.messages.create(
          {
            model: resolved.model,
            max_tokens: 4096,
            temperature: 0,
            system: systemPrompt,
            messages: [{ role: "user", content: userPrompt }],
          },
          { signal: controller.signal }
        );
        const textBlock = response.content.find((b) => b.type === "text");
        if (!textBlock || textBlock.type !== "text") {
          throw new Error("Claude returned empty response.");
        }
        return extractJsonFromText(textBlock.text);
      }

      if (resolved.provider === "gemini") {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          resolved.model
        )}:generateContent`;

        const generationConfig: Record<string, unknown> = {
          temperature: 0,
          maxOutputTokens: 8192,
          responseMimeType: "application/json",
        };
        if (useContradictionSchema) {
          generationConfig.responseSchema = GEMINI_RESPONSE_SCHEMA;
        }

        const res = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": resolved.apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: userPrompt }] }],
            generationConfig,
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          const errBody = await res.text().catch(() => "");
          const error = new Error(
            `Gemini API error (${res.status}): ${errBody.slice(0, 300)}`
          ) as Error & { status?: number };
          error.status = res.status;
          throw error;
        }

        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) throw new Error("Gemini returned empty response.");
        return extractJsonFromText(text);
      }

      // OpenAI / OpenRouter compatible endpoint
      const endpoint =
        resolved.provider === "openrouter"
          ? "https://openrouter.ai/api/v1/chat/completions"
          : "https://api.openai.com/v1/chat/completions";

      const bodyPayload: Record<string, unknown> = {
        model: resolved.model,
        temperature: 0,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      };

      if (resolved.provider === "openai") {
        bodyPayload.response_format = { type: "json_object" };
      }

      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${resolved.apiKey}`,
        },
        body: JSON.stringify(bodyPayload),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        const error = new Error(
          `${resolved.provider} API error (${res.status}): ${errBody.slice(0, 300)}`
        ) as Error & { status?: number };
        error.status = res.status;
        throw error;
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content;
      if (!text) throw new Error(`${resolved.provider} returned empty response.`);
      return extractJsonFromText(text);
    } finally {
      clearTimeout(timer);
    }
  });
}

export function chunkTurnsByWords(transcript: ParsedTranscript, maxWords = 2500): string[] {
  const chunks: string[] = [];
  let buf: string[] = [];
  let count = 0;

  for (const turn of transcript.turns) {
    if (turn.role === "non_testimony") continue;
    const block =
      turn.role === "qa"
        ? `[Turn ${turn.index} | Lines ${turn.startLine}-${turn.endLine}]\nQ: ${turn.question}\nA: ${turn.answer}`
        : `[Turn ${turn.index} | Lines ${turn.startLine}-${turn.endLine}]\n${turn.answer}`;
    const words = block.split(/\s+/).length;
    if (count + words > maxWords && buf.length > 0) {
      chunks.push(buf.join("\n\n"));
      buf = [];
      count = 0;
    }
    buf.push(block);
    count += words;
  }
  if (buf.length > 0) chunks.push(buf.join("\n\n"));
  return chunks;
}

export async function extractCandidatesWithProvider(
  transcript1: ParsedTranscript,
  transcript2: ParsedTranscript,
  resolved: ResolvedProvider
): Promise<ExtractionResult> {
  const totalWords = transcript1.wordCount + transcript2.wordCount;
  let rawOutput: unknown;
  let usedChunkedLedger = false;

  if (totalWords <= LONG_TRANSCRIPT_WORD_THRESHOLD) {
    const prompt = buildSinglePassUserPrompt(transcript1, transcript2);
    rawOutput = await callProviderJson(resolved, EXTRACTION_SYSTEM_PROMPT, prompt, true);
  } else {
    // Bounded-concurrency map-reduce claim-ledger path for long depositions (>6,000 words)
    usedChunkedLedger = true;
    const chunks1 = chunkTurnsByWords(transcript1);
    const chunks2 = chunkTurnsByWords(transcript2);

    const ledgers1 = await mapWithConcurrency(chunks1, CHUNK_CONCURRENCY_LIMIT, (c) =>
      callProviderJson(
        resolved,
        CLAIM_LEDGER_SYSTEM_PROMPT,
        buildChunkLedgerPrompt(transcript1.label, c),
        false
      )
    );
    const ledgers2 = await mapWithConcurrency(chunks2, CHUNK_CONCURRENCY_LIMIT, (c) =>
      callProviderJson(
        resolved,
        CLAIM_LEDGER_SYSTEM_PROMPT,
        buildChunkLedgerPrompt(transcript2.label, c),
        false
      )
    );

    const prompt = buildLedgerComparisonPrompt(
      transcript1.label,
      JSON.stringify(ledgers1),
      transcript2.label,
      JSON.stringify(ledgers2)
    );
    rawOutput = await callProviderJson(resolved, EXTRACTION_SYSTEM_PROMPT, prompt, true);
  }

  const sanitized = sanitizeCandidates(rawOutput);
  return {
    candidates: sanitized.candidates,
    provider: resolved.provider,
    model: resolved.model,
    usedChunkedLedger,
    sanitization: {
      strippedForbiddenKeys: sanitized.strippedForbiddenKeys,
      droppedMalformedCount: sanitized.droppedMalformedCount,
    },
  };
}

export async function verifyProviderKey(
  resolved: ResolvedProvider
): Promise<{ ok: boolean; provider: LlmProviderName; model: string; error?: string }> {
  try {
    await callProviderJson(
      resolved,
      'Return ONLY JSON: {"ok": true}',
      'Respond with {"ok": true}',
      false
    );
    return { ok: true, provider: resolved.provider, model: resolved.model };
  } catch (err) {
    return {
      ok: false,
      provider: resolved.provider,
      model: resolved.model,
      error: sanitizeErrorMessage(err, resolved.apiKey),
    };
  }
}
