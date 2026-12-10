# Authentic Talby: design notes (9–10 Dec 2026)

Goal from the owner: Talby should stop looking like a chat template, and should feel as if it knows the
person from very little, without guessing. Plan with all 52 ideas and sources:
https://claude.ai/artifact/JdibSoB6Kaq5ZTDjvPpZCf (approved in full, 9 Dec 22:27 UTC).

## Three rules every feature follows

1. **Only real signals, on this PC.** Tasks, timers, reminders, the person's own words, the Start menu,
   Windows' own Recent list and process list. Nothing is inferred from a profile or sent anywhere.
2. **Every personal line can explain itself.** "How did you know?" names the source of each line
   (`explain()` in `src/core/personal-context.cjs`). Research on personalisation finds that hidden
   inference is what turns "helpful" into "creepy", and that showing *why* plus control keeps trust
   ([UX Mentor](https://uxmentor.substack.com/p/ai-personalization-helpful-or-horrifying);
   [IJRISS 2026, the inferential personalisation paradox](https://rsisinternational.org/journals/ijriss/uploads/vol10-iss8-pg7348-7360-202609_pdf.pdf)).
3. **One tap to forget**, kept across restarts (`forgottenNotices`; a guard test now checks that every
   settings key written at run time survives the start-up whitelist).

## What shipped, and how it compares

| Feature | What it does | Closest competitor | Why Talby's is different |
|---|---|---|---|
| No stock copy (A216) | Opening line, placeholder and greeting come from real state or are left out | ChatGPT, Gemini, Copilot: fixed prompts | A release test bans stock phrases in all shipped UI and core text |
| Feels known (A217) | Overdue task, paused timer, reminder soon, own phrases, routines, "shorter" | [ChatGPT memory sources](https://help.openai.com/en/articles/6825453-chatgpt-release-notes) show which memories shaped an answer | Live PC signals, each with its source and Forget |
| Privacy glass, kept-local meter, learning log (A218) | What Talby can see now; what went online this week; what it got wrong | Policies and memory lists | Live per-PC state and a weekly error log, on request |
| Corrections and close the day (A219) | "Open Spotify, no, YouTube"; "Close the day"; "Move them to tomorrow" | Assistants run both halves or ask again | The correction wins; the day closes on real task state, undoable |
| PC-slow names the apps (A220) | "Using the most memory: Chrome 3.1 GB…" and one fix | Generic tips | Windows' own process list, read inside the existing 400 ms sample |
| Lost and found, spoken bookmarks (A221) | "What file was I working on this morning?"; "Remember this"; "Where was that pricing thing?" | [Windows Recall](https://www.pcmag.com/news/after-delays-microsoft-recall-inches-closer-to-full-launch) needs a Copilot+ PC and stores screenshots | Uses Windows' own Recent list and window titles; nothing stored but what the person saves |
| First-run examples from installed apps (A222) | "Open Spotify" only if Spotify is installed | Same starters for everyone | Start menu names, with the source shown |
| Warm tray turtle (A223) | Tray icon turns amber and names the next reminder 10 minutes before | Nixi's notch shows assistant state | Shows *your* next commitment, not the assistant's |
| Silent confirm (A224) | "Shut down" waits 15 s (Windows announces it); "Stop" cancels | Act at once, or a yes/no dialog | No dialog, still reversible |
| "What's this?" (A225) | The UI element under the mouse, through [UI Automation](https://learn.microsoft.com/en-us/dotnet/api/system.windows.automation.automationelement.frompoint) | Copilot Vision and Gemini need a screen share; ChatGPT needs copy-paste | Pointing is the question; passwords are never read |

## Honest limits

- Signals are heuristics on local history; no user study has measured how "known" people feel.
- "What's this?" gives no text in apps without UI Automation (some games and canvas apps).
- Silent confirm is unit-tested only: CI cannot power off its runner.
- Not built yet: acting while you speak (1), screen time machine and named layouts (4, 8: the window
  helper can only snap, focus or maximise windows it has not been granted), teach by showing (9),
  whisper mode (15, no way to verify quiet speech on CI yet), who's speaking (16, needs a consent design
  for voice biometrics), battery-aware model (17, one model ships today).

## Speed

None of these adds a network call or a model call. Measured costs are in `SPEED_REPORT.md`
("Authentic Talby features cost nothing in speed"); the one before/after this round is Windows' Recent
list read 19.6 → 12.6 ms.
