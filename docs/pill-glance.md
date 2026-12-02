# Pill glance cards

The pill now shows a small live picture of the current result above the words, and sizes itself to fit it.

## What each result looks like

| Result | Card | Data source |
| --- | --- | --- |
| New timer, reminder or alarm | Ring that drains with the real time left, big countdown, "ends 12:06" | `timers` in the snapshot (never the reply text) |
| Timer list | One row per timer with a mini ring, soonest first, paused dimmed | `timers` |
| Weather today/tomorrow | Weather glyph, temperature range, place, rain gauge | Open-Meteo reply text |
| 7-day forecast | A week strip: day, glyph, high/low and each day's range on one shared scale | Reply text |
| Files and other numbered lists | Type badges (PDF, XLS, DOC…), names shortened from the middle so the extension stays, "+N more" | Reply text |
| Research | Source chips grouped by site, citations removed from the visible lead | `Sources:` block |
| Multi-step work | One segment per real step; the current one shimmers | `interaction.task.step` |
| Opened site / Chrome actions | Stable colour tile for the site, host, page title, "✓ Opened" when verified | Reply text |
| Opened app | App tile, "Ready on your desktop" when Windows confirmed the window | Reply text |
| Window layout | A tiny screen with the placed windows lit, names under Left/Right | Reply text (unconfirmed positions are not drawn) |
| Dictation, rewrites, saved reports | Pen, word count, where it went | Reply text |
| Now playing | Equaliser that moves only while playing, track title | Reply text |
| Paused, resumed or extended timer | The ring of the timer that changed (only when exactly one matches) | `timers` |
| Timer finished | A warm full ring with a check that rings briefly, "Time's up", the timer and the time | Timer-complete message |
| Calculation | The question ("1250 × 12 =") and a large result with thousands separators | Calculator result + your request |
| Definition | The word, its parts of speech and the source | Wiktionary reply |
| Day plan ("plan my day") | Date, overdue/today/open counts, the first tasks with late ones marked; the weather line below | Briefing reply |
| Plan waiting for review | Numbered steps, steps that create or change things marked "changes", "+N more" | `plan.steps` |
| Multi-step work | Also shows elapsed time, ticking | `interaction.task.createdAt` |
| Resting pill with a running timer | Mini ring and countdown next to the turtle, like a minimal live activity | `timers` |

Anything the parser cannot read exactly gives no card; plain answers stay words.

## Sizing

- Text-only answers keep the 160px ceiling; a card may grow the native window to 232px (`PILL_MAX_HEIGHT` in `src/core/runtime.cjs`), still clamped to the work area on every display.
- Width follows the card: 300px for compact cards (timer, steps, writing), 364px for wide ones, ~127px for the resting pill with a countdown.
- At very large text sizes, a card that would take most of the pill is dropped so the words keep their room.

## Speed, accessibility and privacy

- Cards are rebuilt only when the result changes; a running timer updates two numbers once a second and stops while the pill is hidden.
- Every card has a spoken summary ("Timer, 24 minutes left. Open in Talby"), is focusable and opens Talby with Enter or a click. Countdown digits are not announced every second.
- Reduced motion (system or Talby setting) stops every card animation; contrast and forced-colours modes are handled.
- All words go into the page as text, never markup. No new data leaves the computer.

## How it compares

Nixi's pill and Raycast's HUD show a line of text; ChatGPT, Claude and Gemini desktop apps show results in a chat window. Apple's Live Activities are the closest model (glanceable, live, tap to open the app); the glance cards bring that pattern to a Windows assistant pill, built from Talby's own verified results.

## Checks

- `tests/pill-glance.test.cjs`: parsing and card choice, including the cases that must give no card.
- `scripts/pill-glance-check.cjs`: renders every card in Chrome with and without reduced motion and checks the card type, size limits, overflow, accessible names, live ticking and keyboard opening. Runs in CI.
