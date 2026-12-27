# Metis: cloud actions (CAT-A501 onward)

Say something Talby has no rule for ("Turn on dark mode in Spotify", "Sort this column from A to Z") and the person's own free AI works out the steps in the app in front. Local actions always come first; this only takes what would otherwise be refused or answered as a question.

## How it differs from Skydive
| | Skydive | Talby |
|---|---|---|
| What the cloud sees | Live video of the whole desktop, and raw voice | The request, the window title and the names of its controls |
| Kept by the provider | See OpenAI's own terms | Nothing: only zero-retention hosts are allowed |
| The same task again | Worked out again | Repeated from memory on the PC, nothing sent |
| Cost | Paid plan or trial | The person's own free allowance, 50 requests a day |
| Speed, drawings, games, unnamed controls | Strong | Weak in this version, see the limits |

## The loop
1. Read the control names of the window in front (UI Automation, up to 99).
2. Ask for up to 5 steps in a fixed JSON shape. At most 6 requests, 24 steps and 2 minutes per task.
3. Before each step look again: same control still there, window still allowed.
4. Send, delete, pay, closing keys, Enter in a message app and Enter after Tab wait for "Go ahead". One yes is one step.
5. "Done" is said only when words the AI predicted appear on the screen and were not there before.
6. A proven task is kept as control names (40 at most) and replayed locally.

Moving the mouse stops it ("continue" picks it up), Esc twice ends it.

A learned task also works with new words (CAT-A505): after “label this jar Plum”, “label this jar Sour Cherry” types the new name, checks for it on screen, and uses no AI. Only where one thing was typed, it was said in the request, at least three other words match exactly, nothing else in the steps names it, and the new words carry no preposition or joining word. Anything else is planned afresh.

## Show me, don't do it (CAT-A506)
“Show me how to turn on word wrap here” (or “Show me where to …”) plans the same way, but Talby presses nothing: it highlights the control, says whose turn it is, and plans the next step once your own click has changed the screen. A task Talby already learned is shown from memory with no AI. With no free AI, or with cloud actions off, the model on the PC plans it instead and nothing is sent: a wrong highlight costs nothing, so its 13 of 20 score is enough for showing, though not for doing (CAT-A508). It can also double-click (to open a file, folder or list item) and wait for something that is still loading (CAT-A510), and more ordinary orders such as “freeze the top row” or “raise my hand” reach it (CAT-A511). It can right-click and pick from the menu that opens (CAT-A512). Say “call that task tidy lines” and from then on “tidy lines” runs it with no AI (CAT-A513). After a new task works, Talby says it has learned it and how many things it knows. It keeps up to 200 learned tasks, and runs a named task from any window by bringing its app forward first, all free (CAT-A514).

With spoken replies on, a spoken request also hears each step, softly if it was whispered (CAT-A509). After 45 seconds it waits for “continue”. A plan that was only pointed at is never kept as learned.

## Repairing itself (CAT-A515)
A learned control that only changed its dressing (“Settings…”, a shortcut hint, an unread count) or its control type is found with no AI, only when exactly one control answers to it, and the new name is saved. Anything else goes to the AI, which carries on from where the replay stopped. A task is dropped after three failed replays, not one, so being on the wrong page or out of free AI no longer deletes what was learned.

## Which AI plans (CAT-A516)
Talby's own router takes whatever can plan steps (the person's free account, the model on this PC when only showing, later a shared pool). The preferred one goes first; one that fails rests, longer each time, and the next is tried. No company is built into it.

## Planned in the pause (CAT-A517)
When a spoken sentence pauses on words that are already a screen task, the plan is asked for then, and used only if the finished request and the screen are the same. Only after cloud actions were allowed, so the control names may leave the PC a moment before the sentence ends. Nothing is pressed early. Three unused plans in a row stop it for ten minutes. The time it saves with a live model is not measured yet.

