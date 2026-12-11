import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveProvider, verifyProviderKey, type LlmProviderName } from "@/lib/llm/provider";

const VerifySchema = z.object({
  provider: z.enum(["anthropic", "gemini", "openai", "openrouter"]).optional(),
  apiKey: z.string().max(300).optional(),
  model: z.string().max(120).optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = VerifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Invalid verification parameters." },
        { status: 400 }
      );
    }

    const resolved = resolveProvider({
      provider: parsed.data.provider as LlmProviderName | undefined,
      apiKey: parsed.data.apiKey,
      model: parsed.data.model,
    });

    if (!resolved) {
      return NextResponse.json(
        { ok: false, error: "No API key provided or found in environment." },
        { status: 401 }
      );
    }

    const check = await verifyProviderKey(resolved);
    return NextResponse.json(
      { ...check, source: resolved.source },
      { status: check.ok ? 200 : 401 }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Key verification failed unexpectedly." },
      { status: 500 }
    );
  }
}
