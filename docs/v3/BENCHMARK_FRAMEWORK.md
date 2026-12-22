# Talby vs Skydive: evaluation framework and first results

15 December 2026. **Skydive could not be tested**: it runs only in the ChatGPT macOS app for Pro subscribers (US$100+/month) outside the EEA/UK/CH, and this project has no Mac and no Pro plan. Every Skydive cell below is therefore **unverified**, filled only where OpenAI published a figure. Nothing is estimated or invented.

## 1. Test conditions

| | Talby | Skydive |
|---|---|---|
| Hardware | GitHub `windows-latest` runner (CPU only, 1024×768, no battery, no mic hardware; speech via recorded audio) and Linux CI for routing; Mike's PC for hardware rows (A-3, A-8, pending) | Would need a Mac on macOS 26 with ChatGPT Pro |
| Build | PR head on `claude/project-thread-ifa4x6` | — |
| Network | Routing and local actions offline; web tasks online | Cloud only |
| Repeats | Routing: median of 200 runs per task; real-app checks: one run per CI job, every push | — |

## 2. Task set (36 tasks, 12 categories)

`node scripts/benchmark-v3.cjs` (add `--json` for machine output). Categories follow the V3 brief: simple desktop, multi-step, across apps, documents, web research, screen understanding, changing interfaces, voice-driven, error recovery, intervention, verification, speed.

## 3. Metrics

| Metric | How Talby measures it | Skydive |
|---|---|---|
| Task success rate | Real-app smoke assertions on Windows CI (`--smoke-test`, native-smoke, voice-smoke, ai-smoke); pass/fail per row in the register | Not published (OSWorld 2.1 "similar" to GPT-6.1 Terra, no number) |
| Time to completion | Decision time (below); action evidence time in `latency.cjs`; voice decode 2.5–2.7 s on CI CPU (VOICE_PERFORMANCE_REPORT.md) | OSWorld 2.1 average about 2 min per task (vendor) |
| Interventions | Count of approval cards and clarifying questions per task | Pauses before send/delete (vendor) |
| Error / recovery rate | Second-try rescue and outcome-check results in smoke logs | Not published; early testers report fast mistakes |
| Interaction latency | Decision median, first word of an answer (`firstWordMs`) | "17×/26× faster than previous computer use" (vendor, relative only) |
| User effort | Words to say; steps to set up (no account, no key) | Pro plan, macOS 26 |
| Cost per completed task | €0 to the user and to Talby for on-device tasks | Pro 100: about US$100 ÷ 5 h a week of use; idle listening metered (vendor + early testers) |

## 4. Talby results (measured 15 Dec 2026, this branch)

Routing on the 36 tasks: **32 done on the PC with no AI call, 2 sent to the on-device AI by design** ("Summarize the PDF I opened last"; "No, I meant Discord" with no earlier request to correct), **2 ask one question** (which windows to place side by side, because window access is per window), **0 errors**. Median decision time **0.22 ms**.

Fixed this round: "Open Word and Excel side by side" used to be refused as an incomplete plan, and "Put Word and Excel side by side" went to the AI; both now become the named split (CAT-A245).

| Category | Talby (routing, measured) | Talby on real Windows | Skydive |
|---|---|---|---|
| 1 Simple desktop | 3/3 on PC | Verified in smoke (apps, dark mode); volume needs PC run | Unverified |
| 2 Multi-step | 2/3 on PC, 1 asks | Workflows verified (A187/A188); side by side asks for window access | Unverified; vendor demos |
| 3 Across apps | 2/3 on PC, 1 asks | Switch/lost-and-found verified | Unverified; strongest area per demos |
| 4 Documents | 2/3 on PC, 1 AI | File find and notes verified | Unverified |
| 5 Web research | 3/3 on PC (+ live sources) | Wikipedia-sourced research verified | Unverified |
| 6 Screen understanding | 3/3 on PC | OCR and "What's this?" verified | Live video; unverified |
| 7 Changing interfaces | 3/3 on PC | Click by name/numbers verified; outcome check unit-tested | Unverified |
| 8 Voice-driven | 3/3 on PC | Spoken requests verified in voice-smoke | Unverified |
| 9 Error recovery | 2/3 on PC, 1 AI | Undo and rescue verified/unit | Unverified |
| 10 Intervention | 3/3 on PC | Cancel verified (8/8) | Stop button, Esc×2, mouse takeover (vendor) |
| 11 Verification | 3/3 on PC | "Is Talby OK?" verified; Tolby smoke added | Not advertised |
| 12 Speed | 3/3 on PC | Sub-ms decisions | 300 clicks/min at Fastest (vendor) |

## 5. What would make this a real head-to-head

1. A Mac with macOS 26 and a ChatGPT Pro 100 plan for one week, run the same 36 tasks on both, screen-record, count interventions and time with a stopwatch from the end of speech to the visible result.
2. Skydive is on Windows since 18 Dec 2026: with an eligible ChatGPT plan, run both on Mike's PC (A-8). In the EEA that means a Business seat (free trial on Standard seats until 2 Jan 2027).
Until then, public claims use only the Talby column and OpenAI's own published Skydive facts (price, platforms, regions, limits).
