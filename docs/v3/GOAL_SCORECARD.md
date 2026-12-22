# Goal scorecard: Talby better than Skydive, Tolby better than ChatGPT dots

Standing goal set by Mike on 15 Dec 2026: keep working until both hold. This page is the definition of "done" and is updated every round. Verdicts are honest: **Ahead**, **Parity**, **Behind**, or **Unverified** (no head-to-head measurement possible yet; we have no Mac or ChatGPT Pro account).

**Done means:** no **Behind** row marked P0, every P0 row **Ahead** or **Parity** with evidence, and the Unverified rows measured on Mike's PC (A-8) or by a named reviewer.

## Talby vs OpenAI Skydive (facts: `SKYDIVE_COMPETITIVE_INTEL.md`)

| # | Pri | What a person gets | Skydive (verified 15 Dec) | Talby now | Verdict | Next step |
|---|---|---|---|---|---|---|
| S1 | P0 | Can I use it on Windows, in the EU? | On Windows since 18 Dec 2026; in the EEA/UK/CH only through a ChatGPT Business seat | Windows, everywhere, no plan needed | **Ahead** in the EU, parity on Windows alone | — |
| S2 | P0 | Price | ChatGPT Pro from US$100/mo, ~5 h/week, idle listening metered | Free; Premium €9.99 | **Ahead** | — |
| S3 | P0 | Works offline, screen stays private | Streams the whole desktop to the cloud; offline does nothing | Actions and on-device AI work offline; screen read locally through UI Automation | **Ahead** | — |
| S4 | P0 | Everyday commands feel instant | 17× faster than old ChatGPT computer use (vendor claim) | Decision in 0.5 ms on the PC, actions measured on Windows CI (e.g. open Notepad 219 ms) | **Ahead** on known commands; **Unverified** head-to-head | Timed run on Mike's PC (A-8) |
| S5 | P0 | Says what changed after acting | Watches live video | Re-reads the window and names the change (CAT-A243, Verified); shortcuts too (CAT-A273, Verified: Ctrl+S → “Save As”); typing already reads back | **Parity**, never claims an unobserved change | — |
| S6 | P0 | Stops before risky steps | Pauses before send/delete | Approval for consequential steps, silent confirm for shutdown, “undo that”; Rehearse shows the whole plan before anything runs (CAT-A274, Verified); receipts show proof afterwards (CAT-A272, Verified) | **Ahead** (undo, rehearse, receipts) | — |
| S7 | P0 | Does a multi-step job across apps from one sentence | Yes, drives any UI | One sentence runs as a plan across apps: open + type, comma steps, play some jazz, screenshot to a named folder, page → new Word document word for word (CAT-A251); Windows smoke pushed | **Parity** on the listed jobs (A251 Verified on Windows CI); arbitrary UIs still need S8 | Outcome check per step |
| S8 | P1 | Works in any app, not only ones with good accessibility data | Yes (vision) | UI Automation first, then click by sight: on-device OCR of the window in front, picture deleted (CAT-A252, unit-tested) | **Parity** on pixel-only text (CAT-A252 Verified on Windows CI, Notepad); other apps unverified | Try a game or remote desktop by hand |
| S9 | P1 | Teaches by drawing on screen | Circles, arrows, text | Codex control guide: traced arrows and outlines, scroll-aware (Dec 13); written notes in a colour you say (CAT-A269, Verified on Windows CI), guide pace by voice (CAT-A270, Verified) | **Parity** (unverified side by side) | Smart Highlighter polish |
| S10 | P1 | Starts acting while you are still speaking | Yes (audio token stream) | Yes, for opening steps (CAT-A320, A345 to A349, A353). In the recorded Windows app (22 Dec, synthetic voices): “Search YouTube and open MrBeast's show” opened YouTube 1.6 s before the last word ended; quick answers are in the pill while you speak; most requests are answered 0.3 to 0.9 s after the last word. Anything that sends, deletes, types, clicks or changes a setting still waits for the whole sentence | **Parity**, ahead on refusing to guess with consequences; **Unverified** head-to-head | Timed run on Mike's PC with his voice (A-8) |
| S11 | P1 | Accessibility for people who can't use a mouse | Most-cited strength | Voice for apps, windows, settings, numbered controls; a 30-step voice-only session routes 29/30 on the PC with no AI call (the 30th asks which two windows, by design) (`scripts/benchmark-voice-only.cjs`) | **Unverified** with a person; routing coverage measured | Hands-on test with a voice-only tester |
| S12 | P0 | I can take over at any moment | Mouse movement takes over; Escape twice or stop button stops; pauses before send/delete | Hands off (CAT-A267): mouse move pauses a running job at the next safe step, Escape twice stops it, “Pause” / “Cancel” by voice; mouse-move takeover Verified on Windows CI (run 49889887985); risky clicks (Send, Delete, Place order, Pay…) wait for “Go ahead” like Skydive's pause before send/delete (CAT-A279, Verified run 49977108735); Escape twice unit-tested (global key not drivable in CI); glass chips show the pause | **Parity** by design, takeover proven; **Unverified** by hand | Hand test on Mike's PC |
| S13 | P0 | Answers about what is on my screen | Streams live desktop video to the cloud (ChatGPT Pro, macOS and Windows) | “What is the total on my screen?” / “Summarize my screen”: one private picture of the window in front, read on this PC, deleted, only the words go to the AI; banks, password managers and private windows are refused; every answer says how many words were read (CAT-A271, unit-tested; Windows smoke queued) | **Ahead** on privacy and on Windows today; accuracy vs Skydive **Unverified** | Windows proof, Mac side-by-side |
| S14 | P0 | Watches something for me and tells me when it is done | Idle listening and live video, metered in the cloud | “Tell me when this window says Download complete”: reads one window on this PC every 8 s (picture deleted each time), speaks up when the phrase appears, 30 minute limit, private windows refused (CAT-A275, Verified on Windows CI); chains to a safe follow-up, “…, then set a timer / mute / write a note on my screen”, while risky follow-ups are refused (CAT-A278, Verified) | **Ahead** (free, local, Windows today) | Longer-running watches by Tolby |
| S15 | P0 | I can switch every screen read off at once | Pauses and permissions in the ChatGPT app | “Go private” stops screen memory and any watch and makes Ask the screen refuse until “Leave private mode”; ends by itself (CAT-A283, Verified on Windows CI); “Are you watching me?” lists what is reading the screen | **Ahead** on a one-sentence spoken switch; **Unverified** against Skydive's own controls | Try it by hand |
| S16 | P0 | Explains why something failed | No explanation of failures published | “Why did that fail?” names the newest failed step from the local log with one thing to try (CAT-A284; routing Verified on Windows CI, wording unit-tested) | **Ahead** (not a published Skydive feature; unverified by hand) | A real failure on a PC to see the wording |

