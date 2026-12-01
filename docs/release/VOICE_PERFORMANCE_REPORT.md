# Voice performance report

All numbers are real measurements from Mike's PC recorded in `CURRENT_STATE.md` (0.2.11–0.2.12 lines, Oct 2026), using **synthetic speech**, unless marked otherwise. There is no human-voice measurement yet, and no Siri comparison was made (no permitted, comparable test exists).

| Stage | Measured | Sample | Target for v1.0 |
|---|---|---|---|
| Push-to-talk to listening UI | not measured | – | p95 < 150 ms |
| Enhanced voice ready after launch | 11.2 s, 16.3 s, 43.8 s, 59.0 s | 4 runs, cache state uncontrolled | p95 < 20 s, push-to-talk usable before it with standard speech |
| Wake word to activation (synthetic, noisy second wake) | 926–1114 ms after clip end | 6 wakes | p95 < 800 ms |
| Queued synthetic timer, launch to completion | 15.3–64.4 s | 4 runs | dominated by voice-ready time |
| Deterministic decision | p50 0.79 ms, p95 31 ms | routing fixtures (Linux, 28 Nov) | p95 < 50 ms: **met** |
| Manual capture, cancel, replacement | 8/8 pass | packaged 0.2.12 | pass |
| Follow-up listening | 7/7 pass | packaged 0.2.12 | pass |
| Wake word, quiet room | pass | packaged | ≥ 90 % of 20 human attempts |
| Wake word, 5 dB noise | **fail** (second activation missed) | packaged | ≥ 80 % or keep off by default |

## Decisions

- Push-to-talk (Ctrl+Space by default) is the v1.0 entry point. The wake word stays a beta setting, off by default, until the noisy-room target is met with real recordings.
- Exactly one speech worker; GPU when present, CPU otherwise; model integrity hashed before load.
- Standard Windows speech remains as the fallback while the enhanced model warms up.

## What is needed to finish this report

A 15-minute session at the PC (owner action A-6): 30 English and 30 Greek push-to-talk requests, 20 wake attempts quiet and 20 with music playing, and a 1-hour idle false-activation log. The diagnostic script records timings automatically; no audio is uploaded.
