# Talby interaction review

## Direction

Keep the original pixel landscape, turtle, title and desktop layout. [HeyClicky](https://www.hiclicky.com/) introduces its character and shows screen guidance through concrete tasks. [Nixi](https://heynixi.app/) explains voice actions, dictation and local processing early. Talby should let a visitor pick an action, see what happened, and know whether any real microphone or computer access was needed.

The speech bubble cycles through the four sample requests. The demo controls choose a scene directly. The split example draws the meeting edge. The comparison handle remains a native keyboard-accessible range input. The workspace uses sample data. Keep the Windows release status tied to release/manifest.json.

## Performance and interaction

Both renderers load pinned GSAP, ScrollTrigger and Lenis from local files. The landing page defers the engine until input. The normal desktop UI uses native chat scrolling and the engine only smooths wheel input in the settings dialog. It detaches on close or reduced motion. Touch stays native. The pill and composer keep their original physics and geometry. No React runtime or third-party component registry is needed for either static renderer.

Run npm ci in the repo root and in website. Use npm start from the root for Electron. In website run npm test and npm run dev. The full browser suite also requires the test packages specified in .github/workflows/website.yml.

## Evidence and limits

A single clean headless Chrome run at 1280 × 800 and 390 × 844 used reduced motion and sampled three seconds after DOMContentLoaded. Values are desktop / phone. The public competitors were remote and Talby was served locally. These are counts, not load time scores.

| Measure | Talby | HeyClicky | Nixi |
| --- | --- | --- | --- |
| Resource timing entries | 10 / 10 | 119 / 123 | 34 / 34 |
| Running infinite Web Animations | 0 / 0 | 1 / 1 | 0 / 0 |
| Horizontal overflow | No / No | No / No | No / No |

This sample excludes the on-demand motion bundle and does not detect every canvas, video or JavaScript animation. The separate Cloudflare browser check recorded 201,827 decoded homepage bytes before interacting. Loading the motion engine adds about 149 KB decoded. The initial budget is 250,000 bytes. A visitor who interacts downloads more.

Before claiming an overall lead, compare deployed builds under identical network and CPU limits, measure INP, LCP and CLS, and counterbalance site order with first-time visitors. Ask each participant to identify one useful action, explain what runs locally and find how to try the product. Record unassisted success, time, errors, readability and preference. No preference or conversion study has been run. A public Windows installer is still pending.
