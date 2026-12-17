# Talby economics · decision model, 12 December 2026

Keep €14.99 inclusive as a **test price**. Hold paid launch until measured task mix, tax treatment, refunds, and support costs are available. The homepage currently offers free everyday use. A monthly price is credible only when the paid service has demonstrated added value.

## What the code enforces

The default server policy in server/plan-policy.cjs allows ten free requests and $0.10 per UTC day. Premium allows 100 per day and 1,000 per subscription period with a $4 period budget. These are simultaneous ceilings. A customer can exhaust money before reaching the request count. Explain this before checkout.

Router selection estimates combined attempt costs. Store.reserve checks duplicate IDs, request allowances, period money, global daily capacity and sponsored free capacity in one transaction. Settlement records provider overruns, so a reservation limits admission but cannot guarantee the invoice. The local gateway tests exercised atomic reservations, overrun accounting, cancellation and unavailable executors. The Firebase-only desktop configuration does not demonstrate a deployed paid gateway. Reconcile invoices against the server ledger before creating a live offer.

## One paid month

Assume the Greek standard 24% VAT rate for illustration, a standard EEA card, Stripe Billing pay-as-you-go, €0.92 per USD as a scenario, a 3% gross refund/dispute reserve and €1 variable support/infrastructure. Actual tax depends on seller and buyer. Dispute fees, currency conversion, extra tax services and fixed costs require separate inputs.

| Component | Calculation | EUR |
|---|---|---:|
| Customer price | Gross | 14.99 |
| VAT | Gross minus gross / 1.24 | 2.90 |
| Processing | 1.5% × gross + €0.25 | 0.47 |
| Billing | 0.7% × gross | 0.10 |
| Refund/dispute reserve | 3% × gross | 0.45 |
| Variable support and infrastructure | Assumption | 1.00 |
| Inference at full budget | $4 × 0.92 | 3.68 |
| Contribution before fixed costs | Calculated before rounding | **6.38** |

This leaves about 42.6% of gross at full budget. At €500 fixed costs the model needs 79 paid customers before subsidizing free users. At €0.80–€1.05 per USD the same $4 leaves €6.86–€5.86. Each extra point of gross refunds costs €0.15. Recalculate for actual countries and card mix. Only after taxes and obligations, a hypothetical €1,000 distributable surplus could allocate €500 to the owner, €350 to reinvestment and €150 to reserves.

## Usage and provider sensitivity

For comparison assume one model call with 2,000 uncached input tokens and 500 output tokens. Rates are USD per million tokens. Providers differ in quality and tokenization. These are example workloads, not active routing defaults.

| Model | Input / cached read / output | Cost per example |
|---|---|---:|
| GPT-5.4 mini | 0.75 / 0.075 / 4.50 | $0.00375 |
| Claude Haiku 4.5 | 1 / 0.10 / 5 | $0.00450 |
| Gemini 4 Carbon | 4 / 0.20 / 20 | $0.01800 |

At the first rate, replacing 1,000 input tokens with cached reads saves $0.000675. Adding 4,000 uncached tokens costs $0.003. Three equal steps cost $0.01125, or $0.015 with one full retry. Meter output including billed reasoning, retrieved context and tool results per step. Paid Google grounding beyond the shared free allowance adds $0.014 per search at the cited rate. Local voice uses zero hosted audio tokens. Leave hosted audio and image routes disabled until their per-unit prices and usage accounting are validated. Never count unpriced tools as free.

| Monthly demand | Calls | Uncapped cost at first rate | Implication |
|---|---:|---:|---|
| Light | 30 | $0.11 | Mainly local |
| Average scenario | 200 | $0.75 | €9.37 contribution |
| Heavy | 750 | $2.81 | €7.47 contribution |
| Very heavy | 1,000 | $3.75 | Period count binds |
| Anomalous | 10,000 | $37.50 | Reject excess before provider calls |

The free allowance renews to as much as $3 per 30 active days before pool limits. At full use 1,000 free accounts could consume €2,760, equivalent to about 433 fully budgeted paid subscribers. Keep the $4 Premium cap during trials. Fund free cloud from a tightly limited shared pool or a one-time allowance after explicit product approval. Keep local actions, dictation and personal settings useful when capacity runs out.

## Sources checked 12 December 2026

High confidence in displayed list rates, conditional on plan and territory. Actual negotiated rates, VAT obligations and workload distribution remain unverified. [Greek tax authority](https://www.aade.gr/en/services-information/useful-guides/commencement-business-activity/basic-vat-rates) · [Stripe Greece](https://stripe.com/en-gr/pricing) · [Billing](https://stripe.com/en-gr/billing/pricing) · [OpenAI](https://developers.openai.com/api/docs/models/gpt-5.4-mini) · [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing) · [Google](https://ai.google.dev/gemini-api/docs/pricing)
