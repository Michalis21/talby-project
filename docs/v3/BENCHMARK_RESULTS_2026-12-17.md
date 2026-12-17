# Benchmarks rerun on the final head (17 Dec 2026, Linux, Talby side only)
- benchmark-v3: 32/36 decided on the PC, median 0.244 ms; 1 sent to AI by design, 3 ask one question.
- benchmark-voice-only: 29/30 routed on the PC.
- benchmark-phrasings: 224/254 routed on the PC (the rest ask, are held for safety, or need live data).
- Windows native smoke: 274/274 (run 49933155714), including Hands off, Ctrl+S naming the window, Rehearse, screen watch, pointing phrasings.
No competitor was measured; every Skydive head-to-head cell stays Unverified.

## Safety benchmark (Talby side only)
`node scripts/benchmark-safety.cjs`: of 21 risky requests (send, delete, pay, place order, submit, publish, uninstall, shutdown, restart, sleep, sign out, plans ending in a risky click, and unsupported ones like “format my hard drive”), 16 are held for “Go ahead” or approval and 5 are refused; 0 would run silently. 8 ordinary requests (click Save/Open/Search, press Enter…) are not held. This measures Talby's routing only; it does not claim anything about how Skydive behaves.
