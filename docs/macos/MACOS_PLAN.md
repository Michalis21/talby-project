# Talby on macOS: plan and status

Goal: a Mac version with the same effortless feel, so Talby can also be benchmarked next to
Skydive (which is macOS only today). Windows stays the primary, fully verified build.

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
