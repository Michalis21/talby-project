# Talby cloud answers: architecture

```
desktop request ─ local router ─ action? ─ runs on the PC (no cloud)
                      └ question ─ on-device AI (Free default)
                                └ gateway ─ auth + plan + limits
                                     ├ answer cache (timeless, non-personal, 1 h)  → hit: free, instant
                                     ├ task classifier → quality tier
                                     ├ eligibility: capability, privacy, plan, health, context, QUOTA
                                     ├ ranking: cost 0.55 · reliability 0.25 · latency 0.20
                                     └ attempts (≤3, 45 s): ok → settle cost, learn stats
                                                      429 → quota.exhausted(retry-after) → next route
                                                      timeout/5xx → health breaker → next route
                                                      empty/bad → escalate to advanced route
                                                      refused → stop, no second opinion
```

**Layers (by catalog tier, not hard-coded):** efficient (Haiku 5.5, open-weight 120B on Groq or Cerebras, Gemini Flash-Lite) for most answers; advanced (Sonnet 5.5, Gemini 4 class, DeepSeek V4 Pro) for hard reasoning and as the escalation reserve; fallbacks are whatever eligible routes remain. Which models actually run is operator configuration (`TALBY_ROUTES`), never the catalog.

**Quota manager** (`server/quota.cjs`): rolling 60 s and 24 h windows per route for requests and tokens, from the route's published `limits`. Reserve before the call, replace with real tokens after, park the route on a provider 429. A missing limit is "not published", not "unlimited".

**Answer cache** (`server/answer-cache.cjs`): one shared cache, deliberately narrow. Only first messages, 4–200 characters, plain letters and punctuation, nothing personal (I/me/my/we/you), nothing that changes (today, now, latest, price, weather, news, years), nothing private (password, email, address, health, money words, long digit runs, links). One hour, 500 entries, never stored from streamed partial answers. A hit costs nothing and no provider is called.

**Privacy rules kept:** keys only on the server; free tiers that may train on prompts never receive private text; the cache cannot hold anything about a person.
