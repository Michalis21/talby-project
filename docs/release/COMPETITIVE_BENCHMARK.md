# Head-to-head benchmark (Round 3, 8 December 2026)

**What is measured and what is not.** Talby's column is measured in this repository. Competitor columns are what each vendor advertises on its own pages on the date above; none was tested hands-on, because that needs their apps on a real Windows PC and paid plans. Nothing here is a claim that Talby beats these products overall.

## 1. Product facts (advertised)

| | Talby | Microsoft Copilot (Windows) | ChatGPT desktop voice | Gemini for Windows | Nixi |
|---|---|---|---|---|---|
| Price for voice on the PC | Free | Free tier | Paid plans (Plus and up) | Free with a Google account | Free |
| Answers with no internet | Yes (on-device Qwen3 4B) | No, cloud required | No | No | Yes (local model) |
| Wake word | "Hey Talby", on-device | "Hey Copilot", opt-in, English only | No (shortcut) | No (Alt+Space) | Yes |
| Acts on the PC | 143 deterministic actions plus plans | Calendar and inbox, search, explain | Computer Use on screen | Dictation into apps | Commands, widgets |
| Dictation into any app | Yes, with self-corrections, retractions, snippets | Not advertised | Not advertised | Yes, AI-polished | Yes, 25 languages |
| Account needed | No | Microsoft account | OpenAI paid account | Google account | No |

Sources: support.microsoft.com "Hey Copilot" page; OpenAI's ChatGPT desktop voice announcement (23 July 2026); blog.google/innovation-and-ai/products/gemini-app/gemini-app-now-on-windows (10 Sept 2026) and gemini.google/desktop; heynixi.app and its 0.5.6 / 0.6 beta notes (see COMPETITIVE_RESEARCH.md).

## 2. Talby on the 40-task set (measured)

`node scripts/evaluate-head-to-head.cjs` runs 40 everyday requests drawn from the competitors' own feature lists through Talby's real router.

| | Before this round | After |
|---|---|---|
| Done instantly on the PC, no AI call | 29 / 40 | 35 / 40 (Round 4) |
| Sent to AI by design (translate, write an email) | 2 | 2 |
| Asks a short question by design (which player; "close all windows") | 1 | 2 |
| Wrongly sent to AI or refused | 8 | 0 |
| Not available | 1 (calendar) | 1 (calendar, waiting on Google verification) |

Fixed this round, each with a test in `tests/head-to-head.test.cjs`:
- "What is 15 percent of 240": speech recognisers write "percent", which went to the AI (seconds). Now answered instantly.
- "Connect to Wi-Fi", "Pair Bluetooth headphones", "Show available Wi-Fi networks": open the right Settings page.
- "Do not disturb on", "Mute all notifications": open Notifications (Windows has no public switch for it).
- "Make the text bigger": opens Windows Text size.
- "Close all windows": no longer passed to the AI. Talby explains it won't risk unsaved work and offers "minimize all windows".
- "Read the selected text aloud" (new): reads the text highlighted in the app in front, restoring the clipboard afterwards. Copilot and Gemini advertise no equivalent; Windows Narrator does it with a key combination.

- Round 4: "Copy that" / "Copy your answer" puts the last answer on the clipboard (undo with "Undo the clipboard change").

Decision time for local actions stays sub-millisecond at the median (p50 0.75 ms, 42/42 action checks pass). The 100-persona phrasing test still passes 500/500 (simulated).

## 2b. Round 5: controlling the app in front (vs Windows Voice Access)

Windows 11's built-in Voice Access is free, works offline and accepts "press Enter", "scroll down" and "click Save". Talby refused all of these. Now (`tests/key-press.test.cjs`):
- "Press Enter / Escape / Tab three times / Ctrl+Shift+T / F5", "Save this file", "Select all", "Paste it", "Refresh the page", "Go back / forward", "Close this tab", "Zoom in / out / reset", "Page down", "Go to the top", "Scroll down (a bit / a lot)".
- Safety: a fixed key list in both Talby and the Windows helper; Alt+F4, Alt+Tab, Ctrl+Alt+Delete and Windows-key shortcuts are refused; lone letters are refused (that is dictation); the same window must still be in front; never sign-in screens or password managers.
- Scrolling uses the mouse wheel only when the pointer is over the window in front, otherwise arrow keys, so it never scrolls another window.
- Not yet verified on a real PC: the helper change compiles and runs only in the Windows CI and on Mike's PC (A-8).
- Still behind Voice Access: "click <button name>" on any app without connecting the window first, and number overlays ("show numbers").

## 2c. Round 7: the seven approved improvements (8 December 2026, night)

Measured here: unit tests (`tests/key-press.test.cjs`, `dictionary-learning`, `undo-journal`, `dictation-context`, `meeting-notes`) and real-app checks in the Windows smoke run. Not yet tried on a real PC by a person (A-8).

