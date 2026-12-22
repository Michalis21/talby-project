# Tolby vs OpenAI dots: philosophy, what we borrow, what we add

Sources: openai.com/index/introducing-dots (read in full 16 Dec 2026, updated by OpenAI 14 Dec 2026). Everything about dots below is from that page; anything about how dots feel in daily use is **not measured** (we have no Plus/Pro account to try).

## 1. What dots are (facts)
- Always-on agents with **their own cloud computer and browser**, working 24/7, even while you sleep. You can open that computer to inspect the work.
- They learn your preferences "and what good looks like to you", and come back with finished work "sometimes before you even think to ask".
- Reached from ChatGPT (desktop, web, mobile), **Slack, Teams**, voice call; texting later. One context across channels. Over 4,000 apps via plugins.
- Each dot has a **name and a colour** (examples: pink Iggy, blue Felipe, green Todd). You name your own.
- Control: you pick which apps it reaches, **Custom Rules** (allow / require approval / block), **Activity View** (follow background work, redirect), **auto-review** of risky actions, passwords never shown to the model, some tasks (changing a password) always stay with you.
- "Proactive research": when idle it looks for ways to help using **read-only** connected apps.
- Plans: since 14 Dec 2026 on ChatGPT **Plus**, Pro and Business (incl. EEA/UK/CH). First dot included, plus an allowance for deeper work.
- OpenAI's own admission: "more reliable and better at knowing when to check in with you" — knowing *when* to speak is the hard part.

## 2. The philosophy to borrow
1. A helper that works **between** conversations, not only when asked.
2. It should feel like **yours**: named, with an identity, learning your standards.
3. **Trust through visibility**: an activity view, rules you set, approval for anything consequential.
4. Read-only by default while it is looking around; act only with approval.
5. One continuous context wherever you reach it.

## 3. Where Tolby is today (honest)
| Factor | dots | Tolby now |
|---|---|---|
| Runs while the PC is off | Yes (cloud computer) | **Built, not deployed**: cloud Tolby runs page, price and phrase watches while the PC is off (server/tolby-cloud.cjs); needs hosting to go live |
| Proactive briefs / watches / follow-ups | Yes | Yes: morning brief, evening wrap, catch-up, price watch, follow-ups from your own words, taught routines offered at your usual time |
| Autonomy levels | Rules + auto-review | off / observe / suggest / execute (Verified) |
| Acts on your PC | Only if you connect your laptop | Yes, natively, with outcome checks (Verified) |
| Apps / integrations | 4,000+ | Local PC, calendar link, web; far fewer |
| Privacy | Work happens on OpenAI's cloud | Nothing leaves the PC by default; screen memory is memory-only |
| Price | Plus/Pro/Business | Free local; Premium €9.99/mo (decided) |
| Identity / character | Named coloured dots | Turtle belongs to Talby; Tolby had none (now: sandpiper, chosen) |
| Visibility | Activity View | Shore log as a timeline with the reason under every line (Verified in the real window tour), plus "Why did you tell me that?" on every nudge |
| Custom rules | Yes | Yes, by voice ("Tolby, stop telling me about disk space"), listed in plain words; learned quiet times too (Verified on Windows) |
| Feedback learning | Yes | "Not useful" / "More like this", per kind and per time of day, counts only (Verified on Windows) |

### Added 17 Dec (PR #84; Windows CI proof for each)
- **Quiet time** (A296): "Tolby, quiet for 2 hours / until 3 pm / until tomorrow" and "you can talk again"; sleeping-Pip notice with the end time; after two "not useful" Tolby offers it in one tap.
- **Focus-aware quiet** (A298): a running focus session holds nudges by itself, the window says until when. Dots has no equivalent.
- **Held back** (A297): "What did you hold back?" lists today's nudges Tolby chose not to say and the plain reason for each. Dots never accounts for its silence.
- **Done card** (A295): after "Tolby, do them" Pip nods with a tick and offers "Undo that" and "Show my receipts" in one tap.
- **Snooze**: "In 1 hour" on any offer, without dismissing or teaching Tolby anything.
- **Cards that lead somewhere**: watch list with one-tap Stop chips, week recap with chips to the log and receipts, "What did I miss?" with chips for doing it, its own words and forgetting number 1.

