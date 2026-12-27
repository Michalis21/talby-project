# Talby hybrid intelligence

Status record for the autonomous hybrid router, 28 November 2026. Built on `Talby-dev-capabilities-r3.zip`.

## What was already there

I inspected the code before changing anything.

- **Desktop routing.** Deterministic first. `interpretRequest` resolves timers, apps, system controls, files, calculations and quick answers with no model. Only requests that stay as `ai` reach a model. The capabilities batches added many more deterministic actions, so this path is the largest one.
- **Local model.** `LocalAI` runs llama.cpp (`llama-server`) on the PC. It starts on demand, sleeps after 60 seconds idle, streams answers, and proposes action plans as schema-constrained JSON that the person reviews before anything runs.
- **Cloud.** The desktop never holds provider keys. It calls the Talby gateway (`server/`). The gateway already had a router with hard constraints (plan, capability, context, tier), cost/reliability/latency scoring from measured attempt history, health back-off, bounded fallback (at most 3 attempts, 45 s deadline), budget reservation before any call, and non-streaming text adapters for OpenAI, Anthropic, Gemini and several chat-compatible providers.
- **Metering.** `ai-usage.cjs` records attempts with token counts and estimated cost on both sides. Unknown values stay unknown.
- **What was missing.** Cloud answers had no conversation context (each question was sent alone). The model catalog was a disabled research list, separate from route configuration. There was no escalation on a bad answer, no session affinity, no reasoning-effort control, no prompt caching, no Manual mode, no usage view, and the `sensitive` classification was computed but not used.

## What I added

