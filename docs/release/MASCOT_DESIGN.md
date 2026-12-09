# The turtle: reacting like it cares (Wave 1)

Mike chose all three waves from the 34-idea plan (https://claude.ai/artifact/6VzKMcZzo4LHsPtQVS5iVo).
This file records what Wave 1 does, why, and how it was measured.

## Rules taken from the research

| Source | Lesson | How Talby applies it |
|---|---|---|
| Thomas & Johnston, *The Illusion of Life* (Disney, 1981), principles 2 and 8 | Anticipation before a move and follow-through after it make motion read as intentional | 140 ms lean-back wind-up before an action; head, lean and body springs are slightly underdamped (ζ 0.72), so a big move overshoots a hair and settles |
| Rive · Duolingo Lily (rive.app/blog/duolingo-s-ai-powered-video-call-brings-lily-to-life) | Blend live inputs instead of playing fixed clips; "the most with the fewest frames" | Every cue is a short envelope added to the continuous pose; a new cue replaces the old one at once |
| Anki Cozmo (Business Insider 2016; The Verge 2016) | Reactions come from real events, nothing random | `mascot-cues.js` only emits a cue when Talby's state actually changed; a unit test replays identical snapshots and expects no cues |
| Copilot Mico (windowsforum.com, 2025) | Small colour and pose changes for listening and thinking; optional | Eye contact on listening, question tilt, the glow brightens; "Turtle reactions: Still" and reduced motion switch it all off |
| Clippy (leadershipnow.com, Nov 2026) | Failed by demanding attention | No cue asks for attention; the turtle never moves on its own except blinking and breathing |
| Bentivoglio et al., *Movement Disorders* 12(6), 1997 | People blink about 17 times a minute at rest and far less while concentrating | Blinks come 2.5–7 s apart, about 1 in 6 is a double blink, slow blinks happen at rest, and thinking stretches the gap |
| Glenberg, Schroeder & Robertson, *Memory & Cognition* 26(4), 1998 | People look away to recall | While thinking, the eyes drift up and to one side, then the other, every ~2 s |
| Yngve, "On getting a word in edgewise" (1970) | Listeners nod as a back-channel to show they follow | One small nod the moment Talby's live intent chip appears, again only for a different action |

## Wave 1 ideas built

2 breathing with your voice (stronger shell and body swell from the mic level) · 3 head tilt on questions (opening question word or "?") · 4 eye contact when listening starts · 5 nod on understanding · 7 anticipation · 8 follow-through · 9 thinking glance · 12 natural blinks · 13 speed pride under 1 s · 14 gentle startle on errors · 16 glow ripple when a reply completes · 30 glow breathes on the turtle's 6.2 s clock · 34 parity: every cue is decorative, the same information is already in text (status line, "Done in" badge, error message), and calm mode returns before any cue plays.

## Measured (headless Chromium, software rendering, same scripted sequence before and after)

| | Before (HEAD) | After |
|---|---|---|
| Main thread busy at rest (10 s) | 0.07% | 0.08–0.12% |
| Frame rate while reacting | 60 fps, p95 16.8 ms | 60 fps, p95 16.7 ms |
| Turtle style writes for the sequence | 1,383 | 1,203 (−13%) |
| Style recalculation for the sequence | ~196 ms | ~173 ms (−12%) |

The saving comes from two engine changes: the motion clock now sleeps as soon as every channel has
settled instead of drawing identical frames until a fixed timeout, and pose values are written at a
hundredth of a pixel instead of a thousandth. A turtle with zero size (hidden by the calm layout) is
also treated as invisible.

Not measured yet: how real people respond. Only real tester sessions can show whether it feels lovable.

## Bug found while checking: the turtle was missing its colours

Round 4 (8 Dec) recoloured the turtle with inline `style="fill:var(--turtle-…)"` attributes. The window
and pill Content-Security-Policy is `style-src 'self'`, which blocks inline style attributes, so in both
windows the turtle drew only its eye highlight (26 CSP violations in the window, 15 in the pill). The
colours are now `data-tc` hooks styled in mascot-motion.css; the CSP stays strict and a unit test
forbids inline styles in the turtle markup. Violations: 26 → 0 and 15 → 0 (the pill preview's remaining
two are its offline preview fetch, which the real app doesn't make).

## Wave 2: it knows you

| # | Idea | Real signal | Notes |
|---|---|---|---|
| 6 | Puzzled look | A new voice notice ("I didn't catch that") | Not used for errors, which startle |
| 10 | Relief exhale | Reply took 5 s or more (`doneMs`, else time since work began) | Replaces pride for slow tasks |
| 15 | "Aha" | Your dictionary grew (a word learned from a correction) | Removing a word does nothing |
| 18 | Undo wince | Reply kind `undo` | |
| 19 | Greets you by name | Name from the first run (else the account name) with morning/afternoon/evening; a hello once a day | Name stays on this PC |
| 20 | Mood from results | Share of failed replies among the last 20 | Brighter after successes, a touch lower after failures, never sad |
| 21 | Late-night drowsy | 11 p.m.–5 a.m. | Heavier eyes, slower blinks, one yawn a night |
| 22 | Stretch | Two hours in one session | Once per session, only when idle |
| 23 | Tired on low battery | Battery under 15% and not charging (`navigator.getBattery`) | Heavier eyes |
| 24 | Tone-matched motion | First-run tone: Calm slower and smaller, Warm bigger, Direct quicker | |
| 26 | Tap to pet | One tap: happy squint. Three quick taps: ducks into the shell and peeks out | |
| 33 | Resting, never needy | Ten quiet minutes | Relaxed eyes; any touch, typing or voice wakes it. No badges, no prompts |

Idea 11 (look at the window being acted on) moves to Wave 3, because it needs the target window's
screen position from the Windows helper.

Every Wave 2 signal is read on the PC; nothing new leaves the device.

## Wave 3: it delights

| # | Idea | Real signal | Notes |
|---|---|---|---|
| 1 | Lip-sync | `SpeechSynthesisUtterance` word boundaries while Talby speaks a reply | Mouth opens per word, sized by word length (Duolingo's approach, with word timing instead of full visemes). Voices that send no boundaries leave the mouth closed rather than faking it |
| 17 | Props | Umbrella: the latest forecast reply mentions rain after a weather question. Glasses: researching or thinking with AI. Stopwatch: one of your timers is running | One prop at a time; fades in 240 ms. "Play Purple Rain" does not count as a forecast (tested) |
| 25 | Feelings in your words | Your newest message: "rough day", "tired", "stressed" → a softer face; "thanks", "got the job" → a brighter one | A small word list, not a model, so it is instant and predictable; a negation just before ("not tired") cancels it |
| 28 | Earned surprises | The 10th, 25th, 50th and 100th finished reply of the day | A wiggle or a happy hop. Earned, never random (the Cozmo rule) |
| 29 | Seasonal shell | Opt-in: Display & accessibility → Turtle reactions → "Reactive, with a seasonal shell"; snow on the shell from December to February | Off by default |
| 31 | Peek from the pill | The pill turtle shares every cue through the same `observe` call | |

Not built, with reasons:
- 11 (look at the window being acted on) needs the target window's screen position from the Windows helper, which does not report it yet.
- 27 (drag the turtle) conflicts with the calm layout, where the turtle is the voice button: dragging would fight click-to-talk.

Also fixed in Wave 3: a turtle that gains its size after load (zero-size at first) now starts animating. Zero-size boxes cross no intersection threshold, so a ResizeObserver tracks size as well.

### Measured after all three waves (same scripted sequence)

| | Before Wave 1 | After Wave 3 |
|---|---|---|
| Main thread busy at rest (10 s) | 0.07% | 0.07% |
| Frame rate while reacting | 60 fps, p95 16.8 ms | 60 fps, p95 16.7–16.8 ms |
| Turtle style writes | 1,384 | 1,180 (−15%) |
| Style recalculation | ~196 ms | ~200 ms (within noise; the turtle now draws its full colours and more parts) |
