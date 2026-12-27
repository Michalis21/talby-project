---
name: Provider leads checked 17 Dec 2026
description: Free-tier facts for Together, Fireworks, DeepInfra, NVIDIA NIM (secondary sources, unverified)
---
Search of 17 Dec 2026, secondary sources only (comparison blogs and a NVIDIA forum thread). Do NOT put these numbers in the quota table until read from each provider's own docs page.

| Provider | What the sources say | Use for a free pool? |
|-|-|-|
| Together AI | about $25 signup credit, ~100 requests/min (blog) | One-off credit, not a daily pool |
| Fireworks | about $1 signup credit (blog) | No |
| DeepInfra | no free tier, postpaid (blog) | No |
| NVIDIA NIM | free tier 40 requests/min (forum threads asking for 200) | Possible for low volume; terms for production use unchecked |
| Cerebras | 1M tokens/day free (already in router) | Yes, already used |

Next step: read each provider's own pricing and limits page before adding a route. None of these beats the existing free routes (Cerebras, Groq, a third-party router, Cloudflare) for a daily free pool.