## Show me once (CAT-A518)
“Watch me, call it export PDF”, click through it, then pause (or press Esc). Even a very quick tap counts. The names of the pressed controls become a task that runs by that name with no AI. Typing is not recorded, passwords end it, and anything that sends, pays or deletes is not kept. It is kept only if something visibly changed, so a replay can be checked. One app, up to 12 steps.

## Seeing what it learned (CAT-A507)
“What have you learned to do?” lists the tasks Talby can repeat by itself, and “forget the last task you learned” drops the newest. If the PC refuses a press partway, the steps already done are still told.

## Which model
Chosen from a third-party router's live list, so it follows whatever is free: free, text, fixed-shape answers, best published score first, two fallbacks. `zdr: true` and `data_collection: deny` go with every request. On 22 Dec 2026 the best match is GLM 5.3 (free). Google's own free API tier is not used: its terms exclude apps for people in the EEA, UK and Switzerland.

## Limits, and what is not proven
- How well a live free cloud model plans has not been measured: it needs a connected account. Windows CI proves the hands, checks and privacy with a written reply.
- The model on the PC (Qwen3 4B, `scripts/free-ai-bench.cjs`, CI job “Ask the on-device model”) does 13 of 20 made-up app tasks, a median of 3.6 to 5 seconds a reply on a test machine. It was 8 of 20 before the planner guards. It still says some features don't exist, so it does not plan screen tasks in the app yet. Six tasks were held out for the first guards; the last nudge was written after seeing them.
- Apps that name nothing are read with Windows' own reader on the PC, and only short labels are sent after a separate yes (CAT-A503). Turn-based games that paint words or numbers (2048, sudoku) are played from those and where they stand, about 20 to 50 moves a go, and 10 free requests are always left for the day (CAT-A504). Icons without words (a chess board's pieces), drawings and fast games still don't work. A picture would need its own consent.
- Text fields can't be picked by name yet, only typed into where the cursor is, or clicked by the words shown in them.

## Next
Pick text fields by name; a consented picture for apps that name nothing; games drawn without words; the same task set against live cloud models; planning on the PC with no account once it scores well enough.

## App maps (CAT-A519)

Talby remembers what a control sits inside, so "click Night mode" also works while that menu is closed: it opens the menu, then clicks.

- Learned from presses that worked: by voice, in a cloud task, in a replay, or shown once. Kept on this PC, names of controls only.
- An opener is only a control that shows more (More, Menu, Settings, Options, Tools; File, Edit, View and the like when Windows says they are menus or tabs). Nothing else is ever pressed to get somewhere.
- A replayed task whose first button is inside a closed menu opens it first, with no AI request. The planner is told where a named control is kept.
- A place that turns out wrong is forgotten. "Forget what you've learned" clears the map too. Capped at 500 places.
- Not yet measured with real apps: how often this is needed, and how many menus name themselves. The Windows check proves it on Talby's own test window only.


## Shared library, the core (CAT-A520)

On by default (Mike, 24 Dec); "stop sharing" or "turn off cloud actions" ends it. The person is told once before anything of theirs is sent (CAT-A522). `src/core/shared-moves.cjs` holds the rules.

- Shared: the request with the new word left blank, the app, command names and keys. Only after the task worked again by itself. Never typed words, content (list items, links, files, painted words), app opening, or anything that reads as personal.
- A recipe travels locked with one piece of its key. Three different PCs that learned the very same recipe are needed before it can be read.
- The published list is signed; every recipe is checked again on the PC and run with the same guards as a task learned there.
- Limits: a server operator could still guess a very common recipe and test the guess, and one person with several PCs counts several times, so the server also needs a rate limit and a review of what it publishes.

## Pictures (CAT-A521)

For something that is only drawn, with no name and no words. Offered only after words were already tried and nothing was pressed.

