# Free and Premium allowances

## Why a big per-user Free cloud allowance is not possible
Verified free API capacity is about **150 answers a day for the whole service** (Groq 100 + a third-party router 50). With 250 daily active users that is 0.6 answers each; free tiers are meant for development, and several forbid or discourage production use. A promised 150, 300, 500 or 1,000 free cloud answers per user per day would cost, at $0.000639 an answer, $0.10 / $0.19 / $0.32 / $0.64 per active user per day. If every one of 2,500 daily active users used the full allowance that is about $7,200 (150 a day) to $48,000 (1,000 a day) a month; real usage would be lower, but it is far above anything a free plan can fund.

## What Free gets instead (and keeps)
- **Unlimited answers on the PC** with on-device AI. This is the large Free allowance, at no cost to Talby, and works offline.
- Sponsored cloud answers: 10 a day per person **while the shared pool lasts**. The pool is $0.01 a day today (about 15 answers for everyone).
- **Recommendation (needs the owner):** raise the pool to $0.25 a day (~$7.50 a month, about 390 answers a day) and the per-person limit to 20. Not changed in code because it spends money.

## Premium (€9.99 / US$9.99 a month, €89.99 / US$89.99 a year)
**150 answers a day, 3,000 a month** (was 100 and 1,000), longer input (12,000 characters) and output (2,400), the advanced models for hard questions, priority in routing, Tolby routines and watches. The AI budget cap stays $2.70 a month per person, which buys about 4,200 answers at the blended price, so 3,000 a month is covered even if every answer is used. If someone reaches the cap first, cloud answers stop and on-device answers continue.

## Definitive numbers
| # | Question | Answer |
|---|---|---|
| 1 | Free answers a day, realistic | **Unlimited on the PC.** Cloud: 10 a day while the $0.01/day pool lasts (about 15 answers total today) |
| 2 | Premium answers a day | **150** (3,000 a month); the budget buys ~4,200 a month |
| 3 | Recommended defaults | Free 10 cloud (20 if the pool is raised to $0.25/day) + unlimited on-device; Premium 150/day, 3,000/month |
| 4 | Theoretical maximum on verified free capacity | **150 a day for everyone**, as above (reference only: Cerebras trial ~950, a third-party router after $10 credits 1,000, not production-verified) |
| 5 | Sustainable maximum without credits | Revenue-bound: $2.70 AI budget per Premium user = ~4,200 answers a month each; paid provider limits are not the limit (Cerebras 1,000 requests/min) |
| 6 | Cost per successful answer | **$0.000639** blended (Haiku $0.000245, Groq $0.000315, Cerebras $0.000508, Sonnet $0.0049) |
| 7 | 1,000 users, monthly | **$50.36** (revenue at 5% Premium €499.50) |
| 8 | 10,000 users | **$278.61** (revenue €4,995) |
| 9 | 100,000 users | **$2,561.10** (revenue €49,950) |
| 10 | Providers and models powering the system | **None live yet**: no provider keys exist in this environment and every catalog model has `liveCallVerified: false`. Intended: Haiku 5.5 and Sonnet 5.5 (Premium), open-weight 120B on Groq and Cerebras (low cost), Gemini Flash-Lite and Groq free (sponsored pool) |
| 11 | Fallback | Eligible routes are ranked; up to 3 attempts; a 429 parks the route for its retry-after; timeouts open the health breaker; bad answers escalate to a stronger model; refusals stop |
| 12 | Free quota exhausted | The person sees "Today’s sponsored cloud capacity has been used. Local actions and on-device AI remain available." Nothing breaks |
| 13 | Biggest remaining bottleneck | **Money for the free pool and zero real provider calls so far** (no keys); Greek quality unmeasured |
| 14 | Implemented and tested | Quota manager, Cerebras route, answer cache, corrected Groq limits, Premium 150/3,000; 1,332 Linux tests pass (7 quota and 4 cache tests with scripted providers, **not real calls**) |
| 15 | Needs credentials or approval | Provider keys (Anthropic, Groq, Cerebras, Google), the owner's decision on the free pool, startup-program applications (not made), live Stripe prices |
