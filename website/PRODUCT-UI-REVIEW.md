# Talby UI implementation review

## Scope and priorities

The desktop UI is a set of native DOM renderers in a sandboxed Electron window. The site prebuilds static HTML with esbuild. Both already use GSAP, ScrollTrigger and Lenis. Keep the desktop glow, chat layout, mascot and site landscape. Preserve native keyboard controls and the existing motion clock. Keep all providers, storage, permissions, speech services and signed releases with the engine owners.

1. Make the current location, pending work and completion state clear. Give native controls an accessible fallback before adding motion.
2. Use one moving selection lens in Settings. Preserve velocity on comparison switches. Keep the WebGL renderer off the homepage.
3. Show measured activity with a useful unit selector and a readable breakdown. Make retry, cancellation, interruption and missing data explicit.
4. Test cold load, fast reversal, forced colors, adjusted motion and lifecycles. Compare like-for-like deployments before publishing any speed claim.

## What was installed

- The [official Liquid Glass kit](https://github.com/bilalgursen/liquid-glass/tree/eb79ea775ff7f099145a2731c4468dc756337fbf) was inspected in a separate checkout. The official Codex skill was installed locally. It is development guidance only.
- The standalone zero-dependency TypeScript engine and MIT notice were copied into website/vendor/liquid-glass from that revision. The source matches upstream Git blob c2ce33a4d0cd8c2f3ffbc2048888c16dba810118. Run `node website/glass-build.mjs --write-desktop` with website dependencies installed to reproduce the local renderer bundle. No new npm dependencies or third-party requests at runtime.
- The [component catalog](https://liquidglass.onemorethink.dev/) includes buttons, action buttons, groups, tabs, cards, badges, switches, checkboxes, sliders, inputs, search, selects, menus, dialogs, popovers, toasts, accordions, counters, carousel, date reel and slide confirmation. Its React components require React 19 and Tailwind 4. We used the unmodified engine with a Talby DOM adapter. No React components, framework conversion or duplicate scrolling runtime shipped.

## What informed the implementation

| Reference | Useful capability | Decision |
|---|---|---|
| [MotionSites](https://motionsites.org/motion) | Scroll scenes and hover reveals | Keep the current landscape choreography and lazy motion bundle. Avoid a second scroll driver. |
| [Transitions.dev](https://transitions.dev/library.html) | Sliding tabs, shimmer and state changes | Use physical selection travel and a bounded loading wash. |
| [Libraries.dev](https://libraries.dev/voice) and [Bencho](https://bencho.dev/blocks/listen) | Audio visualization and assistant interaction examples | Keep the existing microphone level and playback events. Avoid a second microphone stream or simulated audio levels. |
| [beUI](https://beui.dev/components/motion) | Approval cards and agent loading states | Preserve native buttons, pair states with evidence and clear interrupted indicators. |
| [Kobra](https://kobra.systems/) | Motion components for navigation and tasks | Reuse semantic controls with keyboard navigation and a shared selection surface. |
| [BoardUI](https://www.boardui.com/getting-started) and [EvilCharts](https://evilcharts.com/docs/recharts/components) | Dashboard hierarchy and interactive chart patterns | A local bar chart with requests and tokens fits the existing aggregate data. No synthetic time series or chart framework. |
| [GSAP](https://gsap.com/docs/v3/GSAP/gsap.quickTo%28%29/) | Retargeting interrupted pointer motion | Reuse the current library. Skip effects in reduced motion and opaque surfaces. |

UI Arch could not be uniquely identified from the name. No package was installed from an uncertain source. The deleted Impeccable and Design Taste skills were not reinstalled.

## Product behavior

- Settings and personal memory use a single CSS glass layer behind native controls. The bundled Liquid Glass spring helpers interpolate position, width and press depth. They stop when settled. Reduced motion, forced colors and opaque surfaces retain native selection. The app uses native dialog scrolling. Only the website uses Lenis with the GSAP ticker.
- The website loads only the small spring helpers in its existing deferred motion script. Rapid reversals retain velocity. Resize and motion changes settle the lens. The web preview restores keyboard focus after mobile navigation and remembers its own reduced-motion choice across system changes.
- Plain streaming updates append to the existing text node. Corrections and rich formatting use the original renderer. The status indicator follows actual generation. Loading feedback ends on data, error or cancellation.
- Intelligence reports request attempts separately from successes. Select Requests or Tokens to rescale bars. Open a model row to inspect counts and cache use. A pattern distinguishes cloud usage. The chart uses the existing session and month summaries. Test fixture values stay in tests.
- Earlier UI work includes voice preview interruption and a reviewable Spotify correction draft. These controls do not establish that a song played or that a provider is configured. No service code changed.

## Verification and release

Run the product checks listed in [the stage handoff](PRODUCT-STAGE-TWO.md). The renderer fixture covers keyboard operation, local playback events, semantic state changes, usage failure and retry. The site flow checks five widths, comparison reversal, mobile navigation, a mid-session motion change and timer recovery. Test screenshots use synthetic data.

Release remains subject to integrated Windows testing, real provider and playback results, installer/signing checks and owner review. Keep production claims unchanged. Compare visual preference with human testers on the same display. Do not equate UX preference with a page-load metric.

## Measured results

The [18 samples](tests/product-benchmark.json) were collected by [the comparison harness](tests/compare.mjs) in Chrome. Each page had a fresh context, caching disabled, 80 ms added latency, a 10 Mbps download cap, 2× CPU throttling and a six-second observation window after navigation committed. Three rounds rotated the order. The table gives medians. Blocking is the accumulated portion of long tasks over 50 ms during the sample. Frame p95 is the 95th percentile frame interval after 2.5 seconds.

| Page | Width | Transfer KB | LCP ms | First byte ms | Blocking ms | Layout shift | Frame p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| Talby candidate | 1280 | 202 | 580 | 81 | 156 | 0 | 17 |
| HeyClicky | 1280 | 6442 | 1644 | 295 | 368 | 0.0001 | 34 |
| Nixi | 1280 | 376 | 1060 | 356 | 298 | 0.0126 | 17 |
| Talby candidate | 390 | 202 | 588 | 82 | 148 | 0 | 17 |
| HeyClicky | 390 | 6798 | 1520 | 243 | 300 | 0 | 17 |
| Nixi | 390 | 376 | 860 | 231 | 215 | 0.0139 | 17 |

Talby was served locally from website/dist. [HeyClicky](https://www.hiclicky.com/) and [Nixi](https://heynixi.app/) were live. Network distance, caching upstream, compression and third-party media differ. The measurements cover initial display only. They exclude effects loaded after the first interaction. No page overflowed in the measured runs. No visual preference, universal lead or production performance claim follows from this sample.

In the earlier baseline, the website passed 869 checks and 14 unit tests. AccessLint reported no violations on home, support and the browser preview across 94 rules per route. The combined interface suite passed 35 checks. Focused Chrome fixtures covered the five widths, app dark and light states, keyboard operation, motion preference changes, forced colors, playback cancellation, receipt recovery, streaming corrections, retry and model detail toggles. A separate Electron renderer tested the earlier WebGL selector, activated Input, measured zero horizontal overflow, switched to reduced motion and recorded no console errors. Provider and voice fixtures remain synthetic.

Next priorities are a live-vs-live comparison after approval, a low-end GPU pass and human review of contrast and visual preference. These checks do not replace the engine owner's integration and release gates.

## Follow-up review of onboarding and personal memory

The first-run greeting now responds to the name field. Setup preserves Greek, and the finish screen puts Open Talby ahead of optional practice. The native choice input fills the label so text cannot intercept a click. Preferences shows a local sample answer in English or Greek before saving. The Learning tab plots counts on one shared scale. Expand each count to read what it includes. Outcomes, actions and feedback can overlap.

A 1024 × 720 Chrome fixture caught a 5,514 ms main-thread task when opening an experimental WebGL version of personal memory. Repeating that interaction with a CSS selector and the same spring helpers produced no tasks above 50 ms during the observed interval. This is a local regression check. It cannot predict timing on another machine.

- Run `node tests/product-personal.cjs` with Chrome available to verify all five chapters, Greek retention, the live example, save visibility, tab focus and keyboard expansion at 1024 × 720 dark and 720 × 600 light with reduced motion. All profile data in this fixture is synthetic.
- Run `node tests/product-surface.cjs` to exercise rendering, settings and motion fallback. Both Chrome suites passed.
- Electron checks passed for scaling (27), text sizing (7) and studio layout (5). The rebuilt website passed 869 checks plus its mobile product flow.
- The [Transitions.dev skills](https://transitions.dev/skill.html) were installed locally. React, Motion, Recharts, BoardUI and the [Motion AI kit](https://motionsites.org/skills/framer-motion/motion-ai-kit) stayed in a separate evaluation folder with beUI and EvilCharts examples. Kobra registry requests required authentication. No credentials were provided. The app uses its existing DOM, CSS and animation stack.