- Its own yes. One still of one window, never the desktop; every word the PC can read is painted grey first. If the words can't be read, nothing is sent. Words the reader misses would still show.
- Only a free model that reads pictures and keeps nothing. The AI only points: Talby marks the spot and presses it after a second "Go ahead". Never learned, never "Done".
- "Turn off cloud actions" withdraws the yes.
- Not measured with a real model: whether a free one with zero retention exists on a given day, and how often it points at the right spot.

## Shared library, connected (CAT-A522)

Server: a free Supabase project holding only locked pieces, with two functions (`contribute`, `library`). It never opens a recipe; each PC does, and checks it. A piece counts once per network address, and three are needed. A recipe from others is listed and needs "Go ahead" before its first run. "Stop sharing" ends sending and fetching. Not published yet: the privacy page needs a paragraph about this before launch.

## Send a task to a friend (CAT-A523)

"Send that task to a friend" (or "send my tidy lines task to a friend") writes a small `.talbytask` file in Downloads and lists everything in it. The friend says "add my friend's task", sees the steps, then "keep that task". Same privacy rules as the shared library; no server and no AI. Not yet: opening the file by double-click (needs an installer change).

## Shared app maps (CAT-A524)

Places found on one PC ("Status Bar is inside View") go through the same library, locked until three places found the same one, so every PC learns its way around apps it has never opened. Commands only, under the same privacy rules; a place learned on this PC wins over a shared one. Only after the person has been told about the library.

## Chaining and fixing a step (CAT-A525, A526)

- "Tidy lines, then clean slate": up to four task names in one sentence, run in order, stopping at the first the screen doesn't confirm.
- When a learned task stops at a button, "fix that step" watches one click and changes only that step. Not yet proven in the real-app check.

## Looking for itself (CAT-A527)

The model on the PC often says a thing cannot be done without opening any menu. After the one reminder, Talby opens a menu or panel itself (or scrolls once) and asks again: two presses at most, only ones that show more. Measured by `scripts/free-ai-bench.cjs`; before this change the shipped model did 13 of 20 tasks.

## CAT-A533, A534: shopping, own free accounts, any wording

- "Find me an affordable …" opens an Amazon search, cheapest first. "Buy me this" presses Add to cart, then stops: the person pays.
- Each person connects their own free account (Groq) in the Intelligence dialog. Talby takes turns between their models and rests one that is full. This replaces the shared relay, which was never switched on.
- With a capable model connected, an order in any wording goes to the planner. Buying, sending and deleting still ask first.

## CAT-A535: the model decides

- With a connected account, a message Talby's own words read as chat ("ugh my eyes are dying, fix it") is also shown to the planner. It works the screen, or answers `chat` and the usual answer follows. That costs one extra free request for a chat message.
- A refused action with no tool goes to the planner too. Buying, sending and deleting still ask first.

## CAT-A536: it asks, and it goes further

- With a connected account the planner may ask one short question ("Which size?"). The next thing you say answers it and the task carries on.
- Long tasks get 12 planning requests and 48 steps instead of 6 and 24.

## CAT-A537: seeing with your own account

- With Groq connected, something that is only drawn can be found from one picture of the window (its own yes, words painted out), using qwen3.8-27b.
- Groq's free limits seen on 24 Dec 2026: about 100 requests and 200,000 tokens a day for each of the three models.
- With a connected account it does not give up because the wrong window is in front: it opens the app or website that can do the job. The trial runs gpt-oss this way (`BENCH_CLOUD`).

## CAT-A538: drag, search, answer

- New steps: `drag` (one control onto another; onto a bin asks first) and `search` (opens a web search in one step). Neither is learned for replay.
- With a connected account it can answer a question from what the screen shows.

## CAT-A539: act rather than ask

Hard test, gpt-oss-20b run as the cloud path on a CPU runner: 30/48, against 36/48 when it ran without the ask rule. Most new failures were it asking a question instead of opening the menu or settings that held the thing. The prompt now says that something not visible yet is never a reason to ask. The bench prints any question that fails a task.

