# Talby cloud answers: infrastructure audit (15 Dec 2026)

Read from the code, not assumed.

## How a request travels
1. The desktop app parses the request locally first (`src/core/request-routing.cjs`). Anything that is an action (timers, apps, files, screenshots) never leaves the PC. Only `type: ai` questions can go to the cloud.
2. On-device AI answers first when installed (Free default). The cloud path is used for Premium, or for Free while the sponsored pool lasts.
3. The gateway (`server/http.cjs`, `server/router.cjs`) checks sign-in, plan (`server/plan-policy.cjs`), the daily and period request counts, a per-minute rate limit (20/min/user), one request at a time per user, and a global concurrency cap (8).
4. `server/tasks.cjs` classifies the task (SIMPLE, MEDIUM, COMPLEX, REASONING, CODING, DOCUMENT, VOICE). `server/routing-policy.cjs` filters routes by capability, privacy, plan, health, context and output size, then ranks them by expected cost (0.55), measured reliability (0.25) and latency (0.2).
5. The first choice runs with a 45 s deadline. A failure marks the route unhealthy for its retry-after time (the circuit breaker), then the next route runs (max 3 attempts, reserve for one stronger model). Empty or malformed answers escalate to a stronger model. A refusal stops everything.
6. Cost is metered per attempt in micro-USD (`server/costs.cjs`) against a per-user period budget and a global daily budget; Free also has a separate sponsored daily budget.

## What already worked
Multi-provider adapters (OpenAI, Anthropic, Google, DeepSeek, Moonshot, xAI, Mistral, Qwen, Groq, plus a local proxy), a versioned model catalog with prices and data rules (`server/model-registry.json`), health breaker, escalation, session affinity, privacy gating (free tiers that may train on prompts never get private text), budgets, per-attempt usage records, admin console (`server/admin.cjs`).

## Gaps found
| Gap | Effect | Status |
|---|---|---|
| No check of providers' published request and token limits | A free tier with 100 requests a day is called until it fails | **Fixed**: `server/quota.cjs` |
| No cache | The same question is paid for every time | **Fixed**: `server/answer-cache.cjs` (narrow, shared, privacy-gated) |
| Groq free limits in the catalog were stale (30 rpm, 1,000/day) | Over-promised capacity | **Fixed**: 10 rpm, 100/day, 8K tpm, 200K tpd (read 15 Dec) |
| No Cerebras route | Cheapest fast paid open model missing | **Fixed** (not enabled until a key exists) |
| Every catalog model has `liveCallVerified: false` | No real provider call has ever been checked | **Open**: needs keys |
| Free cloud pool is $0.01/day | Buys about 15 answers a day for everyone | **Open**: needs the owner's decision (see strategy) |
| Greek quality and latency never measured | Routing by price only | **Open**: needs keys |
| Gemini free limits not published in the docs page | Cannot be enforced | **Open** |
