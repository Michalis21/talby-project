# Talby design system: Organic Intelligence

The source of truth is `src/ui/studio.css` (app and pill) and `site/studio.css` (website). Both load last and share the same tokens and typefaces.

## Type
- **Display:** Instrument Serif 400 (SIL OFL 1.1, `notices/upstream/InstrumentSerif-OFL.txt`). Only for display moments: dialog titles, dialog section titles, the spoken examples on the welcome screen, the T/A/L/B/Y letters and onboarding headlines, website headlines.
- **Interface:** Inter Tight. Every label, control, answer and number.
- Text size follows Display & accessibility through `--oi-step` (0, 2 or 4 px). Display sizes grow by 1.5 to 2 steps.

## Colour (semantic tokens)
| Token | Use |
| --- | --- |
| `--oi-bg`, `--oi-bg-2` | Window paper, quiet fills |
| `--oi-surface`, `--oi-surface-raised`, `--oi-glass` | Dialogs, inputs and chosen options, controls over imagery |
| `--oi-text`, `--oi-text-2`, `--oi-text-muted` | Primary, secondary, muted text (muted is 5.2:1 or better on every paper) |
| `--oi-action`, `--oi-action-hover`, `--oi-on-action` | Primary buttons |
| `--oi-accent` | Cloud, links, processing |
| `--oi-border`, `--oi-divider` | Control edges, section rules |
| `--oi-success`, `--oi-warning`, `--oi-error` | Status |
| `--oi-focus` | Focus ring, always 2 px |
| `--oi-voice`, `--oi-processing`, `--oi-permission` | Listening, working, asking |

The older `--talby-*` names are mapped onto these, so earlier layers follow the same palette.

## Shape, depth, space
- Radii 8, 12, 20, pill. Dialogs 24.
- Three shadows: hairline, raised, dialog.
- 4-point spacing scale `--oi-1` to `--oi-8`.

## Motion
- One curve, `--oi-ease`; 160 ms for hover, 240 ms for state, 420 ms for arrivals.
- Nothing loops except live listening. Reduced motion (Windows or Talby's setting) removes all of it.

## Rules
- Glass only over imagery. Reading surfaces stay opaque.
- No boxed card grids for content sections. Rules and rhythm instead.
- The turtle appears in the pill, the first-run intro and the workspace corner, nowhere else.
- Never show functionality, numbers or providers that the build does not have.

## Checks
- `npm run check:electron-studio`: first-run letters, finish contrast, display font, 1366 x 768 welcome, in real Electron.
- `npm run check:electron-text`: text size in real Electron.
- `node scripts/ui-interface-check.cjs`: rendered checks in Chrome.
- `node scripts/ui-tour-check.cjs`: every main screen with data, empty, offline and failing; no placeholder copy; no serious or critical axe-core (WCAG 2.1 AA) violation; fits 390 px; no dead buttons; each turtle state has its own look, words and label; reduced motion stops every endless animation.