| Area | Where | What it does |
| --- | --- | --- |
| Model catalog | `server/model-registry.json`, `server/model-registry.cjs` | Versioned catalog (schema 2). 16 models from 9 providers: Anthropic, OpenAI, Google, DeepSeek, Mistral, xAI, Moonshot, Groq and Qwen. Each model is placed in the **efficient** or **advanced** tier, with prices, limits, capabilities, effort levels, free-tier and data-handling rules, and official sources. Nothing is enabled by the catalog. An operator lists `{"id":"anthropic:claude-haiku-5-5","keyEnv":…}` in `TALBY_ROUTES` and the catalog fills in the rest. Unverified limits stay empty, so the strict startup check refuses them. |
| Modes | `server/intelligence.cjs`, `src/core/intelligence-modes.cjs`, `src/core/request-routing.cjs` | Automatic (default), Quality priority, Fast, Cost efficient, Local only, Manual. Old Free/Auto/Best settings map to Local only/Automatic/Quality priority. |
| Hard constraints, then ranking | `server/routing-policy.cjs` | Eligibility first (capability, plan, health, tier, context, privacy). Then ranking by expected cost per successful answer (cost ÷ measured completion rate), reliability and measured latency. Fast and Cost efficient change only the weights. They never relax a constraint. A stronger route is kept in reserve when the first choice is efficient. |
| Escalation and failover | `server/router.cjs` | An empty or malformed answer moves to the advanced tier. It does not repeat the same model. Outages and rate limits fail over to the next eligible provider with back-off and mark the failed route unhealthy. A safety refusal is reported and never retried elsewhere. Manual never switches models. |
| Continuity and compaction | `taskState` in `server/intelligence.cjs` | One provider-independent state: the objective plus the newest turns that fit the plan's input limit (at most 12), always starting with the person and kept in order, so an older turn never skips past a newer one. When older turns no longer fit, they are compacted without a model: the person's earlier requests survive as short quotes ("Earlier in this conversation… the person asked: …"), newest closest, within 1,200 bytes and inside the budget. Old answers are not resent. Every adapter renders the same state, so a provider switch keeps the conversation. Hidden reasoning is never carried over. |
| Switching stability | `Affinity` | A conversation stays on its route for 15 minutes while that route performs and costs no more than 1.5 times the best alternative. This keeps prompt caches warm. |
| Reasoning effort | `effortFor` | Low for short and spoken answers, medium for documents and data, high for hard reasoning. Fast and Cost efficient go one step lower. It is sent only to models whose catalog entry lists the level (Anthropic `output_config.effort` for now). OpenAI and Gemini get their provider default until support is verified. |
| Prompt caching | `server/providers.cjs` | Stable instructions come first, then the conversation, then the new question. Anthropic uses automatic caching only in ongoing conversations, so a one-off question doesn't pay for a cache write. OpenAI gets a per-conversation `prompt_cache_key`. Gemini caches implicitly. |
| Privacy | `routing-policy.cjs` | Private-looking requests (passwords, bank, medical) never go to a free tier that may train on prompts, or to providers whose data terms are not reviewed (DeepSeek, Moonshot, Qwen). Local only is enforced on the desktop and refused again by the gateway. The check covers the earlier conversation that is sent with the request, not just the newest message: a bank number mentioned three turns ago keeps the whole request away from those routes. |
| Output budgets | `outputBudget` | Spoken answers are capped at 600 tokens. Other answers keep the plan's full limit. Deliverables are never cut to save tokens. |
| Cost | `router.cjs`, `main.cjs`, `ai-usage.cjs` | Each answer returns its reported tokens and an estimated cost from catalog prices. If the provider gives no usage, cost is `unavailable` and is never guessed. The desktop records cloud answers in its local ledger next to on-device answers. Each answer, including its fallback attempts, has a ceiling (`TALBY_MAX_REQUEST_USD`, default $0.50): routes that could cost more are skipped, and a request no route can serve under the ceiling is refused before any call with its own reason. The plan allowance, the company's daily budget and the sponsored Free pool still apply on top. |
| Interface | `src/ui/app.js`, `src/ui/intelligence.css`, `index.html` | A quiet line under the message box shows the mode and where the last answer ran ("Automatic · Claude Haiku 5.5 in the cloud"), with a coloured dot and a short crossfade. Clicking it opens **Intelligence**: the six modes, a model list for Manual, usage for this session and this month (on this PC vs cloud, tokens, cache reuse, estimated cost, answers by model as small bars, plan allowance), and the models Talby can use. Answers say which model wrote them, and say so when Talby moved to a stronger model. Reduced motion turns off the animation. |
| Cloud plans | `server/router.cjs` (`planJob`), `POST /v1/plan`, `main.cjs` | An action request that no fixed rule understands ("open notepad and set a 10 minute timer") is turned into steps by a model. The on-device model tries first; a cloud model is asked only when the local one fails and the mode allows cloud. Local only never asks the cloud. The plan is untrusted JSON: the gateway checks it against the action list, the desktop checks it again with `parseProposal`, and the person still reviews and runs it through the normal permission checks. A clear "no action fits" ends the search instead of asking another model. |
| Word-by-word answers | `server/provider-stream.cjs`, `server/http.cjs`, `src/core/gateway.cjs` | Cloud answers stream from Anthropic, OpenAI, Gemini and the chat-style providers. The gateway forwards each piece to the desktop as it arrives and still reports tokens and cost at the end. A provider that fails before any words appear fails over silently. One that fails after words appeared is marked **interrupted**: another model never finishes someone else's sentence, and the desktop does not quietly fall back. Plans never stream. |
| Ollama | `src/core/ollama.cjs`, Intelligence dialog | If the person already runs Ollama, Talby can use one of its models instead of the built-in on-device model, for answers and (when Ollama reports the model can write text) for plans. The address is fixed to `127.0.0.1:11434` and cannot be changed, so Local only stays local. Models that Ollama forwards to its own cloud (`…-cloud`, or a reported remote host) and embedding-only models are never offered. If Ollama stops, Talby uses the built-in engine again. Usage is recorded as on-device, at no cost. |
| Benchmark | `scripts/evaluate-routing.cjs`, `tests/fixtures/routing-benchmark.json` | 31 real Talby requests in English, Greek and mixed language. Every request takes its expected path in Automatic. Local only never reaches cloud. Run it with `npm run evaluate:routing`. |
| Model benchmark | `scripts/benchmark-models.cjs`, `tests/fixtures/model-benchmark.json` | 18 graded requests (9 English, 6 Greek, 3 mixed) with objective checks: facts, language, accent-insensitive keywords, length, JSON, and one that needs earlier context. `npm run benchmark:models` runs a dry run with scripted answers and no network. With keys, `TALBY_BENCH_LIVE=1 … --live --max-usd 1 --out report.json` compares the models in `TALBY_ROUTES`: pass rate by language, median latency, measured cost and cost per passed task. It refuses to start if the worst case could exceed the limit, and the report never stores answers or keys. |

Two routing fixes came out of the benchmark. "Γράψε μου ένα email…" was blocked as an unconnected action while the English version worked. Multi-step planning ("plan my week…", "σχεδίασε την εβδομάδα μου…") stayed on the small local model.

## Verified here (Linux, Node 22)

