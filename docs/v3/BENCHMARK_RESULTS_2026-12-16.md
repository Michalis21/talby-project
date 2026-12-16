# Benchmark results, 16 Dec 2026 (Talby side only)

Measured on the cloud Linux build machine with `node scripts/benchmark-v3.cjs` and `node scripts/benchmark-voice-only.cjs`. These measure how Talby **decides** a request (routing), not how fast a real desktop finishes it. End-to-end success on a real Windows profile is proven by the native smoke workflow (262/262 checks on run 49902392540).

| Test | Result |
|---|---|
| 36 tasks in the 12 V3 categories | 32 decided on the PC with no AI call, 1 sent to AI by design, 3 ask one clarifying question, 0 errors; median decision 0.31 ms |
| 30-step voice-only working session (S11) | 29 routed on the PC, 1 asks which two windows to arrange, 0 sent to AI, 0 errors |
| Tolby (nudge policy, log render) | see `benchmark-tolby.cjs`; allow check 0.006 ms, log render 0.04 ms |

## Honest limits
- Skydive was not run (macOS and ChatGPT Pro only). Every head-to-head cell stays **Unverified**.
- Routing speed is not task speed. The slowest parts of a real task are the app opening and speech decoding, measured separately in the Windows reports.
- The voice-only list proves coverage, not that a person succeeded; that needs a hands-on tester.

## Windows proofs added today (native smoke on a fresh profile)
Hands off pause (A267), Write on my screen (A269), Guide pace (A270), Ask the screen (A271, read 18 words from Notepad on the PC), Show my receipts (A272).

## Phrasing coverage (Talby side only, Linux, no AI call)
`node scripts/benchmark-phrasings.cjs`: 131 of 142 everyday wordings (open, volume, scroll, timer, windows, keys, click, point, search, system, time, media, browser, brightness, text, files, switch, recover) route on the PC. The 11 left ask, are held, or need live data by design (bare "play", "close this window", "alt tab", destructive text edits blocked, currency needs live rates, "remember that…" is a memory write) except "clear the field", which still goes to the AI ("dictate hello" now types hello). Four wordings that went to the AI were fixed ("go down", "make this full screen", "tell me the time", "whats the date today"). No competitor was measured.
