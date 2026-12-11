# Deposition Contradiction Detector

A production-ready legal deposition review workspace that compares two sworn transcripts from the same witness, separates **Direct**, **Inferential**, and **False Positive** contradictions, keeps false positives out of the lawyer's workflow, and computes **100% deterministic, auditable confidence scores** with zero LLM score pass-through.

## Quick Start (One Command)

```bash
./run.sh
```

> **API Key:** Set `ANTHROPIC_API_KEY` (or `GEMINI_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`) in `.env.local` (copy `.env.example` → `.env.local`) or export it in your shell before running `./run.sh`. You can also paste a session-only API key directly in the in-app **API Settings** dialog.

`./run.sh` verifies Node.js (`>= 18.18`), runs `npm ci` if `node_modules/` is missing, builds the production Next.js bundle on first run, picks a free port starting at `3000`, and starts the app cleanly.

For hot-reload development:

```bash
npm install && npm run dev
```

## Verification & Evaluation Commands

```bash
npm test        # 37 Vitest unit, property, API-route, and LLM-firewall tests
npm run eval    # Deterministic benchmark + per-item golden & 4-field invariance checks
npm run lint    # ESLint (including src/lib/engine LLM-import firewall)
npm run typecheck
npm run build
```

## How the Deterministic Confidence Engine Works

**Hard Rule:** The LLM is never asked for—and structurally cannot return—any confidence score, probability, or severity rating. `src/lib/engine/` is strictly isolated from all LLM SDKs (enforced by ESLint `no-restricted-imports` + unit tests), and `src/lib/llm/schema.ts` recursively strips any score-like keys before Zod `.strict()` validation.

Every confidence score (`5%–99%`, or `0%` quarantined) is computed purely from transcript text via:

$$\text{Score} = \text{GroundingGate} \times \text{clamp}\bigl(5,\ \text{HardCap},\ F_1 + F_2 + F_3 + F_4 + F_5\bigr)$$

| Component | Range | What It Measures |
|---|---|---|
| **Multiplicative Grounding Gate** | `1.0` / `0.95` / `0.80` / `0.0` | Verifies both quotes exist verbatim (`1.0`), NFKC/smart-quote normalized (`0.95`), or contiguous token-run matched (`0.80`) in the source transcripts. Ungrounded/hallucinated quotes receive `0.0` and are quarantined. |
| **F1 · Conflict Evidence** | `0 to +45` | Text-derived polarity flips (ignoring epistemic `"don't remember"` & meta-negations `"I didn't say I'd never"`), universal-quantifier violations (`all evening`, `never`, `alone`), 24h meridiem-aware time deltas (`8:00 AM` vs `8:05 PM` = 725 min), same-unit numeric deltas, and closed-class semantic oppositions (`green` vs `red`). Zero dependency on LLM type labels. |
| **F2 · Statement Certainty** | `0 to +25` | Per-statement epistemic audit (`10.5` baseline + `+2.0` unhedged absolute headroom per side minus full-answer hedge deductions), with an asymmetric admission rule for hedged confessions breaking an unhedged alibi. |
| **F3 · Factual Specificity** | `0 to +15` | Concrete named entities, dates, clock times, currency/quantities, and word-durations anchored across `(Q1, A1, Q2, A2)`. |
| **F4 · Scope Alignment** | `0 to +15` | Paraphrase-resilient alignment (`+10` floor + overlap) minus targeted question-scope shift deductions (`speak` vs `see`, `warehouse` vs `area`), moderated when the witness volunteered a broad denial. |
| **F5 · Mitigations & Hard Caps** | `-45 to 0` | Same-predicate imprecise time (`≤20m` + hedge) or numeric (`≤10%` + hedge) and compossible reconciliations (`"might have done both"`) trigger `-30/-35` + a **hard cap of `20%`** and deterministic `FALSE_POSITIVE` suppression. |

## What Was Changed vs. Kept from the Starter Artifact

- **Kept:** Two-transcript side-by-side witness comparison, the **Marcus Webb** (March vs. September 2023) benchmark pre-loaded as default, and the 3-type legal taxonomy (`DIRECT`, `INFERENTIAL`, `FALSE_POSITIVE`).
- **Fixed / Upgraded:**
  - Replaced broken client-side `fetch("https://api.anthropic.com/v1/messages")` with secure server-side API routes (`/api/analyze`, `/api/verify-key`, `/api/health`) supporting Anthropic (default when configured), Gemini, OpenAI, and OpenRouter with backoff retries and long-transcript map-reduce chunking.
  - Added a multi-strategy deposition parser (`Q:/A:`, `Q./A.`, court-reporter numbered lines, `BY MR./THE WITNESS:`, objections/parentheticals, and unstructured prose fallback).
  - Replaced unverified LLM chips with deterministic quote grounding, false-positive guardrails, and the 5-factor zero-circularity confidence engine.
  - Redesigned the UI with light, minimal **shadcn/ui** components: asymmetric split workspace, editorial document excerpts with verbatim highlights, interactive 5-bar `"Why X%?"` formula disclosure, collapsed-by-default false-positive drawer, counsel triage (`Mark` / `Dismiss`), keyboard shortcuts (`j`/`k`, `m`, `x`, `e`, `⌘+Enter`, `?`), stale-transcript protection, and Markdown/print **Impeachment Brief** export.