## CAT-A540: no questions about its own workings

The second hard test scored 33/48. Several misses were questions such as "Which menu item number is Word Wrap?" or "Could you scroll?". Those are now sent back to the model once and never shown to the person.

## CAT-A541 to A543: proof, a second opinion, and the moves in a real window

- "Check that" sends the last AI question and answer to another of the person's free models, which agrees, disagrees or can't confirm. Only on request.
- An answer read from the screen quotes the line it came from. A figure the screen doesn't show is marked as unproven (`src/core/answer-proof.cjs`).
- The Windows smoke now also scrolls a list, drags a token onto a tray and starts Notepad by cloud steps.
- A long list no longer crowds buttons out of what the planner sees (CAT-A545). Search is unit-tested only, since the test run opens no browser.

## CAT-A546: it sees the state, not only the names

The rebuilt Windows helper reads a window's controls in one cached UI Automation call and marks each as on, off, selected or focused. The planner is told not to press what is already as wanted.

## CAT-A547: follow-ups and corrections

"No, the other one" and "again" used to reach the planner with no memory of the task before. For three minutes, in the same chat, it now gets the last request and the steps done. It costs no extra request.

## CAT-A548: the sentence tester

`node scripts/try-sentences.cjs "…"` shows which part takes each sentence: on this PC, cloud action or answer. Its first run sent "who sent this email" and "translate this page" to chat, and "get rid of these pop ups" to uninstalling; all three are fixed.

## CAT-A549 and A550: make it in Blender

"Make me a … in Blender" asks the AI for solid parts in millimetres, which Talby's own fixed script (`src/core/blender-build.py`) builds. No AI-written code runs. The script was checked with Blender 5.3's Python module on a hand-written phone case spec (watertight). Not yet tried: a real AI's measurements, or Blender on a PC.

Without Blender installed, Talby says it has no browser version, opens Tinkercad and lists the shapes and sizes. The planner is also told to use a website when an app is missing, and to stop at any sign-in.

## CAT-A551: always a way

- Where the window in front can’t do a task, the planner is asked once to open or search for something that can (CAT-A556: a search forced on every dead end scored 29/48 against 33/48). Not for games, show-me, on-device planning or chat-like requests.
- When the free AI is busy or used up, or a request is unsupported, the reply offers a phrase that moves it forward.
- Chat answers are told never to stop at "I can't".
- The limits stay: Talby never types passwords or card details, stays out of private and terminal windows, and asks before buy, send or delete. Those replies now say what to do instead.

## CAT-A554: less waiting

With your own free accounts, a reply that takes over 1.2 seconds (CAT-A596) is raced against the next model, and a clearly slower model goes later in the turn. The hedge spends one extra free request only when the first is slow. Window placing checks every 80 ms instead of 250.

## CAT-A552: two things side by side

“Search X and play the first video, then split my screen and on the other play Y” runs on the PC with no AI: two new Chrome or Edge windows, placed left and right. Without either browser, or if a window can’t be placed, both still open and the reply says which keys place them.

## CAT-A555: wordings that did the wrong thing

“Kill the audio”, “move on to another tune”, “capture what I’m seeing” and similar now do what they say, and a request for advice never closes a window. These were found with tests/fixtures/odd-phrasings.json, so that set is no longer unseen for them.

## Said another way (CAT-A557)

A learned or shared task answers to the same request in other words, on this PC, with no AI and no network. `src/core/same-request.cjs` sets aside politeness, little words and a short list of true synonyms (make/create, open/bring up, turn on/enable, picture/image). Word order is kept and nothing is matched by likeness. A task that types words runs only when those words were said. The new-name slot (CAT-A514) works across wordings too.

Not measured on real use: it covers the listed synonyms only.
Learned tasks chain by any wording too (CAT-A560).

## Ask twice to ask once (CAT-A559, A561)

