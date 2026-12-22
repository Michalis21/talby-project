# Talby V3 positioning, messaging and launch

15 December 2026. Every claim below must be backed by the evidence column before it is used publicly. Claims about Skydive come only from OpenAI's own pages (see SKYDIVE_COMPETITIVE_INTEL.md).

## 1. Who chooses Talby over Skydive

| Segment | Why they switch or choose Talby | Strength of reason |
|---|---|---|
| **Windows users** (most PCs; students, office workers, gamers) | Skydive has been on Windows since 18 Dec 2026, but needs a paid ChatGPT plan, is metered and streams the desktop to the cloud | Price, privacy and offline use; no longer the platform |
| **People in the EU, UK and Switzerland** | Skydive is not offered to Pro users there yet | Strong until OpenAI ships |
| **Anyone not paying US$100+/month** | Skydive needs Pro (US$100/month, about 5 h/week); Talby's Free tier has no meter | Strong and durable |
| **Privacy-minded users and workplaces** | Skydive streams the whole desktop to the cloud; Talby reads only windows you connect, on the PC | Durable |
| **People with unreliable internet** | Talby's commands, dictation and AI work offline | Durable |
| People with motor impairments | Both help; Talby is free, always-on wake word, works offline | Medium: Skydive's open-ended control is stronger |

Who should still pick Skydive: Mac users on Pro who want an agent to drive any app open-endedly, including games and canvas apps. Say so; it makes the rest credible.

## 2. Positioning statement

For Windows users who want to run their PC by voice, Talby is the assistant that does everyday things instantly, on your PC, for free. Unlike cloud screen agents, it keeps your screen on your computer, has no hourly meter, works offline, and checks that what it did actually worked.

**One-line promise:** *Say it. It's done, on your PC.*

## 3. Claims we can make (and the evidence)

| Claim | Evidence | Status |
|---|---|---|
| "Free, no account, no hourly limit" | Free tier design; no meter in code | Ready |
| "Runs on Windows 10 and 11" | Windows CI incl. windows-2022 base | Ready |
| "Works offline" | On-device speech and Qwen3 4B; Local-only mode 0 cloud leaks test | Ready |
| "Your screen stays on your PC" | Window access is per window; privacy data map | Ready, needs legal review of wording |
| "Most commands finish before you'd find the menu" | 35/40 everyday tasks instant, decision p50 under 1 ms (routing); full voice round trip is ~2.5 s decode on CI CPU | Ready with the numbers, not "instant" for voice |
| "Talby checks it worked" | V3 outcome check after clicks; read-back for typing/toggles | Unit-tested; needs Windows smoke proof |
| "Tolby tells you what you missed" | V3 Tolby | Unit-tested; needs real-app proof |

**Never claim:** better or faster than Skydive overall; "agent that can do anything"; any Skydive accuracy number (none is published); that Talby works while the PC is off.

## 4. Feature → benefit

| Feature | Benefit line |
|---|---|
| Instant local commands | "Open, switch, set, find: done before the spinner would have appeared." |
| Wake word on-device | "It hears 'Hey Talby' without sending your room to anyone." |
| Outcome check | "It tells you what actually changed, not just that it clicked." |
| Undo that | "Changed your mind? Say 'undo that'." |
| Tolby | "Talby does what you ask. Tolby spots what you missed." |
| Free cloud through your own account | "Need a bigger brain? One click, your own free account, still no bill from us." |

## 5. Short-form video concepts (15–30 s, real screen recordings only)

