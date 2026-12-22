# Talby backlog (single source of truth)

Rule (Mike, 15 Dec): new asks are added here in priority order. Nothing in progress is dropped.
Before starting anything new, finish or explicitly park the open items. Morning report = this list.

## In progress
1. macOS version (Mike 15 Dec 20:27): DONE so far: platform layer, macOS CI (1312/1337 engine tests pass, 0 fail), Swift helper (AX click, type, screenshot, Vision OCR proven on Mac runner), mac-bridge, unsigned Talby.app builds. AX click-by-name PROVEN on Mac CI (161 ms, fixture button). typing PROVEN; click wired into app. app window PROVEN (text, images, studio, scaling checks). OPEN: voice/mic on Mac, route helper into click/screen actions via platform.cjs, 1024 px icon, mic/voice on Mac.
2. DONE: click by sight (CAT-A252) Verified on Windows CI (Notepad pixels, picture enlarged 3x before OCR).

## Open, in priority order
3. Tolby over ChatGPT "dots": cloud Tolby when PC is off (needs server deploy), email brief, watches (phase B), follow-ups (D).
4. IN PROGRESS (22 Dec, Mike's request): S10 speak-and-act. Harmless opens start from settled words; everything with consequences waits for the whole sentence.
5. S9/S11 from GOAL_SCORECARD.md.
6. Cloud answers leftovers (17 Dec: leads checked in docs/cloud/TALBY_PROVIDER_LEADS_2026-12-17.md, none beats existing free routes): research Together, Fireworks, DeepInfra, NVIDIA NIM, SambaNova, Hugging Face, startup programs; quality benchmark (needs keys); admin UI for quotas.
7. DONE 17 Dec: provider URLs are checked (https, no credentials or port, plain host) right before every outbound request, local proxy excepted. The alert could not be read from here (403); dismiss or confirm in GitHub.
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

## Signature innovations (Mike 16 Dec 12:27): practical, revolutionary, above every competitor
Picked decisively (no competitor ships all of it: Microsoft Recall stores screenshots and needs a Copilot+ PC;
Skydive streams the screen to a cloud; ChatGPT/Claude/Gemini have no screen memory):
1. IN PROGRESS: **Screen memory**: opt-in, text-only (pictures are deleted right after reading), on-device,
   encrypted, 24 h, "What was I reading about X?", "Forget the last hour", blocklist for password managers,
   banks and private windows, pauses on lock/idle. Voice-controlled; off by default.
2. NEXT: **Teach Talby by doing**: "Save what I just did as my focus time" saves the last actions as a named shortcut
   (Quicker Actions exist for apps/websites/timers only; extend + voice creation), then Tolby offers it at your time.
3. LATER: **Receipts view** (every action with its proof, undo in one tap) and **Ask the screen** (questions about what is on screen now, on-device).

- Signature #1 Screen memory: built and wired (CAT-A253, src/core/screen-memory.cjs, 7 unit tests, Windows smoke added); Verified on Windows CI (11a0675). Next: #2 Teach Talby by doing, #3 receipts / ask the screen.
- Signature #2 Teach Talby by doing: built (CAT-A254, src/core/teach.cjs, 'Save what I just did as X'); awaiting Windows CI. Next #3 receipts / ask the screen.
- STANDING RULE (Mike, 16 Dec 12:48 UTC): every addition must ship with a new signature innovation of its own (something practical no competitor has), not only the feature itself.
- Signature #3 (screen-memory recap, "Recap my day" / "Where did my time go today"): built on top of #1; awaiting CI. Next: pick the next signature from research (e.g. Tolby offers learned routines at your usual time).
- Signature #4 (BUILT, awaiting CI; unit-tested only, no smoke): Tolby learns when you run a taught routine (time-of-day, in memory/personal memory) and offers it in the brief ('You usually start focus time now - say it'). Touch points: personalMemory shortcut run events (main.cjs learned), tolby.cjs scan/report. Needs a unit test + smoke.
- STANDING RULE (Mike, 16 Dec 13:39 UTC): every feature also ships with at least one signature design detail / wow moment (pill, app, website, onboarding, Tolby briefs), proven with screenshots, and listed in each status. Heartbeat: post a one-line 'working on' at least every 30 min and keep the checklist live.
- Design detail #1 (Screen memory privacy light): a breathing dot + 'Screen memory is on: N moments, kept in memory only' + Turn off in the window, still under reduced motion; screenshot in /mnt/project-files/v3-report/screen-memory-light.png; tour check added.
- TOLBY vs DOTS (Mike 16 Dec 14:18 UTC; plan in docs/v3/TOLBY_VS_DOTS.md): order D1 Pip the sandpiper + D2 name your Tolby; D4 brief card one-tap buttons; R2 nudge budget + quiet context, X2 "Why did you tell me this?"; X1 rules by voice, D3 shore log; E3 feedback learning, R1 event triggers; E2 cloud Tolby (needs Mike). Rule: "better than X" = all factors, borrow philosophy, add researched innovations.
- D1/D2 BUILT (CAT-A255): Pip the sandpiper (src/ui/pip.js/css), 'Call Tolby <name>', 'Make Tolby blue', Tolby offer in the notice with Start; screenshots in /mnt/project-files/v3-report/. Next: D4 buttons in brief messages, R2 nudge budget, X2 Why?
- R2 + X2 + E3(light) BUILT (CAT-A256): src/core/nudge-policy.cjs, Not useful button, 'Why did you tell me that?'. Next: X1 rules by voice, D3 shore log, R1 event triggers, E2 cloud Tolby server.
- X1 rules by voice BUILT (CAT-A257). Next: D3 shore log, R1 event triggers, E2 cloud Tolby server.
- D3 shore log BUILT (CAT-A258) with Windows smoke for A255/A257/A258. Next: R1 event triggers, E2 cloud Tolby server, final dots scorecard.
- E2 cloud Tolby BUILT (CAT-A259): server/tolby-cloud.cjs (+routes, erase/export), src/core/tolby-cloud-sync.cjs, voice toggle. Not deployed: needs hosting; brief jobs need the Premium answer route wired (index.cjs). Next: R1 event triggers, then dots scorecard with measured numbers.
- R1 event triggers BUILT (CAT-A260): src/core/tolby-events.cjs (finished download, meeting in <=10 min), polled every 10 s at Suggest/Execute. Next: dots scorecard with measured numbers, brief card buttons.
- D4 brief card BUILT (CAT-A262): Pip + one-tap chips under briefs (src/ui/brief-card.js). Next: Pip on the pill/website, dots proof on Windows CI, S10 speak-and-act.
- T7 email glance BUILT (CAT-A263): src/core/imap-mail.cjs read-only IMAP; unit-tested only. Next: put unread count into the morning brief; real-mailbox try needs Mike's app password.
- Week recap BUILT (CAT-A264). Overnight plan posted 16 Dec evening; see message.
- Pick up where I left off BUILT (CAT-A265, SessionTrail in teach.cjs). Next: nudge learning by time of day, CodeQL alert, final benchmarks.
- Nudge learning by time of day BUILT (CAT-A266). Next: CodeQL alert, final benchmarks, Windows proof for A260-A266 (A265 smoke assertion not seen in last log; recheck).
- LOSS_REGISTER.md written (final phase list). CodeQL providers.cjs:64 alert cannot be read with this token (403); CI CodeQL passes; parked.

## Thread split (16 Dec 17:36 UTC, from Mike via coordinator)
- THIS thread: "Make Talby better than Skydive" (all factors: design, reactiveness, engine, experience; borrow its philosophy, add researched innovations, honest measured benchmarks). First finish Windows CI proof for A260–A265.
- HANDED OVER to "Make Tolby better than ChatGPT Dots": all Tolby/dots items: briefs, nudges, Pip, email glance (A263), week recap (A264), pick-up (A265), time-of-day learning (A266), cloud Tolby (A259), event triggers (A260), TOLBY_VS_DOTS.md, benchmark-tolby.cjs, backlog item 3.
- HANDED OVER to "Fix Talby failed actions and polish product": failed actions from Mike's logs, general polish, item 8 (product vs ChatGPT/Claude/Nixi/HeyClicky), CodeQL alert parked item 7.

## Failed-actions thread handover (16 Dec 17:40 UTC)
- Mike's PC logs were NOT reachable (desktop bridge offline); asked Mike to paste Settings > Copy diagnostics plus which commands failed. Until then, router probe (about 160 everyday commands, `previewRoute`) found 117 routed correctly; `npm run evaluate:actions` 42/42.
- Router gaps found, none fixed yet (first tasks for the next thread):
  1. "create a new folder on the desktop called X" -> blocked:unsupported-action (but "make/create a folder called X" works; the "a new ... on the desktop" form fails).
  2. "open the start menu" / "open start" -> clarification:open; should press the Windows key (keys intent).
  3. "restart chrome" / "restart spotify" -> falls to chat; should close then reopen (workflow plan).
  4. "press windows key" -> blocked:unsupported-action.
  5. "find files named invoice" / "find invoice files" -> chat; "search my files for invoice" works.
  6. "email anna", "send a message to X on whatsapp", "install vlc" -> blocked:unsupported-action (decide: open compose / open app, or an honest "can't yet" message with the nearest alternative).
  7. "chrome and notepad side by side" -> incomplete-workflow; "put X and Y side by side" asks to connect windows first (permission design in desktop-bridge.cjs; consider a one-click "connect these two" prompt to cut steps).
  8. "play music"/"play my liked songs" -> asks which player; "shuffle", "like this song", "what's on my screen", "translate this page" go to chat.
- Probe script: /tmp/probe/p.cjs (throwaway; recreate from previewRoute in src/core/request-routing.cjs).
- Each fix needs: parser change, action-registry schema entry if a new field, unit test, Windows smoke assertion, CAT register row, plus a signature innovation and design detail per the standing rules.
- Windows CI on 1a9cc59: no failures at time of check. No code changes made in this thread yet.
## Handover state (16 Dec 17:40 UTC, thread to be replaced by a fresh Sonnet thread, same title)
- Skydive research re-read 16 Dec (openai.com/index/meet-skydive, unchanged from SKYDIVE_COMPETITIVE_INTEL.md). Philosophy to borrow: speed you can watch, acts while you speak, overlay graphics and annotations you can recolour by asking, user input always wins (mouse, Esc twice, shortcut), adjustable cursor speed, switch voice/text mid-session, pause before send/delete, no screen storage.
- BUILT this thread for Skydive: hands off (CAT-A267, S12), outcome check (A243), click by sight (A252), screen memory (A253), teach by doing (A254), compound commands (A251).
- NEXT for the Skydive thread: (1) hand-test hands off on Windows; (2) on-screen overlay text/annotations with colour by asking ("make the words yellow"), reuse control-guide overlays; (3) adjustable visible cursor speed for "show me" mode; (4) mid-session voice/text switch polish; (5) honest timed benchmark of the 36 tasks on Mike's PC (A-8); (6) mark A260–A267 Verified once Windows CI proves them (Native smoke on latest head; macOS and installer jobs flake: rerun failed jobs).
- CI note: pushing quickly cancels earlier runs; wait for the newest head's Native smoke before marking rows Verified. A265 (pick up) smoke assertion is in main.cjs and runs on 536016b and later.
- Skydive thread (Sonnet, 16 Dec 18:00 UTC): A265 Verified (Windows CI e41cfe7). Write on my screen BUILT (CAT-A269, src/core/screen-note.cjs, smoke added, awaiting CI). A260/A262/A266/A267 still unit-only (no smoke). Next: smoke for A267 via injected cursor, signature design detail screenshot for A269, pointer speed in guide mode, 36-task benchmark rerun.

## Product / failed-actions thread log (16 Dec, Sonnet)
- CAT-A268 Verified on Windows CI (f2d0b15): new folder on the desktop, Start menu / Windows key (real key press), restart an app, find files by name, email/WhatsApp drafting (Talby never sends), install via Store search, side by side wording, tomorrow reminders default to 9 AM, close tab, new window, last download, brighter/dimmer, stopwatch, half-screen, next window, files changed today, focus/bring to front, clean up downloads (preview only). Signature: refusals name the closest working command.
- Root cause found by CI: multi-step plans prepare every step first; "restart Notepad" reused a look taken before step 1 closed it (fixed, windows-apps.noteWindowChange).
- CAT-A269 typo tolerance (unit-tested). "Play music" asks which player once, then remembers (by design, preferredPlayer).
- Open: Mike's Copy diagnostics still not received; Windows proof for A269; competitor design/experience pass (item 8).
- Guide pace by voice BUILT (CAT-A270): 'Show me slower/faster'. Work now on branch claude/skydive-sonnet-pr; merge into V3 branch after green Windows run.
- Ask the screen BUILT (CAT-A271, src/core/screen-ask.cjs): question about the window in front, OCR on PC, picture deleted, private windows refused. Unit-tested only; needs a Windows smoke and a 'what I read' chip in the answer.
- Ask the screen: answer now ends with 'Read N words from your <app> window on this PC. The picture was deleted' chip; fromScreen kept out of the action planner (prompt-injection test updated). Next: 36-task benchmark rerun, Hands off proof, screen-aware Tolby brief.
- Design pass (Mike 18:37 rule): screen notes redone as frosted-glass chips with glowing colour pip and pointer tail; screenshot v3-report/screen-notes-v2.png.
- CAT numbers: product thread uses A268, A269 and A280+ (other threads use A270-A279).

## Tolby vs dots thread (Sonnet), 16 Dec 18:05 UTC
- Windows CI PROVEN (PR #82, Native smoke run 49861763948): A247 follow-ups, A256/A260 download offer + Why?, A266 time-of-day learning, A262 brief card Pip + chips (renamed-Tolby detector fix). All green.
- Download offer now says "Show <file> in its folder" (one tap reveals the exact file) instead of opening the folder.
- Next: more one-tap offers, Pip moments, activity log polish, voice rules polish; cloud Tolby deploy and real-mailbox test need Mike.
- Pip design detail: on the evening wrap card Pip tucks its head in with a drifting z (still under reduced motion); morning keeps the found shell. Detector works with any Tolby name.
- Phrase watch (CAT-A291): 'Watch <url> and tell me when it mentions back in stock' tells once and quotes the sentence it found (signature: evidence in the notice); Verified on Windows CI. Also runs in cloud Tolby (server + sync, unit-tested).
## Failed-actions thread handover (16 Dec 17:40 UTC)
- Mike's PC logs were NOT reachable (desktop bridge offline); asked Mike to paste Settings > Copy diagnostics plus which commands failed. Until then, router probe (about 160 everyday commands, `previewRoute`) found 117 routed correctly; `npm run evaluate:actions` 42/42.
- Router gaps found, none fixed yet (first tasks for the next thread):
  1. "create a new folder on the desktop called X" -> blocked:unsupported-action (but "make/create a folder called X" works; the "a new ... on the desktop" form fails).
  2. "open the start menu" / "open start" -> clarification:open; should press the Windows key (keys intent).
  3. "restart chrome" / "restart spotify" -> falls to chat; should close then reopen (workflow plan).
  4. "press windows key" -> blocked:unsupported-action.
  5. "find files named invoice" / "find invoice files" -> chat; "search my files for invoice" works.
  6. "email anna", "send a message to X on whatsapp", "install vlc" -> blocked:unsupported-action (decide: open compose / open app, or an honest "can't yet" message with the nearest alternative).
  7. "chrome and notepad side by side" -> incomplete-workflow; "put X and Y side by side" asks to connect windows first (permission design in desktop-bridge.cjs; consider a one-click "connect these two" prompt to cut steps).
  8. "play music"/"play my liked songs" -> asks which player; "shuffle", "like this song", "what's on my screen", "translate this page" go to chat.
- Probe script: /tmp/probe/p.cjs (throwaway; recreate from previewRoute in src/core/request-routing.cjs).
- Each fix needs: parser change, action-registry schema entry if a new field, unit test, Windows smoke assertion, CAT register row, plus a signature innovation and design detail per the standing rules.
- Windows CI on 1a9cc59: no failures at time of check. No code changes made in this thread yet.
## Handover state (16 Dec 17:40 UTC, thread to be replaced by a fresh Sonnet thread, same title)
- Skydive research re-read 16 Dec (openai.com/index/meet-skydive, unchanged from SKYDIVE_COMPETITIVE_INTEL.md). Philosophy to borrow: speed you can watch, acts while you speak, overlay graphics and annotations you can recolour by asking, user input always wins (mouse, Esc twice, shortcut), adjustable cursor speed, switch voice/text mid-session, pause before send/delete, no screen storage.
- BUILT this thread for Skydive: hands off (CAT-A267, S12), outcome check (A243), click by sight (A252), screen memory (A253), teach by doing (A254), compound commands (A251).
- NEXT for the Skydive thread: (1) hand-test hands off on Windows; (2) on-screen overlay text/annotations with colour by asking ("make the words yellow"), reuse control-guide overlays; (3) adjustable visible cursor speed for "show me" mode; (4) mid-session voice/text switch polish; (5) honest timed benchmark of the 36 tasks on Mike's PC (A-8); (6) mark A260–A267 Verified once Windows CI proves them (Native smoke on latest head; macOS and installer jobs flake: rerun failed jobs).
- CI note: pushing quickly cancels earlier runs; wait for the newest head's Native smoke before marking rows Verified. A265 (pick up) smoke assertion is in main.cjs and runs on 536016b and later.
- Skydive thread (Sonnet, 16 Dec 18:00 UTC): A265 Verified (Windows CI e41cfe7). Write on my screen BUILT (CAT-A269, src/core/screen-note.cjs, smoke added, awaiting CI). A260/A262/A266/A267 still unit-only (no smoke). Next: smoke for A267 via injected cursor, signature design detail screenshot for A269, pointer speed in guide mode, 36-task benchmark rerun.
- Join offer (CAT-A290): meeting-soon offers get a one-tap Join when the calendar location is a Meet/Zoom/Teams/Whereby/Webex link (allow-listed hosts only); notice button says Join. Unit-tested; real-window proof pending.
- Design (Mike 16 Dec 18:37 rule: harder, more modern): brief card redesigned as a 'shore card' (src/ui/brief-card.css): tone-tinted surface, Pip on a tide-line wave, filled primary chip, line icons per chip, staggered entrance; still under reduced motion. Screenshot /mnt/project-files/v3-report/shore-card.png. Next: same treatment for the notice above the composer and the shore log.
- Design: Tolby notice above the composer restyled in the shore language (tinted pill, Pip disc, filled action). Screenshot /mnt/project-files/v3-report/tolby-notice-shore.png. Next: shore log screen, Pip idle micro-animations.
- Design: shore log drawn as a timeline (src/ui/shore-log-view.js): kind labels, shapes per kind, the reason under each line; tour check + axe pass; screenshot /mnt/project-files/v3-report/tolby-shore-log.png (CAT-A258).
- Pip blinks every ~6.5 s (eye pixel), eyes closed while asleep; still under reduced motion. Windows smoke green on the merged head (3 Tolby design commits).
- Faster nudges: a new file in Downloads gets a 1.5 s quick look instead of waiting 10 s, so the offer lands at most ~11.5 s after the download stops (was ~20 s). Benchmark + scorecard updated.
- Design: Tolby's rules as a card (rows of plain words, one-tap chips like 'Tell me about disk space again'), same shore language; unit-tested.
- Receipts BUILT (CAT-A272, src/core/receipts.cjs): 'Show my receipts' from the local action trace; smoke added. Next: Receipts card design (Pip + proof chips), one-tap undo per row.
- Receipts card designed (src/ui/receipts-card.js/css): timeline with green/amber proof chips; screenshot v3-report/receipts-card.png. Lost-and-found smoke made robust (no ^ anchor; a timer notice between steps no longer fails it).
- Rehearse BUILT (CAT-A274 signature): 'Rehearse: ...' lists the steps from the action registry reviews, runs nothing; 'Go ahead' runs it. Smoke added. Next: rehearsal card design, S6 row update.
- Email one-tap (CAT-A292): under 'Any unread email?' Tolby offers 'Reply to <sender> later' (reminder in 2 h, on this PC, nothing sent); unit + tour tested; screenshot tolby-mail-chips.png.
- Screen watch BUILT (CAT-A275 signature): 'Tell me when this window says X' polls one window by OCR every 8 s on the PC; smoke added in the Ctrl+S Save dialog block.
- Cloud brief when the PC is off (CAT-A293): server answers scheduled public questions (weather/news/rates/scores, nothing personal) through the Premium router (briefAnswerFor, same budget); client syncs only those; unit-tested; needs deploy + live Premium route (Mike).
- Preparable step #2 (CAT-A294): at 'act with my OK' the overdue finding prepares 'Move them to tomorrow'; 'Tolby, do them' runs it, 'Undo that' reverts; Verified on Windows CI (moved to 17 Dec, undone to 15 Dec).
- Found and fixed a real bug via the A294 smoke: 'Tolby, do them' steps ran on the runtime 'settled' event while the command was still pending, so every step failed with 'A task is running'. They now wait until idle.
- Tolby done card (CAT-A295, built, Windows proof pending): after “Tolby, do them” Tolby says “<name>’s tidy-up is done: N steps” and the card shows Pip in a new `done` state (green tick pops in, head lifts) with one-tap “Undo that” and “Show my receipts”. Signature: finishing an action hands you the way back and the proof in one tap, which Dots does not. Screenshot /mnt/project-files/v3-report/tolby-done-card.png.
- Tolby notice snooze (UI, no engine change): “In 1 hour” beside Start / Not useful. The offer steps aside for an hour, nothing is dismissed or learned, and it returns if it still applies. Dots lets you snooze a nudge; Talby does it without teaching Tolby that the nudge was wrong. Screenshot /mnt/project-files/v3-report/tolby-notice-snooze.png. Also fixed an axe contrast failure from the Account card (studio.css) that made the UI tour red on the V3 base.
- Skydive thread (Sonnet, 17 Dec 02:30 UTC): Verified on Windows CI through A276 (smoke 273/273, run 49954860315). A277 (point at the control next to another) routes on Windows, position logic unit-tested. Phrasing benchmark 178/198 on the PC (scripts/benchmark-phrasings.cjs). Hands off ignores Talby's own steps and smoke/installer runs. Provider URL guard added (CodeQL). Open: window tiling wording, captions shortcut, S11/S12 hand tests (Mike), timed head-to-head (Mike + Mac).
- Quiet time (CAT-A296, built, Windows proof pending): “Tolby, quiet for 2 hours / until 3 pm / until tomorrow” holds nudges until a clock time; “Tolby, you can talk again” ends it; max 48 h; only the end time is kept; “What did I miss?” still shows everything; rules card shows it. Design: while quiet the notice shows a sleeping Pip, the end time and a “Talk again” button. Screenshot /mnt/project-files/v3-report/tolby-quiet.png. Signature: you tell Tolby when to be silent in your own words and can see and end it in one tap.
- Quiet offer (UI + reply, rides on A296): after two “not useful” within 30 minutes Tolby adds “Tolby can be quiet for a while. Say “Tolby, quiet for 2 hours”.” and the reply shows a sleeping Pip with “Quiet for 2 hours” / “Quiet until tomorrow” chips. Screenshot /mnt/project-files/v3-report/tolby-quiet-offer.png. Tolby notices you are irritated and offers silence before you have to hunt for a setting.
- Watch list card (UI only, no engine change): “Show my watches” / “Show my scheduled tasks” shows Pip scanning with a one-tap “Stop: …” chip for each of the first three (they say the same “Stop watching …” you could type). Screenshot /mnt/project-files/v3-report/tolby-watch-list.png. Dots manages its tasks in a settings list; here the list answers in chat and each one stops in one tap.
- Week recap card (UI only): “How was my week?” now shows Pip with chips to Tolby’s log, the receipts and “What did I miss?”, so the recap leads somewhere in one tap. Screenshot /mnt/project-files/v3-report/tolby-week-card.png.
- “What did I miss?” chips (UI only): the answer now shows Pip with up to three chips: “Do them” (at the execute level), the first finding’s own words (for example “Remind me before my 3 pm meeting”) and “Forget number 1”. Every chip sends words Talby already understands. Screenshot /mnt/project-files/v3-report/tolby-missed-chips.png.
- Held back (CAT-A297, built, Windows proof pending): “What did you hold back?” lists today’s nudges Tolby chose not to say and the plain reason for each (meeting, full-screen, quiet time, budget, “not useful” learning). In memory only, today only. Card: Pip asleep with “Show them now” / “Quiet for 2 hours”. Screenshot /mnt/project-files/v3-report/tolby-held-back.png. Signature: Tolby is open about its own silence. Dots decides when to check in but never tells you what it chose to hold back.
- Focus-aware quiet (CAT-A298, built, Windows proof pending): while a “Focus session” timer runs Tolby holds its nudges by itself (policy reason “Your focus session runs until HH:MM, so Tolby waits”), the window shows a sleeping Pip with the end time, and “What did you hold back?” lists what waited. Nothing to set up. Screenshot /mnt/project-files/v3-report/tolby-focus-quiet.png. Signature: start a focus timer and Tolby goes quiet on its own, then accounts for the silence.
- Accessibility polish (UI only): each Tolby card names its chip group for a screen reader (“Undo or see receipts”, “Stop a watch”, “Quiet time options”, “See or quiet what Tolby held back”, …) instead of one generic “Quick replies”. Pip stays decoration (aria-hidden).
- Brief parts (CAT-A299, built, Windows proof pending): “Tolby, leave the email out of my brief” / “put the calendar back in my brief” for email, calendar, tasks, reminders and watched pages; only the part names are kept; the brief card chips stay. Signature: you edit your own brief in one sentence, the way you would tell an assistant; Dots learns by guess, Tolby does what you said.
- Tolby low-battery nudge (event, local): once at 20% or less on battery, re-armed by plugging in; one tap opens Windows' battery saver page; read every 3 min via the status helper. Unit-tested (tests/tolby-battery.test.cjs); Windows proof pending (needs a battery; VMs report none, so it stays silent there by design).
- Tolby low-disk nudge (event, local): once under 5 GB or 5% free, one tap opens Storage settings; re-arms after recovery; read every 10 min. Unit-tested; CI disks are large so it stays silent there.
- Tolby back-online nudge (CAT-A300, event, local): once when the connection returns after 2+ minutes down; one tap = What did I miss?. Unit-tested; short blips silent.
- Habits (CAT-A301, built, unit-tested; Windows proof pending): Tolby counts which of your apps you first open each day and at what hour (counts only, 21 days, off when Tolby is off). After 4 of the last 14 same-kind days (weekday/weekend) at the same hour it offers once that day, 'You usually open Spotify around 09:00', with a one-tap Open; never if you already opened it today. src/core/habits.cjs, tests/habits.test.cjs.
- Habit controls (CAT-A302): 'Tolby, forget my habits' wipes counts; 'stop suggesting apps' / 'suggest apps again' toggles settings.tolbyHabitsOff (no recording while off). Unit + smoke.
- What Tolby knows (CAT-A303): 'Tolby, what do you know about me?' lists app habits (counts), muted kinds, brief parts left out, quiet time and screen memory, each with the words that remove it. Dots has a Memory view; this one is by voice, local and never reads content. src/core/tolby-knows.cjs.
- Focus end recap (CAT-A304, built; Windows proof pending): when a Focus session timer runs out, Tolby says once 'Your focus session is over.' plus what it held back (only if something was held). Closes the promise the focus notice makes.
- Meet Tolby tour (CAT-A305): 'What can Tolby do?' gives a short live tour card with 4 chips that run real Tolby (brief, missed, know-about-me, rules); shown once as a first-run offer (never in smoke). src/core/tolby-intro.cjs. First-five-minutes value.
- 17 Dec 16:55 UTC (Mike): PARK Premium work for now; focus on drastically improving the whole product, sustainably (no hacks, tests and proof with each change). Tolby cloud/Premium items stay parked.
- Arrival brief (CAT-A306): the first wake/unlock of a morning (05-12h) offers the brief once, one tap, unless a brief routine is scheduled or Tolby is observe-only; 'Tolby, stop saying hello in the morning' / 'turn on the morning hello'. Signature: no clock to set, it follows when you arrive. src/core/tolby-arrival.cjs.
- What's next (CAT-A307): 'Tolby, what's next?' answers locally and instantly (meeting, reminder, timer, then tasks due) instead of going to the cloud AI. src/core/tolby-next.cjs.
- Brief weather line (CAT-A308 built, unit-tested): when a home city is saved the morning brief carries one 'Weather' line (cached 30 min, 3 s limit, silent on failure); 'Tolby, leave the weather out of my brief' removes it.
- Follow a topic (CAT-A309, Verified on Windows CI 22 Dec, 307/307): 'Follow news about SpaceX' / 'Tolby, follow the World Cup' checks public headlines hourly (or daily) and speaks only when a new story is carried by a second, independent outlet; retellings and sister-site reprints stay quiet; at most 3 updates a day; waits for quiet time, focus, meetings and full screen; 'Tolby, what's waiting?' shows single-source stories; brief line 'News you follow'; only the topic words leave the PC. Replayed hour by hour on real feeds of 22 Dec: 98 SpaceX headlines became 4 messages (incl. the start) and 95 OpenAI headlines became 6, none about the same event twice. The feed returns at most 100 headlines, so early hours of the replay were thin. src/core/tolby-topics.cjs. Signature: it waits for a second source. Not semantic: two outlets that share almost no words can look like two events.
- Brief footer now says what was looked up online (saved city, followed topics) instead of 'Nothing was sent anywhere' when the weather or news line is shown.
- Ready before you finish asking (CAT-A330, Verified on Windows CI 22 Dec: 1007 ms with a hung calendar, 6 ms warmed): calendar link, email and weather load at the same time instead of one after the other, keep their last answer for a short while, and start loading while you are still speaking. A slow one no longer holds up 'What's next?' (1 s at most, was up to about 12 s: it also waited for email and weather it never used), 'What did I miss?' (1.2 s), the brief (2 s) or 'Start my day' (2 s); the answer names what is missing. Simulated 300/800/500 ms sources: 1603 ms before, 801 ms together, 0 ms when warmed. Real networks not measured. src/core/ready-sources.cjs.
- Head start for typing and pointing (CAT-A401, Verified on Windows CI 22 Dec, 308/308: loading began before Enter, 1209 ms with a hanging Downloads folder): the same early loading as speaking now begins 0.12 s after you pause typing a question, or when the pointer or keyboard focus reaches a chip that would ask it. Nothing is sent or answered until you do, the words are not kept, and it is skipped for 'What did I miss?' while Tolby is off. The free-space and Downloads checks now share the same time limit (a Downloads folder on a sleeping network drive used to hold the answer for as long as the drive took) and a hanging folder is never opened twice. 'Nothing slipped through' names only what was really read: it used to say disk and Downloads look fine even when they could not be read. src/core/ready-sources.cjs, warmFor in src/main.cjs, getReady in src/ui/app.js.
- Saving stays quick with months of history (CAT-A402, Verified on Windows CI 22 Dec, 313/313: 29 ms before, 14 ms now): every message, setting, timer and nudge saves the whole profile before Talby says it is saved. Conversations that did not change (checked value by value) are no longer turned into text again, and the check afterwards compares the file byte for byte instead of parsing all of it. File format, atomic replace and disk flush are unchanged. On a Linux server with 100 conversations of 300 messages (10 MB): 65 ms before, 20 ms now for one setting; building the text 38 ms before, 3.6 ms now. src/core/profile-json.cjs. Next: the state sent to both windows on every update carries a 330 KB action list that never changes.
- Big calendars (CAT-A403, built; Windows proof pending): a connected calendar with named time zones (the usual kind from Google and Outlook) froze the app on every calendar question, brief and 'What's next?', because a time-zone formatter was made for every conversion. On a Linux server a made-up calendar of 1,000 events took 1,454 ms per question before and 9 ms now. Each zone is prepared once, events far from the asked days are skipped, long descriptions are not read, and an unchanged calendar is not read again. Same results as the old code in 10 windows in each of three PC time zones. Two wrong answers fixed: a daily meeting older than 2,000 days disappeared, and a meeting moved earlier from a later week was missing on its new day. src/core/ics-calendar.cjs.
- News source before a paid launch: Google News RSS says personal, non-commercial use only (news.cjs, tolby-topics.cjs). Candidate: GDELT DOC 2.0, terms allow commercial use free with a citation and link, one request per 5 s; headline quality not compared yet.
- Currency answers (parked 22 Dec): "convert 50 dollars to euros" opens a web search. frankfurter.dev (free, no key, central bank rates) could answer in place, with only the two currency codes sent. It needs a new row on the public privacy page, so it waits for the owner of the website.
