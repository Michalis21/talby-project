# Engine thread handoff (updated 21 Dec 2026, night)

Branch `claude/project-thread-xkxnw9`, PR #88 onto main (base 8debfd4). Decision today: **INTERNAL CANDIDATE**. No public release: owner gates below are open.

## Changed, with evidence
| Area | Before | After | Evidence |
|---|---|---|---|
| “Go ahead” | Re-ran a remembered sentence for 120 s; one go-ahead unlocked any risky click for 8 s | Single-use ticket bound to profile, conversation and front window; cancel or any other request withdraws it; the numbered-click unlock is specific to that click | tests/approval-ticket.test.cjs; Windows smoke green |
| Private text to cloud | Screen OCR with no “sensitive” word could go to the free cloud | Any `from…` origin (screen, pointer, tasks, deliverable) stays on the PC; guard test pins every free-cloud call site | tests/free-eligibility.test.cjs, free-cloud-callsites.test.cjs |
| Yearly Premium | One allowance for twelve months | Monthly slices; slice 0 keeps the old key so grants are respected | tests/period-slices.test.cjs (fixed clock, Jan 31, tail merge) |
| Self-correction | “search MrBeast, actually PewDiePie” opened an app called PewDiePie | Swaps the corrected phrase, keeps site and verb | tests/self-correction-slots.test.cjs |
| Duplicate utterance | A replayed id could run twice | One effect per id; failures stay retryable | Windows smoke step |
| Spoken replies | Whole answer read, symbols spoken raw | Short version for voice, “read it all” for the rest; units, money, percent, paths, list pauses | tests/speech-output.test.cjs |
| Barge-in | “hold on” went to the AI | Silences speech only while speaking | tests/interruption.test.cjs |
| Listening | A half-said number or “…actually” was cut at the normal pause | Longer pause for unit-less numbers and correction words | audio/tests/test_endpoint.py (321 pass) |
| Pill | flat | Liquid Glass rim and light that brighten with mic level; opaque fallbacks | Chromium render; src/ui/pill-glass.css |
| Voice timing | none | Stage timings on one clock (IPC `voice-latency`) | tests/voice-trace.test.cjs |
| CI | audit gate red (plist advisory) | plist override 5.2.2 | npm audit-check passes |

## Not measured (needs a PC or the owner)
Real-voice sound of Smart Speech, barge-in on real playback, endpoint timing on a real microphone, target-drift with two real windows, live yearly Stripe period, glass on the real transparent pill window, battery saver on a laptop. Voice stage numbers appear only after real spoken runs.

## Owner gates (unchanged)
Real microphone session (30 EN commands, quiet and music wake), live Stripe prices, signing and update keys, Windows and macOS device tests, merge of PRs #88 and #90.

## Next three engineering actions
1. Kokoro ONNX worker spike with the install/hash pattern in `audio/` and a matched Windows benchmark (docs/engine/TTS_DECISION.md).
2. Wire `target-lifecycle.cjs` (Skydive thread) into the number-overlay watch loop in main.cjs once #88 merges.
3. Register CAT-A311 to A320 in the release register in one pass (docs/engine/ENGINE_LEDGER_PENDING.md).