1. **"Same ask, two bills."** Split screen: a price tag "US$100/month, Mac only" (cited on screen) versus Talby on a Windows laptop doing "Open Spotify, play focus music, timer 25 minutes". End card: "Free on Windows."
2. **"Airplane mode."** Wi-Fi off on camera, then "Hey Talby, what's 18% of 240", "dark mode on", "remind me at 5". Caption: "No internet. Still works."
3. **"What did I miss?"** Morning coffee, one question, Tolby lists the clash at 15:30 and the meeting without a reminder; "Tolby, do them". Caption: "It noticed before you did."
4. **"It checked."** "Click Save" in an app; Talby replies "What changed: New window 'Save as'." Caption: "Other agents click. Talby checks."
5. **Accessibility story** (only with a real user's consent): hands-free day on Windows.

Rules: record on a real build; show the actual reply text; no sped-up footage without a label; cite competitor facts on screen with the date.

## 6. Landing page changes

- Hero: "Say it. It's done, on your PC." Sub: "Free voice control for Windows. Works offline. No hourly limits."
- Three proof tiles with live numbers from the benchmark file (instant share, offline, outcome check).
- A plain comparison table (Talby / Skydive / Copilot / Gemini for Windows) with dates and sources, including rows where Talby is behind.
- Pricing: Free and Premium side by side, yearly first ("€7.49 a month, billed €89.99 a year, save 25%"), monthly one tap away, "No overage charges, ever."

## 7. Launch plan

1. Private beta on Windows (owner's audience, r/Windows11 and accessibility communities that allow it), with the opt-in feedback already built in.
2. Publish the benchmark file and the comparison table first, the videos second.
3. Premium opens only after live payments, signing and the legal review are done (owner actions).
4. Premium conversion: show Premium only at moments of value (after the 3rd repeated multi-step task: "Save this as a routine? Premium"), never as a nag; 14-day trial of Premium features with no card.

## 8. Premium marketing (decided price, 15 Dec 2026)

Price: **€9.99 / US$9.99 a month, €89.99 / US$89.99 a year.** Talby pays for Premium users' cloud AI, capped at about €2.50 a user a month, so the worst case still keeps about €4.63 (see the Premium board and `TOLBY_AND_PREMIUM_PLAN.md`).

**The one-line pitch:** "Tolby keeps an eye on your day, so you don't have to. Half the price of ChatGPT Plus, and it works on your PC."

**Why these choices persuade without tricks** (each is a documented pricing effect, used honestly):

| Choice | Effect | Guard rail |
|---|---|---|
| Yearly shown first as "€7.49 a month" | Framing a yearly price per month makes the saving concrete; leading with the annual plan is common on SaaS pricing pages | The full "€89.99 a year" is always printed next to it, and monthly is one tap away (no pre-ticked boxes, no hidden totals: the Consumer Rights Directive 2011/83/EU requires the total price before purchase) |
| "Save 25%" badge on yearly | A named saving beats a bare number | The figure is computed from the live Stripe prices, never hard-coded |
| ChatGPT Plus US$20 and Skydive Pro US$100+ next to Talby's price | Anchoring: the first price seen sets the reference | Comparative advertising is lawful in the EU when it compares like with like and is verifiable (Directive 2006/114/EC art. 4): the site names the date of the prices and the difference (Mac only, metered hours) |
| "Cancel anytime. No overage charges, ever." | Removes the two biggest subscription fears | True by construction: the AI cap stops usage, it never bills more |
| Value shown at the moment it's felt | Upsell only when someone asks for a scheduled brief after early access ends ("Scheduled Tolby briefs are part of Premium… 'What did I miss?' stays free") | Never a pop-up or a nag; Free keeps everything it has today |
| Free keeps "What did I miss?" | Lets people taste Tolby before paying (reciprocity, endowment) | — |

**Taglines to test:** "Your day, briefed. On your PC." · "Tolby noticed." · "The assistant that remembers what you said you'd do." · "Faster than the cloud, because it isn't in it."

**Short video for Premium (20 s, real screen recording):** 7:30, the PC wakes; the pill rises with "Tolby's morning brief": one meeting at 10, one overdue task, "the kettle you watch dropped to €74.99", "You said you'd call the dentist". Voice: "Tolby, do them." The reminder appears. End card: "Talby Premium. €7.49 a month, billed yearly."

**Not to claim yet:** that Tolby runs while the PC is off (it doesn't: phase C, a cloud Tolby, is not built), any accuracy or speed number against Skydive (we have no Mac or Pro account to measure), or "unlimited" AI (it is capped).
