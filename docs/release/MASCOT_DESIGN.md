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
