'use strict';

// One place that says what Talby can do on the computer it runs on. Windows has the full set
// (UI Automation helper, PowerShell controls). macOS gets its own helper (Accessibility API,
// Vision OCR); anything not built yet is reported as unavailable so the app says so honestly
// instead of pretending.

const FEATURES = {
  windowHelper: { win32: true, darwin: false },       // list/focus/click windows by name
  systemControls: { win32: true, darwin: false },     // volume, brightness, Wi-Fi, theme
  screenOcr: { win32: true, darwin: false },          // read text on screen
  clickBySight: { win32: true, darwin: false },
  typeAndKeys: { win32: true, darwin: false },
  installedApps: { win32: true, darwin: false },
  voiceWake: { win32: true, darwin: true },
  dictation: { win32: true, darwin: true },
  localAi: { win32: true, darwin: true },
  reminders: { win32: true, darwin: true },
  cloudAnswers: { win32: true, darwin: true },
};

function current(platform = process.platform) {
  return platform === 'win32' || platform === 'darwin' ? platform : 'linux';
}

function supports(feature, platform = process.platform) {
  const row = FEATURES[feature];
  return Boolean(row && row[current(platform)]);
}

function modifierKey(platform = process.platform) {
  return current(platform) === 'darwin' ? 'Cmd' : 'Ctrl';
}

function describe(platform = process.platform) {
  const p = current(platform);
  const features = {};
  for (const name of Object.keys(FEATURES)) features[name] = Boolean(FEATURES[name][p]);
  return { platform: p, modifier: modifierKey(p), features };
}

module.exports = { FEATURES, current, supports, modifierKey, describe };