The model's first question goes back to it with the request, because models often ask what was already said. A second question reaches the person. When a capable model has been asked twice and still plans nothing, one menu or panel is opened and it looks again. Not yet scored.

With no AI of any kind, a request to do something offers “watch me” instead of a dead end (CAT-A562).

## Said loosely (CAT-A563)

The same words in another order, with only empty ones added (get, for me, go ahead), also run a learned task. Every word that matters must be there, and order is kept wherever it carries meaning. Likeness by an embedding model was tried and dropped: on Windows it took “archive the quarterly report” for “open the quarterly report”.

## Any wording (CAT-A564)

When the rules find nothing and a taught or shared task exists for the app in front, an AI picks which one the request means and is asked again whether doing it is exactly what was asked. Both must agree; numbers, “on/off” and “not” must too, and a new word must be the person’s own. A wording that then works is kept, and runs on the PC with no AI. Sent: the request and the taught tasks’ words, only with cloud actions agreed to; the on-PC model is used otherwise, and with no AI at all only the rules apply. Measured by `scripts/wording-bench.cjs`.

## Speed (CAT-A565)

A kept wording runs with no AI. For a new wording, the likeliest task is checked while the AI is still picking, so a right guess is one round trip, and the plan for a new task is asked for at the same time, so a miss adds no wait. The check gives up after 4 s online (8 s on the PC). Times with a real provider are not measured.

## Safety receipt (CAT-A566)

After a task, “✓ I pressed nothing that sends, pays or deletes.” It is left out whenever the steps cannot prove it: a “Go ahead” was used, a risky name was pressed, Enter, Space or Delete was pressed, or something was dragged.

## The model’s own work stays its own (CAT-A567)

A reply with no steps that talks about control numbers or “not listed” goes back to the model once, question mark or not, and is never shown to the person.

## A key that changes nothing is not proof (CAT-A568)

When the last step is a key press and the window reads the same afterwards, Talby does not say “Done”. It looks once more and carries on.

## A menu letter does not lose the plan (CAT-A569)

A bare letter key inside a plan is not pressed. The steps before it run, the rest is dropped, and Talby looks again.

## No blind arrow keys (CAT-A570)

When a press opens something new, planned arrow keys are not sent. Talby looks at what opened and plans again.

## The model is told what happened (CAT-A572 to A577)

- After its steps, it hears what they brought up, or that nothing changed.
- A number past the list ends the plan there; the earlier steps still run.
- The one extra look also happens after a question was sent back.
- A request that says “here” is not moved to another app.
- Words offered by a menu that just opened are not proof of “Done”.
- “Get it off my screen” minimises; it does not close.

## Casual words, wrong turns and opened apps (CAT-A579 to A581)

- Casual wording is read by what the person wants to end up with; “this” is what is open.
- A wrong menu is backed out of with Escape, and presses that led nowhere are remembered.
- An app opened for a task is brought to the front before the next look.

## Meaning kept safe (CAT-A582 to A584)

- Nothing is typed into a menu that just opened and has not been looked at.
- Asked to get something out of sight, a planned “Close” becomes “Minimize”.
- The planner is told that opening something may be the whole job.

## Never a dead end (CAT-A585)

A task that stops says what to do next; if its own words name nothing, it offers “watch me” and learns from you.

## Your turn, then mine (CAT-A586)

Stuck partway, Talby asks for your one step, sees the screen change and finishes. Such a task is not learned, since your step is not yet recorded.

## What can you do here? (CAT-A587)

In any app or website, a list of things to say, read from the window’s own names on this PC. No AI.

## Undo that (CAT-A588)

Right after a task: typing and drags get one Ctrl+Z, a flipped switch is pressed again, and the rest is named as left alone. Never after an approved step, and never in another app.

## Shortcuts (CAT-A589)

The planner is given the keyboard shortcuts of the window in front (src/core/shortcuts.cjs), and “What can you do here?” lists the main ones. None of them sends, deletes or closes.

