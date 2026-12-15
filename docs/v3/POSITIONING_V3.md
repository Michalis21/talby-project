# Talby V3 positioning, messaging and launch

15 December 2026. Every claim below must be backed by the evidence column before it is used publicly. Claims about Skydive come only from OpenAI's own pages (see SKYDIVE_COMPETITIVE_INTEL.md).

## 1. Who chooses Talby over Skydive

| Segment | Why they switch or choose Talby | Strength of reason |
|---|---|---|
| **Windows users** (most PCs; students, office workers, gamers) | Skydive is macOS only; Windows "soon" with no date | Strongest, today |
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
- Pricing: Free and Premium side by side, "We never charge for AI usage. You'll never see an overage."

## 7. Launch plan

1. Private beta on Windows (owner's audience, r/Windows11 and accessibility communities that allow it), with the opt-in feedback already built in.
2. Publish the benchmark file and the comparison table first, the videos second.
3. Premium opens only after live payments, signing and the legal review are done (owner actions).
4. Premium conversion: show Premium only at moments of value (after the 3rd repeated multi-step task: "Save this as a routine? Premium"), never as a nag; 14-day trial of Premium features with no card.