- Full suite on studio drop 3: 480 tests, 477 pass, 0 fail, 3 skipped (Windows-only Spotify). Gateway tests: 34/34. Model benchmark dry run: 4 tests.
- Gateway router tests with scripted providers (21), cloud plan tests, 5 streaming tests (every provider's stream format, failover before words, interruption after words, desktop display, early stream end), 7 Ollama tests against a fake Ollama (cloud models filtered, removed model ignored, Greek streaming, real usage-ledger record, plan schema, dropped connection, fixed address), desktop mode tests and 3 benchmark gates.
- Interface checks in Chrome: 26/26, including the Intelligence dialog at 1280 and 390 px, no invented numbers, and the Ollama choice staying disabled until Ollama is found.

## Not verified, or blocked

- **Live provider calls.** No paid API keys exist, so every adapter is tested against response bodies shaped from each provider's documentation, not recordings of real calls. `liveCallVerified` is false for every catalog entry. Enabling a model needs a key and one real call per provider.
- **Answer quality.** The routing benchmark measures routing decisions only. The model benchmark is ready but has only run in its dry-run form; comparing real answer quality and cost per passed task needs keys.
- **Catalog (rechecked 2026-11-28 against official pages).** Now verified: limits for GPT-6.2 Sol and Astra (1.05M context, 128K output), Gemini 4 Argon and Gemini 3.5 Flash-Lite (1,048,576 / 65,536), Grok 4.7 prices including the long-context rate, Mistral Small 4 price and capabilities, Groq's free plan. Since then: Grok 4.7 and Mistral Small 4 publish no separate output cap (output shares the context window), so their limit is the window and Talby's own 16K cap applies; Qwen 3.8 Max now has official Singapore prices and limits but still needs an operator's Singapore workspace ID. Still refused on purpose: **Kimi K3.1 Pro** (the official price table did not render, so prices stay from October). Mistral's free Studio mode may train on prompts; Groq does not state a training policy for its free plan, so Talby treats both free tiers as possibly training and keeps private requests away from them. GPT-6.2 Astra's cache writes (10 per million) are not in the cost estimate, because OpenAI does not report cache-write tokens separately.
- **Streaming on real providers.** The stream parsers follow each provider's documented event format; no live stream has been read. Gemini 3.5 Flash-Lite does not list streaming on its model page.
- **Ollama on a real PC.** Tested against a fake Ollama that follows its documented API. Not yet run against a real Ollama install.
- **Not built yet:** cloud tool use (cloud answers stay text-only; actions remain local and permission-checked), batch processing and provider-native compaction. The bounded turn window keeps context from growing in the meantime.
- **Windows.** The Electron app, the indicator at 125% and 150% scaling, and on-device answers on a real PC.

## Free AI for every user (Connect free AI, milestone 4)

Each person spends their own free allowance. Mike pays nothing and no shared pool exists.

- **On-device first.** Actions, files, the clipboard, personal memory and any private-looking text are answered on this PC only. The new Automatic on-device engine (the default) uses the built-in model, or an Ollama model already on the PC when nothing is installed, so no download is needed (`src/core/ollama.cjs` `bestModel`, `main.cjs` `localEngine`).
- **Connect free AI (optional).** The person makes a key in their own free Groq account and pastes it. It is stored with Electron `safeStorage` on this PC and sent only to Groq (`src/core/own-accounts.cjs`, `src/core/free-cloud.cjs`).
- **Allowance.** Groq lists 100 requests and 200,000 tokens a day for each of three models. Talby reads what is left from the replies' headers.
- **Not verified:** a live Groq answer or plan with a real key.

## On-device answer length and graphics card (milestone 5)

- **Longer answers.** The on-device engines (built-in and Ollama) no longer stop at about 300 words. One pass may use 512, 1,024 or 2,048 tokens (concise, balanced, detailed), an answer that hits the limit is continued for up to three passes, and a failed continuation keeps the text already written. The built-in context grew from 4,096 to 8,192 tokens, and the system prompt no longer asks for concise replies. The usage ledger sums all passes.
- **Graphics card (Windows).** After the CPU engine is installed, Talby fetches the Vulkan build of the same llama.cpp release in the background (about 37 MB, SHA-256 pinned in `src/local-ai-manifest.json`). When present it starts first with all layers offloaded; if it cannot start, the CPU engine answers at once and the graphics-card engine stays off for 14 days (1 day after a failed download). The Engine panel says whether the graphics card is in use.
- **Verified here:** continuation, three-pass cap, failure keep, usage sums, GPU-first launch arguments, crash fallback and the 14-day block, using a fake engine (7 new tests). **Not verified:** a real Vulkan start on a Windows GPU, real speed, and the Vulkan download itself (the file's size and hash were measured from the public release).

## Speed (milestone 6)

See `SPEED_REPORT.md`. Summary: app-open signature checks are remembered per unchanged file and warmed in the background, `prepare`/`open` share one probe, the router and on-device AI are warmed before the first question, memory writes no longer block a command, the saved profile is compact JSON, and a Speed section in Intelligence shows real timings (durations only). Measured on Linux: first decision 67-81 ms to 2 ms. Everything Windows-specific still needs a run on the PC.

## Turning on a provider (operator, server side only)

Put the key in the gateway's `server/.env`. Never commit it or put it in the desktop app. Then list catalog ids:

```
ANTHROPIC_API_KEY=...
TALBY_ROUTES=[{"id":"anthropic:claude-haiku-5-5","authorized":true,"plans":["premium"],"keyEnv":"ANTHROPIC_API_KEY"},{"id":"anthropic:claude-sonnet-5-5","authorized":true,"plans":["premium"],"keyEnv":"ANTHROPIC_API_KEY"}]
```

For free private testing, `server/free-cloud.example.env` shows Gemini's free tier. Free-tier prompts may be used by Google, and Talby keeps private-looking requests away from it.
