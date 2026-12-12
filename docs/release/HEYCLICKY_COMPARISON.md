# Talby and HeyClicky · 13 December 2026

Talby had fewer automated accessibility findings on both homepage layouts. Neither desktop performance nor visual preference has a winner. No paired desktop trials have run.

## Public homepages

[Raw run](heyclicky-web-2026-12-13.json) · [Talby](https://talby.pages.dev/) · [HeyClicky](https://www.heyclicky.com/)

| Page | Viewport | Contrast nodes | Nested control nodes | Rules needing review | Long animations running |
| --- | --- | ---: | ---: | ---: | ---: |
| Talby | 1440 × 900 | 0 | 0 | 1 | 0 |
| HeyClicky | 1440 × 900 | 15 | 1 | 2 | 1 |
| Talby | 390 × 844 | 0 | 0 | 1 | 0 |
| HeyClicky | 390 × 844 | 12 | 1 | 3 | 1 |

Both pages fit horizontally and the first Tab reached a link. Counts refer to elements per rule. Repeated elements can share a cause. Zero findings still requires manual review. A running animation with an end time over one second does not establish a motion violation.

One visit per layout in fresh Edge 159.0.4402.55 contexts with reduced motion enabled and en-US locale. Site order reversed at the narrow viewport. The script sampled each page 3.5 seconds after DOMContentLoaded, captured the first viewport, pressed Tab and ran axe. These are desktop browser viewport sizes. Focus visibility, scrolling and subjective design quality remain unscored.

To repeat with Edge installed and playwright-core 1.64.1 and axe-core 4.14.1 on the Node module path, run `node scripts/benchmark/compare-public-sites.cjs comparison-results`. Keep screenshots local.

## Talby control matching

The same 12 synthetic requests passed 8 times on the original matcher and 12 times after the fix. The original incorrectly suggested a partial match for Save As, Save As PDF, Delete account and Sign out. The new guard requires the meaningful words of a multiword request on one control. This can miss paraphrases. The fixtures exercise routing and matching with supplied names. They do not measure screen recognition.

Run `node --test --test-isolation=none tests/guide-matched-tasks.test.cjs tests/control-guide.test.cjs tests/key-press.test.cjs` with Node 24.15.0. All 24 tests passed after the change.

## Paired desktop protocol for the next run

Use the prompts and controls in [the fixture](../../tests/guide-matched-tasks.test.cjs) on full-screen synthetic pages. Hide prompts and expected answers from the captured page. Use the same display scale, window size and input method. Alternate product order, reset context between prompts and record both build IDs. Use only sample data. Stop before signup, payment or any personal screen capture.

Score the first response as correct only if it identifies the intended control, asks for clarification on duplicates or indicates absence when missing. Count incorrect targets separately. Record time to first correct guidance, timeouts at 30 seconds and unavailable features separately. Preserve all trials. Report paired outcomes and median latency for shared successes. Repeat on unseen tasks before generalizing.

Collect independent preferences for readability, visual hierarchy and motion comfort in randomized order. Report sample size, ties and visible branding. Keep aesthetic preference separate from task success.
