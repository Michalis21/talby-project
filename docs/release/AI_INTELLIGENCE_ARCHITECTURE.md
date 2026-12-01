# AI intelligence architecture

## Layers (fastest first)

1. **Deterministic engine** (`src/core/request-routing.cjs`, `intent.cjs`, `action-registry.cjs`): bilingual parsing of everyday commands. No model call. Decision p50 0.79 ms, p95 31 ms (evaluate-actions, 28 Nov).
2. **On-device AI** (`local-ai.cjs`, llama.cpp + Qwen3-4B Q4_K_M, or `ollama.cjs`): short answers, rewriting, classification fallback. Idles out to free memory.
3. **Cloud gateway** (`server/router.cjs`, `routing-policy.cjs`, `providers.cjs`): classifies the task (conversation, coding, summarisation, file analysis, data, reasoning, planning, research), picks the cheapest route in the needed tier (efficient or advanced), reserves budget before calling, streams, settles actual cost, retries at most 3 attempts with failover, never repeats a desktop action.

## Modes (user facing)

Automatic (default), Quality priority, Fast, Cost efficient, Local only, Manual. Local only has 0 cloud leaks in the routing fixtures. Manual never silently falls back to another model.

## Model catalogue

`server/model-registry.json`, prices checked 28 Nov 2026 against official pricing pages (one Moonshot entry dated 24 Oct). Efficient tier includes Claude Haiku 5.5, GPT-6 Luna, Gemini 3.5 Flash-Lite; advanced tier includes Claude Sonnet 5.5 and Opus 5.5, GPT-6.2, Gemini 4. Routes are activated only with fresh official price evidence (`validateRoutes` strict mode).

## Token efficiency

Stable system prefix; Anthropic `cache_control` once a conversation has 2+ turns; OpenAI automatic caching; bounded recent turns; per-plan output caps; tool definitions only for tasks that need them; no retry loops beyond 3 attempts.

## Status

| Capability | State |
|---|---|
| Classification, route choice, budgets, failover, streaming | Implemented, tested with mocked providers |
| Real provider calls | **Blocked**: no API keys, gateway not hosted |
| Cost per successful task | Instrumented (`/admin/api/financials`), no live data |

## Routing benchmark (28 Nov, Linux, fixtures)

From `node scripts/evaluate-routing.cjs`:

| Mode | deterministic | local | cloud-efficient | cloud-advanced | blocked |
|---|---|---|---|---|---|
| auto | 12 | 11 | 0 | 7 | 1 |
| quality | 12 | 0 | 2 | 16 | 1 |
| fast | 12 | 0 | 11 | 7 | 1 |
| cost | 12 | 11 | 0 | 7 | 1 |
| local | 12 | 18 | 0 | 0 | 1 |

Local only leaks to cloud: **0**. These are routing decisions on text fixtures, not answer quality. A live quality and cost benchmark needs the API keys (owner action A-4).
