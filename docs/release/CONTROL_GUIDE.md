# Talby control guide

On Windows, keep the target app in front and use the Talby voice shortcut. Try “Circle the Share button”, “What’s this?” or “Guide me from File to Print”. For the last example, open File yourself, then say “Next guide step”. “Previous guide step” goes back one label and “Stop guide” dismisses the overlay. Both controls must be available through Windows UI Automation when requested. A changed window ends the guide.

Guides are local, user-paced lookups for up to five labels. They do not operate controls, capture screenshots, infer a complete workflow or verify that the user performed a step. Ambiguous matches require a more specific label. A label can move inside a window between requests. Ask again after scrolling.

## Evidence and comparison

On 12 December 2026 a temporary Windows Electron fixture exposed File through UI Automation. The overlay displayed without taking focus and cleared after the window moved. Keyboard disclosure and reduced motion were checked in Edge. Physical mouse click-through, real microphone input and third-party app menus still need hands-on comparison.

For a matched trial use the same PC, app versions, window size, spoken prompts and synthetic documents with both assistants. Alternate order. Record the first correct target, elapsed time, retries, unintended actions and whether the target stayed visible. Use duplicate Share controls, a moved window and a missing menu in addition to the happy path. Separately rate legibility, distraction and clarity of the next step from unlabeled clips. Report failures and abstentions. No HeyClicky run has been measured yet.
