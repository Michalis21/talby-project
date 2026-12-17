# Benchmark results, 15 December 2026 (night run)

Every number below was produced by a script in this repository on the date shown. Anything that needs a
competitor product we cannot run is marked **Unverified**, never filled in.

## Measured now

| Factor | Result | How to reproduce |
|---|---|---|
| Decision time for everyday requests (36-task Skydive-style set, 12 categories) | median 0.113 ms; 32/36 done on the PC with no AI call, 2 AI by design, 2 ask one question, 0 errors | `node scripts/benchmark-v3.cjs` |
| Action routing | p95 decision 42 ms (includes cold paths), failed list empty | `node scripts/evaluate-actions.cjs` |
| Local-only requests that leak to the cloud | 0 | `node scripts/evaluate-routing.cjs` |
| Engine tests, Linux | 1,332 run, 0 fail | `npm test` |
| Engine tests, macOS (GitHub arm64 runner) | 1,337 run, 1,312 pass, 25 skipped, 0 fail | macOS workflow |
| macOS helper | Accessibility trusted, screenshot saved, Vision OCR read 11 items, calls under 1 ms | `scripts/mac-helper-smoke.cjs` in the macOS workflow |
| Windows real-app checks | 247/248 then green on rerun (one helper timeout was a runner flake) | Native smoke workflow |
| Cloud answers (simulated providers) | quota, cache and fallback tests pass; no real provider call was made (no keys) | `docs/cloud/` and `tests/quota.test.cjs` |

## Where Talby still loses or only ties (honest)

1. Splitting two windows ("Word on the left, Chrome on the right") asks one question first because window access is
   opt-in. Skydive does it without asking; Talby trades that for privacy. Parked: a one-tap "allow for this task" card.
2. Starting to act while the person is still speaking (S10): not built; the benefit could not be measured without a
   Windows PC with a microphone, so it is parked rather than guessed.
3. Brief while the PC is off (T3): needs the cloud server deployed (owner action).
4. Email in the brief (T7): needs Google verification or an IMAP app password (owner action).
5. Click by sight (S8): unit-tested only; needs a custom-drawn button proof on Windows.

## Unverified (cannot be measured here)

- Skydive speed, accuracy and idle-listening cost: needs a Mac and a ChatGPT Pro plan (owner).
- ChatGPT, Gemini, Copilot, Nixi, HeyClicky timings on the same tasks: needs a timed run on the owner's PC (A-8).
- Speech accuracy on real microphones and accents: CI uses recorded fixtures only.
