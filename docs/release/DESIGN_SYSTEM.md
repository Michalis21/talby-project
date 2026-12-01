# Design system status

The design system specification is `docs/design-system.md` (Organic Intelligence: paper and forest palette, Instrument Serif for display moments, Inter Tight for interface, `--oi-*` semantic tokens, 4-point spacing, three shadows, reduced-motion aware). This file records its release audit.

| Check | State |
|---|---|
| Tokens defined once (`src/ui/studio.css`, `site/studio.css`) | Done |
| Older `--talby-*` names mapped onto `--oi-*` | Done |
| Older layers still loaded in `index.html` (styles, nocturne, organic, refine, living-universe…) | **Open**: 16 stylesheets load; studio.css wins by order. Merge and delete the dead layers to cut weight and drift (P1) |
| Welcome fits 560–768 px, standard and extra-large text | Verified (Electron studio 5/5) |
| Focus visible, keyboard paths, reduced motion | Verified (UI checks) |
| Account data rights section uses tokens (`--oi-error`, `--oi-focus`, `--oi-divider`) | Done in r5.3 (screenshots `talby-release/screenshots/account-rights-*.png`) |
| Mascot (turtle) states | Implemented; needs one review sheet of all states |
| Figma mirror | Blocked: View seat |

Founder references used as principles only: Foundable's single confident promise with a friendly mascot; Lovable's warm paper tones; Replit's clear agent-progress hierarchy. No assets or layouts copied. Mobbin not used.
