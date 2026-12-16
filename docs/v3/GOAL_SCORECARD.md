# Goal scorecard: Talby better than Skydive, Tolby better than ChatGPT dots

Standing goal set by Mike on 15 Dec 2026: keep working until both hold. This page is the definition of "done" and is updated every round. Verdicts are honest: **Ahead**, **Parity**, **Behind**, or **Unverified** (no head-to-head measurement possible yet; we have no Mac or ChatGPT Pro account).

**Done means:** no **Behind** row marked P0, every P0 row **Ahead** or **Parity** with evidence, and the Unverified rows measured on Mike's PC (A-8) or by a named reviewer.

## Talby vs OpenAI Skydive (facts: `SKYDIVE_COMPETITIVE_INTEL.md`)

| # | Pri | What a person gets | Skydive (verified 15 Dec) | Talby now | Verdict | Next step |
|---|---|---|---|---|---|---|
| S1 | P0 | Can I use it on Windows, in the EU? | Mac only; not sold in EEA/UK/CH | Windows, everywhere | **Ahead** | — |
| S2 | P0 | Price | ChatGPT Pro from US$100/mo, ~5 h/week, idle listening metered | Free; Premium €9.99 | **Ahead** | — |
| S3 | P0 | Works offline, screen stays private | Streams the whole desktop to the cloud; offline does nothing | Actions and on-device AI work offline; screen read locally through UI Automation | **Ahead** | — |
| S4 | P0 | Everyday commands feel instant | 17× faster than old ChatGPT computer use (vendor claim) | Decision in 0.5 ms on the PC, actions measured on Windows CI (e.g. open Notepad 219 ms) | **Ahead** on known commands; **Unverified** head-to-head | Timed run on Mike's PC (A-8) |
| S5 | P0 | Says what changed after acting | Watches live video | Re-reads the window and names the change (CAT-A243, Verified) | **Parity** | Extend to keys and typing |
| S6 | P0 | Stops before risky steps | Pauses before send/delete | Approval for consequential steps, silent confirm for shutdown, “undo that” | **Ahead** (undo) | — |
| S7 | P0 | Does a multi-step job across apps from one sentence | Yes, drives any UI | One sentence runs as a plan across apps: open + type, comma steps, play some jazz, screenshot to a named folder, page → new Word document word for word (CAT-A251); Windows smoke pushed | **Parity** on the listed jobs (A251 Verified on Windows CI); arbitrary UIs still need S8 | Outcome check per step |
| S8 | P1 | Works in any app, not only ones with good accessibility data | Yes (vision) | UI Automation first, then click by sight: on-device OCR of the window in front, picture deleted (CAT-A252, unit-tested) | **Parity** on pixel-only text (CAT-A252 Verified on Windows CI, Notepad); other apps unverified | Try a game or remote desktop by hand |
| S9 | P1 | Teaches by drawing on screen | Circles, arrows, text | Codex control guide: traced arrows and outlines, scroll-aware (Dec 13) | **Parity** (unverified side by side) | Smart Highlighter polish |
| S10 | P1 | Starts acting while you are still speaking | Yes (audio token stream) | Waits for the end of speech | **Behind** | Speculative start for safe local intents |
| S11 | P1 | Accessibility for people who can't use a mouse | Most-cited strength | Voice for apps, windows, settings, numbered controls | **Unverified** | Hands-on test with a voice-only task list |

## Tolby vs ChatGPT dots (facts: `TOLBY_AND_PREMIUM_PLAN.md`)

| # | Pri | What a person gets | dots (verified 15 Dec) | Tolby now | Verdict | Next step |
|---|---|---|---|---|---|---|
| T1 | P0 | Price | ChatGPT Plus US$20/mo | Premium €9.99 (US$9.99); “What did I miss?” free | **Ahead** | — |
| T2 | P0 | A brief on a schedule | Yes | Morning brief and evening wrap at your times (CAT-A246, Verified) | **Parity** | — |
| T3 | P0 | Doesn't lose the brief when the PC was off | Runs in the cloud | Catches up once the same day, marked late | **Behind** while the PC is off | Cloud Tolby (phase C), with consent, Premium credits |
| T4 | P0 | Private | Cloud agent with connector access | Built on the PC; nothing sent; every line says how it knew | **Ahead** | — |
| T5 | P1 | Watches things for me | Watches and follow-ups in the cloud | Page change, price threshold (A249), new files in a folder (A250) | **Parity**, Ahead on local folders | — |
| T6 | P1 | Follows up on what I said I'd do | Follow-ups | Own words with no reminder (A247), one-phrase reminder | **Parity** | — |
| T7 | P1 | Reads my email and cloud apps | Gmail, Calendar and other connectors | Calendar through a private iCal link; no email | **Behind** | Email: Google verification (B-1) or IMAP app password |
| T8 | P1 | Acts on what it found | Can act in the cloud | Prepares reminders, runs after “Tolby, do them”, undo | **Parity** (narrower, safer) | More preparable steps (move tasks, carry over) |
| T9 | P2 | Speed of the brief | Cloud model run | Built in milliseconds without AI | **Ahead** | — |

## Score now (15 Dec 2026, evening)

- Talby vs Skydive: 4 Ahead, 2 Parity, 3 Behind (1 P0: S7), 2 Unverified → **not yet done**.
- Tolby vs dots: 3 Ahead, 4 Parity, 2 Behind (1 P0: T3) → **not yet done**.

Order of work: S7 cross-app workflows → T3 cloud Tolby (needs the server deployed, an owner action) → S10 speak-and-act → T7 email → S8 vision fallback.
