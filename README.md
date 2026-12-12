# Deposition Contradiction Detector

A legal deposition review workspace that compares two sworn transcripts from the same witness, separates **Direct**, **Inferential**, and **False Positive** contradictions, keeps false positives out of counsel's primary workflow, and computes **100% deterministic, auditable confidence scores** with zero LLM score, label, or boolean pass-through.

## Quick Start (One Command)

```bash
./run.sh
```

> **API Key:** Set `ANTHROPIC_API_KEY` (prioritized when present), `GEMINI_API_KEY`, `OPENAI_API_KEY`, or `OPENROUTER_API_KEY` in `.env.local` (copy `.env.example` → `.env.local`) or in your shell environment before running `./run.sh`. You can also enter a session-only key directly in the in-app **API Settings** dialog (held in browser memory only, never persisted to disk).

`./run.sh` works from any directory, verifies Node.js (`>= 18.18`), runs `npm ci` if `node_modules/` is missing, builds the production bundle when needed, selects a free port starting at `3000`, and starts the app.

For hot-reload development:

```bash
npm install && npm run dev
```

## Verification & Evaluation

```bash
npm test        # 37 Vitest unit, property, API-route, and LLM-firewall tests
npm run eval    # 15 per-item golden assertions + 4-field zero-circularity invariance checks
npm run lint    # ESLint (including src/lib/engine LLM-import firewall)
npm run typecheck
npm run build
```

## How the Deterministic Confidence Engine Works

**Hard Rule:** The LLM is never asked for—and structurally cannot return—any confidence score, probability, or severity rating. `src/lib/engine/` is strictly isolated from all LLM SDKs (enforced by ESLint `no-restricted-imports` + unit tests), `src/lib/llm/schema.ts` recursively strips score-like keys before Zod `.strict()` validation, and `ConfidenceScoringInput` accepts **zero LLM labels or booleans**.

Every confidence score (`5%–99%`, or `0%` quarantined) is computed strictly from transcript text:

```text
Score = GroundingGate × clamp(5, HardCap, F1 + F2 + F3 + F4 + F5)
```

| Component | Range | Deterministic Signal |
|---|---|---|
| **Multiplicative Grounding Gate** | `1.0` / `0.95` / `0.80` / `0.0` | Verifies both quotes exist verbatim (`1.0`), NFKC/smart-quote normalized (`0.95`), or contiguous token-run matched (`0.80`) in the source transcripts. Ungrounded/hallucinated quotes receive `0.0` and are quarantined. |
| **F1 · Conflict Evidence** | `0 to +45` | Text-derived polarity flips (ignoring epistemic `"don't remember"` & meta-negations `"I didn't say I'd never"`), universal-quantifier violations (`all evening`, `never`, `alone`), circular 24h meridiem-aware time deltas (`11:50 PM` vs `12:05 AM` = `15m` FP; `8:00 AM` vs `8:05 PM` = `715m` meridiem conflict), same-unit numeric deltas, and closed-class semantic oppositions (`green` vs `red`). Zero dependency on LLM labels or booleans. |
| **F2 · Statement Certainty** | `0 to +25` | Per-statement epistemic audit (`10.5` baseline + `+2.0` unhedged absolute headroom per side minus full-answer hedge deductions), with an asymmetric admission rule for hedged confessions breaking an unhedged alibi. |
| **F3 · Factual Specificity** | `0 to +15` | Concrete named entities, dates, clock times, currency/quantities, and word-durations anchored across `(Q1, A1, Q2, A2)`. |
| **F4 · Scope Alignment** | `0 to +15` | Paraphrase-resilient alignment (`+10` floor + overlap) minus targeted question-scope shift deductions (`speak` vs `see`, `warehouse` vs `area`), moderated when the witness volunteered a broad denial. |
| **F5 · Mitigations & Hard Caps** | `-45 to 0` | Same-predicate imprecise time (`≤20m` + hedge) or numeric (`≤10%` + hedge), compossible reconciliations (`"might have done both"`), and consistent testimony trigger `-30/-35` + a **hard cap of `20%`** and deterministic `FALSE_POSITIVE` suppression. |

## What Changed vs. What Was Kept

- **Kept:** Two-transcript side-by-side witness comparison, the **Marcus Webb** (March vs. September 2023) benchmark pre-loaded as default, and the 3-type legal taxonomy (`DIRECT`, `INFERENTIAL`, `FALSE_POSITIVE`).
- **Changed / Built:**
  - Replaced broken browser-side `fetch("https://api.anthropic.com/v1/messages")` with server-side API routes (`/api/analyze`, `/api/verify-key`, `/api/health`) supporting Anthropic (default when configured), Gemini, OpenAI, and OpenRouter with retries, timeouts, key redaction, and bounded-concurrency map-reduce chunking for long depositions (`>6,000` words).
  - Added a multi-strategy deposition parser (`Q:/A:`, `Q./A.`, court-reporter numbered lines, `BY MR./THE WITNESS:`, page-header/objection filtering, and unstructured prose fallback).
  - Replaced unverified LLM chips with the multiplicative quote-grounding gate, deterministic guardrails, and the 5-factor zero-circularity confidence engine.
  - Built a light, minimal **shadcn/ui** legal workspace: asymmetric split layout (plus mobile pane switcher), editorial `Source Serif 4` cited excerpts with verbatim/normalized highlights, interactive 5-bar `"Why X%?"` disclosure, collapsed-by-default false-positive drawer, counsel triage (`Mark` / `Dismiss`), keyboard shortcuts (`j`/`k`, `m`, `x`, `e`, `⌘+Enter`, `?`), stale-transcript protection, and Markdown/print **Impeachment Brief** export.

## Scope & Next Steps for Multi-Tenant Production

- **Open-world semantic exclusion:** Pure lexical/rule `F1` covers denials, totalizers, temporal/numeric deltas, and closed-class attributes (`colors`, `directions`, `transport`). For open-world semantic contradictions with zero negation or numbers (e.g., *"I was in Tokyo"* vs. *"I was in Paris"*), the next production step is dropping a frozen local NLI cross-encoder (e.g., `DeBERTa-v3-mnli` via ONNX) into `F1`—remaining 100% deterministic and decoupled from the generative LLM.
- **Deployment hardening:** This repo is scoped for single-command local execution (`./run.sh`); multi-tenant deployment would add user authentication and per-tenant rate limiting in front of `/api/analyze`.
