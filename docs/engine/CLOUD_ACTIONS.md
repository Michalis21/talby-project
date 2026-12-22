# Cloud actions (CAT-A501 to CAT-A505)

Say something Talby has no rule for ("Turn on dark mode in Spotify", "Sort this column from A to Z") and a free AI works out the steps in the app in front. Local actions always come first; this only takes what would otherwise be refused or answered as a question.

## How it differs from Skydive
| | Skydive | Talby |
|---|---|---|
| What the cloud sees | Live video of the whole desktop, and raw voice | The request, the window title and the names of its controls |
| Kept by the provider | See OpenAI's own terms | Nothing: only zero-retention hosts are allowed |
| The same task again | Worked out again | Repeated from memory on the PC, nothing sent |
| Cost and account | Paid plan or trial; Pro excludes the EEA, UK and Switzerland | Free, works with no account, in the EU |
| Speed, drawings, games, unnamed controls | Strong | Weak in this version, see the limits |

## The loop
1. Read the control names of the window in front (UI Automation, up to 99).
2. Ask for up to 5 steps in a fixed JSON shape. At most 6 requests, 24 steps and 2 minutes per task.
3. Before each step look again: same control still there, window still allowed.
4. Send, delete, pay, closing keys, Enter in a message app and Enter after Tab wait for "Go ahead". One yes is one step.
5. "Done" is said only when words the AI predicted appear on the screen and were not there before.
6. A proven task is kept as control names (40 at most) and replayed locally.

Moving the mouse stops it ("continue" picks it up), Esc twice ends it.

## Which model
**With no account (CAT-A505).** OVHcloud AI Endpoints answers without a key: EU hosted, and its Special Conditions (appendix 10) say inputs are not retained or used for training. The limit is 2 requests a minute for each model and address, so `open-cloud.cjs` counts per model, moves to the next instead of waiting, and asks a second model when the first is slow. OVHcloud could withdraw keyless access; a connected free AI then still works.

**With free AI connected.** It is asked first, and the open one is the fallback. Games start with the open one, which has no daily limit.

Chosen from OpenRouter's live list, so it follows whatever is free: free, text, fixed-shape answers, best published score first, two fallbacks. `zdr: true` and `data_collection: deny` go with every request. On 22 Dec 2026 the best match is GLM 5.3 (free). Google's own free API tier is not used: its terms exclude apps for people in the EEA, UK and Switzerland.

## Limits, and what is not proven
- Real models are measured by `scripts/free-ai-bench.cjs` (made-up screens, no key; the Free AI benchmark workflow). Windows CI proves the hands, checks and privacy with a written reply.
- Apps that name nothing are read with Windows' own reader on the PC, and only short labels are sent after a separate yes (CAT-A503). Turn-based games that paint words or numbers (2048, sudoku) are played from those and where they stand, about 20 to 50 moves a go, and 10 free requests are always left for the day (CAT-A504). Icons without words (a chess board's pieces), drawings and fast games still don't work. A picture would need its own consent.
- Text fields can't be picked by name yet, only typed into where the cursor is, or clicked by the words shown in them.

## Next
Pick text fields by name; a consented picture for apps that name nothing; games drawn without words; a measured task set against live models.
