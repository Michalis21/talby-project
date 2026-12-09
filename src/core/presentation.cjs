'use strict';

const choices = {
  appearance: ['system', 'light', 'night'],
  textSize: ['standard', 'large', 'extra-large'],
  contrast: ['system', 'strong'],
  surfaces: ['layered', 'opaque'],
  mascot: ['reactive', 'seasonal', 'still'],
  lineSpacing: ['standard', 'relaxed'],
  reduceMotion: [false, true]
};

function normalizePresentation(input, fallback = {}, strict = false) {
  if (strict && (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !Object.hasOwn(choices, key) || !choices[key].includes(input[key])))) {
    throw new Error('Choose supported accessibility preferences.');
  }
  return Object.fromEntries(Object.entries(choices).map(([key, values]) => [
    key, values.includes(input?.[key]) ? input[key] : values.includes(fallback[key]) ? fallback[key] : values[0]
  ]));
}

// Electron's nativeTheme drives prefers-color-scheme for every window (main, pill, dialogs),
// so one setting switches the whole app and 'system' follows Windows live.
function themeSource(appearance) {
  return appearance === 'light' ? 'light' : appearance === 'night' ? 'dark' : 'system';
}

module.exports = {normalizePresentation, themeSource};
