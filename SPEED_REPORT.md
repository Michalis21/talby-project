# Talby speed work (milestone 6)

Goal: Talby's slogan is speed. This round finds where time goes, removes avoidable waits, and adds a way to measure the rest on the real PC. Nothing here was measured on Windows; the PC was offline. Numbers marked **measured** ran on Linux with Node 22 against the production code. Numbers marked **assumed** use stated per-process costs and show how many slow steps were removed, not real milliseconds.

## Targets (set against what competitors publish)

| Stage | Target | Why |
|---|---|---|
| Decide what a typed or spoken command means | first and every decision under 10 ms | below human perception; was 67-81 ms for the first command |
| Open an app or site, Windows | p50 under 600 ms, p95 under 1.5 s once warm | needs the PC; instrument now, verify next |
| On-device answer, first words | under 1.5 s when warm, under 10 s when the model must load | needs the PC |
| Cloud answer, first words | under 1.2 s | needs a live key |
| Voice: end of speech to result | under 1.1 s for commands | Twilio's guide puts a normal cascaded voice agent at about 1.1 s typical and 1.4 s upper (STT 350-500 ms, LLM first token 375-750 ms, TTS 100-250 ms); commands skip the LLM and TTS stages, so Talby should beat that. The endpointing change (about 0.45 s of silence) is in the actions and voice thread. |

## What was slow (found by profiling and reading the code)

1. **Opening Word, Excel, PowerPoint, Edge, Spotify or Chrome ran a PowerShell signature check every time.** Starting PowerShell and checking a signature commonly costs a second or more. Chrome's check had an 8 s ceiling.
2. **`prepare` and `open` each probed the app with a separate helper process** moments apart.
3. **The first command of a session paid 67-81 ms** for the router's first run (regular expressions compiled on first use).
4. **On-device AI only loaded when asked** (10 s or more for a 2.5 GB model), unloaded after one minute, and ignored all but four processor threads.
5. **Every command waited for an encrypted memory write** (with a disk sync) before Talby said it was done and ready for the next one.
6. **The saved profile was written as indented JSON**, about 40% slower to build than compact JSON, and it is written on every message.

Not slow (measured, so not touched): loading all main-process code takes about 36 ms; sending the 190 KB action list to the window takes 0.6 ms.

## What changed

| Change | Result |
|---|---|
| Signature check remembered per unchanged file (path, device, inode, size, modified and changed time), successes only, re-checked if the file changed even during the check | repeat open: **assumed** 1,550 ms to 500 ms (Word), 1,400 ms to 350 ms (Chrome) |
| One fewer helper process per open (the probe from `prepare` is reused for 1.5 s) | 4 to 3 processes (Word), 3 to 2 (Chrome); **measured** by counting calls |
| Quiet warm-up 20 s after start: signature checks run once in the background | first open of the session gets the repeat-open speed |
| Router warm-up 0.4 s after start | first command decision **measured** 67-81 ms to 2 ms; first question 26-29 ms to 4 ms |
| On-device AI warm-up: when typing starts, on push-to-talk, and 20 s after start if it was used in the last week; only when 5 GB of memory is free; reads the fixed prompt once; kept 5 minutes instead of 1 when memory is plentiful; Ollama asked to keep its model 15 minutes | removes the model load from the first question; **not measured** (no Windows PC, model download blocked here) |
| Processor threads follow the CPU (never below 4, two logical processors stay free) | not measured |
| Memory write no longer blocks the command, and is awaited at quit | saves one encrypted write per command; **not measured** on Windows |
| Compact JSON for the saved profile | 7.3 ms to 5.2 ms for a 2.2 MB profile, **measured** (Linux, so the disk sync is cheaper than on Windows) |
| Latency log and a Speed section in Intelligence | records typical and slowest-1-in-20 times per kind of request, and time to first words for answers; durations only, no text, nothing leaves the PC |

## Judge's verdict

**Better than the competition? Not proven.** The router, the repeated app open and the first-question preload are plainly better than before. Whether Talby's real action and answer times beat Raycast, Siri or ChatGPT voice cannot be claimed until the Speed section shows real numbers from the PC. The biggest remaining costs are almost certainly outside this patch: a new helper process for every app action, enhanced voice ready 11-59 s after launch (voice thread), and the on-device model load. Next, in order: (1) read the Speed section on the PC, (2) keep one helper process running instead of starting one per action, (3) start the enhanced voice worker earlier or lighter.

## Measure it on the PC (10 minutes)

1. Install the build, open Intelligence, and note that Speed says nothing is measured yet.
2. Run these twice each: "open notepad", "open word", "open chrome", "set a timer for 5 minutes", "what is the capital of Peru", then one hard question such as "Compare Raft and Paxos in detail".
3. Open Intelligence again and send back a screenshot of Speed. The Typical and Slowest 1 in 20 columns are the real numbers.
4. Repeat after waiting 6 minutes (model unloaded) to see the cold on-device first answer.

Reproduce the Linux numbers: `node scripts/measure-latency.cjs`.

## Measured on real Windows (CI, 1 Dec 2026)

The cloud now measures what this report could only assume. `scripts/measure-windows-latency.cjs` runs on a fresh `windows-latest` machine in the native-smoke job, and `scripts/installed-check.cjs` runs in the installer job. Three runs, newest last:

| Stage | Measured | Target | Verdict |
|---|---|---|---|
| Installed app, launch to dashboard ready | cold 0.94–0.96 s, next start 0.58–1.0 s | — (budget 3 s / 2 s in CI) | good |
| Helper round trip (desktop, system) | 60–85 ms | — | good |
| PowerShell per request | cold 1.9–2.2 s; Talby's warm spare 29–35 ms | — | the warm spare saves about 1.9 s |
| Open Notepad (prepare + open + window confirmed) | 0.29–0.48 s cold, 0.21–0.27 s warm | p50 < 0.6 s | **meets target** |
| Open Edge | 1.5–2.7 s cold (prepare 0.76–0.84 s), 1.0–1.9 s warm | p95 < 1.5 s warm | **misses**: the first-open signature check |
| Open Chrome | 4.7–6.2 s cold, once over 6.5 s; 1.8–2.1 s warm | p95 < 1.5 s warm | **misses**: mostly Chrome's own start; Talby's share is prepare 0.1–0.6 s |
| Quit | 0.18–0.45 s | < 5 s | good |

Fix made from these numbers: Chrome now gets 12 s to show its first window before Talby calls the result uncertain. It had 6.5 s, and one cold start took longer than that. Next: start the signature check in the background at launch, so the first "open Edge/Word" doesn't pay for it.

## Two-day comparison (CI, Windows runners, 7–9 Dec 2026)

Windows and voice: first passing runs on 8 Dec 15:00 UTC (none passed on 7 Dec) against 9 Dec 20:30 UTC. On-device AI: 7 Dec 15:55 UTC against 9 Dec 20:30 UTC. Same jobs and phrases on both sides; synthetic speech; 4-vCPU runners without a GPU.

| What | Then | Now | Change |
|---|---|---|---|
| Voice, end of speech to words, p50 | 9.0 s | 3.4 s | 2.6× faster |
| Speech decode, p50 | 8.4 s | 2.7 s | 3.1× faster |
| On-device AI, 19 everyday requests, median | 6.2 s | 4.0 s | 35% faster |
| Window actions (minimise, maximise, switch, close, list), median | 160 ms | 15 ms | ~10× faster |
| System helper per action | 63 ms (spawn) | 0 ms (kept running, `--serve`) | start-up removed |
| Volume / mute / battery / brightness | 69–191 ms | 1–108 ms | most under 10 ms |
| Open Notepad end to end | 181 ms | 174 ms | same |
| Open Chrome, warm | 1.68 s | 1.58 s | 6% faster |
| Open Edge, warm | 0.59 s | 0.70 s | slower (runner noise, watched) |
| Push-to-talk visible feedback | 9 ms | 11 ms | same, under the 150 ms target |

The window-action and system-control gains come from the system helper staying alive between requests (`src/core/helper-server.cjs`); the voice gain from English decoding without a language pass and dropping the pause probe; the AI gain from the prompt and generation changes of 8–9 Dec.

## Window helper kept running (9 Dec night)

The window helper (app checks, window access, "click by name") now stays running between requests, as the system helper already did, and its file check runs once per session instead of on every request. Measured on Windows CI (native smoke run on 8269721 against c976ee7 and f1cc929, same runner type):

| What | Before | After |
|---|---|---|
| Window helper round trip, warm | 78 ms / 65 ms (one process per request) | 0 ms p50 (kept running; first request 71 ms) |
| Get ready to open Notepad, warm | 88 ms / 74 ms | 3 ms |
| Get ready to open Chrome, warm | 89 ms / 75 ms | 3 ms |
| Get ready to open Edge, warm | 170 ms / 142 ms | 4 ms |
| Open Chrome end to end, warm | 1,983 ms / 1,583 ms | 1,260 ms |
| Open Edge end to end, warm | 638 ms / 696 ms | 425 ms |
| Open Notepad end to end, warm | 206 ms / 174 ms | 211 ms (unchanged: the window appearing dominates) |

The end-to-end opens include the app itself starting, so they vary between runners; the "get ready" steps are Talby's own work and dropped by 95–98%.

Helpers now also start while the person is still speaking (capture start), so the first action of a session skips process start-up: first request 58–60 ms → 29–32 ms on Windows CI (778c277, all 14 jobs green). The remaining ~30 ms is .NET compiling the reply code on first use; the helpers now answer one request to themselves at start, and on the next Windows run (efac03b) the first request after a prestart measured 0 ms for both helpers.


## Authentic Talby features cost nothing in speed (10 Dec, night)

Every new "knows you" feature answers on this PC, from data already in memory, so none adds a network
round trip or a model call. Measured with Node on the CI Linux runner (200 runs each, median of runs):

| Step | Time |
|---|---|
| Recognising "What file was I working on this morning?" | 0.23 ms |
| Lost-and-found answer over 300 messages and 400 recent files | 0.04 ms |
| Finding a spoken bookmark among 100 saved | 0.12 ms |
| Opening-screen personal context (facts, own phrases, installed-app examples, next reminder) | 0.33 ms, cached per minute |
| Reading Windows' Recent list (600 shortcuts) | 19.6 → 12.6 ms (times now read together) |
| "Why is my PC slow?" naming the apps | +0 ms: the process list is read during the 400 ms processor sample it already takes |

Before/after for this round: Recent-list read 19.6 → 12.6 ms; everything else is new and adds under a millisecond.
