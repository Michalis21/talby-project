# Talby backlog (single source of truth)

Rule (Mike, 15 Dec): new asks are added here in priority order. Nothing in progress is dropped.
Before starting anything new, finish or explicitly park the open items. Morning report = this list.

## In progress
1. macOS version (Mike 15 Dec 20:27): DONE so far: platform layer, macOS CI (1312/1337 engine tests pass, 0 fail), Swift helper (AX click, type, screenshot, Vision OCR proven on Mac runner), mac-bridge, unsigned Talby.app builds. AX click-by-name PROVEN on Mac CI (161 ms, fixture button). typing PROVEN; click wired into app. app window PROVEN (text, images, studio, scaling checks). OPEN: voice/mic on Mac, route helper into click/screen actions via platform.cjs, 1024 px icon, mic/voice on Mac.
2. PARKED (explicit): click by sight (CAT-A252) Windows proof; the existing desktop smoke needs foreground focus and a custom-drawn fixture button, risky to change unattended. Next attempt: new fixture + smoke in a separate CI step.

## Open, in priority order
3. Tolby over ChatGPT "dots": cloud Tolby when PC is off (needs server deploy), email brief, watches (phase B), follow-ups (D).
4. PARKED (explicit): S10 speak-and-act; benefit unmeasurable without a Windows PC and mic; plan: prepare-only (no side effects) warm-up on stable live chip.
5. S9/S11 from GOAL_SCORECARD.md.
6. Cloud answers leftovers: research Together, Fireworks, DeepInfra, NVIDIA NIM, SambaNova, Hugging Face, startup programs; quality benchmark (needs keys); admin UI for quotas.
7. CodeQL alert on server/providers.cjs line 64 (outbound request; fixed hosts from constant map): review and dismiss or restructure.
8. Product vs ChatGPT/Claude/Nixi/HeyClicky: design, experience, publish readiness (register: 271/399 Verified, 83% weighted, P0 88%).
9. Skydive proven benchmarks (needs a Mac with ChatGPT Pro, owner action).

## Needs Mike (morning report only)
- Live Stripe prices (go-ahead or live account); website still says Talby is free.
- Fund free cloud pool ($0.25/day recommended), Free 20/day.
- Provider API keys; startup-program applications.
- Timed head-to-head on his PC (A-8) and a Mac; recording-consent text (B-10); Google verification (B-1); Apple Developer ID.

## Done this session
S7 compound commands (Verified), Tolby routines, price watch, Premium prices (Stripe test), quota manager, answer cache, Cerebras route, 7 cloud docs, platform layer + macOS CI.

## Final phase (Mike 15 Dec 21:08)
When the backlog above is done: run real, reproducible comparison tests and benchmarks vs competitors
(ChatGPT, Claude, Gemini, Nixi, HeyClicky, Skydive). Wherever Talby loses or only ties, fix it creatively
and re-run, until it wins every factor. Mark honestly any factor that cannot be measured without a Mac
or Pro plan. Everything needing Mike goes in the 8:30 Athens morning report.

Morning report moved to 7:30 Athens (Mike 15 Dec 21:31). Do not stop after it; keep working the backlog and benchmarks.
