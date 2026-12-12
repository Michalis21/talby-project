# Talby control guide

On Windows, keep the target app in front and use the Talby voice shortcut. Try “Circle the Share button”, “What’s this?” or “Guide me from File to Print”. For the last example, open File yourself, then say “Next guide step”. “Previous guide step” goes back one label and “Stop guide” dismisses the overlay. Both controls must be available through Windows UI Automation when requested. A changed window ends the guide.

Guides are local, user-paced lookups for up to five labels. They do not operate controls, capture screenshots, infer a complete workflow or verify that the user performed a step. Ambiguous matches require a more specific label.

On Windows with the persistent helper, a single highlight refreshes after each 450 ms pause between checks for up to a minute. Talby checks the foreground window, reads its accessible control list again and redraws only if the original Windows reference, name and control type still match. This can lag fast scrolling. If a target disappears or the window moves, ask again. Number grids and fallback mode still require a fresh request after scrolling.

During Windows dictation the pointer carries a small microphone meter. Its isolated renderer receives numeric volume only. Reduce motion keeps the meter at its starting point with still bars. The floating command pill remains available.

## Reproduce the visual check

Run `node scripts/benchmark/guide-preview.cjs` to create an offline sample with simulated levels and two harmless buttons. This illustrates the artwork. The sample advances on click while real guides wait for the next command.

Run `electron scripts/benchmark/guide-visuals.cjs` in an interactive Windows session with the project Electron version. The fixture checks keyboard focus, redraw using sample DOM bounds, the actual cursor window with simulated positions and volume, reduced motion and cleanup. It does not record audio. The live Windows accessibility lookup needs further runs in real applications. Check that long lists stay responsive, especially during scrolling, and verify physical mouse click-through on multiple displays.

For comparison, collect independent ratings of target clarity, obstruction and motion comfort using the same sample tasks on both products. Keep native results separate from preview ratings.

## Evidence and comparison

On 12 December 2026 a temporary Windows Electron fixture exposed File through UI Automation. The overlay displayed without taking focus and cleared after the window moved. Keyboard disclosure and reduced motion were checked in Edge. Physical mouse click-through, real microphone input and third-party app menus still need hands-on comparison.

For a matched trial use the same PC, app versions, window size, spoken prompts and synthetic documents with both assistants. Alternate order. Record the first correct target, elapsed time, retries, unintended actions and whether the target stayed visible. Use duplicate Share controls, a moved window and a missing menu in addition to the happy path. Separately rate legibility, distraction and clarity of the next step from unlabeled clips. Report failures and abstentions. No HeyClicky run has been measured yet.

## December 13 follow-up

“Show me around this window” starts a user-paced tour of up to five uniquely named controls exposed by Windows. “What can I click here?” opens the existing numbered view. Landmarks use a short English and Greek vocabulary. When a control disappears or has multiple matches, ask again or stop the guide. The command bar retains Talby’s own glow with a pointer response and a listening accent driven by the existing microphone level. Transparency, contrast and motion preferences take priority.

“Research agent, compare Python and JavaScript in a spreadsheet” invokes the existing public research workflow. Progress is reported per topic. Missing topics appear in the saved output and unknown numeric citation indices stop saving. This does not validate the substance of the cited claims. The focused tests used simulated sources.

For the next collaborator, compare the desktop branch with the head of PR 79 and keep the website branch separate. Test a real menu in two Windows programs and run the same tasks against HeyClicky before scoring. The workflow permission is still needed for the proposed virtual microphone preflight in the Windows voice job. The worker and regression tests are present independently of that CI step.
