# Talby V3 pricing and unit economics

> **Superseded by the owner's decision (15 Dec 2026, 17:47 Athens).** Premium is **€9.99 / US$9.99 a month or €89.99 / US$89.99 a year** (save 25%), and Talby buys the cloud AI for Premium users with a hard cap of about €2.50 per user a month (2.7 M micro-USD, `server/plan-policy.cjs`). Free stays on-device plus the person's own a third-party router sign-in. The economics, margin audit and feature list are in `TOLBY_AND_PREMIUM_PLAN.md` and on the Premium board. The analysis below is kept for the record of the €4.99 option.

15 December 2026. Replaces the 10 November proposal (`PRICING_MODEL.md`, €14.99 with up to US$4 of company-paid cloud AI per user), which breaks the standing rule that the owner pays for no AI inference. This is a proposal for the owner's decision; nothing is live, and no conversion or retention data exists yet.

## 1. The principle

**Talby never pays for anyone's AI.** Every answer comes from the on-device model, or from the person's own free a third-party router account (one-click sign-in, their quota). So the marginal cost of a user, free or paid, is close to zero, and Premium can be cheap and still profitable. Premium sells **software capability**, not tokens.

This is the structural difference from Skydive: OpenAI calls Skydive "compute-intensive", meters it by the hour (5 h/week on the US$100 plan) and charges for idle listening. Talby's costs do not grow with use.

## 2. Tiers

| | Free | Premium (proposed) |
|---|---|---|
| Price | €0, no account, no card | **€4.99 a month or €39.99 a year** (VAT included), cancel any time, no overage ever |
| Voice | "Hey Talby" wake word, push-to-talk, on-device speech, barge-in | Same |
| PC actions | All instant commands (apps, windows, settings, timers, reminders, files, media, clipboard, "undo that") | Same |
| Computer use | Read connected windows, click by name, show numbers, numbered controls with approval, outcome check after a click | Multi-step workflows across apps (CAT-A186, roadmap #6) and saved, replayable routines |
| AI | On-device model, unlimited; optional free cloud through your own a third-party router account | Same models (Premium does not buy tokens) |
| Dictation | Into any app, self-corrections, learning dictionary | Context-aware dictation per app, unlimited custom vocabulary, on-device meeting notes |
| Tolby | Observe and suggest: "What did I miss?", briefing section | Act with your OK, scheduled checks while Talby runs (e.g. 8:00 briefing, page watch), more signals as they ship |
| Support | Help pages, email librys2026@gmail.com | Priority email reply, early features |

Rules: nothing that works for free today is moved behind the paywall; Free stays genuinely useful on its own; every Premium feature runs on the PC.

## 3. Unit economics (per paid user per month, euro)

Assumptions: 24% Greek VAT included in the price; EEA card 1.5% + €0.25; Stripe Billing 0.7%; refunds 2% of net; support €0.30; inference €0.

| Price | Contribution | VAT 19% | VAT 27% and €1 support | Non-EEA card 3.25% | If Talby paid US$4 of AI (old model) |
|---:|---:|---:|---:|---:|---:|
| €3.99 | 2.52 | 2.65 | 1.74 | 2.45 | **−1.18** |
| **€4.99** | **3.28** | 3.45 | 2.49 | 3.20 | **−0.42** |
| €6.99 | 4.82 | 5.05 | 3.99 | 4.70 | 1.12 |
| €9.99 | 7.13 | 7.46 | 6.24 | 6.95 | 3.43 |
| €39.99/yr | 2.24 per month (one card fee a year, support €3.60/yr) | | | | |

The last column is why the old model had to charge €14.99: paying for inference makes any affordable price lose money. The formula is in section 6.

**Fixed costs (estimates to confirm):** code-signing about US$10/month (Azure Artifact Signing Basic; the price page currently shows no figure, confirm in the Azure calculator), domain about €15/year, a small allowance for email and tools. Roughly **€250 a year**, covered by about **5–6 paying users**. Website on Cloudflare's free plan; model downloads from Hugging Face and GitHub cost Talby nothing.

## 4. Answers to the brief's six questions

1. **What can Talby offer free that people value?** A voice assistant that controls Windows instantly, works offline, needs no account, has no hourly meter, and keeps your screen on your PC. On Windows today nothing comparable from OpenAI exists at any price, and Skydive starts at US$100/month on Mac.
2. **What justifies Premium?** Saving repeated time: workflows across apps, saved routines, Tolby acting with your OK on a schedule, meeting notes, per-app dictation. These are the features heavy users (students with lectures, freelancers, creators) feel daily.
3. **How do we keep it affordable?** No company-paid inference, so the price only has to cover payments, support and fixed costs.
4. **How do we stop inference costs exceeding revenue?** There are none to exceed. The gateway's company-funded cloud routes stay off; if they are ever turned on, they must be a separate, metered add-on priced above cost.
5. **How does local processing help?** It turns AI from a per-use cost into a one-time download on the user's own hardware, and makes privacy a feature instead of a policy.
6. **Students, professionals, creators, everyday users:** one price everywhere; €39.99/year for students and anyone who wants it cheaper; Free covers everyday users completely.

## 5. Risks and what to measure

- On-device answers are weaker than frontier cloud models; Premium must never promise smarter AI. Measure: share of requests that end in "that didn't help".
- Older PCs: the on-device model needs memory. Measure first-run success by RAM size; offer the free a third-party router route when the PC is too small.
- Conversion is unknown. Pilot: show the real price to the first beta cohort; record upgrade interest and cancellation reasons. Try €3.99 and €6.99 only as later experiments.
- Live payments need the owner's Stripe account, VAT registration and legal review (owner actions).

## 6. Formula

`contribution = price/(1+VAT) − (price × card% + €0.25 + price × 0.7%) − support − 2% × price/(1+VAT) − inference`
