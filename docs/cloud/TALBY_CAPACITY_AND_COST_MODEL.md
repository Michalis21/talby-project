# Capacity and cost model

Reproduce every number: `node scripts/cloud-capacity-model.cjs` (output saved in `capacity-model-output.json`). Prices come from `server/model-registry.json`; **all usage figures are estimates, not measurements.**

## Assumptions (estimates)
700 input + 350 output tokens per answer; 90% of answers on the efficient tier, 10% on the advanced tier; 10% answered from the cache; 25% of users active each day; usage 5 / 20 / 80 answers per active user per day for light / average / heavy users (40% / 45% / 15% of users, mean 23); 5% of users on Premium; small server about $25 a month plus $3 per 1,000 users (estimate).

## Cost of one answer (USD, from catalog prices)
| Route | Cost | Source of price |
|---|---|---|
| Claude Haiku 5.5 | 0.000245 | catalog, read 28 Nov |
| GPT-OSS 120B on Groq | 0.000315 | Groq models page |
| GPT-OSS 120B on Cerebras | 0.000508 | Cerebras model page, 15 Dec |
| Claude Sonnet 5.5 | 0.004900 | catalog, read 28 Nov |
| **Blended 90/10 Haiku/Sonnet, 10% cached** | **0.000639** | calculation |

## Free capacity that really exists (verified 15 Dec, whole organization, not per user)
Groq free 100 requests a day (also 200K tokens: ~190 answers, so requests bind). a third-party router free models 50 a day (1,000 after buying $10 of credits). Cerebras free trial 1M tokens a day (~950 answers) but its commercial-use terms were not verified, so it is not counted. Cloudflare 10,000 Neurons a day (neurons per answer not measured, not counted). Gemini free limits are not on the public page. **Production-safe free pool: about 150 answers a day in total.**

## Monthly scenarios (USD unless stated)
| Users | Daily active | Answers/day (all) | AI cost | Server | Total | Premium revenue (5%, EUR) |
|---|---|---|---|---|---|---|
| 100 | 25 | 575 | 2.51 | 25.30 | **27.81** | 49.95 |
| 1,000 | 250 | 5,750 | 22.36 | 28.00 | **50.36** | 499.50 |
| 5,000 | 1,250 | 28,750 | 111.81 | 40.00 | **151.81** | 2,497.50 |
| 10,000 | 2,500 | 57,500 | 223.61 | 55.00 | **278.61** | 4,995.00 |
| 50,000 | 12,500 | 287,500 | 1,118.05 | 175.00 | **1,293.05** | 24,975.00 |
| 100,000 | 25,000 | 575,000 | 2,236.10 | 325.00 | **2,561.10** | 49,950.00 |

A Premium user at the mean usage costs **$0.44 a month** in AI; the hard cap is $2.70. Free users cost nothing beyond the sponsored pool because their answers run on the PC.
Best case: Haiku-only routing, 25% cache hits: about 60% less AI cost. Worst case: all heavy users on advanced models: the $2.70 cap binds, so cost per Premium user stays at $2.70 (about €4.63 margin left of €9.99 before tax and payment fees). Promotional credits are not assumed anywhere.
