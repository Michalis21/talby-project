# Talby product verification

This branch builds on the approved signature design at d873112. Compare against that commit to isolate this product pass. The work is confined to the renderer, site and standalone product checks. Keep main, signing, production configuration and the native service under their existing owners.

## How to verify

Install the locked dependencies in the root and website directories. Use a disposable profile with synthetic data. Run the following from the root with Chrome and the project's Electron distribution available.

```powershell
npm run check
node tests/product-surface.cjs
node scripts/ui-interface-check.cjs
node scripts/ui-states-check.cjs
node scripts/ui-tour-check.cjs
node scripts/pill-glance-check.cjs
node scripts/form-review-dom-check.cjs
npm run check:electron-dpi
npm --prefix website run build
npm --prefix website test
node website/tests/product-flow.cjs
Push-Location website
node tests/site-check.mjs
Pop-Location
```

The product tests run in Chrome with intercepted local assets. The renderer test supplies synthetic native events for connection, approval, playback and outcome states. The mobile flow drives the built web preview at 390 × 844. It checks comparison keyboard controls, correcting a timer, preserving an existing timer on invalid input, pausing, resuming, cancelling and undoing a sample reminder.

## Before release

- Compare the integrated build with the approved background and layout in light, dark and increased contrast. Check Greek text, keyboard focus, motion reduction and multi-monitor guide placement on Windows.
- Test real microphone permission denial, interruption, wake, a corrected timer and a follow-up. Audition installed English and Greek voices on hardware. The preview changes sample playback only.
- Exercise extension linking, tab sharing, revocation and approval expiry against the native bridge. Confirm execution and read-back separately. The renderer can hide or disable stale controls but cannot enforce access.
- Confirm scheduled activity, revocation, actual entitlement and allowance resets against the integrated service. Keep checkout disabled until its production configuration and failure paths have been validated.
- Run the release owner's signing, installer, upgrade, rollback and download checks. Retain the preview flag until those gates pass. Recheck public claims against the exact release and compare performance on equivalent live builds before making competitive claims.