## Do the same for … (CAT-A590)

After a task with one typed name, “do the same for Maria, John and Eleni” runs it for each, checked on screen, with no AI. It stops at the first one that doesn’t prove itself.

## Fill this form from what I copied (CAT-A591)

Details are read from the clipboard and matched to empty boxes on this PC, then read back. An AI, when cloud actions are on, is sent box and detail names only, never the details. Passwords, cards and account numbers are skipped, and nothing is submitted.

## Cookie banners (CAT-A592)

Before a screen task starts, a “Reject all” or “necessary cookies only” button is pressed and said. Accept buttons are never pressed.

## How it works (CAT-A594)

The planner is told the rules of the game or app in front (2048, chess, minesweeper, spreadsheets, shops and more), one line, only when it matches.

## Waiting only as long as needed (CAT-A595)

After opening an app, or when something is loading, the next step starts as soon as the screen has changed and held still, instead of after a fixed pause.

## Get there first (CAT-A598)

A task that names an app or site, or can only happen in one (a game, a drawing), is taken there before the first step. Games are played against a computer only.

## Every row you copied (CAT-A663)

“Enter all of these from what I copied” types row 1 of a copied spreadsheet into the form in front. “Enter them all” then types every row, reads each box back and presses the Add or Save button, never one that sends or pays. No AI.

## Plan once, press by name (CAT-A664)

The AI can name a button that is not on screen yet. Talby waits for it, checks it is there and presses it without asking the AI again. If it is missing, Talby looks and asks as before. Anything that cannot be undone still waits for a yes.

## Online matches (CAT-A665)

Asked to play a person online, Talby opens the game and starts the match, then hands over. It never moves against a real person. Against the computer it plays as before.

## Detailed tasks (CAT-A667)

A request that names its app (“In Gmail, …”), says where to stop, or runs to several sentences is worked out on the screen. It is not refused or cut down to one command. Checked with the 121 sample requests published for Skydive (promptslove.com): routing only, not execution.

## Once for the whole list (CAT-A668)

Do a task once, copy a list, say “do that for everything I copied”. Talby repeats the learned task for each line (up to 100), with no AI, checks each one, and stops at the first that fails or needs a yes.

## Rescue and pace (CAT-A669, A670)

When a task is stuck, the strongest model is asked once, thinking longer, for a different route. A slow reply is raced as soon as it is clearly slower than usual, and waits end as soon as the screen is ready.

## First good plan wins (CAT-A671)

When models race, a reply that cannot be carried out no longer wins just by arriving first. The next model is tried at once.

## Whole menus are mapped (CAT-A672)

When a cloud task opens a menu, every item in it is remembered, not only the one pressed. The planner is told the whole way to what was asked, so it can plan several presses at once. Names that look like files, addresses or accounts are left out. They reach the shared library only when every word is an everyday app word (CAT-A673), so contacts, file titles and account names never leave the PC.

## Three reports, any wording (CAT-A675)

A shared task unlocks after three PCs report the same app and steps, even if each said it differently. This applies when every word is everyday; otherwise the exact words must match.

## The AI has the last word (CAT-A676)

With a free AI connected, Talby asks it before showing a canned question or refusal. If it says this is not a task, the usual reply follows.

## Stuck once, never again (CAT-A677)

When Talby asks you to do one step, it notes which button you pressed (the name only, on this PC) and keeps it in the learned task, so next time it does the whole thing itself.

## Experience memory (CAT-A678)

Before planning, the AI is shown up to three tasks that worked before in the same app, from this PC and the shared library. Only everyday wording and button names are shown. So a similar request is planned in one go, even if it was never taught in those words.

## Three slips caught (CAT-A679)

In any app: an answer given to a request for action is asked again; the button just pressed is not accepted as proof when it opened new choices; and a private window is not used to hide something already done.
