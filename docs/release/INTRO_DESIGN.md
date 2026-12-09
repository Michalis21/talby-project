# First run: intro and personalization (CAT-A210)

Round 27, 9 December 2026. Before/after screenshots: `/mnt/project-files/talby/intro-before.png`, `intro-after.png`, `intro-night-before-after.png`.

## What was wrong before

| Finding | Evidence |
|---|---|
| Night mode made every personalization step unreadable (dark text and blank option cards on dark paper) | Rendered dark capture of steps 1–5 |
| The app forced night on everyone: `nativeTheme.themeSource='dark'` in `src/main.cjs`, so the calm night look never followed Windows | Code read; now `themeSource(appearance)`, default `system` |
| Out-of-date copy: "Calendar sync … not available yet", although calendar works from a private calendar link (CAT-A132/A133) | `onboarding.js` step 5 |
| No defaults on Tone, so the fastest path needed extra clicks | Step 1 capture |
| Greek offered as an answer language in an English-first product | Step 3 capture |

## What competitors do, and what we took

| Product | What it does | Source | What Talby took |
|---|---|---|---|
| Wispr Flow | Setup ends with a microphone test, a shortcut test and a practice dictation | [Set up Wispr Flow](https://docs.wisprflow.ai/articles/3152211871-setup-guide) | Learn by doing: a "Try it now" box on the finish screen |
| Arc | Lets you pick a colour or gradient for each Space ("Paint with the internet") | [start.arc.net/paint-the-internet](https://start.arc.net/paint-the-internet) | A Look choice in step 1 that switches the whole app at once |
| ChatGPT / Claude | Ask for a name, a role and traits, then describe the tone in words | Product settings ("Customize ChatGPT") | Talby already asks for tone; it now shows the tone as well |
| NN/g research | Interactive walkthroughs beat "deck of cards" tutorials. Keep a visible Skip and one idea per screen | [Mobile tutorials](https://www.nngroup.com/articles/mobile-tutorials/), [Onboarding components](https://www.nngroup.com/articles/mobile-app-onboarding/) | Skip stays visible; the entry says "Five quick choices · about a minute · change anything later" |

## What no competitor has (as of 9 Dec 2026, from the sources above)

1. **Live tone preview.** One everyday question ("How long should I boil an egg?") is answered in each of the four styles. Picking a style rewrites the sample reply in place, with a 220 ms fade that is skipped under reduced motion.
2. **T·A·L·B·Y profile card.** The finish screen spells out what each chapter now means for this person. Every line has a Change link that goes back to that step.
3. **First action, timed.** "Try it now" sends a real command through the normal pipeline (`submitCommand`). It shows Talby's reply together with the measured `Done in 0.04 s` badge, so the speed promise is proven in the first minute. After 8 s the box says the answer will be waiting in the chat. Errors are shown inline.
4. **Enter-only setup.** Each question has a Recommended default, so pressing Enter five times gives a good setup. Keys 1–9 pick options in the focused question, and the hint is hidden on touch and on narrow windows.

## Accessibility and craft

- All colours come from the `--shore-*` palette, so night is the same swap as the main window (calm.css). axe (WCAG 2.2 AA) finds no violations on any step in light or night.
- Every new text style uses `calc(Npx + var(--refine-step))`, guarded by `tests/intro.test.cjs`. Electron text-size passes 7/7.
- Short windows (1366×768 at 125 %, 1920×1080 at 150 % and 200 %) fit every step without scrolling. Electron display scaling passes 27/27.
- Forced colours keep borders on the new cards. The preview reply is `aria-live="polite"`, and the profile card is a `<dl>`, so screen readers hear "Tone: Calm & concise".
- Appearance is a device setting (Display & accessibility → Appearance) and not part of the profile. It saves at once, so the setup screen itself previews it.

## Honest limits

- The timing badge measures the real pipeline only in the desktop app. The browser preview has no engine.
- The competitor comparison comes from public documentation, not hands-on timing on Mike's PC (owner item A-8).

## Round 28: the Talby glow and the cinematic first run (CAT-A211)

Mike asked for a living light like the glow under Gemini's home screen, made Talby's own, everywhere in the app; no line drawings; and a centred, cinematic first run that starts black and silver and gains colour until the finish matches the app.

- **Lines removed:** the shoreline canvas at the foot of the window (its renderer no longer runs), the squiggles under dialog titles and the setup header, the line under the setup header, the wave over empty lists, and the running squiggle while loading (now a breathing dot).
- **The glow (`glow.css`):** three blurred-gradient layers rising from the bottom edge: a lagoon swell, a deep-sea current from the left moving against it, and a silver crest with a warm-sand edge. They drift at 21, 29 and 13 s, so the motion never repeats the same way. Only transform and opacity animate. It brightens and rises while Talby listens, thinks or works. Reduced motion keeps the light still; forced colours remove it.
- **Colour arc:** `--act` goes 0 → .12 → .28 → .46 → .64 → .82 → 1 across the scenes. It is registered with `@property`, so the glow's colour eases from silver-grey to lagoon over 1.6 s per cut. At the finish, `--bloom` turns the black stage into the app's paper, light or night.
- **Centred stage:** monogram, title, choices and footer sit on one axis, with the T·A·L·B·Y letters at the bottom like a film strip. Each scene rises in line by line (70 ms stagger). The cold open fades the glow up from black, then the words.
- **Measured (headless Chromium, software rendering, 1280×800):** main window with the glow at 60 fps, p95 frame 16.8 ms. Scene cuts at 60 fps. The intro scene runs at 27 fps in software rendering with the main thread idle, so the cost is raster, not script. It must be confirmed on a real GPU before we claim it is smooth everywhere.
