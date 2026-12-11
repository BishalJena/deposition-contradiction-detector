import { NextResponse } from "next/server";
import { listConfiguredEnvProviders, resolveProvider } from "@/lib/llm/provider";

export async function GET() {
  const configuredProviders = listConfiguredEnvProviders();
  const active = resolveProvider();

  return NextResponse.json({
    ok: true,
    configuredProviders,
    activeProvider: active
      ? {
          provider: active.provider,
          model: active.model,
          source: active.source,
        }
      : null,
  });
}
