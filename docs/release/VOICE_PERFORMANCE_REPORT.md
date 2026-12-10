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

## Speech speed on CPU (CI, 9 December 2026)

Measured in the real app on GitHub's windows-latest runner (4 vCPU, no GPU) with the shipped large-v3-turbo model, a virtual microphone and 9 English requests spoken by 2 Windows voices (synthetic speech). `voice-smoke.yml`, `scripts/benchmark-speech-options.py`, `scripts/benchmark-speech-models.py`.

| | Before (8 Dec) | After (9 Dec) |
|---|---|---|
| End of speech to words, p50 / p95 | 9.0 s / 9.3 s | **3.4 s / 3.5 s** |
| Decode, p50 | 8.4 s | **2.7 s** |
| Understood word for word | 9 of 9 | 9 of 9 |

Two causes, both fixed: (1) with "auto" language, every request first ran a language-detection pass, a whole extra run of the model; English-only speakers (the default) now decode as English directly. (2) A "pause probe" decoded each short request once more while the person paused, and the final decode had to wait for it; probes now run only where a full decode takes about a second (GPU or a fast CPU).

Smaller English models on the same clips, English decoding: base.en 0.8 s but 17 % word errors; distil-small.en 2.2 s, 3 % errors; small.en 2.5 s, 8 % errors; shipped turbo 2.5 s, 0 % errors. The shipped model stays: it is now as fast as the smaller ones and the most accurate. Search width does not matter any more (English with beam 1, 3 or 5: 2.5–2.6 s): almost all of the time is the model listening to the audio once, so the next gain needs a GPU, a faster CPU, or starting that work during the end-of-speech pause (about 0.6 s). Still to do: a GPU and a typical laptop CPU on Mike's PC (A-4), and human voices.

## Decisions

- Push-to-talk (Ctrl+Space by default) is the v1.0 entry point. The wake word stays a beta setting, off by default, until the noisy-room target is met with real recordings.
- Exactly one speech worker; GPU when present, CPU otherwise; model integrity hashed before load.
- Standard Windows speech remains as the fallback while the enhanced model warms up.

## What is needed to finish this report

A 15-minute session at the PC (owner action A-6): 30 English and 30 Greek push-to-talk requests, 20 wake attempts quiet and 20 with music playing, and a 1-hour idle false-activation log. The diagnostic script records timings automatically; no audio is uploaded.

## False wake-ups (9 December 2026, Windows CI)

`scripts/benchmark-false-wake.py` renders everyday sentences with the Windows voices and decodes each one the way the wake check does. On d95ca45: **0 false wake-ups in 50 sentences (1.8 minutes)**, including 15 near-misses such as "Hey Toby", "Hey Shelby", "Tell Bea", "Hey Tabby" and "Hey Albie" (heard as "Albi"). Synthetic speech in a quiet file is much easier than a real room with a TV on, so this is not yet the one-hour real-audio test VOICE-009 asks for.
