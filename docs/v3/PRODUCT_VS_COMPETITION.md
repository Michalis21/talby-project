# Talby product vs. everyday assistants: what is measured, what is not

Scope: everyday computer commands (the "product" thread). Updated 17 Dec 2026.
Rule: only the Talby column is measured. Competitor claims come from their public documentation and are marked **unverified**: we have no accounts, Mac or paid plans to test them.

## 1. Phrase coverage (measured on this repo, no AI involved)

Method: eight probe lists of 315 phrasings written the way people talk to ChatGPT, Claude, Gemini and Nixi (music, windows, files, browser, calendar and notes, voice flow, screen tasks). Each is run through `previewRoute` and counted as "real local action" when it routes to a Talby tool without asking an AI.

| Probe list | Phrases | Real local action |
|---|---|---|
| Music, media, dictation | 42 | 39 |
| Everyday (time, apps, files, mail) | 50 | 38 |
| Files, windows, browser | 51 | 35 |
| Screen tasks (click, fill, scroll) | 30 | 17 |
| Files and windows, round 2 | 40 | 30 |
| Voice flow, chained commands | 34 | 28 |
| Calendar, tasks, notes | 30 | 18 |
| Browser and web | 38 | 26 |
| **Total (before the fixes in this round)** | **315** | **231** |

After the fixes shipped on 16-17 Dec (CAT-A268, A269, A280, A282) the same lists reach **253 of 315 (80%)**.

**Refresh, 17 Dec midday:** the same 315 phrasings now reach 246 real local actions plus 30 on-purpose explanations (276 of 315, 88%, answered without an AI) for the rest that Talby will not do silently (deleting files and notes, clearing lists, cancelling calendar events, moving windows between monitors, filling personal details), so the number of phrasings with a useful answer is higher while the "real action" count fell by 7 because those requests now explain instead of guessing. A new 35-phrasing recovery list ("try again", "that's wrong", "open the other one") reaches 15 local actions; most of the rest are corrections that need chat context. Both counts come from `previewRoute` only. Whether the action then succeeds on a real PC is proven only by the Windows smoke steps in the register. The rest are mostly open questions, which an AI should answer, plus the cases below.

**Speed of the routing step** (same 315 phrases, warm, Linux CI-class CPU, 17 Dec): p50 0.49 ms, p90 1.00 ms, p99 2.53 ms, max 3.5 ms. Phrases that end up going to an AI take about 1.25 ms to be recognised as such. The model call itself is not included. Robustness: 20,000 random phrases built from command words, quotes, emoji and accents caused zero exceptions (a 3,000-phrase version runs in `tests/router-fuzz.test.cjs`).

## 2. Known gaps (honest list)

- Screen tasks by position: "click the first link", "fill in my email", "go to the next page", "accept the cookies". Needs reading the page, not only shortcuts.
- Moving a window to another monitor (Talby explains Win+Shift+Arrow), pin a tab, mute a tab (explained).
- Calendar edits: cancel or move an event. Talby reads the calendar through a private link, so it cannot edit it.
- Deleting files, notes or list items is refused on purpose and replaced by a safe route (find it, open it, mark it done).
- "Play some music" asks which player once, then remembers it.

## 3. Where Talby is ahead (design choices, tested)

| Capability | Talby | Competitors (**unverified**, from public docs) |
|---|---|---|
| Runs on the PC with no account for everyday commands | Yes, on-device parser, no cloud | ChatGPT and Claude need an account and a network |
| Never a dead end | Every refusal names the nearest working command and offers a web search | Typically a chat answer or a refusal |
| Typos | One wrong, missing, extra or swapped letter still works ("set a timmer", "opn notepad") | Handled by the model, at cloud latency |
| Right-click and double-click on words an app does not name | Windows OCR on the PC, picture deleted after reading (proved on a real Windows runner, CAT-A282) | Cloud screen reading in the products that offer it |
| Deleting | Never silent | Varies |
| News | Cross-checked outlets with a visible agreement badge, no AI (CAT-A280) | Chat summary |

## 4. Evidence index

- Windows smoke assertions: A268 (routes, Start menu, restart), A269 (typos), A280 (news), A282 (double-click), A251 and A252 (type and click by sight).
- Unit tests: `tests/everyday-gaps.test.cjs`.
- Probe lists are throwaway scripts; the phrase categories above can be rebuilt from this document.

## 5. Next

1. Screen tasks by position (first result, next page) with the same private OCR path.
2. Right-click Windows proof (double-click is proven, right-click proven in run 49972799939).
3. Re-run the probe monthly and keep this table honest.
