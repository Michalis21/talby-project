# Tolby as a scheduled agent, and Premium with cloud credits

**Decided 15 Dec 2026 (Mike):** Premium €9.99 / US$9.99 a month, €89.99 / US$89.99 a year, Talby-paid cloud AI capped at about €2.50 a user a month.

## 0. Status (15 Dec 2026, evening)

| Plan item | State | Evidence |
|---|---|---|
| A. Schedules: morning brief, evening wrap | Built | CAT-A246, Verified on Windows (native smoke 7008cf0) |
| A. Catch-up when the PC was off at brief time | Built | tests/tolby-agent.test.cjs; brief says “late” |
| B. Watches: page change (existed), price threshold | Built | CAT-A190 Verified, CAT-A249 (Windows smoke added) |
| B. Watched pages in the brief | Built | composeBrief “Pages you watch” |
| C. Cloud Tolby while the PC is off | Not built | Needs a server job and the person’s consent to keep data in the cloud; do not claim it |
| D. Follow-ups on things you said you’d do | Built | CAT-A247, unit tests |
| Prices in code, checkout for both intervals | Built | CAT-A248, tests/billing-offers.test.cjs; Stripe prices still to be created by the owner (PAY-002) |

**Tolby vs ChatGPT dots, honestly:** dots runs in OpenAI’s cloud, so it works with the PC off and reaches connected cloud apps; Tolby needs Talby running (it catches up the same day) and reads only what is on the PC. Tolby wins on price (€9.99 vs US$20), privacy (nothing uploaded to build a brief), speed (the brief is built in milliseconds with no AI call), follow-ups from your own words, price thresholds, and “how I knew” on every line. Dots wins on email and cloud-app reach until Talby has mail connectors (B-1).


15 December 2026, after Mike asked for Tolby "just like Dots, plus innovations", a richer Premium, and Talby-paid cloud credits. Plan only; nothing here is built yet.

## 1. What ChatGPT dots are (verified 15 Dec 2026)

- An always-on agent with its own cloud computer; works across connected apps (Google/Microsoft/iCloud mail and calendar, Drive, 10,000+ plugins), remembers context, runs scheduled tasks (e.g. a weekday-morning brief from calendar and messages), watches sites, tracks promised follow-ups, flags bill increases and price drops. Asks before important actions; purchases need approval each time. ([OpenAI, 2 Dec 2026](https://openai.com/index/bringing-dots-to-more-people-in-chatgpt/), [Help: Getting started with your dot](https://help.openai.com/en/articles/20001530-getting-started-with-your-dot))
- Included in **ChatGPT Plus** (US$20/month) worldwide incl. EEA/UK/CH, and in Pro and Business, "with temporarily extended usage"; plan allowances to be announced. Can be created from the Windows desktop app. Optional local-computer access is off by default.

**Honest gap:** dots run when your PC is off, read your inbox, and use a frontier model. Tolby can match the scheduled-agent experience on the PC and for web tasks, but not inbox reading until Google verification (B-1), and not purchases.

## 2. Tolby, scheduled agent (proposed)

| Phase | What | Runs where | Tier |
|---|---|---|---|
| A | **Schedules:** "Every weekday at 8, brief me", "Every Friday at 5, review my week"; Windows notification + spoken brief; if the PC was off at 8:00, the brief runs when it wakes ("You missed the 8:00 brief, here it is") | PC (existing scheduled.cjs) | Free: 1 schedule. Premium: unlimited |
| B | **Watches:** "Tolby, watch this page for flats under €800", price drops, a site changing, a word appearing; AI summary of what changed | PC, AI summary via credits | Premium |
| C | **Cloud Tolby:** web-only watches and the morning brief also run while the PC is off, delivered to the phone (email or push) | Talby cloud (Cloudflare cron) + credits | Premium |
| D | **Follow-ups:** things you said you'd do ("I'll send it tomorrow") in your dictations and notes become tracked promises with nudges | PC | Premium |

## 3. Innovations Dots doesn't have

1. **Missed-notifications digest:** what Teams, WhatsApp, Outlook and others showed while you were away, from Windows' own notification list (API needs verifying for a non-Store app).
2. **Where you left off:** the windows, files and pages you had open before a break, reopened in one sentence.
3. **PC guardian:** disk, failing updates, battery health, old installers, startup apps slowing boot.
4. **Evidence and cost on every finding:** "how I knew" plus "this brief cost 0.2 cents"; a ledger of everything sent to the cloud.
5. **Local by default:** the PC signals never leave the PC; only web tasks use the cloud.
6. **Quiet when you're busy:** no pop-ups in full-screen, presentations, or calls; holds them for the next brief.
7. **Learns your schedule:** suggests a brief time from when you actually start using the PC.
8. **Voice brief with the turtle:** "Tolby, more on number 2", "do it", "not now".

## 4. Premium with Talby-paid credits: margin audit

Assumptions: 24% VAT inside the price; card 1.5% + €0.25 and Billing 0.7%; refunds 2%; support €0.30/month. AI cost from Gemini 2.5 Flash-Lite on a third-party router, US$0.10 in / US$0.40 out per million tokens (verified 14 Dec 2026): a daily Tolby brief (~15k in, 1.5k out) costs about US$0.002; 1,000 short cloud answers about US$0.54 on that model, about US$2.16 on a mid-tier model. Typical AI spend assumed €0.80; hard cap €2.50 per user per month, never any overage.

Contribution per paid user per month (euro):

| Price | No AI | Typical AI €0.80 | AI cap reached €2.50 | Margin of price, typical |
|---:|---:|---:|---:|---:|
| €4.99/month | 3.28 | 2.48 | 0.78 | 50% |
| €7.99/month | 5.59 | 4.79 | 3.09 | 60% |
| **€9.99/month** | 7.13 | **6.33** | 4.63 | **63%** |
| €12.99/month | 9.43 | 8.63 | 6.93 | 66% |
| €79.99/year | 4.80 | 4.00 | 2.30 | 60% of €6.67 |
| **€89.99/year** | 5.44 | **4.64** | 2.94 | **62% of €7.50** |

Recommendation: **€9.99/month or €89.99/year** with a monthly credit allowance worth up to €2.50 of AI. Even a user who maxes the cap leaves €4.63. €4.99 with credits leaves only €0.78 at the cap. For comparison, ChatGPT Plus (with dots) is US$20/month.

Guardrails: credits are spent on the cheapest model that can do the job (Flash-Lite class for briefs and watches; a mid-tier model only for long answers); on-device stays the default; a per-user hard cap; a company-wide monthly budget alarm; top-up packs (e.g. €2.99) priced above cost. This changes the standing "Mike pays nothing for AI" rule, so it needs Mike's explicit yes.
