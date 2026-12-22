# Talby on macOS: plan and status

Goal: a Mac version with the same effortless feel, so Talby can also be benchmarked next to
Skydive (on macOS and, since 18 December 2026, Windows). Windows stays the primary, fully verified build.

## Order of work
1. Platform layer (`src/core/platform.cjs`): one capability map; Windows-only features report
   "not available yet" on a Mac instead of failing. Done.
2. macOS CI (`.github/workflows/macos.yml`): engine suite on a real Mac runner plus a Swift
   compile check, so every claim comes from a measured run. Done (first run decides the fix list).
3. App boots on macOS: window/menu bar/dock behaviour, Cmd shortcuts, hidden-title bar.
4. Swift helper `desktop/macos-host`: same JSON-over-stdio protocol as the C# helpers.
   Actions: frontmost window, window list, focus app, Accessibility (AXUIElement) click by name,
   type and keys (CGEvent), screenshot, Vision OCR (VNRecognizeTextRequest), volume/dark mode.
5. Audio worker on macOS (`audio/platform_support.py`).
6. electron-builder mac target (dmg, entitlements for microphone, accessibility, screen capture).
   Unsigned in CI; Apple Developer ID signing and notarization need the owner.

## Honest limits
- No Mac is available here; every macOS behaviour is proven only by the macOS CI runner.
- macOS asks the user for Accessibility, Screen Recording and Microphone permissions; Talby
  must guide this in one screen and cannot bypass it.
- Skydive can only be benchmarked on a Mac with a ChatGPT Pro plan (owner action).

## Measured status (macOS CI, GitHub macos-latest arm64, 15 Dec 2026, sha 0422d35)
- Engine suite: 1,337 tests, 1,312 pass, 25 skipped, 0 fail (first run had 8 failures: macOS memory
  figure counted only untouched pages, so on-device AI refused to start on a healthy Mac; and a
  /var vs /private/var temp path test. Both fixed).
- Swift helper: compiles; runs; reports Accessibility trusted; screenshot saved; Vision OCR read 11 text
  items from the runner's screen. Calls answered in under 1 ms after start.
- Unsigned Talby.app bundle builds (electron-builder 26, Electron 45, arm64).
- Not yet proven on a Mac: click by name through AXUIElement, typing, voice (microphone), full app launch
  and UI, Cmd shortcuts. No Mac available to the owner's tooling here; CI is the only proof.
- Not done: app icon at 1024 px (current 256 px), signing and notarization (needs Apple Developer ID).

## Update 16 Dec 2026: click by name proven on a Mac (sha 89a48d8)
`scripts/mac-click-proof.cjs` launches a fixture window (`tests/fixtures/macos/ButtonFixture.swift`), the helper
finds the button "Archive now" through the Accessibility API and presses it, and the button's own handler wrote
its marker file: clicked true in 161 ms (first call includes helper start). Typing, voice, full app launch and
Cmd shortcuts are still unproven on a Mac.

Typing proven too (sha 89deec5): the helper typed "Hello Talby" into the fixture's text field through keyboard events.
"click <name>" in the app now routes through the helper on macOS (src/main.cjs, evidence method ax-press).

## Update 16 Dec 2026: Talby's window runs on a Mac (sha a3cea10)
The real Electron app opens and passes, on a Mac runner: first-run text-size checks 7/7, image tools 6/6,
display-type and layout studio checks 5/5, and display scaling at real Mac screen sizes (2x, 1280x672 and
1440x875). The Windows-only 1366x768 at 125% case overflowed by 10 px on step 3 of setup on a Mac, so the check
uses Mac sizes on macOS (a Mac has no such screen). Still unproven on a Mac: microphone and voice, global
shortcuts, tray, Retina icon at 1024 px, signing and notarization.

macOS audio tests: 320 passed on the Mac runner (pytest, a45536f).
