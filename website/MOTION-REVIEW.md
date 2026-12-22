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

## Three-round comparison with motion on

These are lab observations on the revised nature homepage. Earlier figures above describe the previous build and a separate reduced-motion test.

| Width | Homepage | LCP ms | TTFB ms | LCP minus TTFB ms | Blocking ms | kB | Shift sum | Frame p95 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1280 | Talby | 572 | 82 | 490 | 123 | 186 | 0 | 17 |
| 1280 | HeyClicky | 1896 | 253 | 1558 | 364 | 6442 | 0 | 34 |
| 1280 | Nixi | 1052 | 216 | 837 | 285 | 376 | 0.0126 | 17 |
| 390 | Talby | 588 | 81 | 507 | 115 | 186 | 0 | 17 |
| 390 | HeyClicky | 1332 | 263 | 1061 | 336 | 6798 | 0 | 17 |
| 390 | Nixi | 1076 | 229 | 851 | 304 | 376 | 0.0139 | 17 |

Each column is the median of three fresh Chrome contexts per site and size, with the site order rotated each round. The phone emulation used touch at 390 × 844. Desktop used 1280 × 800. Each run applied 2× CPU slowdown, 80 ms added latency and 10 Mbps download. The sample ended six seconds after navigation committed. All 18 pages returned HTTP 200 without horizontal overflow.

Talby was served locally. Both competitors were live. Network distance, caching outside the browser, compression and server behavior differ. Subtracting the initial server response time is a sensitivity check, not a way to remove those differences. LCP measures when the largest qualifying element painted and can miss the landscape on canvas. Blocking sums time beyond 50 ms for each observed long task. Transfer counts completed requests only. Layout shifts exclude recent input and are summed without session windows. Frame intervals come from requestAnimationFrame after 2.5 seconds and reflect this machine. These results exclude interaction-loaded code and are not field Core Web Vitals.

### Visual review

The landscape gives Talby an identifiable setting and the timer bubble provides a concrete example at first glance. HeyClicky brings a video demonstration into the first phone viewport. Nixi makes its download and interactive notch explicit. Talby keeps the existing composition and treats the speech bubble as the control. Its shell now resizes separately from the lettering. Pixel comparisons of the five foreground and landscape layers plus the sunset matched at both viewport sizes. Aesthetic preference remains a human judgment.

### Repeat the comparison

Use a full checkout, run npm ci in the root and website folders, build in website, and serve website/dist at 127.0.0.1:4189. Run node tests/compare.mjs from website with Chrome installed. Set TALBY_URL to a deployed preview for a network comparison. Use a fresh RESULTS folder for each run. Screenshots remain local. See tests/comparison.json for the raw measurements.

The full browser regression suite passed 830 checks. The decoded initial homepage fell from 201,827 to 185,070 bytes (8.3%). The on-demand motion script adds 148,671 bytes. The 14 release and content tests also passed.

## Live glass comparison, 20 December 2026

[Production comparison](https://talby-site.alevizos-michael.workers.dev/#why-talby) uses the landscape behind a translucent sheet. The highlight tracks a fine pointer and respects reduced motion and pause. Native buttons select Voice, Windows, Catch-up and Web speed. The browser suite passed 869 checks and all 14 release and content tests passed.

The [post-deployment results](tests/live-comparison.json) record the live Cloudflare build, conditions, raw runs and medians. To repeat, set TALBY_URL to the production URL and RESULTS to a new directory, then run `node tests/compare.mjs` from website. The published data chart deliberately identifies an earlier sample, available at /benchmark.json. Neither sample measures desktop app speed or establishes user preference.

Reviewing the captures, Talby's meadow and turtle give it a distinctive silhouette. Nixi makes the Windows download easier to find and HeyClicky showcases people using its app sooner. Talby currently offers a preview while release is pending.
