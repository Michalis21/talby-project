# Implementation report (15 Dec 2026)

## Built and tested
| Piece | Files | Tests |
|---|---|---|
| Provider quota manager (rpm, rpd, tpm, tpd rolling windows, 429 parking, snapshot for the dashboard) | `server/quota.cjs`, wired in `router.cjs`, `routing-policy.cjs`, `model-registry.cjs` (`rateLimits`), `index.cjs` | `tests/quota.test.cjs`: windows roll, tokens count, parking, router falls back when a route has no quota, provider 429 parks the route, all routes exhausted gives a clear 503 |
| Cerebras route (paid Developer tier) | `providers.cjs`, `policy.cjs`, registry | validates as a strict route |
| Corrected Groq free limits | registry | asserted in tests |
| Answer cache | `server/answer-cache.cjs`, hook in `router.cjs` | `tests/answer-cache.test.cjs`: what is cacheable, expiry, bound, shared by wording, personal and changing questions never stored |
| Premium 150 a day, 3,000 a month | `plan-policy.cjs`, `site/index.html` | full suite |
| Capacity and cost model | `scripts/cloud-capacity-model.cjs` | reproducible output |

Full Linux suite: 1,332 tests, 0 failing.

## Tested only with scripted providers (hand-built responses, not real calls)
Timeout, rate limit, quota exhaustion, fallback, recovery after a parked route, cache hit and miss, concurrency (the existing busy and capacity checks), Free and Premium allowances (existing store tests). **No real provider has been called**: no keys exist here. Spoken claims about latency, quality or Greek answers are therefore not made.

## Not done (honest)
Not researched this round: Together, Fireworks, DeepInfra, NVIDIA NIM, SambaNova, Hugging Face, startup programs (Google for Startups, AWS Activate, NVIDIA Inception, Cloudflare). No quality benchmark (needs keys). No semantic cache (an exact cache is safe; a semantic one risks wrong or leaked answers and was not justified). No admin UI for quotas (the quota snapshot exists; the config is `TALBY_ROUTES` and the registry). No self-hosting analysis beyond noting that hosted open-weight models cost $0.0003–0.0005 an answer, which a rented GPU cannot beat at this volume.