| Improvement | Closest competitor (advertised) | Where Talby is ahead | Where Talby is still behind |
|---|---|---|---|
| "Click Save" by name, "show numbers", "click 7" | Windows Voice Access (same commands) | Same commands plus answers, timers and files in one app; refuses system shortcuts and password fields | Voice Access also has "show grid" and mouse control |
| Dictionary learns from corrections | Wispr Flow auto-adds words you correct | Learns on this PC from voice fixes ("replace cuban eighties with Kubernetes"), never everyday homophones, "forget the word …" | Flow also learns when you edit by hand with the keyboard; Talby only learns from voice corrections |
| One "undo that" | Voice Access "undo that" sends Ctrl+Z to the app | Reverses Talby's own change (task, setting, volume, Wi-Fi, clipboard, files) only if nothing changed it since, and says what it can't undo | Can't undo a click or typing in another app itself (it tells you to say "press Ctrl+Z") |
| Context-aware dictation | Wispr Flow context awareness (cloud dictation) | Names from the app in front, read on this PC and forgotten after each dictation; setting to turn off | Flow covers more apps and also adapts tone; Talby only fixes spellings |
| "Done in 0.4 s" badge | None found | Every reply shows its measured time | — |
| "Where's the share button?" | None found on Windows assistants | Rings the best matches in any app that shares controls with Windows, then "click 1" | Apps that draw their own controls (some games, Electron canvases) share nothing |
| On-device meeting notes | Copilot and Gemini meeting notes run in the cloud, inside Teams/Meet | Transcribed on this PC, no audio saved, notes as a Word document; asks for everyone's consent first | Off until the consent wording is approved (B-10); mic only, so remote voices are heard only through speakers; no speaker names |

**Speech speed (Round 8):** end of speech to words on a 4-core CPU with no GPU fell from 9.0 s to 3.4 s (p50) with no loss of accuracy (VOICE_PERFORMANCE_REPORT.md). Cloud dictation such as Wispr Flow or Gemini advertises well under a second; Talby is still slower on CPU-only PCs, but nothing leaves the PC.

## 2d. Rounds 10 to 12: questions about the PC itself (9 December 2026, night)

Measured here: unit tests (`tests/pc-info.test.cjs`, `system-controls`, `undo-journal`) and new real-app checks in the Windows smoke run. Competitor behaviour is what each product advertises; not timed side by side (A-8).

| Request | Before | Now | Competitors (advertised) |
|---|---|---|---|
| "How much disk space do I have?" | Opened Storage settings | Answers from the drive in milliseconds, warns below 15% free | Copilot opens Settings or answers generally |
| "Turn on dark mode" | Opened Colors settings | Switches Windows and apps to dark, reads it back, "undo that" switches back | Copilot on Windows can switch it; ChatGPT and Gemini desktop can't |
| "How much RAM do I have?", "What version of Windows?", "What's my IP?", "How long has my PC been on?" | Went to the AI, which could guess | Read from Windows on this PC, nothing sent | Cloud assistants can't see the PC and answer generally |
| "Is my internet working?" | Went to the AI | One request to Microsoft's own connection test, reports time, spots hotel sign-in pages | — |
| "Why is my computer slow?" | Went to the AI | Processor, memory, disk and uptime read on this PC, with only the advice that applies | Generic advice |
| "Do that again", "undo the last two things", "what did you just do?" | Not available | Repeats quick actions with the same checks; lists and reverses recent changes | Voice Access has "undo that" (Ctrl+Z) only |

"Run a speed test" is answered with the connection check and says plainly that it is not a download speed test.

## 2e. Rounds 22 and 23: more PC questions and instant everyday answers (9 December 2026)

Measured here: unit tests and Windows smoke checks CAT-A200 to CAT-A203. Competitor behaviour is what each product advertises.

| Request | Before | Now | Competitors (advertised) |
|---|---|---|---|
| "What graphics card do I have?", "How healthy is my battery?" | Went to the AI | Read from Windows' own tools: adapter and driver; design vs full charge capacity and cycle count | Cloud assistants can't see the PC |
| "What's my screen resolution?", "How many monitors do I have?" | Went to the AI | Real pixels, refresh rate and scaling for each screen | Cloud assistants can't see the PC |
| "Turn off caps lock", "Why am I typing in capitals?" | Not understood | Reads and sets the real key, with "undo that" | Voice Access can press keys; it doesn't explain stuck Caps Lock |
| "How long until Christmas?", "What's the tip on $45?", "Split 120 between 4", "How do you spell necessary?" | Went to the AI (slow, could miscount) | Answered on the spot, no model | Siri, Google and Alexa answer these instantly; ChatGPT and Gemini desktop use a model |

## 3. Where Talby is behind (honest)

1. **Calendar and email**: Talby now reads a calendar from its private iCal link (Google, Outlook, iCloud): today, tomorrow, this week, the next meeting, free time and clashes, plus the daily briefing, verified on Windows CI on 9 Dec. Since 9 Dec it also adds events: “Add lunch with Sara tomorrow at 1 PM to my calendar” opens the event filled in, in Google Calendar, Outlook or the Windows calendar app, and warns first if it clashes with something already there; the person clicks Save. It can't move or delete events, and email still waits on Google app verification (owner action B-1). Copilot reads and writes both through Microsoft accounts.
2. **Acting inside arbitrary apps**: Talby now clicks named controls and numbered controls in any app that shares them with Windows, but it can't see pixels ("click the blue button") the way ChatGPT's Computer Use does.
3. **Speech speed on CPU-only PCs**: about 3.4 s from the end of speech to words on a 4-core CPU (cloud tools are under a second). A GPU or faster CPU is much quicker; not yet measured on Mike's PC.
4. **Answer quality**: a 4B on-device model is weaker than cloud GPT or Gemini. Optional a third-party router sign-in narrows it; never benchmarked with real keys.
5. **No hands-on competitor timing.** The next fair step is timing the same 10 tasks on one Windows PC with each app (owner action A-8).