### Added 16 Dec (all Verified on Windows CI unless noted)
- Events within seconds: finished downloads (one tap shows the exact file), meetings in 10 minutes (one-tap Join for Meet/Zoom/Teams/Whereby/Webex links).
- Phrase watch: "Watch <page> and tell me when it mentions back in stock" tells once and quotes the sentence it found; also in cloud Tolby.
- Shore card, notice and log redesigned in one language (tint from Tolby's colour, Pip on a tideline, icon chips); Pip blinks, sleeps in the evening wrap.
- Email glance and weekly recap in the brief; "Who emailed?" chip appears when the brief has an email line (real-mailbox test still needs Mike's app password).
- Still Unverified: every dots cell (no Plus/Pro account), cloud Tolby live (needs hosting).

## 4. Innovations to build, across every factor (each is something dots do not state they do)
**Design**
- D1 **Pip the sandpiper**: Tolby's character. Idle on the shore line, head-bob while scanning, lifts a shell when it found something, tucks its head at night. Appears only when Tolby has something to say; one tap to hide; still under reduced motion; under 1% CPU at rest.
- D2 **Name your Tolby** (borrow) and give it a colour from the shore palette; the name shows in the brief and the pill.
- D3 **Shore log** (our Activity View): a timeline of what Tolby checked and when, newest first, each line with the evidence it used and an Undo where reversible.
- D4 Brief card with **one-tap buttons** (Start routine, Remind me, Not useful) instead of "say …".

**Reactiveness**
- R1 **Events, not polling**: Tolby reacts within seconds to things it can see locally (download finished, meeting in 15 minutes, battery low) — dots poll through cloud apps. Measure: seconds from event to nudge.
- R2 **Nudge budget and quiet context**: at most N nudges a day, none during full-screen apps, screen sharing or a meeting, and fewer the more you dismiss. Targets the "knowing when to check in" gap OpenAI names.
- R3 **Instant by design**: local routing in 0.1 ms; every nudge's action runs without a round trip.

**Engine**
- E1 On-device first, free; cloud only where Premium's capped credits are needed.
- E2 **Cloud Tolby for PC-off** (Premium): same rules, read-only unless you approved, results waiting when you return (T3).
- E3 **Learn from feedback locally**: "Not useful" lowers that kind of finding; "More like this" raises it; stored as counts only.

**Experience and trust**
- X1 **Rules by voice**: "Tolby, never open websites without asking", "always ask before sending anything"; a Rules page lists them (borrows Custom Rules, adds speech).
- X2 **"Why did you tell me this?"** on every nudge: shows the exact signals (our "How I knew").
- X3 **Read-only first, always**: Tolby's looking-around mode can never act; action needs the level you chose, the way dots' proactive research is read-only.
- X4 **Privacy proof**: a visible light when anything is watching (screen memory light is built).

## 5. Build order (appended to docs/v3/BACKLOG.md; nothing existing reshuffled)
1. D1 Pip + D2 name (design, with screenshots)
2. D4 brief card buttons (needs a small button mechanism in chat messages)
3. R2 nudge budget + quiet context, then X2 "Why?" 
4. X1 rules by voice, D3 shore log
5. E3 feedback learning, R1 event triggers
6. E2 cloud Tolby (needs server deploy; blocked on Mike for hosting/keys)

## 6. How we will prove "better than dots"
Scorecard rows per factor in docs/v3/GOAL_SCORECARD.md. Measured wherever we can (nudge latency, CPU at rest, nudges per day vs dismissals, offline behaviour, screenshots). Anything that needs a ChatGPT Plus/Pro account stays **Unverified** until Mike can run it.

### Added 21–22 Dec (unit-tested; Windows proof pending unless noted)
- **Arrival** (A306): the first wake or unlock of a morning offers your brief once; no clock to set (dots run on a schedule you set). Off by voice.
- **What's next** (A307): answered on the PC in a moment from meetings, reminders, timers and tasks, with one-tap focus. Dots send questions to the cloud.
- **Habits** (A301/A302): counts of which app you open at which hour (never content); offered at your usual hour; “forget my habits”, “what do you know about me?” (A303, Verified on Windows CI) list and remove every item Tolby keeps.
- **Events**: battery low, disk low, back online after a gap, and finished downloads in about 2 s (Downloads watcher; 2.1 s typical by design: 0.6 s debounce plus a 1.5 s confirming look, not yet timed on a real PC; 11.5 s worst without the watcher).
- **Brief**: one weather line when a home city is saved (A308); focus-end recap says what was held back (A304).
- **Look**: minimal light Liquid Glass (rim light, sheen, spring, no waves), UI tour 111/111 with accessibility checks.
- **Follow a topic** (A309, Verified on Windows CI): dots describe proactive research as using your connected apps, read-only. Tolby follows any public topic by voice, waits until a second independent outlet carries a story before it speaks, and shows on request what is still waiting. Dots' page does not say how they decide a story is worth telling. Quality in daily use is not compared (no Plus/Pro account).
