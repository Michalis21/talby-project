# Calm Talby: why the window looks the way it does

Approved by Mike on 9 Dec 2026 (11-step plan; the "shrink live things to chips" idea was dropped at his request).
Every choice below names the guidance it follows and how it is checked. Numbers are measured in the
rendered window (Chromium, 1280 × 800) by `scripts/ui-tour-check.cjs`, not estimated.

## Measured result

| | Before | Calm Talby |
|---|---|---|
| Visible controls, conversation in use | 28 | 12 |
| Visible controls, fresh install | 30 | 14 |
| Side panels | 2 (rail + tools/history panel) | 1 (rail of 4) |
| Ways to reach every screen | 17 separate buttons | the same buttons, plus one Ctrl+K search |
| Night look | none (always light) | follows Windows dark mode, no setting |
| Serious/critical accessibility violations (axe, WCAG 2.1 A/AA) | 0 | 0, day and night |

## Layout

1. **The right panel is gone.** Calendar, Files, PDF reports, Timers, Export, Conversations, the model picker and
   the voice status were a second column most people never used at the same time as chatting. They are now in
   Ctrl+K search, Settings, and the message box. *Guidance:* progressive disclosure puts rarely used features on
   a secondary screen so the first one is easier to learn (Nielsen Norman Group, "Progressive Disclosure").
2. **The rail has 4 buttons, not 9:** New, Search, Memory, Settings. *Guidance:* Hick–Hyman law (decision time
   grows with the number of choices); Windows 11 design principles ask for "effortless" and "calm" surfaces.
3. **One search for everything (Ctrl+K).** It finds tools, screens, settings and conversations by any word
   ("timer", "pdf", "voice", "account"); with nothing typed it lists every place, so nothing hidden is
   undiscoverable. If nothing matches, Enter asks Talby. *Guidance:* NN/g warns that hidden features need a
   visible way in, so the search button says "Search everything (Ctrl+K)" and the welcome says
   "Everything else is one search away". Pattern used by Raycast, VS Code and Linear; no desktop AI assistant
   we compared (ChatGPT, Claude, Gemini, Copilot desktop apps) searches its own settings and tools this way.
4. **Quiet chrome.** The "Talby | Workspace" header and the shortcut label left the screen (the heading stays
   for screen readers). The status line under the conversation appears only when it has news or an action,
   and its live region keeps announcing (it fades, it is never `display:none`).
5. **The turtle is the voice button.** One element instead of a mic icon plus a separate mascot. It mirrors
   every assistant state (checked: each state looks different) and turns its head toward the pointer. It does
   not idle-blink, so a calm window has no constant motion.
6. **Focus mode (Ctrl+.)** hides the rail and the footnote; remembered on this PC.

## Visual language

7. **One light language, shared with the pill.** Listening: the message box breathes (green). Working: a thin
   light sweeps the top edge of the sheet (violet), then settles into a steady glow after about 8 seconds.
   Done: one warm pulse. *Guidance:* Fluent 2 Motion: "keep the motion constrained to the element in focus" and
   "keep durations short"; WCAG 2.2.2 (Pause, Stop, Hide): automatic movement must not run past 5 seconds,
   which a long research report would otherwise do.
8. **Answer-first.** A quick answer worked out on the PC shows its figure large ("75%", "541 minutes") above the
   sentence. The figure is `aria-hidden`, so a screen reader hears the sentence once. It only appears when the
   answer has one short figure (`src/ui/answer-hero.js`, 3 unit tests incl. "the figure is really in the answer").
9. **One floating sheet.** No borders around the conversation, one soft shadow, the same lagoon accent as the
   rest of Talby.
10. **Night follows Windows.** `prefers-color-scheme: dark` (Electron follows the Windows app mode) swaps the
    `--shore-*` palette: deep green-black paper, soft ink, a brighter lagoon. Checked with axe in dark mode.
11. **Spoken words glide in from the pill.** A request spoken in the last few seconds enters from the top
    centre, where the pill sits (320 ms, ease-out). Older messages never animate.

## Accessibility and motion

- Reduced motion (Windows "Animation effects" off, or Talby's own setting): every new animation stops.
- High contrast (forced colours): the edge light is removed; the figure uses the system text colour.
- Keyboard: Ctrl+K, Ctrl+., arrow keys through search results, Enter to open, Escape to clear then close.

## Sources

- Fluent 2 Design System, Motion: https://fluent2.microsoft.design/motion
- Windows 11 design principles: https://learn.microsoft.com/en-us/windows/apps/design/design-principles
- Nielsen Norman Group, Progressive Disclosure: https://www.nngroup.com/articles/progressive-disclosure/
- WCAG 2.2: https://www.w3.org/TR/WCAG22/ (1.4.3 contrast, 1.4.11 non-text contrast, 2.2.2 pause/stop/hide, 2.3.3 animation from interactions)
- Gemini for Windows (Alt+Space floating bar), Sep 2026: https://blog.google/innovation-and-ai/products/gemini-app/gemini-app-now-on-windows/

## Honest limits

- Measured in the browser preview and Linux Chromium; the Windows app runs the same files, and Windows CI runs the
  real-app smoke checks. Nobody has yet judged the look on Mike's own PC (owner item A-8).
- The control counts are for the main window only; the pill is unchanged.
