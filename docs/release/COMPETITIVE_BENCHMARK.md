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

## 3. Where Talby is behind (honest)

1. **Calendar and email**: Copilot reads both; Talby is blocked on Google app verification (owner action B-1).
2. **Acting inside arbitrary apps** ("click the blue button"): ChatGPT's Computer Use does this; Talby only runs known actions. Deliberate for v1.0 safety, but a real gap.
3. **Answer quality**: a 4B on-device model is weaker than cloud GPT or Gemini. Optional OpenRouter sign-in narrows it; never benchmarked with real keys.
4. **No hands-on competitor timing.** The next fair step is timing the same 10 tasks on one Windows PC with each app (owner action A-8).
