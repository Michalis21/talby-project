# Talby Liquid Glass guide

Talby's aesthetic from now on is Liquid Glass. This is the shared guide for the Engine, Skydive and Tolby threads. Everything here is free; nothing needs a key.

## 1. What Liquid Glass is (and is not)
- A **floating functional layer** over content: it refracts what is behind it, reacts to touch (press squish, spring settle) and morphs between shapes. Apple's HIG: glass is for the controls/navigation layer, never the content layer.
- **Regular vs clear.** Regular = tinted, blurred, always legible. Clear = nearly transparent, only over rich imagery, with a dimming scrim behind text.
- **Don't**: stack glass on glass, put glass behind long text, tint everything, animate continuously. Apple's most criticised failure is legibility; Talby wins by keeping a scrim under every label and an opaque fallback.

## 2. Where Talby uses it
| Surface | Material |
| --- | --- |
| Pill (listening / answer capsule) | regular glass `lg-pill`, refracts the desktop behind it (window is already transparent) |
| Toolbars, dock, toasts, popovers, approval cards, brief card and Pip chrome | regular glass |
| Hover/press controls | `lg-control` + `data-interactive` |
| Answers, settings forms, onboarding text, tables, logs | **opaque** (`--talby-surface`), no glass |
| Website hero chips (Mike's area) | clear glass over imagery |

## 3. Tools evaluated (all free)
| Tool | Verdict |
| --- | --- |
| **`src/ui/liquid-glass/` (this PR)** | **Chosen.** Vanilla, zero dependencies, ~4 KB, SVG displacement map as `backdrop-filter` with a squircle bezel, tokens, fallbacks, unit-tested and visually verified in Chromium. Electron is Chromium, so true refraction works. |
| `@hashintel/refractive` (MIT/Apache, v0.0.5) | Best physics reference (kube.io technique) but a React-only HOC. Reference, not a dependency. |
| `liquid-glass-react`, `@creativoma/liquid-glass`, `@nkzw/liquid-glass`, `@specy/liquid-glass-react` (all MIT) | React; useful for website experiments only. |
| liquidglass.dev web components | Plain script, 11 elements, Safari/Firefox support. Host blocked in this sandbox: unverified, licence unchecked. Website candidate. |
| Liquid Glass Studio (WebGL playground), kube.io article | Theory and value tuning; not installable. |
| Figma and Mobbin connectors | Reference screens and handoff only. |

Decision: no new npm dependency (keeps the audit gate and package guard clean).

## 4. Usage
```html
<link rel="stylesheet" href="liquid-glass/liquid-glass.css">
<div id="pill" class="lg-glass lg-pill">...</div>
<script src="liquid-glass/liquid-glass.js"></script>
<script>TalbyGlass.apply(pill, { radius: 42, bezel: 30, refraction: 24 });</script>
```
`apply` returns `{destroy()}`, follows resizes, caches maps, and silently falls back to a frosted blur (`lg-frosted`) when refraction is unavailable or unwelcome. Defaults that look good: pill radius h/2, bezel 30, refraction 24; panel radius 22, bezel 20-26, refraction 22; control radius 14, bezel 16, refraction 10. Keep `blur` at 1-2 px; more blur erases the refraction.

## 5. Tokens (`--lg-*`)
Tint and tint alpha (regular .07, clear .02), rim light, shade, radii (pill 999, panel 22, control 14), `--lg-scrim`, spring `cubic-bezier(.34,1.4,.5,1)`, press scale .965, timings hover 140 / press 90 / morph 380 ms. They layer on `nocturne-tokens.css`; focus reuses `--talby-signal`.

## 6. Motion
- Press = squish to .965 in 90 ms, release = spring settle. Hover = lift 1 px, tint +4%.
- Shape changes (pill listening, answer, approval) morph radius and size over 380 ms with the spring; never cross-fade two glass objects.
- Nothing loops except live listening. All motion off under `prefers-reduced-motion`.
- **Signature move: the pill breathes with the voice.** Drive `feDisplacementMap.scale` from mic level (0.9 to 1.15x) so the glass visibly listens. No competitor does this. Engine thread owns the mic-level feed.

## 7. Accessibility (non-negotiable)
- Text on glass sits on `--lg-scrim`; aim at 4.5:1 or better over the worst backdrop (test over white and busy imagery).
- Automatic opaque fallback under `prefers-reduced-transparency`, `prefers-contrast: more` and forced colors. Settings toggle: `html[data-glass="off"]` (existing `data-surfaces="opaque"` also works).
- 2 px focus ring always visible; controls stay native button/input elements, glass is only styling.

## 8. Performance
- At most **3 refracting surfaces visible at once**; large panels use `lg-frosted` (blur only).
- Maps are drawn once per size and cached (48 entries). Animate `transform`, not width/height, on refracting glass.
- Battery saver / weak GPU: `html[data-power="saver"]` switches to opaque (CSS handles it). Engine thread should set it from Electron `powerMonitor`.
- Keep `hasShadow:false` on transparent windows and draw shadows in CSS.

## 9. File ownership
- This PR owns only `src/ui/liquid-glass/*`, `tests/liquid-glass.test.cjs`, `docs/design/*`.
- Each thread applies `lg-*` classes to its own surfaces: Engine = pill and voice states; Tolby = brief card, Pip chrome, nudges; Skydive = approval and outcome cards. Mike keeps the website and product interface. Nobody edits `nocturne-tokens.css` for this.

## 10. Verification
`node --test tests/liquid-glass.test.cjs` passes (3 tests); `node scripts/check.cjs` passes. Visual proof: `docs/design/liquid-glass-demo.html` and `.png` (Chromium render). Known limit: rim refraction looks slightly smeared rather than crisp; tune per surface. Not tested on a real Windows Electron pill window (no device here).
