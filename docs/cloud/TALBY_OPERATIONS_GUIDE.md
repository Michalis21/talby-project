# Operations guide

**Add a provider key:** set the key in the server environment (never in the repo), then list the route in `TALBY_ROUTES`, for example `[{"id":"cerebras:gpt-oss-120b","keyEnv":"CEREBRAS_API_KEY","plans":["premium"],"authorized":true},{"id":"groq:openai/gpt-oss-120b","keyEnv":"GROQ_API_KEY","plans":["free"],"authorized":true,"freeTier":true}]`. Catalog entries are never enabled by themselves. Strict mode refuses a route whose price page was verified more than 30 days ago.

**Refresh limits:** read the provider's page, update `rateLimits` and `verifiedAt` in `server/model-registry.json` (Groq: console.groq.com/docs/rate-limits; Cerebras: inference-docs.cerebras.ai; OpenRouter: openrouter.ai/docs/api_reference/limits). The account console is authoritative: providers change limits without notice (Groq cut its free limits between 28 Nov and 15 Dec).

**Allowances:** `server/plan-policy.cjs` (requests, input and output size, budget). In live mode they must match the verified launch values. The sponsored Free pool is `TALBY_FREE_DAILY_BUDGET_USD`.

**Check health:** `router.quota.snapshot(router.routes)` lists used and remaining per limit and any parked route; provider attempts are in the store (`provider_attempts`, `health`).

**Cost check:** `node scripts/cloud-capacity-model.cjs` after any price change.

**First real test once keys exist:** one request per route, record the latency and the token usage, set `liveCallVerified` and `measuredLatencyMs` in the registry, then run a 30-question evaluation (English and Greek) before enabling a route for Premium.