## Tolby vs ChatGPT dots (facts: `TOLBY_AND_PREMIUM_PLAN.md`)

| # | Pri | What a person gets | dots (verified 15 Dec) | Tolby now | Verdict | Next step |
|---|---|---|---|---|---|---|
| T1 | P0 | Price | ChatGPT Plus US$20/mo | Premium €9.99 (US$9.99); “What did I miss?” free | **Ahead** | — |
| T2 | P0 | A brief on a schedule | Yes | Morning brief and evening wrap at your times (CAT-A246, Verified) | **Parity** | — |
| T3 | P0 | Doesn't lose the brief when the PC was off | Runs in the cloud | Catches up once the same day, marked late | **Behind** while the PC is off | Cloud Tolby (phase C), with consent, Premium credits |
| T4 | P0 | Private | Cloud agent with connector access | Built on the PC; nothing sent; every line says how it knew | **Ahead** | — |
| T5 | P1 | Watches things for me | Watches and follow-ups in the cloud | Page change, price threshold (A249), new files in a folder (A250) | **Parity**, Ahead on local folders | — |
| T6 | P1 | Follows up on what I said I'd do | Follow-ups | Own words with no reminder (A247), one-phrase reminder | **Parity** | — |
| T7 | P1 | Reads my email and cloud apps | Gmail, Calendar and other connectors | Calendar through a private iCal link; unread email by voice over read-only IMAP with an app password (CAT-A263, unit-tested, not yet tried on a real mailbox) | **Parity** on “what’s waiting” once tried on a real mailbox; **Behind** on cloud apps beyond mail and calendar | Try with a real app password (needs Mike) |
| T8 | P1 | Acts on what it found | Can act in the cloud | Prepares reminders, runs after “Tolby, do them”, undo | **Parity** (narrower, safer) | More preparable steps (move tasks, carry over) |
| T9 | P2 | Speed of the brief | Cloud model run | Built in milliseconds without AI | **Ahead** | — |

## Score now (15 Dec 2026, evening)

- Talby vs Skydive (17 Dec 08:00 UTC): 9 Ahead (S1, S2, S3, S4 on known commands, S6, S13, S14, S15, S16), 6 Parity (S5, S7, S8, S9, S10, S12), 0 Behind, 1 Unverified (S11, routing 29/30 measured, needs a person). No Behind row remains. The head-to-head cells stay **Unverified** until someone runs Skydive on a Mac with Pro. Not yet “done”: no P0 row is proven by a side-by-side run.
- Tolby vs dots: 3 Ahead, 4 Parity, 2 Behind (1 P0: T3) → **not yet done**.

Order of work: S7 cross-app workflows → T3 cloud Tolby (needs the server deployed, an owner action) → S10 speak-and-act → T7 email → S8 vision fallback.

## Tolby measured (16 Dec 2026, `node scripts/benchmark-tolby.cjs`, this machine, Tolby side only)

dots could not be tested (needs ChatGPT Plus/Pro), so dots cells are **Unverified**; the dots facts come from openai.com/index/introducing-dots (read 16 Dec).

| Factor | Tolby measured | dots | Verdict |
|---|---|---|---|
| Event poll (500 downloads + 30 meetings) | 0.04 ms per 10 s poll, 0.0004 % CPU at rest | Cloud agent, not applicable | **Ahead** on local cost |
| Finished download to nudge | ≤ 11.5 s worst case (next 10 s poll, then a 1.5 s quick look), no cloud round trip | Not published | **Unverified** |
| Nudge budget | 5/day, shrinks to 2 after 6 dismissals, muted after 3 dismissals of a kind | "Better at knowing when to check in" (vendor claim) | **Parity** by design, unverified in use |
| Quiet context | Silent in full-screen, screen share and meetings (tested) | Not published | **Unverified** |
| Why did you tell me that? | Every nudge explains source, decision and your feedback counts | Activity View | **Parity**; explanation per nudge is ours |
| Control | Rules by voice, mute, Pip name/colour, log you can clear | Custom Rules, named coloured dots | **Parity** |
| Private by default | On the PC; cloud only for opted-in https watches (Premium, not deployed) | Cloud computer with connector access | **Ahead** |
| Works when the PC is off | Built, not deployed | Yes | **Behind** until deployed |
| Email and cloud apps | Calendar only | 4,000+ apps | **Behind** |
